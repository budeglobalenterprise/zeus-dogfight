// LiteWing Dogfight - the rules of the game, with no drawing in here.
// Written for this repo. Runs in the browser and in Node (test/sim.test.mjs).
//
// Units are metres, seconds and radians. y is up, and heading 0 flies towards -z.
// Every random number comes from the game's own seed, so a seed always gives the same islands.

export const RULES = {
  playerSpeed: 78, bulletSpeed: 340, bulletLife: 1.7,
  yawRate: 1.15, climb: 0.85, ceiling: 420,
  playerRadius: 5,
  fireGap: 0.09, playerDamage: 8, enemyDamage: 4,
  aimCone: 0.11, aimRange: 620,
  rollTime: 0.75, rollRest: 0.9, rollShift: 34,
  diveSpeed: 28, boostSpeed: 46, boostTime: 3.2, boostRefill: 8,
  shotHeat: 0.032, coolRate: 0.42, coolWait: 0.22, coolDone: 0.35, // hold the trigger for ~3 s and the gun overheats
  lockCone: 0.2, lockRange: 850, lockTime: 0.9, missiles: 2, missilesMax: 5,
  missileSpeed: 235, missileTurn: 2.4, missileDamage: 64, missileLife: 6,
  rocketSpeed: 150, rocketTurn: 0.95, rocketDamage: 24, rocketLife: 8, rocketDodge: 190,
  ringAhead: 360, ringGap: 80, ringRadius: 30, ringEvery: 2, perkMax: 3,
  ramDamage: 25, comboTime: 7, comboMax: 5, dropChance: 0.35, dropLife: 26, rapidTime: 8,
};

// Four sorts of bandit. turn and speed are what make them feel different.
export const KINDS = {
  fighter: { name: 'Fighter', hp: 24, speed: 64, turn: 1, radius: 8.5, points: 100, burst: 4, range: 380 },
  scout: { name: 'Scout', hp: 12, speed: 78, turn: 1.45, radius: 7.5, points: 150, burst: 2, range: 330 },
  gunship: { name: 'Gunship', hp: 96, speed: 46, turn: 0.45, radius: 14, points: 300, burst: 5, range: 340 },
  ace: { name: 'Ace', hp: 150, speed: 72, turn: 1.3, radius: 9.5, points: 500, burst: 6, range: 420 },
  ship: { name: 'Warship', hp: 130, speed: 9, turn: 0.12, radius: 17, points: 400, burst: 7, range: 430 },
};

// Upgrades. After every second wave three rings hang ahead: fly through one to take it for the rest of the flight.
export const PERKS = {
  guns: { name: 'Heavy guns', note: 'gun hits 20% harder' },
  cooling: { name: 'Cooling', note: 'gun heats 25% slower' },
  armour: { name: 'Armour', note: '15% less damage' },
  engine: { name: 'Engine', note: '35% more boost' },
  seeker: { name: 'Seeker', note: 'faster lock, +2 missiles' },
  salvage: { name: 'Salvage', note: '+5 hull for each kill' },
};

