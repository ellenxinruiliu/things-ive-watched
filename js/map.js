// The mind map: genres (hubs) with their subgenres around them. Clicking a
// subgenre rolls out that subgenre's posters. Everything is built from the
// films list, so a new genre or subgenre in films.json shows up on its own.

const NS = 'http://www.w3.org/2000/svg';
const TILE = ['#EDEBE7', '#E6E9EB', '#ECE9E2', '#E7EBE6', '#EEE8E6'];

// Hand placed positions on the 1280 x 900 stage. Anything not listed here is
// placed automatically.
const HUB_AT = {
  'Romance & comedy': [360, 215], 'Sci-fi': [880, 190], 'Drama': [230, 455],
  'Thriller': [880, 445], 'Animation': [580, 350],
};
const SUB_AT = {
  'Romance & comedy/Comedy': [536, 155], 'Romance & comedy/Romance drama': [544, 264], 'Romance & comedy/Rom-com': [179, 268],
  'Sci-fi/Action': [733, 106], 'Sci-fi/Adventure': [1045, 119], 'Sci-fi/Mystery & thriller': [1056, 250], 'Sci-fi/Horror': [797, 304],
  'Drama/2020s drama': [264, 332], 'Drama/History & epics': [410, 509], 'Drama/Documentary': [283, 575], 'Drama/2010s drama': [97, 548],
  'Thriller/Crime': [762, 344], 'Thriller/Mystery': [1033, 364], 'Thriller/Horror': [1064, 494], 'Thriller/Straight thriller': [874, 570],
  'Animation/Family & romance': [594, 475],
};
// free spots for new genres, tried in order
const HUB_SPOTS = [[580, 140], [1110, 330], [600, 560], [120, 150], [1150, 560], [420, 380], [740, 260]];

function group(films) {
  const hubs = [];
  for (const f of films) {
    let h = hubs.find(x => x.n === f.genre);
    if (!h) hubs.push(h = { n: f.genre, subs: [] });
    let s = h.subs.find(x => x.n === f.subgenre);
    if (!s) h.subs.push(s = { n: f.subgenre, films: [] });
    s.films.push(f);
  }
  return hubs;
}

