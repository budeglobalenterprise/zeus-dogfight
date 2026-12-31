// Turns the LiteWing's stream, the keyboard and touch into one steering input.
//
// The board sends "roll,pitch,0,fire" 60 times a second over a WebSocket on port 81
// or over USB serial (115200 baud, newline-separated).
// That line format is Skyflight's (see the README), so either game works with either board.

export const FULL_TILT = 28;  // degrees of tilt for full stick
export const DEAD_ZONE = 2.5; // degrees around the middle that do nothing
export const DOUBLE_TAP = 300; // ms
export const SERIAL_BAUD = 115200;

export const DEFAULT_AXES = { swap: false, flipX: false, flipY: false };

export function parseLine(line) {
  if (typeof line !== 'string' || !line || line[0] === '#') return null;
  const v = line.split(',').map(Number);
  if (v.length < 4 || v.slice(0, 4).some((n) => !Number.isFinite(n))) return null;
  return { roll: v[0], pitch: v[1], fire: v[3] === 1 };
}

// Splits incoming serial text into complete lines, keeping the trailing partial line.
export function splitLines(buffer, chunk) {
  const parts = (buffer + chunk).split(/\r?\n/);
  const rest = parts.pop();
  return { lines: parts, rest: rest.length > 128 ? '' : rest };
}

const wrapDeg = (a) => ((((a + 180) % 360) + 360) % 360) - 180;

function curve(deg) {
  const size = Math.abs(deg);
  if (size <= DEAD_ZONE) return 0;
  return Math.sign(deg) * Math.min(1, (size - DEAD_ZONE) / (FULL_TILT - DEAD_ZONE));
}

// Right side down is a positive roll, nose down is a positive pitch.
export function tiltToStick(pose, zero, axes = DEFAULT_AXES) {
  let x = wrapDeg(pose.roll - zero.roll), y = -wrapDeg(pose.pitch - zero.pitch);
  if (axes.swap) [x, y] = [y, x];
  return { x: curve(axes.flipX ? -x : x), y: curve(axes.flipY ? -y : y) };
}

// Two presses within DOUBLE_TAP ask for a barrel roll. Call with every sample.
export function makeTapWatcher() {
  let down = false, last = -Infinity;
  return (pressed, now) => {
    let roll = false;
    if (pressed && !down) {
      roll = now - last < DOUBLE_TAP;
      last = roll ? -Infinity : now;
    }
    down = pressed;
    return roll;
  };
}

