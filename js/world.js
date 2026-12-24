// The land: Terra Incognita's world generator (https://github.com/junkdrawerworks/terra-incognita, MIT), taken from its
// js/app.js with the editor left out. The same seed and shape grow the same world, place names and all, in both, so
// test/world.test.mjs checks this copy against what Terra Incognita grows. Change nothing here that draws from rng.
const W = 480, H = 300, N = W * H;
const MAX_ELEV = 5200, MAX_DEPTH = 5400;
const RIVER_T = 70, LAKE_MIN = 0.003, RIVER_MAX = 60, POP_MAX = 1e9;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hash3(a, b, c) { let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1103515245); h ^= h >>> 16; return h >>> 0; }
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
function shuffle(a, rng) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const fmtInt = n => Math.round(n).toLocaleString('en-US');
function floorSig(v, d) { const m = Math.pow(10, Math.floor(Math.log10(Math.max(1, v))) - d + 1); return Math.floor(v / m) * m; }
function roundSig(v, d) { const m = Math.pow(10, Math.floor(Math.log10(Math.max(1, v))) - d + 1); return Math.round(v / m) * m; }
function hexRgb(hex) { const n = parseInt(hex.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function hexA(hex, a) { const [r, g, b] = hexRgb(hex); return `rgba(${r},${g},${b},${a})`; }
function shade(hex, k) { const [r, g, b] = hexRgb(hex); return `rgb(${Math.round(r * k)},${Math.round(g * k)},${Math.round(b * k)})`; }
const cellAt = (x, y) => clamp(Math.floor(y), 0, H - 1) * W + clamp(Math.floor(x), 0, W - 1);
function compass(dx, dy) { const a = Math.atan2(-dy, dx); const dirs = ['east', 'northeast', 'north', 'northwest', 'west', 'southwest', 'south', 'southeast']; return dirs[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8]; }
// ------------------------------------------------------------------ noise
function makeNoise(seed) {
  const rnd = mulberry32(seed);
  const p = new Uint8Array(256); for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
  const perm = new Uint8Array(512), pm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) { perm[i] = p[i & 255]; pm[i] = perm[i] % 12; }
  const G = [1, 1, -1, 1, 1, -1, -1, -1, 1, 0, -1, 0, 1, 0, -1, 0, 0, 1, 0, -1, 0, 1, 0, -1];
  const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
  return function (xin, yin) {
    let n0 = 0, n1 = 0, n2 = 0;
    const s = (xin + yin) * F2, i = Math.floor(xin + s), j = Math.floor(yin + s);
    const t = (i + j) * G2, x0 = xin - (i - t), y0 = yin - (j - t);
    const i1 = x0 > y0 ? 1 : 0, j1 = x0 > y0 ? 0 : 1;
    const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
    const ii = i & 255, jj = j & 255;
    let t0 = 0.5 - x0 * x0 - y0 * y0; if (t0 > 0) { const g = pm[ii + perm[jj]] * 2; t0 *= t0; n0 = t0 * t0 * (G[g] * x0 + G[g + 1] * y0); }
    let t1 = 0.5 - x1 * x1 - y1 * y1; if (t1 > 0) { const g = pm[ii + i1 + perm[jj + j1]] * 2; t1 *= t1; n1 = t1 * t1 * (G[g] * x1 + G[g + 1] * y1); }
    let t2 = 0.5 - x2 * x2 - y2 * y2; if (t2 > 0) { const g = pm[ii + 1 + perm[jj + 1]] * 2; t2 *= t2; n2 = t2 * t2 * (G[g] * x2 + G[g + 1] * y2); }
    return 70 * (n0 + n1 + n2);
  };
}
function fbm(nz, x, y, oct) { let a = 1, f = 1, s = 0, norm = 0; for (let o = 0; o < oct; o++) { s += a * nz(x * f, y * f); norm += a; a *= 0.5; f *= 2.03; } return s / norm; }

// ------------------------------------------------------------------ world vocab
// How far a spot (0 to 1 across and down the map) is from the middle of each of the twin lands, in the lands' own sizes.
const twinReach = (x, y) => [Math.hypot((x - 0.28) / 0.24, (y - 0.42) / 0.36), Math.hypot((x - 0.73) / 0.23, (y - 0.58) / 0.36)];
const SHAPES = {
  blank: { label: 'Blank ocean', blank: true, freq: 1.6, warp: 0, amp: 0, ridge: 0, land: 0, mask: () => 0 },
  continent: { label: 'Continent', freq: 2.1, warp: 0.5, amp: 0.8, ridge: 0.5, land: 0.40, mask: (x, y) => { const dx = (x - 0.5) / 0.52, dy = (y - 0.5) / 0.5; return 0.5 - Math.sqrt(dx * dx + dy * dy); } },
  archipelago: { label: 'Archipelago', freq: 3.4, warp: 0.45, amp: 1.0, ridge: 0.35, land: 0.27, mask: (x, y) => { const dx = (x - 0.5) / 0.6, dy = (y - 0.5) / 0.55; return 0.15 - Math.sqrt(dx * dx + dy * dy) * 0.35; } },
  twin: { label: 'Twin lands', freq: 2.3, warp: 0.5, amp: 0.8, ridge: 0.5, land: 0.38, strait: true, mask: (x, y) => { const [a, b] = twinReach(x, y); return 0.5 - Math.min(a, b) * 0.9; } },
  inland: { label: 'Inland sea', freq: 2.3, warp: 0.5, amp: 0.75, ridge: 0.45, land: 0.5, mask: (x, y) => { const d = Math.hypot((x - 0.5) / 0.5, (y - 0.5) / 0.5); return 0.45 - Math.abs(d - 0.62) * 1.9; } },
};

const TONGUES = {
  north: { label: 'Northern', on: ['h', 'k', 't', 'v', 'sk', 'st', 'br', 'g', 'r', 'th', 's', 'fr', 'bj', 'ul', 'as'], vo: ['a', 'e', 'i', 'o', 'u', 'ei', 'ja', 'y', 'au'], co: ['rd', 'n', 'k', 'ld', 'rn', 'm', 'l', 'rk', 'ng', 'r'], suf: ['heim', 'vik', 'holm', 'gard', 'fjord', 'stad', 'by', 'havn', 'dal', 'nes'], realmSuf: ['land', 'mark', 'rike', 'heim'], titles: ['Kingdom', 'Jarldom', 'Hold'] },
  imperial: { label: 'Imperial', on: ['c', 'v', 't', 'l', 'm', 's', 'p', 'r', 'f', 'd', 'aur', 'val', 'cor', 'ser'], vo: ['a', 'e', 'i', 'o', 'u', 'ae', 'ia', 'io'], co: ['n', 's', 'r', 'l', 'x', 'nt'], suf: ['ium', 'ora', 'ana', 'ia', 'ano', 'essa', 'entum', 'ica', 'ona'], realmSuf: ['ia', 'ium', 'ora'], titles: ['Empire', 'Republic', 'Principality'] },
  sylvan: { label: 'Sylvan', on: ['l', 'th', 's', 'n', 'm', 'el', 'f', 'gw', 'r', 'v', 'cael', 'ith', 'al'], vo: ['a', 'e', 'i', 'ae', 'ie', 'o', 'ea', 'ia'], co: ['n', 'l', 'th', 'r', 's', 'nd'], suf: ['ion', 'ath', 'iel', 'ond', 'wen', 'dor', 'las', 'orn', 'ien'], realmSuf: ['dor', 'wen', 'lond', 'thas'], titles: ['Realm', 'Court', 'Kingdom'] },
  ember: { label: 'Ember', on: ['k', 'g', 'd', 'b', 't', 'z', 'kr', 'gr', 'dr', 'th', 'br', 'n'], vo: ['a', 'u', 'o', 'ar', 'ur', 'e'], co: ['k', 'rn', 'z', 'g', 'm', 'd', 'rk', 'nd', 'l'], suf: ['grim', 'dun', 'kar', 'zad', 'dur', 'gol', 'mek', 'hald'], realmSuf: ['dur', 'kar', 'zad'], titles: ['Holds', 'Thanedom', 'Under-Kingdom'] },
  vale: { label: 'Vale', compound: true, pre: ['Ash', 'Black', 'Brad', 'Dun', 'Elm', 'Frost', 'Green', 'Hart', 'Kings', 'Mar', 'Oak', 'Red', 'Stan', 'Thorn', 'West', 'Wolf', 'Wych', 'Ald', 'Bram', 'Ever', 'Fern', 'Glen', 'Hollow', 'Iron', 'Lark', 'Mill', 'North', 'Raven', 'Salt', 'Silver', 'Stone', 'Wen'], suf: ['ford', 'wick', 'ham', 'ton', 'bury', 'ley', 'mere', 'by', 'stead', 'wold', 'holt', 'combe', 'gate', 'bridge', 'moor', 'field', 'haven', 'dale'], realmSuf: ['shire', 'land', 'mark', 'reach'], titles: ['Kingdom', 'Commonwealth', 'Duchy', 'March'] },
  lilting: { label: 'Lilting', on: ['l', 'm', 'n', 'h', 'w', 't', 'k', 'p', 'v', ''], vo: ['a', 'e', 'o', 'ai', 'ua', 'i', 'ae', 'eo'], co: ['n', 'l'], suf: ['ani', 'ora', 'eli', 'una', 'ahi', 'ino'], realmSuf: ['ea', 'ani', 'ora'], titles: ['Confederacy', 'Queendom', 'League'] },
};
const TONGUE_IDS = Object.keys(TONGUES);
const ALL_TITLES = [...new Set(TONGUE_IDS.flatMap(t => TONGUES[t].titles).concat(['Free Cities', 'Theocracy', 'Empire', 'Kingdom']))];
const REALM_COLORS = ['#B4473A', '#3A6EA5', '#7B4F9C', '#C18A1E', '#2C8779', '#A33F6D', '#5D7F2B', '#CF6A36', '#4A549A'];
const REALM_COLOR_NAMES = ['Red', 'Blue', 'Purple', 'Ochre', 'Teal', 'Rose', 'Olive', 'Orange', 'Indigo']; // what a screen reader says, and the page writes beside the colours

// Syllables thrown together now and then spell a slur or a crude word ('Bay of Cunt', 'Turdhald'), or a bare English
// word that breaks every sentence it sits in (a village called 'The'). makeName draws again when one turns up.
const UNFIT_NAME = /cunt|fuck|shit|nig|fag|rape|kike|coon|paki|spic|dyke|wank|twat|slut|whore|turd|poo|bum|sex|tard|anus|anal|porn|nazi|homo|jizz|spunk|cock|dick|piss|cum|arse|vag|^(pus|tit)|(pus|tit)$|^(the|and|of|an?)$/;
function makeName(tg, rng, o = {}) {
  const T = TONGUES[tg] || TONGUES.vale;
  for (let tries = 0; tries < 30; tries++) {
    let n;
    if (T.compound) {
      const a = pick(rng, T.pre); let b = pick(rng, o.realm ? T.realmSuf : T.suf);
      if (a.slice(-1).toLowerCase() === b[0]) b = b.slice(1);
      n = a + b;
    } else {
      const syl = () => pick(rng, T.on) + pick(rng, T.vo) + (rng() < 0.5 ? pick(rng, T.co) : '');
      n = syl(); if (rng() < 0.55) n += syl();
      if (o.realm) n += pick(rng, T.realmSuf);
      else if (!o.bare && rng() < 0.4) n += pick(rng, T.suf);
    }
    n = n.toLowerCase().replace(/(.)\1\1+/g, '$1$1');
    if (n.length < 3 || n.length > 12) continue;
    if (/[^aeiouy]{4,}/.test(n) || /[aeiouy]{4,}/.test(n) || UNFIT_NAME.test(n)) continue;
    return n[0].toUpperCase() + n.slice(1);
  }
  return 'Nameless';
}

const B = { OCEAN: 0, LAKE: 1, ICE: 2, SNOW: 3, TUNDRA: 4, TAIGA: 5, STEPPE: 6, GRASS: 7, TFOREST: 8, TRAIN: 9, DESERT: 10, SAVANNA: 11, TROP: 12, JUNGLE: 13, ALPINE: 14, MARSH: 15 };
const BIOME_NAME = ['Open sea', 'Lake', 'Ice sheet', 'Snowfield', 'Tundra', 'Boreal forest', 'Steppe', 'Grassland', 'Temperate forest', 'Temperate rainforest', 'Desert', 'Savanna', 'Tropical forest', 'Jungle', 'Alpine rock', 'Marshland'];
const TER = [[0, 0, 0], [74, 128, 154], [232, 238, 240], [245, 246, 243], [163, 167, 146], [76, 104, 82], [194, 183, 126], [151, 175, 99], [88, 133, 72], [58, 110, 72], [221, 197, 146], [190, 176, 103], [86, 143, 70], [44, 111, 64], [139, 133, 121], [102, 132, 104]];
const ATL = [[0, 0, 0], [184, 205, 199], [244, 240, 228], [248, 245, 236], [220, 212, 182], [196, 196, 158], [229, 212, 164], [222, 213, 166], [206, 204, 156], [194, 198, 152], [237, 214, 164], [228, 208, 156], [204, 204, 150], [188, 196, 142], [212, 200, 176], [204, 206, 172]];
const FERT = [0, 0, 0, 0, 0.1, 0.35, 0.5, 1, 0.85, 0.6, 0.1, 0.7, 0.75, 0.45, 0, 0.3];
// What the land itself yields. A coast adds a catch from the sea in facts(): walrus ivory and whale oil on a cold one.
const GOODS = { 4: ['furs', 'reindeer hides'], 5: ['furs', 'pitch', 'timber'], 6: ['horses', 'wool'], 7: ['grain', 'wool', 'cheese'], 8: ['timber', 'honey', 'apples'], 9: ['timber', 'amber'], 10: ['salt', 'glass', 'dates'], 11: ['cattle', 'hides'], 12: ['dyes', 'cane sugar'], 13: ['spices', 'rare woods'], 14: ['silver', 'slate'], 15: ['peat', 'eels', 'reeds'], 2: ['ice'], 3: ['ice'] };

const KINDS = { capital: { label: 'Capital', claim: 0 }, city: { label: 'City', claim: 0.22 }, town: { label: 'Town', claim: 0.42 }, village: { label: 'Village', claim: 0.6 }, landmark: { label: 'Landmark' } };
const POP = { capital: [60000, 240000], city: [16000, 70000], town: [2500, 14000], village: [180, 1600] };
const LANDMARKS = {
  ruin: { label: 'Ruin', fmt: ['Ruins of %', '% Ruins', 'Old %'] },
  tower: { label: 'Tower', fmt: ['% Tower', 'Tower of %', 'The % Spire'] },
  temple: { label: 'Temple', fmt: ['Temple of %', 'Shrine of %', '% Abbey'] },
  cave: { label: 'Cave', fmt: ['% Caves', 'Hollow of %', 'The % Deep'] },
  battle: { label: 'Battlefield', fmt: ['Field of %', '% Field', 'Plain of %'] },
  monument: { label: 'Monument', fmt: ['The % Stone', '% Obelisk', 'Pillar of %'] },
};
const landmarkName = (sub, tg, rng) => pick(rng, LANDMARKS[sub].fmt).replace('%', makeName(tg, rng, { bare: true }));
const realmDisplay = r => `The ${r.title} of ${r.name}`;
const realmMid = r => r.display.replace(/^The /, 'the ');
// 'The Free Cities of Thafethas have', 'The Holds of Gromdur are': the titles that take a plural verb.
const realmPlural = r => r.title === 'Free Cities' || r.title === 'Holds';
// Who a rumor says runs a realm: an heir and a palace, a First Consul and a council, or a high priest and a temple.
const ELECTED = new Set(['Republic', 'League', 'Confederacy', 'Free Cities', 'Commonwealth']);
const kindLabel = p => p.kind === 'landmark' ? (LANDMARKS[p.sub] || LANDMARKS.ruin).label : KINDS[p.kind].label;
// A place's name in the middle of a sentence: a landmark called 'The Veol Deep' or 'Tower of Ithigwial' reads 'the Veol
// Deep' and 'the Tower of Ithigwial' there; 'Viheo Obelisk' and every town stay as they are.
const placeIn = p => p.kind !== 'landmark' ? p.name : /^The /.test(p.name) ? 'the ' + p.name.slice(4) : /^(Ruins|Tower|Temple|Shrine|Hollow|Field|Plain|Pillar) of /.test(p.name) ? 'the ' + p.name : p.name;

let world = null;
const ui = { style: 'atlas' };
const D = {
  biome: new Uint8Array(N), temp: new Float32Array(N), tN: new Float32Array(N),
  filled: new Float32Array(N), down: new Int32Array(N), acc: new Float32Array(N), area: new Float32Array(N), order: new Int32Array(N), lake: new Uint8Array(N), lakeF: new Float32Array(N),
  vis: new Uint8Array(N), isR: new Uint8Array(N), hasUp: new Uint8Array(N), mouth: new Int32Array(N), body: new Int32Array(N),
  owner: new Int16Array(N), cost: new Float64Array(N), reach: new Float64Array(N), ind: new Float32Array(N), tmp: new Float32Array(N), cross: new Float32Array(N), rcost: new Float64Array(N), rfrom: new Int32Array(N), dist: new Int16Array(N), q: new Int32Array(N),
  realms: [], borders: [], roads: [], roadPath: new Path2D(), coast: new Path2D(), lakeShores: [], riverEnds: [], contours: null, riverPaths: [], riverLabels: [], riverMouths: [], glyphs: [], riverNames: new Map(),
};
const mkCanvas = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); return { c, x, img: x.createImageData(W, H) }; };
const L_SEA = mkCanvas(), L_LAND = mkCanvas();
function heightM(h) { const s = world.sea; if (h < s) return -MAX_DEPTH * Math.pow((s - h) / s, 0.85); return MAX_ELEV * Math.pow((h - s) / (1 - s), 1.6); }
const elevM = i => heightM(world.h[i]);
// What a spot reads as: the ground, or on a lake, the water's surface rather than the lake bed. A lake's surface is the
// height of the pass it spills over: D.filled creeps up a hair across a lake, which could tip a reading by a metre.
function lakeLevel(i) { let c = i; while (D.filled[c] !== world.h[c] && D.down[c] >= 0) c = D.down[c]; return D.filled[c]; }
const surfaceM = i => heightM(D.lake[i] ? lakeLevel(i) : world.h[i]);
const seaTemp = y => -7 + (y / H) * 35;
// Rain in mm a year, from the rain field, but no more than air as cold as the spot's mean can carry: about 7% less for
// every degree colder (the Clausius-Clapeyron rate), from the wettest the map has, 2,990 mm, at 14 °C. So frozen
// coasts get a few hundred mm, not the wettest years on the map, and warm lands keep what the field gives them.
const precip = i => Math.min(90 + Math.pow(world.m[i], 1.3) * 2900, 2990 * Math.exp(0.07 * (D.temp[i] - 14)));
const isLand = i => world.h[i] >= world.sea;

