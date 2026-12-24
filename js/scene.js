// The country going by, drawn as a flat-ink park poster: a few colours to each kind of land, no outlines, no gradients.
// draw(ctx, w, h, view, t) paints one frame. view says where we are (see look()); nothing in here knows the rules.
import { B, D, W, H, elevM, clamp, lerp, hash3, precip } from './world.js';

const P = (top, hor, far, farS, mid, mid2, ground, road, ink, acc) => ({ top, hor, far, farS, mid, mid2, ground, road, ink, acc });
export const INKS = {
  [B.GRASS]: P('#3d8c9a', '#f7e0a8', '#8fb0ac', '#6c939a', '#8fa24f', '#6b8743', '#d0ad4b', '#ecd294', '#1c383c', '#e0592c'),
  [B.STEPPE]: P('#5495a6', '#f9e4b4', '#c09a80', '#9a7568', '#c5a251', '#a5813f', '#dcb964', '#f1d9a0', '#3f2b27', '#d14a29'),
  [B.SAVANNA]: P('#d9803a', '#fbe2a2', '#c07a50', '#97553f', '#a27a38', '#7c5c30', '#dfaa49', '#f3cf87', '#38211b', '#fbe2a2'),
  [B.TFOREST]: P('#4796a0', '#f0e7b9', '#7fa8a4', '#5c8a8d', '#4c8260', '#336450', '#90a650', '#ddc98a', '#16322f', '#e5692e'),
  [B.TRAIN]: P('#7ca49f', '#e2e8d0', '#98b6ad', '#759a96', '#467665', '#2d5a4e', '#66874c', '#c0b78a', '#112e2c', '#eb8a3a'),
  [B.TAIGA]: P('#3a6d89', '#f4d2b0', '#8ea3b3', '#667f98', '#38676a', '#254c55', '#808f5b', '#cdbb8c', '#122a36', '#e65f30'),
  [B.TUNDRA]: P('#658fa6', '#f3dfc9', '#a7b6bd', '#8297a6', '#989971', '#767b5e', '#bba86d', '#ddcfa4', '#243845', '#d9562e'),
  [B.ICE]: P('#4783a7', '#fcebdf', '#b2cdd9', '#86adc2', '#d0e1e6', '#b2cdd8', '#f0f4ef', '#d5e1e4', '#1a394e', '#e65f30'),
  [B.DESERT]: P('#2c8894', '#fcd99d', '#c4643f', '#984430', '#dd8447', '#bd6338', '#f0bb68', '#f9dca0', '#461d1a', '#f6cf62'),
  [B.TROP]: P('#2c989a', '#fde5a9', '#68a393', '#468477', '#378660', '#23694c', '#adab47', '#ecd28b', '#11332d', '#ea5c30'),
  [B.JUNGLE]: P('#56a59a', '#f2eeb8', '#5b9683', '#3b7768', '#256d50', '#17543f', '#5f8740', '#cdb978', '#0c2a25', '#f08a3c'),
  [B.ALPINE]: P('#316d95', '#f7dfc4', '#8e97ae', '#636e8a', '#737d8b', '#555f70', '#a29c90', '#d2c8b4', '#1e283b', '#ea6a32'),
  [B.MARSH]: P('#75a19a', '#f5e6b0', '#98ae97', '#75917f', '#678760', '#4b6c50', '#93a05c', '#cbbd86', '#1d3831', '#e5692e'),
};
INKS[B.SNOW] = INKS[B.ICE]; INKS[B.LAKE] = INKS[B.OCEAN] = INKS[B.GRASS];
export const CREAM = '#fbf1da';
const KEYS = Object.keys(INKS[B.GRASS]);

