// LiteWing Dogfight - every sound is made in the browser. There are no sound files.
export const sound = { on: true, ctx: null };

export function startSound() {
  if (sound.ctx) { sound.ctx.resume(); return; }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  const ctx = sound.ctx = new Ctx();
  const squash = ctx.createDynamicsCompressor(); squash.connect(ctx.destination);
  sound.out = ctx.createGain(); sound.out.gain.value = 0.5; sound.out.connect(squash);
  const len = ctx.sampleRate, buf = sound.noise = ctx.createBuffer(1, len, ctx.sampleRate), data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  // Two slightly different engines, and the wind.
  const low = ctx.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 280;
  sound.engineGain = ctx.createGain(); sound.engineGain.gain.value = 0; low.connect(sound.engineGain).connect(sound.out);
  sound.engines = [1, 1.013].map((detune) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 72 * detune; o.connect(low); o.start(); return { o, detune }; });
  const wind = ctx.createBufferSource(); wind.buffer = buf; wind.loop = true;
  sound.windTone = ctx.createBiquadFilter(); sound.windTone.type = 'bandpass'; sound.windTone.frequency.value = 500;
  sound.windGain = ctx.createGain(); sound.windGain.gain.value = 0;
  wind.connect(sound.windTone).connect(sound.windGain).connect(sound.out); wind.start();
}

// speed is 1 at cruise. Silent when flying is false.
export function engine(flying, speed = 1, bank = 0) {
  if (!sound.ctx) return;
  const t = sound.ctx.currentTime, on = flying && sound.on;
  sound.engineGain.gain.setTargetAtTime(on ? 0.13 : 0, t, 0.05);
  sound.windGain.gain.setTargetAtTime(on ? 0.05 + Math.max(0, speed - 0.9) * 0.22 : 0, t, 0.08);
  sound.windTone.frequency.setTargetAtTime(380 + speed * 320, t, 0.1);
  for (const e of sound.engines) e.o.frequency.setTargetAtTime((30 + speed * 42 + Math.abs(bank) * 5) * e.detune, t, 0.06);
}

export function noise(freq, time, gain, type = 'lowpass') {
  if (!sound.ctx || !sound.on) return;
  const { ctx } = sound, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
  src.buffer = sound.noise; src.loop = true; f.type = type; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, freq / 5), t + time);
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + time);
  src.connect(f).connect(g).connect(sound.out); src.start(t, Math.random() * 0.5); src.stop(t + time);
}

export function tone(from, to, time, gain, type = 'triangle', wait = 0) {
  if (!sound.ctx || !sound.on) return;
  const { ctx } = sound, o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + wait;
  o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + time);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + time);
  o.connect(g).connect(sound.out); o.start(t); o.stop(t + time);
}
