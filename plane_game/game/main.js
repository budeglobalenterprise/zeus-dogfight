// LiteWing Dogfight - runs the game, reads the controls and draws each frame.
// world.js is the scenery, art.js the planes and effects, hud.js the overlay, sound.js the sound.
import * as THREE from 'three';
import { createGame, step, forward, makeTerrain, RULES, LEVELS, PERKS } from './sim.js';
import { LiteWingLink, DEFAULT_AXES, makeTapWatcher, hasSerial } from './controller.js';
import { makePicture, makeQuality, useTone, PICKS } from '../../shared/gfx.js';
import { makeWorld, skyFor, skyName, VOLUME } from './world.js';
import { makePlane, dropPlane, posePlane, makeEffects, FIRE, SPRAY, WHITE, DARK } from './art.js';
import { sound, startSound, engine, noise, tone } from './sound.js';
import { makeHud } from './hud.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(key, fallback) { try { return { ...fallback, ...JSON.parse(localStorage.getItem(key)) }; } catch { return { ...fallback }; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private window */ } },
};
const axes = store.get('litewing-axes', DEFAULT_AXES);
const setup = store.get('litewing-setup', { level: 'normal', graphics: 'auto' });
if (!PICKS.includes(setup.graphics)) setup.graphics = 'auto';
if (!LEVELS[setup.level]) setup.level = 'normal';
const recordKey = () => (setup.level === 'normal' ? 'litewing-record' : `litewing-record-${setup.level}`);
const record = () => store.get(recordKey(), { best: 0, wave: 0 });
const onBoard = !!window.LITEWING_BOARD || location.hostname === '192.168.4.1' || location.hostname === 'litewing.local';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ------------------------------------------------------------------ scene
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
  if (!renderer.capabilities.isWebGL2) throw new Error('No WebGL 2');
} catch {
  $('result').textContent = 'This browser cannot draw 3D (WebGL 2 is off or missing).';
  $('fly').disabled = true;
  throw new Error('No WebGL 2');
}
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
useTone(THREE, renderer);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 1, 4000);
const picture = makePicture(THREE, renderer, { volume: VOLUME }); // null where the chip cannot do it: then everything is drawn as on Low
const world = makeWorld(scene, renderer, picture), fx = makeEffects(scene, world), hud = makeHud($('over'));
picture?.feed(world.uniforms);
const mine = makePlane('mine');
scene.add(mine);
const bandits = new Map(), wrecks = [], v1 = new THREE.Vector3();
let rich = false; // the whole picture chain is on
const quality = makeQuality(PICKS.includes(new URLSearchParams(location.search).get('graphics')) ? new URLSearchParams(location.search).get('graphics') : setup.graphics, (step) => {
  rich = !!picture && step.name !== 'low';
  renderer.setPixelRatio(Math.min(devicePixelRatio, step.ratio)); renderer.setSize(innerWidth, innerHeight, false);
  world.detail(rich ? step.name : 'low', step.last); if (rich) picture.detail(step.name === 'high');
}, matchMedia('(pointer: coarse)').matches);

// ------------------------------------------------------------------ controls
const keys = new Set();
let keyRoll = 0, keyMissile = false, lastDevice = 'keys';
const link = new LiteWingLink(showLink);
const touch = { steer: null, x: 0, y: 0, fire: null, boost: false, tap: makeTapWatcher() };
const mouse = { on: false, x: 0, y: 0, moved: 0, fire: false };
const pad = { down: [], x: 0, y: 0, fire: false, boost: false, live: false };