const rgb = h => typeof h === 'string' ? [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)] : h;
const css = c => typeof c === 'string' ? c : `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
export const mix = (a, b, t) => { a = rgb(a); b = rgb(b); return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; };
export const mixCss = (a, b, t) => css(mix(a, b, t));
const R = (a, b, c = 0) => (hash3(a, b, c) & 0xffff) / 0xffff;

// What the scene needs to know about a spot on the map.
export function look(cell) {
  const x = cell % W, y = (cell / W) | 0, e = elevM(cell); let hi = e, near = 0, n = 0;
  for (let dy = -11; dy <= 2; dy++) for (let dx = -9; dx <= 6; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const v = elevM(Y * W + X); if (v > hi) hi = v; if (Math.abs(dx) < 4 && Math.abs(dy) < 4 && v > 0) { near += Math.abs(v - e); n++; } }
  return { biome: D.biome[cell], relief: clamp((hi - e * .55) / 2300, .06, 1), rough: clamp(near / Math.max(1, n) / 260, .05, 1), high: e, cold: D.temp[cell], wet: precip(cell) };
}
export function freshView(cell, l = look(cell)) { return { ...l, inks: { ...INKS[l.biome] }, scroll: 0, mood: .5, dark: 0, sky: 'clear', snow: 0, wheel: 0, party: 5, oxen: 6, going: 0, stop: null, stopAt: 9999, river: 0, grave: 0, camp: 0, west: 0, east: 0, broke: 0, part: '', wagon: true, seed: 1 }; }
// Eases the view toward a spot, so one country's inks turn into the next's.
export function ease(v, l, dt) {
  const k = 1 - Math.exp(-dt * 1.7), to = INKS[l.biome];
  for (const q of KEYS) v.inks[q] = mix(v.inks[q], to[q], k);
  v.relief = lerp(v.relief, l.relief, k * .6); v.rough = lerp(v.rough, l.rough, k * .6); v.high = l.high; v.cold = l.cold; v.biome = l.biome;
}

// ------------------------------------------------------------------ one frame
export function draw(c, w, h, v, t) {
  const I = inkFor(v), S = h / 400, gy = h * .72; // gy: where the near ground starts
  sky(c, w, h, v, I, S, gy, t);
  land(c, w, h, v, I, S, gy, t);
  if (v.stop && v.stopAt < w * 1.2) buildings(c, w, h, v, I, S, gy);
  ground(c, w, h, v, I, S, gy);
  if (v.river > .01) river(c, w, h, v, I, S, gy, t);
  if (v.grave > .01) { c.globalAlpha = clamp(v.grave, 0, 1); graveBoard(c, w * (v.narrow ? .92 : .2), gy + (v.narrow ? 24 : 34) * S, S * 1.15, I); c.globalAlpha = 1; } // clear of the oxen: behind the wagon on a phone, well ahead of it where there's room
  if (v.wagon) team(c, w, h, v, I, S, gy, t);
  if (v.river > .01 && !v.ice) wade(c, w, h, v, I, S, gy);
  if (v.camp > .01) { const [x, s] = stand(w, h, S); fire(c, x + 168 * s, gy + 60 * S, S, I, v.camp, t); } // behind the wagon, where nobody is standing
  front(c, w, h, v, I, S, gy);
  air(c, w, h, v, I, S, t);
  if (!v.plain) grain(c, w, h);
}
// The day's light over the land's own inks: warm early and late, blue at night, grey under cloud.
function inkFor(v) {
  const I = {}, dull = { rain: .3, storm: .45, snow: .3, blizzard: .5, fog: .45, dust: .3, cloud: .16 }[v.sky] || 0, grey = v.sky === 'dust' ? [205, 160, 105] : [150, 163, 168];
  const warm = Math.max(0, (Math.abs(v.mood - .5) - .22) * 2.6);
  for (const q of [...KEYS, 'sea']) {
    let a = q === 'sea' ? mix([38, 112, 138], v.inks.top, .25) : rgb(v.inks[q]);
    if (warm) a = mix(a, q === 'top' ? [196, 92, 74] : q === 'hor' ? [253, 214, 140] : [150, 70, 62], q === 'top' ? warm * .62 : q === 'hor' ? warm * .5 : warm * .2);
    if (dull && q !== 'ink' && q !== 'acc') a = mix(a, grey, q === 'top' || q === 'hor' ? dull * 1.3 : dull * .8);
    if (v.snow > .5 && (q === 'ground' || q === 'road' || q === 'mid' || q === 'mid2')) a = mix(a, q === 'road' ? [214, 222, 224] : [240, 244, 240], clamp(v.snow / 14, 0, q === 'ground' ? .9 : .62));
    if (v.dark) a = mix(a, q === 'top' ? [14, 26, 52] : q === 'hor' ? [62, 84, 112] : [18, 32, 56], v.dark * (q === 'ink' || q === 'acc' ? .15 : .72));
    I[q] = a;
  }
  I.canvas = css(mix(mix([252, 243, 219], I.hor, .12), [40, 60, 90], v.dark * .55)); I.canvasS = css(mix(mix([226, 196, 146], I.farS, .12), [30, 45, 75], v.dark * .6));
  I.raw = { ...I }; for (const q of [...KEYS, 'sea']) I[q] = css(I[q]);
  I.inkL = css(mix(I.raw.ink, I.raw.mid2, .35)); I.box = css(mix(mix(I.raw.acc, [120, 60, 35], .35), [20, 30, 55], v.dark * .5)); I.boxS = css(mix(mix(I.raw.acc, I.raw.ink, .55), [20, 30, 55], v.dark * .4));
  return I;
}
function sky(c, w, h, v, I, S, gy, t) {
  const n = 7; for (let i = 0; i < n; i++) { c.fillStyle = css(mix(I.raw.top, I.raw.hor, Math.pow(i / (n - 1), .85))); const y = gy * .92 * (i / n), y2 = gy * .92 * ((i + 1) / n); c.fillRect(0, y, w, y2 - y + 1); }
  c.fillStyle = I.hor; c.fillRect(0, gy * .9, w, gy * .1);
  const clear = ['clear', 'cloud'].includes(v.sky);
  if (clear) {
    const x = w * (v.sun ? v.sun[0] : .18 + .64 * v.mood), y = gy * (v.sun ? v.sun[1] : .62 - .44 * Math.sin(Math.PI * clamp(v.mood, .06, .94))), r = 25 * S;
    if (v.dark > .5) { c.fillStyle = css(mix(I.raw.hor, [250, 240, 214], .85)); disc(c, w * .74, gy * .24, r * .8); c.fillStyle = css(mix(I.raw.top, I.raw.hor, .3)); disc(c, w * .74 + r * .36, gy * .24 - r * .14, r * .7);
      c.fillStyle = CREAM; for (let i = 0; i < 46; i++) { const s = (R(i, 9) > .85 ? 1.7 : 1) * S; c.fillRect(R(i, 1) * w, R(i, 2) * gy * .6, s, s); } }
    else { for (let k = 3; k >= 1; k--) { c.fillStyle = `rgba(255,244,205,${.12 + (3 - k) * .05})`; disc(c, x, y, r * (1 + k * .62)); } c.fillStyle = css(mix([255, 246, 214], I.raw.acc, Math.max(0, Math.abs(v.mood - .5) - .3) * 2.4)); disc(c, x, y, r); }
  }
  // Clouds: long flat lenses, stacked in twos and threes.
  const many = { clear: 3, cloud: 9, rain: 10, storm: 12, snow: 9, blizzard: 11, fog: 4, dust: 2 }[v.sky], off = v.scroll * .35 + t * 1.6;
  for (let i = 0; i < many; i++) {
    const span = w + 340 * S, x = ((R(i, 4) * span - off * (0.4 + R(i, 7) * .5) * S) % span + span) % span - 170 * S, y = gy * (.07 + R(i, 5) * .42), L = (46 + R(i, 6) * 70) * S;
    c.fillStyle = css(mix(mix(I.raw.top, I.raw.hor, .35 + .6 * (y / gy)), v.sky === 'storm' ? [66, 80, 96] : [255, 250, 232], v.sky === 'storm' ? .5 : v.dark > .5 ? .1 : .5));
    lens(c, x, y, L, 8 * S); lens(c, x + L * .35, y - 7 * S, L * .6, 8 * S); if (i % 2) lens(c, x - L * .3, y + 7 * S, L * .55, 6 * S);
  }
}
const disc = (c, x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
const lens = (c, x, y, l, r) => { c.beginPath(); c.moveTo(x - l, y); c.quadraticCurveTo(x - l * .5, y - r * 1.7, x, y - r * 1.4); c.quadraticCurveTo(x + l * .5, y - r * 1.2, x + l, y); c.closePath(); c.fill(); };

// Everything between the sky and the near ground: the sea, if this is one end of the country, the far range and the hills.
function land(c, w, h, v, I, S, gy, t) { if (v.west > .001 || v.east > .001) sea(c, w, v, I, S, gy, t); range(c, w, h, v, I, S, gy); hills(c, w, h, v, I, S, gy, 0); hills(c, w, h, v, I, S, gy, 1); }
// v.west is how far the sea has opened up ahead, on the left, and v.east how much of it is still in sight behind, on the
// right: 0 for none, 1 for a town on the shore. shore() is where it meets the land, and inland() how far x is from there.
const shore = (v, w, S) => v.west >= v.east ? lerp(-260 * S, w * .74, v.west ** .6) : lerp(w + 260 * S, w * .4, v.east ** .6);
function inland(v, w, S) { if (!(v.west > .001 || v.east > .001)) return () => 9999; const e = shore(v, w, S), d = v.west >= v.east ? 1 : -1; return x => (x - e) * d / S; }
const rise = (d, len) => { const f = clamp(1 - d / len, 0, 1); return 1 - f * f * f; }; // up from the beach, steeply and then less so
function sea(c, w, v, I, S, gy, t) {
  const e = shore(v, w, S), west = v.west >= v.east, d = west ? 1 : -1, top = gy * .8, deep = gy - top, x0 = west ? -9 : e - 80 * S, x1 = west ? e + 80 * S : w + 9, clear = ['clear', 'cloud'].includes(v.sky), out = Math.abs(e - (west ? 0 : w));
  c.save(); c.beginPath(); c.rect(x0, top, x1 - x0, deep + 6 * S); c.clip();
  c.fillStyle = I.sea; c.fillRect(x0, top, x1 - x0, deep + 6 * S); c.fillStyle = css(mix(I.raw.sea, I.raw.ink, .28)); c.fillRect(x0, top, x1 - x0, 4 * S);
  const pale = css(mix(I.raw.sea, I.raw.hor, .42)), dark = css(mix(I.raw.sea, I.raw.ink, .22)), n = Math.ceil(w / (12 * S));
  for (let i = 0; i < n; i++) { const z = R(i, 1), y = top + 8 * S + z * (deep - 10 * S), span = w * 1.2, x = (R(i, 3) * span + t * (2 + 7 * z) * S) % span - w * .1; c.fillStyle = i % 3 ? pale : dark; lens(c, x, y, (7 + 26 * z) * S, (.7 + z) * S); }
  // The sun's path across it, or the moon's.
  if (clear) { const X = v.dark > .5 ? w * .74 : w * (v.sun ? v.sun[0] : .18 + .64 * v.mood); c.fillStyle = css(mix(I.raw.hor, [255, 246, 214], .5)); c.globalAlpha = v.dark > .5 ? .5 : .85; for (let i = 0; i < 9; i++) lens(c, X + (R(i, 6) - .5) * (8 + i * 4) * S + Math.sin(t * .9 + i * 2) * 2 * S, top + (6 + i * i * .62) * S, (5 + i * 2.2) * S, 1.1 * S); c.globalAlpha = 1; }
  // Two sails, when it's weather for them.
  if (!['storm', 'blizzard', 'fog', 'dust'].includes(v.sky)) for (const [at, y, z] of [[.2, .2, .8], [.58, .42, 1.15]]) {
    const k = z * S * clamp((out / S - 60) / 60, 0, 1), X = (west ? e - out * at : e + out * at) + Math.sin(t * .05 + at * 9) * 5 * S, Y = top + deep * y; if (k < .05) continue;
    c.fillStyle = I.ink; lens(c, X, Y + 3.6 * k, 12 * k, -3 * k); c.fillStyle = I.canvas; c.beginPath(); c.moveTo(X, Y - 20 * k); c.lineTo(X - 9 * k, Y - k); c.lineTo(X, Y - k); c.closePath(); c.fill(); c.fillStyle = I.canvasS; c.beginPath(); c.moveTo(X + 1.5 * k, Y - 16 * k); c.lineTo(X + 8 * k, Y - k); c.lineTo(X + 1.5 * k, Y - k); c.closePath(); c.fill();
  }
  c.restore();
}
// The far range: faceted peaks where the map has mountains near, a long low line where it doesn't. Near the sea the peaks
// stand lower, and there's a headland that comes down to it.
function range(c, w, h, v, I, S, gy) {
  const base = gy * .93, tall = v.relief * gy * .62, off = v.scroll * .12 * S, from = inland(v, w, S);
  if (v.relief > .16) {
    for (const [layer, col, colS, k] of [[0, css(mix(I.raw.far, I.raw.hor, .5)), css(mix(I.raw.farS, I.raw.hor, .5)), 1.12], [1, I.far, I.farS, .8]]) {
      const gap = 92 * S, o = off * (layer ? 1 : .6), i0 = Math.floor(o / gap) - 3, i1 = Math.ceil((o + w) / gap) + 3;
      for (let i = i0; i <= i1; i++) {
        const X = i * gap + (R(i, 21 + layer) - .5) * gap * .8 - o, ht = tall * k * (.5 + R(i, 31 + layer) * .5), W2 = ht * (.85 + R(i, 41 + layer) * .5) + 26 * S, k2 = clamp((from(X) - W2 / S - 30) / 90, 0, 1); if (k2 > .05) peak(c, X, base, W2 * (.4 + .6 * k2), ht * k2, col, colS, i * 7 + layer, v, I, S);
      }
    }
  }
  if (from(0) < 9999) { const e = shore(v, w, S), d = v.west >= v.east ? S : -S, a = css(mix(I.raw.far, I.raw.hor, .3)), b = css(mix(I.raw.farS, I.raw.hor, .3)); peak(c, e + 178 * d, base + 4 * S, 96 * S, 44 * S, a, b, 5, v, I, S); peak(c, e + 97 * d, base + 7 * S, 78 * S, 64 * S, a, b, 3, v, I, S); }
  c.fillStyle = css(mix(I.raw.far, I.raw.hor, v.relief > .16 ? .12 : .38)); wave(c, w, base + 2, x => { const d = from(x), y = base - (8 + 13 * nz(x + off * 1.6, 130 * S, 3)) * S * (1 + v.rough); return d > 72 ? y : lerp(gy + 3 * S, y, rise(d, 72)); }, h, 8);
}
function peak(c, X, base, W2, ht, col, colS, seed, v, I, S) {
  const lean = (R(seed, 1) - .5) * W2 * .35, top = base - ht, L = [], Rt = [];
  for (let k = 1; k < 4; k++) { const f = k / 4; L.push([X + lean - (W2 + lean) * (f + (R(seed, k) - .5) * .12), top + ht * (f + (R(seed, k + 5) - .5) * .12)]); Rt.push([X + lean + (W2 - lean) * (f + (R(seed, k + 9) - .5) * .12), top + ht * (f + (R(seed, k + 14) - .5) * .12)]); }
  c.fillStyle = col; c.beginPath(); c.moveTo(X + lean, top); for (const p of Rt) c.lineTo(p[0], p[1]); c.lineTo(X + W2, base + 4); c.lineTo(X - W2, base + 4); for (const p of L.slice().reverse()) c.lineTo(p[0], p[1]); c.closePath(); c.fill();
  // The side away from the light, its edge zigzagging down from the summit.
  c.fillStyle = colS; c.beginPath(); c.moveTo(X + lean, top); for (const p of Rt) c.lineTo(p[0], p[1]); c.lineTo(X + W2, base + 4); c.lineTo(X + W2 * .12, base + 4);
  for (let k = 5; k > 0; k--) c.lineTo(X + lean * (1 - k / 6) + (k % 2 ? 1 : -.7) * W2 * .13 * (.5 + R(seed, 50 + k) * .8) + W2 * .06 * k / 5, top + ht * k / 6); c.closePath(); c.fill();
  const hi = v.high + ht / S * 14, line = clamp((hi - 1500 - v.cold * 90) / 2600, 0, .5);
  if (line > .05) {
    const d = ht * line; c.fillStyle = css(mix([252, 248, 236], I.raw.hor, .15)); c.beginPath(); c.moveTo(X + lean, top); const n = 6;
    for (let k = 0; k <= n; k++) { const f = k / n; c.lineTo(lerp(X + lean + (W2 - lean) * line * .95, X + lean - (W2 + lean) * line * .95, f), top + d * (k % 2 ? .62 : 1 + R(seed, 70 + k) * .25)); } c.closePath(); c.fill();
    c.fillStyle = css(mix(rgb(I.raw.farS), [235, 240, 244], .55)); c.beginPath(); c.moveTo(X + lean, top); c.lineTo(X + lean + (W2 - lean) * line * .95, top + d); c.lineTo(X + lean + W2 * line * .5, top + d * .68); c.lineTo(X + lean + W2 * line * .2, top + d * .95); c.closePath(); c.fill();
  }
}
const nz = (x, len, s) => { const u = x / len, i = Math.floor(u), f = u - i, k = f * f * (3 - 2 * f); return lerp(R(i, s, 77), R(i + 1, s, 77), k); };
function wave(c, w, base, f, h, step) { c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w + step; x += step) c.lineTo(x, f(x)); c.lineTo(w + step, h); c.closePath(); c.fill(); }

const TREES = { [B.TAIGA]: ['pine', 1], [B.TRAIN]: ['tall', 1], [B.TFOREST]: ['round', .85], [B.TROP]: ['broad', .7], [B.JUNGLE]: ['jungle', 1], [B.SAVANNA]: ['acacia', .22], [B.GRASS]: ['round', .16], [B.STEPPE]: ['bush', .2], [B.DESERT]: ['cactus', .3], [B.ALPINE]: ['pine', .28], [B.TUNDRA]: ['bush', .22], [B.MARSH]: ['reed', .8], [B.ICE]: ['none', 0], [B.SNOW]: ['none', 0] };
// Two rows of nearer hills, with what grows on them.
function hills(c, w, h, v, I, S, gy, k) {
  const par = k ? .42 : .24, off = v.scroll * par * S, base = gy * (k ? 1.0 : .965), amp = (k ? 20 : 34) * S * (.5 + v.rough * 1.1), len = (k ? 150 : 230) * S;
  const from = inland(v, w, S), f = x => { const y = base - 6 * S - amp * (nz(x + off, len, 11 + k) * .75 + nz(x + off, len * .37, 13 + k) * .25), d = from(x) + (k ? 34 : 8); return d > 260 ? y : lerp(gy + 3 * S, y, rise(d, k ? 150 : 210)); };
  c.fillStyle = k ? I.mid2 : I.mid; wave(c, w, base, f, h, 6);
  const [kind, dens] = TREES[v.biome] || ['none', 0]; if (kind === 'none') return;
  const gap = (k ? 17 : 11) * S, i0 = Math.floor(off / gap) - 2, i1 = Math.ceil((off + w) / gap) + 2, sz = (k ? 25 : 14) * S;
  const col = k ? css(mix(I.raw.mid2, I.raw.ink, .42)) : css(mix(I.raw.mid2, I.raw.mid, .2)), lit = k ? css(mix(I.raw.mid2, I.raw.ink, .12)) : css(mix(I.raw.mid2, I.raw.mid, .55));
  for (let i = i0; i <= i1; i++) {
    const clump = nz(i * gap, 260 * S, 23 + k); if (R(i, 61 + k) > dens * (.45 + clump)) continue;
    const X = i * gap + (R(i, 62 + k) - .5) * gap - off, s = sz * (.75 + R(i, 63 + k) * .6) * clamp((from(X) + (k ? 10 : -18)) / 40, 0, 1); if (s > S) plant(c, kind, X, f(clamp(X, 0, w)) + 3 * S, s, col, lit, i, v);
  }
}
export function plant(c, kind, x, y, s, col, lit, seed, v) {
  c.fillStyle = col;
  if (kind === 'pine') { const p = (d, a, b) => { c.beginPath(); c.moveTo(x + d, y - s * 1.9); for (let k = 0; k < 3; k++) { c.lineTo(x + s * (.2 + k * .13) * a, y - s * (1.35 - k * .5)); c.lineTo(x + s * (.1 + k * .1) * a, y - s * (1.35 - k * .5)); } c.lineTo(x + s * .5 * a, y - s * .12); c.lineTo(x, y - s * .12); c.closePath(); c.fill(); }; c.fillRect(x - s * .05, y - s * .2, s * .1, s * .3); p(0, 1); c.fillStyle = v.snow > 2 ? 'rgba(244,247,244,.85)' : lit; p(0, -1); }
  else if (kind === 'tall') { c.fillRect(x - s * .06, y - s * 1.5, s * .12, s * 1.5); for (let k = 0; k < 4; k++) { c.fillStyle = k % 2 ? lit : col; c.beginPath(); c.ellipse(x, y - s * (1.05 + k * .38), s * (.46 - k * .08), s * .27, 0, 0, 7); c.fill(); } }
  else if (kind === 'round' || kind === 'broad' || kind === 'jungle') { const n = kind === 'round' ? 1 : 1.25; c.fillRect(x - s * .06, y - s * .8, s * .12, s * .85); blob(c, x, y - s * 1.05, s * .52 * n, s * (kind === 'round' ? .55 : .42)); c.fillStyle = lit; blob(c, x - s * .13 * n, y - s * 1.16, s * .33 * n, s * (kind === 'round' ? .36 : .26)); if (kind === 'jungle' && seed % 3 === 0) palm(c, x + s * .2, y, s * 1.35, col); }
  else if (kind === 'acacia') { c.strokeStyle = col; c.lineWidth = s * .1; c.beginPath(); c.moveTo(x, y); c.lineTo(x + s * .05, y - s * .7); c.lineTo(x - s * .45, y - s * 1.1); c.moveTo(x + s * .05, y - s * .7); c.lineTo(x + s * .5, y - s * 1.1); c.stroke(); lens(c, x, y - s * 1.0, s * 1.05, s * .2); }
  else if (kind === 'cactus') { if (seed % 3) { blob(c, x, y - s * .12, s * .3, s * .17); return; } c.strokeStyle = col; c.lineCap = 'round'; c.lineWidth = s * .2; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - s * 1.3); c.moveTo(x, y - s * .5); c.lineTo(x + s * .36, y - s * .55); c.lineTo(x + s * .36, y - s * .95); c.moveTo(x, y - s * .35); c.lineTo(x - s * .34, y - s * .4); c.lineTo(x - s * .34, y - s * .72); c.stroke(); c.lineCap = 'butt'; }
  else if (kind === 'reed') { c.strokeStyle = seed % 4 ? col : lit; c.lineWidth = s * .055; c.beginPath(); for (let k = -2; k < 3; k++) { c.moveTo(x + k * s * .1, y); c.quadraticCurveTo(x + k * s * .12, y - s * .6, x + k * s * .22, y - s * (1.05 - Math.abs(k) * .16)); } c.stroke(); if (seed % 2) { c.beginPath(); c.ellipse(x, y - s, s * .06, s * .17, 0, 0, 7); c.fill(); } }
  else if (kind === 'bush') { blob(c, x, y - s * .15, s * .38, s * .24); c.fillStyle = lit; blob(c, x - s * .1, y - s * .2, s * .22, s * .14); }
}
const blob = (c, x, y, a, b) => { c.beginPath(); c.ellipse(x, y, a, b, 0, 0, 7); c.fill(); };
function palm(c, x, y, s, col) { c.strokeStyle = col; c.lineWidth = s * .07; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + s * .1, y - s * .8, x - s * .05, y - s * 1.4); c.stroke(); c.lineWidth = s * .1; for (let k = 0; k < 6; k++) { const a = Math.PI * (k / 5), dx = Math.cos(a) * s * .55; c.beginPath(); c.moveTo(x - s * .05, y - s * 1.4); c.quadraticCurveTo(x + dx * .6, y - s * (1.6 + Math.sin(a) * .12), x + dx, y - s * (1.18 + Math.sin(a) * .35)); c.stroke(); } }

function ground(c, w, h, v, I, S, gy) {
  const off = v.scroll * S; c.fillStyle = I.ground; wave(c, w, gy, x => gy - 3 * S * nz(x + off * .8, 90 * S, 5), h, 10);
  c.fillStyle = css(mix(I.raw.ground, I.raw.mid2, .28)); for (let i = Math.floor(off * .8 / (70 * S)) - 2, e = i + w / (70 * S) + 5; i < e; i++) lens(c, i * 70 * S + R(i, 81) * 60 * S - off * .8, gy + (8 + R(i, 82) * 10) * S, (22 + R(i, 83) * 34) * S, 2.6 * S);
  c.fillStyle = I.road; c.beginPath(); c.moveTo(0, gy + 28 * S); c.lineTo(w, gy + 25 * S); c.lineTo(w, gy + 62 * S); c.lineTo(0, gy + 66 * S); c.closePath(); c.fill();
  if (I.road !== I.ground) c.fillStyle = css(mix(I.raw.road, I.raw.ground, .5)); for (const yy of [38, 53]) for (let i = Math.floor(off / (46 * S)) - 1, e = i + w / (46 * S) + 3; i < e; i++) c.fillRect(i * 46 * S + R(i, yy) * 20 * S - off, gy + yy * S, (16 + R(i, yy + 1) * 24) * S, 2.4 * S);
  // Things beside the trail, going by at walking pace.
  const [kind, dens] = TREES[v.biome] || ['none', 0], col = css(mix(I.raw.mid2, I.raw.ink, .55)), lit = css(mix(I.raw.mid2, I.raw.ink, .15)), gap = 120 * S, big = v.stop && ['city', 'capital'].includes(v.stop.kind);
  for (let i = Math.floor(off / gap) - 2, e = i + w / gap + 5; i < e; i++) {
    const X = i * gap + R(i, 91) * gap * .8 - off, r = R(i, 92);
    // Nothing grows in front of a stop: the trees get smaller toward it, so that none of them pops in or out.
    const by = v.stop ? clamp((Math.abs(X - v.stopAt - (big ? 24 * S : 0)) / S - (big ? 125 : v.stop.kind === 'town' ? 95 : 75)) / 25, 0, 1) : 1;
    if (r < dens * .8) { if (by > .2) plant(c, kind, X, gy + 20 * S, (kind === 'reed' ? 40 : kind === 'bush' ? 34 : 52) * S * (.8 + R(i, 93) * .5) * by, col, lit, i, v); }
    else if (r > 1 - .15 - v.rough * .3) rock(c, X, gy + 22 * S, (9 + R(i, 94) * 15) * S, css(mix(I.raw.farS, I.raw.ground, .25)), css(mix(I.raw.farS, I.raw.ink, .35)));
  }
}
function rock(c, x, y, s, a, b) { c.fillStyle = b; c.beginPath(); c.moveTo(x - s, y); c.lineTo(x - s * .7, y - s * .7); c.lineTo(x, y - s); c.lineTo(x + s * .8, y - s * .55); c.lineTo(x + s * 1.1, y); c.closePath(); c.fill(); c.fillStyle = a; c.beginPath(); c.moveTo(x - s, y); c.lineTo(x - s * .7, y - s * .7); c.lineTo(x, y - s); c.lineTo(x + s * .15, y - s * .45); c.lineTo(x - s * .1, y); c.closePath(); c.fill(); }
// Dark grass and stems along the bottom edge, close enough to blur past.
function front(c, w, h, v, I, S, gy) {
  const off = v.scroll * 1.75 * S; c.fillStyle = css(mix(I.raw.ink, I.raw.mid2, v.dark ? .1 : .22)); wave(c, w, h, x => h - (9 + 15 * nz(x + off, 120 * S, 6)) * S, h, 8);
  if ([B.ICE, B.SNOW].includes(v.biome)) return; const gap = 19 * S, bare = [B.DESERT, B.ALPINE].includes(v.biome);
  c.strokeStyle = c.fillStyle; c.lineWidth = 2.6 * S; c.beginPath();
  for (let i = Math.floor(off / gap) - 1, e = i + w / gap + 3; i < e; i++) { if (R(i, 101) < (bare ? .82 : .35)) continue; const X = i * gap + R(i, 102) * gap - off, y = h - 12 * S; for (let k = -2; k < 3; k++) { c.moveTo(X, y); c.quadraticCurveTo(X + k * 3 * S, y - 12 * S, X + k * 7 * S, y - (15 + R(i, k + 110) * 17) * S); } } c.stroke();
}

// ------------------------------------------------------------------ the wagon, its team and its people (facing left, going west)
// v.broke, from 0 to 1, is how far something has given way, and v.part is what: a wheel lies in the road, an axle leaves
// both front wheels leaning, and either lets the front of the wagon down. When the tongue goes, the oxen walk on without it.
const stand = (w, h, S) => w / h < 1.25 ? [w * .5, S * .92] : [w * .52, S * 1.12]; // where the front wheel is, and how big everything is
function team(c, w, h, v, I, S, gy, t) {
  const [x, s] = stand(w, h, S), y = gy + 56 * S, step = v.wheel, bob = v.going ? Math.sin(step * 2) * .8 * s : 0;
  c.save(); c.translate(x + (v.river ? v.river * w * .16 : 0), y); c.scale(s, s);
  const sh = 'rgba(20,24,30,.2)'; const k = v.broke || 0, off = k * (v.part === 'tongue' ? 22 : 0), down = v.part === 'tongue' ? 0 : k; // how far ahead the team has gone, and how far down the front is
  c.fillStyle = sh; blob(c, 32, 1, 72, 5); const pairs = Math.min(3, Math.ceil(v.oxen / 2)); if (pairs) blob(c, -39 - pairs * 15.7 - off, 1, 11 + pairs * 15.7, 4.5);
  const lead = -58 - (pairs - 1) * 47 - 10; // far oxen first, a little up and back
  c.save(); c.translate(-off, 0);
  for (let k = pairs - 1; k >= 0; k--) { if (v.oxen > k * 2 + 1) ox(c, -58 - k * 47 + 9, -5, step + k * 1.3 + 2, css(mix(I.raw.ink, I.raw.mid2, .3)), css(mix(I.raw.ink, I.raw.mid2, .18)), I); }
  c.strokeStyle = I.ink; c.lineWidth = 2.4; if (pairs) { c.beginPath(); c.moveTo(off ? -44 : -22, off ? -18 + 9 * k : -17); c.lineTo(off ? -60 : lead, off ? -24 : -26); if (off) c.lineTo(lead, -26); c.stroke(); }
  for (let k = pairs - 1; k >= 0; k--) ox(c, -58 - k * 47, 0, step + k * 1.3, k % 2 ? css(mix(I.raw.box ? I.raw.acc : I.raw.acc, [96, 52, 34], .72)) : css(mix(I.raw.canvas ? [214, 178, 130] : [214, 178, 130], I.raw.ink, .12 + v.dark * .3)), k % 2 ? css(mix(I.raw.ink, [96, 52, 34], .5)) : css(mix([150, 108, 74], I.raw.ink, .2 + v.dark * .3)), I);
  c.restore();
  if (off) { c.strokeStyle = I.boxS; c.lineWidth = 3.4; c.beginPath(); c.moveTo(-18, -19); c.lineTo(-18 - 34 * k, -19 + 19 * k); c.stroke(); } // what's left of the tongue, on the road
  c.save(); c.translate(0, bob * .5); if (down) { c.translate(64, -17); c.rotate(-.13 * down); c.translate(-64, 17); }
  const lean = (x, y, r, far) => { if (!down) return wheel(c, x, y, r, step, I, far); if (v.part === 'wheel' && !far) return; c.save(); c.translate(x + (far ? 7 : -5) * down, y - 6 * down); c.rotate((far ? .5 : -.42) * down); c.scale(1 - .38 * down, 1); wheel(c, 0, 0, r, step, I, far); c.restore(); };
  lean(0, -13, 12, true); wheel(c, 62, -16, 15, step * .8, I, true);
  // The bonnet: hoops showing through cream canvas, open at the front.
  c.fillStyle = I.canvasS; c.beginPath(); c.moveTo(-17, -40); c.bezierCurveTo(-30, -78, -20, -93, 4, -92); c.lineTo(62, -93); c.bezierCurveTo(90, -92, 94, -74, 82, -40); c.closePath(); c.fill();
  c.fillStyle = I.canvas; c.beginPath(); c.moveTo(-10, -40); c.bezierCurveTo(-22, -74, -12, -91, 6, -92); c.lineTo(60, -93); c.bezierCurveTo(78, -90, 78, -66, 70, -40); c.closePath(); c.fill();
  c.strokeStyle = I.canvasS; c.lineWidth = 2; for (const X of [8, 27, 46]) { c.beginPath(); c.moveTo(X, -40); c.bezierCurveTo(X - 7, -66, X - 4, -84, X + 2, -92); c.stroke(); }
  c.fillStyle = css(mix(I.raw.ink, [20, 20, 24], .3)); c.beginPath(); c.moveTo(-17, -40); c.bezierCurveTo(-30, -78, -21, -91, -2, -91); c.bezierCurveTo(-18, -78, -17, -60, -10, -40); c.closePath(); c.fill();
  c.fillStyle = I.box; c.beginPath(); c.moveTo(-22, -43); c.lineTo(86, -43); c.lineTo(80, -23); c.lineTo(-16, -23); c.closePath(); c.fill(); c.fillStyle = I.boxS; c.fillRect(-18, -28, 100, 5); c.fillRect(-23, -45, 110, 4);
  c.fillStyle = I.boxS; c.fillRect(66, -38, 10, 10); c.fillStyle = I.canvasS; blob(c, 90, -31, 5, 7);
  lean(2, -13, 13); wheel(c, 64, -17, 17, step * .8, I);
  c.restore(); if (down && v.part === 'wheel') { c.save(); c.translate(2 - 16 * down, -13 + 18 * down); c.scale(1, 1 - .66 * down); wheel(c, 0, 0, 13, step, I); c.restore(); }
  // Whoever is left walks alongside; the driver walks by the oxen.
  const at = [-30, 24, 44, 108, 126]; for (let i = 0; i < Math.min(5, v.party); i++) person(c, at[i], 6 + (i % 2) * 3, i, step * 1.05 + i * 1.7, v, I);
  c.restore();
}
function wheel(c, x, y, r, a, I, far) { c.strokeStyle = far ? I.boxS : I.ink; c.lineWidth = r * .2; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke(); c.lineWidth = r * .11; c.beginPath(); for (let k = 0; k < 5; k++) { const q = -a + k * Math.PI / 5; c.moveTo(x - Math.cos(q) * r, y - Math.sin(q) * r); c.lineTo(x + Math.cos(q) * r, y + Math.sin(q) * r); } c.stroke(); c.fillStyle = far ? I.boxS : I.acc; disc(c, x, y, r * .2); }
function ox(c, x, y, a, col, sh, I) {
  c.save(); c.translate(x, y); const leg = (X, ph, cc) => { const q = Math.sin(a + ph) * 5.5; c.strokeStyle = cc; c.lineWidth = 4.6; c.beginPath(); c.moveTo(X, -15); c.lineTo(X + q * .35, -8); c.lineTo(X + q, -.5); c.stroke(); };
  leg(-11, 2.2, sh); leg(12, .4, sh);
  c.fillStyle = col; c.beginPath(); c.moveTo(-17, -31); c.quadraticCurveTo(-8, -36, 2, -33); c.quadraticCurveTo(14, -35, 20, -29); c.quadraticCurveTo(22, -20, 18, -13); c.quadraticCurveTo(2, -9, -14, -13); c.quadraticCurveTo(-21, -20, -17, -31); c.fill();
  c.fillStyle = sh; c.beginPath(); c.moveTo(-17, -17); c.quadraticCurveTo(2, -13, 19, -19); c.quadraticCurveTo(20, -15, 18, -13); c.quadraticCurveTo(2, -9, -14, -13); c.closePath(); c.fill();
  const n = Math.sin(a * 2) * 1.1; c.fillStyle = col; c.beginPath(); c.moveTo(-12, -33); c.lineTo(-22, -33 + n); c.lineTo(-33, -24 + n); c.lineTo(-32, -18 + n); c.lineTo(-26, -18 + n); c.lineTo(-16, -20); c.closePath(); c.fill(); c.fillStyle = sh; c.fillRect(-34, -23 + n, 5, 5); c.beginPath(); c.moveTo(-19, -32 + n); c.lineTo(-12, -31 + n); c.lineTo(-15, -27 + n); c.closePath(); c.fill(); c.fillStyle = I.ink; c.fillRect(-25.5, -28 + n, 2, 2.2);
  c.strokeStyle = I.canvas; c.lineWidth = 2; c.beginPath(); c.moveTo(-21, -33 + n); c.quadraticCurveTo(-26, -36 + n, -26, -41 + n); c.stroke();
  leg(-8, 0, col); leg(15, 2.7, col); c.strokeStyle = sh; c.lineWidth = 1.8; c.beginPath(); c.moveTo(20, -28); c.quadraticCurveTo(25, -22, 23 + Math.sin(a * .7) * 1.5, -13); c.stroke();
  c.strokeStyle = I.ink; c.lineWidth = 3; c.beginPath(); c.moveTo(-12, -37); c.lineTo(-13, -20); c.stroke(); c.restore();
}
const COATS = ['acc', 'top', 'mid', 'farS', 'ground'];
function person(c, x, y, i, a, v, I) {
  const s = [1, .97, 1.02, .8, .92][i], still = !v.going, q = still ? .15 : Math.sin(a) * .55, coat = css(mix(I.raw[COATS[i]], I.raw.ink, i === 4 ? .35 : .18));
  c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = 'rgba(20,24,30,.2)'; blob(c, 0, 0, 8, 2.4); c.lineCap = 'round'; c.strokeStyle = I.ink; c.lineWidth = 4;
  const skirt = i % 2 === 1; if (!skirt) { for (const d of [q, -q]) { c.beginPath(); c.moveTo(0, -15); c.lineTo(Math.sin(d) * 13, -1); c.stroke(); } }
  c.fillStyle = coat; c.beginPath(); if (skirt) { c.moveTo(-4, -31); c.lineTo(4, -31); c.lineTo(8 + q * 3, -2); c.lineTo(-8 + q * 3, -2); } else { c.moveTo(-4.5, -31); c.lineTo(4.5, -31); c.lineTo(5.5, -13); c.lineTo(-5.5, -13); } c.closePath(); c.fill();
  c.strokeStyle = css(mix(rgb(I.raw[COATS[i]]), I.raw.ink, .45)); c.lineWidth = 3.2; c.beginPath(); c.moveTo(0, -28); c.lineTo(-Math.sin(q) * 9 - 2, -17); c.stroke();
  c.fillStyle = css(mix([[205, 150, 110], [150, 98, 70], [226, 178, 138], [120, 78, 58], [190, 134, 98]][i], I.raw.top, .1 + v.dark * .5)); disc(c, -.5, -35, 4.3);
  c.fillStyle = skirt ? I.canvas : I.ink; if (skirt) { c.beginPath(); c.arc(.6, -36, 5.2, -2.4, 1.6); c.closePath(); c.fill(); } else { c.fillRect(-7.5, -38.6, 14, 2); c.fillRect(-4, -43, 7.6, 5); }
  if (i === 0) { c.strokeStyle = I.ink; c.lineWidth = 1.4; c.beginPath(); c.moveTo(-6, -20); c.lineTo(-19, -42); c.stroke(); } c.restore(); c.lineCap = 'butt';
}

// ------------------------------------------------------------------ towns and landmarks, on the rise behind the trail
function buildings(c, w, h, v, I, S, gy) {
  const s = v.stop, x0 = v.stopAt, y = gy + 5 * S, wall = css(mix([246, 226, 180], I.raw.hor, .25 + v.dark * .0)), shd = css(mix(I.raw.farS, I.raw.ink, .3)), roof = css(mix(I.raw.acc, I.raw.ink, .22)), roof2 = css(mix(I.raw.mid2, I.raw.ink, .5)), dim = v.dark ? .55 : 0, W1 = css(mix(rgb(mix([246, 226, 180], I.raw.hor, .25)), [30, 46, 78], dim)), glow = v.dark ? '#f6c25a' : I.ink;
  const house = (x, k, sc = 1, tall = 1) => { const a = (24 + R(k, 1) * 14) * S * sc, b = (17 + R(k, 2) * 9) * S * sc * tall, r = (11 + R(k, 3) * 7) * S * sc; c.fillStyle = W1; c.fillRect(x, y - b, a, b); c.fillStyle = shd; c.fillRect(x + a * .72, y - b, a * .28, b); c.fillStyle = k % 3 ? roof : roof2; c.beginPath(); c.moveTo(x - 3 * S, y - b); c.lineTo(x + a * .5, y - b - r); c.lineTo(x + a + 3 * S, y - b); c.closePath(); c.fill(); c.fillStyle = glow; c.fillRect(x + a * .2, y - b * .62, 4.5 * S * sc, 6 * S * sc); c.fillRect(x + a * .47, y - b * .62, 4.5 * S * sc, 6 * S * sc); return a + 3 * S; };
  const tower = (x, wd, ht, cap) => { c.fillStyle = W1; c.fillRect(x, y - ht * S, wd * S, ht * S); c.fillStyle = shd; c.fillRect(x + wd * .65 * S, y - ht * S, wd * .35 * S, ht * S); c.fillStyle = roof; if (cap === 'dome') { c.beginPath(); c.arc(x + wd * .5 * S, y - ht * S, wd * .55 * S, Math.PI, 0); c.fill(); } else { c.beginPath(); c.moveTo(x - 2.5 * S, y - ht * S); c.lineTo(x + wd * .5 * S, y - (ht + wd * 1.3) * S); c.lineTo(x + (wd + 2.5) * S, y - ht * S); c.closePath(); c.fill(); } c.fillStyle = glow; for (let k = 0; k < 3; k++) c.fillRect(x + wd * .3 * S, y - (ht - 9 - k * 15) * S, 3.4 * S, 7 * S); };
  const row = (x, n, sc, seed) => { for (let k = 0; k < n; k++) x += house(x, seed + k, sc) + R(seed, k + 4) * 6 * S; return x; }, seed = s.i % 991;
  if (s.kind === 'capital' || s.kind === 'city') { const x = x0 - 118 * S; tower(x + 30 * S, 16, 88, 'dome'); tower(x + 118 * S, 13, 104); tower(x + 176 * S, 18, 70, 'dome'); if (s.kind === 'capital') tower(x + 82 * S, 22, 78, 'dome'); row(x - 34 * S, 5, 1.15, seed); row(x + 8 * S, 6, .92, seed + 9); }
  else if (s.kind === 'town') { tower(x0 + 6 * S, 12, 58); row(x0 - 96 * S, 5, 1.05, seed); }
  else if (s.kind === 'village') row(x0 - 50 * S, 3, 1, seed);
  else if (s.kind === 'post') {
    // Each kind of way station has its own buildings, the ones its words describe.
    const box = (x, up, a, b, col) => { c.fillStyle = col; c.fillRect(x0 + x * S, y - (up + b) * S, a * S, b * S); }, shape = (col, pts) => { c.fillStyle = col; c.beginPath(); for (const [a, b] of pts) c.lineTo(x0 + a * S, y - b * S); c.closePath(); c.fill(); };
    const log = css(mix([122, 82, 54], I.raw.ink, .25 + v.dark * .4)), log2 = css(mix([154, 109, 72], I.raw.ink, .12 + v.dark * .4)), snow = css(mix([248, 247, 240], mix(I.raw.hor, [30, 46, 78], v.dark * .4), .1 + v.dark * .5)), hut = (x = -22, sc = 1.35) => house(x0 + x * S, seed, sc, .9);
    if (s.sub === 'marsh') { // a house on legs, with a ladder up to it
      for (const q of [-20, -4, 12]) box(q, 0, 2.6, 28, I.ink); box(-24, 26, 44, 3, log); c.save(); c.translate(0, -27 * S); hut(-21); c.restore();
      c.strokeStyle = I.ink; c.lineWidth = 1.8 * S; c.beginPath(); for (const q of [22, 28]) { c.moveTo(x0 + q * S, y - 28 * S); c.lineTo(x0 + (q + 10) * S, y); } for (const q of [5, 11, 17, 23]) { c.moveTo(x0 + (22 + q * .36) * S, y - (28 - q) * S); c.lineTo(x0 + (28 + q * .36) * S, y - (28 - q) * S); } c.stroke();
    } else if (s.sub === 'woods') { // two tents, a log pile and stumps
      for (const [x, a, b, col] of [[-62, 34, 30, W1], [-30, 40, 38, roof]]) { shape(col, [[x, 0], [x + a / 2, b], [x + a, 0]]); shape(v.dark > .5 ? glow : I.ink, [[x + a * .32, 0], [x + a * .5, b * .6], [x + a * .68, 0]]); }
      for (const [x, u] of [[21, 10], [31, 10], [41, 10], [26, 18], [36, 18], [31, 26]]) { c.fillStyle = log; disc(c, x0 + x * S, y - u * S, 5 * S); c.fillStyle = log2; disc(c, x0 + x * S, y - u * S, 3.2 * S); } for (const x of [-84, 53]) { box(x, 0, 11, 14, log); box(x - 1, 13, 13, 3, log2); }
    } else if (s.sub === 'pass') { // a low stone hut under snow, and a cairn
      const stone = k => css(mix(mix([236, 224, 200], [30, 46, 78], dim), I.raw.farS, k)), st = stone(.3), st2 = stone(.62); box(-30, 0, 46, 27, st); box(6, 0, 10, 27, st2); for (const [a, b, l] of [[-29, 9, 8], [-12, 8, 6], [-20, 21, 9], [-4, 22, 8], [-30, 16, 6]]) box(a, b, l, 3, st2); box(-5, 0, 8, 19, glow); box(-22, 11, 8, 8, glow); box(9, 34, 6, 14, st2);
      shape(roof2, [[-34, 26], [-22, 39], [10, 39], [21, 26]]); shape(snow, [[-31, 30], [-22, 42], [10, 42], [18, 31], [12, 33], [4, 30], [-4, 34], [-13, 30], [-22, 34]]);
      for (const [u, a, col] of [[8, 12, st2], [15, 9.5, st], [22, 7, st2], [28, 4.6, st]]) { c.fillStyle = col; blob(c, x0 + 42 * S, y - u * S, a * S, 4.6 * S); }
    } else if (s.sub === 'ice') { // a hut banked up with snow, and furs on a rack
      c.fillStyle = snow; blob(c, x0 - 4 * S, y, 40 * S, 14 * S); hut(); c.fillStyle = snow; blob(c, x0 - 4 * S, y - S, 34 * S, 5 * S);
      for (const q of [34, 62]) box(q, 0, 2.4, 30, I.ink); box(32, 26, 34, 2.4, I.ink); for (const [q, col] of [[37, roof], [46, log], [55, shd]]) shape(col, [[q, 26], [q + 7, 26], [q + 6, 9], [q + 3.5, 5], [q + 1, 9]]);
    } else if (s.sub === 'ferry') { // the landing, the rope and the flat boat
      hut(10, 1.25); c.fillStyle = water(I); c.beginPath(); c.moveTo(x0 - 132 * S, y); c.quadraticCurveTo(x0 - 112 * S, y - 16 * S, x0 - 60 * S, y - 16 * S); c.quadraticCurveTo(x0 - 10 * S, y - 16 * S, x0 + 8 * S, y); c.fill(); for (const q of [-112, -8]) box(q, 0, 4, 42, log);
      c.strokeStyle = I.ink; c.lineWidth = 1.6 * S; c.beginPath(); c.moveTo(x0 - 109 * S, y - 39 * S); c.quadraticCurveTo(x0 - 58 * S, y - 28 * S, x0 - 6 * S, y - 39 * S); c.moveTo(x0 - 58 * S, y - 33 * S); c.lineTo(x0 - 58 * S, y - 16 * S); c.stroke(); shape(log, [[-94, 17], [-22, 17], [-31, 7], [-85, 7]]); box(-92, 16, 68, 3.4, log2); box(-86, 19, 3, 9, log); box(-33, 19, 3, 9, log);
    } else {
      hut(); box(40, 0, 2.6, 58, I.ink); shape(I.acc, [[42, 58], [68, 50], [42, 42]]);
      if (s.sub === 'wells') { box(-62, 0, 26, 13, shd); box(-61, 12, 2.4, 20, I.ink); box(-40, 12, 2.4, 20, I.ink); box(-66, 31, 34, 5, roof2); }
    }
  } else {
    c.fillStyle = W1;
    if (s.sub === 'ruin') for (let k = 0; k < 6; k++) { const ht = (26 + R(seed, k) * 44) * S, X = x0 + (k - 3) * 24 * S; c.fillStyle = W1; c.fillRect(X, y - ht, 9 * S, ht); c.fillStyle = shd; c.fillRect(X + 6 * S, y - ht, 3 * S, ht); c.fillStyle = W1; c.fillRect(X - 2.5 * S, y - ht, 14 * S, 4.5 * S); if (k === 2) c.fillRect(X, y - ht - 6 * S, 34 * S, 6 * S); }
    else if (s.sub === 'tower') tower(x0 - 12 * S, 25, 118);
    else if (s.sub === 'temple') { for (let k = 0; k < 4; k++) { c.fillStyle = k % 2 ? shd : W1; c.fillRect(x0 - (62 - k * 14) * S, y - (k + 1) * 14 * S, (124 - k * 28) * S, 14 * S); } c.fillStyle = roof; c.beginPath(); c.arc(x0, y - 56 * S, 15 * S, Math.PI, 0); c.fill(); c.fillStyle = glow; c.fillRect(x0 - 5 * S, y - 14 * S, 10 * S, 14 * S); }
    else if (s.sub === 'cave') { c.fillStyle = shd; c.beginPath(); c.moveTo(x0 - 90 * S, y); c.lineTo(x0 - 60 * S, y - 52 * S); c.lineTo(x0 - 8 * S, y - 78 * S); c.lineTo(x0 + 48 * S, y - 58 * S); c.lineTo(x0 + 88 * S, y); c.closePath(); c.fill(); c.fillStyle = I.ink; c.beginPath(); c.arc(x0, y, 27 * S, Math.PI, 0); c.fill(); }
    else if (s.sub === 'battle') for (let k = 0; k < 7; k++) { const X = x0 + (k - 3) * 25 * S; c.fillStyle = I.ink; c.save(); c.translate(X, y); c.rotate((R(seed, k) - .5) * .5); c.fillRect(0, -46 * S, 2.4 * S, 46 * S); if (k % 2) { c.fillStyle = roof; c.fillRect(2 * S, -46 * S, 15 * S, 11 * S); } c.restore(); }
    else { c.beginPath(); c.moveTo(x0 - 11 * S, y); c.lineTo(x0 - 7 * S, y - 104 * S); c.lineTo(x0, y - 116 * S); c.lineTo(x0 + 7 * S, y - 104 * S); c.lineTo(x0 + 11 * S, y); c.closePath(); c.fill(); c.fillStyle = shd; c.beginPath(); c.moveTo(x0 + 3 * S, y); c.lineTo(x0 + 2 * S, y - 111 * S); c.lineTo(x0 + 7 * S, y - 104 * S); c.lineTo(x0 + 11 * S, y); c.closePath(); c.fill(); c.fillStyle = shd; c.fillRect(x0 - 20 * S, y - 7 * S, 40 * S, 7 * S); }
  }
}
const bank = (c, w, h, v, S, gy) => { const edge = w * (-.1 + .62 * v.river); c.beginPath(); c.moveTo(-9, gy + 7 * S); c.lineTo(edge - 24 * S, gy + 7 * S); c.quadraticCurveTo(edge + 8 * S, gy + 52 * S, edge + 16 * S, h); c.lineTo(-9, h); c.closePath(); return edge; };
const water = I => css(mix(I.raw.top, [70, 140, 160], .35));
function river(c, w, h, v, I, S, gy, t) {
  const edge = w * (-.1 + .62 * v.river), a = water(I), b = css(mix(I.raw.hor, I.raw.top, .35)), d = css(mix(I.raw.top, I.raw.ink, .35));
  c.fillStyle = css(mix(I.raw.ground, I.raw.ink, .35)); c.beginPath(); c.moveTo(-9, gy + 4 * S); c.lineTo(edge - 10 * S, gy + 4 * S); c.quadraticCurveTo(edge + 24 * S, gy + 50 * S, edge + 34 * S, h); c.lineTo(-9, h); c.closePath(); c.fill();
  c.fillStyle = v.ice ? '#dfecef' : a; bank(c, w, h, v, S, gy); c.save(); c.clip(); c.fill();
  for (let i = 0; i < 26; i++) { const y = gy + (12 + R(i, 1) * 104) * S, sp = (22 + R(i, 2) * 30) * S, x = ((R(i, 3) * w * 1.2 + (v.ice ? 0 : t * sp)) % (w * 1.2)) - w * .1; c.fillStyle = i % 3 ? b : d; c.globalAlpha = i % 3 ? .75 : .5; lens(c, x, y, (18 + R(i, 4) * 40) * S, 1.9 * S); } c.globalAlpha = 1; c.restore();
}
// The water again, over the legs of whoever is standing in it.
function wade(c, w, h, v, I, S, gy) {
  c.save(); const edge = bank(c, w, h, v, S, gy); c.clip(); c.globalAlpha = .93; c.fillStyle = water(I); c.fillRect(0, gy + 45 * S, edge + 9, 15 * S);
  c.globalAlpha = .8; c.fillStyle = css(mix(I.raw.hor, I.raw.top, .35)); for (let i = 0, n = Math.ceil(edge / (21 * S)); i < n; i++) lens(c, edge - (18 + i * 21) * S, gy + (45.5 + i % 3) * S, 13 * S, 1.6 * S); c.restore();
}
export function graveBoard(c, x, y, s, I) { c.fillStyle = 'rgba(20,24,30,.22)'; blob(c, x, y, 26 * s, 5 * s); c.fillStyle = css(mix(I.raw.ground, I.raw.ink, .4)); lens(c, x, y + 1 * s, 28 * s, 6 * s); c.fillStyle = I.canvasS; c.beginPath(); c.moveTo(x - 13 * s, y - 2 * s); c.lineTo(x - 13 * s, y - 38 * s); c.quadraticCurveTo(x, y - 52 * s, x + 13 * s, y - 38 * s); c.lineTo(x + 13 * s, y - 2 * s); c.closePath(); c.fill(); c.fillStyle = I.canvas; c.beginPath(); c.moveTo(x - 13 * s, y - 2 * s); c.lineTo(x - 13 * s, y - 38 * s); c.quadraticCurveTo(x - 3 * s, y - 49 * s, x + 6 * s, y - 43 * s); c.lineTo(x + 6 * s, y - 2 * s); c.closePath(); c.fill(); c.fillStyle = I.ink; for (const [a, b] of [[-32, 13], [-26, 9], [-20, 12]]) c.fillRect(x - 9 * s, y + a * s, b * s, 2 * s); }
function fire(c, x, y, S, I, k, t) {
  const f = 1 + Math.sin(t * 11) * .08 + Math.sin(t * 17) * .05; c.save(); c.translate(x, y); c.scale(S * k * 1.2, S * k * 1.2);
  for (const [r, a] of [[92, .1], [58, .13], [32, .18]]) { c.fillStyle = `rgba(255,190,90,${a})`; disc(c, 0, -10, r * f); }
  c.strokeStyle = I.ink; c.lineWidth = 5; c.beginPath(); c.moveTo(-15, 0); c.lineTo(13, -6); c.moveTo(15, 0); c.lineTo(-13, -6); c.stroke();
  const flame = (w, h, col) => { c.fillStyle = col; c.beginPath(); c.moveTo(-w, -4); c.quadraticCurveTo(-w * 1.1, -h * .5, 0, -h * f); c.quadraticCurveTo(w * 1.1, -h * .5, w, -4); c.quadraticCurveTo(0, 3, -w, -4); c.fill(); }; flame(12, 38, '#e0592c'); flame(8, 26, '#f3a03c'); flame(4.4, 15, '#fbe9b4'); c.restore();
}
// Rain, snow, fog and dust, between us and the picture.
function air(c, w, h, v, I, S, t) {
  if (v.sky === 'rain' || v.sky === 'storm') { const n = v.sky === 'storm' ? 120 : 60; c.strokeStyle = 'rgba(236,244,244,.5)'; c.lineWidth = 1.5 * S; c.beginPath(); for (let i = 0; i < n; i++) { const sp = 620 + R(i, 3) * 260, y = ((R(i, 2) * h * 1.3 + t * sp * S) % (h * 1.2)) - h * .1, x = ((R(i, 1) * w * 1.4 + t * 130 * S + v.scroll) % (w * 1.3)) - w * .15; c.moveTo(x, y); c.lineTo(x + 5 * S, y + 24 * S); } c.stroke(); }
  if (v.sky === 'snow' || v.sky === 'blizzard') { const n = v.sky === 'blizzard' ? 240 : 90, wind = v.sky === 'blizzard' ? 330 : 26; c.fillStyle = 'rgba(255,255,255,.9)'; for (let i = 0; i < n; i++) { const y = ((R(i, 2) * h * 1.2 + t * (46 + R(i, 3) * 50) * S) % (h * 1.1)) - h * .05, x = ((R(i, 1) * w * 1.3 + t * wind * S + Math.sin(t + i) * 14 * S) % (w * 1.2)) - w * .1; disc(c, x, y, (1.3 + R(i, 4) * 2.4) * S); } if (v.sky === 'blizzard') { c.fillStyle = 'rgba(236,241,242,.4)'; c.fillRect(0, 0, w, h); } }
  if (v.sky === 'fog') for (let i = 0; i < 6; i++) { c.fillStyle = css(I.raw.hor).replace('rgb', 'rgba').replace(')', ',.34)'); const y = h * (.36 + i * .085); lens(c, w * (.2 + R(i, 8) * .6) + Math.sin(t * .13 + i * 2) * w * .14, y + 16 * S, w * (.5 + R(i, 9) * .4), 21 * S); }
  if (v.sky === 'dust') { c.fillStyle = 'rgba(206,150,84,.34)'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(226,180,116,.4)'; for (let i = 0; i < 9; i++) lens(c, ((R(i, 1) * w * 1.6 + t * 190 * S) % (w * 1.7)) - w * .3, h * (.3 + R(i, 2) * .6), (90 + R(i, 3) * 130) * S, 11 * S); }
}
// A little tooth, like ink on poster stock.
let paper = null;
function grain(c, w, h) {
  if (!paper) { const n = 160, k = document.createElement('canvas'); k.width = k.height = n; const x = k.getContext('2d'), d = x.createImageData(n, n); for (let i = 0; i < n * n; i++) { const r = R(i, 7), q = r > .93 ? 255 : r < .07 ? 0 : 128; d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = q; d.data[i * 4 + 3] = q === 128 ? 0 : 17; } x.putImageData(d, 0, 0); paper = k; }
  c.fillStyle = c.createPattern(paper, 'repeat'); c.fillRect(0, 0, w, h);
}
export { inkFor, sky, land, ground, front, air, grain };