// ------------------------------------------------------------------ min-heap
const heap = {
  k: new Float64Array(1 << 18), v: new Int32Array(1 << 18), n: 0, lastKey: 0,
  clear() { this.n = 0; },
  push(key, val) {
    if (this.n >= this.k.length) { const k2 = new Float64Array(this.k.length * 2); k2.set(this.k); this.k = k2; const v2 = new Int32Array(this.v.length * 2); v2.set(this.v); this.v = v2; }
    const K = this.k, V = this.v; let i = this.n++;
    while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= key) break; K[i] = K[p]; V[i] = V[p]; i = p; }
    K[i] = key; V[i] = val;
  },
  pop() {
    const K = this.k, V = this.v, top = V[0]; this.lastKey = K[0];
    const n = --this.n;
    if (n > 0) {
      const key = K[n], val = V[n]; let i = 0;
      for (;;) { const l = 2 * i + 1; if (l >= n) break; const r = l + 1; const c = (r < n && K[r] < K[l]) ? r : l; if (K[c] >= key) break; K[i] = K[c]; V[i] = V[c]; i = c; }
      K[i] = key; V[i] = val;
    }
    return top;
  },
};
const NBX = [-1, 1, 0, 0, -1, 1, -1, 1], NBY = [0, 0, -1, 1, -1, -1, 1, 1], NBD = [1, 1, 1, 1, 1.4142, 1.4142, 1.4142, 1.4142];