// Xbox-style pad: left stick steers, A or RT fires, X missile, LT boost, LB / RB roll, Start pause.
function readPad() {
  const g = [...(navigator.getGamepads?.() || [])].find((p) => p && p.connected && p.buttons.length >= 10);
  pad.live = !!g;
  if (!g) { pad.x = pad.y = 0; pad.fire = pad.boost = false; pad.down = []; return; }
  const held = (i) => g.buttons[i].pressed || g.buttons[i].value > 0.4, now = Array.from({ length: 10 }, (_, i) => held(i));
  const hit = (i) => now[i] && !pad.down[i], ease = (v) => (Math.abs(v) < 0.14 ? 0 : Math.sign(v) * Math.min(1, (Math.abs(v) - 0.14) / 0.82));
  pad.x = ease(g.axes[0]); pad.y = -ease(g.axes[1]); pad.fire = now[0] || now[7]; pad.boost = now[6];
  if (hit(9)) { if (mode === 'menu') fly(); else togglePause(); } else if (hit(0) && mode === 'menu' && document.activeElement === document.body) fly();
  if (mode === 'fly') { if (hit(4)) keyRoll = -1; if (hit(5)) keyRoll = 1; if (hit(2)) keyMissile = true; }
  if (pad.x || pad.y || pad.fire) { lastDevice = 'pad'; mouse.on = false; mouse.moved = 0; }
  pad.down = now;
}

function readInput() {
  let x = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  let y = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  let roll = keyRoll; keyRoll = 0;
  const missile = keyMissile; keyMissile = false;
  if (x || y) { mouse.on = false; mouse.moved = 0; } // keys take over from the mouse
  if (touch.steer !== null) { x = touch.x; y = touch.y; }
  if (!x && !y && (pad.x || pad.y)) ({ x, y } = pad);
  const stick = link.stick(axes);
  if (stick && !x && !y) ({ x, y } = stick);
  if (mouse.on && !stick && !x && !y) ({ x, y } = mouse);
  if (link.takeRoll() && !roll) roll = x < 0 ? -1 : 1;
  const oneButton = (!!stick && link.fire) || touch.fire !== null; // these have no missile button
  return {
    x, y, roll, missile, auto: oneButton, fire: keys.has('Space') || keys.has('KeyF') || pad.fire || mouse.fire || oneButton,
    boost: keys.has('ShiftLeft') || keys.has('ShiftRight') || pad.boost || touch.boost,
  };
}

addEventListener('keydown', (e) => {
  if (e.target.matches?.('input:not([type])')) return;
  if (mode === 'fly' && (e.code === 'Space' || e.code.startsWith('Arrow'))) e.preventDefault();
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  keys.add(e.code); lastDevice = 'keys';
  if (e.code === 'KeyQ') keyRoll = -1;
  if (e.code === 'KeyE') keyRoll = 1;
  if (e.code === 'KeyR' || e.code === 'KeyX') keyMissile = true;
  if (e.code === 'KeyC') link.level();
  if (e.code === 'KeyM') { sound.on = !sound.on; say(sound.on ? 'Sound on' : 'Sound off'); }
  if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); mouse.fire = false; if (mode === 'fly') togglePause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'fly') togglePause(); });

const view = $('view');
view.addEventListener('pointerdown', (e) => {
  if (mode !== 'fly') return;
  if (e.pointerType === 'mouse') { if (e.button === 0) mouse.fire = true; else if (e.button === 2) keyMissile = true; return; }
  lastDevice = 'touch';
  if (e.pointerType === 'touch' && e.clientX < innerWidth / 2) Object.assign(touch, { steer: e.pointerId, sx: e.clientX, sy: e.clientY, x: 0, y: 0 });
  else { touch.fire = e.pointerId; if (touch.tap(true, performance.now())) keyRoll = touch.x < 0 ? -1 : 1; }
});
// The mouse steers once it has clearly moved, so a knock on the desk does not. The further from the middle, the harder the turn.
view.addEventListener('contextmenu', (e) => e.preventDefault());
view.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') {
    if (mode !== 'fly') return;
    mouse.moved += Math.hypot(e.movementX, e.movementY);
    if (!mouse.on && mouse.moved > 60) { mouse.on = true; lastDevice = 'mouse'; }
    const reach = Math.min(innerWidth, innerHeight) * 0.36, ease = (v) => { const k = Math.min(1, Math.max(0, Math.abs(v) / reach - 0.06) / 0.94); return Math.sign(v) * k ** 1.3; };
    mouse.x = ease(e.clientX - innerWidth / 2); mouse.y = ease(innerHeight / 2 - e.clientY);
    return;
  }
  if (e.pointerId !== touch.steer) return;
  const lim = (v) => Math.max(-1, Math.min(1, v / 70));
  touch.x = lim(e.clientX - touch.sx); touch.y = lim(touch.sy - e.clientY);
});
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, (e) => {
  if (e.pointerType === 'mouse' && (e.button === 0 || type === 'pointercancel')) mouse.fire = false;
  if (e.pointerId === touch.steer) { touch.steer = null; touch.x = touch.y = 0; }
  if (e.pointerId === touch.fire) { touch.fire = null; touch.tap(false, performance.now()); }
});

