// LiteWing Dogfight - planes, tracers, missiles, crates, fire, smoke and vapour.
import * as THREE from 'three';
import { bake, loft, wing, kitMaterial } from '../../shared/models.js';
import { GLSL, noiseTexture, makeParticles, FLAME, SMOKE, SPARK, SPRAY as DROPS } from '../../shared/gfx.js';

const m4 = new THREE.Matrix4(), quat = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
const AHEAD = new THREE.Vector3(0, 0, -1), ONE = new THREE.Vector3(1, 1, 1);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), tube = (a, b, h, n = 14, open = false) => new THREE.CylinderGeometry(a, b, h, n, 1, open).rotateX(-Math.PI / 2); // a: the end towards the nose
const DARK_METAL = { c: 0x3a3d40, m: 0.9, r: 0.38 }, BLACK = { c: 0x0a0b0c, m: 0.2, r: 0.6 }, STEEL = { c: 0x8b8f92, m: 0.85, r: 0.35 };

// ------------------------------------------------------------------ the planes, nose at -z
// Our own designs, not copies of real aircraft. engines: [x, y] of each. Everything else is optional.
function jet({ skin, dark, trim, size = 1, long = 1, wide = 1, engines, sweep = 3.4, chord = 5.2, tip = 1.5, fins = 'pair', canards, stores = 0, belly = 1, bomber }) {
  const paint = { m: 0.35, r: 0.5 }, S = { c: skin, ...paint }, D = { c: dark, ...paint }, T = { c: trim, m: 0.1, r: 0.45 }, parts = [], L = (z) => z * long, two = engines.length > 1, span = 5.7 * wide;
  const both = (make) => { for (const s of [-1, 1]) make(s); };
  // Body: a slim nose that grows into a flat back between the engines
  parts.push({ g: loft(THREE, [[-8.6, 0.03, 0.03, -0.08], [-8.1, 0.16, 0.15, -0.06], [-7.2, 0.36, 0.34, -0.02], [-5.6, 0.62, 0.6, 0.04], [-3.8, 0.8, 0.82, 0.1], [-1.6, 0.9, 0.92 * belly, 0.1, 2.8], [1.2, 1.0, 0.82 * belly, 0.08, 3.4], [4.2, 0.95, 0.62, 0.05, 3.4], [6.4, 0.5, 0.34, 0.05, 2.6]].map(([z, ...r]) => [L(z), ...r]), 18), ...S });
  parts.push({ g: loft(THREE, [[L(-8.62), 0.035, 0.035, -0.08], [L(-7.6), 0.3, 0.27, -0.04]], 14), c: dark, m: 0.1, r: 0.4 });
  parts.push({ g: tube(0.02, 0.035, 1.3, 6), at: [0, -0.08, L(-9)], ...STEEL });
  parts.push({ g: loft(THREE, [[L(-1.9), 0.3, 0.2, 0.92], [L(0.6), 0.36, 0.24, 0.82], [L(4.6), 0.14, 0.12, 0.6]], 10), ...S }); // spine
  // Intakes and engines
  for (const [x, y] of engines) {
    const w = two ? 0.62 : 0.8;
    if (two) parts.push({ g: loft(THREE, [[L(-2.7), w * 0.82, 0.62, y - 0.08, 6], [L(-1.2), w * 0.95, 0.7, y - 0.05, 5], [L(1.6), w, 0.68, y, 3.4], [L(4.8), w * 0.94, 0.64, y, 2.6], [L(6.5), w * 0.86, w * 0.86, y, 2]], 16, x), ...S }, { g: box(w * 1.36, 0.98, 0.1), at: [x, y - 0.08, L(-2.69)], ...BLACK }, { g: box(w * 1.75, 0.07, 0.8), at: [x, y + 0.5, L(-2.85)], rot: [0.12, 0, 0], ...D });
    else both((s) => parts.push({ g: loft(THREE, [[L(-2.4), 0.36, 0.5, y, 5], [L(0.4), 0.42, 0.56, y, 4], [L(3.4), 0.2, 0.4, y, 3]], 12, s * 0.98), ...S }, { g: box(0.56, 0.78, 0.1), at: [s * 0.98, y, L(-2.39)], ...BLACK }));
    const n = L(6.4), e = two ? 0.54 : 0.68;
    parts.push({ g: tube(e * 1.02, e * 0.82, 1.15, 18, true), at: [x, y, n + 0.5], ...DARK_METAL }, { g: tube(e * 0.7, e * 0.78, 1.1, 18, true).scale(-1, 1, 1), at: [x, y, n + 0.5], c: 0x2a211c, m: 0.7, r: 0.6 });
    for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; parts.push({ g: box(e * 0.3, 0.05, 1.0), at: [x + Math.cos(a) * e * 0.93, y + Math.sin(a) * e * 0.93, n + 0.55], rot: [0, 0, a + Math.PI / 2], c: 0x55585a, m: 0.9, r: 0.32 }); }
    parts.push({ g: new THREE.CircleGeometry(e * 0.74, 18), at: [x, y, n + 0.15], c: 0xff8a3a, m: 0, r: 1, e: 1.4 });
  }
  // Wings with leading-edge roots, flaps and tip rails
  const wy = 0.12, wz = L(-0.8);
  both((s) => {
    parts.push({ g: wing(THREE, { x: 0.7, y: wy, z: wz, chord, thick: 0.42 }, { x: span, y: wy - 0.12, z: wz + sweep, chord: tip, thick: 0.12 }, s), ...S });
    parts.push({ g: wing(THREE, { x: 0.5, y: wy + 0.1, z: L(-4.6), chord: 4.4, thick: 0.16 }, { x: 1.5, y: wy, z: wz - 0.1, chord: 1.6, thick: 0.1 }, s), ...S });
    parts.push({ g: wing(THREE, { x: 1.5, y: wy + 0.02, z: wz + chord * 0.86, chord: 0.75, thick: 0.12 }, { x: span * 0.72, y: wy - 0.06, z: wz + sweep * 0.74 + chord * 0.5, chord: 0.6, thick: 0.08 }, s), ...D });
    parts.push({ g: tube(0.09, 0.09, tip * 1.9, 8), at: [s * (span + 0.05), wy - 0.12, wz + sweep + tip * 0.45], ...T });
    parts.push({ g: wing(THREE, { x: two ? 1.35 : 0.5, y: 0.02, z: L(5), chord: 2.1, thick: 0.18 }, { x: two ? 3.4 : 2.6, y: -0.04, z: L(5) + 1.9, chord: 0.8, thick: 0.07 }, s), ...D });
    if (canards) parts.push({ g: wing(THREE, { x: 0.6, y: 0.35, z: L(-4.4), chord: 1.3, thick: 0.12 }, { x: 2.1, y: 0.42, z: L(-3.3), chord: 0.5, thick: 0.05 }, s), ...D });
    if (fins === 'pair') { const x = two ? 1.15 : 0.55; parts.push({ g: wing(THREE, { x, y: 0.45, z: L(3.1), chord: 2.7, thick: 0.18 }, { x: x + 0.85, y: 2.75, z: L(3.1) + 1.9, chord: 1.15, thick: 0.08 }, s), ...D }, { g: wing(THREE, { x: x + 0.72, y: 2.4, z: L(3.1) + 1.6, chord: 1.35, thick: 0.1 }, { x: x + 0.87, y: 2.8, z: L(3.1) + 1.92, chord: 1.15, thick: 0.09 }, s), ...T }); }
    for (let i = 0; i < stores; i++) { // missiles under the wing, each on its rail
      const x = s * (2.1 + i * 1.15), z = wz + 1.7 + i * 0.75;
      parts.push({ g: box(0.1, 0.42, 1.5), at: [x, wy - 0.32, z + 0.3], ...D }, { g: tube(0.1, 0.1, 2.7, 8), at: [x, wy - 0.6, z], c: 0xd6d8d6, m: 0.2, r: 0.45 }, { g: tube(0.01, 0.1, 0.5, 8), at: [x, wy - 0.6, z - 1.6], ...BLACK });
      for (const r of [0, Math.PI / 2]) parts.push({ g: box(0.62, 0.03, 0.42), at: [x, wy - 0.6, z + 1.1], rot: [0, 0, r + 0.785], c: 0xd6d8d6, m: 0.2, r: 0.45 }, { g: box(0.46, 0.03, 0.26), at: [x, wy - 0.6, z - 0.8], rot: [0, 0, r + 0.785], c: 0xd6d8d6, m: 0.2, r: 0.45 });
    }
  });
  if (fins === 'one') parts.push({ g: wing(THREE, { x: 0, y: 0.5, z: L(2.6), chord: 3.4, thick: 0.2 }, { x: 0.01, y: 3.1, z: L(2.6) + 2.3, chord: 1.2, thick: 0.08 }), ...D }, { g: box(0.13, 0.4, 1.3), at: [0, 2.95, L(2.6) + 2.75], ...T });
  if (bomber) { // a gun turret on its back and one below
    for (const y of [1.15, -1.0]) parts.push({ g: new THREE.SphereGeometry(0.62, 14, 10), at: [0, y, 1.6], size: [1, 0.75, 1], c: 0x20282c, m: 0.4, r: 0.15 });
    for (const x of [-0.18, 0.18]) parts.push({ g: tube(0.05, 0.05, 1.7, 8), at: [x, 1.35, 2.6], ...DARK_METAL });
  }
  for (const [x, z] of [[-0.45, 3.2], [0.45, 3.2]]) parts.push({ g: box(0.06, 0.05, 0.5), at: [x, 0.66, L(z)], ...T });
  const g = new THREE.Group(), body = new THREE.Mesh(bake(THREE, parts), kitMaterial(THREE, { panel: 1.5, wear: 0.35 }));
  const glass = new THREE.Mesh(loft(THREE, [[L(-5.7), 0.12, 0.08, 0.55], [L(-5.0), 0.38, 0.36, 0.72], [L(-4.0), 0.47, 0.52, 0.82], [L(-3.0), 0.44, 0.44, 0.86], [L(-1.8), 0.2, 0.18, 0.86]], 16), new THREE.MeshStandardMaterial({ color: 0x2a1c0c, metalness: 0.92, roughness: 0.06, envMapIntensity: 1.5 }));
  body.castShadow = true; g.add(body, glass);
  for (const [x, y] of engines) for (const f of flame(two ? 0.46 : 0.58)) { f.position.set(x, y, L(6.4) + 0.75); g.add(f); }
  g.rotation.order = 'YXZ'; g.scale.setScalar(size);
  return g;
}