// ------------------------------------------------------------------ generation
function generateTerrain(seed, shape) {
  const cfg = SHAPES[shape] || SHAPES.continent;
  const nA = makeNoise(seed), nB = makeNoise(seed ^ 0x5bd1e995), nC = makeNoise(seed + 7919), nD = makeNoise(seed * 31 + 17);
  const rng = mulberry32(seed + 3);
  const o = [rng() * 100, rng() * 100, rng() * 100, rng() * 100];
  const v = new Float32Array(N), m = new Float32Array(N);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x, nx = x / W, ny = y / H;
      const px = x / H * cfg.freq, py = y / H * cfg.freq;
      if (cfg.blank) {
        v[i] = 0.5 * clamp(0.6 + fbm(nA, px + o[0], py + o[1], 5) * 0.45, 0.12, 0.93);
      } else {
        const wx = fbm(nB, px * 0.8 + o[0], py * 0.8 + o[1], 3) * cfg.warp;
        const wy = fbm(nB, px * 0.8 + o[2], py * 0.8 + o[3], 3) * cfg.warp;
        const e = fbm(nA, px + wx, py + wy, 6);
        let val = e * cfg.amp + cfg.mask(nx, ny);
        let r = 0, a = 0.6, f = 1.8;
        for (let k = 0; k < 4; k++) { const n = 1 - Math.abs(nC(px * f + o[1] + wx, py * f + o[2] + wy)); r += a * n * n; a *= 0.5; f *= 2.1; }
        val += Math.pow(Math.max(0, r - 0.4), 1.5) * cfg.ridge * 2.5 * smooth(-0.1, 0.3, val);
        const ed = Math.min(Math.min(nx, 1 - nx) * W / H, Math.min(ny, 1 - ny));
        const fall = smooth(0, 0.12, ed);
        v[i] = val * fall - (1 - fall) * 0.8;
      }
      let mo = 0.52 + fbm(nD, px * 1.1 + o[3], py * 1.1 + o[0], 5) * 0.95;
      mo -= 0.3 * Math.exp(-(((ny - 0.84) / 0.1) ** 2));
      mo += 0.08 * Math.exp(-(((ny - 0.45) / 0.18) ** 2));
      m[i] = clamp(mo, 0, 1);
    }
  }
  if (cfg.blank) return { h: v, m };
  const sorted = Float32Array.from(v).sort();
  const q = sorted[Math.floor((1 - cfg.land) * N)], mn = sorted[0], mx = sorted[N - 1];
  const h = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const val = v[i];
    h[i] = val < q ? 0.5 * Math.pow((val - mn) / (q - mn), 0.7) * 0.998 : 0.5 + 0.5 * Math.pow((val - q) / (mx - q), 1.35);
  }
  if (cfg.strait) cutStrait(h, seed);
  rainShadow(h, m);
  return { h, m };
}
// Twin lands are two lands: a strait about 50 km wide runs along the line where they would meet, wandering a little,
// and the land eases down to it over the next 40 km, so the two never join across a land bridge.
function cutStrait(h, seed) {
  const nz = makeNoise(seed + 4241), seam = (x, y) => { const [a, b] = twinReach(x / W, y / H); return a - b; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (h[i] < 0.5) continue;
    const g = Math.hypot(seam(x + 1, y) - seam(x - 1, y), seam(x, y + 1) - seam(x, y - 1)) / 2;
    const off = Math.abs(seam(x, y) / g + fbm(nz, x / H * 3, y / H * 3, 3) * 8); // cells from the strait's middle
    if (off < 2.4) h[i] = 0.497 - 0.002 * (2.4 - off);
    else if (off < 6.4) h[i] = 0.5 + (h[i] - 0.5) * (off - 2.4) / 4;
  }
}
// A generated world's rain comes in on a west wind. Crossing the sea the air takes up water; over land it gives a
// little up as it goes, and much more where the ground rises under it, so slopes facing west are wet and the land
// behind a range lies in its rain shadow, dry. Rain over the land as a whole stays as it was, only moved about.
// A range you sketch moves the rain the same way (see rangeRain); the rain brushes paint over it.
function rainShadow(h, m) {
  const { q, lift } = windField(h, 0.5);
  let before = 0, after = 0;
  const nm = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    if (h[i] < 0.5) continue;
    nm[i] = m[i] * (0.3 + 0.7 * q[i]) + 0.35 * lift[i];
    before += m[i]; after += nm[i];
  }
  const k = after > 0 ? before / after : 1;
  for (let i = 0; i < N; i++) if (h[i] >= 0.5) m[i] = clamp(nm[i] * k, 0, 1);
}
// The west wind over the ground h (with the sea at sea): q, how much of its water the air still carries over each cell
// (1 off the sea), and lift, how much the ground rising under it there wrings out.
function windField(h, sea) {
  const E = new Float32Array(N), q = new Float32Array(N), lift = new Float32Array(N), tmp = new Float32Array(N);
  for (let i = 0; i < N; i++) E[i] = h[i] >= sea ? MAX_ELEV * Math.pow((h[i] - sea) / (1 - sea), 1.6) : 0;
  // The ground as the wind feels it, smoothed over about 100 km, so a lone hill doesn't stripe the land behind it.
  const box = (a, r) => {
    for (let y = 0; y < H; y++) { let sum = 0; const o = y * W; for (let x = -r; x <= r; x++) sum += a[o + clamp(x, 0, W - 1)]; for (let x = 0; x < W; x++) { tmp[o + x] = sum / (2 * r + 1); sum += a[o + Math.min(W - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; } }
    for (let x = 0; x < W; x++) { let sum = 0; for (let y = -r; y <= r; y++) sum += tmp[clamp(y, 0, H - 1) * W + x]; for (let y = 0; y < H; y++) { a[y * W + x] = sum / (2 * r + 1); sum += tmp[Math.min(H - 1, y + r + 1) * W + x] - tmp[Math.max(0, y - r) * W + x]; } }
  };
  box(E, 5);
  for (let y = 0; y < H; y++) {
    let w = 1;
    for (let x = 0; x < W; x++) {
      const i = y * W + x, up = x ? Math.max(0, E[i] - E[i - 1]) : 0;
      if (h[i] < sea) w += (1 - w) * 0.1;
      else { w *= 0.9985 * Math.exp(-up / 1500); }
      q[i] = w; lift[i] = Math.min(1, up / 60) * w;
    }
  }
  box(q, 3); box(lift, 3);
  return { q, lift };
}
function computeTN() {
  const nz = makeNoise(world.seed + 99);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) D.tN[y * W + x] = fbm(nz, x / H * 1.2, y / H * 1.2, 3) * 1.4;
}
function fillPits() {
  const h = world.h;
  for (let i = 0; i < N; i++) if (h[i] >= world.sea && D.filled[i] - h[i] > 0 && D.filled[i] - h[i] < 0.012) h[i] = D.filled[i];
}

// ------------------------------------------------------------------ hydrology
function hydrology() {
  const h = world.h, sea = world.sea, filled = D.filled, down = D.down, order = D.order, acc = D.acc, vis = D.vis;
  vis.fill(0); down.fill(-1); heap.clear();
  let cnt = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (h[i] < sea) {
      vis[i] = 1; filled[i] = h[i];
      for (let k = 0; k < 8; k++) { const nx = x + NBX[k], ny = y + NBY[k]; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; if (h[ny * W + nx] >= sea) { heap.push(sea, i); break; } }
    } else if (x === 0 || y === 0 || x === W - 1 || y === H - 1) {
      vis[i] = 1; filled[i] = h[i]; order[cnt++] = i; heap.push(h[i], i);
    }
  }
  while (heap.n) {
    const c = heap.pop(), key = heap.lastKey, cx = c % W, cy = (c / W) | 0;
    for (let k = 0; k < 8; k++) {
      const nx = cx + NBX[k], ny = cy + NBY[k]; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const n = ny * W + nx; if (vis[n]) continue;
      vis[n] = 1; const f = h[n] > key + 1e-6 ? h[n] : key + 1e-6; filled[n] = f; down[n] = c; order[cnt++] = n; heap.push(f, n);
    }
  }
  D.orderN = cnt; // order holds every cell that drains somewhere, outlets first: read backwards, each comes before where it drains
  // acc is the water each cell carries; area, the cells of land that drain through it, itself included.
  const area = D.area; acc.fill(0); area.fill(0);
  for (let i = 0; i < N; i++) if (h[i] >= sea) { acc[i] = 0.25 + world.m[i]; area[i] = 1; }
  for (const sp of world.springs || []) { const i = cellAt(sp.x, sp.y); if (h[i] >= sea) acc[i] += sp.flow; }
  for (let k = cnt - 1; k >= 0; k--) { const i = order[k], d = down[i]; if (d >= 0 && h[d] >= sea) { acc[d] += acc[i]; area[d] += area[i]; } }
  for (let i = 0; i < N; i++) { const l = (h[i] >= sea && filled[i] - h[i] > LAKE_MIN) ? 1 : 0; D.lake[i] = l; D.lakeF[i] = l; }
}

function computeClimate(x0 = 0, y0 = 0, x1 = W - 1, y1 = H - 1) {
  x0 = Math.max(0, x0 | 0); y0 = Math.max(0, y0 | 0); x1 = Math.min(W - 1, x1 | 0); y1 = Math.min(H - 1, y1 | 0);
  const h = world.h, sea = world.sea;
  for (let y = y0; y <= y1; y++) {
    const Ts = seaTemp(y);
    for (let x = x0; x <= x1; x++) {
      const i = y * W + x, E = surfaceM(i);
      const T = Ts + D.tN[i] * 3 - (E > 0 ? E * 0.0065 : 0);
      D.temp[i] = T;
      let b;
      if (h[i] < sea) b = B.OCEAN;
      else if (D.lake[i]) b = B.LAKE;
      else {
        const P = precip(i);
        if (T < -6) b = E > 1200 ? B.SNOW : B.ICE;
        else if (E > 2500) b = T < 1 ? B.SNOW : B.ALPINE;
        else if (T < 0) b = B.TUNDRA;
        else if (E < 70 && P > 2150) b = B.MARSH;
        else if (T < 6) b = P < 320 ? B.STEPPE : B.TAIGA;
        else if (T < 18) b = P < 320 ? B.STEPPE : P < 720 ? B.GRASS : P < 1500 ? B.TFOREST : B.TRAIN;
        else b = P < 420 ? B.DESERT : P < 950 ? B.SAVANNA : P < 1850 ? B.TROP : B.JUNGLE;
      }
      D.biome[i] = b;
    }
  }
}