const boostButton = $('boost');
boostButton.hidden = !matchMedia('(pointer: coarse)').matches;
boostButton.addEventListener('pointerdown', (e) => { touch.boost = true; boostButton.setPointerCapture?.(e.pointerId); });
for (const type of ['pointerup', 'pointercancel']) boostButton.addEventListener(type, () => { touch.boost = false; });

function showLink(l) {
  const isUsb = l.mode === 'usb';
  const text = {
    off: 'Not connected.',
    connecting: isUsb ? 'Opening the USB port…' : `Looking for the LiteWing at ${l.address}…`,
    waiting: 'Connected. Keep it still for 2 seconds.',
    live: isUsb ? 'Connected over USB. Tilt it and watch the dot.' : 'Connected. Tilt it and watch the dot.',
    failed: isUsb ? l.note : `${l.note} Is this device on the LiteWing-Dogfight Wi-Fi?`,
  };
  $('linkText').textContent = text[l.state];
  $('linkBadge').textContent = l.state === 'live' ? (isUsb ? 'LiteWing (USB)' : 'LiteWing') : '';
  $('tune').hidden = l.state !== 'live';
  const active = l.state !== 'off' && l.state !== 'failed';
  $('connect').textContent = active && !isUsb ? 'Stop' : 'Connect Wi-Fi';
  $('connectUsb').textContent = active && isUsb ? 'Stop USB' : 'Connect USB';
  $('connect').disabled = active && isUsb;
  $('connectUsb').disabled = !hasSerial() || (active && !isUsb);
}
$('address').value = onBoard ? location.hostname : '192.168.4.1';
if (!hasSerial()) {
  $('connectUsb').disabled = true;
  $('connectUsb').title = 'Web Serial needs Chrome or Edge on localhost or HTTPS.';
}
$('connect').onclick = () => {
  if (link.state !== 'off' && link.state !== 'failed') { link.close(); link.set('off'); return; }
  const address = $('address').value.trim();
  if (/^[\w.-]+$/.test(address)) link.connect(address); else $('linkText').textContent = 'Type the address only, like 192.168.4.1.';
};
$('connectUsb').onclick = () => {
  if (link.state !== 'off' && link.state !== 'failed') { link.close(); link.set('off'); return; }
  link.connectSerial();
};
$('level').onclick = () => link.level();
$('calibrate').onclick = () => link.calibrate();
for (const id of ['swap', 'flipX', 'flipY']) {
  $(id).checked = axes[id];
  $(id).onchange = () => { axes[id] = $(id).checked; store.set('litewing-axes', axes); };
}

// ------------------------------------------------------------------ the loop
let mode = 'menu', game = null, shake = 0, messageUntil = 0, slow = 0, downAt = 0, clock = 0, smokeWait = 0, beepWait = 0, hinted = false, baseFov = 62, flash = 0;
const demo = { height: makeTerrain(11), t: 0 };
const eye = new THREE.Vector3(), look = new THREE.Vector3();

function say(text, ms = 1800) { $('message').textContent = text; messageUntil = performance.now() + ms; }
const small = (text, ms = 2600) => { $('hint').textContent = text; small.until = performance.now() + ms; };

