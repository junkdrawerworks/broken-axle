// The map, drawn as you go: blank paper until somebody has been there, or told you.
import { W, H, D, L_SEA, L_LAND, world, clamp } from './world.js';
import { stops, trail, xOf, yOf } from './trail.js';

const PAPER = '#f0e4c6', INK = '#3a3128', RED = '#b8402a', K = 3;
let land = null, mask = null, art = null, forWorld = '';
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// The ground tint, kept from world to world; every line goes over it at the size it is seen, so nothing blurs close up.
function tint() { const key = world.seed + world.shape; if (land && forWorld === key) return; forWorld = key; land = canvas(W * K, H * K); const c = land.getContext('2d'); c.scale(K, K); c.imageSmoothingQuality = 'high'; c.drawImage(L_SEA.c, 0, 0); c.drawImage(L_LAND.c, 0, 0); }
function ink(c, v, w, h) {
  const u = 1 / v.s, x0 = -v.ox * u - 3, y0 = -v.oy * u - 3, x1 = (w - v.ox) * u + 3, y1 = (h - v.oy) * u + 3, fat = q => q * Math.max(1, Math.sqrt(v.s / 3)) * u;
  c.lineJoin = c.lineCap = 'round'; D.riverPaths.forEach((p, k) => { c.strokeStyle = '#5f8f98'; c.lineWidth = fat(.8 + k * .5); c.stroke(p); });
  c.strokeStyle = 'rgba(58,49,40,.85)'; c.lineWidth = fat(1.3); c.stroke(D.coast);
  c.setLineDash([fat(5), fat(4)]); c.lineWidth = fat(1.2); for (const [k, p] of D.borders.entries()) { c.strokeStyle = D.realms[k].color; c.globalAlpha = .8; c.stroke(p); } c.setLineDash([]); c.globalAlpha = 1;
  c.strokeStyle = 'rgba(58,49,40,.82)'; c.lineWidth = fat(.95); const Z = clamp(4.4 / v.s, .62, 1.25); // drawn smaller when close, so a wood is trees and not balloons
  for (const g of D.glyphs) {
    const { x, y } = g, z = g.z * Z; if (x < x0 || x > x1 || y < y0 || y > y1) continue;
    if (g.t === 0) { c.beginPath(); c.moveTo(x - z, y + z * .5); c.lineTo(x, y - z * .8); c.lineTo(x + z, y + z * .5); c.fillStyle = g.snow ? '#fbf6e8' : '#ddceae'; c.fill(); c.stroke(); c.beginPath(); c.moveTo(x, y - z * .8); c.lineTo(x + z, y + z * .5); c.lineTo(x + z * .15, y + z * .5); c.closePath(); c.fillStyle = 'rgba(58,49,40,.42)'; c.fill(); }
    else if (g.t === 1) { c.beginPath(); c.arc(x, y + .7 * Z, z, Math.PI * 1.08, Math.PI * 1.92); c.stroke(); }
    else if (g.t === 3) { c.beginPath(); c.moveTo(x - .75 * Z, y + .8 * Z); c.lineTo(x, y - 1.2 * Z); c.lineTo(x + .75 * Z, y + .8 * Z); c.closePath(); c.fillStyle = 'rgba(66,84,62,.85)'; c.fill(); }
    else if (g.t === 2) { c.fillStyle = 'rgba(86,106,62,.85)'; c.fillRect(x - .11 * Z, y, .22 * Z, 1.1 * Z); c.beginPath(); c.arc(x, y - .3 * Z, .72 * Z, 0, 7); c.fill(); }
    else if (g.t === 4) { c.beginPath(); for (const [d, t] of [[-.8, 1.1], [0, 1.6], [.8, 1.1]]) { c.moveTo(x + d * Z, y); c.lineTo(x + d * Z, y - t * Z); } c.stroke(); }
    else { c.beginPath(); c.arc(x, y + .5 * Z, Z, Math.PI, 0); c.stroke(); }
  }
}
// What this party knows: around where it has been, and wherever it has been shown.
let maskFor = '';
function known(g) {
  const key = world.seed + ':' + g.path.length + ':' + (g.maps === 'all' ? 'all' : g.maps.length); if (mask && maskFor === key) return; maskFor = key;
  mask = mask || canvas(W, H); const c = mask.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H);
  if (g.maps === 'all') { c.fillStyle = '#000'; c.fillRect(0, 0, W, H); return; }
  const spot = (i, r) => { const x = xOf(i) + .5, y = yOf(i) + .5, q = c.createRadialGradient(x, y, r * .55, x, y, r); q.addColorStop(0, '#000'); q.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = q; c.fillRect(x - r, y - r, r * 2, r * 2); };
  g.path.forEach((i, k) => { if (k % 3 === 0 || k === g.path.length - 1) spot(i, 15); }); for (const [i, r] of g.maps) spot(i, r);
}
export function isKnown(g, i) { if (g.maps === 'all') return true; const near = (j, r) => (xOf(i) - xOf(j)) ** 2 + (yOf(i) - yOf(j)) ** 2 < r * r; return g.path.some(j => near(j, 11)) || g.maps.some(([j, r]) => near(j, r * .8)); }

