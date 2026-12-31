// node test/sim.test.mjs
import assert from 'node:assert/strict';
import { createGame, step, forward, leadPoint, targetInSight, waveList, makeRng, RULES, PERKS } from '../game/sim.js';
import { parseLine, splitLines, tiltToStick, makeTapWatcher } from '../game/controller.js';

const DT = 1 / 60;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// A simple pilot: turn to the nearest bandit, keep off the ground, shoot when one is in the sight.
function pilot(g) {
  const p = g.player;
  const e = [...g.enemies].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
  let x = 0, y = 0;
  if (e) {
    const at = leadPoint(p, e, RULES.bulletSpeed), d = { x: at.x - p.x, y: at.y - p.y, z: at.z - p.z };
    x = -wrap(Math.atan2(-d.x, -d.z) - p.yaw) * 3;
    y = Math.atan2(d.y, Math.hypot(d.x, d.z)) / RULES.climb;
  }
  const f = forward(p);
  if (p.y - Math.max(0, g.height(p.x + f.x * 160, p.z + f.z * 160), g.height(p.x, p.z)) < 45) y = 1;
  return { x, y, fire: !!targetInSight(g), roll: 0 };
}
function play(seed, control, seconds) {
  const g = createGame(seed);
  for (let i = 0; i < seconds * 60 && !g.over; i++) {
    step(g, control(g), DT);
    for (const v of [g.player.x, g.player.y, g.player.z, g.player.yaw, g.player.pitch]) assert.ok(Number.isFinite(v));
    assert.ok(g.player.y >= Math.max(0, g.height(g.player.x, g.player.z)), 'never under the ground');
    assert.ok(g.bullets.length < 600);
  }
  return g;
}

const runs = [1, 2, 3, 4, 5, 6, 7, 8].map((s) => play(s, pilot, 240));
for (const g of runs) console.log(`seed ${g.seed}: wave ${g.wave}, kills ${g.kills}, hp ${g.player.hp}, ${g.time.toFixed(0)} s, ${g.over ? 'shot down' : 'still flying'}`);
assert.ok(runs.every((g) => g.kills >= 2), 'a fair pilot scores in every game');

const again = play(3, pilot, 240);
assert.deepEqual([again.kills, again.score, again.time], [runs[2].kills, runs[2].score, runs[2].time], 'same seed, same game');

const idle = [1, 2, 3, 4].map((s) => play(s, () => ({ x: 0, y: 0 }), 400));
for (const g of idle) console.log(`hands off, seed ${g.seed}: ${g.over ? 'down' : 'flying'} after ${g.time.toFixed(0)} s`);
assert.ok(idle.some((g) => g.over), 'the bandits are a real threat');

// Steering signs.
const t = createGame(1); t.waveIn = 1e9;
for (let i = 0; i < 60; i++) step(t, { x: 1, y: 1 }, DT);
assert.ok(t.player.x > 0 && t.player.vy > 0, 'stick right goes right (+x from heading 0), stick up climbs');

// A barrel roll lets bullets through.
const r = createGame(1); r.waveIn = 1e9; step(r, { roll: 1 }, DT);
r.bullets.push({ x: r.player.x, y: r.player.y, z: r.player.z - 5, vx: 0, vy: 0, vz: 340, life: 1, mine: false });
step(r, {}, DT); assert.equal(r.player.hp, 100);

// Holding the trigger overheats the gun, and it cools down again.
const h = createGame(1); h.waveIn = 1e9; h.player.y = 400;
let hot = 0; for (let i = 0; i < 300; i++) { step(h, { fire: true }, DT); hot ||= h.player.hot ? i : 0; }
assert.ok(hot > 120, 'a few seconds of fire first'); for (let i = 0; i < 180; i++) step(h, {}, DT); assert.ok(!h.player.hot);

// A lock, then a missile that hits. An enemy rocket hits too, unless you roll.
const m = createGame(1); m.player.y = 380; for (let i = 0; i < 120 && !m.enemies.length; i++) step(m, {}, DT);
const at = m.player, foe = { ...m.enemies[0], x: at.x, y: at.y, z: at.z - 400, yaw: 0, hp: 60, hpMax: 60, gun: 1e9 }; m.enemies = [foe];
let hits = 0; for (let i = 0; i < 400 && foe.hp === 60; i++) { step(m, { missile: at.lock === 1 }, DT); hits += m.events.filter((e) => e.type === 'boom').length; }
assert.ok(foe.hp < 0 && hits === 1, 'the missile finds its target');
for (const roll of [0, 1]) {
  const k = createGame(1); k.waveIn = 1e9; k.player.y = 380;
  k.missiles.push({ id: 9, mine: false, target: 0, life: 8, x: 0, y: 380, z: 260, vx: 0, vy: 0, vz: -RULES.rocketSpeed });
  for (let i = 0; i < 500 && k.missiles.length; i++) step(k, { roll: Math.hypot(k.missiles[0].x - k.player.x, k.missiles[0].z - k.player.z) < 150 ? roll : 0 }, DT);
  assert.equal(k.player.hp, roll ? 100 : 100 - RULES.rocketDamage);
}

