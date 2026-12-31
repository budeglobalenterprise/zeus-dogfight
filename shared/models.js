// Building blocks for the models of both games: shapes, one PBR material for all of them, trees and buildings.
// Everything is made in code. Every function takes THREE, like gfx.js.
import { noiseTexture, GLSL } from './gfx.js';

// A colour as it goes into a shader: linear light, not screen values.
export const glsl = (THREE, hex) => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };

// Joins parts into one geometry. A part: { g, c, at, rot, size, m, r, e } with colour, place, turn, scale, metal 0..1,
// roughness 0..1 and own light. Each corner carries its colour and surface, so a whole model is one draw call.
export function bake(THREE, parts) {
  const pos = [], nor = [], col = [], kit = [], o = new THREE.Object3D(), c = new THREE.Color();
  for (const { g, c: colour, at = [0, 0, 0], rot = [0, 0, 0], size = 1, m = 0.1, r = 0.7, e = 0 } of parts) {
    const k = g.index ? g.toNonIndexed() : g;
    o.position.set(...at); o.rotation.set(...rot); if (Array.isArray(size)) o.scale.set(...size); else o.scale.setScalar(size); o.updateMatrix();
    const p = k.clone().applyMatrix4(o.matrix);
    c.set(colour);
    const n = p.attributes.position.count, P = p.attributes.position.array, N = p.attributes.normal.array;
    const flip = o.matrix.determinant() < 0; // a mirrored part turns its faces inside out: put them right
    for (let i = 0; i < n; i++) { const j = flip ? i - (i % 3) + [0, 2, 1][i % 3] : i; pos.push(P[j * 3], P[j * 3 + 1], P[j * 3 + 2]); nor.push(N[j * 3], N[j * 3 + 1], N[j * 3 + 2]); col.push(c.r, c.g, c.b); kit.push(m, r, e); }
  }
  const out = new THREE.BufferGeometry();
  for (const [name, a] of [['position', pos], ['normal', nor], ['color', col], ['kit', kit]]) out.setAttribute(name, new THREE.Float32BufferAttribute(a, 3));
  return out;
}