// Afterburner: a hot core inside a longer soft flame, with the bright knots of a fast exhaust.
const burn = { time: { value: 0 } };
function flame(r) {
  const make = (wide, long, core) => {
    const geo = new THREE.CylinderGeometry(0.14 * wide, wide, long, 18, 12, true).rotateX(Math.PI / 2).translate(0, 0, long / 2);
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...burn, power: { value: 0.5 }, core: { value: core }, len: { value: long } },
      vertexShader: 'varying float z, face; uniform float len, power; void main(){ z = position.z / len; vec3 p = position; p.z *= 0.35 + power; vec4 e = modelViewMatrix * vec4(p, 1.0); face = abs(dot(normalize(normalMatrix * normal), normalize(-e.xyz))); gl_Position = projectionMatrix * e; }',
      fragmentShader: `varying float z, face; uniform float time, power, core; void main(){ float knot = 0.75 + 0.5 * pow(0.5 + 0.5 * cos(z * 26.0 - 1.0), 3.0) * core, a = pow(1.0 - z, 1.5) * smoothstep(0.0, 0.75, face) * (0.86 + 0.14 * sin(time * 71.0 + z * 9.0));
        vec3 c = mix(vec3(3.2, 1.05, 0.16), vec3(6.0, 4.2, 1.9), core); gl_FragColor = vec4(c * a * knot * (0.25 + power), a); ${GLSL.end} }` }));
    m.layers.set(1); m.renderOrder = 5; m.name = 'flame'; m.frustumCulled = false; return m;
  };
  // From behind you look into the flame: a row of soft discs stands for its depth.
  const g = new THREE.CircleGeometry(1, 20), all = []; for (let i = 0; i < 6; i++) all.push({ g, at: [0, 0, 0.15 + i * 0.55], size: r * (1.5 - i * 0.16), c: 0xffffff, e: i / 6 });
  const discs = new THREE.Mesh(bake(THREE, all), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...burn, power: { value: 0.5 }, r: { value: r } },
    vertexShader: 'attribute vec3 kit; varying vec2 at; varying float k; uniform float power, r; void main(){ k = kit.z; at = position.xy / (r * (1.5 - k * 0.96)); vec3 p = position; p.z *= 0.4 + power; vec4 e = modelViewMatrix * vec4(p, 1.0); k = max(0.0, 1.0 - k) * pow(abs(normalize(normalMatrix * vec3(0.0, 0.0, 1.0)).z), 2.0); gl_Position = projectionMatrix * e; }',
    fragmentShader: `varying vec2 at; varying float k; uniform float time, power; void main(){ float d = length(at), a = smoothstep(1.0, 0.0, d); a *= a * k * (0.9 + 0.1 * sin(time * 63.0)); gl_FragColor = vec4(mix(vec3(3.4, 1.1, 0.18), vec3(5.0, 3.6, 1.7), smoothstep(0.6, 0.1, d)) * a * (0.12 + power * 0.75), a); ${GLSL.end} }` }));
  discs.layers.set(1); discs.renderOrder = 5; discs.name = 'flame'; discs.frustumCulled = false;
  return [make(r, 5.6, 0), make(r * 0.62, 3.4, 1), discs];
}