// top: room kept clear for whatever is lettered over the map there.
export function fit(w, h, cells, pad = 26, top = pad) {
  let x0 = W, x1 = 0, y0 = H, y1 = 0; for (const i of cells) { x0 = Math.min(x0, xOf(i)); x1 = Math.max(x1, xOf(i)); y0 = Math.min(y0, yOf(i)); y1 = Math.max(y1, yOf(i)); }
  const s = clamp(Math.min((w - pad * 2) / Math.max(12, x1 - x0), (h - pad - top) / Math.max(12, y1 - y0)), w / W, Math.max(5.2, w / 150)); return { s, ox: w / 2 - (x0 + x1 + 1) / 2 * s, oy: (h + top - pad) / 2 - (y0 + y1 + 1) / 2 * s };
}
const line = (c, cells, v, upTo = cells.length) => { c.beginPath(); for (let k = 0; k < upTo; k++) { const a = Math.max(0, k - 1), b = Math.min(cells.length - 1, k + 1), x = (xOf(cells[a]) + xOf(cells[k]) * 2 + xOf(cells[b])) / 4 + .5, y = (yOf(cells[a]) + yOf(cells[k]) * 2 + yOf(cells[b])) / 4 + .5; k ? c.lineTo(v.ox + x * v.s, v.oy + y * v.s) : c.moveTo(v.ox + x * v.s, v.oy + y * v.s); } };