export const LEVELS = {
  easy: { damage: 0.6, skill: -0.2, repair: 40, score: 0.5, fewer: 1 },
  normal: { damage: 1, skill: 0, repair: 25, score: 1, fewer: 0 },
  hard: { damage: 1.4, skill: 0.15, repair: 12, score: 2, fewer: 0 },
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ islands
// Smooth value noise in four layers says where land is. The sea is at 0; anything below it is under water.
// On land, ridged noise makes sharp crests and valleys, and steps in it make red canyon walls with flat ledges.
// The height between the points of a 15 m grid is the flat triangle that world.js draws, so you hit what you see.
export const CELL = 15, LOT = 40;
export function makeTerrain(seed) {
  const hash = (ix, iz) => {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed | 1, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const noise = (x, z) => {
    const ix = Math.floor(x), iz = Math.floor(z);
    let fx = x - ix, fz = z - iz;
    fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
    const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  };
  const ridge = (x, z) => { // 0 in a valley, 1 on a crest
    let sum = 0, size = 1, weight = 1;
    for (const d of [430, 190, 88]) { const v = 1 - Math.abs(2 * noise(x / d + 3 * size, z / d - 7 * size) - 1), r = v * v * weight; sum += r * size; weight = Math.min(1, r * 1.6); size *= 0.5; }
    return Math.min(1, sum / 1.45);
  };
  const raw = (x, z) => {
    const n = noise(x / 900, z / 900) * 0.55 + noise(x / 380 + 9, z / 380) * 0.27
      + noise(x / 150, z / 150 + 5) * 0.13 + noise(x / 60, z / 60) * 0.05;
    const land = (n - 0.53) * 3.1;
    if (land <= 0) return land * 60;
    const h = (land * land * 210 + land * 40) * (0.75 + 1.15 * ridge(x, z)), tall = 300 * (1 - Math.exp(-h / 300));
    if (tall < 8) return tall;
    const step = 36 + 10 * noise(x / 700 + 50, z / 700), t = (tall - 8) / step, k = Math.floor(t), f = t - k, wall = Math.min(1, Math.max(0, (f - 0.5) / 0.42));
    return 8 + step * (k + wall * wall * (3 - 2 * wall) * 0.88 + f * 0.12);
  };
  const points = new Map(), lots = new Map();
  const point = (ix, iz) => { // height at a point of the grid
    const key = (ix + 32768) * 65536 + iz + 32768;
    let h = points.get(key);
    if (h === undefined) { if (points.size > 400000) points.clear(); points.set(key, h = raw(ix * CELL, iz * CELL)); }
    return h;
  };
  const ground = (x, z) => {
    const gx = x / CELL, gz = z / CELL, ix = Math.floor(gx), iz = Math.floor(gz), fx = gx - ix, fz = gz - iz, b = point(ix + 1, iz), c = point(ix, iz + 1);
    if (fx + fz < 1) { const a = point(ix, iz); return a + (b - a) * fx + (c - a) * fz; }
    const d = point(ix + 1, iz + 1); return d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
  };
  // Harbour towns stand on flat low land. A lot holds one building or none.
  const town = (x, z) => Math.max(0, (noise(x / 520 + 31, z / 520 + 17) - 0.56) / 0.44);
  const lot = (ix, iz) => {
    const key = (ix + 32768) * 65536 + iz + 32768;
    let b = lots.get(key);
    if (b !== undefined) return b;
    if (lots.size > 60000) lots.clear();
    const x = (ix + 0.5) * LOT, z = (iz + 0.5) * LOT, dense = town(x, z), dice = hash(ix * 7 + 5, iz * 13 + 11);
    b = null;
    if (dense > 0 && dice < 0.72 + dense) {
      const at = [[0, 0], [-15, -15], [15, -15], [-15, 15], [15, 15]].map(([i, j]) => ground(x + i, z + j)), low = Math.min(...at), high = Math.max(...at);
      if (low > 3 && high < 18 && high - low < 7) {
        const tall = hash(ix * 3 + 1, iz * 5 + 2), w = 17 + 11 * hash(ix + 91, iz), d = 17 + 11 * hash(ix, iz + 57);
        b = { x, z, w, d, base: low - 2, top: high + 7 + 9 * tall + 62 * dense * tall * tall * tall, dice: hash(ix + 7, iz + 3) };
      }
    }
    lots.set(key, b);
    return b;
  };
  const height = (x, z) => {
    const g = ground(x, z);
    if (g < 3 || g > 18) return g;
    const b = lot(Math.floor(x / LOT), Math.floor(z / LOT));
    return b && Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.d / 2 ? Math.max(g, b.top) : g;
  };
  return Object.assign(height, { point, ground, lot, town });
}

// ------------------------------------------------------------------ helpers
export const forward = (p) => ({
  x: -Math.sin(p.yaw) * Math.cos(p.pitch), y: Math.sin(p.pitch), z: -Math.cos(p.yaw) * Math.cos(p.pitch),
});
const right = (p) => ({ x: Math.cos(p.yaw), y: 0, z: -Math.sin(p.yaw) });
const yawTo = (d) => Math.atan2(-d.x, -d.z);
const pitchTo = (d) => Math.atan2(d.y, Math.hypot(d.x, d.z));

// Where to shoot so that a bullet and a moving target meet.
export function leadPoint(from, target, speed) {
  let t = dist(from, target) / speed;
  for (let i = 0; i < 2; i++) {
    const at = { x: target.x + target.vx * t, y: target.y + target.vy * t, z: target.z + target.vz * t };
    t = dist(from, at) / speed;
  }
  return { x: target.x + target.vx * t, y: target.y + target.vy * t, z: target.z + target.vz * t };
}

// Closest distance between a point and the straight line a bullet flew in one step.
function segmentDistance(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const len = dx * dx + dy * dy + dz * dz || 1;
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz) / len, 0, 1);
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t, p.z - a.z - dz * t);
}