function clearSky() {
  for (const m of bandits.values()) dropPlane(scene, m);
  for (const w of wrecks) dropPlane(scene, w.mesh);
  bandits.clear(); wrecks.length = 0; fx.clear(); fx.hideRibbons();
}
function fly() {
  if (mode === 'paused') { mode = 'fly'; $('menu').hidden = true; keys.clear(); startSound(); return; }
  game = createGame((Math.random() * 2 ** 31) | 0, setup.level);
  clearSky(); world.setSky(0, true);
  eye.set(0, game.player.y + 8, 26); slow = shake = flash = debt = 0; hinted = false;
  mode = 'fly'; $('menu').hidden = true; $('hud').hidden = false; $('over').hidden = false; mine.visible = true;
  keys.clear(); mouse.on = mouse.fire = false; mouse.moved = 0; link.takeRoll(); keyMissile = false; startSound(); say('Bandits ahead', 2200);
  $('fly').blur();
}
function togglePause() {
  if (mode === 'fly') { mode = 'paused'; mouse.fire = false; $('result').textContent = 'Paused.'; $('fly').textContent = 'Carry on'; $('menu').hidden = false; $('levels').hidden = true; }
  else if (mode === 'paused') fly();
}
function finish() {
  mode = 'menu';
  const old = record(), best = game.score > old.best;
  if (best) store.set(recordKey(), { best: game.score, wave: game.wave });
  const aim = game.shots ? Math.round((100 * game.hits) / game.shots) : 0;
  $('result').textContent = `${game.score} points, wave ${game.wave}. ${game.kills} shot down, ${aim}% of shots hit, best run ×${game.bestCombo}. ${best ? 'Your best yet.' : `Best: ${old.best}.`}`;
  $('fly').textContent = 'Fly again'; $('menu').hidden = false; $('levels').hidden = false; $('hud').hidden = $('over').hidden = true; $('fly').focus();
  clearSky(); world.setSky(0, true);
  if (onBoard) fetch('/logbook', { method: 'POST', body: JSON.stringify({ score: game.score, wave: game.wave, kills: game.kills, seconds: Math.ceil(game.time) }) }).catch(() => {});
}
$('fly').onclick = fly;
const showRecord = () => { const r = record(); $('result').textContent = r.best ? `Best so far: ${r.best} points, wave ${r.wave}.` : 'Fly with the keyboard, a mouse, a gamepad or your phone.'; };
for (const input of document.querySelectorAll('input[name=level]')) {
  input.checked = input.value === setup.level;
  input.onchange = () => { setup.level = input.value; store.set('litewing-setup', setup); showRecord(); };
}
for (const input of document.querySelectorAll('input[name=graphics]')) {
  input.checked = input.value === setup.graphics;
  input.onchange = () => { setup.graphics = input.value; store.set('litewing-setup', setup); quality.set(input.value); };
}
showRecord();

function buzz(ms, strength) {
  if (lastDevice === 'touch') navigator.vibrate?.(ms);
  if (pad.live) for (const g of navigator.getGamepads()) g?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength })?.catch?.(() => {});
}
function explode(at, size, drift) {
  fx.burst(at, 2, 1, 13 * size, [FIRE[0]], 0.2, drift); fx.burst(at, Math.round(34 * size), 55 * size, 4.4 * size, FIRE, 1.2, drift); fx.burst(at, 12, 22 * size, 6 * size, DARK, 2, drift);
  if (size > 0.6) fx.ring(at, 46 * size);
  const d = Math.hypot(at.x - game.player.x, at.y - game.player.y, at.z - game.player.z), loud = Math.max(0.25, 1 - d / 900);
  noise(700, 0.9 * Math.max(1, size), 0.75 * loud); noise(140, 0.7, 0.7 * loud);
  shake = Math.max(shake, size * Math.max(0, 1 - d / 260) * 1.4);
}
const missileWord = () => (lastDevice === 'pad' ? 'press X' : lastDevice === 'mouse' ? 'right-click' : lastDevice === 'keys' && !link.stick(axes) ? 'press R' : 'keep firing');