// Where the names go, and the number on each way. A name takes the first of its places that fits the paper and is clear of the
// page's buttons, the mark for where they are, the boards, the numbers and the names before it, and as clear as it can be of the
// ways, or of the way they came. Where they are and where the ways lead always have their names. When one of those has nowhere
// clear to go, or two numbers touch, a number moves along its way to make room.
const under = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
function letter(w, h, named, ways, g, { X, Y, ends, whole, left, covered, theirs }) {
  const p = g.path[g.path.length - 1], here = [X(p) - 10, Y(p) - 10, X(p) + 10, Y(p) + 10], placed = g.over ? [] : [here]; // the mark is drawn over everything, and their own stop's name goes close beside it
  const dots = (cells, skip = 0) => cells.filter((_, q) => q % 2 && q < cells.length - skip).map(i => [X(i) - 2, Y(i) - 2, X(i) + 2, Y(i) + 2]), lines = ways.flatMap(l => dots(l.cells, 2)), came = whole ? dots(g.path.concat(theirs)) : [], dotted = named.filter(q => q.big).map(({ x, y }) => [x - 5, y - 5, x + 5, y + 5]);
  const lay = along => {
    const pins = ways.map((l, k) => { const i = l.cells[Math.min(l.cells.length - 1, Math.round(l.cells.length * along[k]))]; return [X(i), Y(i)]; }), names = [];
    const numbers = pins.map(([x, y]) => [x - 12, y - 12, x + 12, y + 12]), boxes = [...covered, ...placed, ...left.map(m => [X(m.c) - 6, Y(m.c) - 11, X(m.c) + 6, Y(m.c) + 2]), ...numbers];
    let over = 0; numbers.forEach((b, k) => { for (const q of [...placed, ...numbers.slice(0, k)]) over += under(b, q); for (const q of dotted) over += under(b, q) / 100; }); // how much of what has to be read is under something else, and after that, of the dots
    for (const { s, k, big, x, y, tw } of named) {
      const mid = clamp(-tw / 2, 6 - x, w - 6 - tw - x), up = k === g.at && !g.over ? 3 : 0, taken = up ? boxes.filter(b => b !== here) : boxes; // over or under it, and pushed in from the side of the paper
      const sides = [[9, 5], [-9 - tw, 5], [mid, -10 - up], [mid, 20 + up], ...(big ? [[mid, 25], [mid, -19]] : [])];
      const box = ([dx, dy]) => [x + dx - 2, y + dy - 12, x + dx + tw + 2, y + dy + 4], most = (list, d) => list.reduce((t, q) => t + under(box(d), q), 0), least = (a, f) => a.map(d => [f(d), d]).sort((a, b) => a[0] - b[0])[0];
      const fits = (ends.has(k) ? [1, 3, 2, 0, 4, 5].map(q => sides[q]) : sides).filter(d => { const b = box(d); return b[0] > 2 && b[2] < w - 2 && (big || (b[1] > 0 && b[3] < h)); }), off = d => { const b = box(d); return (Math.max(0, -b[1]) + Math.max(0, b[3] - h)) * tw; };
      const clear = fits.filter(d => !most(taken, d) && !off(d)), at = clear.length ? least(clear, d => most(big && whole ? came : lines, d)) : big && (whole || ends.has(k) || k === g.at) && least(fits, d => most(taken, d) + off(d)); if (!at) continue;
      if (!clear.length) over += at[0]; const [dx, dy] = at[1]; boxes.push(box(at[1])); names.push({ s, k, big, x: x + dx, y: y + dy });
    }
    return { along, pins, names, over };
  };
  let best = lay(ways.map((_, k) => .5 + k * .07)); ways.forEach((_, k) => { for (const f of [.35, .65, .8]) if (best.over) { const next = lay(best.along.map((o, q) => q === k ? f : o)); if (next.over < best.over) best = next; } });
  return best;
}

