// LiteWing Dogfight - the sky, the sea, the canyon islands with their trees, waterfalls and towns.
import * as THREE from 'three';
import { makeRng, CELL, LOT } from './sim.js';
import { GLSL, makeWaves, noiseTexture } from '../../shared/gfx.js';
import { glsl, treeGeometry, foliageMaterial, buildingGeometry, buildingMaterial, WALLS } from '../../shared/models.js';

// The light changes every five waves. lamp: how many windows are lit.
const SKIES = [
  { name: 'Evening', haze: 0xe9bc96, mid: 0x86a9bd, top: 0x2a5f92, sun: 0xffc48c, sunPower: 4.4, sky: 0.75, sea: 0x0b5f73, glow: 0x3aa5a8, dir: [-0.6, 0.34, -0.72], stars: 0, lamp: 0.35, exposure: 1.02, cover: 0.5 },
  { name: 'Clear day', haze: 0xbfdcea, mid: 0x5fa6dc, top: 0x1a5cae, sun: 0xfff0d2, sunPower: 4.8, sky: 0.9, sea: 0x07687f, glow: 0x20a9a6, dir: [0.45, 0.8, -0.4], stars: 0, lamp: 0.03, exposure: 0.95, cover: 0.46 },
  { name: 'Moonlight', haze: 0x2f4a6b, mid: 0x182d4d, top: 0x081022, sun: 0xa9c4ff, sunPower: 1.7, sky: 0.8, sea: 0x04243a, glow: 0x0d4a5e, dir: [0.3, 0.42, -0.85], stars: 1, lamp: 1, exposure: 1.35, cover: 0.42 },
].map((s) => ({ ...s, dir: new THREE.Vector3(...s.dir).normalize() }));
export const skyFor = (wave) => Math.floor(Math.max(0, wave - 1) / 5) % SKIES.length;
export const skyName = (i) => SKIES[i].name;

const NEAR = 420, FAR = 1720, CELLS = 236, HALF = (CELLS / 2) * CELL, SIDE = CELLS + 1;
const rgb = (hex) => glsl(THREE, hex);
export const CLOUD_LOW = 255, CLOUD_HIGH = 440;

// The colour of the sky in any direction. The sea mirrors the same function.
const SKY = `uniform vec3 haze, mid, top, sunTint, sunDir; uniform float stars;
  vec3 skyAt(vec3 n){ float h = max(n.y, 0.0), s = max(dot(n, sunDir), 0.0); vec3 c = mix(haze, mid, smoothstep(0.0, 0.26, h)); c = mix(c, top, smoothstep(0.16, 0.85, h));
    return c + sunTint * (pow(s, 6.0) * 0.035 + pow(s, 40.0) * 0.1 + pow(s, 400.0) * 0.5); }`;

