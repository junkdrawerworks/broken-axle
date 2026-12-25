// The trail: which two shores a crossing joins, and the ways on from each stop. All of it is read off the land.
import { W, H, N, D, B, NBX, NBY, NBD, RIVER_T, world, growWorld, hash3, mulberry32, cellAt, elevM, isLand, precip, mouthOf, riverName } from './world.js';

export const MI = 6.2137; // miles across one cell of the map (10 km)
export const xOf = i => i % W, yOf = i => (i / W) | 0;

// How fast a wagon goes over each kind of land, against open grass.
export const GOING = [0, 0, .4, .4, .7, .78, 1, 1, .82, .66, .76, .95, .76, .55, .45, .5];

// The least water (Terra Incognita's measure) that counts as a river a wagon has to get over. The map draws them from 70.
export const STREAM = 24;

let roadCell = new Uint8Array(N);

// What a step costs a wagon: slow ground, climbing, a river to get over. A road helps.
function step(c, n) {
  if (!isLand(n) || D.lake[n]) return Infinity;
  const h = world.h, sea = world.sea, up = (h[n] - sea) / (1 - sea);
  let st = 1 / GOING[D.biome[n]] + 4 * up * up + 28 * Math.abs(h[n] - h[c]);
  if (D.acc[n] > STREAM) st += .5 + Math.min(2.2, D.acc[n] / (RIVER_T * 14));
  if (roadCell[n]) st *= .72;
  return st;
}

