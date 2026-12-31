// Graphics shared by the plane game and the tank game: noise, wave spectrum, particles, and the chain
// that turns a drawn scene into the final picture (reflections, volumes, god rays, bloom, lens).
// Every function takes THREE, because one game loads it as a module and the other as a script.
// Written for this repo. Plan and list of effects: ../GRAPHICS.md

// ------------------------------------------------------------------ noise
// A 48 x 48 x 48 tile of cloud-like noise, repeated for ever. r: billows, g: fine cells, b: soft hills, a: grain.
let noiseTile = null;
export function noiseTexture(THREE) {
  if (noiseTile) return noiseTile;
  const N = 48, data = new Uint8Array(N * N * N * 4);
  const hash = (x, y, z, k) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483629) ^ Math.imul(k, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const mod = (a, n) => ((a % n) + n) % n;
  const value = (x, y, z, P, k) => {
    x *= P; y *= P; z *= P;
    const i = Math.floor(x), j = Math.floor(y), l = Math.floor(z), s = (t) => t * t * (3 - 2 * t), u = s(x - i), v = s(y - j), w = s(z - l);
    let sum = 0;
    for (let c = 0; c < 8; c++) sum += hash((i + (c & 1)) % P, (j + (c >> 1 & 1)) % P, (l + (c >> 2)) % P, k) * (c & 1 ? u : 1 - u) * (c & 2 ? v : 1 - v) * (c & 4 ? w : 1 - w);
    return sum;
  };
  // 1 at a cell's centre, 0 far from all of them. The centres are worked out once per size.
  const cells = (P, k) => Float32Array.from({ length: P * P * P * 3 }, (_, i) => hash(i, 1, 2, k));
  const near = (x, y, z, P, pts) => {
    x *= P; y *= P; z *= P;
    const i = Math.floor(x), j = Math.floor(y), l = Math.floor(z);
    let best = 9;
    for (let c = -1; c < 2; c++) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) {
      const o = (mod(l + c, P) * P * P + mod(j + b, P) * P + mod(i + a, P)) * 3;
      const dx = i + a + pts[o] - x, dy = j + b + pts[o + 1] - y, dz = l + c + pts[o + 2] - z;
      best = Math.min(best, dx * dx + dy * dy + dz * dz);
    }
    return 1 - Math.min(1, Math.sqrt(best));
  };
  const c4 = cells(4, 11), c8 = cells(8, 12), c16 = cells(16, 13);
  for (let z = 0, o = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o += 4) {
    const u = x / N, v = y / N, w = z / N;
    const soft = value(u, v, w, 4, 1) * 0.55 + value(u, v, w, 8, 2) * 0.3 + value(u, v, w, 16, 3) * 0.15;
    const w4 = near(u, v, w, 4, c4), w8 = near(u, v, w, 8, c8), w16 = near(u, v, w, 16, c16);
    data[o] = 255 * Math.min(1, Math.max(0, (w4 * 0.6 + w8 * 0.28 + w16 * 0.12) * 0.62 + soft * 0.42));
    data[o + 1] = 255 * (w8 * 0.6 + w16 * 0.4);
    data[o + 2] = 255 * soft;
    data[o + 3] = 255 * (value(u, v, w, 16, 4) * 0.6 + value(u, v, w, 24, 5) * 0.4);
  }
  const t = new THREE.Data3DTexture(data, N, N, N);
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return (noiseTile = t);
}

