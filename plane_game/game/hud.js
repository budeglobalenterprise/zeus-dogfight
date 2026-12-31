// LiteWing Dogfight - what is drawn over the view: the sight, bandit markers, radar and gauges.
import { Vector3 } from 'three';
import { forward, targetInSight, KINDS, PERKS, RULES } from './sim.js';
import { PERK_COLOR } from './art.js';

const INK = '#eef6f8', HOT = '#ffb24d', BAD = '#ff6a55', GOOD = '#7fe0b0', COOL = '#63d4ea';
const DROP = { repair: GOOD, missile: HOT, rapid: COOL };
const BIG = new Set(['ace', 'gunship', 'ship']);
const v = new Vector3();

export function makeHud(canvas) {
  const c = canvas.getContext('2d');
  let w = 1, h = 1, hit = 0, hitKill = false;

  const put = (x, y, z, camera) => { // screen place, or null when behind the camera
    v.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
    if (v.z > -1) return null;
    v.applyMatrix4(camera.projectionMatrix);
    return { x: (v.x + 1) * w / 2, y: (1 - v.y) * h / 2, off: Math.abs(v.x) > 0.96 || Math.abs(v.y) > 0.94 };
  };
  const arc = (x, y, r, a, b, color, line) => { c.beginPath(); c.arc(x, y, r, a, b); c.strokeStyle = color; c.lineWidth = line; c.stroke(); };
  const text = (s, x, y, color, size = 13, align = 'center') => { c.font = `600 ${size}px system-ui, sans-serif`; c.textAlign = align; c.fillStyle = color; c.fillText(s, x, y); };

  function radar(g, time) {
    const r = Math.min(66, w * 0.12), x = w - r - 20, y = h - r - 20, p = g.player, cos = Math.cos(p.yaw), sin = Math.sin(p.yaw);
    c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = 'rgba(255,255,255,.8)'; c.fill();
    arc(x, y, r, 0, 7, 'rgba(15,23,42,.45)', 1.5); arc(x, y, r / 2, 0, 7, 'rgba(15,23,42,.2)', 1);
    const at = (o) => {
      const dx = o.x - p.x, dz = o.z - p.z, sx = dx * cos - dz * sin, sy = dx * sin + dz * cos, k = r / 900, l = Math.hypot(sx, sy) * k, s = l > r - 6 ? (r - 6) / l * k : k;
      return [x + sx * s, y + sy * s];
    };
    for (const d of g.drops) { const [a, b] = at(d); c.fillStyle = DROP[d.kind]; c.fillRect(a - 2.5, b - 2.5, 5, 5); }
    for (const q of g.rings) { const [a, b] = at(q); arc(a, b, 3.5, 0, 7, PERK_COLOR[q.perk], 2); }
    for (const e of g.enemies) {
      const [a, b] = at(e), big = BIG.has(e.kind);
      c.fillStyle = BAD; c.beginPath();
      if (big) { c.moveTo(a, b - 6); c.lineTo(a + 6, b); c.lineTo(a, b + 6); c.lineTo(a - 6, b); } else c.arc(a, b, 3.2, 0, 7);
      c.fill();
    }
    if (Math.sin(time * 18) > 0) for (const m of g.missiles) if (!m.mine) { const [a, b] = at(m); c.fillStyle = '#0f172a'; c.fillRect(a - 2, b - 2, 4, 4); }
    c.fillStyle = '#0f172a'; c.beginPath(); c.moveTo(x, y - 6); c.lineTo(x + 4.5, y + 5); c.lineTo(x - 4.5, y + 5); c.fill();
  }

  return {
    resize(width, height) {
      const k = Math.min(devicePixelRatio || 1, 2); w = width; h = height;
      canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); c.setTransform(k, 0, 0, k, 0, 0);
    },
    hit(kill) { hit = kill ? 0.3 : 0.12; hitKill = kill; },
    draw(g, camera, dt, time) {
      c.clearRect(0, 0, w, h);
      const p = g.player, f = forward(p);
      if (g.over) return;
      const aim = targetInSight(g), s = put(p.x + f.x * 300, p.y + f.y * 300, p.z + f.z * 300, camera) || { x: w / 2, y: h / 2 };
      c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 3;

      // Bandits: corners and a health bar in view, an arrow at the edge out of view.
      const edge = Math.min(w, h) * 0.36;
      for (const e of g.enemies) {
        const at = put(e.x, e.y, e.z, camera), big = BIG.has(e.kind), d = Math.hypot(e.x - p.x, e.y - p.y, e.z - p.z);
        if (!at || at.off) {
          v.set(e.x, e.y, e.z).applyMatrix4(camera.matrixWorldInverse);
          const a = Math.atan2(-v.y, v.x);
          c.save(); c.translate(w / 2 + Math.cos(a) * edge, h / 2 + Math.sin(a) * edge); c.rotate(a);
          c.globalAlpha = Math.max(0.45, Math.min(1, 420 / d)); c.fillStyle = BAD;
          c.beginPath(); c.moveTo(big ? 16 : 11, 0); c.lineTo(-6, big ? 12 : 8); c.lineTo(-2, 0); c.lineTo(-6, big ? -12 : -8); c.fill(); c.restore();
          continue;
        }
        const size = Math.max(11, Math.min(90, (KINDS[e.kind].radius * h * 0.95) / d)), locking = p.lockId === e.id && p.lock > 0, color = locking && p.lock === 1 ? HOT : BAD;
        c.strokeStyle = color; c.lineWidth = locking ? 2.2 : 1.5; c.globalAlpha = locking ? 1 : 0.75;
        c.beginPath();
        for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const a = at.x + i * size, b = at.y + j * size, n = size * 0.38; c.moveTo(a - i * n, b); c.lineTo(a, b); c.lineTo(a, b - j * n); }
        c.stroke();
        if (locking) arc(at.x, at.y, size * 1.5 + 6 + (1 - p.lock) * 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p.lock, HOT, 3);
        if (e.hp < e.hpMax || big) {
          const n = Math.max(big ? 46 : 26, size * 1.6);
          c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(at.x - n / 2, at.y - size - 11, n, 4); c.fillStyle = color; c.fillRect(at.x - n / 2, at.y - size - 11, n * Math.max(0, e.hp / e.hpMax), 4);
        }
        if (big) text(KINDS[e.kind].name, at.x, at.y - size - 16, INK);
        text(`${Math.round(d)} m`, at.x, at.y + size + 16, INK, 11);
        c.globalAlpha = 1;
      }
      for (const d of g.drops) {
        const at = put(d.x, d.y, d.z, camera);
        if (at && !at.off) text({ repair: 'Repair', missile: 'Missiles', rapid: 'Rapid fire' }[d.kind], at.x, at.y - Math.max(16, 9 * h / Math.hypot(d.x - p.x, d.z - p.z)), DROP[d.kind], 12);
      }
      for (const r of g.rings) {
        const top = put(r.x, r.y + 33, r.z, camera), low = put(r.x, r.y - 33, r.z, camera);
        if (!top || !low || top.off) continue;
        text(PERKS[r.perk].name + (p.perks[r.perk] ? ` ${p.perks[r.perk] + 1}` : ''), top.x, top.y - 4, '#fff', w > 700 ? 19 : 14);
        if (w > 700) text(PERKS[r.perk].note, low.x, low.y + 14, INK, 13);
      }
      for (const m of g.missiles) {
        if (m.mine || m.target === null) continue;
        const at = put(m.x, m.y, m.z, camera);
        if (at && !at.off) { c.strokeStyle = '#fff'; c.lineWidth = 2; c.strokeRect(at.x - 8, at.y - 8, 16, 16); }
      }

      // The sight. The left arc is the gun's heat, the right one the boost left.
      const color = aim ? HOT : INK;
      if (aim) { const at = put(aim.at.x, aim.at.y, aim.at.z, camera); if (at) { c.strokeStyle = HOT; c.lineWidth = 2; c.strokeRect(at.x - 7, at.y - 7, 14, 14); } }
      arc(s.x, s.y, 21, 0, 7, color, 2); c.fillStyle = color; c.beginPath(); c.arc(s.x, s.y, 2.2, 0, 7); c.fill();
      const heat = p.rapid ? 1 : p.heat, from = Math.PI * 0.75, span = Math.PI / 2;
      if (heat > 0.02) { arc(s.x, s.y, 30, from, from + span, 'rgba(0,0,0,.35)', 5); arc(s.x, s.y, 30, from, from + span * heat, p.rapid ? COOL : p.hot || heat > 0.8 ? BAD : INK, 4); }
      if (p.fuel < 0.995) { arc(s.x, s.y, 30, -Math.PI / 4, Math.PI / 4, 'rgba(0,0,0,.35)', 5); arc(s.x, s.y, 30, Math.PI / 4 - span * p.fuel, Math.PI / 4, p.boosting ? HOT : GOOD, 4); }
      if (p.hot) text('Gun too hot', s.x, s.y + 52, BAD);
      hit = Math.max(0, hit - dt);
      if (hit) {
        c.strokeStyle = hitKill ? BAD : '#fff'; c.lineWidth = 3; c.beginPath();
        for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { c.moveTo(s.x + i * 9, s.y + j * 9); c.lineTo(s.x + i * 17, s.y + j * 17); }
        c.stroke();
      }

      // Warnings, the most urgent only.
      const rocket = g.missiles.find((m) => !m.mine && m.target !== null), blink = Math.sin(time * 16) > -0.4;
      if (rocket) {
        const near = Math.hypot(rocket.x - p.x, rocket.y - p.y, rocket.z - p.z) < RULES.rocketDodge;
        if (near || blink) text(near ? 'Roll now' : 'Rocket coming', w / 2, h * 0.68, near ? '#fff' : BAD, near ? 28 : 20);
      } else if (p.y + f.y * 150 < Math.max(0, g.height(p.x + f.x * 150, p.z + f.z * 150)) + 6 && blink) text('Pull up', w / 2, h * 0.68, BAD, 22);
      c.shadowBlur = 0;
      radar(g, time);
    },
  };
}
