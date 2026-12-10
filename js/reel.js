// The landing page film roll: a solid roll of film rolls across a white floor
// after the mouse and lays a strip of stills behind it, like a carpet unrolling.
//
// How it stays clean and believable:
// - The strip's texture coordinate is its arc length since the start, so
//   stills stay put on the floor where they were laid; only the roll turns,
//   and its outer layer is the same film continuing off the floor.
// - The roll is a solid object: the outer film layer, two side walls showing
//   the wound layers, and a core. It casts a real soft shadow (shadow map)
//   on the floor and over the strip.
// - The floor strip is drawn oldest to newest with depth testing off, so where
//   it crosses itself the newer film is simply on top. No z-fighting.
// - Sprocket holes are drawn analytically with pixel-width antialiasing and
//   fade to their average when smaller than a pixel, so they never shimmer.
// - Stills come from a mipmapped atlas sampled with explicit gradients, so
//   frame edges have no seams.
// - Motion is time based with limited speed and turning radius. The roll
//   never pivots on the spot: it only turns while it rolls.

import * as THREE from './vendor/three.module.min.js';
import { blurFrame } from './blur.js';
import { stars } from './data.js';

const W = 1;                        // strip and roll width (world units)
const FL = W * 340 / 300;           // length of one frame along the strip
const DS = 0.03;                    // spacing of laid points
const LMAX = 140;                   // longest strip kept on the floor (the oldest end is trimmed past this)
const VMAX = 3.6;                   // top speed, units per second
const RMIN = 1.1;                   // tightest turning radius
const RO = 1.0;                     // outer radius of the roll
const RI = 0.56;                    // inner radius (core)
const WRAP_K = 260;                 // samples of the outer film layer

const CELL = [512, Math.round(512 * 224 / 320)];
const GUT = 8;
const STRIDE = [CELL[0] + GUT * 2, CELL[1] + GUT * 2];
const MAX_FRAMES = 70;

const LIGHT_DIR = new THREE.Vector3(-4, 12, 5).normalize();

const vert = /* glsl */`
varying vec2 vUv;
varying vec3 vN;
void main(){
  vUv = uv;
  vN = normal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const filmFrag = /* glsl */`