const LOOKS = {
  mine: { skin: 0x8f979d, dark: 0x4b535a, trim: 0xe2762a, engines: [[-0.78, -0.02], [0.78, -0.02]], stores: 3 },
  fighter: { skin: 0x7c3a2c, dark: 0x3c2622, trim: 0xf0b23a, engines: [[0, 0]], fins: 'one', stores: 1, wide: 0.86, sweep: 4.2, size: 1.2 },
  scout: { skin: 0xc47a2c, dark: 0x45342a, trim: 0xf4ecd8, engines: [[0, 0]], fins: 'pair', canards: true, wide: 0.7, chord: 4.4, sweep: 3.6, long: 0.85, size: 1.1 },
  gunship: { skin: 0x56604a, dark: 0x343b30, trim: 0xc8502f, engines: [[-0.95, -0.05], [0.95, -0.05]], wide: 1.55, sweep: 3.2, chord: 5.8, tip: 2.2, stores: 4, belly: 1.25, bomber: true, size: 1.85 },
  ace: { skin: 0x24252c, dark: 0x101116, trim: 0xe23b3b, engines: [[-0.78, -0.02], [0.78, -0.02]], canards: true, stores: 2, sweep: 4, size: 1.32 },
};

function warship() {
  const parts = [], grey = { c: 0x7b868d, m: 0.35, r: 0.55 }, dark = { c: 0x474f55, m: 0.4, r: 0.6 }, deck = { c: 0x5d5148, m: 0.05, r: 0.9 }, white = { c: 0xb9c1c4, m: 0.2, r: 0.5 };
  const add = (g, at, look, rot) => parts.push({ g, at: [at[0], at[1] - 7, at[2]], rot, ...look }); // the origin sits 7 m above the water
  add(loft(THREE, [[-23, 0.15, 3.0, 2.4, 3], [-19, 1.7, 2.9, 2.0, 3], [-12, 3.8, 2.7, 1.6, 4], [0, 4.7, 2.6, 1.4, 5], [14, 4.6, 2.6, 1.4, 5], [21, 3.9, 2.5, 1.5, 5]], 20), [0, 0, 0], grey);
  add(loft(THREE, [[-22.4, 0.1, 0.5, -0.4], [-12, 3.75, 0.5, -0.4, 4], [0, 4.76, 0.5, -0.4, 5], [20.9, 3.95, 0.5, -0.4, 5]], 20), [0, 0, 0], { c: 0x8c3528, m: 0.1, r: 0.7 });
  add(loft(THREE, [[-20, 1.2, 0.1, 4.55, 4], [-12, 3.5, 0.1, 4.25, 5], [0, 4.4, 0.1, 4.02, 6], [20, 3.7, 0.1, 4.02, 6]], 16), [0, 0, 0], deck);
  add(box(6.4, 2.8, 13), [0, 5.4, 4], white); add(box(5, 2.6, 6.5), [0, 8.1, 1.6], white); add(box(5.06, 0.75, 6.56), [0, 8.7, 1.6], { c: 0x0c1a22, m: 0.7, r: 0.1 }); add(box(6.4, 0.25, 2.2), [0, 9.5, -0.6], grey);
  add(new THREE.CylinderGeometry(1.05, 1.4, 4.2, 14), [0, 8.8, 7.6], dark, [0.12, 0, 0]); add(new THREE.CylinderGeometry(1.1, 1.1, 0.5, 14), [0, 10.9, 7.85], BLACK, [0.12, 0, 0]);
  for (const s of [-1, 1]) for (const k of [-1, 1]) add(new THREE.CylinderGeometry(0.08, 0.16, 8.4, 6), [s * 0.55, 13, 1.6 + k * 0.55], dark, [k * -0.06, 0, s * 0.06]);
  add(box(4.4, 0.16, 0.16), [0, 15.4, 1.6], dark); add(box(2.8, 0.14, 0.14), [0, 16.6, 1.6], dark); add(new THREE.SphereGeometry(0.75, 12, 8), [0, 17.4, 1.6], white); add(box(2.6, 1.1, 0.2), [0, 14.1, 0.9], grey, [0.2, 0, 0]);
  for (const z of [-13.5, 15.5]) { add(new THREE.CylinderGeometry(1.9, 2.2, 0.5, 16), [0, 4.4, z], dark); add(loft(THREE, [[-1.9, 1.0, 0.6, 0, 5], [0, 1.6, 0.85, 0, 5], [1.7, 1.3, 0.75, 0, 5]], 14), [0, 5.4, z], grey); for (const x of [-0.6, 0.6]) add(tube(0.16, 0.22, 5.6, 10), [x, 6.6, z - 3.6], dark, [0.42, 0, 0]); }
  for (const s of [-1, 1]) { for (const z of [-4.5, 12]) { add(box(1.2, 1, 1.6), [s * 3.7, 4.7, z], dark); add(tube(0.07, 0.07, 2.2, 6), [s * 3.7, 5.7, z - 0.9], BLACK, [0.7, 0, 0]); } add(loft(THREE, [[-1.8, 0.1, 0.2, 0.1], [-1, 0.5, 0.4, 0], [1.4, 0.45, 0.38, 0]], 10), [s * 3.9, 5.7, 4], { c: 0xd9622b, m: 0, r: 0.7 }); }
  for (let i = 0; i < 16; i++) for (const s of [-1, 1]) add(box(0.05, 1, 0.05), [s * 4.35, 4.6, -8 + i * 1.85], white);
  for (const s of [-1, 1]) add(box(0.05, 0.05, 28), [s * 4.35, 5.08, 6], white);
  const g = new THREE.Group(), m = new THREE.Mesh(bake(THREE, parts), kitMaterial(THREE, { panel: 3, wear: 0.7 })); m.castShadow = m.receiveShadow = true; g.add(m); g.rotation.order = 'YXZ';
  return g;
}
// Each sort of plane is built once. The copies share its shapes and paint, but not the strength of the flame.
const models = {};
export function makePlane(kind) {
  const g = (models[kind] ||= kind === 'ship' ? warship() : jet(LOOKS[kind])).clone();
  g.userData.flames = g.children.filter((c) => c.name === 'flame');
  for (const f of g.userData.flames) { f.material = f.material.clone(); f.material.uniforms.time = burn.time; f.material.uniforms.power.value = 0.45; }
  return g;
}
export function dropPlane(scene, mesh) { scene.remove(mesh); for (const f of mesh.userData.flames) f.material.dispose(); }
export function posePlane(mesh, p, dt, spin = 0, power = 0.5) {
  mesh.position.set(p.x, p.y, p.z);
  mesh.rotation.set(p.pitch, p.yaw, -p.bank + spin);
  for (const f of mesh.userData.flames) { const v = f.material.uniforms.power; v.value += (power - v.value) * Math.min(1, dt * 7); }
}