function react(events) {
  const p = game.player;
  for (const e of events) {
    if (e.type === 'fire') {
      const f = forward(p), side = game.shots % 2 ? 1.1 : -1.1;
      noise(p.rapid ? 3200 : 2400, 0.07, 0.15, 'bandpass'); tone(210, 70, 0.05, 0.12, 'square');
      fx.burst({ x: p.x + f.x * 5.5 + Math.cos(p.yaw) * side, y: p.y + f.y * 5.5, z: p.z + f.z * 5.5 - Math.sin(p.yaw) * side }, 1, 2, 1.1, [FIRE[0]], 0.07, { vx: p.vx * 2.2, vy: p.vy * 2.2, vz: p.vz * 2.2 });
    } else if (e.type === 'enemyfire') noise(1500, 0.08, 0.1 * Math.max(0.2, 1 - e.d / 420), 'bandpass');
    else if (e.type === 'hot') { noise(5000, 0.5, 0.12, 'highpass'); small('Gun too hot. Let go for a moment.'); }
    else if (e.type === 'hit') { fx.burst(e, 5, 26, 1.1, FIRE.slice(0, 2), 0.4); noise(900, 0.1, 0.18); tone(1500, 1100, 0.05, 0.07); hud.hit(false); }
    else if (e.type === 'dodge') noise(700, 0.4, 0.12);
    else if (e.type === 'kill') {
      const big = e.kind !== 'fighter' && e.kind !== 'scout';
      explode(e, big ? 1.7 : 1, e); hud.hit(true);
      say(e.combo > 1 ? `+${e.points}  ×${e.combo}` : `+${e.points}`, 1100);
      tone(440 * 1.122 ** (e.combo * 2), 660 * 1.122 ** (e.combo * 2), 0.16, 0.2, 'triangle', 0.05);
      // What is left of it falls burning into the sea.
      const m = bandits.get(e.id);
      if (m && e.kind === 'ship') { bandits.delete(e.id); wrecks.push({ mesh: m, ship: true, x: e.x, y: e.y, z: e.z, yaw: e.yaw, pitch: 0, bank: 0, wait: 0 }); }
      else if (m) { bandits.delete(e.id); wrecks.push({ mesh: m, x: e.x, y: e.y, z: e.z, vx: e.vx * 0.8, vy: e.vy * 0.5 + 6, vz: e.vz * 0.8, yaw: e.yaw, pitch: e.pitch, bank: e.bank, spin: Math.random() < 0.5 ? -5 : 5, wait: 0, size: big ? 1.6 : 1 }); }
      if (e.last && !calm) slow = 1;
    } else if (e.type === 'splash') fx.burst({ ...e, y: Math.max(e.y, 0) }, 3, 12, 0.9, SPRAY, 0.4);
    else if (e.type === 'boom') explode(e, 0.7);
    else if (e.type === 'locked') {
      tone(1250, 1250, 0.09, 0.14, 'square'); tone(1250, 1250, 0.09, 0.14, 'square', 0.12);
      if (!hinted) small(`Locked: ${missileWord()} to send a missile`);
    } else if (e.type === 'launch') { hinted = true; noise(3000, 0.9, 0.4, 'bandpass'); tone(300, 90, 0.5, 0.15, 'sawtooth'); }
    else if (e.type === 'nolock') { tone(220, 180, 0.12, 0.12, 'square'); small(e.empty ? 'No missiles left' : 'No lock yet. Keep a bandit near the sight.', 1500); }
    else if (e.type === 'rocket') small(lastDevice === 'pad' ? 'Rocket: roll with LB or RB when it is close' : link.stick(axes) ? 'Rocket: double-press BOOT when it is close' : lastDevice === 'touch' ? 'Rocket: double-tap the right side when it is close' : 'Rocket: roll with Q or E when it is close', 3200);
    else if (e.type === 'dodged') { say('Rocket dodged +50', 1200); tone(500, 900, 0.2, 0.15); }
    else if (e.type === 'pickup') { say({ repair: 'Hull repaired', missile: '+2 missiles', rapid: 'Rapid fire' }[e.kind], 1300); tone(620, 620, 0.09, 0.16); tone(930, 930, 0.16, 0.16, 'triangle', 0.09); }
    else if (e.type === 'wave') {
      const sky = skyFor(e.wave), turned = e.wave > 1 && sky !== skyFor(e.wave - 1); world.setSky(sky);
      if (e.ship) { say(`Wave ${e.wave}: a warship`, 2400); small('Sink it. Come in low: its guns cannot point down at the waves.', 4200); tone(165, 165, 0.5, 0.18, 'sawtooth'); tone(147, 147, 0.7, 0.18, 'sawtooth', 0.55); }
      else if (e.ace) { say(`Wave ${e.wave}: an ace`, 2400); tone(330, 330, 0.25, 0.16, 'sawtooth'); tone(247, 247, 0.5, 0.16, 'sawtooth', 0.28); }
      else if (e.wave > 1) say(`Wave ${e.wave}: ${e.count} bandits${e.gunship ? ' and a gunship' : ''}`.replace(/\d+ bandits and/, () => `${e.count - 1} ${e.count === 2 ? 'bandit' : 'bandits'} and`), 2200);
      if (turned && !e.ship) small(skyName(sky));
    } else if (e.type === 'clean') small(`Not a scratch: +${e.points}`, 2200);
    else if (e.type === 'rings') { say('Pick an upgrade', 2200); small('Fly through one of the rings', 3500); tone(523, 523, 0.12, 0.14); tone(784, 784, 0.2, 0.14, 'triangle', 0.12); }
    else if (e.type === 'perk') { say(`${PERKS[e.perk].name}${e.level > 1 ? ` ${e.level}` : ''}`, 1600); small(PERKS[e.perk].note, 2400); fx.ring(e, 60); for (const [i, f] of [523, 659, 784, 1046].entries()) tone(f, f, 0.12, 0.15, 'triangle', i * 0.07); }
    else if (e.type === 'roll') noise(600, 0.6, 0.2);
    else if (e.type === 'hurt') {
      shake = Math.max(shake, e.why === 'bullet' ? 0.6 : 1.6); flash = 0.9; noise(400, 0.25, 0.5); buzz(e.why === 'bullet' ? 60 : 200, e.why === 'bullet' ? 0.4 : 0.9);
      if (e.why === 'ground') say('Too low'); else if (e.why === 'ram') say('Collision');
    } else if (e.type === 'down') { explode(e, 1.8); mine.visible = false; fx.hideRibbons(); say('Shot down', 2500); downAt = performance.now(); }
  }
}