// ------------------------------------------------------------------ ocean wave spectrum
// Phillips spectrum on a 64 x 64 grid, turned into heights, sideways shift, slopes and foam by an
// inverse Fourier transform on the processor (about 1 ms, 30 times a second).
export function makeWaves(THREE, { size = 170, wind = 11, angle = 0.6, height = 1.1, chop = 1, seed = 5 } = {}) {
  const N = 64, G = 9.81, LL = wind * wind / G, h0 = new Float32Array(N * N * 4), kk = new Float32Array(N * N * 4);
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.2832 * rnd());
  const wave = (i) => (2 * Math.PI * (i < N / 2 ? i : i - N)) / size;
  let power = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const o = (j * N + i) * 4, kx = wave(i), kz = wave(j), k = Math.hypot(kx, kz);
    kk.set([kx, kz, k, Math.sqrt(G * k)], o);
    if (!k || i === N / 2 || j === N / 2) continue;
    const along = (kx * Math.cos(angle) + kz * Math.sin(angle)) / k;
    const P = Math.sqrt((Math.exp(-1 / (k * LL) ** 2) / k ** 4) * (0.12 + along * along) * (along < 0 ? 0.35 : 1) * Math.exp(-((k * 0.9) ** 2)) / 2);
    h0[o] = gauss() * P; h0[o + 1] = gauss() * P;
    power += 2 * (h0[o] ** 2 + h0[o + 1] ** 2);
  }
  const fit = height / 4 / Math.sqrt(power || 1); // height: from trough to crest of the higher waves
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { // conj(h0(-k)) next to h0(k)
    const o = (j * N + i) * 4;
    h0[o] *= fit; h0[o + 1] *= fit;
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const o = (j * N + i) * 4, m = (((N - j) % N) * N + ((N - i) % N)) * 4;
    h0[o + 2] = h0[m]; h0[o + 3] = -h0[m + 1];
  }
  const BITS = 6, flip = Uint8Array.from({ length: N }, (_, i) => { let r = 0; for (let b = 0; b < BITS; b++) r |= ((i >> b) & 1) << (BITS - 1 - b); return r; });
  const cos = Float32Array.from({ length: N / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / N)), sin = Float32Array.from({ length: N / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / N));
  const lr = new Float32Array(N), li = new Float32Array(N);
  function line(re, im, at, step) {
    for (let i = 0; i < N; i++) { lr[flip[i]] = re[at + i * step]; li[flip[i]] = im[at + i * step]; }
    for (let len = 2; len <= N; len <<= 1) {
      const half = len >> 1, hop = N / len;
      for (let b = 0; b < N; b += len) for (let i = 0; i < half; i++) {
        const c = cos[i * hop], d = sin[i * hop], p = b + i, q = p + half, xr = lr[q] * c - li[q] * d, xi = lr[q] * d + li[q] * c;
        lr[q] = lr[p] - xr; li[q] = li[p] - xi; lr[p] += xr; li[p] += xi;
      }
    }
    for (let i = 0; i < N; i++) { re[at + i * step] = lr[i]; im[at + i * step] = li[i]; }
  }
  const plane = () => [new Float32Array(N * N), new Float32Array(N * N)], [ar, ai] = plane(), [br, bi] = plane(), [cr, ci] = plane();
  const half = THREE.DataUtils.toHalfFloat;
  const tex = () => {
    const t = new THREE.DataTexture(new Uint16Array(N * N * 4), N, N, THREE.RGBAFormat, THREE.HalfFloatType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter;
    return t;
  };
  const move = tex(), slope = tex(); // move: shift x, height, shift z, foam. slope: x, z
  let last = -1;
  const uniforms = { waveMove: { value: move }, waveSlope: { value: slope }, waveSize: { value: size } };
  return {
    uniforms,
    update(time) {
      const at = Math.floor(time * 30);
      if (at === last) return;
      last = at;
      for (let o = 0, i = 0; i < N * N; i++, o += 4) {
        const w = kk[o + 3] * time, c = Math.cos(w), d = Math.sin(w), kx = kk[o], kz = kk[o + 1], k = kk[o + 2] || 1;
        const hr = (h0[o] + h0[o + 2]) * c - (h0[o + 1] - h0[o + 3]) * d, hi = (h0[o + 1] + h0[o + 3]) * c + (h0[o] - h0[o + 2]) * d;
        // Two real results come out of each transform: height + i shift x, shift z + i slope x, and slope z.
        // The shift points at the crests, which makes them sharp and the troughs wide.
        const a = 1 - (chop * kx) / k, z = (chop * kz) / k;
        ar[i] = hr * a; ai[i] = hi * a;
        br[i] = -kx * hr - z * hi; bi[i] = -kx * hi + z * hr;
        cr[i] = -hi * kz; ci[i] = hr * kz;
      }
      for (const [re, im] of [[ar, ai], [br, bi], [cr, ci]]) { for (let j = 0; j < N; j++) line(re, im, j * N, 1); for (let i = 0; i < N; i++) line(re, im, i, N); }
      const m = move.image.data, sl = slope.image.data;
      for (let j = 0, i = 0; j < N; j++) for (let x = 0; x < N; x++, i++) {
        const o = i * 4, r = j * N + ((x + 1) % N), dn = ((j + 1) % N) * N + x, step = size / N;
        const pinch = -((ai[r] - ai[i]) + (br[dn] - br[i])) / step; // where the shift squeezes the surface together it foams
        m[o] = half(ai[i]); m[o + 1] = half(ar[i]); m[o + 2] = half(br[i]); m[o + 3] = half(Math.max(0, pinch));
        sl[o] = half(bi[i]); sl[o + 1] = half(cr[i]); sl[o + 2] = 0; sl[o + 3] = half(1);
      }
      move.needsUpdate = slope.needsUpdate = true;
    },
  };
}