export function makeWorld(scene, renderer, picture) {
  scene.fog = new THREE.Fog(SKIES[0].haze, NEAR, FAR);
  const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 0.3), sun = new THREE.DirectionalLight(0xffffff, 2);
  hemi.layers.enableAll(); sun.layers.enableAll();
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 1.2; sun.shadow.bias = -0.0006;
  const REACH = 430; Object.assign(sun.shadow.camera, { left: -REACH, right: REACH, top: REACH, bottom: -REACH, near: 10, far: 2400 }); sun.shadow.camera.updateProjectionMatrix();
  scene.add(hemi, sun, sun.target);
  const waves = makeWaves(THREE, { size: 210, wind: 12, angle: 0.7, height: 2.1 });
  const colour = (hex) => ({ value: new THREE.Color(hex) });
  const u = {
    haze: colour(0), mid: colour(0), top: colour(0), sea: colour(0), glow: colour(0), sunTint: colour(0), sunDir: { value: SKIES[0].dir.clone() }, stars: { value: 0 }, lamp: { value: 0 }, time: { value: 0 },
    near: { value: NEAR }, far: { value: FAR }, uNoise: { value: noiseTexture(THREE) }, flatClouds: { value: 0 }, ...waves.uniforms,
    cloudBox: { value: new THREE.Vector4(CLOUD_LOW, CLOUD_HIGH, 0.5, 520) }, cloudLight: colour(0), cloudShade: colour(0), cloudHaze: colour(0), cloudThick: { value: 0.03 }, cloudFar: { value: 5200 },
  };
  const uAll = { ...u, ...(picture ? picture.scene : { hasScene: { value: 0 }, tScene: { value: null }, tDepth: { value: null }, uPixel: { value: new THREE.Vector2(1, 1) }, camNear: { value: 1 }, camFar: { value: 1000 }, viewProj: { value: new THREE.Matrix4() } }) };

  // ---------------------------------------------------------------- sky
  const dome = (extra) => new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: u,
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 d; ${GLSL.noise} uniform vec3 sea; uniform float flatClouds, time; ${SKY}
      float hash(vec3 p){ return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.5453); }
      void main(){ vec3 n = normalize(d), c = skyAt(n); float s = max(dot(n, sunDir), 0.0); ${extra}
        gl_FragColor = vec4(c, 1.0); ${GLSL.end} }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 20), dome(`c += sunTint * smoothstep(0.9994, 0.9997, s) * 12.0;
        vec3 cell = floor(n * 150.0), at = fract(n * 150.0) - 0.5; c += stars * step(0.9965, hash(cell)) * smoothstep(0.32, 0.05, length(at)) * smoothstep(0.04, 0.3, n.y);
        if (flatClouds > 0.5 && n.y > 0.02) { vec2 p = n.xz / (n.y + 0.12) * 0.32; float k = texture(uNoise, vec3(p + time * 0.002, 0.2)).r * 0.7 + texture(uNoise, vec3(p * 3.1, 0.6)).g * 0.3; c = mix(c, haze * 0.5 + sunTint * 0.2, smoothstep(0.5, 0.75, k) * smoothstep(0.02, 0.2, n.y) * 0.8); }`));
  sky.renderOrder = -1;
  scene.add(sky);
  // What shiny things mirror: the sky above and the sea below.
  const around = new THREE.Scene(); around.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 20), dome('c = mix(c, sea * 0.7 + haze * 0.18, smoothstep(0.03, -0.08, n.y)); c = min(c, vec3(6.0));')));
  const pmrem = renderer.capabilities ? new THREE.PMREMGenerator(renderer) : null;
  let mirrored = null;
  const mirrorSky = () => { if (!pmrem) return; const old = mirrored, tone = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; mirrored = pmrem.fromScene(around, 0, 1, 100); renderer.toneMapping = tone; scene.environment = mirrored.texture; old?.dispose(); };

  // ---------------------------------------------------------------- land
  // One grid that follows the player. Its points sit on whole multiples of the cell size, so the ground does not swim when it moves.
  const land = new THREE.PlaneGeometry(1, 1, CELLS, CELLS), pos = land.attributes.position, nor = land.attributes.normal, zone = new THREE.BufferAttribute(new Float32Array(SIDE * SIDE), 1);
  land.setAttribute('zone', zone); land.deleteAttribute('uv');
  const rock = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  rock.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float zone; varying vec3 vAt, vUp; varying float vZone;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position; vUp = normal; vZone = zone;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${GLSL.noise} varying vec3 vAt, vUp; varying float vZone; float cliff, rough;
      float relief(vec3 p){ return texture(uNoise, vec3(p.x, p.y * 0.22, p.z) / 38.0).r * 2.6 + texture(uNoise, p / 11.0).g * 0.8; }`)
      .replace('#include <color_fragment>', `
        vec3 p = vAt, up = normalize(vUp); float n1 = texture(uNoise, p / 210.0).b, n2 = texture(uNoise, p / 41.0).g, n3 = texture(uNoise, p / 9.0).a;
        // Canyon rock: layers that run level, streaks that run down
        float layer = p.y * 0.075 + n1 * 1.7 + n2 * 0.12, band = texture(uNoise, vec3(0.21, layer * 0.11, 0.43)).b, streak = texture(uNoise, vec3(p.x / 26.0, p.y / 210.0, p.z / 26.0)).g;
        vec3 stone = mix(${rgb(0x713a2a)}, ${rgb(0xa45c42)}, smoothstep(0.3, 0.62, band)); stone = mix(stone, ${rgb(0xcf9a78)}, smoothstep(0.6, 0.72, band) * 0.75); stone *= 0.62 + 0.62 * streak;
        vec3 grass = mix(${rgb(0x54733a)}, ${rgb(0x8f9f5a)}, smoothstep(0.35, 0.7, n1)); grass = mix(grass, ${rgb(0xb9a25e)}, smoothstep(0.55, 0.8, n2) * 0.6) * (0.75 + 0.5 * n3);
        cliff = 1.0 - smoothstep(0.80, 0.90, up.y + (n2 - 0.5) * 0.16); cliff = max(cliff, smoothstep(170.0, 215.0, p.y + n2 * 40.0) * 0.9);
        vec3 ground = mix(grass, stone, cliff); rough = mix(0.95, 0.82, cliff);
        float beach = (1.0 - smoothstep(4.0, 6.5, p.y + (n2 - 0.5) * 3.0)) * (1.0 - cliff * 0.8); ground = mix(ground, ${rgb(0xe3c890)} * (0.85 + 0.3 * n3), beach);
        float wet = 1.0 - smoothstep(0.4, 1.8, p.y + (n2 - 0.5)); ground *= 1.0 - 0.45 * wet; rough = mix(rough, 0.35, wet * step(0.0, p.y));
        // Streets run between the lots of a town
        float built = smoothstep(0.0, 0.05, vZone) * smoothstep(4.0, 5.0, p.y) * (1.0 - smoothstep(15.0, 19.0, p.y)) * (1.0 - cliff);
        if (built > 0.0) { vec2 f = abs(fract(p.xz / ${LOT.toFixed(1)}) - 0.5) * ${LOT.toFixed(1)}; float edge = max(f.x, f.y), road = smoothstep(16.6, 17.0, edge), line = smoothstep(19.6, 19.75, edge) * step(0.5, fract((f.x > f.y ? p.z : p.x) / 7.0));
          vec3 paved = mix(vec3(0.36, 0.34, 0.31), vec3(0.07, 0.072, 0.078), road) * (0.8 + 0.4 * n3); ground = mix(ground, mix(paved, vec3(0.7), line * 0.7), built); rough = mix(rough, 0.8, built); }
        if (p.y < 0.0) ground = mix(ground, ${rgb(0x3f7d72)}, smoothstep(0.0, -14.0, p.y));
        diffuseColor.rgb = ground;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
      .replace('#include <normal_fragment_maps>', `
        if (vViewPosition.z < 700.0) { float e = 0.9, o = relief(p); vec3 g = vec3(relief(p + vec3(e, 0.0, 0.0)), relief(p + vec3(0.0, e, 0.0)), relief(p + vec3(0.0, 0.0, e))) - o; g /= e;
          vec3 b = normalize(up - (g - dot(g, up) * up) * (0.2 + 0.95 * cliff) * (1.0 - smoothstep(350.0, 700.0, vViewPosition.z))); normal = normalize((viewMatrix * vec4(b, 0.0)).xyz); }`);
  };
  const ground = new THREE.Mesh(land, rock);
  ground.frustumCulled = false; ground.castShadow = ground.receiveShadow = true;
  scene.add(ground);
  const heights = new Float32Array(SIDE * SIDE);

  // ---------------------------------------------------------------- trees and towns
  const many = (geo, material, max) => { const m = new THREE.InstancedMesh(geo, material, max); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.count = 0; scene.add(m); return m; };
  const leaves = foliageMaterial(THREE, { time: u.time, sunDir: u.sunDir });
  const TREES = 1500, pines = many(treeGeometry(THREE, 'pine'), leaves, TREES), broad = many(treeGeometry(THREE, 'leaf'), leaves, TREES), bushes = many(treeGeometry(THREE, 'bush'), leaves, 700);
  for (const m of [pines, broad, bushes]) m.receiveShadow = false; // their own shadow would make them black
  const houses = many(buildingGeometry(THREE), buildingMaterial(THREE, { lamp: u.lamp }), 900);
  const m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), tint = new THREE.Color();
  const wall = WALLS.map((c) => new THREE.Color(c));
  const spot = (ix, iz, k) => { let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(k, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

  // ---------------------------------------------------------------- waterfalls
  const FALLS = 7, STEPS = 22;
  const water = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, uniforms: uAll,
    vertexShader: 'attribute vec2 run; varying vec2 vRun; varying float deep; void main(){ vRun = run; vec4 e = viewMatrix * vec4(position, 1.0); deep = -e.z; gl_Position = projectionMatrix * e; }',
    fragmentShader: `varying vec2 vRun; varying float deep; ${GLSL.noise} ${SKY} uniform float time, near, far;
      void main(){ float s = vRun.x, y = vRun.y; float n = texture(uNoise, vec3(s * 0.55, y * 0.012 - time * 0.22, 0.3)).g, k = texture(uNoise, vec3(s * 1.7, y * 0.03 - time * 0.45, 0.7)).r;
        float edge = smoothstep(1.0, 0.7, abs(s) + (n - 0.5) * 0.5), a = edge * (0.62 + 0.5 * smoothstep(0.35, 0.7, k));
        vec3 c = mix(haze * 0.25 + top * 0.55, vec3(0.9), smoothstep(0.35, 0.75, n * 0.6 + k * 0.5)) * (0.45 + 0.22 * dot(sunTint, vec3(0.33)));
        gl_FragColor = vec4(mix(c, haze, smoothstep(near, far, deep)), clamp(a, 0.0, 1.0)); ${GLSL.end} }`,
  });
  const falls = Array.from({ length: FALLS }, () => {
    const g = new THREE.BufferGeometry(), index = [];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((STEPS + 1) * 6), 3)); g.setAttribute('run', new THREE.BufferAttribute(new Float32Array((STEPS + 1) * 4), 2));
    for (let i = 0; i < STEPS; i++) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(index);
    const m = new THREE.Mesh(g, water); m.frustumCulled = false; m.visible = false; m.layers.set(1); m.renderOrder = 2; scene.add(m); return m;
  });
  const fallAt = new Map(); // one try per 230 m square, remembered
  function findFall(height, ix, iz) {
    const key = `${ix},${iz}`;
    if (fallAt.has(key)) return fallAt.get(key);
    if (fallAt.size > 3000) fallAt.clear();
    let best = null;
    for (let t = 0; t < 14 && !best; t++) {
      let x = (ix + spot(ix, iz, 20 + t)) * 230, z = (iz + spot(ix, iz, 40 + t)) * 230;
      const topY = height.ground(x, z);
      if (topY < 44 || topY > 150) continue;
      const path = [[x, topY, z]];
      for (let i = 0; i < 40; i++) {
        const gx = height.ground(x + 8, z) - height.ground(x - 8, z), gz = height.ground(x, z + 8) - height.ground(x, z - 8), l = Math.hypot(gx, gz);
        if (l < 0.05) break;
        x -= (gx / l) * 7; z -= (gz / l) * 7;
        const y = height.ground(x, z); path.push([x, y, z]);
        if (y < 0) break;
      }
      if (path[path.length - 1][1] < 0 && path.length < 26) best = { path, wide: 6 + 7 * spot(ix, iz, 3) };
    }
    fallAt.set(key, best);
    return best;
  }
  const spray = []; // where falling water hits the sea
  function layFalls(height, x, z) {
    const found = [], cx = Math.floor(x / 230), cz = Math.floor(z / 230);
    for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) { const f = findFall(height, cx + i, cz + j); if (f) found.push([Math.hypot(f.path[0][0] - x, f.path[0][2] - z), f]); }
    found.sort((a, b) => a[0] - b[0]); spray.length = 0;
    falls.forEach((mesh, n) => {
      const f = found[n]?.[1]; mesh.visible = !!f;
      if (!f) return;
      const P = mesh.geometry.attributes.position, R = mesh.geometry.attributes.run, path = f.path; let run = 0;
      for (let i = 0; i <= STEPS; i++) {
        const t = (i / STEPS) * (path.length - 1), a = Math.min(path.length - 2, Math.floor(t)), k = t - a, [x0, y0, z0] = path[a], [x1, y1, z1] = path[a + 1];
        const px = x0 + (x1 - x0) * k, py = Math.max(-0.5, y0 + (y1 - y0) * k) + 2.2, pz = z0 + (z1 - z0) * k, l = Math.hypot(x1 - x0, z1 - z0) || 1, w = f.wide * (0.75 + 0.5 * (i / STEPS)), ox = (-(z1 - z0) / l) * w, oz = ((x1 - x0) / l) * w;
        P.setXYZ(i * 2, px - ox, py, pz - oz); P.setXYZ(i * 2 + 1, px + ox, py, pz + oz); R.setXY(i * 2, -1, run); R.setXY(i * 2 + 1, 1, run);
        run += Math.hypot(l, y1 - y0) * ((path.length - 1) / STEPS);
      }
      P.needsUpdate = R.needsUpdate = true;
      const end = path[path.length - 1]; spray.push({ x: end[0], z: end[2], wide: f.wide });
    });
  }

  let at = null, atHeight = null, dense = 1;
  const corner = (k, j) => heights[Math.min(CELLS, Math.max(0, j)) * SIDE + Math.min(CELLS, Math.max(0, k))];
  function layGround(height, x, z) {
    const jump = CELL * 8, cx = Math.round(x / jump) * jump, cz = Math.round(z / jump) * jump;
    if (atHeight === height && at.x === cx && at.z === cz && at.dense === dense) return;
    if (atHeight !== height) fallAt.clear();
    at = { x: cx, z: cz, dense }; atHeight = height;
    const ix0 = Math.round((cx - HALF) / CELL), iz0 = Math.round((cz - HALF) / CELL);
    for (let j = 0, i = 0; j <= CELLS; j++) for (let k = 0; k <= CELLS; k++, i++) heights[i] = Math.max(-45, height.point(ix0 + k, iz0 + j));
    for (let j = 0, i = 0; j <= CELLS; j++) for (let k = 0; k <= CELLS; k++, i++) {
      const wx = (ix0 + k) * CELL, wz = (iz0 + j) * CELL, h = heights[i], nx = corner(k - 1, j) - corner(k + 1, j), nz = corner(k, j - 1) - corner(k, j + 1), l = Math.hypot(nx, 2 * CELL, nz);
      pos.setXYZ(i, wx, h, wz); nor.setXYZ(i, nx / l, (2 * CELL) / l, nz / l); zone.setX(i, h > 2 && h < 20 ? height.town(wx, wz) : 0);
    }
    pos.needsUpdate = nor.needsUpdate = zone.needsUpdate = true;

    // Trees stand on the drawn ground: on the ledges, not on the walls, and not in the streets. Rings from the middle out, so the far ones go first.
    let np = 0, nb = 0, ns = 0;
    const G = 23, R = 44, most = Math.round(TREES * dense);
    for (let r = 0; r <= R; r++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz += Math.abs(dx) === r ? 1 : 2 * r || 1) {
      const ix = Math.round(cx / G) + dx, iz = Math.round(cz / G) + dz, wood = spot(ix >> 2, iz >> 2, 9), dice = spot(ix, iz, 2);
      if (dice > 0.25 + 0.6 * wood) continue;
      const tx = (ix + spot(ix, iz, 3) - 0.5) * G, tz = (iz + spot(ix, iz, 4) - 0.5) * G, h = height.ground(tx, tz);
      if (h < 6 || h > 190) continue;
      const steep = Math.max(Math.abs(height.ground(tx + 7, tz) - height.ground(tx - 7, tz)), Math.abs(height.ground(tx, tz + 7) - height.ground(tx, tz - 7)));
      if (steep > 11 || (h < 18 && height.town(tx, tz) > 0)) continue;
      const pick = spot(ix, iz, 5), s = (9 + 8 * pick) * (h > 100 ? 0.8 : 1); q0.setFromAxisAngle(up, pick * 40);
      m4.compose(v1.set(tx, h - 0.6, tz), q0, v2.set(s * 1.05, s * (0.9 + 0.3 * wood), s * 1.05));
      if (spot(ix, iz, 7) < 0.2 && r < 24) { if (ns < 700 * dense) bushes.setMatrixAt(ns++, m4.compose(v1, q0, v2.setScalar(s * 0.28))); }
      else if (spot(ix >> 3, iz >> 3, 8) + (h > 60 ? 0.35 : 0) > 0.5) { if (np < most) pines.setMatrixAt(np++, m4); }
      else if (nb < most) broad.setMatrixAt(nb++, m4);
    }
    pines.count = np; broad.count = nb; bushes.count = ns;
    let n = 0;
    const box = (x0, y, z0, w, h, d, c) => { if (n < 900) { houses.setMatrixAt(n, m4.compose(v1.set(x0, y, z0), q0, v2.set(w, h, d))); houses.setColorAt(n++, c); } };
    q0.identity();
    for (let j = Math.floor((cz - 1300) / LOT); j * LOT < cz + 1300; j++) for (let i = Math.floor((cx - 1300) / LOT); i * LOT < cx + 1300; i++) {
      const b = height.lot(i, j); if (!b) continue;
      const tall = b.top - b.base, c = wall[Math.floor(b.dice * wall.length)], s1 = spot(i, j, 31), s2 = spot(i, j, 32);
      if (tall > 32) { box(b.x, b.base, b.z, b.w, tall * 0.68, b.d, c); box(b.x, b.base + tall * 0.68, b.z, b.w * 0.76, tall * 0.32, b.d * 0.76, c); box(b.x, b.top, b.z, 0.5, 7 + 9 * s1, 0.5, wall[5]); } else box(b.x, b.base, b.z, b.w, tall, b.d, c);
      const k = tall > 32 ? 0.5 : 1; box(b.x + (s1 - 0.5) * b.w * 0.5 * k, b.top, b.z + (s2 - 0.5) * b.d * 0.5 * k, 3 + 2 * s2, 1.8 + 1.4 * s1, 3 + 2 * s1, wall[3]); box(b.x - (s2 - 0.5) * b.w * 0.6 * k, b.top, b.z + (s1 - 0.5) * b.d * 0.6 * k, 2, 1.2, 2, wall[4]);
    }
    houses.count = n;
    for (const m of [pines, broad, bushes, houses]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    layFalls(height, x, z);
  }

  // ---------------------------------------------------------------- sea
  // A disc around the camera with small triangles near and large ones far. The wave spectrum lifts and shifts its points.
  const RINGS = 84, SPOKES = 120, disc = new THREE.BufferGeometry(), dots = [0, 0, 0], faces = [];
  for (let r = 1; r <= RINGS; r++) { const d = 2.2 * r + 6000 * (r / RINGS) ** 5.2; for (let i = 0; i < SPOKES; i++) { const a = ((i + (r & 1) * 0.5) / SPOKES) * Math.PI * 2; dots.push(Math.cos(a) * d, 0, Math.sin(a) * d); } }
  for (let i = 0; i < SPOKES; i++) faces.push(0, 1 + ((i + 1) % SPOKES), 1 + i);
  for (let r = 0; r < RINGS - 1; r++) for (let i = 0; i < SPOKES; i++) { const a = 1 + r * SPOKES + i, b = 1 + r * SPOKES + ((i + 1) % SPOKES), c = a + SPOKES, d = b + SPOKES; faces.push(a, b, c, b, d, c); }
  disc.setAttribute('position', new THREE.Float32BufferAttribute(dots, 3)); disc.setIndex(faces);
  const seaMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: true, fog: false, side: THREE.DoubleSide, uniforms: uAll, defines: { MIRROR_STEPS: 26 },
    vertexShader: `varying vec3 w; varying vec2 flat0; varying float crest; uniform sampler2D waveMove; uniform float waveSize;
      const mat2 TURN = mat2(0.8, 0.6, -0.6, 0.8);
      void main(){ vec4 p = modelMatrix * vec4(position, 1.0); flat0 = p.xz; float d = length(p.xz - cameraPosition.xz), near = exp(-d / 500.0);
        vec3 a = texture2D(waveMove, p.xz / waveSize).xyz, b = texture2D(waveMove, TURN * p.xz / (waveSize * 0.31)).xyz * 0.3; b.xz = b.xz * TURN;
        crest = a.y + b.y; p.xyz += (a + b * near) * mix(0.25, 1.0, near); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: `varying vec3 w; varying vec2 flat0; varying float crest; ${GLSL.noise} ${GLSL.behind} ${SKY} ${GLSL.mirror} ${GLSL.dither}
      uniform sampler2D waveMove, waveSlope; uniform float waveSize, time, near, far; uniform vec3 sea, glow; const mat2 TURN = mat2(0.8, 0.6, -0.6, 0.8);
      void main(){ vec3 away = cameraPosition - w; float dist = length(away); vec3 v = away / dist; vec2 here = gl_FragCoord.xy * uPixel;
        vec2 s = texture2D(waveSlope, flat0 / waveSize).xy + (texture2D(waveSlope, TURN * flat0 / (waveSize * 0.31)).xy * TURN) * 0.85;
        s += texture2D(waveSlope, flat0.yx / (waveSize * 0.071)).yx * 0.7 * exp(-dist / 260.0); s *= mix(1.9, 0.5, smoothstep(60.0, 1400.0, dist));
        vec3 n = normalize(vec3(-s.x, 1.0, -s.y)); float facing = max(dot(n, v), 0.02), f = 0.02 + 0.98 * pow(1.0 - facing, 5.0) * mix(1.0, 0.62, smoothstep(100.0, 1200.0, dist));
        vec3 light = sunTint * 0.16 + haze * 0.35 + top * 0.35, body = sea * light + glow * light * clamp(crest * 0.35 + 0.18, 0.0, 0.7); float shore = 99.0;
        if (hasScene > 0.5) { float deep = dot(w - cameraPosition, vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2])) * -1.0; float thick = max(metres(texture2D(tDepth, here).x) - deep, 0.0) * dist / deep;
          vec2 bent = here + s * 0.05 * clamp(thick * 0.15, 0.0, 1.0); float t2 = metres(texture2D(tDepth, bent).x) - deep; if (t2 < 0.0) bent = here; else thick = t2 * dist / deep;
          vec3 clear = exp(-thick * vec3(0.24, 0.055, 0.05)); body = texture2D(tScene, bent).rgb * clear + body * (1.0 - clear); shore = thick * max(v.y, 0.12); }
        vec3 r = reflect(-v, n); r.y = abs(r.y) + 0.01; r = normalize(r); vec3 up = skyAt(r);
        #ifdef MIRROR
          if (f > 0.03 && dist < 1500.0) { vec4 m = mirror(w + vec3(0.0, 0.3, 0.0), normalize(mix(reflect(-v, vec3(0.0, 1.0, 0.0)), r, 0.45)), 3.0 + dist * 0.02, dither(gl_FragCoord.xy)); up = mix(up, m.rgb, m.a); }
        #endif
        float shine = max(dot(r, sunDir), 0.0); vec3 c = mix(body, up, f) + sunTint * (pow(shine, 520.0) * 7.0 + pow(shine, 90.0) * 0.35) * smoothstep(-0.02, 0.05, sunDir.y);
        float bits = texture(uNoise, vec3(flat0 / 17.0, time * 0.03)).g, froth = smoothstep(0.075, 0.17, texture2D(waveMove, flat0 / waveSize).w + (bits - 0.5) * 0.12) * 0.42 * exp(-dist / 700.0);
        froth = max(froth, smoothstep(1.5 + 0.7 * sin(time * 0.9 + bits * 9.0), 0.1, shore) * smoothstep(0.35, 0.62, bits + 0.12));
        c = mix(c, light * 1.05, clamp(froth, 0.0, 0.9));
        float fog = smoothstep(near, far, dist); c = mix(c, haze, fog); gl_FragColor = vec4(c, hasScene > 0.5 ? 1.0 : mix(mix(0.86, 1.0, f), 1.0, fog)); ${GLSL.end} }`,
  });
  const sea = new THREE.Mesh(disc, seaMaterial);
  sea.frustumCulled = false; sea.renderOrder = 1; sea.layers.set(1);
  scene.add(sea);

  // ---------------------------------------------------------------- light
  let from = 0, to = 0, blend = 1, painted = -1;
  const c1 = new THREE.Color(), c2 = new THREE.Color(), rng = makeRng(77);
  let exposure = 1;
  function paint() {
    const a = SKIES[from], b = SKIES[to], k = blend * blend * (3 - 2 * blend), num = (key) => a[key] + (b[key] - a[key]) * k, mix = (key) => c1.set(a[key]).lerp(c2.set(b[key]), k);
    for (const key of ['haze', 'mid', 'top', 'sea', 'glow']) u[key].value.copy(mix(key));
    const power = num('sunPower'), sunny = mix('sun').clone();
    u.sunTint.value.copy(sunny).multiplyScalar(power); u.sunDir.value.lerpVectors(a.dir, b.dir, k).normalize(); u.stars.value = num('stars'); u.lamp.value = num('lamp');
    sun.color.copy(sunny); sun.intensity = power; hemi.intensity = 0.95 * num('sky'); hemi.color.copy(u.mid.value); hemi.groundColor.copy(u.haze.value).multiplyScalar(0.6);
    scene.fog.color.copy(u.haze.value); exposure = num('exposure');
    u.cloudLight.value.copy(sunny).multiplyScalar(power * 0.36); u.cloudShade.value.copy(u.mid.value).lerp(u.haze.value, 0.45).multiplyScalar(0.62); u.cloudHaze.value.copy(u.haze.value); u.cloudBox.value.z = num('cover');
    const step = Math.floor(blend * 3) + to * 10; if (step !== painted) { painted = step; mirrorSky(); }
  }
  paint();

  let wait = 0;
  return {
    uniforms: uAll, sun: { dir: u.sunDir.value, tint: u.sunTint.value }, get exposure() { return exposure; },
    setSky(i, atOnce) { if (i === to && !atOnce) return; from = atOnce ? i : to; to = i; blend = atOnce ? 1 : 0; paint(); },
    // name: high, medium or low
    detail(name, last) {
      sun.castShadow = name !== 'low'; ground.castShadow = name === 'high'; dense = name === 'high' ? 1 : name === 'medium' ? 0.6 : last ? 0.25 : 0.4; u.flatClouds.value = name === 'low' ? 1 : 0;
      seaMaterial.defines = { MIRROR_STEPS: name === 'high' ? 26 : 16, ...(name === 'low' ? {} : { MIRROR: 1 }) }; seaMaterial.needsUpdate = true;
    },
    update(p, height, camera, dt, fx) {
      if (blend < 1) { blend = Math.min(1, blend + dt / 5); paint(); }
      u.time.value += dt; waves.update(u.time.value);
      layGround(height, p.x, p.z);
      sky.position.copy(camera.position); sea.position.set(camera.position.x, 0, camera.position.z);
      // The shadow map covers the land ahead. It moves in whole dots, or edges would crawl.
      const dot = (REACH * 2) / 2048, ahead = REACH * 0.62, tx = p.x - Math.sin(p.yaw) * ahead, tz = p.z - Math.cos(p.yaw) * ahead;
      sun.target.position.set(Math.round(tx / dot / 16) * dot * 16, 40, Math.round(tz / dot / 16) * dot * 16); sun.position.copy(sun.target.position).addScaledVector(u.sunDir.value, 1200); sun.target.updateMatrixWorld();
      wait -= dt;
      if (fx && wait <= 0) { wait = 0.06; for (const s of spray) if (Math.hypot(s.x - p.x, s.z - p.z) < 620) fx.mist(s.x + (rng() - 0.5) * s.wide * 2, 1, s.z + (rng() - 0.5) * s.wide * 2, s.wide); }
    },
  };
}
export const VOLUME = 'vec4 volumeAt(vec3 ro, vec3 rd, float l, float j){ return clouds(ro, rd, l, j); }';
