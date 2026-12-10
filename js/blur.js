// Stand-in pictures for films without a still: abstract, blurry,
// film-scan colours. Three moods, picked per film:
//  - "leak": dark greens and blues washed out by an orange light leak
//  - "foliage": trees seen from a moving train, streaked green with sky
//  - "crowd": people rushing past under bright signs, smeared sideways
// Each film always gets the same picture, seeded from its title.

function rng(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pick = (r, a) => a[Math.floor(r() * a.length)];

const LEAK = {
  shadow: ['#14302b', '#1f2f22', '#2a1f17', '#17222e', '#20302e'],
  mid: ['#5f7350', '#7d6044', '#4f7178', '#6b7f5c', '#866d4f', '#5a6b4a'],
  light: ['#f1e2c0', '#e7d8b4', '#dfe5dc', '#efe7d6'],
  leak: ['#f08a24', '#e8631c', '#f2a33a', '#d9452b', '#f07c2a'],
  spark: ['#d8342a', '#e04a2c', '#f2d36b'],
};

// soft upscale: halving steps keep bilinear blocks from showing
function upscale(src, W, H) {
  let c = src;
  while (c.width * 2 < W || c.height * 2 < H) {
    const n = document.createElement('canvas');
    n.width = Math.min(W, c.width * 2); n.height = Math.min(H, c.height * 2);
    const g = n.getContext('2d');
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(c, 0, 0, n.width, n.height);
    c = n;
  }
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const g = out.getContext('2d');
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(c, 0, 0, W, H);
  return out;
}

// a soft elliptical glow
function blob(g, x, y, rx, ry, col, a) {
  g.save();
  g.translate(x, y); g.scale(1, ry / rx);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
  gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalAlpha = a; g.fillStyle = gr;
  g.fillRect(-rx, -rx, rx * 2, rx * 2);
  g.restore();
}

function leak(r, W, H) {
  const sw = 96, sh = Math.round(96 * H / W);
  const s = document.createElement('canvas'); s.width = sw; s.height = sh;
  const g = s.getContext('2d');
  g.fillStyle = pick(r, LEAK.shadow); g.fillRect(0, 0, sw, sh);
  // a darker band down one side, like the edge of the next frame
  const split = sw * (0.22 + r() * 0.2);
  const eg = g.createLinearGradient(split - 8, 0, split + 10, 0);
  eg.addColorStop(0, pick(r, LEAK.shadow)); eg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = eg; g.fillRect(0, 0, split + 10, sh);
  for (let i = 0; i < 7; i++) {
    const light = r() < 0.35;
    blob(g, r() * sw, r() * sh, sw * (0.12 + r() * 0.3), sh * (0.08 + r() * 0.25), light ? pick(r, LEAK.light) : pick(r, LEAK.mid), light ? 0.35 + r() * 0.3 : 0.5 + r() * 0.4);
  }
  // sometimes a row of small lights, smeared sideways
  if (r() < 0.45) {
    const y = sh * (0.5 + r() * 0.3);
    for (let x = split + 4; x < sw - 3; x += 5 + r() * 6) blob(g, x, y + (r() - 0.5) * 3, 3.2, 1.6, pick(r, LEAK.light), 0.45 + r() * 0.4);
  }
  if (r() < 0.6) blob(g, sw * (0.3 + r() * 0.6), sh * (0.3 + r() * 0.5), 3.5, 2.4, pick(r, LEAK.spark), 0.8);
  const out = upscale(s, W, H), o = out.getContext('2d');
  const right = r() < 0.7;
  const lg = o.createRadialGradient(right ? W * 1.02 : -W * 0.02, H * (0.3 + r() * 0.4), 0, right ? W : 0, H * 0.5, W * (0.55 + r() * 0.3));
  lg.addColorStop(0, '#fff3dc'); lg.addColorStop(0.18, pick(r, LEAK.leak)); lg.addColorStop(1, 'rgba(0,0,0,0)');
  o.globalCompositeOperation = 'screen'; o.fillStyle = lg; o.fillRect(0, 0, W, H);
  const tg = o.createLinearGradient(0, 0, 0, H * 0.5);
  tg.addColorStop(0, 'rgba(240,232,214,' + (0.2 + r() * 0.3) + ')'); tg.addColorStop(1, 'rgba(240,232,214,0)');
  o.fillStyle = tg; o.fillRect(0, 0, W, H);
  o.globalCompositeOperation = 'source-over';
  return out;
}

// trees seen from a moving train: fine horizontal streaks of green,
// sky breaking through near the top, dark trunks low down
function foliage(r, W, H) {
  const sw = 26, sh = 120;
  const s = document.createElement('canvas'); s.width = sw; s.height = sh;
  const g = s.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, sh);
  bg.addColorStop(0, '#6f9a3e'); bg.addColorStop(0.5, '#4f7d2c'); bg.addColorStop(1, '#22401a');
  g.fillStyle = bg; g.fillRect(0, 0, sw, sh);
  const greens = ['#9cc25a', '#b8d470', '#7fae44', '#5c8f32', '#c9dc84'];
  for (let i = 0; i < 40; i++) blob(g, r() * sw, r() * sh, 2 + r() * 6, 3 + r() * 9, pick(r, greens), 0.35 + r() * 0.4);
  // sky breaking through, mostly in the upper third
  const sky = 0.6 + r() * 0.6;
  for (let i = 0; i < 26 * sky; i++) blob(g, r() * sw, Math.pow(r(), 1.8) * sh * 0.6, 1.5 + r() * 3.5, 1.5 + r() * 4, pick(r, ['#eef4f2', '#dde9ea', '#f6f6ee']), 0.55 + r() * 0.4);
  // dark masses and trunks low down
  for (let i = 0; i < 14; i++) blob(g, r() * sw, sh * (0.55 + r() * 0.45), 1.5 + r() * 4, 4 + r() * 10, pick(r, ['#14240f', '#1c3214', '#26401a']), 0.5 + r() * 0.4);
  // fine streak texture
  for (let y = 0; y < sh; y++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,230,.07)' : 'rgba(0,20,0,.08)'; g.fillRect(0, y, sw, 1); }
  const out = upscale(s, W, H), o = out.getContext('2d');
  o.globalAlpha = 0.35; o.drawImage(out, W * 0.04, 0); o.drawImage(out, -W * 0.06, 0); o.globalAlpha = 1;
  return out;
}