// ------------------------------------------------------------------ the game
export function createGame(seed = 1, level = 'normal') {
  const height = makeTerrain(seed);
  let y = 130;
  for (let z = 0; z > -500; z -= 25) y = Math.max(y, height(0, z) + 70);
  return {
    seed, level, rule: LEVELS[level] || LEVELS.normal, height, rng: makeRng(seed ^ 0x5bd1e995),
    time: 0, wave: 0, waveIn: 1.5, score: 0, kills: 0, over: false, shots: 0, hits: 0,
    combo: 1, comboT: 0, bestCombo: 1, clean: true,
    player: {
      x: 0, y, z: 0, vx: 0, vy: 0, vz: -RULES.playerSpeed, yaw: 0, pitch: 0, bank: 0,
      hp: 100, gun: 0, roll: 0, rollDir: 0, rollRest: 0, safe: 0,
      speed: RULES.playerSpeed, fuel: 1, boosting: false, heat: 0, hot: false, cool: 0,
      missiles: RULES.missiles, lock: 0, lockId: 0, rapid: 0,
      perks: Object.fromEntries(Object.keys(PERKS).map((k) => [k, 0])),
    },
    enemies: [], bullets: [], missiles: [], drops: [], rings: [], events: [], nextId: 1,
  };
}

// Who flies in a wave. Every fifth wave an ace leads it, every third brings a gunship and every fourth a warship.
export function waveList(wave, rng, fewer = 0) {
  const count = Math.max(1, Math.min(1 + wave, 7) - fewer), list = [];
  if (wave % 5 === 0) list.push('ace');
  else if (wave % 3 === 0) list.push('gunship');
  else if (wave % 4 === 0) list.push('ship');
  while (list.length < (wave % 5 ? count : Math.min(count, 4))) list.push(wave > 1 && rng() < 0.35 ? 'scout' : 'fighter');
  return list;
}

// Open sea for a warship: the deepest of some spots ahead, or null over a big island.
function findSea(g) {
  const p = g.player;
  let best = null, depth = -9;
  for (let i = 0; i < 40; i++) {
    const a = p.yaw + (g.rng() - 0.5) * 2.4, d = 500 + g.rng() * 450, x = p.x - Math.sin(a) * d, z = p.z - Math.cos(a) * d;
    const h = Math.max(...[[0, 0], [70, 0], [-70, 0], [0, 70], [0, -70]].map(([i, j]) => g.height(x + i, z + j)));
    if (h < depth) { depth = h; best = { x, z }; }
  }
  return best;
}

function startWave(g) {
  g.wave++; g.clean = true;
  const list = waveList(g.wave, g.rng, g.rule.fewer), p = g.player;
  const sea = list[0] === 'ship' && findSea(g);
  if (list[0] === 'ship' && !sea) list[0] = 'gunship';
  for (const kind of list) {
    const K = KINDS[kind], a = p.yaw + (g.rng() - 0.5) * 1.5, d = 520 + g.rng() * 260;
    const { x, z } = kind === 'ship' ? sea : { x: p.x - Math.sin(a) * d, z: p.z - Math.cos(a) * d };
    const hp = K.hp + (kind === 'scout' ? 0 : Math.min(g.wave * 2, 20)) + (kind === 'ace' ? g.wave * 6 : 0);
    g.enemies.push({
      id: g.nextId++, kind, x, z, y: kind === 'ship' ? 7 : clamp(p.y + (g.rng() - 0.5) * 80, g.height(x, z) + 60, RULES.ceiling - 30),
      vx: 0, vy: 0, vz: 0, yaw: a + Math.PI, pitch: 0, bank: 0,
      hp, hpMax: hp, skill: clamp(0.35 + g.wave * 0.07 + g.rule.skill + (kind === 'ace' ? 0.15 : 0), 0.15, 0.95),
      mode: 'hunt', modeT: 0, turn: g.rng() < 0.5 ? -1 : 1, gun: 1 + g.rng() * 2, burst: 0,
      dodge: 0, dodgeRest: 0, rocket: 5 + g.rng() * 3,
    });
  }
  if (g.wave > 1) {
    p.hp = Math.min(100, p.hp + g.rule.repair);
    p.missiles = Math.min(RULES.missilesMax, p.missiles + 1);
  }
  g.events.push({ type: 'wave', wave: g.wave, count: list.length, ace: list[0] === 'ace', gunship: list[0] === 'gunship', ship: list[0] === 'ship' });
}

function shoot(g, from, dir, mine) {
  g.bullets.push({
    x: from.x + dir.x * 9, y: from.y + dir.y * 9, z: from.z + dir.z * 9,
    vx: dir.x * RULES.bulletSpeed, vy: dir.y * RULES.bulletSpeed, vz: dir.z * RULES.bulletSpeed,
    life: RULES.bulletLife, mine,
  });
}