// A warship sits on open water, shoots at you, but not when you skim the waves. It can be sunk.
assert.equal(waveList(4, makeRng(1))[0], 'ship');
let ships = 0;
for (const seed of [1, 2, 3, 4, 5, 6]) {
  const w = createGame(seed); w.wave = 3; w.waveIn = 0; step(w, {}, DT);
  const ship = w.enemies.find((e) => e.kind === 'ship');
  if (!ship) { assert.equal(w.enemies[0].kind, 'gunship', 'no sea near: a gunship comes instead'); continue; }
  ships++; w.enemies = [ship];
  for (let i = 0; i < 1800; i++) { Object.assign(w.player, { x: ship.x + 200, z: ship.z, y: 8, hp: 100 }); step(w, {}, DT); assert.ok(!w.events.some((e) => e.type === 'enemyfire')); assert.ok(w.height(ship.x, ship.z) < 0, 'afloat'); }
  let fired = 0;
  for (let i = 0; i < 600; i++) { Object.assign(w.player, { x: ship.x + 250, z: ship.z, y: 150, hp: 100 }); step(w, {}, DT); fired += w.events.filter((e) => e.type === 'enemyfire').length; }
  assert.ok(fired > 5);
  Object.assign(w.player, { x: ship.x, y: 60, z: ship.z + 350, yaw: 0, pitch: -0.15, hp: 1e6, heat: 0 });
  for (let i = 0; i < 230 && ship.hp > 0; i++) step(w, { y: -0.15, fire: true }, DT);
  assert.ok(ship.hp < ship.hpMax * 0.6, 'guns hurt it');
}
assert.ok(ships >= 3);

// Upgrade rings: three different ones after wave 2, flying straight takes the middle one, flying past takes none.
for (const miss of [false, true]) {
  const u = createGame(1); u.wave = 1; u.waveIn = 0; u.player.y = 380; step(u, {}, DT);
  for (const e of u.enemies) e.hp = 0.1;
  u.enemies.length = 1; const e = u.enemies[0], p = u.player;
  u.bullets.push({ x: e.x, y: e.y, z: e.z, vx: 0, vy: 0, vz: 0, life: 1, mine: true });
  for (let i = 0; i < 5 && !u.rings.length; i++) step(u, {}, DT);
  assert.equal(new Set(u.rings.map((r) => r.perk)).size, 3);
  const middle = u.rings[1].perk; if (miss) p.x += 5000;
  for (let i = 0; i < 1200 && u.rings.length; i++) step(u, {}, DT);
  assert.equal(u.rings.length, 0, 'the rings never stay for good');
  assert.deepEqual(Object.keys(PERKS).filter((k) => p.perks[k]), miss ? [] : [middle]);
  for (let i = 0; i < 200 && !u.enemies.length; i++) step(u, {}, DT);
  assert.equal(u.wave, 3, 'and the next wave comes');
}

// The controller line and the tilt.
assert.deepEqual(parseLine('12.50,-3.00,0,1'), { roll: 12.5, pitch: -3, fire: true });
for (const bad of ['', '# READY', '#{"a":1}', 'nan,1,0,0', '1,2', null]) assert.equal(parseLine(bad), null);
assert.deepEqual(splitLines('1.0,2', '.0,0,1\r\n3.0,4.0,0,0\n5.0'), { lines: ['1.0,2.0,0,1', '3.0,4.0,0,0'], rest: '5.0' });
const zero = { roll: 0, pitch: 0 };
assert.deepEqual(tiltToStick({ roll: 90, pitch: 0 }, zero), { x: 1, y: 0 });
assert.ok(tiltToStick({ roll: 0, pitch: 20 }, zero).y < 0, 'nose down dives');
assert.equal(tiltToStick({ roll: -175, pitch: 0 }, { roll: 175, pitch: 0 }).x > 0, true, 'no jump at 180 degrees');
assert.ok(tiltToStick({ roll: 20, pitch: 0 }, zero, { swap: true }).y > 0);
const tap = makeTapWatcher();
assert.deepEqual([[1, 0], [0, 80], [1, 200], [1, 220], [0, 300], [1, 400], [0, 450], [1, 1000]].map(([d, at]) => tap(!!d, at)),
  [false, false, true, false, false, false, false, false], 'one double tap is one roll');
console.log('all good');