// ways: the legs on offer, numbered; sel: the one picked; covered: where the page has something over the map; theirs: the way
// the wagon came that is being raced, for the end.
export function drawMap(c, w, h, v, g, { ways = [], sel = -1, whole = false, covered = [], theirs = [] } = {}) {
  tint(); known(g); const DP = c.getTransform().a || 1;
  if (!art || art.width !== Math.round(w * DP) || art.height !== Math.round(h * DP)) art = canvas(Math.round(w * DP), Math.round(h * DP));
  const a = art.getContext('2d'); a.setTransform(1, 0, 0, 1, 0, 0); a.globalCompositeOperation = 'source-over'; a.clearRect(0, 0, art.width, art.height); a.setTransform(DP, 0, 0, DP, 0, 0);
  a.imageSmoothingQuality = 'high'; a.drawImage(land, v.ox, v.oy, W * v.s, H * v.s); a.save(); a.translate(v.ox, v.oy); a.scale(v.s, v.s); ink(a, v, w, h); a.restore(); if (!whole) { a.globalCompositeOperation = 'destination-in'; a.drawImage(mask, v.ox, v.oy, W * v.s, H * v.s); }
  c.fillStyle = PAPER; c.fillRect(0, 0, w, h);
  c.strokeStyle = 'rgba(58,49,40,.1)'; c.lineWidth = 1; c.beginPath(); const q = 30 * v.s; for (let x = ((v.ox % q) + q) % q; x < w; x += q) { c.moveTo(x, 0); c.lineTo(x, h); } for (let y = ((v.oy % q) + q) % q; y < h; y += q) { c.moveTo(0, y); c.lineTo(w, y); } c.stroke();
  c.drawImage(art, 0, 0, w, h);
  c.lineCap = c.lineJoin = 'round';
  // The way that was taken, over the way of the wagon that was raced. Where both went the same way, yours runs down the middle of theirs.
  for (const [cells, color, wide] of [[theirs, PAPER, 7.4], [g.path, PAPER, 5], [theirs, INK, 4.8], [g.path, RED, 2.6]]) if (cells.length > 1) { line(c, cells, v); c.strokeStyle = color; c.lineWidth = wide; c.stroke(); }
  const X = i => v.ox + (xOf(i) + .5) * v.s, Y = i => v.oy + (yOf(i) + .5) * v.s;
  ways.forEach((l, k) => { line(c, l.cells, v); c.setLineDash([]); c.strokeStyle = PAPER; c.lineWidth = sel === k ? 7 : 5; c.stroke(); c.setLineDash([7, 6]); c.strokeStyle = sel === k ? RED : INK; c.lineWidth = sel === k ? 3.4 : 2; c.stroke(); c.setLineDash([]); });
  if (g.leg) { line(c, g.leg.cells.slice(g.leg.k), v); c.setLineDash([5, 6]); c.strokeStyle = INK; c.lineWidth = 2; c.stroke(); c.setLineDash([]); }
  const left = [...(g.marks || []).filter(m => m.found), ...g.graves]; // the boards. Yours are red, like the way you came
  // Stops anyone has told you of, the far shore, and where the ways lead.
  const ends = new Set(ways.map(l => l.to)); if (g.leg) ends.add(g.leg.to); const rank = { capital: 0, city: 1, town: 2, post: 3, village: 3, landmark: 4 };
  const isBig = k => ends.has(k) || k === trail.end || k === g.at || (whole && k === trail.start);
  const show = stops.map((s, k) => ({ s, k, big: isBig(k), x: X(s.i), y: Y(s.i) })).filter(({ s, k, big, x, y }) => (big || g.been.includes(k) || (v.s >= 1.4 && (whole || isKnown(g, s.i)))) && x > -40 && y > -20 && x < w + 40 && y < h + 20).sort((a, b) => b.big - a.big || rank[a.s.kind] - rank[b.s.kind]);
  for (const { s, k, big, x, y } of show) {
    const r = big ? 4.6 : s.kind === 'landmark' ? 2.6 : 3;
    c.fillStyle = PAPER; c.beginPath(); c.arc(x, y, r + 1.8, 0, 7); c.fill(); c.fillStyle = k === trail.end ? RED : INK; c.beginPath(); if (s.kind === 'landmark') { c.moveTo(x, y - r - 1); c.lineTo(x + r + 1, y + r); c.lineTo(x - r - 1, y + r); } else c.arc(x, y, r, 0, 7); c.fill();
  }
  const font = big => `${big ? 600 : 400} ${big ? 15 : 13}px "Zilla Slab", serif`, named = show.filter(q => q.big || v.s >= 2.1); for (const q of named) { c.font = font(q.big); q.tw = c.measureText(q.s.name).width; }
  const { names, pins } = letter(w, h, named, ways, g, { X, Y, ends, whole, left, covered, theirs });
  for (const { s, k, big, x, y } of names) { c.font = font(big); c.strokeStyle = PAPER; c.lineWidth = 3.5; c.strokeText(s.name, x, y); c.fillStyle = k === trail.end ? RED : INK; c.fillText(s.name, x, y); }
  for (const m of left) { const x = X(m.c), y = Y(m.c); c.fillStyle = PAPER; c.fillRect(x - 6, y - 11, 12, 13); c.fillStyle = m.mine || g.graves.includes(m) ? RED : INK; c.beginPath(); c.moveTo(x - 4, y); c.lineTo(x - 4, y - 6); c.arc(x, y - 6, 4, Math.PI, 0); c.lineTo(x + 4, y); c.closePath(); c.fill(); }
  pins.forEach(([x, y], k) => { c.fillStyle = sel === k ? RED : INK; c.beginPath(); c.arc(x, y, 11, 0, 7); c.fill(); c.fillStyle = PAPER; c.font = '600 15px "Zilla Slab", serif'; c.textAlign = 'center'; c.fillText(k + 1, x, y + 5); c.textAlign = 'left'; });
  if (!g.over) { const p = g.path[g.path.length - 1], x = X(p), y = Y(p); c.fillStyle = PAPER; c.beginPath(); c.arc(x, y, 9.5, 0, 7); c.fill(); c.fillStyle = RED; c.beginPath(); c.arc(x, y, 7, 0, 7); c.fill(); c.fillStyle = PAPER; c.beginPath(); c.arc(x, y, 2.6, 0, 7); c.fill(); }
}