// A body from cross-sections along z: [z, half width, half height, y, squareness]. 2 is an ellipse, 5 almost a box.
export function loft(THREE, sections, around = 16, x = 0) {
  const pos = [], index = [], n = sections.length;
  const bend = (v, p) => Math.sign(v) * Math.abs(v) ** (2 / p);
  for (const [z, w, h, y = 0, sq = 2.4] of sections) for (let i = 0; i < around; i++) { const a = (i / around) * Math.PI * 2; pos.push(x + bend(Math.cos(a), sq) * w, y + bend(Math.sin(a), sq) * h, z); }
  for (let s = 0; s < n - 1; s++) for (let i = 0; i < around; i++) { const a = s * around + i, b = s * around + ((i + 1) % around), c = a + around, d = b + around; index.push(a, c, b, b, c, d); }
  for (const [s, turn] of [[0, 1], [n - 1, 0]]) { // both ends are closed
    const at = pos.length / 3; pos.push(x, sections[s][3] || 0, sections[s][0]);
    for (let i = 0; i < around; i++) { const a = s * around + i, b = s * around + ((i + 1) % around); if (turn) index.push(at, a, b); else index.push(at, b, a); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals();
  // Nose at -z looks outward only if the faces wind this way round: check one and turn all if not.
  const p = g.attributes.position, v = g.attributes.normal, i = Math.floor(n / 2) * around;
  if ((p.getX(i) - x) * v.getX(i) < 0) { const a = g.index.array; for (let k = 0; k < a.length; k += 3) [a[k], a[k + 1]] = [a[k + 1], a[k]]; g.computeVertexNormals(); }
  return g;
}

// A wing, fin or tail: from the root to the tip, thickest a third of the way back.
// root and tip: { x, y, z: leading edge, chord, thick }. side -1 mirrors it.
export function wing(THREE, root, tip, side = 1) {
  const pos = [], span = new THREE.Vector3((tip.x - root.x) * side, tip.y - root.y, 0).normalize(), up = new THREE.Vector3(-span.y, span.x, 0);
  if (up.y < 0) up.negate();
  const ring = (s) => [[0, 0], [0.3, 0.5], [0.72, 0.38], [1, 0], [0.72, -0.38], [0.3, -0.5]].map(([f, t]) => new THREE.Vector3(s.x * side + up.x * t * s.thick, s.y + up.y * t * s.thick, s.z + f * s.chord));
  const a = ring(root), b = ring(tip), mid = a.concat(b).reduce((m, v) => m.add(v), new THREE.Vector3()).divideScalar(12);
  const tri = (p, q, r) => { const n = new THREE.Vector3().crossVectors(q.clone().sub(p), r.clone().sub(p)); if (n.dot(p.clone().sub(mid)) < 0) [q, r] = [r, q]; for (const v of [p, q, r]) pos.push(v.x, v.y, v.z); };
  for (let i = 0; i < 6; i++) { const j = (i + 1) % 6; tri(a[i], a[j], b[i]); tri(a[j], b[j], b[i]); }
  for (let i = 1; i < 5; i++) { tri(b[0], b[i], b[i + 1]); tri(a[0], a[i], a[i + 1]); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}

// An armoured block with sloped sides. low and high: the same number of [x, z] corners, at heights y0 and y1.
export function slab(THREE, low, y0, high, y1) {
  const a = low.map(([x, z]) => new THREE.Vector3(x, y0, z)), b = high.map(([x, z]) => new THREE.Vector3(x, y1, z)), pos = [], mid = a.concat(b).reduce((m, v) => m.add(v), new THREE.Vector3()).divideScalar(a.length * 2);
  const tri = (p, q, r) => { const n = new THREE.Vector3().crossVectors(q.clone().sub(p), r.clone().sub(p)); if (n.dot(p.clone().sub(mid)) < 0) [q, r] = [r, q]; for (const v of [p, q, r]) pos.push(v.x, v.y, v.z); };
  a.forEach((_, i) => { const j = (i + 1) % a.length; tri(a[i], a[j], b[i]); tri(a[j], b[j], b[i]); if (i > 1) { tri(a[0], a[i - 1], a[i]); tri(b[0], b[i - 1], b[i]); } });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}

// One material for every baked model. Panel lines, rivets, scratches and dirt come from the place on the model.
// panel: size of a panel in metres, 0 for none. wear: 0..1.
export function kitMaterial(THREE, { panel = 1.6, wear = 0.5, ...rest } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, ...rest });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNoise = { value: noiseTexture(THREE) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 kit; varying vec3 vKit, vAt, vFace;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvKit = kit; vAt = position; vFace = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      ${GLSL.noise} varying vec3 vKit, vAt, vFace;
      float seam(vec2 p){ vec2 c = floor(p); p.x += 0.5 * mod(c.y, 2.0); vec2 f = abs(fract(p) - 0.5), w = fwidth(p) * 1.1 + 0.008; vec2 l = smoothstep(0.5 - w, vec2(0.5), f); return max(l.x, l.y) * clamp(0.03 / max(w.x, w.y), 0.0, 1.0); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 way = abs(vFace); vec2 sheet = way.y > max(way.x, way.z) ? vAt.xz : way.x > way.z ? vAt.zy : vAt.xy;
        float dirt = texture(uNoise, vAt * 0.21).r, fine = texture(uNoise, vAt * 0.9).a, line = ${panel > 0 ? `seam(sheet / vec2(${(panel * 0.8).toFixed(2)}, ${panel.toFixed(2)}))` : '0.0'};
        float worn = smoothstep(0.62, 0.8, dirt * 0.6 + fine * 0.5) * ${wear.toFixed(2)};
        diffuseColor.rgb *= (0.8 + 0.4 * dirt) * (1.0 - 0.6 * line); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.4, 0.38), worn * 0.45 * (1.0 - vKit.z));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vKit.y + (dirt - 0.5) * 0.35 - worn * 0.15 + line * 0.2, 0.05, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(vKit.x + worn * 0.5, 0.0, 1.0);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor * vKit.z;');
  };
  m.customProgramCacheKey = () => `kit${panel}/${wear}`;
  return m;
}