// ------------------------------------------------------------------ pieces of shader both games use
export const GLSL = {
  noise: 'precision highp sampler3D; uniform sampler3D uNoise;',
  // What has been drawn before the see-through things: colour, and depth as metres from the camera.
  behind: `uniform sampler2D tScene, tDepth; uniform vec2 uPixel; uniform float hasScene, camNear, camFar;
    float metres(float z){ return camNear * camFar / (camFar - z * (camFar - camNear)); }`,
  // Screen-space reflections: walks along the mirrored ray until it goes behind something in the picture.
  // Returns the colour, and in a how sure it is.
  mirror: `uniform mat4 viewProj;
    vec4 mirror(vec3 p, vec3 r, float stride, float jitter){
      if (hasScene < 0.5) return vec4(0.0);
      float t = stride * (0.4 + jitter), hop = stride, before = 0.0;
      for (int i = 0; i < MIRROR_STEPS; i++) {
        vec4 c = viewProj * vec4(p + r * t, 1.0);
        if (c.w <= camNear) break;
        vec2 uv = c.xy / c.w * 0.5 + 0.5;
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
        float gap = c.w - metres(texture2D(tDepth, uv).x);
        if (gap > 0.0 && gap < hop * 1.6 + 0.3) {
          float lo = before, hi = t;
          for (int k = 0; k < 5; k++) {
            float mid = 0.5 * (lo + hi); c = viewProj * vec4(p + r * mid, 1.0); uv = c.xy / c.w * 0.5 + 0.5;
            if (c.w > metres(texture2D(tDepth, uv).x)) hi = mid; else lo = mid;
          }
          vec2 e = smoothstep(vec2(0.0), vec2(0.12), uv) * smoothstep(vec2(0.0), vec2(0.12), 1.0 - uv);
          return vec4(min(texture2D(tScene, uv).rgb, vec3(12.0)), e.x * e.y);
        }
        before = t; hop *= 1.13; t += hop;
      }
      return vec4(0.0);
    }`,
  // makeMirror's picture: what stands over a point of the floor, or lies in the direction of a point in the air.
  floorMirror: 'uniform sampler2D tMirror; uniform mat4 mirrorProj; uniform float hasMirror; vec2 mirrorAt(vec3 p){ vec4 c = mirrorProj * vec4(p, 1.0); return c.w > 0.0 ? c.xy / c.w * 0.5 + 0.5 : vec2(-1.0); }',
  dither: 'float dither(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }',
  // Clouds between two heights. cloudBox: floor, ceiling, cover 0..1, size of one noise tile in metres.
  clouds: `uniform vec4 cloudBox; uniform vec3 cloudLight, cloudShade, cloudHaze, sunDir; uniform float cloudThick, cloudFar, time;
    float cloudAt(vec3 p, bool fine){
      float h = (p.y - cloudBox.x) / (cloudBox.y - cloudBox.x);
      if (h <= 0.0 || h >= 1.0) return 0.0;
      vec3 q = p / cloudBox.w + vec3(time * 0.0035, 0.0, time * 0.002);
      float shape = texture(uNoise, q).r, clump = texture(uNoise, vec3(q.x * 0.27, 0.37, q.z * 0.27)).b;
      float d = shape * smoothstep(0.0, 0.16, h) * smoothstep(1.0, 0.35, h) + (clump - 0.5) * 1.1 - (1.0 - cloudBox.z);
      if (fine && d > 0.0) d -= texture(uNoise, q * 4.1).g * 0.16;
      return clamp(d * 4.0, 0.0, 1.0);
    }
    vec4 clouds(vec3 ro, vec3 rd, float reach, float jitter){
      if (abs(rd.y) < 0.002) rd.y = rd.y < 0.0 ? -0.002 : 0.002;
      float a = (cloudBox.x - ro.y) / rd.y, b = (cloudBox.y - ro.y) / rd.y, t0 = max(min(a, b), 0.0), t1 = min(min(max(a, b), reach), cloudFar);
      if (t1 <= t0) return vec4(0.0);
      t1 = min(t1, t0 + cloudFar * 0.45);
      float dt = (t1 - t0) / float(CLOUD_STEPS), t = t0 + dt * jitter, clear = 1.0, m = dot(rd, sunDir);
      float glow = 0.72 + 0.6 * pow(max(m, 0.0), 6.0) + 0.9 * pow(max(m, 0.0), 40.0), thick = cloudThick * 40.0;
      vec3 sum = vec3(0.0); float far = 0.0;
      for (int i = 0; i < CLOUD_STEPS; i++, t += dt) {
        vec3 p = ro + rd * t; float d = cloudAt(p, true);
        if (d <= 0.01) continue;
        d *= smoothstep(6.0, 70.0, t); // thin around the camera, so you can see where you fly
        float up = (p.y - cloudBox.x) / (cloudBox.y - cloudBox.x), size = (cloudBox.y - cloudBox.x);
        float shade = cloudAt(p + sunDir * size * 0.1, false) * 0.4 + cloudAt(p + sunDir * size * 0.28, false) * 0.8;
        float lit = exp(-shade * 2.6) * (1.0 - 0.55 * exp(-d * 5.0));
        vec3 c = cloudShade * (0.55 + 0.6 * up) + cloudLight * lit * glow;
        float cut = 1.0 - exp(-d * dt * cloudThick);
        sum += clear * cut * c; far += clear * cut * t; clear *= 1.0 - cut;
        if (clear < 0.02) break;
      }
      float alpha = 1.0 - clear;
      if (alpha < 0.002) return vec4(0.0);
      float fade = smoothstep(cloudFar * 0.35, cloudFar, far / alpha);
      return vec4(mix(sum, cloudHaze * alpha, fade * 0.85), alpha) * (1.0 - smoothstep(0.75, 1.0, far / alpha / cloudFar));
    }`,
  // For materials that also have to work without the picture chain (Low).
  end: '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n',
  // The same where the colour is already multiplied by its cover (needs `behind`): the curve wants the plain colour.
  endThin: '\nfloat thin = hasScene > 0.5 || gl_FragColor.a < 0.02 ? 1.0 : gl_FragColor.a; gl_FragColor.rgb /= thin;\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\ngl_FragColor.rgb *= thin;\n',
};
const TONE = `vec3 tone(vec3 c){ // keeps the colours as painted and only rolls off what is too bright
  float x = min(c.r, min(c.g, c.b)), o = x < 0.08 ? x - 6.25 * x * x : 0.04; c -= o;
  float peak = max(c.r, max(c.g, c.b)); if (peak < 0.72) return c;
  float d = 0.28, p = 1.0 - d * d / (peak + d - 0.72); c *= p / peak;
  return mix(c, vec3(p), 1.0 - 1.0 / (0.12 * (peak - p) + 1.0)); }`;

// Low has no picture chain, so three.js itself applies the same curve.
export function useTone(THREE, renderer, exposure = 1) {
  const key = 'vec3 CustomToneMapping( vec3 color ) { return color; }', C = THREE.ShaderChunk;
  if (C && C.tonemapping_pars_fragment.includes(key)) C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace(key, `${TONE}\nvec3 CustomToneMapping( vec3 color ) { return tone( max( color, vec3( 0.0 ) ) * toneMappingExposure ); }`);
  renderer.toneMapping = THREE.CustomToneMapping; renderer.toneMappingExposure = exposure;
}