function hurtPlayer(g, amount, why) {
  const p = g.player;
  if (g.over) return;
  if (why !== 'ground') amount *= g.rule.damage * 0.85 ** p.perks.armour;
  p.hp = Math.max(0, p.hp - amount); g.clean = false;
  g.events.push({ type: 'hurt', why, amount });
  if (p.hp <= 0) { g.over = true; g.events.push({ type: 'down', x: p.x, y: p.y, z: p.z }); }
}

// How far a bandit is from the middle of the sight, and the way to shoot to hit it.
function sightTo(g, e) {
  const p = g.player, f = forward(p), at = leadPoint(p, e, RULES.bulletSpeed), l = dist(p, at) || 1;
  const dir = { x: (at.x - p.x) / l, y: (at.y - p.y) / l, z: (at.z - p.z) / l };
  return { enemy: e, at, dir, d: dist(p, e), angle: Math.acos(clamp(dir.x * f.x + dir.y * f.y + dir.z * f.z, -1, 1)) };
}

// The bandit nearest to the middle of the sight, if one is inside the aim cone.
export function targetInSight(g, cone = RULES.aimCone, range = RULES.aimRange) {
  let best = null, bestAngle = cone;
  for (const e of g.enemies) {
    const s = sightTo(g, e);
    if (s.d <= range && s.d >= 1 && s.angle < bestAngle) { bestAngle = s.angle; best = s; }
  }
  return best;
}

// Keep a bandit near the sight for a moment and a missile locks on to it.
function trackLock(g, dt) {
  const p = g.player, R = RULES;
  const held = g.enemies.find((e) => e.id === p.lockId);
  let aim = held && sightTo(g, held);
  if (!aim || aim.angle > R.lockCone * 1.4 || aim.d > R.lockRange) aim = targetInSight(g, R.lockCone, R.lockRange);
  if (!aim || !p.missiles) { p.lock = Math.max(0, p.lock - dt * 2); if (!p.lock || !held) { p.lock = 0; p.lockId = 0; } return null; }
  if (aim.enemy.id !== p.lockId) { p.lockId = aim.enemy.id; p.lock = 0; }
  if (p.lock < 1) { p.lock = Math.min(1, p.lock + dt / (R.lockTime * 0.7 ** p.perks.seeker)); if (p.lock === 1) g.events.push({ type: 'locked' }); }
  return aim;
}

function launch(g, from, dir, mine, target) {
  const v = mine ? RULES.missileSpeed : RULES.rocketSpeed;
  g.missiles.push({
    id: g.nextId++, mine, target, life: mine ? RULES.missileLife : RULES.rocketLife,
    x: from.x + dir.x * 8, y: from.y + dir.y * 8 - 2, z: from.z + dir.z * 8, vx: dir.x * v, vy: dir.y * v, vz: dir.z * v,
  });
  g.events.push({ type: mine ? 'launch' : 'rocket' });
}