// Dijkstra from src over dry land. Stops once every cell in want is settled, or past limit.
class Reach {
  constructor() { this.cost = new Float64Array(N); this.from = new Int32Array(N); }
  run(src, { want = null, limit = Infinity } = {}) {
    const { cost, from } = this; cost.fill(Infinity); from.fill(-1);
    const hk = [], hv = [];
    const push = (k, v) => { let i = hk.length; hk.push(k); hv.push(v); while (i) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = v; };
    const pop = () => { const v = hv[0], k = hk.pop(), w = hv.pop(), n = hk.length; if (n) { let i = 0; for (;;) { const l = 2 * i + 1; if (l >= n) break; const c = l + 1 < n && hk[l + 1] < hk[l] ? l + 1 : l; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = k; hv[i] = w; } return v; };
    const left = want && new Set(want);
    cost[src] = 0; push(0, src);
    while (hk.length) {
      const key = hk[0], c = pop(); if (key > cost[c]) continue;
      if (key > limit) break;
      if (left) { left.delete(c); if (!left.size) break; }
      const cx = c % W, cy = (c / W) | 0;
      for (let k = 0; k < 8; k++) {
        const x = cx + NBX[k], y = cy + NBY[k]; if (x < 1 || y < 1 || x > W - 2 || y > H - 2) continue;
        const n = y * W + x, st = step(c, n); if (st === Infinity) continue;
        const nc = key + st * NBD[k]; if (nc < cost[n]) { cost[n] = nc; from[n] = c; push(nc, n); }
      }
    }
    return this;
  }
  to(i) { if (this.cost[i] === Infinity) return null; const p = []; for (let c = i; c >= 0; c = this.from[c]) p.push(c); return p.reverse(); }
}
export const milesOf = cells => { let d = 0; for (let k = 1; k < cells.length; k++) d += Math.hypot(xOf(cells[k]) - xOf(cells[k - 1]), yOf(cells[k]) - yOf(cells[k - 1])); return d * MI; };

const nearSea = (i, r) => { for (let y = Math.max(0, yOf(i) - r); y <= Math.min(H - 1, yOf(i) + r); y++) for (let x = Math.max(0, xOf(i) - r); x <= Math.min(W - 1, xOf(i) + r); x++) if (D.body[y * W + x] >= 0) return true; return false; };

const cache = new Map(); // the ways on from a stop, once worked out
const home = new Reach(), out = new Reach(); // the way to the far shore from anywhere, and the ways out of one stop
export let trail = null;
export let stops = []; // every town, landmark and way station on the land the trail crosses; a stop is known by its place here

// The crossing for the world grown now: from a town by the eastern sea to one by the western, about 2,000 miles.
export function plotTrail() {
  roadCell.fill(0); for (const r of D.roads) for (const c of r.cells) roadCell[c] = 1;
  stops = world.places.map(p => ({ p, i: cellAt(p.x, p.y) })).filter(s => isLand(s.i) && !D.lake[s.i]);
  const towns = stops.filter(s => s.p.kind !== 'landmark');
  const ports = towns.filter(s => nearSea(s.i, 7));
  let best = null;
  const east = ports.filter(s => s.p.kind !== 'village').sort((a, b) => b.p.x - a.p.x).slice(0, 5);
  for (const a of east) {
    out.run(a.i);
    for (const b of ports) {
      if (b === a || out.cost[b.i] === Infinity || a.p.x - b.p.x < 110) continue;
      const mi = milesOf(out.to(b.i));
      const score = -Math.abs(mi - 1900) / 1000 + (a.p.x - b.p.x) / 400 + (b.p.kind === 'village' ? 0 : .12);
      if (mi > 1100 && (!best || score > best.score)) best = { score, a, b, mi };
    }
  }
  cache.clear();
  if (!best) return trail = null;
  home.run(best.b.i); out.run(best.a.i);
  const total = out.cost[best.b.i];
  stops = towns.concat(stops.filter(s => s.p.kind === 'landmark')).map(({ p, i }) => ({ kind: p.kind, sub: p.sub, name: p.name, pop: p.pop, tongue: p.tongue, x: p.x, y: p.y, i, p }));
  addPosts(total);
  const start = stops.findIndex(s => s.p === best.a.p), end = stops.findIndex(s => s.p === best.b.p);
  return trail = { start, end, miles: Math.round(best.mi), cells: out.to(best.b.i), rem: home.cost };
}

// Way stations between the towns: a ferry on a river, a hut on a pass, wells in dry country. They go where the land asks
// for one, about 90 miles or more from the next stop, in the country a crossing would sensibly pass through.
export const POSTS = {
  ferry: { label: 'Ferry landing', names: ['Ott\u2019s Ferry', 'Wet Boot Ferry', 'Two Ropes', 'Mercy Landing', 'Halfway Across', 'Sunk Barrel Ferry', 'Old Rope Crossing', 'The Leaning Post', 'Patience Landing', 'Cold Knees', 'Drowned Ox Ferry', 'Widow Pell\u2019s Ferry'] },
  pass: { label: 'Pass hut', names: ['Hat-Gone Pass', 'The Saddle', 'Widow\u2019s Pass', 'Thin Air', 'Don\u2019t Look Down', 'Long Breath Pass', 'The Notch', 'Cloud Stable', 'Goat Opinion', 'Last Tree'] },
  wells: { label: 'Wells', names: ['Three Wells', 'Bitter Wells', 'Sweetwater, Allegedly', 'The Only Well', 'Dry Tuesday', 'Lizard Wells', 'Dust Exchange', 'Two Palms', 'Salt Lick', 'Bone Shade'] },
  woods: { label: 'Woodcutters\u2019 camp', names: ['Stump', 'Pitch Camp', 'Big Stump', 'Axe Handle', 'Owl Station', 'The Clearing', 'Sawdust', 'Crooked Pine', 'Bear, Mostly', 'Moss End', 'Dark by Three', 'Splinter'] },
  plains: { label: 'Trading post', names: ['Fort Regret', 'Halfway House', 'Second Thoughts', 'Fort Enough', 'Wide Open', 'Last Chance', 'Second-to-Last Chance', 'The Wagon Yard', 'Fort Maybe', 'Lone Chair', 'Windy Corner', 'Prudence', 'No Hills', 'Grasshopper'] },
  ice: { label: 'Trappers\u2019 hut', names: ['Cold Kettle', 'Blue Nose', 'The Warm Room', 'Frozen Latch', 'Mitten', 'Snowed-In', 'Nine Blankets', 'Long Night'] },
  marsh: { label: 'Stilt house', names: ['Frog Hotel', 'Soft Ground', 'Lost Boot', 'The Stilts', 'Mosquito Rest', 'Damp'] },
};
function addPosts(total) {
  const rng = mulberry32(hash3(world.seed, 88, 3)), cand = [], used = new Set();
  for (let k = 0; k < 26000; k++) {
    const i = (rng() * N) | 0; if (out.cost[i] === Infinity) continue;
    const off = out.cost[i] + home.cost[i] - total; if (off > total * .16) continue;
    let kind = null, s = rng() * .6 - off / total * 2;
    const b = D.biome[i], e = elevM(i), flow = D.acc[i];
    if (flow > 70) { kind = 'ferry'; s += .5 + Math.min(.5, flow / 1200); }
    else if (e > 1150) { kind = 'pass'; s += .3; }
    else if (b === B.DESERT || b === B.STEPPE && precip(i) < 260) { kind = 'wells'; s += .25; }
    else if (b === B.TUNDRA || b === B.ICE || b === B.SNOW) kind = 'ice';
    else if (b === B.MARSH) kind = 'marsh';
    else if ([B.TAIGA, B.TFOREST, B.TRAIN, B.TROP, B.JUNGLE].includes(b)) kind = 'woods';
    else kind = 'plains';
    cand.push({ i, kind, s });
  }
  cand.sort((a, b) => b.s - a.s);
  const names = {}; for (const k in POSTS) { const a = POSTS[k].names.slice(); for (let i = a.length - 1; i > 0; i--) { const j = (rng() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } names[k] = a; }
  for (const c of cand) {
    if (!names[c.kind].length) continue;
    const x = xOf(c.i) + .5, y = yOf(c.i) + .5; if (stops.some(s => (s.x - x) ** 2 + (s.y - y) ** 2 < 14.5 ** 2)) continue;
    const o = D.owner[c.i];
    stops.push({ kind: 'post', sub: c.kind, name: names[c.kind].pop(), pop: 0, tongue: o >= 0 && D.realms[o] ? D.realms[o].tongue : 'vale', x, y, i: c.i });
  }
}

// Grows worlds from a seed until one has a crossing in it. Nearly every seed does.
export function findTrail(seed, shape) {
  for (let k = 0; k < 12; k++) { growWorld(seed + k, shape); if (plotTrail()) return { seed: seed + k, shape }; }
  growWorld(20417, 'continent'); plotTrail(); return { seed: 20417, shape: 'continent' };
}
// Which shape a seed takes when nobody says: mostly one big continent, now and then a land wrapped round a sea.
export const shapeOf = seed => hash3(seed, 11, 5) % 5 === 0 ? 'inland' : 'continent';

export const stopCell = k => stops[k].i;
export const milesLeft = i => { const p = home.to(i); return p ? milesOf(p) : 0; };

// The ways on from stop k: up to three legs to nearby stops that bring the far shore closer.
export function waysOn(k, been = []) {
  const key = k + ':' + been.length; if (cache.has(key)) return cache.get(key);
  const here = stopCell(k), rem = trail.rem, r0 = rem[here], skip = new Set(been).add(k);
  let cand = stops.map((s, j) => ({ j, i: s.i })).filter(c => !skip.has(c.j) && rem[c.i] < r0 - 6);
  out.run(here, { limit: 58 });
  if (cand.filter(c => out.cost[c.i] < Infinity).length < 2) out.run(here, { want: [stopCell(trail.end)] });
  cand = cand.filter(c => out.cost[c.i] < Infinity);
  const at = new Map(cand.map(c => [c.i, c.j]));
  const legs = [], seen = new Set();
  for (const c of cand) {
    if (out.cost[c.i] === Infinity) continue;
    let cells = out.to(c.i);
    // A way that runs past another stop goes to that stop.
    let end = c.j;
    for (let n = 1; n < cells.length - 1; n++) {
      let hit = -1; for (let dy = -1; dy <= 1 && hit < 0; dy++) for (let dx = -1; dx <= 1; dx++) { const q = at.get(cells[n] + dy * W + dx); if (q !== undefined && q !== c.j) { hit = q; break; } }
      if (hit >= 0) { end = hit; cells = out.to(stopCell(hit)); break; }
    }
    if (seen.has(end) || !cells || cells.length < 2) continue; seen.add(end);
    const i = stopCell(end), cost = out.cost[i], detour = cost + rem[i] - r0;
    const mi = milesOf(cells); if (mi < 25) { seen.delete(end); if (end !== trail.end) continue; }
    legs.push({ to: end, cells, miles: mi, cost, detour, total: cost + rem[i] });
  }
  legs.sort((a, b) => a.detour - b.detour);
  const pickd = [];
  const apart = (a, b) => { const m = Math.min(a.cells.length, b.cells.length, 14) - 1, set = new Set(a.cells.slice(0, m)); let same = 0; for (const c of b.cells.slice(0, m)) if (set.has(c)) same++; return same / m; };
  for (const l of legs) {
    if (pickd.length >= 3) break;
    if (pickd.length && l.detour > 6 + l.cost * .4) continue;
    if (l.miles > 360 && pickd.length) continue;
    if (pickd.some(o => apart(o, l) > .75)) continue;
    pickd.push(l);
  }
  const res = pickd.map(describe);
  cache.set(key, res); return res;
}

// The way a wagon came, drawn again from the stops it made, in order, and for one that never got to the next of them, which
// that was and how far along the way it stood. Nothing, if there is no such way.
export function retrace(made, on) {
  let at = trail.start; const been = [], path = [stopCell(at)];
  const go = (to, k) => { const l = at !== trail.end && waysOn(at, been).find(l => l.to === to); if (!l || k >= l.cells.length) return false; path.push(...l.cells.slice(1, k === undefined ? k : k + 1)); been.push(at); at = to; return true; };
  return made.every(to => go(to)) && (!on || go(...on)) ? path : null;
}

// What a leg crosses, in the order it comes: rivers, high ground, borders and long stretches of one kind of land.
export function describe(l) {
  const { cells } = l, at = [0]; for (let k = 1; k < cells.length; k++) at.push(at[k - 1] + Math.hypot(xOf(cells[k]) - xOf(cells[k - 1]), yOf(cells[k]) - yOf(cells[k - 1])) * MI);
  const crossings = [], borders = []; let top = 0, topK = 0;
  // A river is crossed where the way leaves one bank for the other; walking along in its valley isn't crossing it.
  // A ferry landing stands on the near bank, so the way on from one starts with its river.
  const landing = stops.some(s => s.sub === 'ferry' && s.i === cells[0]);
  for (let k = landing ? 0 : 1; k < cells.length - 1; k++) {
    if (D.acc[cells[k]] < STREAM) continue;
    let e = k; while (e + 1 < cells.length - 1 && D.acc[cells[e + 1]] >= STREAM) e++;
    let big = k; if (k) for (let q = k; q <= e; q++) if (D.acc[cells[q]] > D.acc[cells[big]]) big = q;
    const c = cells[big];
    if (!crossings.length || at[big] - crossings[crossings.length - 1].at > 22) crossings.push({ k: big, at: at[big], cell: c, flow: D.acc[c], name: riverName(mouthOf(c)).on });
    k = e;
  }
  let own = D.owner[cells[0]], since = 0;
  for (let k = 1; k < cells.length; k++) {
    const e = elevM(cells[k]); if (e > top) { top = e; topK = k; }
    const o = D.owner[cells[k]]; if (o === own) { since = 0; continue; }
    if (++since >= 3) { own = o; since = 0; if (o >= 0 && D.realms[o] && at[k] < at[at.length - 1] - 10) borders.push({ k: k - 2, at: at[k - 2], realm: o }); }
  }
  const land = {}; for (const c of cells) { const b = D.biome[c]; land[b] = (land[b] || 0) + 1; }
  let days = 0; for (let k = 1; k < cells.length; k++) days += (at[k] - at[k - 1]) / speedAt(cells[k], cells[k - 1]);
  return { ...l, at, crossings, borders, top, topAt: at[topK], land, days };
}

// Miles a day at a steady pace over a cell, before weather and the state of the team.
export function speedAt(c, prev = c) {
  const climb = Math.abs(elevM(c) - elevM(prev));
  return 18.5 * GOING[D.biome[c]] * (roadCell[c] ? 1.18 : 1) / (1 + climb / 900) / (elevM(c) > 1500 ? 1.15 : 1);
}