// a crowd rushing past a figure, smeared sideways under bright shop signs
function crowd(r, W, H) {
  const sw = 72, sh = Math.round(72 * H / W);
  const s = document.createElement('canvas'); s.width = sw; s.height = sh;
  const g = s.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, sh);
  bg.addColorStop(0, '#e9dccb'); bg.addColorStop(0.5, '#b89a80'); bg.addColorStop(1, '#4a3c34');
  g.fillStyle = bg; g.fillRect(0, 0, sw, sh);
  // signs and stalls behind
  const signs = ['#d8402e', '#c8342c', '#2f6fc4', '#f2c94c', '#f4f0e8', '#3e8f7a', '#e86a3a'];
  for (let i = 0; i < 20; i++) blob(g, r() * sw, r() * sh * 0.6, 4 + r() * 11, 3 + r() * 8, pick(r, signs), 0.6 + r() * 0.35);
  for (let i = 0; i < 4; i++) blob(g, r() * sw, sh * (0.05 + r() * 0.3), 4 + r() * 8, 3 + r() * 5, '#fbf6ee', 0.55);
  // people: tall soft shapes, darker and bigger towards the edges
  const shirts = ['#1b1a1a', '#2a2622', '#7a4fb0', '#3b6fb8', '#6f7a3a', '#d9cfc0', '#9b2f2a', '#26302e'];
  const n = 6 + Math.floor(r() * 4);
  for (let i = 0; i < n; i++) {
    const edge = r() < 0.6;
    const x = edge ? (r() < 0.5 ? r() * sw * 0.25 : sw * (0.75 + r() * 0.25)) : sw * (0.25 + r() * 0.5);
    const w = edge ? 7 + r() * 8 : 4 + r() * 4;
    const col = pick(r, shirts);
    blob(g, x, sh * (0.62 + r() * 0.2), w, sh * (0.45 + r() * 0.2), col, edge ? 0.95 : 0.8);
    blob(g, x, sh * (0.62 + r() * 0.2), w * 0.7, sh * 0.4, col, 0.6);
    blob(g, x + (r() - 0.5) * 2, sh * (0.18 + r() * 0.12), w * 0.45, w * 0.55, edge ? '#1d1a18' : '#3a2a22', 0.7);
  }
  // a rail or counter across the lower third
  const ry = sh * (0.72 + r() * 0.12);
  const rg = g.createLinearGradient(0, ry - 2, 0, ry + 2);
  rg.addColorStop(0, 'rgba(40,40,40,0)'); rg.addColorStop(0.5, 'rgba(40,40,40,.3)'); rg.addColorStop(1, 'rgba(40,40,40,0)');
  g.fillStyle = rg; g.fillRect(sw * r() * 0.3, ry - 2, sw, 4);
  const out = upscale(s, W, H), o = out.getContext('2d');
  // the smear: several faint copies pulled sideways
  for (const [dx, a] of [[0.05, 0.28], [-0.08, 0.2]]) { o.globalAlpha = a; o.drawImage(out, W * dx, 0); }
  o.globalAlpha = 1;
  const warm = o.createLinearGradient(0, 0, W, H);
  warm.addColorStop(0, 'rgba(255,220,180,.10)'); warm.addColorStop(1, 'rgba(255,200,160,0)');
  o.fillStyle = warm; o.fillRect(0, 0, W, H);
  return out;
}

function finish(c, r) {
  const g = c.getContext('2d'), W = c.width, H = c.height;
  // vignette
  const v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.28)');
  g.fillStyle = v; g.fillRect(0, 0, W, H);
  // grain
  const d = g.getImageData(0, 0, W, H), p = d.data;
  for (let i = 0; i < p.length; i += 4) { const n = (r() - 0.5) * 22; p[i] += n; p[i + 1] += n; p[i + 2] += n; }
  g.putImageData(d, 0, 0);
  return c;
}

const cache = new Map();

// a canvas W x H for this film
export function blurFrame(seed, W, H) {
  const key = seed + '|' + W + 'x' + H;
  if (cache.has(key)) return cache.get(key);
  const r = rng(seed);
  const k = r();
  const c = finish(k < 0.38 ? leak(r, W, H) : k < 0.68 ? foliage(r, W, H) : crowd(r, W, H), r);
  cache.set(key, c);
  return c;
}