function flyPlayer(g, input, dt) {
  const p = g.player, R = RULES;
  const sx = clamp(input.x || 0, -1, 1), sy = clamp(input.y || 0, -1, 1);
  p.bank += (sx * 1.1 - p.bank) * Math.min(1, dt * 7);
  // Diving gains speed and climbing loses it. Boost adds more, and widens the turns.
  p.boosting = !!input.boost && p.fuel > (p.boosting ? 0 : 0.15);
  const tank = 1 + 0.35 * p.perks.engine;
  p.fuel = clamp(p.fuel + (p.boosting ? -dt / (R.boostTime * tank) : (dt * tank) / R.boostRefill), 0, 1);
  const want = R.playerSpeed - Math.sin(p.pitch) * R.diveSpeed + (p.boosting ? R.boostSpeed : 0);
  p.speed += (want - p.speed) * Math.min(1, dt * (want > p.speed ? 2.4 : 0.9));
  p.yaw = wrap(p.yaw - (p.bank / 1.1) * R.yawRate * Math.min(1.1, Math.sqrt(R.playerSpeed / p.speed)) * dt);
  p.pitch += (sy * R.climb - p.pitch) * Math.min(1, dt * 3.2);
  if (p.y > R.ceiling && p.pitch > 0) p.pitch *= 1 - Math.min(1, dt * 6);

  p.rollRest = Math.max(0, p.rollRest - dt);
  if (input.roll && !p.roll && !p.rollRest) {
    p.roll = R.rollTime; p.rollDir = Math.sign(input.roll);
    g.events.push({ type: 'roll' });
  }
  const f = forward(p), side = right(p);
  let slide = 0;
  if (p.roll > 0) {
    p.roll = Math.max(0, p.roll - dt);
    slide = p.rollDir * (R.rollShift / R.rollTime);
    if (!p.roll) p.rollRest = R.rollRest;
  }
  p.vx = f.x * p.speed + side.x * slide; p.vy = f.y * p.speed; p.vz = f.z * p.speed + side.z * slide;
  p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;

  p.safe = Math.max(0, p.safe - dt);
  const ground = Math.max(0, g.height(p.x, p.z)) + 4;
  if (p.y < ground) {
    p.y = ground + 6; p.pitch = Math.max(p.pitch, 0.6);
    if (!p.safe) { p.safe = 1.2; hurtPlayer(g, 30, 'ground'); }
  }

  p.gun = Math.max(0, p.gun - dt); p.rapid = Math.max(0, p.rapid - dt); p.cool = Math.max(0, p.cool - dt);
  if (!p.cool) p.heat = Math.max(0, p.heat - R.coolRate * dt);
  if (p.hot && p.heat <= R.coolDone) p.hot = false;
  if (input.fire && !p.gun && !p.hot && !g.over) {
    p.gun = R.fireGap * (p.rapid ? 0.7 : 1); p.cool = R.coolWait;
    const aim = targetInSight(g);
    shoot(g, p, aim ? aim.dir : f, true);
    g.shots++; g.events.push({ type: 'fire' });
    if (!p.rapid && (p.heat += R.shotHeat * 0.75 ** p.perks.cooling) >= 1) { p.heat = 1; p.hot = true; g.events.push({ type: 'hot' }); }
  }

  const lock = trackLock(g, dt);
  // auto is for controllers with one button: the missile goes by itself at the targets worth one.
  const worth = lock && (lock.enemy.hp > 40 || lock.d > 300) && !g.missiles.some((m) => m.mine && m.target === lock.enemy.id);
  if (input.missile || (input.auto && input.fire && p.lock === 1 && worth)) {
    if (lock && p.lock === 1) { launch(g, p, f, true, lock.enemy.id); p.missiles--; p.lock = 0; }
    else g.events.push({ type: 'nolock', empty: !p.missiles });
  }
}

// A warship steams slowly round and fills the sky with bursts of flak. Come in low and fast, or use missiles.
function sail(g, e, dt) {
  const p = g.player, K = KINDS.ship, d = dist(e, p), f = forward(e);
  const shore = g.height(e.x + f.x * 90, e.z + f.z * 90) > -5;
  e.yaw = wrap(e.yaw + e.turn * (shore ? 0.5 : K.turn * 0.4) * dt);
  const speed = shore ? 0 : K.speed;
  e.vx = f.x * speed; e.vy = 0; e.vz = f.z * speed; e.x += e.vx * dt; e.z += e.vz * dt;
  if (!g.over && !p.safe && d < K.radius + 4) { p.safe = 1.2; p.pitch = Math.max(p.pitch, 0.6); hurtPlayer(g, RULES.ramDamage, 'ram'); hitEnemy(g, e, 30); if (e.hp <= 0) return; }
  e.gun -= dt;
  if (g.over || e.gun > 0 || d > K.range || p.y < 14) return; // its guns cannot point down at the waves
  if (!e.burst) e.burst = K.burst;
  const from = { x: e.x, y: e.y + 8, z: e.z }, at = leadPoint(from, p, RULES.bulletSpeed), l = dist(from, at) || 1, miss = 0.085 * (1.15 - e.skill);
  shoot(g, from, { x: (at.x - from.x) / l + (g.rng() - 0.5) * miss * 2, y: (at.y - from.y) / l + (g.rng() - 0.5) * miss * 2, z: (at.z - from.z) / l + (g.rng() - 0.5) * miss * 2 }, false);
  g.events.push({ type: 'enemyfire', d });
  e.gun = --e.burst ? 0.1 : 1.9 - e.skill + g.rng();
}