// ------------------------------------------------------------------ particles
// Each one is written once, when it is born. From then on the graphics chip works out where it is:
// its own speed slowed by the air, gravity, and a swirl that grows with age.
export const FLAME = 0, SMOKE = 1, SPARK = 2, SPRAY = 3, CHIP = 4;
export function makeParticles(THREE, { max = 3000, uniforms = {}, swirl = 1 } = {}) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const put = (name) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); return a; };
  const born = put('born'), speed = put('speed'), look = put('look'), more = put('more');
  born.array.fill(-1e6);
  geo.instanceCount = max;
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { now: { value: 0 }, sunTint: { value: new THREE.Color(1, 1, 1) }, skyTint: { value: new THREE.Color(0.5, 0.5, 0.5) }, hazeTint: { value: new THREE.Color(0.5, 0.5, 0.5) }, haze: { value: new THREE.Vector2(1e5, 2e5) }, uNoise: { value: noiseTexture(THREE) }, ...uniforms },
    vertexShader: `attribute vec4 born, speed, look, more; uniform float now; varying vec2 at; varying vec4 tint; varying float age, kind, seed, deep; varying float glow;
      void main(){ float t = now - born.w, life = speed.w; age = t / life; at = position.xy; kind = look.w; seed = more.y; tint = vec4(look.rgb, 1.0); glow = 0.0;
        if (t < 0.0 || age >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        float drag = more.z; vec3 v = speed.xyz * exp(-drag * t);
        vec3 p = born.xyz + speed.xyz * (1.0 - exp(-drag * t)) / drag - vec3(0.0, 0.5 * more.w * t * t, 0.0);
        float loose = kind < 1.5 ? 1.0 : 0.0, a = seed * 6.283;
        p += loose * ${swirl.toFixed(2)} * t * more.x * 0.35 * vec3(sin(a + t * 2.1 + p.y * 0.15), 0.6 + sin(a * 3.0 + t * 1.3), cos(a * 2.0 + t * 1.7 + p.x * 0.15));
        float size = more.x * (kind < 0.5 ? 0.55 + 1.1 * sqrt(age) : kind < 1.5 ? 0.5 + 1.7 * sqrt(age) : kind < 3.5 ? 1.0 - 0.6 * age : 1.0);
        vec4 e = viewMatrix * vec4(p, 1.0); deep = -e.z;
        if (kind > 1.5 && kind < 2.5) { // sparks are drawn out along their way
          vec3 d = (viewMatrix * vec4(v - vec3(0.0, more.w * t, 0.0), 0.0)).xyz; float l = length(d.xy) + 1e-4; vec2 u = d.xy / l;
          e.xy += u * position.y * (size + min(l * 0.035, size * 14.0)) + vec2(-u.y, u.x) * position.x * size;
        } else { float r = a + t * (seed - 0.5) * (kind > 3.5 ? 14.0 : 2.4), c = cos(r), s = sin(r); e.xy += mat2(c, s, -s, c) * position.xy * size; }
        gl_Position = projectionMatrix * e; }`,
    fragmentShader: `${GLSL.noise} ${GLSL.behind} uniform vec3 sunTint, skyTint, hazeTint; uniform vec2 haze; varying vec2 at; varying vec4 tint; varying float age, kind, seed, deep;
      void main(){ float r = length(at); vec3 c; float a;
        if (kind > 3.5) { c = tint.rgb * (skyTint + sunTint * 0.5); a = step(max(abs(at.x), abs(at.y)), 0.8) * smoothstep(1.0, 0.8, age); if (a < 0.01) discard; }
        else {
          if (r > 1.0) discard;
          if (kind < 1.5) {
            float n = texture(uNoise, vec3(at * 0.3 + seed * 7.0, seed * 3.0 + age * 0.3)).r, body = smoothstep(0.95, 0.35, r + (0.5 - n) * 2.1);
            float side = 0.55 + 0.45 * at.y + (n - 0.5) * 0.9;
            if (kind < 0.5) { // fire: white hot, yellow, orange, then its own smoke
              float heat = clamp(1.25 - age * 1.7 - r * 0.45 + (n - 0.5) * 0.9, 0.0, 1.0);
              vec3 fire = mix(tint.rgb * vec3(0.9, 0.22, 0.05), mix(tint.rgb * vec3(2.3, 0.8, 0.13), vec3(4.6, 2.9, 1.05), smoothstep(0.55, 1.0, heat)), smoothstep(0.08, 0.6, heat));
              vec3 soot = vec3(0.09, 0.08, 0.075) * (skyTint + sunTint * max(side, 0.0));
              a = body * smoothstep(1.0, 0.55, age) * 0.85; c = mix(soot, fire, smoothstep(0.02, 0.2, heat)) ; c *= a; a *= 1.0 - 0.75 * smoothstep(0.1, 0.6, heat);
            } else { a = body * tint.a * smoothstep(0.0, 0.08, age) * pow(1.0 - age, 1.3) * 0.62; c = tint.rgb * (skyTint + sunTint * max(side, 0.05)) * a; }
          } else if (kind < 2.5) { a = 0.0; c = tint.rgb * (1.0 - age) * smoothstep(1.0, 0.1, abs(at.x)) * smoothstep(1.0, 0.3, abs(at.y)) * 5.0; }
          else { a = smoothstep(1.0, 0.4, r) * (1.0 - age) * 0.8; c = tint.rgb * (skyTint + sunTint * 0.8) * a; }
        }
        if (kind > 3.5) c *= a;
        float k = smoothstep(haze.x, haze.y, deep); c = mix(c, hazeTint * a, k);
        if (hasScene > 0.5 && kind < 1.5) { float room = metres(texture2D(tDepth, gl_FragCoord.xy * uPixel).x) - deep; float s = clamp(room * 0.8, 0.0, 1.0); c *= s; a *= s; }
        gl_FragColor = vec4(c, a); ${GLSL.endThin} }`,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.layers.set(1);
  let next = 0, clock = 0, lo = max, hi = 0;
  const all = [born, speed, look, more];
  return {
    mesh, uniforms: material.uniforms,
    get now() { return clock; },
    emit(kind, x, y, z, vx, vy, vz, life, size, colour, drag = 1.6, gravity = 0) {
      const o = next * 4;
      born.array[o] = x; born.array[o + 1] = y; born.array[o + 2] = z; born.array[o + 3] = clock;
      speed.array[o] = vx; speed.array[o + 1] = vy; speed.array[o + 2] = vz; speed.array[o + 3] = life;
      look.array[o] = colour.r; look.array[o + 1] = colour.g; look.array[o + 2] = colour.b; look.array[o + 3] = kind;
      more.array[o] = size; more.array[o + 1] = Math.random(); more.array[o + 2] = Math.max(0.01, drag); more.array[o + 3] = gravity;
      lo = Math.min(lo, next); hi = Math.max(hi, next + 1); next = (next + 1) % max;
    },
    tick(dt) {
      clock += dt; material.uniforms.now.value = clock;
      if (hi <= lo) return;
      for (const a of all) { if (a.clearUpdateRanges) { a.clearUpdateRanges(); a.addUpdateRange(lo * 4, (hi - lo) * 4); } a.needsUpdate = true; }
      lo = max; hi = 0;
    },
    clear() { born.array.fill(-1e6); lo = 0; hi = max; },
  };
}