function showBars() {
  const p = game.player, set = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };
  $('hull').style.width = `${p.hp}%`; $('hull').className = p.hp < 35 ? 'low' : '';
  set('score', String(game.score)); set('wave', game.wave ? `Wave ${game.wave}` : '');
  set('combo', game.combo > 1 ? `×${game.combo} next` : ''); $('combo').style.opacity = Math.min(1, 0.25 + game.comboT / 3);
  set('missiles', p.missiles ? '▲'.repeat(p.missiles) : 'none');
  const now = performance.now();
  if (now > messageUntil) set('message', '');
  if (now > (small.until || 0)) set('hint', '');
  $('flash').style.opacity = flash;
}

// Smoke and fire that follow things around.
function trailSmoke(dt) {
  const p = game.player;
  for (let i = wrecks.length - 1; i >= 0; i--) {
    const w = wrecks[i];
    if (w.ship) { // it burns, leans over and goes down
      w.y -= 2.6 * dt; w.bank += 0.09 * dt; w.pitch += 0.05 * dt; posePlane(w.mesh, w, 0); w.wait -= dt;
      if (w.wait <= 0) { w.wait = 0.07; fx.smoke(w.x + (Math.random() - 0.5) * 12, Math.max(3, w.y + 6), w.z + (Math.random() - 0.5) * 12, 5, Math.random() < 0.35 ? [FIRE[1], FIRE[2]] : DARK, 2.2); }
      if (w.y < -14) { dropPlane(scene, w.mesh); wrecks.splice(i, 1); }
      continue;
    }
    w.vy -= 26 * dt; w.x += w.vx * dt; w.y += w.vy * dt; w.z += w.vz * dt; w.bank += w.spin * dt; w.pitch = Math.max(-1.3, w.pitch - dt * 0.6);
    posePlane(w.mesh, w, dt * 0.3);
    w.wait -= dt;
    if (w.wait <= 0) { w.wait = 0.035; fx.smoke(w.x, w.y, w.z, 2.6 * w.size, Math.random() < 0.3 ? [FIRE[1], FIRE[2]] : DARK, 1.5); }
    const floor = Math.max(0, game.height(w.x, w.z));
    if (w.y > floor) continue;
    const at = { x: w.x, y: floor + 1, z: w.z };
    if (floor > 0.5) { fx.burst(at, 20, 34, 3.4 * w.size, FIRE, 1); noise(300, 0.7, 0.25); } else { fx.burst(at, 26, 30, 2.6 * w.size, SPRAY, 0.9); fx.ring(at, 16 * w.size); noise(1200, 0.6, 0.2); }
    dropPlane(scene, w.mesh); wrecks.splice(i, 1);
  }
  smokeWait -= dt;
  if (smokeWait > 0) return;
  smokeWait = 0.045;
  for (const m of game.missiles) if (Math.hypot(m.x - camera.position.x, m.y - camera.position.y, m.z - camera.position.z) > 60) fx.smoke(m.x, m.y, m.z, m.mine ? 1.5 : 1.9, m.mine ? WHITE : [WHITE[1], FIRE[2]], 1);
  for (const e of game.enemies) if (e.hp < e.hpMax * 0.5) fx.smoke(e.x, e.y, e.z, 1.5, DARK, 0.9);
  if (!game.over && p.hp < 35) fx.smoke(p.x - p.vx * 0.06, p.y - p.vy * 0.06, p.z - p.vz * 0.06, 0.8, DARK, 0.6);
}