function flyEnemy(g, e, dt) {
  if (e.kind === 'ship') { sail(g, e, dt); return; }
  const p = g.player, d = dist(e, p), K = KINDS[e.kind];
  e.modeT -= dt; e.dodge = Math.max(0, e.dodge - dt); e.dodgeRest -= dt;
  if (e.kind === 'gunship') e.mode = 'circle';
  else if (e.mode === 'hunt' && d < 125) { e.mode = 'break'; e.modeT = 2.2 + g.rng() * 1.6; e.turn = g.rng() < 0.5 ? -1 : 1; }
  else if (e.mode === 'break' && e.modeT <= 0) e.mode = 'hunt';

  let wantYaw, wantPitch;
  if (e.mode === 'hunt') {
    const at = leadPoint(e, p, RULES.bulletSpeed), to = { x: at.x - e.x, y: at.y - e.y, z: at.z - e.z };
    wantYaw = yawTo(to); wantPitch = pitchTo(to);
  } else if (e.mode === 'circle') { // a gunship keeps its distance and lets its turret do the work
    const to = { x: p.x - e.x, y: p.y + 15 - e.y, z: p.z - e.z };
    wantYaw = yawTo(to) + e.turn * clamp(1.9 - d / 330, 0, 1.6); wantPitch = clamp(pitchTo(to), -0.3, 0.3);
  } else {
    wantYaw = e.yaw + e.turn * 0.9; wantPitch = 0.25;
  }
  // Keep clear of the hills ahead, of the ceiling and of each other.
  const f0 = forward(e);
  const floor = Math.max(0, g.height(e.x, e.z), g.height(e.x + f0.x * 130, e.z + f0.z * 130)) + 28;
  if (e.y < floor) wantPitch = Math.max(wantPitch, 0.7);
  if (e.y > RULES.ceiling) wantPitch = Math.min(wantPitch, -0.2);
  for (const o of g.enemies) if (o !== e && dist(o, e) < 40) wantYaw += o.id < e.id ? 0.5 : -0.5;

  const rate = (0.55 + e.skill * 0.55) * K.turn * dt, turn = clamp(wrap(wantYaw - e.yaw), -rate, rate);
  e.yaw = wrap(e.yaw + turn);
  e.pitch += clamp(clamp(wantPitch, -0.8, 0.8) - e.pitch, -rate, rate);
  e.bank += (clamp(-turn / rate, -1, 1) - e.bank) * Math.min(1, dt * 4);
  const f = forward(e);
  const speed = K.speed + clamp((d - 200) / 8, 0, 45); // catches up when left behind
  e.vx = f.x * speed; e.vy = f.y * speed; e.vz = f.z * speed;
  e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt;
  const ground = Math.max(0, g.height(e.x, e.z)) + 6;
  if (e.y < ground) e.y = ground;

  // Flying into a bandit hurts both.
  if (!g.over && !p.safe && d < RULES.playerRadius + K.radius * 0.6) {
    p.safe = 1.2; hurtPlayer(g, RULES.ramDamage, 'ram'); hitEnemy(g, e, 60);
    if (e.hp <= 0) return;
  }

  // Short bursts, a little off target. Better bandits miss by less. A gunship's turret points anywhere.
  e.gun -= dt; e.rocket -= dt;
  const to = { x: p.x - e.x, y: p.y - e.y, z: p.z - e.z }, turret = e.kind === 'gunship';
  const off = turret ? 0 : Math.hypot(wrap(yawTo(to) - e.yaw), pitchTo(to) - e.pitch);
  if ((e.mode === 'hunt' || turret) && d < K.range && e.gun <= 0 && off < 0.28 && !g.over) {
    if (!e.burst) e.burst = K.burst;
    const at = leadPoint(e, p, RULES.bulletSpeed), l = dist(e, at) || 1, miss = (turret ? 0.075 : 0.05) * (1.15 - e.skill);
    shoot(g, e, {
      x: (at.x - e.x) / l + (g.rng() - 0.5) * miss * 2, y: (at.y - e.y) / l + (g.rng() - 0.5) * miss * 2,
      z: (at.z - e.z) / l + (g.rng() - 0.5) * miss * 2,
    }, false);
    g.events.push({ type: 'enemyfire', d });
    e.gun = --e.burst ? 0.13 : 1.7 - e.skill + g.rng();
  }
  // Aces, and later ordinary fighters, send a rocket. Only one is in the air at a time.
  if ((e.kind === 'ace' || (g.wave >= 7 && e.kind === 'fighter')) && e.rocket <= 0 && e.mode === 'hunt' && d > 170 && d < 520
    && off < 0.5 && !g.over && !g.missiles.some((m) => !m.mine)) {
    e.rocket = 7 + g.rng() * 5;
    launch(g, e, f, false, 0);
  }
}