// ------------------------------------------------------------------ a mirror on a flat floor
// Screen-space reflections only know what the camera sees, so a crate's far side is missing and thin bright lines
// break into dots. A flat floor allows a true mirror: the scene is drawn once more from below the floor (height 0),
// at a part of the size. Objects on layers 0 and 2 are in it. Where nothing stands, alpha is 0: the sky goes there.
export function makeMirror(THREE, renderer) {
  const map = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const eye = new THREE.PerspectiveCamera(), size = new THREE.Vector2(), at = new THREE.Vector3(), way = new THREE.Vector3(), turn = new THREE.Quaternion(), cut = new THREE.Vector4(), q = new THREE.Vector4(), plane = new THREE.Plane(), tint = new THREE.Color();
  const uniforms = { tMirror: { value: map.texture }, mirrorProj: { value: new THREE.Matrix4() }, hasMirror: { value: 0 } };
  eye.layers.enable(2);
  return {
    uniforms,
    draw(scene, camera, part) {
      renderer.getDrawingBufferSize(size); map.setSize(Math.max(1, Math.round(size.x * part)), Math.max(1, Math.round(size.y * part)));
      camera.getWorldPosition(at); camera.getWorldQuaternion(turn); way.set(0, 0, -1).applyQuaternion(turn); eye.up.set(0, 1, 0).applyQuaternion(turn); eye.up.y *= -1;
      eye.position.set(at.x, -at.y, at.z); eye.lookAt(at.x + way.x, -at.y - way.y, at.z + way.z); eye.updateMatrixWorld();
      eye.near = camera.near; eye.far = camera.far; eye.projectionMatrix.copy(camera.projectionMatrix);
      // The near plane is laid along the floor, so nothing below it gets into the mirror
      plane.normal.set(0, 1, 0); plane.constant = 0; plane.applyMatrix4(eye.matrixWorldInverse); cut.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const e = eye.projectionMatrix.elements; q.set((Math.sign(cut.x) + e[8]) / e[0], (Math.sign(cut.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); cut.multiplyScalar(2 / cut.dot(q));
      e[2] = cut.x; e[6] = cut.y; e[10] = cut.z + 1; e[14] = cut.w; eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
      uniforms.mirrorProj.value.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
      const alpha = renderer.getClearAlpha(), clear = renderer.autoClear; renderer.getClearColor(tint); renderer.setClearColor(0, 0); renderer.autoClear = true;
      renderer.setRenderTarget(map); renderer.render(scene, eye); renderer.setClearColor(tint, alpha); renderer.autoClear = clear;
    },
  };
}

// ------------------------------------------------------------------ the picture chain
// 1. Solid things (layer 0) are drawn into a picture with depth.
// 2. See-through and mirroring things (layer 1) are drawn over a copy, and may read picture 1.
// 3. Volumes are marched at a lower resolution: volume() comes from the game.
// 4. Bloom, streaks and god rays. 5. Tone curve. 6. Smoothed edges and lens.
export function makePicture(THREE, renderer, { volume, uniforms = {}, lens = 1, bloom = 1 }) {
  if (!renderer.capabilities?.isWebGL2 || !renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float')) return null;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), stage = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false; stage.add(quad);
  const target = (depth, type = THREE.HalfFloatType) => {
    const t = new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: depth, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    if (depth) { t.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); t.depthTexture.minFilter = t.depthTexture.magFilter = THREE.NearestFilter; }
    return t;
  };
  const solid = target(true), full = target(true), rough = target(false), vol = target(false), ldr = target(false, THREE.UnsignedByteType), streak = [target(false), target(false)], rays = target(false);
  const down = Array.from({ length: 5 }, () => target(false)), up = Array.from({ length: 4 }, () => target(false));
  const u = { // shared by every pass, and by the games' own materials through `scene`
    tScene: { value: solid.texture }, tDepth: { value: solid.depthTexture }, uPixel: { value: new THREE.Vector2() }, hasScene: { value: 0 },
    camNear: { value: 1 }, camFar: { value: 1000 }, viewProj: { value: new THREE.Matrix4() }, uNoise: { value: noiseTexture(THREE) },
  };
  const VERT = 'varying vec2 uv0; void main(){ uv0 = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const pass = (fragmentShader, own = {}, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms: own, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  const copy = pass('varying vec2 uv0; uniform sampler2D tScene, tDepth; void main(){ gl_FragColor = texture2D(tScene, uv0); gl_FragDepth = texture2D(tDepth, uv0).x; }', u, { depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth });
  const back = { value: new THREE.Matrix4() }, eye = { value: new THREE.Vector3() }, after = { value: full.depthTexture };
  const march = pass(`varying vec2 uv0; ${GLSL.noise} uniform sampler2D tAfter; uniform mat4 fromScreen; uniform vec3 eye; ${GLSL.dither} ${GLSL.clouds} ${volume}
    void main(){ float z = texture2D(tAfter, uv0).x; vec4 p = fromScreen * vec4(uv0 * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); vec3 d = p.xyz / p.w - eye; float l = length(d);
      gl_FragColor = volumeAt(eye, d / l, z > 0.99999 ? 1e6 : l, dither(gl_FragCoord.xy)); }`, { ...uniforms, uNoise: u.uNoise, tAfter: after, fromScreen: back, eye }, { defines: { CLOUD_STEPS: 40, FINE: 1 } });
  // Joins the marched picture to the sharp one: of the four nearest coarse points the ones at the same depth count.
  const JOIN = `uniform sampler2D tFull, tVol, tAfter; uniform vec2 volSize; uniform float camNear, camFar;
    float metresOf(vec2 p){ float z = texture2D(tAfter, p).x; return camNear * camFar / (camFar - z * (camFar - camNear)); }
    vec4 joined(vec2 p){ vec2 g = p * volSize - 0.5, b = floor(g), f = g - b; float here = metresOf(p), sum = 1e-4; vec4 v = vec4(0.0);
      for (int i = 0; i < 4; i++) { vec2 o = vec2(float(i & 1), float(i >> 1)), q = (b + o + 0.5) / volSize; float w = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) / (0.02 + abs(metresOf(q) - here) / here); v += texture2D(tVol, q) * w; sum += w; }
      return v / sum; }`;
  // Smooths the grain that the jittered march leaves, without mixing near and far.
  const calm = pass(`varying vec2 uv0; uniform sampler2D tVol, tAfter; uniform vec2 volSize; uniform float camNear, camFar;
    float metresOf(vec2 p){ float z = texture2D(tAfter, p).x; return camNear * camFar / (camFar - z * (camFar - camNear)); }
    void main(){ float here = metresOf(uv0), sum = 0.0; vec4 v = vec4(0.0);
      for (int j = -SPAN; j <= SPAN; j++) for (int i = -SPAN; i <= SPAN; i++) { vec2 q = uv0 + vec2(float(i), float(j)) / volSize; float w = 1.0 / (1.0 + 30.0 * abs(metresOf(q) - here) / here); v += texture2D(tVol, q) * w; sum += w; }
      gl_FragColor = v / sum; }`, {}, { defines: { SPAN: 2 } });
  const join = { tFull: { value: full.texture }, tVol: { value: vol.texture }, tAfter: after, volSize: { value: new THREE.Vector2() }, camNear: u.camNear, camFar: u.camFar };
  calm.uniforms = { tVol: { value: rough.texture }, tAfter: after, volSize: join.volSize, camNear: u.camNear, camFar: u.camFar };
  const bright = pass(`varying vec2 uv0; ${JOIN} uniform vec2 px; void main(){ vec3 c = vec3(0.0);
      for (int i = 0; i < 4; i++) { vec2 p = uv0 + (vec2(float(i & 1), float(i >> 1)) - 0.5) * px; vec4 v = texture2D(tVol, p); vec3 s = min(texture2D(tFull, p).rgb, vec3(24.0)) * (1.0 - v.a) + v.rgb; float l = max(s.r, max(s.g, s.b)); c += s * smoothstep(0.85, 2.2, l) / (1.0 + l * 0.08); }
      gl_FragColor = vec4(c * 0.25, 1.0); }`, { ...join, px: { value: new THREE.Vector2() } });
  const shrink = pass(`varying vec2 uv0; uniform sampler2D tex; uniform vec2 px; void main(){ vec3 c = texture2D(tex, uv0).rgb * 0.25;
      for (int i = 0; i < 4; i++) { vec2 o = (vec2(float(i & 1), float(i >> 1)) * 2.0 - 1.0) * px; c += texture2D(tex, uv0 + o * 0.75).rgb * 0.125 + texture2D(tex, uv0 + o * 1.5).rgb * 0.0625; }
      gl_FragColor = vec4(c, 1.0); }`, { tex: { value: null }, px: { value: new THREE.Vector2() } });
  const grow = pass(`varying vec2 uv0; uniform sampler2D tex, same; uniform vec2 px; void main(){ vec3 c = texture2D(tex, uv0).rgb * 0.25;
      for (int i = 0; i < 4; i++) { float a = float(i) * 1.5708; vec2 o = vec2(cos(a), sin(a)) * px; c += texture2D(tex, uv0 + o).rgb * 0.125 + texture2D(tex, uv0 + vec2(o.x - o.y, o.x + o.y)).rgb * 0.0625; }
      gl_FragColor = vec4(c + texture2D(same, uv0).rgb, 1.0); }`, { tex: { value: null }, same: { value: null }, px: { value: new THREE.Vector2() } });
  const smear = pass(`varying vec2 uv0; uniform sampler2D tex; uniform float px; void main(){ vec3 c = vec3(0.0); float sum = 0.0;
      for (int i = -10; i <= 10; i++) { float w = exp(-abs(float(i)) * 0.22); c += texture2D(tex, uv0 + vec2(float(i) * px, 0.0)).rgb * w; sum += w; } gl_FragColor = vec4(c / sum, 1.0); }`, { tex: { value: null }, px: { value: 0 } });
  const sunAt = { value: new THREE.Vector3() }, sunTint = { value: new THREE.Color(1, 1, 1) }, wide = { value: 1 };
  const shafts = pass(`varying vec2 uv0; uniform sampler2D tAfter, tVol; uniform vec3 sunAt; uniform float wide; ${GLSL.dither}
    void main(){ vec2 way = (sunAt.xy - uv0) / 28.0; vec2 p = uv0 + way * dither(gl_FragCoord.xy); float sum = 0.0, k = 1.0;
      for (int i = 0; i < 28; i++, p += way) { if (p.x > 0.0 && p.x < 1.0 && p.y > 0.0 && p.y < 1.0 && texture2D(tAfter, p).x > 0.99999) { vec2 d = (p - sunAt.xy) * vec2(wide, 1.0); sum += k * (1.0 - texture2D(tVol, p).a) * exp(-dot(d, d) * 9.0); } k *= 0.965; }
      vec2 e = (uv0 - sunAt.xy) * vec2(wide, 1.0); gl_FragColor = vec4(vec3(sum / 20.0 * sunAt.z * exp(-dot(e, e) * 2.6)), 1.0); }`, { tAfter: after, tVol: join.tVol, sunAt, wide });
  const grade = pass(`varying vec2 uv0; ${JOIN} ${TONE} uniform sampler2D tBloom, tStreak, tRays; uniform vec3 sunAt, sunTint, lift; uniform float exposure, glow, lens, wide, sat, rayPower;
    void main(){ vec4 v = joined(uv0); vec3 c = texture2D(tFull, uv0).rgb * (1.0 - v.a) + v.rgb;
      float ray = texture2D(tRays, uv0).r; c += sunTint * ray * rayPower;
      c += texture2D(tBloom, uv0).rgb * glow * 0.075;
      vec3 s = texture2D(tStreak, uv0).rgb; c += (s * vec3(0.35, 0.6, 1.0) + dot(s, vec3(0.33)) * vec3(0.05, 0.12, 0.3)) * 0.2 * lens;
      if (sunAt.z > 0.01) { // oval ghosts on the line through the middle of the picture, as in a squeezed cinema lens
        float seen = min(texture2D(tRays, clamp(sunAt.xy, 0.01, 0.99)).r, 1.0) * sunAt.z; vec2 q = (uv0 - 0.5) * vec2(wide, 1.0), w = (sunAt.xy - 0.5) * vec2(wide, 1.0); vec3 g = vec3(0.0);
        for (int i = 0; i < 5; i++) { float f = float(i), at = -0.35 - f * 0.33 + step(3.5, f) * 2.2; vec2 d = (q - w * at) * vec2(0.55, 1.0); float r = 0.035 + 0.03 * mod(f * 1.7, 2.0); float e = length(d) / r;
          g += (smoothstep(1.0, 0.8, e) * 0.14 + smoothstep(0.25, 0.0, abs(e - 0.92)) * 0.2) * (0.5 + 0.5 * cos(vec3(0.0, 2.1, 4.2) + f * 1.9)); }
        c += sunTint * g * seen * 0.05 * lens; }
      c = tone(max(c * exposure + lift, 0.0)); float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = max(mix(vec3(l), c, sat), 0.0);
      gl_FragColor = vec4(mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)), 1.0); }`,
  { ...join, tBloom: { value: up[0].texture }, tStreak: { value: streak[1].texture }, tRays: { value: rays.texture }, sunAt, sunTint, wide, exposure: { value: 1 }, glow: { value: bloom }, lens: { value: lens }, sat: { value: 1.03 }, rayPower: { value: 0.28 }, lift: { value: new THREE.Color(0, 0, 0) } });
  const finish = pass(`varying vec2 uv0; uniform sampler2D tex; uniform vec2 px; uniform float lens, time; ${GLSL.dither}
    float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
    void main(){ vec3 m = texture2D(tex, uv0).rgb; float a = luma(texture2D(tex, uv0 + vec2(-px.x, -px.y)).rgb), b = luma(texture2D(tex, uv0 + vec2(px.x, -px.y)).rgb), c = luma(texture2D(tex, uv0 + vec2(-px.x, px.y)).rgb), d = luma(texture2D(tex, uv0 + px).rgb), e = luma(m);
      float lo = min(e, min(min(a, b), min(c, d))), hi = max(e, max(max(a, b), max(c, d))); vec3 o = m;
      if (hi - lo > max(0.03, hi * 0.1)) { vec2 w = vec2(-((a + b) - (c + d)), (a + c) - (b + d)); w = clamp(w / (min(abs(w.x), abs(w.y)) + max((a + b + c + d) * 0.03, 0.008)), -8.0, 8.0) * px;
        vec3 n = 0.5 * (texture2D(tex, uv0 - w / 6.0).rgb + texture2D(tex, uv0 + w / 6.0).rgb), f = n * 0.5 + 0.25 * (texture2D(tex, uv0 - w * 0.5).rgb + texture2D(tex, uv0 + w * 0.5).rgb); float l = luma(f); o = l < lo || l > hi ? n : f; }
      vec2 q = uv0 - 0.5; float r = dot(q, q); vec2 k = q * r * 0.006 * lens; o.r += texture2D(tex, uv0 + k).r - m.r; o.b += texture2D(tex, uv0 - k).b - m.b;
      o *= 1.0 - 0.42 * smoothstep(0.22, 0.75, r) * min(lens, 1.0); gl_FragColor = vec4(o + (dither(gl_FragCoord.xy + fract(time) * 61.0) - 0.5) / 160.0, 1.0); }`, { tex: { value: ldr.texture }, px: { value: new THREE.Vector2() }, lens: { value: lens }, time: { value: 0 } });

  const draw = (m, to) => { quad.material = m; renderer.setRenderTarget(to); renderer.render(stage, cam); };
  let w = 0, h = 0, part = 2, high = true;
  const v4 = new THREE.Vector4(), size = new THREE.Vector2();
  return {
    scene: u, grade: grade.uniforms,
    feed(more) { Object.assign(march.uniforms, more); }, // what the game's volume() reads
    // high: half-size volumes and more steps. Otherwise a third, and fewer.
    detail(more) { high = more; part = more ? 2 : 3; march.defines = { CLOUD_STEPS: more ? 40 : 24, ...(more ? { FINE: 1 } : {}) }; march.needsUpdate = true; w = 0; },
    fit() {
      renderer.getDrawingBufferSize(size);
      if (size.x === w && size.y === h) return;
      w = size.x; h = size.y;
      const set = (t, k) => t.setSize(Math.max(1, Math.round(w / k)), Math.max(1, Math.round(h / k)));
      set(solid, 1); set(full, 1); set(ldr, 1); set(rough, part); set(vol, part); set(rays, 4);
      down.forEach((t, i) => set(t, 2 ** (i + 1))); up.forEach((t, i) => set(t, 2 ** (i + 1)));
      for (const t of streak) t.setSize(Math.max(1, w >> 4), Math.max(1, h >> 2));
      u.uPixel.value.set(1 / w, 1 / h); finish.uniforms.px.value.set(1 / w, 1 / h); bright.uniforms.px.value.set(1 / w, 1 / h); join.volSize.value.set(vol.width, vol.height); wide.value = w / h;
    },
    // sun: { dir, tint } or null. between: drawn after step 1, for pictures that step 2 reads.
    render(scene, camera, sun, time, between) {
      this.fit();
      const shadows = renderer.shadowMap.autoUpdate, clear = renderer.autoClear;
      u.camNear.value = camera.near; u.camFar.value = camera.far;
      u.viewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); back.value.copy(u.viewProj.value).invert(); eye.value.setFromMatrixPosition(camera.matrixWorld);
      camera.layers.set(0); renderer.setRenderTarget(solid); renderer.render(scene, camera);
      if (between) { renderer.shadowMap.autoUpdate = false; between(); }
      u.hasScene.value = 1;
      draw(copy, full);
      renderer.autoClear = false; renderer.shadowMap.autoUpdate = false;
      camera.layers.set(1); renderer.setRenderTarget(full); renderer.render(scene, camera);
      renderer.autoClear = clear; renderer.shadowMap.autoUpdate = shadows; camera.layers.enableAll();
      draw(march, rough); draw(calm, vol);
      // Where the sun is in the picture. z fades out when it leaves it.
      sunAt.value.z = 0;
      if (sun) {
        v4.set(sun.dir.x, sun.dir.y, sun.dir.z, 0).applyMatrix4(u.viewProj.value); sunTint.value.copy(sun.tint);
        if (v4.w > 0) { const x = v4.x / v4.w, y = v4.y / v4.w; sunAt.value.set(x * 0.5 + 0.5, y * 0.5 + 0.5, Math.max(0, 1 - Math.max(0, Math.max(Math.abs(x), Math.abs(y)) - 0.95) / 0.5)); }
      }
      draw(shafts, rays);
      draw(bright, down[0]);
      for (let i = 1; i < 5; i++) { shrink.uniforms.tex.value = down[i - 1].texture; shrink.uniforms.px.value.set(1 / down[i - 1].width, 1 / down[i - 1].height); draw(shrink, down[i]); }
      for (let i = 3; i >= 0; i--) { const from = i === 3 ? down[4] : up[i + 1]; grow.uniforms.tex.value = from.texture; grow.uniforms.same.value = down[i].texture; grow.uniforms.px.value.set(1 / from.width, 1 / from.height); draw(grow, up[i]); }
      smear.uniforms.tex.value = down[1].texture; smear.uniforms.px.value = 1 / streak[0].width; draw(smear, streak[0]);
      smear.uniforms.tex.value = streak[0].texture; smear.uniforms.px.value = 3 / streak[0].width; draw(smear, streak[1]);
      draw(grade, ldr);
      finish.uniforms.time.value = time; draw(finish, null);
      u.hasScene.value = 0;
    },
  };
}

// ------------------------------------------------------------------ quality
// Steps from the best picture to the lightest. ratio: how many dots per screen dot at most.
export const STEPS = [
  { name: 'high', ratio: 1.5 }, { name: 'high', ratio: 1 }, { name: 'medium', ratio: 1 }, { name: 'medium', ratio: 0.75 },
  { name: 'low', ratio: 1 }, { name: 'low', ratio: 0.75, last: true },
];
export const PICKS = ['auto', 'high', 'medium', 'low'];
// pick: one of PICKS. apply(step) is called whenever the step changes.
export function makeQuality(pick, apply, phone = false) {
  let at = 0, auto = true, t = 0, n = 0, wait = 0, tries = [];
  const go = (i) => { at = i; t = n = 0; wait = 1.2; apply(STEPS[i]); };
  const start = (p) => { auto = !['high', 'medium', 'low'].includes(p); tries = []; go(auto ? (phone ? 2 : 0) : STEPS.findIndex((s) => s.name === p)); };
  start(pick);
  return {
    get step() { return STEPS[at]; }, get name() { return STEPS[at].name; }, set: start,
    // Call once per frame while the game is played, with the milliseconds since the last one.
    pace(ms) {
      if (!auto || ms > 500) return;
      if (wait > 0) { wait -= ms / 1000; return; } // the first second after a change is always slow
      t += ms; n++;
      if (t < 1500 && !(n > 3 && t / n > 120)) return;
      const mean = t / n; t = n = 0;
      if (mean < 25 || at === STEPS.length - 1) return;
      tries.push({ at, mean });
      const first = tries[tries.length - 3]; // two steps down and nothing gained: something else limits it
      if (first && mean > first.mean * 0.93) { auto = false; go(first.at); return; }
      go(at + 1);
    },
  };
}