// ------------------------------------------------------------------ foliage
// Trees about 1 high, to be scaled. kit.x tells the material how far a corner moves in the wind.
export function treeGeometry(THREE, kind, seed = 1) {
  let s = seed * 7919 + 1;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), parts = [];
  const rough = (g, k) => { // push the corners about, the same way where corners meet
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), f = 1 + k * Math.sin(x * 9.1 + seed) * Math.sin(y * 7.7 + 1.3) * Math.sin(z * 8.3 + 2.1) * 1.8; p.setXYZ(i, x * f, y * (0.5 + 0.5 * f), z * f); }
    g.computeVertexNormals(); return g;
  };
  const trunk = (r, h, c = 0x5b4030) => parts.push({ g: new THREE.CylinderGeometry(r * 0.55, r, h, 5, 1, true), c, at: [0, h / 2, 0], m: 0, r: 0 });
  if (kind === 'pine') {
    trunk(0.03, 0.4);
    const shades = [0x35663f, 0x3f7647, 0x4a844d, 0x589457];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.ConeGeometry(0.235 - i * 0.048, 0.36 - i * 0.03, 9, 1, true), p = g.attributes.position;
      for (let k = 0; k < p.count; k++) if (p.getY(k) < 0) { const j = k % 10 % 9, f = j % 2 ? 1.16 : 0.8; p.setXYZ(k, p.getX(k) * f, p.getY(k) - (j % 2 ? 0.035 : 0), p.getZ(k) * f); }
      g.computeVertexNormals();
      parts.push({ g, c: shades[i], at: [0, 0.3 + i * 0.185, 0], rot: [0, i * 1.1 + rnd(), 0], m: 0.25 + i * 0.25, r: 1 });
    }
  } else if (kind === 'leaf') {
    trunk(0.035, 0.5, 0x6a4b32);
    for (const [x, y, z, r, c] of [[0, 0.68, 0, 0.27, 0x6a9c4a], [0.17, 0.57, 0.08, 0.19, 0x5e9042], [-0.15, 0.6, -0.1, 0.2, 0x74a751], [0.03, 0.85, -0.03, 0.17, 0x85b65a]])
      parts.push({ g: rough(new THREE.IcosahedronGeometry(1, 1).deleteAttribute('uv'), 0.16), c, at: [x, y, z], rot: [0, rnd() * 6, 0], size: [r, r * 0.86, r], m: y, r: 1 });
  } else if (kind === 'bush') {
    for (const [x, z, r, c] of [[0, 0, 0.42, 0x6d9a4c], [0.32, 0.1, 0.3, 0x7ba753], [-0.26, 0.2, 0.28, 0x5f8c45]]) parts.push({ g: rough(new THREE.IcosahedronGeometry(1, 0).deleteAttribute('uv'), 0.2), c, at: [x, r * 0.55, z], size: [r, r * 0.8, r], m: 0.2, r: 1 });
  } else if (kind === 'cactus') {
    const arm = (x, y, z, r, h, rot = [0, 0, 0]) => parts.push({ g: new THREE.CapsuleGeometry(r, h, 3, 8), c: 0x4a7d45, at: [x, y, z], rot, m: 0, r: 1 });
    arm(0, 0.45, 0, 0.09, 0.8); arm(0.17, 0.42, 0, 0.05, 0.2, [0, 0, 1.4]); arm(0.27, 0.56, 0, 0.05, 0.22); arm(-0.14, 0.32, 0, 0.045, 0.16, [0, 0, 1.4]); arm(-0.22, 0.43, 0, 0.045, 0.18);
  } else if (kind === 'dead') {
    trunk(0.045, 0.62, 0x3a2f2a);
    for (let i = 0; i < 5; i++) parts.push({ g: new THREE.CylinderGeometry(0.006, 0.018, 0.42, 4), c: 0x3a2f2a, at: [Math.cos(i * 2.4) * 0.12, 0.5 + i * 0.07, Math.sin(i * 2.4) * 0.12], rot: [Math.sin(i * 2.4) * 0.8, 0, -Math.cos(i * 2.4) * 0.8], m: 0.3, r: 0 });
  }
  return bake(THREE, parts);
}
// kit.x: sway, kit.y: 1 for leaves. Leaves get ragged edges, and light shines through them.
export function foliageMaterial(THREE, uniforms, { snow = 0, wind = 1, upright = false } = {}) { // upright: lit like the ground it stands on, from both sides (grass)
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms, { uNoise: { value: noiseTexture(THREE) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 kit; uniform float time; varying vec3 vKit, vAt; varying float vSeed;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 root = instanceMatrix[3].xyz; vKit = kit; vAt = position; vSeed = fract(root.x * 0.137 + root.z * 0.311);
        float gust = sin(time * 1.3 + root.x * 0.02 + root.z * 0.017) + 0.5 * sin(time * 3.1 + root.x * 0.11 + position.y * 3.0);
        transformed.x += kit.x * gust * ${(0.022 * wind).toFixed(3)}; transformed.z += kit.x * gust * ${(0.014 * wind).toFixed(3)};`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${GLSL.noise} uniform vec3 sunDir; varying vec3 vKit, vAt; varying float vSeed;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float leaf = texture(uNoise, vAt * 2.3 + vSeed).g, big = texture(uNoise, vAt * 0.9 + vSeed * 3.0).b;
        float facing = abs(dot(normalize(vNormal), normalize(vViewPosition)));
        if (vKit.y > 0.5 && vViewPosition.z < 400.0 && leaf < 0.62 - facing * 1.5) discard;
        diffuseColor.rgb *= mix(1.0, 0.55 + 0.9 * leaf, vKit.y) * (0.8 + 0.4 * vSeed);
        ${snow ? `diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.96), vKit.y * smoothstep(0.35, 0.6, big + (vAt.y - 0.5) * 0.25) * ${snow.toFixed(2)});` : ''}`)
      .replace('#include <normal_fragment_begin>', upright ? 'vec3 normal = normalize(vNormal), nonPerturbedNormal = normal; float faceDirection = 1.0;' : '#include <normal_fragment_begin>')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 toSun = normalize((viewMatrix * vec4(sunDir, 0.0)).xyz); totalEmissiveRadiance += diffuseColor.rgb * vKit.y * (0.07 + 0.35 * pow(max(dot(normalize(-vViewPosition), toSun), 0.0), 3.0));`);
  };
  m.customProgramCacheKey = () => `leaf${snow}/${wind}/${upright}`;
  return m;
}

// ------------------------------------------------------------------ buildings
// For an InstancedMesh of buildingGeometry(): the scale of each copy is the size in metres. Windows follow from it.
export const buildingGeometry = (THREE) => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
export const WALLS = [0xb9b2a6, 0xd8cdb8, 0x9c6a52, 0x8b939c, 0xe4e0d8, 0x5d6a78, 0xc49a74];
export function buildingMaterial(THREE, uniforms) { // uniforms.lamp: 0 by day, 1 at night
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms, { uNoise: { value: noiseTexture(THREE) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMetre, vSide, vSize; varying float vSeed;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vMetre = position * vSize; vSide = normal; vSeed = fract(instanceMatrix[3].x * 0.0173 + instanceMatrix[3].z * 0.0291);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${GLSL.noise} uniform float lamp; varying vec3 vMetre, vSide, vSize; varying float vSeed;
      float pick(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.55); } float pane, lit;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // Whole numbers for the dice, because an interpolated value is not quite the same in every dot
        pane = 0.0; lit = 0.0; float id = floor(vSeed * 997.0 + 0.5) / 997.0; vec3 face = floor(vSide + 0.5); float stain = texture(uNoise, vMetre * 0.045 + id).b;
        diffuseColor.rgb *= 0.78 + 0.44 * stain;
        if (abs(vSide.y) < 0.5) {
          bool side = abs(vSide.x) > 0.5; float wide = side ? vSize.z : vSize.x, u = (side ? vMetre.z : vMetre.x) + wide * 0.5, n = max(1.0, floor(wide / 3.1)), floors = max(1.0, floor(vSize.y / 3.6));
          vec2 g = vec2(u / wide * n, vMetre.y / vSize.y * floors), c = floor(g), f = fract(g); bool glass = vSeed > 0.6 && vSize.y > 24.0;
          vec2 e = fwidth(g) + 0.01, a = glass ? vec2(0.05, 0.12) : vec2(0.24, 0.3), b = glass ? vec2(0.95, 0.97) : vec2(0.76, 0.82);
          vec2 w = smoothstep(a - e, a + e, f) * (1.0 - smoothstep(b - e, b + e, f)); pane = w.x * w.y * step(4.5, vSize.y) * step(0.5, c.y + step(floors, 1.5)) ;
          pane = mix(pane, 0.33 * step(4.5, vSize.y), smoothstep(0.35, 0.9, max(e.x, e.y))); float roll = pick(c + floor(id * 91.0) + (side ? 17.0 : 0.0) + face.x * 3.0 + face.z * 5.0); lit = pane * step(roll, lamp * 0.62) * (0.5 + roll);
          diffuseColor.rgb *= 1.0 - 0.35 * smoothstep(3.0, 0.0, vMetre.y) - 0.25 * step(0.93, f.y) * (1.0 - pane);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.06, 0.08) + 0.05 * roll, pane);
        } else { vec2 rim = vSize.xz * 0.5 - abs(vMetre.xz); diffuseColor.rgb = mix(vec3(0.2, 0.195, 0.19) * (0.7 + 0.6 * stain), diffuseColor.rgb, 1.0 - smoothstep(0.5, 0.6, min(rim.x, rim.y))); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.12, pane);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = pane * 0.65;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += lit * mix(vec3(1.0, 0.62, 0.28), vec3(0.75, 0.86, 1.0), step(0.8, vSeed)) * 2.2;');
  };
  return m;
}