// ------------------------------------------------------------------ contours
function contourInto(f, lv, out, keep) {
  const seg = (ax, ay, bx, by) => { if (keep && !keep((ax + bx) / 2, (ay + by) / 2)) return; out(ax, ay, bx, by); };
  for (let y = 0; y < H - 1; y++) {
    for (let x = 0; x < W - 1; x++) {
      const i = y * W + x, a = f[i], b = f[i + 1], c = f[i + W + 1], d = f[i + W];
      const code = (a > lv ? 8 : 0) | (b > lv ? 4 : 0) | (c > lv ? 2 : 0) | (d > lv ? 1 : 0);
      if (code === 0 || code === 15) continue;
      const X = x + 0.5, Y = y + 0.5;
      const T = () => [X + (lv - a) / (b - a), Y], R = () => [X + 1, Y + (lv - b) / (c - b)], Bo = () => [X + (lv - d) / (c - d), Y + 1], Le = () => [X, Y + (lv - a) / (d - a)];
      const S = (p, q) => seg(p[0], p[1], q[0], q[1]);
      switch (code) {
        case 1: case 14: S(Le(), Bo()); break;
        case 2: case 13: S(Bo(), R()); break;
        case 3: case 12: S(Le(), R()); break;
        case 4: case 11: S(T(), R()); break;
        case 6: case 9: S(T(), Bo()); break;
        case 7: case 8: S(Le(), T()); break;
        case 5: { const ctr = (a + b + c + d) / 4 > lv; if (ctr) { S(Le(), T()); S(Bo(), R()); } else { S(T(), R()); S(Le(), Bo()); } break; }
        case 10: { const ctr = (a + b + c + d) / 4 > lv; if (ctr) { S(T(), R()); S(Le(), Bo()); } else { S(Le(), T()); S(Bo(), R()); } break; }
      }
    }
  }
}
function pathFromContour(f, lv, path, keep) { contourInto(f, lv, (ax, ay, bx, by) => { path.moveTo(ax, ay); path.lineTo(bx, by); }, keep); return path; }
// Chained into lines, and with passes, each line's corners cut a quarter of the way along both sides that many times
// over (Chaikin's corner cutting), which takes the 45° steps out of an outline traced from a grid of cells.
function chainPath(f, lv, keep, passes = 0, path = new Path2D(), lines = null) {
  const segs = []; contourInto(f, lv, (ax, ay, bx, by) => segs.push(ax, ay, bx, by), keep);
  const n = segs.length / 4, key = (x, y) => Math.round(x * 64) * 100003 + Math.round(y * 64);
  const map = new Map(); const add = (k, s) => { const l = map.get(k); if (l) l.push(s); else map.set(k, [s]); };
  for (let s = 0; s < n; s++) { add(key(segs[s * 4], segs[s * 4 + 1]), s); add(key(segs[s * 4 + 2], segs[s * 4 + 3]), s); }
  const used = new Uint8Array(n);
  const extend = (pts) => {
    for (;;) {
      const ex = pts[pts.length - 2], ey = pts[pts.length - 1]; const l = map.get(key(ex, ey)); let found = -1;
      if (l) for (const s of l) if (!used[s]) { found = s; break; }
      if (found < 0) return;
      used[found] = 1; const o = found * 4;
      if (key(segs[o], segs[o + 1]) === key(ex, ey)) pts.push(segs[o + 2], segs[o + 3]); else pts.push(segs[o], segs[o + 1]);
    }
  };
  for (let s = 0; s < n; s++) {
    if (used[s]) continue; used[s] = 1; const o = s * 4;
    const fwd = [segs[o], segs[o + 1], segs[o + 2], segs[o + 3]]; extend(fwd);
    const back = [segs[o + 2], segs[o + 3], segs[o], segs[o + 1]]; extend(back);
    let pts = []; for (let k = back.length - 2; k >= 2; k -= 2) pts.push(back[k], back[k + 1]); for (let k = 0; k < fwd.length; k++) pts.push(fwd[k]);
    if (passes && pts.length >= 6) {
      const closed = key(pts[0], pts[1]) === key(pts[pts.length - 2], pts[pts.length - 1]);
      for (let k = 0; k < passes; k++) {
        const m = pts.length / 2, out = closed ? [] : [pts[0], pts[1]];
        for (let j = 0; j < m - 1; j++) { const ax = pts[2 * j], ay = pts[2 * j + 1], bx = pts[2 * j + 2], by = pts[2 * j + 3]; out.push(ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25, ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75); }
        if (closed) out.push(out[0], out[1]); else out.push(pts[2 * m - 2], pts[2 * m - 1]);
        pts = out;
      }
    }
    if (lines) lines.push(pts);
    smoothLine(path, pts);
  }
  return path;
}
function smoothLine(path, pts) {
  const n = pts.length / 2; if (n < 2) return;
  path.moveTo(pts[0], pts[1]);
  if (n === 2) { path.lineTo(pts[2], pts[3]); return; }
  for (let j = 1; j < n - 1; j++) { const x = pts[j * 2], y = pts[j * 2 + 1], nx = pts[j * 2 + 2], ny = pts[j * 2 + 3]; path.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2); }
  path.lineTo(pts[(n - 1) * 2], pts[(n - 1) * 2 + 1]);
}
function buildCoast() {
  const p = new Path2D(); pathFromContour(world.h, world.sea, p); chainPath(D.lakeF, 0.5, null, 3, p); D.coast = p;
}
// Number each stretch of sea (water touching at a corner counts as one), so a coast is named after the water it is on.
function buildBodies() {
  const h = world.h, sea = world.sea, body = D.body, q = D.q; body.fill(-1); let nb = 0;
  for (let i = 0; i < N; i++) {
    if (h[i] >= sea || body[i] >= 0) continue;
    let qh = 0, qt = 0; q[qt++] = i; body[i] = nb;
    while (qh < qt) {
      const c = q[qh++], cx = c % W, cy = (c / W) | 0;
      for (let k = 0; k < 8; k++) { const nx = cx + NBX[k], ny = cy + NBY[k]; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const n = ny * W + nx; if (body[n] < 0 && h[n] < sea) { body[n] = nb; q[qt++] = n; } }
    }
    nb++;
  }
}
function buildContours() {
  if (ui.style !== 'atlas') { D.contours = null; return; }
  const p = new Path2D(), sea = world.sea;
  for (const M of [350, 900, 1700, 2700, 3800]) { const e = Math.pow(M / MAX_ELEV, 1 / 1.6); pathFromContour(world.h, sea + e * (1 - sea), p); }
  D.contours = p;
}

// ------------------------------------------------------------------ rivers
const jit = (i, k) => ((hash3(i, k, 911) & 1023) / 1023 - 0.5) * 0.55;
const cxOf = i => (i % W) + 0.5 + jit(i, 1), cyOf = i => ((i / W) | 0) + 0.5 + jit(i, 2);
const riverBucket = a => clamp(Math.floor(Math.log2(a / RIVER_T) * 1.4), 0, 7);
function buildRivers() {
  const h = world.h, sea = world.sea, acc = D.acc, down = D.down, lake = D.lake, isR = D.isR, hasUp = D.hasUp, vis = D.vis;
  isR.fill(0); hasUp.fill(0); vis.fill(0); D.mouth.fill(-1);
  for (let i = 0; i < N; i++) if (h[i] >= sea && !lake[i] && acc[i] > RIVER_T) isR[i] = 1;
  for (let i = 0; i < N; i++) if (isR[i]) { const d = down[i]; if (d >= 0) hasUp[d] = 1; }
  const paths = Array.from({ length: 8 }, () => new Path2D());
  const mouths = [], ends = [];
  for (let i = 0; i < N; i++) {
    if (!isR[i] || hasUp[i]) continue;
    let cur = i; const cells = [];
    for (let guard = 0; guard < 4000; guard++) {
      cells.push(cur); if (vis[cur]) break; vis[cur] = 1;
      const d = down[cur]; if (d < 0) { mouths.push(cur); break; }
      if (h[d] < sea) { mouths.push(cur); cells.push(d); break; }
      if (lake[d] || !isR[d]) { cells.push(d); break; }
      cur = d;
    }
    let run = [], rb = -1;
    for (let j = 0; j < cells.length - 1; j++) {
      const b = riverBucket(acc[cells[j]]);
      if (!run.length) { run.push(cxOf(cells[j]), cyOf(cells[j])); rb = b; }
      else if (b !== rb) { smoothLine(paths[rb], run); run = [cxOf(cells[j]), cyOf(cells[j])]; rb = b; }
      run.push(cxOf(cells[j + 1]), cyOf(cells[j + 1]));
    }
    // A river that reaches the sea ends where its last step crosses the coast (a hair past it, under the coast's line),
    // not out at the middle of the first cell of sea.
    const sea1 = cells[cells.length - 1], shore = cells[cells.length - 2];
    if (run.length >= 4 && cells.length >= 2 && h[sea1] < sea && h[shore] >= sea) {
      const t = Math.min(1, (h[shore] - sea) / (h[shore] - h[sea1]) + 0.08);
      run[run.length - 2] = (shore % W) + 0.5 + ((sea1 % W) - (shore % W)) * t;
      run[run.length - 1] = ((shore / W) | 0) + 0.5 + (((sea1 / W) | 0) - ((shore / W) | 0)) * t;
      ends.push(run[run.length - 2], run[run.length - 1]);
    }
    if (run.length >= 4) smoothLine(paths[rb], run);
  }
  D.riverPaths = paths; D.riverEnds = ends;
  nameRivers();
  mouths.sort((a, b) => acc[b] - acc[a]); D.riverMouths = mouths;
}
function mouthOf(i) {
  const path = []; let cur = i;
  for (let g = 0; g < 5000; g++) {
    if (D.mouth[cur] >= 0) { const m = D.mouth[cur]; for (const c of path) D.mouth[c] = m; return m; }
    path.push(cur); const d = D.down[cur];
    if (d < 0 || world.h[d] < world.sea) { for (const c of path) D.mouth[c] = cur; return cur; }
    cur = d;
  }
  return i;
}
// A river's name, by its mouth: { full: 'River Bahar', on: 'the River Bahar', own } (own: typed in for it).
function riverName(m) { return D.riverNames.get(m) || { full: newRiverName(m, 0), on: riverOn(newRiverName(m, 0)), own: false }; }
// Rivers keep their names. A river (one that reaches the sea, with its tributaries and the lakes on its way) is named
// after its mouth, and the world keeps each mouth's name (world.rivers), so a reload, an Undo or a Redo brings the same
// names back by where the mouths are. After an edit, a river takes the name of the river most of its water ran in
// before, going by how much water each of its cells carried then, so a sea loop over its mouth or a stream it gathers
// leaves it its name. A river that's new gets a new name. No two rivers share a name: the bigger one keeps it, and a
// name typed in for a river comes before others.
const riverKey = s => String(s).trim().toLowerCase().replace(/^the\s+/, '').replace(/^river\s+/, '');
const riverOn = full => /^the /i.test(full) ? 'the ' + full.slice(4) : 'the ' + full;
// What each river cell was called at the last naming, as an index into list, and the water it carried then.
const RV = { cell: new Int32Array(N).fill(-1), acc: new Float32Array(N), list: [] };
// A world put in place of another starts with none: its own names come from what it kept (world.rivers).
function forgetRivers() { RV.cell.fill(-1); RV.list = []; }
// Set for the next naming when world.rivers has just been put back as it was (an Undo or a Redo), or changed by hand.
let riversFromTable = false;
// Try k = 0 first: that's the name a mouth has always had from its world's seed.
function newRiverName(m, k) {
  const s = k ? world.seed + k * 7919 : world.seed, rng = mulberry32(hash3(m, s, 77));
  const core = makeName(TONGUE_IDS[hash3(m, s, 5) % TONGUE_IDS.length], rng, { bare: true });
  return rng() < 0.55 ? `River ${core}` : `The ${core}`;
}
function nameRivers() {
  const isR = D.isR, acc = D.acc, votes = new Map(), mouths = new Set();
  for (let i = 0; i < N; i++) {
    if (!isR[i]) continue; const m = mouthOf(i); mouths.add(m);
    const e = RV.cell[i]; if (e < 0) continue;
    let v = votes.get(m); if (!v) votes.set(m, v = new Map()); v.set(e, (v.get(e) || 0) + RV.acc[i]);
  }
  const kept = new Map(), fromTable = riversFromTable || !RV.list.length; riversFromTable = false;
  if (fromTable) for (const r of world.rivers || []) kept.set(r.y * W + r.x, r);
  const order = [...mouths].sort((a, b) => acc[b] - acc[a] || a - b), got = new Map(), used = new Set();
  const give = (m, name, own) => { got.set(m, { full: name, on: riverOn(name), own: !!own }); used.add(riverKey(name)); };
  for (const own of [true, false]) for (const m of order) { const r = kept.get(m); if (r && !got.has(m) && !!r.own === own && !used.has(riverKey(r.name))) give(m, r.name, r.own); }
  const pairs = [];
  for (const [m, v] of votes) if (!got.has(m)) for (const [e, w] of v) pairs.push([RV.list[e].own ? 1 : 0, w, m, RV.list[e]]);
  pairs.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  for (const [, , m, r] of pairs) if (!got.has(m) && !used.has(riverKey(r.name))) give(m, r.name, r.own);
  for (const m of order) if (!got.has(m)) { let k = 0, nm; do nm = newRiverName(m, k++); while (used.has(riverKey(nm)) && k < 60); give(m, nm, false); }
  D.riverNames = got;
  world.rivers = order.map(m => { const r = got.get(m); return r.own ? { x: m % W, y: (m / W) | 0, name: r.full, own: true } : { x: m % W, y: (m / W) | 0, name: r.full }; });
  const at = new Map(order.map((m, k) => [m, k]));
  RV.list = order.map(m => ({ name: got.get(m).full, own: got.get(m).own })); RV.cell.fill(-1);
  for (let i = 0; i < N; i++) if (isR[i]) { RV.cell[i] = at.get(mouthOf(i)); RV.acc[i] = acc[i]; }
}