function hitEnemy(g, e, damage) {
  if (e.hp <= 0) return;
  const wasAt = { x: e.x, y: e.y, z: e.z };
  e.hp -= damage;
  if (e.hp > 0) {
    g.events.push({ type: 'hit', ...wasAt });
    // Good bandits do not sit still while they are being hit, and an ace rolls out of the way.
    if (e.kind === 'ace' && e.dodgeRest <= 0) { e.dodge = 0.6; e.dodgeRest = 3.6; g.events.push({ type: 'dodge' }); }
    else if (e.mode === 'hunt' && g.rng() < e.skill * 0.25) { e.mode = 'break'; e.modeT = 1.3; e.turn = -e.turn; }
    return;
  }
  const K = KINDS[e.kind], points = Math.round(K.points * g.wave * g.combo * g.rule.score);
  g.kills++; g.score += points; g.player.hp = Math.min(100, g.player.hp + 5 * g.player.perks.salvage);
  g.events.push({
    type: 'kill', ...wasAt, id: e.id, kind: e.kind, points, combo: g.combo, last: g.enemies.every((o) => o.hp <= 0),
    vx: e.vx, vy: e.vy, vz: e.vz, yaw: e.yaw, pitch: e.pitch, bank: e.bank,
  });
  g.bestCombo = Math.max(g.bestCombo, g.combo);
  g.combo = Math.min(RULES.comboMax, g.combo + 1); g.comboT = RULES.comboTime;
  if (e.kind === 'ace' || e.kind === 'gunship' || e.kind === 'ship' || g.rng() < RULES.dropChance) {
    const r = g.rng(), kind = g.player.hp < 45 || r < 0.4 ? 'repair' : r < 0.75 ? 'missile' : 'rapid';
    g.drops.push({ id: g.nextId++, kind, ...wasAt, life: RULES.dropLife });
  }
}

function flyBullets(g, dt) {
  const p = g.player;
  g.bullets = g.bullets.filter((b) => {
    const from = { x: b.x, y: b.y, z: b.z };
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.life -= dt;
    if (b.life <= 0) return false;
    if (b.y < Math.max(0, g.height(b.x, b.z))) { g.events.push({ type: 'splash', x: b.x, y: b.y, z: b.z }); return false; }
    if (!b.mine) {
      if (g.over || segmentDistance(p, from, b) > RULES.playerRadius) return true;
      if (p.roll > 0) return true; // a barrel roll dodges bullets
      hurtPlayer(g, RULES.enemyDamage, 'bullet');
      return false;
    }
    for (const e of g.enemies) {
      if (e.hp <= 0 || e.dodge > 0 || segmentDistance(e, from, b) > KINDS[e.kind].radius) continue;
      g.hits++; hitEnemy(g, e, RULES.playerDamage * (p.rapid ? 1.5 : 1) * (1 + 0.2 * p.perks.guns));
      return false;
    }
    return true;
  });
}

function flyMissiles(g, dt) {
  const p = g.player, R = RULES;
  g.missiles = g.missiles.filter((m) => {
    const goal = m.target === null || (!m.mine && g.over) ? null : m.mine ? g.enemies.find((e) => e.id === m.target && e.hp > 0) : p;
    const speed = m.mine ? R.missileSpeed : R.rocketSpeed, from = { x: m.x, y: m.y, z: m.z };
    m.life -= dt;
    if (goal) {
      // Turn the way it flies towards the meeting point, no faster than it can.
      const at = leadPoint(m, goal, speed), l = dist(m, at) || 1;
      const d = { x: m.vx / speed, y: m.vy / speed, z: m.vz / speed }, w = { x: (at.x - m.x) / l, y: (at.y - m.y) / l, z: (at.z - m.z) / l };
      const dot = clamp(d.x * w.x + d.y * w.y + d.z * w.z, -1, 1), a = Math.min(Math.acos(dot), (m.mine ? R.missileTurn : R.rocketTurn) * dt);
      const s = Math.sqrt(1 - dot * dot);
      if (s > 1e-4) for (const k of ['x', 'y', 'z']) m['v' + k] = (d[k] * Math.cos(a) + ((w[k] - d[k] * dot) / s) * Math.sin(a)) * speed;
    }
    m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt;
    const boom = () => { g.events.push({ type: 'boom', x: m.x, y: m.y, z: m.z }); return false; };
    if (m.life <= 0 || m.y < Math.max(0, g.height(m.x, m.z))) return boom();
    if (!goal) return true;
    if (!m.mine && p.roll > 0 && dist(m, p) < R.rocketDodge) { // a barrel roll shakes it off
      m.target = null; m.life = Math.min(m.life, 1.5); g.score += 50; g.events.push({ type: 'dodged' });
      return true;
    }
    if (segmentDistance(goal, from, m) > (m.mine ? KINDS[goal.kind].radius : R.playerRadius) + 3) return true;
    if (m.mine) hitEnemy(g, goal, R.missileDamage); else hurtPlayer(g, R.rocketDamage, 'rocket');
    return boom();
  });
}