export const PERK_COLOR = { guns: '#ffb24d', cooling: '#63d4ea', armour: '#7fe0b0', engine: '#ff8a6b', seeker: '#ffe08a', salvage: '#c9a6ff' };
const stuff = (kind, list) => list.map((c) => Object.assign(new THREE.Color(c), { kind })); // a colour knows what it is made of
export const FIRE = stuff(FLAME, [0xffffff, 0xfff0d8, 0xffdcc0, 0xffffff]), SPRAY = stuff(DROPS, [0xeafcff]), WHITE = stuff(SMOKE, [0xf2eee8, 0xd9d4cc]), DARK = stuff(SMOKE, [0x2c2927, 0x45403d]);
const HOT = new THREE.Color(0xffb45c), MIST = new THREE.Color(0xf4fbff);

export function makeEffects(scene, world) {
  const many = (geo, material, max) => {
    const mesh = new THREE.InstancedMesh(geo, material, max);
    mesh.frustumCulled = false; mesh.count = 0; scene.add(mesh); return mesh;
  };
  const done = (mesh, n) => { mesh.count = n; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; };
  const shine = (hex, k) => new THREE.Color(hex).multiplyScalar(k); // brighter than white, so it glows

  const MAX_BULLETS = 500, tracers = many(new THREE.CapsuleGeometry(0.17, 9, 2, 6).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff }), MAX_BULLETS);
  const MINE = shine(0xffd98a, 5), RAPID = shine(0x8feaff, 5), THEIRS = shine(0xff4a2a, 5);
  tracers.setColorAt(0, MINE);

  const u = world.uniforms, see = Object.fromEntries(['hasScene', 'tScene', 'tDepth', 'uPixel', 'camNear', 'camFar'].map((k) => [k, u[k]]));
  const dust = makeParticles(THREE, { max: 3000, uniforms: { ...see, hazeTint: u.haze, haze: { value: new THREE.Vector2(u.near.value, u.far.value) } } });
  scene.add(dust.mesh);
  const say = (kind, at, d, life, size, c, drag, fall) => dust.emit(kind, at.x, at.y, at.z, d.x, d.y, d.z, life, size, c, drag, fall);

  const rockets = many(bake(THREE, [{ g: tube(0.17, 0.17, 3.4, 10), c: 0xffffff, m: 0.2, r: 0.4 }, { g: tube(0.01, 0.17, 0.7, 10), at: [0, 0, -2.05], ...BLACK }, ...[0.785, 2.356].flatMap((r) => [{ g: box(1.1, 0.04, 0.6), at: [0, 0, 1.4], rot: [0, 0, r], c: 0xffffff, m: 0.2, r: 0.4 }, { g: box(0.8, 0.04, 0.35), at: [0, 0, -1], rot: [0, 0, r], c: 0xffffff, m: 0.2, r: 0.4 }]), { g: new THREE.SphereGeometry(0.22, 8, 6), at: [0, 0, 1.85], c: 0xffc070, m: 0, r: 1, e: 6 }]), kitMaterial(THREE, { panel: 0, wear: 0.1 }), 16);
  rockets.setColorAt(0, MINE); const PALE = new THREE.Color(0xe8ebec), RED = new THREE.Color(0xe0452c);

  // Rings: the shock wave of a big explosion.
  const rings = Array.from({ length: 4 }, () => {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 72), new THREE.MeshBasicMaterial({ color: shine(0xffe2b0, 1.6), transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.visible = false; m.renderOrder = 3; m.userData.age = 9; m.layers.set(1); scene.add(m); return m;
  });
  const blink = new THREE.PointLight(0xffa050, 0, 260, 1.6); blink.layers.enableAll(); scene.add(blink); // explosions light up what is near

  // Without a shadow map (Low), and far above the ground, this disc shows how high the plane is.
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x06141a, transparent: true, depthWrite: false }));
  shadow.renderOrder = 2; shadow.layers.set(1); scene.add(shadow);

  // Ribbons of vapour from the wing tips in hard turns.
  const N = 34, ribbons = [-1, 1].map((side) => {
    const geo = new THREE.BufferGeometry(), index = [];
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 8).fill(1), 4));
    for (let i = 0; i < N - 1; i++) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    geo.setIndex(index);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.layers.set(1); scene.add(mesh);
    return { side, mesh, points: [], wait: 0 };
  });

  // Vapour that a hard turn or the boost squeezes out of the air: a small volume around the plane, marched ray by ray.
  const fog = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, fog: false, side: THREE.BackSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { ...see, uNoise: { value: noiseTexture(THREE) }, turn: { value: 0 }, boost: { value: 0 }, time: u.time, sunTint: u.sunTint, haze: u.haze, top: u.top, eye: { value: new THREE.Vector3() } },
    vertexShader: 'varying vec3 at; varying float deep; void main(){ at = position; vec4 e = modelViewMatrix * vec4(position, 1.0); deep = -e.z; gl_Position = projectionMatrix * e; }',
    fragmentShader: `varying vec3 at; varying float deep; ${GLSL.noise} ${GLSL.behind} ${GLSL.dither} uniform vec3 eye, sunTint, haze, top; uniform float turn, boost, time;
      const vec3 HALF = vec3(6.6, 2.2, 7.5);
      float thick(vec3 p){ float x = abs(p.x), lead = -0.6 + x * 0.62; // the wing's front edge
        float over = smoothstep(lead - 0.5, lead + 0.8, p.z) * smoothstep(lead + 6.5, lead + 1.0, p.z) * smoothstep(1.7, 0.15, abs(p.y - 0.5)) * smoothstep(6.2, 4.6, x) * smoothstep(0.2, 1.4, x);
        float r = length(p.xy), z = p.z + 0.4, cone = smoothstep(0.55, 0.0, abs(r - 1.2 - z * 0.85)) * smoothstep(-0.1, 0.6, z) * smoothstep(4.2, 1.4, z);
        float n = texture(uNoise, vec3(p.xy * 0.13, p.z * 0.045 - time * 0.9)).r; return max(over * turn, cone * boost * 0.7) * smoothstep(0.32, 0.72, n + 0.12); }
      void main(){ vec3 d = normalize(at * HALF - eye), inv = 1.0 / d, a = (-HALF - eye) * inv, b = (HALF - eye) * inv, lo = min(a, b), hi = max(a, b); float t0 = max(max(lo.x, max(lo.y, lo.z)), 0.0), t1 = min(hi.x, min(hi.y, hi.z));
        if (hasScene > 0.5) t1 = min(t1, metres(texture2D(tDepth, gl_FragCoord.xy * uPixel).x) * length(at * HALF - eye) / deep);
        if (t1 <= t0) discard; float dt = (t1 - t0) / 16.0, t = t0 + dt * dither(gl_FragCoord.xy), clear = 1.0;
        for (int i = 0; i < 16; i++, t += dt) clear *= exp(-thick(eye + d * t) * dt * 0.5);
        float k = 1.0 - clear; gl_FragColor = vec4((vec3(dot(sunTint, vec3(0.33))) * 0.2 + haze * 0.25 + top * 0.3) * k, k); ${GLSL.endThin} }`,
  }));
  fog.scale.set(6.6, 2.2, 7.5); fog.renderOrder = 6; fog.layers.set(1); fog.visible = false;

  const crates = new Map(), BALLOON = { repair: 0x58c98a, missile: 0xffb24d, rapid: 0x63d4ea };
  const paint = kitMaterial(THREE, { panel: 0, wear: 0.3 }), silk = {};
  // The upgrade rings.
  const hoops = new Map(), torus = new THREE.TorusGeometry(27, 1.1, 12, 64);
  function crate(kind) {
    const c = BALLOON[kind], P = (w, h, d, at, colour, r = 0.8) => ({ g: box(w, h, d), at, c: colour, m: 0, r }), parts = [P(3, 3, 3, [0, -3, 0], 0xb98a55)];
    for (const y of [-4.3, -1.7]) for (const s of [-1, 1]) parts.push(P(3.2, 0.35, 0.3, [0, y, s * 1.45], 0x7a5630), P(0.3, 0.35, 3.2, [s * 1.45, y, 0], 0x7a5630));
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) parts.push({ g: new THREE.CylinderGeometry(0.05, 0.05, 6.4, 4), at: [x * 2.4, 1.6, z * 2.4], rot: [z * 0.32, 0, -x * 0.32], c: 0xeee6d8, m: 0, r: 1 });
    for (let i = 0; i < 12; i++) parts.push({ g: new THREE.SphereGeometry(5, 3, 8, (i / 12) * 6.2832, 0.5236, 0, 1.5), at: [0, 3.4, 0], size: [1, 0.72, 1], c: i % 2 ? 0xf4efe4 : c, m: 0, r: 0.75, e: 0.14 });
    const m = new THREE.Mesh(silk[kind] ||= bake(THREE, parts), paint); m.castShadow = true; return m;
  }

  return {
    vapour: fog,
    burst(at, count, speed, size, colors, life = 1, drift = null) {
      const kind = colors[0].kind, fire = kind === FLAME, wet = kind === DROPS;
      for (let i = 0; i < count; i++) {
        const d = v2.randomDirection().multiplyScalar(speed * (0.3 + Math.random()));
        if (drift) d.add(v1.set(drift.vx, drift.vy, drift.vz).multiplyScalar(0.45));
        say(kind, at, d, life * (0.5 + Math.random()), size * (0.6 + Math.random()) * (wet ? 0.5 : 1.25), colors[i % colors.length], 1.8, wet ? 22 : fire ? -3 : -2);
        if (fire && speed > 20) say(SPARK, at, v2.randomDirection().multiplyScalar(speed * (0.8 + 1.6 * Math.random())).add(v1.setY(8).setX(0).setZ(0)), 0.5 + life * Math.random(), 0.16 + 0.05 * size, HOT, 0.9, 30);
      }
      if (fire && size > 4) { blink.position.set(at.x, at.y, at.z); blink.intensity = 650 * size; }
    },
    // One puff that swells and then fades away.
    smoke(x, y, z, size, colors, life) { const c = colors[Math.random() * colors.length | 0]; say(c.kind, v1.set(x, y, z), v2.randomDirection().multiplyScalar(2.5), life * 1.25, size * (0.8 + Math.random() * 0.6), c, 1, -2); },
    mist(x, y, z, size) { say(SMOKE, v1.set(x, y, z), v2.randomDirection().multiplyScalar(3).setY(3 + 4 * Math.random()), 1.6 + Math.random(), size * (0.7 + 0.5 * Math.random()), MIST, 0.8, 1.5); },
    ring(at, size) {
      const m = rings.reduce((a, b) => (a.userData.age > b.userData.age ? a : b));
      m.position.set(at.x, at.y, at.z); m.userData.age = 0; m.userData.size = size; m.visible = true;
    },
    clear() { dust.clear(); for (const r of ribbons) r.points.length = 0; for (const [, m] of crates) scene.remove(m); crates.clear(); for (const [, m] of hoops) scene.remove(m); hoops.clear(); for (const m of rings) { m.visible = false; m.userData.age = 9; } blink.intensity = 0; done(tracers, 0); done(rockets, 0); },
    draw(game, camera, ahead, dt, time) {
      burn.time.value = time; blink.intensity *= Math.exp(-dt * 9);
      dust.uniforms.sunTint.value.copy(u.sunTint.value).multiplyScalar(0.3); dust.uniforms.skyTint.value.copy(u.haze.value).lerp(u.top.value, 0.4).multiplyScalar(0.5); dust.tick(dt);
      const bullets = game ? game.bullets : [], missiles = game ? game.missiles : [], drops = game ? game.drops : [];
      const n = Math.min(MAX_BULLETS, bullets.length);
      for (let i = 0; i < n; i++) {
        const b = bullets[i];
        quat.setFromUnitVectors(AHEAD, v2.set(b.vx, b.vy, b.vz).normalize());
        tracers.setMatrixAt(i, m4.compose(v1.set(b.x + b.vx * ahead, b.y + b.vy * ahead, b.z + b.vz * ahead), quat, ONE));
        tracers.setColorAt(i, b.mine ? (game.player.rapid ? RAPID : MINE) : THEIRS);
      }
      done(tracers, n);
      const k = Math.min(16, missiles.length);
      for (let i = 0; i < k; i++) {
        const m = missiles[i], s = m.mine ? 1 : 1.35;
        quat.setFromUnitVectors(AHEAD, v2.set(m.vx, m.vy, m.vz).normalize());
        rockets.setMatrixAt(i, m4.compose(v1.set(m.x + m.vx * ahead, m.y + m.vy * ahead, m.z + m.vz * ahead), quat, v2.set(s, s, s)));
        rockets.setColorAt(i, m.mine ? PALE : RED);
      }
      done(rockets, k);

      const live = new Set();
      for (const c of drops) {
        live.add(c.id);
        if (!crates.has(c.id)) { const g = crate(c.kind); crates.set(c.id, g); scene.add(g); }
        const g = crates.get(c.id); g.position.set(c.x, c.y + Math.sin(time * 2 + c.id) * 1.5, c.z); g.rotation.y = time;
        g.visible = c.life > 5 || Math.sin(time * 14) > -0.3;
      }
      for (const [id, g] of crates) if (!live.has(id)) { scene.remove(g); crates.delete(id); }

      const up = new Set();
      for (const r of game ? game.rings : []) {
        up.add(r.id);
        if (!hoops.has(r.id)) { const m = new THREE.Mesh(torus, new THREE.MeshStandardMaterial({ color: PERK_COLOR[r.perk], emissive: PERK_COLOR[r.perk], emissiveIntensity: 1.7, metalness: 0.6, roughness: 0.3 })); m.position.set(r.x, r.y, r.z); m.rotation.y = Math.atan2(-r.fx, -r.fz); hoops.set(r.id, m); scene.add(m); }
        hoops.get(r.id).scale.setScalar(1 + Math.sin(time * 5) * 0.03);
      }
      for (const [id, m] of hoops) if (!up.has(id)) { scene.remove(m); m.material.dispose(); hoops.delete(id); }

      for (const m of rings) {
        if (!m.visible) continue;
        const t = (m.userData.age += dt) / 0.7;
        if (t >= 1) { m.visible = false; continue; }
        m.quaternion.copy(camera.quaternion); m.scale.setScalar(m.userData.size * (0.15 + 0.85 * Math.sqrt(t))); m.material.opacity = 0.4 * (1 - t);
      }
    },
    drawShadow(p, floor, plain) { // plain: no real shadows
      const up = Math.max(0, p.y - floor); shadow.visible = up < 220 && plain;
      shadow.position.set(p.x, floor + 1.6, p.z); shadow.scale.set(6 + up * 0.03, 1, 5 + up * 0.03); shadow.rotation.y = p.yaw;
      shadow.material.opacity = 0.42 * (1 - up / 220);
    },
    drawVapour(mesh, camera, turn, boost, dt) {
      if (fog.parent !== mesh) mesh.add(fog);
      const f = fog.material.uniforms, k = Math.min(1, dt * 6); f.turn.value += (turn - f.turn.value) * k; f.boost.value += (boost - f.boost.value) * k;
      fog.visible = f.turn.value > 0.03 || f.boost.value > 0.03; mesh.worldToLocal(f.eye.value.copy(camera.position));
    },
    drawRibbons(mesh, strength, camera, dt) {
      for (const r of ribbons) {
        for (const q of r.points) q.age += dt;
        r.wait -= dt;
        const tip = v1.set(r.side * 5.75, 0, 3.6).applyMatrix4(mesh.matrixWorld);
        if (r.wait <= 0 || !r.points.length) { r.wait = 0.028; r.points.unshift({ x: tip.x, y: tip.y, z: tip.z, age: 0, k: strength }); if (r.points.length > N) r.points.pop(); }
        else Object.assign(r.points[0], { x: tip.x, y: tip.y, z: tip.z });
        const pos = r.mesh.geometry.attributes.position, col = r.mesh.geometry.attributes.color, eye = camera.position;
        for (let i = 0; i < N; i++) {
          const q = r.points[Math.min(i, r.points.length - 1)], o = r.points[Math.min(i + 1, r.points.length - 1)];
          v2.set(q.x - eye.x, q.y - eye.y, q.z - eye.z).cross(new THREE.Vector3(q.x - o.x, q.y - o.y, q.z - o.z));
          const l = v2.length(), w = l > 1e-6 ? (0.07 + 0.16 * q.age) / l : 0;
          pos.setXYZ(i * 2, q.x + v2.x * w, q.y + v2.y * w, q.z + v2.z * w); pos.setXYZ(i * 2 + 1, q.x - v2.x * w, q.y - v2.y * w, q.z - v2.z * w);
          const a = i < r.points.length ? q.k * Math.max(0, 1 - q.age / 0.95) : 0;
          col.setW(i * 2, a); col.setW(i * 2 + 1, a);
        }
        pos.needsUpdate = col.needsUpdate = true;
      }
    },
    hideRibbons() { for (const r of ribbons) { r.points.length = 0; const col = r.mesh.geometry.attributes.color; for (let i = 0; i < N * 2; i++) col.setW(i, 0); col.needsUpdate = true; } shadow.visible = false; },
  };
}