// ------------------------------------------------------------------ atlas glyphs
const TREE_STEP = 3.3; // cells between trees, reeds and dunes
function buildGlyphs() {
  const g = []; D.glyphs = g;
  if (ui.style !== 'atlas') return;
  const h = world.h, sea = world.sea, seed = world.seed;
  const S1 = 5.4;
  for (let gy = 0; gy * S1 < H; gy++) for (let gx = 0; gx * S1 < W; gx++) {
    const r = hash3(gx, gy, seed ^ 0x9e37); const x = (gx + ((r & 255) / 255) * 0.8 + 0.1) * S1, y = (gy + (((r >>> 8) & 255) / 255) * 0.8 + 0.1) * S1;
    if (x >= W - 1 || y >= H - 1) continue; const i = (y | 0) * W + (x | 0); if (h[i] < sea || D.lake[i]) continue;
    const E = elevM(i);
    if (E > 1450) g.push({ t: 0, x, y, z: 2.4 + clamp((E - 1450) / 2600, 0, 1) * 3.2, snow: D.biome[i] === B.SNOW });
    else if (E > 700 && ((r >>> 16) & 3) === 0) g.push({ t: 1, x, y, z: 1.7 });
  }
  const S2 = TREE_STEP;
  for (let gy = 0; gy * S2 < H; gy++) for (let gx = 0; gx * S2 < W; gx++) {
    const r = hash3(gx, gy, seed ^ 0x51f1); const x = (gx + ((r & 255) / 255) * 0.9 + 0.05) * S2, y = (gy + (((r >>> 8) & 255) / 255) * 0.9 + 0.05) * S2;
    if (x >= W - 1 || y >= H - 1) continue; const i = (y | 0) * W + (x | 0); if (h[i] < sea || D.lake[i]) continue;
    if (elevM(i) > 1250) continue;
    const b = D.biome[i], k = ((r >>> 20) & 255) / 255; // k: which go first when the map is too small for them all
    if (b === B.TAIGA) g.push({ t: 3, x, y, z: 1, k });
    else if (b === B.TFOREST || b === B.TRAIN || b === B.TROP || b === B.JUNGLE) { if (b !== B.TFOREST || ((r >>> 16) & 3) !== 0) g.push({ t: 2, x, y, z: 1, k }); }
    else if (b === B.MARSH && ((r >>> 16) & 1) === 0) g.push({ t: 4, x, y, z: 1, k });
    else if (b === B.DESERT && ((r >>> 16) & 7) === 0) g.push({ t: 5, x, y, z: 1, k });
  }
  g.sort((a, b) => a.y - b.y);
}

// ------------------------------------------------------------------ politics
function territories() {
  const caps = world.places.filter(p => p.kind === 'capital' && p.realm);
  D.realms = caps.map((p, idx) => ({
    idx, place: p, area: 0, pop: 0, count: 0, lx: p.x, ly: p.y,
    get name() { return p.realm.name; }, get title() { return p.realm.title; }, get color() { return p.realm.color; },
    get tongue() { return p.tongue; }, get display() { return realmDisplay(p.realm); },
  }));
  // cost decides which realm a cell falls to, reach how far a realm gets: a big river is dear to cross, so where two
  // realms meet near one the border follows the river, but it doesn't shorten a realm's reach.
  const own = D.owner, cost = D.cost, reach = D.reach, h = world.h, sea = world.sea, Lim = 115, cross = riverCrossing(), rough = roughGround();
  const run = seeds => {
    own.fill(-1); cost.fill(Infinity); heap.clear();
    for (const s of seeds) { const i = cellAt(s.x, s.y); if (s.c < cost[i]) { cost[i] = reach[i] = s.c; own[i] = s.r; heap.push(s.c, i); } }
    while (heap.n) {
      const c = heap.pop(); if (heap.lastKey > cost[c]) continue;
      const cx = c % W, cy = (c / W) | 0;
      for (let k = 0; k < 8; k++) {
        const nx = cx + NBX[k], ny = cy + NBY[k]; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const n = ny * W + nx; let step;
        if (h[n] < sea) step = 4.5;
        else { const b = D.biome[n]; step = 1 + 4.5 * (h[n] - sea) / (1 - sea) + (D.lake[n] ? 3 : 0) + ((b === B.DESERT || b === B.ICE || b === B.SNOW) ? 1.2 : 0); }
        // A step between two river cells set corner to corner crosses the river too.
        let over = cross[n]; if (k >= 4 && !over) over = Math.min(cross[cy * W + nx], cross[ny * W + cx]);
        step *= rough[n];
        const nr = reach[c] + step * NBD[k], nc = cost[c] + step * NBD[k] + over;
        if (nc < cost[n] && nr <= Lim) { cost[n] = nc; reach[n] = nr; own[n] = own[c]; heap.push(nc, n); }
      }
    }
  };
  run(D.realms.map(r => ({ x: r.place.x, y: r.place.y, c: 0, r: r.idx })));
  const seeds = D.realms.map(r => ({ x: r.place.x, y: r.place.y, c: 0, r: r.idx }));
  for (const p of world.places) {
    if (p.kind === 'capital' || p.kind === 'landmark') continue;
    const o = own[cellAt(p.x, p.y)]; if (o >= 0) seeds.push({ x: p.x, y: p.y, c: KINDS[p.kind].claim * Lim, r: o });
  }
  run(seeds);
  const sx = D.realms.map(() => 0), sy = D.realms.map(() => 0);
  for (let i = 0; i < N; i++) { const o = own[i]; if (o >= 0 && h[i] >= sea) { const r = D.realms[o]; r.area++; sx[o] += i % W; sy[o] += (i / W) | 0; } }
  for (const r of D.realms) {
    if (!r.area) continue;
    let cx = sx[r.idx] / r.area + 0.5, cy = sy[r.idx] / r.area + 0.5;
    if (own[cellAt(cx, cy)] !== r.idx || !isLand(cellAt(cx, cy))) {
      let bd = Infinity, bi = -1;
      for (let i = 0; i < N; i++) if (own[i] === r.idx && h[i] >= sea) { const d = (i % W - cx) ** 2 + (((i / W) | 0) - cy) ** 2; if (d < bd) { bd = d; bi = i; } }
      if (bi >= 0) { cx = bi % W + 0.5; cy = ((bi / W) | 0) + 0.5; }
    }
    const cp = r.place;
    if (Math.hypot(cx - cp.x, cy - cp.y) < 16) {
      for (const dy of [15, -15, 22, -22]) { const j = cellAt(cp.x, cp.y + dy); if (own[j] === r.idx && h[j] >= sea) { cx = cp.x; cy = cp.y + dy; break; } }
    }
    r.lx = cx; r.ly = cy;
  }
  realmPops();
}
// Each realm's people and settlements, from its places' own numbers (a population typed on a place's page among them).
function realmPops() {
  for (const r of D.realms) { r.pop = 0; r.count = 0; }
  for (const p of world.places) { if (p.kind === 'landmark') continue; const o = D.owner[cellAt(p.x, p.y)]; if (o >= 0 && D.realms[o]) { D.realms[o].pop += p.pop || 0; D.realms[o].count++; } }
}
// What crossing each cell costs a realm spreading over it: nothing, or on a big river (more than 6 times the water a
// river needs to show) from 20 up to 40 for the greatest.
function riverCrossing() {
  const a = D.cross, big = RIVER_T * 6;
  for (let i = 0; i < N; i++) a[i] = D.isR[i] && D.acc[i] > big && world.h[i] >= world.sea ? Math.min(40, 20 + 6 * Math.log2(D.acc[i] / big)) : 0;
  return a;
}
// How hard each cell is going for a realm, beyond its height and kind of land: a broad, gentle noise from the world's
// seed, a third either way at most, so a realm's edge where its reach runs out wanders instead of drawing an arc.
const roughCache = { seed: null, a: new Float32Array(N) };
function roughGround() {
  if (roughCache.seed === world.seed) return roughCache.a;
  const nz = makeNoise(hash3(world.seed, 4111, 7)), a = roughCache.a;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) a[y * W + x] = 1 + 0.33 * clamp(fbm(nz, x / 28, y / 28, 3) * 1.6, -1, 1);
  roughCache.seed = world.seed; return a;
}
function blur(a) {
  const t = D.tmp;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; t[i] = (a[x > 0 ? i - 1 : i] + a[i] + a[x < W - 1 ? i + 1 : i]) / 3; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; a[i] = (t[y > 0 ? i - W : i] + t[i] + t[y < H - 1 ? i + W : i]) / 3; }
}
function buildBorders() {
  const ind = D.ind, own = D.owner, h = world.h, sea = world.sea;
  const keep = (mx, my) => h[cellAt(mx, my)] >= sea;
  D.borders = D.realms.map(r => { for (let i = 0; i < N; i++) ind[i] = own[i] === r.idx ? 1 : 0; blur(ind); blur(ind); return chainPath(ind, 0.5, keep); });
}
// ------------------------------------------------------------------ roads
// What a step onto a cell costs a road: dearer up high and on steep ground, less beside a river (along its valley) and
// a little more to cross one; deserts, ice and marsh are hard going, and sea and lakes can't be crossed at all.
function roadStep(c, n) {
  const h = world.h, sea = world.sea;
  if (h[n] < sea || D.lake[n]) return Infinity;
  const b = D.biome[n], up = (h[n] - sea) / (1 - sea);
  let st = 1 + 7 * up + 60 * Math.abs(h[n] - h[c]);
  if (b === B.DESERT || b === B.ICE || b === B.SNOW || b === B.MARSH) st += 1.5;
  if (D.isR[n]) st += 2.5;
  else { const x = n % W, y = (n / W) | 0; for (let k = 0; k < 4; k++) { const nx = x + NBX[k], ny = y + NBY[k]; if (nx >= 0 && ny >= 0 && nx < W && ny < H && D.isR[ny * W + nx]) { st *= 0.6; break; } } }
  return st;
}
// The roads: from each capital along the easiest ground to every settlement of its realm, and to the capitals of the
// realms beside it. Each is a list of cells from its far end to the capital it starts at. They follow the places and the
// land, so they are worked out again whenever the realms are, and never saved.
function buildRoads() {
  const rcost = D.rcost, from = D.rfrom, nb = D.realms.length ? realmNeighbours() : [], roads = [];
  for (const r of D.realms) {
    const src = cellAt(r.place.x, r.place.y);
    const targets = new Map();
    for (const p of world.places) { if (p.kind === 'landmark' || p === r.place) continue; const i = cellAt(p.x, p.y); if (p.kind !== 'capital' ? D.owner[i] === r.idx : nb[r.idx].includes(D.realms.findIndex(q => q.place === p)) && D.realms.findIndex(q => q.place === p) > r.idx) targets.set(p, i); }
    if (!targets.size) continue;
    rcost.fill(Infinity); from.fill(-1); heap.clear(); rcost[src] = 0; heap.push(0, src);
    let left = new Set(targets.values());
    while (heap.n && left.size) {
      const c = heap.pop(); if (heap.lastKey > rcost[c]) continue;
      left.delete(c);
      const cx = c % W, cy = (c / W) | 0;
      for (let k = 0; k < 8; k++) {
        const nx = cx + NBX[k], ny = cy + NBY[k]; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const n = ny * W + nx, st = roadStep(c, n); if (st === Infinity) continue;
        const nc = rcost[c] + st * NBD[k];
        if (nc < rcost[n]) { rcost[n] = nc; from[n] = c; heap.push(nc, n); }
      }
    }
    for (const [p, i] of targets) {
      if (rcost[i] === Infinity || i === src) continue;
      const cells = []; for (let c = i, g = 0; c >= 0 && g < N; c = from[c], g++) cells.push(c);
      roads.push({ from: p, to: r.place, cells });
    }
  }
  D.roads = roads;
  buildRoadPath();
}
// The roads as drawn: the roads between towns as one set of lines, each stretch once, joined into runs between the
// places where roads meet or end; and the roads you drew.
function buildRoadPath() {
  const roads = D.roads;
  // Drawn as one set of lines: each stretch of road once, joined into runs between the places where roads meet or end.
  const adj = new Map(), link = (a, b) => { if (!adj.has(a)) adj.set(a, new Set()); adj.get(a).add(b); };
  for (const rd of roads) for (let k = 0; k + 1 < rd.cells.length; k++) { link(rd.cells[k], rd.cells[k + 1]); link(rd.cells[k + 1], rd.cells[k]); }
  const path = new Path2D(), done = new Set(), key = (a, b) => a < b ? a * N + b : b * N + a;
  const run = (a, b) => {
    const pts = [cxOf(a), cyOf(a)]; let prev = a, cur = b; done.add(key(a, b));
    for (;;) {
      pts.push(cxOf(cur), cyOf(cur));
      const nx = adj.get(cur); if (nx.size !== 2) break;
      const next = [...nx].find(q => q !== prev); if (done.has(key(cur, next))) break;
      done.add(key(cur, next)); prev = cur; cur = next;
    }
    smoothLine(path, pts);
  };
  for (const [a, nx] of adj) if (nx.size !== 2) for (const b of nx) if (!done.has(key(a, b))) run(a, b);
  for (const [a, nx] of adj) for (const b of nx) if (!done.has(key(a, b))) run(a, b);
  for (const r of world.roads || []) smoothLine(path, r.pts);
  D.roadPath = path;
}
// ------------------------------------------------------------------ base render
function renderBase(x0 = 0, y0 = 0, x1 = W - 1, y1 = H - 1) {
  x0 = Math.max(0, x0 | 0); y0 = Math.max(0, y0 | 0); x1 = Math.min(W - 1, x1 | 0); y1 = Math.min(H - 1, y1 | 0);
  const atlas = ui.style === 'atlas', h = world.h, sea = world.sea, sd = L_SEA.img.data, ld = L_LAND.img.data, bio = D.biome;
  const K = atlas ? 4.5 : 11;
  const shallow = atlas ? [201, 216, 208] : [104, 166, 182];
  const beach = atlas ? [238, 226, 192] : [219, 205, 160];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = y * W + x, p = i * 4, hv = h[i];
      if (hv < sea) {
        const d = (sea - hv) / sea; let r, g, b;
        if (atlas) { const t = smooth(0, 0.35, d); r = lerp(201, 170, t); g = lerp(216, 194, t); b = lerp(208, 192, t); }
        else if (d < 0.1) { const t = d / 0.1; r = lerp(104, 54, t); g = lerp(166, 112, t); b = lerp(182, 144, t); }
        else { const t = smooth(0.1, 0.7, d); r = lerp(54, 24, t); g = lerp(112, 56, t); b = lerp(144, 90, t); }
        sd[p] = r; sd[p + 1] = g; sd[p + 2] = b; sd[p + 3] = 255; ld[p + 3] = 0;
        continue;
      }
      const bi = bio[i]; const c = atlas ? ATL[bi] : TER[bi];
      let r = c[0], g = c[1], b = c[2];
      if (bi !== B.LAKE) {
        const E = elevM(i);
        if (E < 60 && bi !== B.ICE && bi !== B.SNOW && bi !== B.MARSH && D.temp[i] > 3 &&
          ((x > 0 && h[i - 1] < sea) || (x < W - 1 && h[i + 1] < sea) || (y > 0 && h[i - W] < sea) || (y < H - 1 && h[i + W] < sea))) {
          r = lerp(r, beach[0], 0.7); g = lerp(g, beach[1], 0.7); b = lerp(b, beach[2], 0.7);
        }
        if (!atlas) { if (bi !== B.SNOW && bi !== B.ICE) { const k = smooth(900, 3200, E) * 0.55; r = lerp(r, 128, k); g = lerp(g, 118, k); b = lerp(b, 104, k); } }
        else { const k = 1 - smooth(500, 3800, E) * 0.16 + ((hash3(x, y, 3) & 15) - 7.5) * 0.004; r *= k; g *= k; b *= k; }
        const xl = x > 0 ? i - 1 : i, xr = x < W - 1 ? i + 1 : i, yu = y > 0 ? i - W : i, yd = y < H - 1 ? i + W : i;
        const sh = clamp(1 + ((h[xr] - h[xl]) + (h[yd] - h[yu])) * K, 0.6, 1.3);
        r *= sh; g *= sh; b *= sh;
      }
      ld[p] = r; ld[p + 1] = g; ld[p + 2] = b; ld[p + 3] = 255;
      sd[p] = shallow[0]; sd[p + 1] = shallow[1]; sd[p + 2] = shallow[2]; sd[p + 3] = 255;
    }
  }
  L_SEA.x.putImageData(L_SEA.img, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
  L_LAND.x.putImageData(L_LAND.img, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
}

function fertility(i) {
  let f = 0.6 + FERT[D.biome[i]] * 0.7; const x = i % W, y = (i / W) | 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const j = ny * W + nx; if (world.h[j] < world.sea) f += 0.03; else if (D.isR[j]) f += 0.04; }
  return f;
}
function rollPop(kind, i, rng) { const r = POP[kind]; if (!r) return 0; return roundSig(r[0] * Math.pow(r[1] / r[0], rng()) * fertility(i), 2); }
// Pairs of realm colours that look alike to someone with colour blindness: less than 10 apart (CIEDE2000) once
// simulated for protanopia, deuteranopia or tritanopia at full strength, with the matrices of Machado, Oliveira and
// Fernandes, 'A Physiologically-based Model for Simulation of Color Vision Deficiency' (IEEE TVCG, 2009), table 1.
const CLASH = new Set([['Purple', 'Indigo'], ['Red', 'Olive'], ['Blue', 'Purple'], ['Olive', 'Orange'], ['Ochre', 'Orange'], ['Teal', 'Rose'], ['Blue', 'Indigo'], ['Ochre', 'Olive'], ['Blue', 'Teal'], ['Red', 'Rose']]
  .flatMap(([a, b]) => { const x = REALM_COLORS[REALM_COLOR_NAMES.indexOf(a)], y = REALM_COLORS[REALM_COLOR_NAMES.indexOf(b)]; return [x + y, y + x]; }));