function floatDrops(g, dt) {
  const p = g.player;
  g.drops = g.drops.filter((c) => {
    c.life -= dt;
    c.y = Math.max(c.y - 5 * dt, Math.max(0, g.height(c.x, c.z)) + 45);
    const d = dist(c, p);
    if (d < 90) { const k = Math.min(1, (dt * 95) / d); c.x += (p.x - c.x) * k; c.y += (p.y - c.y) * k; c.z += (p.z - c.z) * k; }
    if (d > 22 || g.over) return c.life > 0;
    if (c.kind === 'repair') p.hp = Math.min(100, p.hp + 35);
    else if (c.kind === 'missile') p.missiles = Math.min(RULES.missilesMax, p.missiles + 2);
    else { p.rapid = RULES.rapidTime; p.heat = 0; p.hot = false; }
    g.events.push({ type: 'pickup', kind: c.kind });
    return false;
  });
}

// Three rings side by side ahead of the plane, each with a different upgrade that is not full yet.
function hangRings(g) {
  const p = g.player, R = RULES, left = Object.keys(PERKS).filter((k) => p.perks[k] < R.perkMax), f = { x: -Math.sin(p.yaw), z: -Math.cos(p.yaw) };
  const cx = p.x + f.x * R.ringAhead, cz = p.z + f.z * R.ringAhead, spots = [-1, 0, 1].map((i) => ({ x: cx - f.z * i * R.ringGap, z: cz + f.x * i * R.ringGap }));
  let y = clamp(p.y, 60, R.ceiling - 40);
  for (const s of spots) y = Math.max(y, g.height(s.x, s.z) + R.ringRadius + 25);
  for (let k = 0.2; k < 1; k += 0.2) y = Math.max(y, g.height(p.x + f.x * R.ringAhead * k, p.z + f.z * R.ringAhead * k) + 25); // no hill in the way
  g.rings = spots.slice(0, left.length).map((s) => ({ id: g.nextId++, perk: left.splice(Math.floor(g.rng() * left.length), 1)[0], ...s, y, fx: f.x, fz: f.z, life: 14 }));
  if (g.rings.length) g.events.push({ type: 'rings' });
}

function passRings(g, from, dt) {
  const p = g.player;
  let taken = null, behind = false;
  for (const r of g.rings) {
    r.life -= dt;
    const side = (o) => (o.x - r.x) * r.fx + (o.z - r.z) * r.fz, a = side(from), b = side(p);
    if (b > 40 || r.life <= 0) behind = true;
    if (a < 0 && b >= 0) { const k = a / (a - b), at = (n) => from[n] + (p[n] - from[n]) * k; if (Math.hypot(at('x') - r.x, at('y') - r.y, at('z') - r.z) < RULES.ringRadius) taken = r; }
  }
  if (taken) {
    p.perks[taken.perk]++;
    if (taken.perk === 'seeker') p.missiles = Math.min(RULES.missilesMax, p.missiles + 2);
    g.events.push({ type: 'perk', perk: taken.perk, level: p.perks[taken.perk], x: taken.x, y: taken.y, z: taken.z });
  }
  if (taken || behind) { g.rings = []; g.waveIn = Math.min(g.waveIn, 1.2); }
}

// Moves the game on by dt. input: { x: -1 left..1 right, y: -1 dive..1 climb, fire, roll: -1 | 0 | 1,
//   boost, missile: pressed now, auto: missiles go by themselves while firing }
export function step(g, input, dt) {
  g.events.length = 0;
  g.time += dt;
  const was = { x: g.player.x, y: g.player.y, z: g.player.z };
  if (!g.over) flyPlayer(g, input, dt);
  if (g.rings.length && !g.over) passRings(g, was, dt);
  else if (!g.enemies.length && !g.over) {
    g.waveIn -= dt;
    if (g.waveIn <= 0) { startWave(g); g.waveIn = 3; }
  }
  if (g.comboT > 0 && (g.comboT -= dt) <= 0) g.combo = 1;
  const flying = g.enemies.length;
  for (const e of g.enemies) if (e.hp > 0) flyEnemy(g, e, dt);
  flyBullets(g, dt);
  flyMissiles(g, dt);
  floatDrops(g, dt);
  g.enemies = g.enemies.filter((e) => e.hp > 0);
  if (flying && !g.enemies.length && !g.over && g.clean) {
    const points = Math.round(100 * g.wave * g.rule.score); g.score += points;
    g.events.push({ type: 'clean', points });
  }
  if (flying && !g.enemies.length && !g.over && g.wave % RULES.ringEvery === 0) hangRings(g);
  return g.events;
}