uniform sampler2D uAtlas;
uniform vec2 uAtlasSize, uCell, uStride;
uniform float uGutter, uCount, uCols, uFlat;
uniform vec3 uLight;
varying vec2 vUv;
varying vec3 vN;
const float FL = ${FL.toFixed(6)};
float sdRoundBox(vec2 p, vec2 b, float r){
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
void main(){
  vec2 px = vec2(vUv.x / FL * 340.0, vUv.y * 300.0);
  vec2 fw = max(fwidth(px), vec2(1e-4));
  float fi = floor(px.x / 340.0);
  float lx = px.x - fi * 340.0;
  vec3 base = vec3(0.078, 0.071, 0.063);

  vec2 c = vec2(lx - 10.0, px.y - 46.0) / vec2(320.0, 224.0);
  float idx = mod(fi, uCount);
  float row = floor(idx / uCols);
  float col = idx - row * uCols;
  vec2 auv = (vec2(col, row) * uStride + uGutter + clamp(c, 0.0, 1.0) * uCell) / uAtlasSize;
  vec2 k = uCell / vec2(320.0, 224.0) / uAtlasSize;
  vec3 img = textureGrad(uAtlas, auv, dFdx(px) * k, dFdy(px) * k).rgb;
  float inX = smoothstep(-0.5, 0.5, (lx - 10.0) / fw.x) * smoothstep(-0.5, 0.5, (330.0 - lx) / fw.x);
  float inY = smoothstep(-0.5, 0.5, (px.y - 46.0) / fw.y) * smoothstep(-0.5, 0.5, (270.0 - px.y) / fw.y);
  vec3 color = mix(base, img, inX * inY);

  float hp = 340.0 / 16.0;
  float hx = mod(px.x, hp) - hp * 0.5;
  float hy = px.y < 150.0 ? px.y - 22.5 : px.y - 277.5;
  float d = sdRoundBox(vec2(hx, hy), vec2(5.25, 7.5), 3.0);
  float aa = length(fw) * 0.75;
  float hole = 1.0 - smoothstep(-aa, aa, d);
  float band = 1.0 - smoothstep(7.5 - aa, 7.5 + aa, abs(hy));
  hole = mix(hole, 0.47 * band, smoothstep(2.0, 6.0, aa));

  float alpha = 1.0;
  if (uFlat > 0.5) {
    alpha = 1.0 - hole;
    alpha *= smoothstep(0.0, 1.0, px.y / fw.y) * smoothstep(0.0, 1.0, (300.0 - px.y) / fw.y);
  } else {
    color = mix(color, vec3(0.80, 0.78, 0.74), hole);
    float lit = 0.62 + 0.45 * max(dot(normalize(vN), uLight), 0.0);
    color *= lit;
  }
  gl_FragColor = vec4(color, alpha);
}`;

// side wall of the roll: the edges of many wound layers of film
const wallFrag = /* glsl */`
uniform vec3 uLight;
uniform float uRo, uRi;
varying vec2 vUv;
varying vec3 vN;
float hash(float n){ return fract(sin(n) * 43758.5453); }
void main(){
  vec2 p = vUv * 2.0 - 1.0;            // ring uv is planar, centred
  float r = length(p) * uRo;
  float t = (r - uRi) / 0.0042;         // one wound layer per step
  float fwt = fwidth(t);
  float lines = 0.5 + 0.5 * cos(6.2831853 * t);
  lines = mix(lines, 0.5, smoothstep(0.3, 0.7, fwt));
  float ang = atan(p.y, p.x);
  float streak = hash(floor((ang + 3.1416) * 18.0)) * 0.06 + hash(floor(t * 0.05)) * 0.05;
  vec3 color = vec3(0.10, 0.095, 0.088) * (0.86 + 0.14 * lines) + streak * 0.35;
  // a slight sheen towards the outer rim, and the lighter core edge
  color += 0.05 * smoothstep(uRo - 0.06, uRo, r);
  float lit = 0.70 + 0.45 * max(dot(normalize(vN), uLight), 0.0);
  gl_FragColor = vec4(color * lit, 1.0);
}`;

// soft contact shadow just around the floor strip, drawn once per pixel
const haloFrag = /* glsl */`
varying vec2 vUv;
varying vec3 vN;
void main(){
  float v = vUv.y;
  float a = smoothstep(0.0, 0.42, v) * smoothstep(0.0, 0.42, 1.0 - v);
  gl_FragColor = vec4(0.0, 0.0, 0.0, 0.11 * a);
  gl_FragDepth = 0.99999;
}`;

function loadImage(src) {
  return new Promise(res => {
    if (!src) return res(null);
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = src;
  });
}

function buildAtlas(films, maxTex) {
  const n = Math.min(films.length, MAX_FRAMES) || 1;
  const size = Math.min(4096, maxTex);
  const cols = Math.floor(size / STRIDE[0]);
  const rows = Math.ceil(n / cols);
  let h = 1; while (h < rows * STRIDE[1]) h *= 2;
  const cv = document.createElement('canvas');
  cv.width = size; cv.height = Math.min(h, size);
  const g = cv.getContext('2d');
  const picH = Math.round(CELL[1] * 208 / 224);

  function cell(i, im) {
    const f = films[i];
    const x = (i % cols) * STRIDE[0], y = Math.floor(i / cols) * STRIDE[1];
    g.fillStyle = '#141210';
    g.fillRect(x, y, STRIDE[0], STRIDE[1]);
    const X = x + GUT, Y = y + GUT, Wd = CELL[0];
    if (im) {
      const a = Wd / picH, ia = im.width / im.height;
      let sw = im.width, sh = im.height, sx = 0, sy = 0;
      if (ia > a) { sw = sh * a; sx = (im.width - sw) / 2; } else { sh = sw / a; sy = (im.height - sh) / 2; }
      g.drawImage(im, sx, sy, sw, sh, X, Y, Wd, picH);
    } else {
      // no still: an abstract blurry frame, the same every time for this film
      g.drawImage(blurFrame((f.title || f.still) + ' ' + (f.year || ''), Wd, picH), X, Y);
    }
    g.fillStyle = '#E89A3C';
    g.font = '600 17px Helvetica, Arial, sans-serif';
    g.fillText((24 - (i % 24)) + 'A  ▸', X + 6, Y + CELL[1] - 7);
  }
  for (let i = 0; i < n; i++) cell(i, null);
  return { canvas: cv, cols, count: n, redraw: cell };
}

// a ribbon mesh whose vertices are rewritten every frame
function ribbon(maxPoints) {
  const pos = new Float32Array(maxPoints * 6), uv = new Float32Array(maxPoints * 4), nor = new Float32Array(maxPoints * 6);
  const idx = [];
  for (let i = 0; i < maxPoints - 1; i++) { const e = i * 2; idx.push(e, e + 1, e + 2, e + 1, e + 3, e + 2); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setIndex(idx);
  return { geo, pos, uv, nor };
}

export function initReel(container, caption, allFilms, isActive) {
  const films = allFilms.slice(0, MAX_FRAMES);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0xffffff, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = true;
  container.appendChild(renderer.domElement);
  const maxTex = renderer.capabilities.maxTextureSize;

  // ---------- atlas ----------
  const atlas = buildAtlas(films, maxTex);
  const tex = new THREE.CanvasTexture(atlas.canvas);
  tex.flipY = false;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  Promise.all([document.fonts ? document.fonts.ready : null, ...films.map(f => loadImage(f.still))]).then(([, ...ims]) => {
    films.forEach((f, i) => atlas.redraw(i, ims[i]));
    tex.needsUpdate = true;
  });
  const filmUniforms = flat => ({
    uAtlas: { value: tex },
    uAtlasSize: { value: new THREE.Vector2(atlas.canvas.width, atlas.canvas.height) },
    uCell: { value: new THREE.Vector2(CELL[0], CELL[1]) },
    uStride: { value: new THREE.Vector2(STRIDE[0], STRIDE[1]) },
    uGutter: { value: GUT },
    uCount: { value: atlas.count },
    uCols: { value: atlas.cols },
    uFlat: { value: flat },
    uLight: { value: LIGHT_DIR },
  });

  // ---------- scene ----------
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 3, 50);
  camera.position.set(0.5, 11.2, 9.2);
  camera.lookAt(0, 0, -0.4);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xdcdcdc, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.copy(LIGHT_DIR).multiplyScalar(20);
  sun.castShadow = true;
  const sm = Math.min(4096, maxTex);
  sun.shadow.mapSize.set(sm, sm);
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 2, far: 45 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);

  // contact shadow around the strip (order 0)
  const MAXP = Math.ceil(LMAX / DS) + 64;
  const halo = ribbon(MAXP);
  const haloMesh = new THREE.Mesh(halo.geo, new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: haloFrag, transparent: true,
    depthTest: true, depthWrite: true, depthFunc: THREE.LessDepth,
  }));
  haloMesh.frustumCulled = false;
  haloMesh.renderOrder = 0;
  scene.add(haloMesh);

  // the floor strip (order 1)
  const flat = ribbon(MAXP);
  for (let i = 0; i < MAXP * 2; i++) flat.nor[i * 3 + 1] = 1;
  const strip = new THREE.Mesh(flat.geo, new THREE.ShaderMaterial({
    uniforms: filmUniforms(1), vertexShader: vert, fragmentShader: filmFrag,
    side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: true,
  }));
  strip.frustumCulled = false;
  strip.renderOrder = 1;
  scene.add(strip);

  // floor that only shows shadows, drawn over the strip so the roll's shadow
  // falls across the film too (order 2)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ opacity: 0.2, depthTest: false, depthWrite: false }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.renderOrder = 2;
  scene.add(floor);

  // the roll (order 3, depth tested)
  const wrap = ribbon(WRAP_K + 1);
  const wrapMesh = new THREE.Mesh(wrap.geo, new THREE.ShaderMaterial({
    uniforms: filmUniforms(0), vertexShader: vert, fragmentShader: filmFrag, side: THREE.DoubleSide,
    transparent: true, // keeps it in the ordered pass, drawn after the floor layers
  }));
  wrapMesh.frustumCulled = false;
  wrapMesh.castShadow = true;
  wrapMesh.renderOrder = 3;
  scene.add(wrapMesh);

  // local frame of the roll: x forward, y up, z along the axle
  const roll = new THREE.Group();
  scene.add(roll);
  const spin = new THREE.Group();
  roll.add(spin);
  const wallMat = new THREE.ShaderMaterial({
    uniforms: { uLight: { value: new THREE.Vector3() }, uRo: { value: RO }, uRi: { value: RI } },
    vertexShader: /* glsl */`
      varying vec2 vUv; varying vec3 vN;
      void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: wallFrag,
    transparent: true,
  });
  wallMat.uniforms.uLight.value.copy(LIGHT_DIR);
  const ringGeo = new THREE.RingGeometry(RI, RO - 0.004, 160, 1);
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(ringGeo, wallMat);
    m.position.z = s * (W / 2 - 0.002);
    if (s < 0) m.rotation.y = Math.PI;
    m.castShadow = true;
    m.renderOrder = 3;
    spin.add(m);
  }
  // inside of the roll: the core, seen through the hole
  const core = new THREE.Mesh(
    new THREE.CylinderGeometry(RI, RI, W - 0.004, 96, 1, true),
    new THREE.MeshLambertMaterial({ color: 0xd8d4cc, side: THREE.DoubleSide, transparent: true })
  );
  core.rotation.x = Math.PI / 2;
  core.castShadow = true;
  core.renderOrder = 3;
  spin.add(core);
  // the body between core and outer layer only needs to block light
  const body = new THREE.Mesh(new THREE.CylinderGeometry(RO - 0.01, RO - 0.01, W - 0.02, 64, 1, true), new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true }));
  body.renderOrder = 3;
  body.rotation.x = Math.PI / 2;
  body.castShadow = true;
  spin.add(body);

  // ---------- motion ----------
  const P = { x: [], z: [], s: [] };
  const head = { x: 0, z: 0, s: 0, a: 0, v: 0 };
  let target = null, lastPointer = -1e9, clock = 0, wanderT = 0;
  let vcap = VMAX, fitK = 1;          // fitK shrinks turns and look-ahead on narrow windows
  let homing = false, homeHold = 0;  // turning back from an edge
  let guardReady = false;            // the edge stop needs the camera set up first
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function reset(x, z, a) {
    P.x.length = P.z.length = P.s.length = 0;
    Object.assign(head, { x, z, a, v: 0, s: 0 });
    P.x.push(x); P.z.push(z); P.s.push(0);
  }

  function step(dt, tx, tz) {
    const dx = tx - head.x, dz = tz - head.z, dist = Math.hypot(dx, dz);
    let diff = Math.atan2(dz, dx) - head.a;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    // a target inside the turning circle can't be reached: ease to a stop
    // instead of circling it forever
    // (when turning back from an edge it keeps rolling round the curve instead)
    const reachable = homing || dist > 2 * RMIN * fitK * Math.abs(Math.sin(diff)) * 0.9 || Math.abs(diff) < 0.35;
    let want = 0;
    if (homing) want = Math.max(1.2, Math.min(vcap, dist * 1.8));
    else if (dist > 0.6 && reachable) want = Math.min(vcap, (dist - 0.5) * 1.8) * (0.45 + 0.55 * Math.max(0, Math.cos(diff)));
    head.v += (want - head.v) * (1 - Math.exp(-dt * (want > head.v ? 2.6 : 4.0)));
    if (head.v < 0.004) { head.v = 0; return; }
    // steering only happens while rolling, at most the turning radius
    const maxTurn = head.v / (RMIN * fitK) * dt;
    head.a += Math.max(-maxTurn, Math.min(maxTurn, diff * (1 - Math.exp(-dt * 6))));
    const d = head.v * dt;
    const nx = head.x + Math.cos(head.a) * d, nz = head.z + Math.sin(head.a) * d;
    // last line of defence: never roll past the edge of the safe area. Stop
    // there and turn towards the middle, then roll on.
    if (guardReady && !inside(nx, nz, 1.1)) {
      const c = floorAt(0, MID);
      let df = Math.atan2(c[1] - head.z, c[0] - head.x) - head.a;
      df = Math.atan2(Math.sin(df), Math.cos(df));
      head.a += Math.max(-1.8 * dt, Math.min(1.8 * dt, df));
      head.v = 0;
      return;
    }
    head.x = nx;
    head.z = nz;
    head.s += d;
    const n = P.x.length - 1;
    if (Math.hypot(head.x - P.x[n], head.z - P.z[n]) >= DS) {
      P.x.push(head.x); P.z.push(head.z); P.s.push(head.s);
    }
    while (P.s.length > 2 && head.s - P.s[1] > LMAX) { P.x.shift(); P.z.shift(); P.s.shift(); }
    const cycle = FL * atlas.count;
    if (head.s > cycle * 40 + 200) {
      const k = Math.floor((head.s - 100) / cycle) * cycle;
      head.s -= k;
      for (let i = 0; i < P.s.length; i++) P.s[i] -= k;
    }
  }

  // ---------- geometry ----------
  const fwd = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), zAx = new THREE.Vector3(), basis = new THREE.Matrix4();
  function build() {
    const xs = P.x.concat(head.x), zs = P.z.concat(head.z), ss = P.s.concat(head.s);
    const m = xs.length;
    for (let i = 0; i < m; i++) {
      const a = Math.max(0, i - 2), b = Math.min(m - 1, i + 2);
      let tx = xs[b] - xs[a], tz = zs[b] - zs[a];
      if (i >= m - 2 || tx * tx + tz * tz < 1e-10) { tx = Math.cos(head.a); tz = Math.sin(head.a); }
      const l = Math.hypot(tx, tz); tx /= l; tz /= l;
      const sx = tz, sz = -tx;
      const o = i * 6, u = i * 4;
      flat.pos[o] = xs[i] - sx * W / 2; flat.pos[o + 1] = 0.002; flat.pos[o + 2] = zs[i] - sz * W / 2;
      flat.pos[o + 3] = xs[i] + sx * W / 2; flat.pos[o + 4] = 0.002; flat.pos[o + 5] = zs[i] + sz * W / 2;
      flat.uv[u] = ss[i]; flat.uv[u + 1] = 1; flat.uv[u + 2] = ss[i]; flat.uv[u + 3] = 0;
      // halo: a little wider, nudged away from the light
      const hw = W / 2 + 0.11, ox = 0.035, oz = 0.03;
      halo.pos[o] = xs[i] - sx * hw + ox; halo.pos[o + 1] = 0; halo.pos[o + 2] = zs[i] - sz * hw + oz;
      halo.pos[o + 3] = xs[i] + sx * hw + ox; halo.pos[o + 4] = 0; halo.pos[o + 5] = zs[i] + sz * hw + oz;
      halo.uv[u] = ss[i]; halo.uv[u + 1] = 0; halo.uv[u + 2] = ss[i]; halo.uv[u + 3] = 1;
    }
    for (const r of [flat, halo]) {
      r.geo.attributes.position.needsUpdate = true;
      r.geo.attributes.uv.needsUpdate = true;
      r.geo.setDrawRange(0, (m - 1) * 6);
    }
    flat.geo.computeBoundingSphere();

    // outer film layer: leaves the floor at the contact point under the roll
    // and wraps once round it, so the stills travel round the roll as it rolls
    fwd.set(Math.cos(head.a), 0, Math.sin(head.a));
    side.set(fwd.z, 0, -fwd.x);
    const cx = head.x, cy = RO, cz = head.z;
    let arc = 0, pf = 0, pu = -RO;
    for (let k = 0; k <= WRAP_K; k++) {
      const th = k / WRAP_K * Math.PI * 2 * 1.04;
      const r = RO - 0.006 * th / (Math.PI * 2);
      const lf = r * Math.sin(th), lu = -r * Math.cos(th);
      if (k) arc += Math.hypot(lf - pf, lu - pu);
      pf = lf; pu = lu;
      const X = cx + fwd.x * lf, Y = cy + lu, Z = cz + fwd.z * lf;
      const o = k * 6, u = k * 4;
      wrap.pos[o] = X - side.x * W / 2; wrap.pos[o + 1] = Math.max(0.002, Y); wrap.pos[o + 2] = Z - side.z * W / 2;
      wrap.pos[o + 3] = X + side.x * W / 2; wrap.pos[o + 4] = Math.max(0.002, Y); wrap.pos[o + 5] = Z + side.z * W / 2;
      const nx = fwd.x * Math.sin(th), ny = -Math.cos(th), nz = fwd.z * Math.sin(th);
      wrap.nor[o] = wrap.nor[o + 3] = nx; wrap.nor[o + 1] = wrap.nor[o + 4] = ny; wrap.nor[o + 2] = wrap.nor[o + 5] = nz;
      wrap.uv[u] = wrap.uv[u + 2] = head.s + arc; wrap.uv[u + 1] = 1; wrap.uv[u + 3] = 0;
    }
    wrap.geo.attributes.position.needsUpdate = true;
    wrap.geo.attributes.uv.needsUpdate = true;
    wrap.geo.attributes.normal.needsUpdate = true;
    wrap.geo.computeBoundingSphere();

    roll.position.set(cx, cy, cz);
    zAx.crossVectors(fwd, up);
    roll.quaternion.setFromRotationMatrix(basis.makeBasis(fwd, up, zAx));
    spin.rotation.z = -head.s / RO;
  }

  // ---------- input ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(up, 0), hit = new THREE.Vector3();
  function toNdc(e) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }
  container.addEventListener('pointermove', e => {
    toNdc(e);
    // aim only inside the safe area, so the roll never heads off the page
    ndc.x = Math.max(-SAFE.x * 0.92, Math.min(SAFE.x * 0.92, ndc.x));
    ndc.y = Math.max(SAFE.bottom * 0.92, Math.min(SAFE.top * 0.92, ndc.y));
    ray.setFromCamera(ndc, camera);
    if (ray.ray.intersectPlane(plane, hit)) { target = [hit.x, hit.z]; lastPointer = clock; }
  });
  container.addEventListener('click', e => {
    toNdc(e);
    ray.setFromCamera(ndc, camera);
    const h = ray.intersectObject(strip)[0];
    if (!h || !h.uv) return;
    const f = films[((Math.floor(h.uv.x / FL) % atlas.count) + atlas.count) % atlas.count];
    // a picture that isn't a film has nothing to say
    if (!f || !f.title) { caption.classList.remove('on'); return; }
    caption.replaceChildren();
    const b = document.createElement('b'); b.textContent = f.title; caption.append(b);
    if (f.originalTitle) { const s = document.createElement('span'); s.textContent = f.originalTitle; caption.append(s); }
    const y = document.createElement('span'); y.textContent = f.year; caption.append(y);
    if (f.rating) { const r = document.createElement('span'); r.className = 'stars'; r.textContent = stars(f.rating); caption.append(r); }
    caption.classList.add('on');
  });
  addEventListener('keydown', e => {
    if (e.code !== 'Space' || !isActive()) return;
    e.preventDefault();
    reset(head.x, head.z, head.a);
    target = null;
  });

  // ---------- loop ----------
  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
  new ResizeObserver(resize).observe(container);
  resize();

  // ---------- staying on the page ----------
  // The safe area is a box in screen space (-1..1), with room for the roll
  // and the strip's width. The roll's floor point must stay inside it; the
  // roll rises above that point, hence the lower top edge.
  const SAFE = { x: 0.72, top: 0.34, bottom: -0.55 };
  const sRay = new THREE.Raycaster(), sNdc = new THREE.Vector2(), sHit = new THREE.Vector3(), sP = new THREE.Vector3();
  function floorAt(nx, ny) {
    sNdc.set(nx, ny);
    sRay.setFromCamera(sNdc, camera);
    return sRay.ray.intersectPlane(plane, sHit) ? [sHit.x, sHit.z] : [0, 0];
  }
  function inside(x, z, k = 1) {
    sP.set(x, 0, z).project(camera);
    return Math.abs(sP.x) < SAFE.x * k && sP.y < SAFE.top * k && sP.y > SAFE.bottom * k;
  }
  const MID = (SAFE.top + SAFE.bottom) / 2, HALF = (SAFE.top - SAFE.bottom) / 2;
  // wandering on its own: a slow loop fitted to the window
  function wander(t) {
    const r = t * 0.22;
    return floorAt(Math.cos(r) * SAFE.x * 0.78, MID + Math.sin(r * 1.37) * HALF * 0.75);
  }
  // keep any aim point inside the safe area
  function clampAim(t) {
    sP.set(t[0], 0, t[1]).project(camera);
    const nx = Math.max(-SAFE.x * 0.88, Math.min(SAFE.x * 0.88, sP.x));
    const ny = Math.max(SAFE.bottom * 0.88, Math.min(SAFE.top * 0.88, sP.y));
    return nx === sP.x && ny === sP.y ? t : floorAt(nx, ny);
  }

  guardReady = true;

  // lay a first curve, inside the window, so the page never opens empty
  {
    const start = floorAt(-SAFE.x * 0.9, MID + HALF * 0.3);
    reset(start[0], start[1], -0.2);
    const path = [[-0.35, MID + HALF * 0.55], [0.05, MID - HALF * 0.6], [0.45, MID + HALF * 0.25], [SAFE.x * 0.8, MID - HALF * 0.4]].map(([x, y]) => floorAt(x, y));
    let pi = 0;
    for (let t = 0; t < 16 && pi < path.length; t += 1 / 60) {
      step(1 / 60, path[pi][0], path[pi][1]);
      if (Math.hypot(path[pi][0] - head.x, path[pi][1] - head.z) < 1.4) pi++;
    }
  }

  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!isActive() || document.hidden) return;
    tick(dt);
    build();
    renderer.render(scene, camera);
  }
  function tick(dt) {
    clock += dt;
    let t = target;
    if (!t || clock - lastPointer > 6) {
      if (reduce) t = [head.x, head.z];
      else { wanderT += dt; t = wander(wanderT); }
    }
    t = clampAim(t);
    // look ahead along the heading: if the roll is about to leave the safe
    // area, slow down and curve back towards the middle in good time
    const L = floorAt(-SAFE.x, MID), R = floorAt(SAFE.x, MID);
    fitK = Math.max(0.35, Math.min(1, Math.hypot(R[0] - L[0], R[1] - L[1]) / 11));
    const ca = Math.cos(head.a), sa = Math.sin(head.a);
    // only look as far as the aim point: the roll stops there anyway, and
    // looking past it would make the guard fire for no reason
    const reach = Math.hypot(t[0] - head.x, t[1] - head.z);
    let ahead = inside(head.x, head.z);
    for (const d of [0.9, 1.8, 2.6 + head.v * 0.4]) {
      const dd = d === 0.9 ? d * fitK : Math.min(d * fitK, reach);   // the nearest check always runs
      if (!inside(head.x + ca * dd, head.z + sa * dd)) ahead = false;
    }
    // once it turns back, commit to that for a moment: no flip-flopping
    if (!ahead) { homing = true; homeHold = 0.5; }
    else if (homing) { homeHold -= dt; if (homeHold <= 0 && inside(head.x, head.z, 0.75)) homing = false; }
    vcap = (homing ? VMAX * 0.55 : VMAX) * (0.5 + 0.5 * fitK);
    if (homing) t = floorAt(0, MID);
    const sub = Math.ceil(dt / (1 / 120));
    for (let i = 0; i < sub; i++) step(dt / sub, t[0], t[1]);
  }
  build();
  requestAnimationFrame(frame);

  return {
    debug: {
      simulate(seconds, tx, tz) { for (let t = 0; t < seconds; t += 1 / 120) step(1 / 120, tx, tz); build(); renderer.render(scene, camera); },
      state: () => ({ ...head, points: P.x.length }),
      // run the real per-frame logic for a while; returns the worst screen position reached
      run(seconds, aim) {
        if (aim) { target = aim; lastPointer = clock; }
        let worst = { x: 0, top: -9, bottom: 9, flips: 0, twitch: 0 };
        let wasHoming = homing, prev = new Map();
        for (let t = 0; t < seconds; t += 1 / 60) {
          if (aim) lastPointer = clock;
          tick(1 / 60);
          if (homing !== wasHoming) { worst.flips++; wasHoming = homing; }
          // how far did film that was already laid move since the last frame?
          build();
          const cur = new Map();
          for (let i = 0; i < P.s.length; i++) {
            if (head.s - P.s[i] < RO * 1.3) continue;   // hidden under the roll
            const k = P.s[i].toFixed(5), x = flat.pos[i * 6], z = flat.pos[i * 6 + 2];
            cur.set(k, [x, z]);
            const o = prev.get(k);
            if (o) worst.twitch = Math.max(worst.twitch, Math.hypot(x - o[0], z - o[1]));
          }
          prev = cur;
          sP.set(head.x, 0, head.z).project(camera);
          worst.x = Math.max(worst.x, Math.abs(sP.x)); worst.top = Math.max(worst.top, sP.y); worst.bottom = Math.min(worst.bottom, sP.y);
        }
        build(); renderer.render(scene, camera);
        return worst;
      },
      aimAt: (nx, ny) => floorAt(nx, ny),
    },
  };
}