let last = performance.now(), debt = 0;
const DT = 1 / 60;
function frame(now) {
  requestAnimationFrame(frame);
  const before = last, real = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now;
  readPad();
  if (mode === 'menu' && !$('tune').hidden || mode === 'paused') {
    const s = link.stick(axes);
    if (s) $('dot').style.transform = `translate(${s.x * 40}px, ${-s.y * 40}px)`;
    if (link.pose) {
      const r = link.pose.roll, p = link.pose.pitch;
      $('readout').firstChild.textContent = `Roll ${r >= 0 ? '+' : ''}${r.toFixed(1)}° · Pitch ${p >= 0 ? '+' : ''}${p.toFixed(1)}° `;
      $('fireBadge').className = link.fire ? 'on' : '';
    }
  }
  engine(mode === 'fly' && !game.over, game ? game.player.speed / RULES.playerSpeed : 1, game ? game.player.bank : 0);
  if (mode === 'paused') return;
  if (mode === 'fly') quality.pace(now - before);

  // The last bandit of a wave goes down in slow motion.
  slow = Math.max(0, slow - real * 1.25);
  const dt = real * (slow > 0 ? 1 - 0.7 * Math.min(1, slow * 2.5) : 1);
  clock += dt;
  let p, height;
  if (mode === 'fly') {
    debt += dt;
    const input = readInput();
    let ran = false;
    while (debt >= DT) { debt -= DT; react(step(game, input, DT)); input.roll = 0; input.missile = false; ran = true; }
    if (!ran) { keyRoll ||= input.roll; keyMissile ||= input.missile; } // a fast screen draws between steps: keep the press for the next one
    // Between two steps things are drawn a little ahead, so fast screens stay smooth.
    const ahead = (o) => ({ x: o.x + o.vx * debt, y: o.y + o.vy * debt, z: o.z + o.vz * debt, yaw: o.yaw, pitch: o.pitch, bank: o.bank });
    const pl = game.player; p = game.over ? pl : ahead(pl); height = game.height;
    posePlane(mine, p, dt, pl.roll > 0 ? -pl.rollDir * (1 - pl.roll / RULES.rollTime) * Math.PI * 2 : 0, pl.boosting ? 1 : 0.42 + 0.3 * Math.max(0, pl.speed / RULES.playerSpeed - 1));
    const seen = new Set();
    for (const e of game.enemies) {
      seen.add(e.id);
      if (!bandits.has(e.id)) { const m = makePlane(e.kind); bandits.set(e.id, m); scene.add(m); }
      posePlane(bandits.get(e.id), ahead(e), dt, e.dodge > 0 ? (1 - e.dodge / 0.6) * Math.PI * 2 : 0);
    }
    for (const [id, m] of bandits) if (!seen.has(id)) { dropPlane(scene, m); bandits.delete(id); }
    trailSmoke(dt);
    // The rocket alarm beeps faster as it gets closer.
    const rocket = game.missiles.find((m) => !m.mine && m.target !== null);
    beepWait -= dt;
    if (rocket && beepWait <= 0 && !game.over) { const d = Math.hypot(rocket.x - p.x, rocket.y - p.y, rocket.z - p.z); beepWait = Math.max(0.09, Math.min(0.5, d / 700)); tone(d < RULES.rocketDodge ? 1500 : 900, d < RULES.rocketDodge ? 1500 : 900, 0.06, 0.13, 'square'); }

    // The camera sits behind and a little above, leans into turns, and widens with speed.
    const f = forward(p), pace = (pl.speed - RULES.playerSpeed) / RULES.boostSpeed, back = 25 - Math.max(0, pace) * 3;
    eye.lerp(v1.set(p.x - f.x * back, p.y - f.y * back + 7, p.z - f.z * back), 1 - Math.exp(-dt * 11));
    eye.y = Math.max(eye.y, Math.max(0, height(eye.x, eye.z)) + 3);
    const fov = baseFov + Math.max(-4, Math.min(16, pace * 14));
    if (Math.abs(camera.fov - fov) > 0.02) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 5); camera.updateProjectionMatrix(); }
    shake = Math.max(0, shake - dt * 2.5); flash = Math.max(0, flash - real * 3);
    const wobble = calm ? 0 : shake + (pl.boosting ? 0.1 : 0);
    camera.position.set(eye.x + (Math.random() - 0.5) * wobble, eye.y + (Math.random() - 0.5) * wobble, eye.z);
    camera.up.set(Math.sin(p.bank * 0.35) * Math.cos(p.yaw), Math.cos(p.bank * 0.35), -Math.sin(p.bank * 0.35) * Math.sin(p.yaw));
    camera.lookAt(look.set(p.x + f.x * 60, p.y + f.y * 60 + 3, p.z + f.z * 60));
  } else {
    // Behind the menu: a slow flight over some islands.
    demo.t += dt; height = demo.height;
    const z = -demo.t * 30, y = Math.max(90, height(0, z - 60) + 60);
    p = { x: 0, y, z, yaw: 0, pitch: 0, bank: Math.sin(demo.t * 0.5) * 0.15 };
    mine.visible = true; posePlane(mine, p, dt);
    if (camera.fov !== baseFov) { camera.fov = baseFov; camera.updateProjectionMatrix(); }
    camera.up.set(0, 1, 0); camera.position.set(17, y + 6, z + 21); camera.lookAt(-4, y, z - 14);
  }
  world.update(p, height, camera, dt, fx);
  camera.updateMatrixWorld();
  if (mode === 'fly' && !game.over) {
    const pl = game.player;
    mine.updateMatrixWorld();
    fx.drawShadow(p, Math.max(0, height(p.x, p.z)), !rich);
    const hard = Math.max(0, Math.abs(pl.bank) - 0.45) * 1.5; fx.drawVapour(mine, camera, Math.min(1, hard + (pl.roll > 0 ? 0.6 : 0)), pl.boosting ? 1 : 0, dt);
    fx.drawRibbons(mine, Math.min(0.75, Math.max(0, Math.abs(pl.bank) - 0.55) * 1.1 + (pl.boosting ? 0.4 : 0) + (pl.roll > 0 ? 0.5 : 0)), camera, dt);
  }
  fx.draw(mode === 'fly' ? game : null, camera, debt, dt, clock);
  if (rich) { picture.grade.exposure.value = world.exposure; picture.render(scene, camera, world.sun, clock); }
  else { renderer.toneMappingExposure = world.exposure; camera.layers.enableAll(); renderer.render(scene, camera); }
  if (mode === 'fly') {
    showBars(); hud.draw(game, camera, dt, clock);
    if (game.over && now - downAt > 2200) finish();
  }
}

function resize() {
  renderer.setSize(innerWidth, innerHeight, false); hud.resize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = baseFov = camera.aspect < 1 ? 78 : 62;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
requestAnimationFrame(frame);
if (onBoard) link.connect(location.hostname);
window.litewingDogfight = { get game() { return game; }, get mode() { return mode; }, link }; // for the headless test