export function hasSerial() {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export class LiteWingLink {
  constructor(onChange) {
    this.onChange = onChange; this.state = 'off'; this.note = ''; this.mode = null;
    this.pose = null; this.zero = null; this.at = 0; this.fire = false; this.rolls = 0; this.tap = makeTapWatcher();
    this.ws = null; this.port = null; this.reader = null; this.readDone = null; this.closing = false;
    this._onSerialDisconnect = (e) => {
      if (this.port && e.target === this.port && !this.closing) {
        this.close();
        this.mode = 'usb';
        this.set('failed', 'USB unplugged.');
      }
    };
  }
  set(state, note = '') { this.state = state; this.note = note; this.onChange(this); }
  _handleLine(raw) {
    if (typeof raw !== 'string') return;
    if (raw.startsWith('# ERROR')) { this.set('failed', raw.slice(8)); return; }
    const line = parseLine(raw.trim());
    if (!line) return;
    this.pose = line; this.at = performance.now(); this.fire = line.fire;
    if (!this.zero) this.zero = { roll: line.roll, pitch: line.pitch };
    if (this.tap(line.fire, this.at)) this.rolls++;
    if (this.state !== 'live') this.set('live');
  }
  connect(address) {
    this.close(); this.mode = 'wifi'; this.address = address; this.set('connecting');
    let ws;
    try { ws = new WebSocket(`ws://${address}:81/`); } catch { this.set('failed', 'That address does not work.'); return; }
    this.ws = ws;
    ws.onopen = () => { if (this.ws === ws) this.set('waiting'); };
    ws.onmessage = (e) => { if (this.ws === ws) this._handleLine(e.data); };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null; this.pose = null; this.fire = false;
      this.set('failed', 'No answer from the LiteWing.');
      this.retry = setTimeout(() => this.connect(address), 3000);
    };
  }
  async connectSerial() {
    if (!hasSerial()) {
      this.mode = 'usb';
      this.set('failed', 'USB needs Chrome or Edge on a computer.');
      return;
    }
    this.close();
    this.mode = 'usb';
    this.closing = false;
    let port;
    try {
      port = await navigator.serial.requestPort();
    } catch (e) {
      if (e && (e.name === 'NotFoundError' || e.name === 'AbortError')) {
        this.mode = null;
        this.set('off');
      } else {
        this.set('failed', 'Could not pick a USB port.');
      }
      return;
    }
    this.port = port;
    navigator.serial.addEventListener('disconnect', this._onSerialDisconnect);
    this.set('connecting');
    try {
      await port.open({ baudRate: SERIAL_BAUD });
      try { await port.setSignals({ dataTerminalReady: false, requestToSend: false }); } catch { /* driver may not support */ }
    } catch {
      this.port = null;
      this.set('failed', 'Could not open the USB port. Close any serial monitor using it.');
      return;
    }
    if (this.port !== port || this.closing) {
      try { await port.close(); } catch { /* ignore */ }
      return;
    }
    this.set('waiting');
    this.readDone = this._readSerialLoop(port);
  }
  async _readSerialLoop(port) {
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      while (port.readable && this.port === port && !this.closing) {
        const reader = port.readable.getReader();
        this.reader = reader;
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            if (!value || this.port !== port || this.closing) break;
            const res = splitLines(buffer, decoder.decode(value, { stream: true }));
            buffer = res.rest;
            for (const line of res.lines) this._handleLine(line);
          }
        } finally {
          this.reader = null;
          try { reader.releaseLock(); } catch { /* already released */ }
        }
      }
    } catch {
      if (this.port === port && !this.closing) {
        this.port = null; this.pose = null; this.fire = false;
        this.set('failed', 'USB disconnected.');
        try { await port.close(); } catch { /* ignore */ }
        return;
      }
    }
    if (this.port === port && !this.closing) {
      this.port = null; this.pose = null; this.fire = false;
      this.set('failed', 'USB stream ended.');
    }
    try { await port.close(); } catch { /* ignore */ }
  }
  close() {
    clearTimeout(this.retry);
    this.closing = true;
    const ws = this.ws; this.ws = null;
    const reader = this.reader; this.reader = null;
    const port = this.port; this.port = null;
    if (port && hasSerial()) navigator.serial.removeEventListener('disconnect', this._onSerialDisconnect);
    this.pose = null; this.zero = null; this.fire = false; this.mode = null;
    if (ws) ws.close();
    if (reader) reader.cancel().catch(() => {});
    else if (port) port.close().catch(() => {});
  }
  // The way it is held now becomes "straight ahead".
  level() { if (this.pose) this.zero = { roll: this.pose.roll, pitch: this.pose.pitch }; }
  // Asks the board to measure the gyro's resting point again. It has to lie still for this.
  calibrate() {
    if (this.ws && this.ws.readyState === 1) this.ws.send('c');
    else if (this.port && this.port.writable) {
      try {
        const writer = this.port.writable.getWriter();
        const data = new TextEncoder().encode('c');
        writer.write(data).catch(() => {}).finally(() => {
          try { writer.releaseLock(); } catch { /* ignore */ }
        });
      } catch { /* ignore */ }
    }
    this.zero = null;
  }
  stick(axes) {
    if (!this.pose || !this.zero || performance.now() - this.at > 500) return null; // stale: let go of the stick
    return tiltToStick(this.pose, this.zero, axes);
  }
  takeRoll() { const r = this.rolls > 0; this.rolls = 0; return r; }
}