// The realms whose land meets, as a list of neighbours for each realm (three or more cells of border on land).
function realmNeighbours() {
  const n = D.realms.length, c = new Map(), o = D.owner, h = world.h, sea = world.sea;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, a = o[i]; if (a < 0 || h[i] < sea) continue;
    for (const j of [x < W - 1 ? i + 1 : -1, y < H - 1 ? i + W : -1]) { if (j < 0 || h[j] < sea) continue; const b = o[j]; if (b >= 0 && b !== a) { const k = Math.min(a, b) * n + Math.max(a, b); c.set(k, (c.get(k) || 0) + 1); } }
  }
  const nb = D.realms.map(() => []);
  for (const [k, v] of c) if (v >= 3) { const a = Math.floor(k / n), b = k % n; nb[a].push(b); nb[b].push(a); }
  return nb;
}
// Once the realms are placed, give each a colour no other realm has that doesn't look like a neighbour's (see CLASH).
// The realms in keep hold the colours they have. Where no such set of colours exists, the one with the fewest pairs
// alike.
function colourRealms(rng, keep = new Set()) {
  const rs = D.realms, nb = realmNeighbours(), col = rs.map(r => keep.has(r.place.id) ? r.color : null);
  const order = rs.map((r, k) => k).filter(k => col[k] === null).sort((a, b) => nb[b].length - nb[a].length);
  const prefs = order.map(() => shuffle(REALM_COLORS.slice(), rng));
  let best = null, bestBad = Infinity, tries = 0;
  const go = (d, bad) => {
    if (bad >= bestBad || ++tries > 20000) return;
    if (d === order.length) { best = col.slice(); bestBad = bad; return; }
    const k = order[d];
    for (const c of prefs[d]) {
      if (col.includes(c) && order.length + keep.size <= REALM_COLORS.length) continue;
      col[k] = c; go(d + 1, bad + nb[k].filter(j => col[j] && CLASH.has(c + col[j])).length); col[k] = null;
      if (bestBad === 0) return;
    }
  };
  go(0, 0);
  if (best) rs.forEach((r, k) => { r.place.realm.color = best[k]; });
}
// A realm's name is one no other realm has, or had (a capital made a town keeps its realm for later).
function newRealm(tongue, rng) {
  const used = new Set(world.places.map(p => (p.realm || p.oldRealm || {}).color).filter(Boolean));
  const free = REALM_COLORS.filter(c => !used.has(c)), taken = new Set();
  for (const p of world.places) for (const r of [p.realm, p.oldRealm]) if (r) taken.add(r.name);
  let name = makeName(tongue, rng, { realm: true });
  for (let k = 0; k < 20 && taken.has(name); k++) name = makeName(tongue, rng, { realm: true });
  return { name, title: pick(rng, TONGUES[tongue].titles), color: free.length ? pick(rng, free) : pick(rng, REALM_COLORS) };
}
// A name no other place has yet, so the Codex, rumors and directions never mean two places at once.
function freshName(make) { let n = make(); for (let k = 0; k < 10 && world.places.some(q => q.name === n); k++) n = make(); return n; }
function makePlace(kind, x, y, rng, o = {}) {
  const i = cellAt(x, y), own = D.owner[i];
  const tongue = o.tongue || (own >= 0 && D.realms[own] ? D.realms[own].tongue : pick(rng, TONGUE_IDS));
  const p = { id: world.nextId++, kind, x, y, tongue, name: '', lore: '', pop: 0 };
  if (kind === 'landmark') { p.sub = o.sub || 'ruin'; p.name = freshName(() => landmarkName(p.sub, tongue, rng)); }
  else { p.name = freshName(() => makeName(tongue, rng)); p.pop = rollPop(kind, i, rng); }
  if (kind === 'capital') p.realm = newRealm(tongue, rng);
  return p;
}
function siteScore(i) {
  const h = world.h, sea = world.sea; let s = FERT[D.biome[i]]; const x = i % W, y = (i / W) | 0; let river = 0, coast = false;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const j = ny * W + nx; if (h[j] < sea) coast = true; else if (D.acc[j] > RIVER_T) river = Math.max(river, D.acc[j]); }
  if (river) s += 0.5 + Math.min(0.6, Math.log2(river / RIVER_T) * 0.15);
  if (coast) s += 0.55;
  if (elevM(i) < 400) s += 0.15;
  return s;
}
function landmarkFits(sub, E, b, coastal) {
  switch (sub) {
    case 'ruin': return E < 1200 && [B.GRASS, B.TFOREST, B.TRAIN, B.DESERT, B.STEPPE, B.SAVANNA, B.JUNGLE].includes(b);
    case 'tower': return E > 500 && E < 2200;
    case 'temple': return E > 1400 || coastal;
    case 'cave': return E > 900 && E < 2600;
    case 'battle': return E < 700 && [B.GRASS, B.STEPPE, B.SAVANNA].includes(b);
    default: return E < 1500;
  }
}
function nearWater(i, r) { const x = i % W, y = (i / W) | 0; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; if (world.h[ny * W + nx] < world.sea) return true; } return false; }
const DRY_M = 3; // the least height above the sea a generated place goes on
// A spot for a generated place: the cell itself if it stands DRY_M or more above the sea, or else the nearest dry land
// within two cells that does (so a coastal town moves a cell or two inland), or -1 if there is none.
function dryNear(i) {
  if (elevM(i) >= DRY_M) return i;
  const x = i % W, y = (i / W) | 0; let best = -1, bd = Infinity;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const nx = x + dx, ny = y + dy, d = dx * dx + dy * dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H || d >= bd) continue;
    const j = ny * W + nx; if (!D.lake[j] && world.h[j] >= world.sea && elevM(j) >= DRY_M) { bd = d; best = j; }
  }
  return best;
}
// Every island of 20,000 km² (200 cells) or more with nothing on it gets a village, on its best site, and a landmark
// where one fits, so a big island far from the realms isn't left blank. Ice, snowfields and bare rock aren't settled.
function settleIslands(rng) {
  const h = world.h, sea = world.sea, comp = D.dist, q = D.q; comp.fill(-1);
  for (let s = 0; s < N; s++) {
    if (h[s] < sea || comp[s] >= 0) continue;
    let qh = 0, qt = 0; q[qt++] = s; comp[s] = 1;
    while (qh < qt) { const c = q[qh++], x = c % W, y = (c / W) | 0; for (let k = 0; k < 4; k++) { const nx = x + NBX[k], ny = y + NBY[k]; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const n = ny * W + nx; if (comp[n] < 0 && h[n] >= sea) { comp[n] = 1; q[qt++] = n; } } }
    if (qt < 200) continue;
    const cells = q.slice(0, qt), on = new Set(cells);
    if (world.places.some(p => on.has(cellAt(p.x, p.y)))) continue;
    let best = -1, bs = -Infinity;
    for (const i of cells) {
      const x = i % W, y = (i / W) | 0; if (x < 4 || y < 4 || x > W - 5 || y > H - 5 || D.lake[i]) continue;
      const b = D.biome[i], E = elevM(i); if (E < DRY_M || E > 1800 || b === B.ICE || b === B.SNOW || b === B.ALPINE) continue;
      const sc = siteScore(i); if (sc > bs) { bs = sc; best = i; }
    }
    if (best < 0) continue;
    const v = makePlace('village', best % W + 0.5, ((best / W) | 0) + 0.5, rng); world.places.push(v);
    const subs = shuffle(Object.keys(LANDMARKS), rng);
    find: for (const sub of subs) for (let k = 0; k < 400; k++) {
      const i = cells[(rng() * cells.length) | 0], x = i % W + 0.5, y = ((i / W) | 0) + 0.5;
      if (D.lake[i] || elevM(i) < DRY_M || x < 8 || y < 8 || x > W - 8 || y > H - 8 || Math.hypot(x - v.x, y - v.y) < 8) continue;
      if (!landmarkFits(sub, elevM(i), D.biome[i], nearWater(i, 1))) continue;
      world.places.push(makePlace('landmark', x, y, rng, { sub })); break find;
    }
  }
}
// keep: places that stay as they are, with their names and notes (a capital among them keeps its realm); the new
// capitals and towns are founded around them.
function populate(seed, keep = []) {
  const rng = mulberry32(seed * 7 + 13);
  world.places = keep.slice(); world.labels = [];
  const kept = new Set(keep.map(p => p.id)), keptCaps = keep.filter(p => p.kind === 'capital' && p.realm);
  const h = world.h, sea = world.sea;
  let land = 0; for (let i = 0; i < N; i++) if (h[i] >= sea) land++;
  // Places go on ground at least 3 m above the sea (DRY_M), so the first few steps up of the sea slider don't drown
  // them: a site lower than that moves to the nearest that high, a cell or two inland. Only where there is none near
  // does a place keep its low site, and then only on land with too few others.
  const cands = [], low = [];
  for (let k = 0; k < 9000; k++) {
    const i0 = (rng() * N) | 0; if (h[i0] < sea || D.lake[i0]) continue;
    const x0 = i0 % W, y0 = (i0 / W) | 0; if (x0 < 4 || y0 < 4 || x0 > W - 5 || y0 > H - 5) continue;
    const b = D.biome[i0]; if (elevM(i0) > 1800 || b === B.ICE || b === B.SNOW || b === B.ALPINE) continue;
    const s = siteScore(i0) + rng() * 0.5, i = dryNear(i0);
    if (i < 0) low.push({ i: i0, x: x0 + 0.5, y: y0 + 0.5, s }); else cands.push({ i, x: i % W + 0.5, y: ((i / W) | 0) + 0.5, s });
  }
  if (cands.length < 60) cands.push(...low);
  cands.sort((a, b) => b.s - a.s);
  // One realm for about every 15,000 cells of land, up to five, then one more or one fewer as the seed has it.
  const nRealms = clamp(clamp(Math.round(land / 15000) + 1, 2, 5) + Math.floor(mulberry32(seed * 13 + 5)() * 3) - 1, 2, 6);
  // The new realms take tongues the kept ones don't have, while there are any.
  const keptTongues = new Set(keptCaps.map(p => p.tongue)), tongues = shuffle(TONGUE_IDS.filter(t => !keptTongues.has(t)), rng).concat([...keptTongues]);
  const far = (c, list, d) => list.every(p => (p.x - c.x) ** 2 + (p.y - c.y) ** 2 >= d * d);
  const caps = keptCaps.map(p => ({ x: p.x, y: p.y }));
  for (const minD of [85, 65, 45]) { for (const c of cands) { if (caps.length >= nRealms) break; if (far(c, caps, minD) && far(c, keep, 8)) caps.push(c); } if (caps.length >= nRealms) break; }
  caps.slice(keptCaps.length).forEach((c, k) => world.places.push(makePlace('capital', c.x, c.y, rng, { tongue: tongues[k % tongues.length] })));
  territories();
  for (const r of D.realms) {
    for (const [kind, count, minD] of [['city', 1, 24], ['town', 3, 15], ['village', 4, 9]]) {
      let left = count;
      for (const c of cands) { if (!left) break; if (D.owner[c.i] !== r.idx || !far(c, world.places, minD)) continue; world.places.push(makePlace(kind, c.x, c.y, rng)); left--; }
    }
  }
  // A few villages where no capital's land reaches yet. The towns' own claims below can still bring one into a realm.
  let free = 3;
  for (const c of cands) { if (!free) break; if (D.owner[c.i] !== -1 || !far(c, world.places, 12)) continue; world.places.push(makePlace('village', c.x, c.y, rng)); free--; }
  for (const sub of Object.keys(LANDMARKS)) {
    for (let k = 0; k < 4000; k++) {
      const i0 = (rng() * N) | 0; if (h[i0] < sea || D.lake[i0]) continue;
      const i = dryNear(i0); if (i < 0) continue;
      const x = i % W + 0.5, y = ((i / W) | 0) + 0.5; if (x < 8 || y < 8 || x > W - 8 || y > H - 8) continue;
      if (!landmarkFits(sub, elevM(i), D.biome[i], nearWater(i, 1)) || !far({ x, y }, world.places, 10)) continue;
      world.places.push(makePlace('landmark', x, y, rng, { sub })); break;
    }
  }
  settleIslands(rng);
  territories();
  colourRealms(rng, new Set(keptCaps.map(p => p.id)));
  // No city outgrows its capital: each is held under four-fifths of the people of the capital whose realm it is in.
  for (const p of world.places) {
    if (p.kind !== 'city' || kept.has(p.id)) continue;
    const o = D.owner[cellAt(p.x, p.y)], cap = o >= 0 && D.realms[o] ? D.realms[o].place.pop : 0;
    if (cap && p.pop >= cap * 0.8) p.pop = floorSig(cap * 0.8 - 1, 2);
  }
  // A village or town the final borders put in a realm with another tongue (a free village claimed after all, or one
  // a neighbour's towns took) takes the realm's tongue and a name in it, so towns sound like the realm they are in.
  // Each draws from its own numbers, so no other name in the world changes.
  for (const p of world.places) {
    if (p.kind === 'capital' || p.kind === 'landmark' || kept.has(p.id)) continue;
    const o = D.owner[cellAt(p.x, p.y)], r = o >= 0 ? D.realms[o] : null;
    if (!r || r.tongue === p.tongue) continue;
    p.tongue = r.tongue; const own = mulberry32(hash3(seed, p.id, 61));
    p.name = freshName(() => makeName(p.tongue, own));
  }
  autoLabels(rng);
}
// Where a generated name can go: wholly on the map, and clear of the compass in the top-right corner and of the scale
// bar in the bottom-left, which on a laptop reaches about 180 cells along and 33 up (it is sized in pixels, so it
// covers less of a bigger map).
const clearSpot = (x, y, half, size) => x - half >= 2 && x + half <= W - 2 && y - size >= 6 && y + size <= H - 6 && !(x + half > W - 70 && y - size < 44) && !(x - half < 182 && y + size * 0.6 > H - 33);
const nameHalf = (text, size) => Math.ceil(text.length * size * 0.36) + 2;
// The name an Inland sea world's title gives its sea: X, from 'The Shores of X' or 'The X Basin'.
const titleCore = name => { const m = /^The Shores of (.+)$/.exec(name || '') || /^The (.+) Basin$/.exec(name || ''); return m ? m[1] : null; };
const LAKE_DIST = new Int16Array(N);
// Names for the water, as a map would have them: Ocean or Sea for the open water, beside the land rather than in a
// corner of the map; Bay, Gulf or Sound only on an inlet, water with land on three sides; every enclosed sea of
// 30,000 km² or more (on an Inland sea world the biggest takes the title's name, so 'The Shores of X' is on the X Sea);
// and the lakes of 30,000 km² or more. Each is named in the tongue of the realm that holds the water, where one does.
function autoLabels(rng) {
  const h = world.h, sea = world.sea, dist = D.dist, q = D.q; dist.fill(-1); let qh = 0, qt = 0;
  buildBodies();
  for (let i = 0; i < N; i++) if (h[i] >= sea) { dist[i] = 0; q[qt++] = i; }
  while (qh < qt) {
    const c = q[qh++], x = c % W, y = (c / W) | 0;
    for (let k = 0; k < 4; k++) { const nx = x + NBX[k], ny = y + NBY[k]; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const n = ny * W + nx; if (dist[n] < 0) { dist[n] = dist[c] + 1; q[qt++] = n; } }
  }
  const tg = () => D.realms.length ? pick(rng, D.realms).tongue : pick(rng, TONGUE_IDS);
  // The tongue of the realm that holds most of some water, or any realm's.
  const tongueOf = cells => { const n = new Map(); for (const i of cells) { const o = D.owner[i]; if (o >= 0 && D.realms[o]) n.set(o, (n.get(o) || 0) + 1); } let best = -1, bn = 0; for (const [o, c] of n) if (c > bn) { bn = c; best = o; } return best >= 0 ? D.realms[best].tongue : tg(); };
  const named = [], far = (x, y, d) => named.every(l => Math.hypot(l.x - x, l.y - y) > d);
  const put = (text, i, size) => { const l = { id: world.nextId++, kind: 'sea', text, x: i % W + 0.5, y: ((i / W) | 0) + 0.5, size, angle: 0 }; world.labels.push(l); named.push(l); return l; };
  // The spot among some cells that is deepest in the water (by score), where the whole name fits.
  // A name keeps off the places and the realms' names too, so it doesn't print over them.
  const pts = world.places.map(p => [p.x, p.y, 2, 3]).concat(D.realms.map(r => [r.lx, r.ly, r.name.length * 3.5, 9]));
  const bare = (x, y, half, size) => pts.every(([px, py, w, t]) => Math.abs(px - x) > half + w || Math.abs(py - y) > size * 0.7 + t);
  const spot = (cells, text, size, score) => { const half = nameHalf(text, size); let best = -1, bs = -Infinity; for (const i of cells) { const x = i % W + 0.5, y = ((i / W) | 0) + 0.5; if (!clearSpot(x, y, half, size) || !bare(x, y, half, size)) continue; const sc = score(i, x, y, half); if (sc > bs) { bs = sc; best = i; } } return best; };
  // Each stretch of sea: its cells, and whether it reaches the edge of the map (open water) or is enclosed.
  const bodies = [];
  for (let i = 0; i < N; i++) { const b = D.body[i]; if (b < 0) continue; const o = bodies[b] || (bodies[b] = { cells: [], open: false }); o.cells.push(i); const x = i % W, y = (i / W) | 0; if (x === 0 || y === 0 || x === W - 1 || y === H - 1) o.open = true; }
  // The enclosed seas, biggest first.
  D.mainSea = null;
  const core = world.shape === 'inland' ? titleCore(world.name) : null;
  bodies.filter(o => o && !o.open && o.cells.length >= 300).sort((a, b) => b.cells.length - a.cells.length).slice(0, 3).forEach((o, k) => {
    const text = k === 0 && core ? `The ${core} Sea` : pick(rng, ['The % Sea', 'Sea of %']).replace('%', makeName(tongueOf(o.cells), rng, { bare: true }));
    const size = o.cells.length >= 3000 ? 6.5 : 5, i = spot(o.cells, text, size, j => dist[j]);
    if (i >= 0) { const l = put(text, i, size); if (k === 0) D.mainSea = l; }
  });
  // The open water: the ocean's name beside the land, well out from the shore, and on a big ocean a sea's name far from it.
  let lx = 0, ly = 0, ln = 0; for (let i = 0; i < N; i++) if (h[i] >= sea) { lx += i % W; ly += (i / W) | 0; ln++; }
  lx = ln ? lx / ln : W / 2; ly = ln ? ly / ln : H / 2;
  const open = bodies.filter(o => o && o.open).sort((a, b) => b.cells.length - a.cells.length);
  const wet = (x, y, half) => { for (let dx = -half + 4; dx <= half - 4; dx += 3) { const j = cellAt(x + dx, y); if (dist[j] < 2) return false; } return true; };
  if (open.length) {
    const cells = open[0].cells.filter(i => dist[i] >= 6), sizes = [7, 6];
    for (const [k, fmt] of [[0, ['The % Ocean', 'The % Sea', 'Sea of %']], [1, ['The % Sea']]]) {
      const text = pick(rng, fmt).replace('%', makeName(tg(), rng, { bare: true }));
      const i = spot(cells, text, sizes[k], (j, x, y, half) => (k && (dist[j] < 10 || !far(x, y, 170))) || !wet(x, y, half) ? -Infinity : Math.min(dist[j], 14) - 0.03 * Math.hypot(x - lx, y - ly));
      if (i < 0 || (k && !far(i % W, i / W, 170))) break;
      put(text, i, sizes[k]);
    }
  }
  // Inlets of the open sea: water with land on three sides, found on every third cell by looking 320 km out in 16
  // directions and finding land in 11 or more. Inlets that touch make one; the two biggest are named, Gulf for a big one,
  // Sound for a long one and Bay for the rest.
  const S = 3, GW = Math.ceil(W / S), GH = Math.ceil(H / S), inlet = new Uint8Array(GW * GH);
  for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
    const x = gx * S + 1, y = gy * S + 1; if (x >= W || y >= H) continue; const i = y * W + x;
    if (dist[i] < 1 || dist[i] > 24 || !bodies[D.body[i]].open) continue;
    let hits = 0;
    for (let a = 0; a < 16; a++) {
      const dx = Math.cos(a * Math.PI / 8), dy = Math.sin(a * Math.PI / 8);
      for (let r = 1; r <= 32; r++) { const px = Math.round(x + dx * r), py = Math.round(y + dy * r); if (px < 0 || py < 0 || px >= W || py >= H) break; if (h[py * W + px] >= sea) { hits++; break; } }
    }
    if (hits >= 11) inlet[gy * GW + gx] = 1;
  }
  const inlets = [];
  for (let g = 0; g < GW * GH; g++) {
    if (inlet[g] !== 1) continue;
    const comp = [g]; inlet[g] = 2;
    for (let k = 0; k < comp.length; k++) { const c = comp[k], cx = c % GW, cy = (c / GW) | 0; for (let n = 0; n < 8; n++) { const nx = cx + NBX[n], ny = cy + NBY[n]; if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue; const m = ny * GW + nx; if (inlet[m] === 1) { inlet[m] = 2; comp.push(m); } } }
    if (comp.length < 5) continue;
    let x0 = W, x1 = 0, y0 = H, y1 = 0; const cells = comp.map(c => { const x = (c % GW) * S + 1, y = ((c / GW) | 0) * S + 1; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); return y * W + x; });
    inlets.push({ cells, long: Math.max(x1 - x0, y1 - y0) + S >= 2.6 * (Math.min(x1 - x0, y1 - y0) + S) });
  }
  let bays = 0;
  for (const o of inlets.sort((a, b) => b.cells.length - a.cells.length)) {
    if (bays >= 2) break;
    const fmt = o.cells.length >= 70 ? 'Gulf of %' : o.long ? 'The % Sound' : 'Bay of %', size = o.cells.length >= 70 ? 5.5 : 4.8;
    const text = fmt.replace('%', makeName(tongueOf(o.cells), rng, { bare: true }));
    const i = spot(o.cells, text, size, (j, x, y) => far(x, y, 50) ? dist[j] : -Infinity);
    if (i < 0 || !far(i % W, i / W, 50)) continue;
    put(text, i, size); bays++;
  }
  // The lakes of 30,000 km² or more, the three biggest, each named at the spot farthest from its shore.
  LAKE_DIST.fill(-1); qh = qt = 0;
  for (let i = 0; i < N; i++) if (!D.lake[i]) { LAKE_DIST[i] = 0; q[qt++] = i; }
  while (qh < qt) { const c = q[qh++], x = c % W, y = (c / W) | 0; for (let k = 0; k < 4; k++) { const nx = x + NBX[k], ny = y + NBY[k]; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const n = ny * W + nx; if (LAKE_DIST[n] < 0) { LAKE_DIST[n] = LAKE_DIST[c] + 1; q[qt++] = n; } } }
  const seen = new Uint8Array(N), lakes = [];
  for (let i = 0; i < N; i++) {
    if (!D.lake[i] || seen[i]) continue;
    const cells = [i]; seen[i] = 1;
    for (let k = 0; k < cells.length; k++) { const c = cells[k], cx = c % W, cy = (c / W) | 0; for (let n = 0; n < 8; n++) { const nx = cx + NBX[n], ny = cy + NBY[n]; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const m = ny * W + nx; if (D.lake[m] && !seen[m]) { seen[m] = 1; cells.push(m); } } }
    if (cells.length >= 300) lakes.push(cells);
  }
  for (const cells of lakes.sort((a, b) => b.length - a.length).slice(0, 3)) {
    const text = pick(rng, ['Lake %', 'Lake %', 'Lake %', 'The % Water']).replace('%', makeName(tongueOf(cells), rng, { bare: true }));
    const i = spot(cells, text, 4.6, j => LAKE_DIST[j]);
    if (i >= 0) put(text, i, 4.6);
  }
  const peaks = [];
  for (let k = 0; k < 5000; k++) { const i = (rng() * N) | 0; if (h[i] >= sea && elevM(i) > 2100) peaks.push(i); }
  peaks.sort((a, b) => h[b] - h[a]);
  const chosen = [];
  for (const i of peaks) { const x = i % W, y = (i / W) | 0; if (x < 50 || x > W - 50 || y < 16 || y > H - 20) continue; if (chosen.every(c => Math.hypot(c.x - x, c.y - y) > 110)) chosen.push({ x, y }); if (chosen.length >= 2) break; }
  for (const c of chosen) {
    const text = pick(rng, ['The % Mountains', 'The % Peaks', 'The % Range', 'Spine of %', 'The % Teeth']).replace('%', makeName(tg(), rng, { bare: true }));
    world.labels.push({ id: world.nextId++, kind: 'range', text, x: c.x + 0.5, y: c.y + 5.5, size: 4.6, angle: Math.round((rng() - 0.5) * 24) });
  }
}
function worldTitle(shape, rng, tg) {
  const a = makeName(tg, rng, { realm: true });
  switch (shape) {
    case 'archipelago': return pick(rng, [`The ${a} Isles`, `The Isles of ${a}`]);
    case 'blank': return 'Untitled world';
    case 'twin': return `${a} and ${makeName(pick(rng, TONGUE_IDS), rng, { realm: true })}`;
    case 'inland': return pick(rng, [`The ${a} Basin`, `The Shores of ${a}`]);
    default: return pick(rng, [a, `The Lands of ${a}`, `The Known World of ${a}`]);
  }
}
// Heights and rain are kept to the steps Terra Incognita saves them in, so the two agree to the last cell.
function snapToSave(a) { for (let i = 0; i < a.length; i++) a[i] = Math.round(clamp(a[i], 0, 1) * 65535) / 65535; }