function layout(hubs) {
  const taken = [];
  const free = (x, y, r) => taken.every(([a, b]) => Math.hypot(a - x, b - y) > r);
  for (const h of hubs) {
    if (HUB_AT[h.n]) [h.x, h.y] = HUB_AT[h.n];
    else [h.x, h.y] = HUB_SPOTS.find(([x, y]) => free(x, y, 170)) || [640, 300];
    taken.push([h.x, h.y]);
  }
  for (const h of hubs) for (const s of h.subs) {
    const at = SUB_AT[h.n + '/' + s.n];
    if (at) { [s.x, s.y] = at; taken.push(at); }
  }
  for (const h of hubs) {
    const out = Math.atan2(h.y - 330, h.x - 640); // lean away from the centre
    for (const s of h.subs) {
      if (s.x != null) continue;
      let best = null;
      for (let k = 0; k < 24 && !best; k++) {
        const a = out + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.42, r = 165 + (k > 12 ? 40 : 0);
        const x = h.x + Math.cos(a) * r * 1.15, y = h.y + Math.sin(a) * r * 0.75;
        if (x > 90 && x < 1190 && y > 90 && y < 585 && free(x, y, 110)) best = [x, y];
      }
      [s.x, s.y] = best || [h.x, h.y + 120];
      taken.push([s.x, s.y]);
    }
  }
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

export function initMap(films) {
  const $ = id => document.getElementById(id);
  const nodes = $('nodes'), lines = $('lines'), stage = $('stage'), reel = $('reel'), pl = $('pl'), sub = $('sub');
  const hubs = group(films);
  layout(hubs);

  let cur = null, curG = null, timer = null;

  hubs.forEach(h => {
    const g = document.createElementNS(NS, 'g');
    h.subs.forEach(s => {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('pathLength', '1');
      s.path = p;
      g.appendChild(p);
    });
    lines.appendChild(g);
    const on = () => g.classList.add('on'), off = () => { if (!g.dataset.keep) g.classList.remove('on'); };

    const total = h.subs.reduce((a, s) => a + s.films.length, 0);
    const d = el('div', 'hub');
    h.el = d;
    d.append(el('span', 'd'), el('span', 'n', h.n), el('span', 'k', total + (total === 1 ? ' film' : ' films')));
    d.addEventListener('mouseenter', on); d.addEventListener('mouseleave', off);
    nodes.appendChild(d);

    h.subs.forEach((s, si) => {
      const b = el('button', 'sub');
      s.el = b;
      const peek = el('span', 'peek');
      s.films.slice(0, 3).forEach((f, i) => {
        const t = el('i');
        if (f.poster) t.style.backgroundImage = `url("${f.poster}")`;
        else t.style.backgroundColor = TILE[(si + i) % TILE.length];
        peek.append(t);
      });
      const l = el('span', 'l', s.n);
      l.append(el('i', null, s.films.length));
      b.append(peek, el('span', 'd'), el('span', 'r'), l);
      b.setAttribute('aria-label', `${s.n}, ${s.films.length} films`);
      b.addEventListener('mouseenter', on); b.addEventListener('mouseleave', off);
      b.addEventListener('focus', on); b.addEventListener('blur', off);
      b.addEventListener('click', e => { e.stopPropagation(); open(h, s, b, g); });
      nodes.appendChild(b);
    });
  });

  // Design coordinates come from a 1280 wide map whose nodes sit between
  // y 100 and 590. They are stretched over the whole window, between the
  // header and either the bottom of the page or the top of the poster row.
  let openness = 0, tween = null;
  function place() {
    const W = innerWidth, H = innerHeight;
    const top = Math.max(130, H * 0.17);
    const closedBottom = H - Math.max(110, H * 0.14);
    const openBottom = Math.max(top + 160, H - reel.offsetHeight - 70);
    const bottom = closedBottom + (openBottom - closedBottom) * openness;
    const X = x => W * 0.05 + x / 1280 * W * 0.9;
    const Y = y => top + (y - 100) / 490 * (bottom - top);
    lines.setAttribute('viewBox', `0 0 ${W} ${H}`);
    hubs.forEach(h => {
      const hx = X(h.x), hy = Y(h.y);
      h.el.style.left = hx + 'px'; h.el.style.top = hy + 'px';
      h.subs.forEach(s => {
        const sx = X(s.x), sy = Y(s.y);
        s.el.style.left = sx + 'px'; s.el.style.top = sy + 'px';
        const mx = (hx + sx) / 2, my = (hy + sy) / 2, cx = mx + (sy - hy) * .18, cy = my - (sx - hx) * .18;
        s.path.setAttribute('d', `M${hx.toFixed(1)} ${hy.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${sx.toFixed(1)} ${sy.toFixed(1)}`);
      });
    });
  }
  function animateTo(target) {
    cancelAnimationFrame(tween);
    const from = openness, t0 = performance.now(), dur = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 700;
    const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    (function f(now) {
      const t = Math.min(1, (now - t0) / dur);
      openness = from + (target - from) * ease(t);
      place();
      if (t < 1) tween = requestAnimationFrame(f);
    })(t0);
  }
  place();
  addEventListener('resize', place);

  function caption(f) {
    sub.replaceChildren();
    if (!f) return;
    sub.append(el('em', null, f.title));
    sub.append(document.createTextNode((f.originalTitle ? '  ·  ' + f.originalTitle : '') + '  ·  ' + f.year));
  }

  function fill(h, s) {
    $('rlab').textContent = `${h.n.toLowerCase()} · ${s.n.toLowerCase()} · ${s.films.length} ${s.films.length === 1 ? 'film' : 'films'}`;
    pl.replaceChildren();
    pl.scrollLeft = 0;
    s.films.forEach((f, i) => {
      const p = el('button', 'pst');
      p.style.transitionDelay = (i * 0.06) + 's';
      // a real poster, or else just the film's name: no stand-in pictures here
      if (f.poster) { p.style.backgroundImage = `url("${f.poster}")`; p.classList.add('img'); }
      p.append(el('b', null, f.title), el('span', null, f.year));
      p.setAttribute('aria-label', `${f.title}, ${f.year}`);
      const show = () => { pl.querySelectorAll('.cur').forEach(x => x.classList.remove('cur')); p.classList.add('cur'); caption(f); };
      p.addEventListener('mouseenter', show);
      p.addEventListener('focus', show);
      p.addEventListener('mouseleave', () => { p.classList.remove('cur'); caption(null); });
      p.addEventListener('click', e => { e.stopPropagation(); show(); });
      pl.appendChild(p);
    });
    caption(null);
  }

  function open(h, s, btn, g) {
    clearTimeout(timer);
    if (cur) cur.classList.remove('sel');
    if (curG && curG !== g) { delete curG.dataset.keep; curG.classList.remove('on'); }
    cur = btn; curG = g;
    btn.classList.add('sel'); g.dataset.keep = '1'; g.classList.add('on');
    $('hint').style.opacity = 0;
    const go = () => { fill(h, s); void reel.offsetWidth; reel.classList.add('rolled'); };
    if (reel.classList.contains('open')) { reel.classList.remove('rolled'); timer = setTimeout(go, 380); }
    else { reel.classList.add('open'); stage.classList.add('open'); animateTo(1); timer = setTimeout(go, 420); }
  }

  function close() {
    clearTimeout(timer);
    reel.classList.remove('rolled');
    stage.classList.remove('open');
    animateTo(0);
    setTimeout(() => reel.classList.remove('open'), 350);
    if (cur) cur.classList.remove('sel');
    if (curG) { delete curG.dataset.keep; curG.classList.remove('on'); }
    cur = curG = null;
    $('hint').style.opacity = 1;
  }

  $('close').addEventListener('click', close);
  stage.addEventListener('click', e => { if (!e.target.closest('#reel') && reel.classList.contains('open')) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && reel.classList.contains('open')) close(); });
  return { close };
}