// Grows the world and works out everything the game asks of it. About a second on a laptop.
function growWorld(seed, shape) {
  const t = generateTerrain(seed, shape);
  if (!world) world = { h: t.h, m: t.m }; else { world.h.set(t.h); world.m.set(t.m); }
  Object.assign(world, { seed, shape, name: '', sea: 0.5, places: [], labels: [], springs: [], rivers: [], roads: [], nextId: 1 });
  forgetRivers(); computeTN(); hydrology(); fillPits(); snapToSave(world.h); snapToSave(world.m); hydrology(); computeClimate(); buildRivers();
  populate(seed);
  const rng = mulberry32(seed + 404);
  world.name = worldTitle(shape, rng, D.realms.length ? D.realms[0].tongue : 'vale');
  const core = shape === 'inland' && titleCore(world.name); if (core && D.mainSea) D.mainSea.text = `The ${core} Sea`;
  snapToSave(world.h); snapToSave(world.m); hydrology(); computeClimate(); buildRivers(); buildCoast(); buildBodies(); buildContours(); buildGlyphs(); renderBase();
  territories(); buildBorders(); buildRoads();
  return world;
}

export {
  W, H, N, D, B, BIOME_NAME, SHAPES, GOODS, KINDS, LANDMARKS, TONGUES, RIVER_T, L_SEA, L_LAND, NBX, NBY, NBD,
  growWorld, world, clamp, lerp, smooth, mulberry32, hash3, pick, fmtInt, cellAt, compass, makeName, makeNoise, fbm, elevM, seaTemp, precip, isLand,
  mouthOf, riverName, realmDisplay, realmMid, placeIn, kindLabel, cxOf, cyOf, roadStep, smoothLine, fertility, hexRgb,
};
