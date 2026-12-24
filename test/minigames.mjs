// The hunt and the raft on a stub canvas, with a clock of their own, so half a minute goes by in no time:
// node test/minigames.mjs
import './dom-stub.mjs';
import assert from 'node:assert/strict';
let clock = 0, frames = [], timers = [], words = [], calls = 0; const heard = [];
performance.now = () => clock; globalThis.requestAnimationFrame = f => { frames.push(f); }; globalThis.setTimeout = (f, ms) => { timers.push([clock + ms, f]); };
const listeners = () => { const on = {}; return { on, addEventListener: (t, f) => { (on[t] ||= new Set()).add(f); }, removeEventListener: (t, f) => { on[t]?.delete(f); } }; };
const send = (to, type, more = {}) => { for (const f of [...(to.on[type] || [])]) f({ type, preventDefault() {}, ...more }); };
const win = listeners(), doc = listeners(); Object.assign(globalThis, win); Object.assign(document, doc);
// The canvas remembers the words written on it and the last place the pen was moved to near the wagon.
const W = 390, H = 433, near = { x: 0, y: 0 };
const pen = new Proxy({ measureText: s => ({ width: s.length * 9 }), fillText: s => { words.push(s); }, translate: (x, y) => { if (Math.abs(x - near.x) < 4) near.y = y; } }, { get: (t, k) => { calls++; return k in t ? t[k] : () => {}; }, set: () => true });
const canvas = () => ({ ...listeners(), getContext: () => pen, getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }) });
const sfx = new Proxy({}, { get: (_, k) => () => { heard.push(k); } }), size = () => ({ w: W, h: H });
// Goes on for so many seconds, a sixtieth at a time.
const run = async s => { for (const end = clock + s * 1000; clock < end;) { clock += 1000 / 60; const now = frames; frames = []; for (const f of now) f(clock); const due = timers.filter(t => t[0] <= clock); timers = timers.filter(t => t[0] > clock); for (const t of due) t[1](); await null; } };
const random = Math.random, { hunt } = await import('../js/hunt.js'), { raft } = await import('../js/raft.js'), { freshView } = await import('../js/scene.js'), { B } = await import('../js/world.js');
const view = biome => freshView(0, { biome, relief: .5, rough: .5, high: 900, cold: 8, wet: 500 });
// Whatever an earlier check left in the middle of is over, and so is its listening.
const afresh = () => { for (const q of [win, doc]) for (const f of Object.values(q.on)) f.clear(); };
// A hunt with one animal in it, standing still, and the same trees every time.
async function hunting(biome, luck = .1) {
  afresh(); frames = []; timers = []; words = []; heard.length = 0; Math.random = () => luck;
  const h = { c: canvas(), now: null, res: null, shoot: async (x, y, s = .3) => { send(h.c, 'pointerdown', { clientX: x, clientY: y }); await run(s); } };
  hunt({ canvas: h.c, view: view(biome), bullets: 90, sfx, size, stop: q => { h.quit = q; }, hud: s => { h.now = s; } }).then(r => { h.res = r; });
  while (!h.now?.herd.length) await run(.02);
  Math.random = () => .999; [h.beast] = h.now.herd; return h;
}

// In the woods a trunk stops a shot at what is behind it, and says so. It doesn't stop a shot at what is in front of it, or
// one that passes beside it.
{ const S = H / 400, gy = H * .72, trunk = (.08 + .26 + .1 * .12) * W; // the second tree, with luck of .1
  for (const [deep, aside, tree] of [[60, 0, false], [44, 0, false], [10, 0, true], [10, 7.5, false]]) {
    const q = await hunting(B.TFOREST), a = q.beast; assert.equal(a.name, 'deer'); Object.assign(a, { x: trunk, y: gy + deep * S, v: 0 });
    await q.shoot(trunk + aside * S, a.y - 30 * a.b.s * a.sc * S); const at = `a deer ${deep > 34 ? 'in front of' : 'behind'} a tree, shot ${aside ? 'beside' : 'at'} the trunk`;
    assert.equal(q.now.lb, tree ? 0 : a.b.lb, at); assert.equal(words.includes('Tree'), tree, at); assert.ok(heard.includes('thud'), at);
  } }

// A raft with nothing much coming down the river, and how far down the picture it is, from 0 to 1.
async function afloat(depth = 3, luck = .999) {
  afresh(); frames = []; timers = []; heard.length = 0; near.x = W * .7; Math.random = () => luck;
  const r = { c: canvas(), now: null, res: null, get y() { return near.y / H; } }; raft({ canvas: r.c, view: view(B.GRASS), depth, sfx, size, hud: s => { r.now = s; } }).then(q => { r.res = q; }); await run(.3); return r;
}

// The raft stays about where it was when the key was let go, instead of sliding on to the bank. A key held when the window
// loses the focus, or the page is put away, has been let go. Capitals steer too, and nothing is left listening afterwards.
for (const [key, how, stop] of [['ArrowDown', 'let go', () => send(win, 'keyup', { key: 'ArrowDown' })], ['ArrowUp', 'let go', () => send(win, 'keyup', { key: 'ArrowUp' })], ['S', 'with Caps Lock on', () => send(win, 'keyup', { key: 'S' })], ['w', 'in another window', () => send(win, 'blur')], ['s', 'on another page', () => send(doc, 'visibilitychange')]]) {
  const r = await afloat(); assert.ok(Math.abs(r.y - .5) < .02); send(win, 'keydown', { key }); await run(.5); const from = r.y; assert.ok(Math.abs(from - .5) > .08, `${key} doesn’t steer`);
  stop(); for (let k = 0; k < 20; k++) { await run(.1); assert.ok(Math.abs(r.y - from) < .12, `${key} ${how}: the raft went on from ${from.toFixed(2)} to ${r.y.toFixed(2)}`); }
  while (!r.res) await run(.5); assert.equal([win, doc, r.c].flatMap(q => Object.values(q.on)).reduce((n, q) => n + q.size, 0), 0, 'the raft is still listening');
}
// A rock that the far bank has reached is under the land, and doesn't knock against the wagon as it comes ashore.
for (const [ashore, hits] of [[60, 0], [30, 1]]) {
  let junk; const { push } = Array.prototype; Array.prototype.push = function (...a) { if (a[0] && 'log' in a[0]) junk = this; return push.apply(this, a); };
  const r = await afloat(), S = W / 560; while (!junk) await run(.1); Array.prototype.push = push; while (r.now.go < .996) { junk.length = 0; await run(1 / 60); }
  assert.equal(r.now.hits, 0); junk.length = 0; junk.push({ log: false, x: W * .7 - ashore * S, y: r.y * H, r: 30 * S, a: 0, s: 5, vy: 0 }); await run(.05); assert.equal(r.now.hits, hits, `a rock ${ashore > 45 ? 'on the land' : 'still in the water'}: ${r.now.hits} knocks`);
  while (!r.res) await run(.5);
}

// Once the result is up nothing more of the hunt or the raft is drawn, or asked for: the picture is the trail's again. The
// weight of a last kill is left up long enough to read first.
const still = async (what, h) => { const had = calls; await run(1.5); assert.equal(calls - had, 0, `${what} was still being drawn under the result`); assert.equal(frames.length, 0, `${what} still wants frames`); };
{ const r = await afloat(); while (!r.res) await run(1 / 60); await still('the raft'); }
for (const [kill, least, most] of [[false, .5, .55], [true, .9, .95]]) {
  const q = await hunting(B.GRASS), S = H / 400; Object.assign(q.beast, { x: W / 2, y: H * .72 + 40 * S, v: 0, hp: 1 }); const z = q.beast.b.s * q.beast.sc * S;
  if (kill) { await q.shoot(W / 2, q.beast.y - 30 * z, .2); assert.ok(q.now.lb); } else await run(.2);
  q.quit(); const from = clock; while (!q.res) await run(1 / 60); const took = (clock - from) / 1000; assert.ok(took >= least && took <= most, `the result came ${took.toFixed(2)} s after ${kill ? 'a kill' : 'heading back'}`); assert.equal(q.res.lb > 0, kill);
  await still('the hunt');
}

// A tap while the rifle is loading is heard, and isn't a shot. A shot that goes by close behind an animal says so, but not one
// that goes ahead of it, and not time after time. And the hunt knows how long there has been nothing about.
{ const q = await hunting(B.GRASS), a = q.beast, S = H / 400, z = a.b.s * a.sc * S, rx = Math.max(17, 36 * z), aside = async u => { q.now.herd.splice(0, 99, a); Object.assign(a, { x: W / 2, y: H * .72 + 40 * S, v: 0 }); words.length = 0; await q.shoot(a.x - u * rx * a.dir, a.y - (a.b.fly ? 0 : 30 * z), 1.4); return words.includes('Behind it'); };
  assert.equal(await aside(-2), false, 'a shot ahead of it was behind it'); assert.equal(await aside(4), false, 'a shot nowhere near it was behind it'); assert.equal(await aside(2), true); assert.equal(await aside(2), false, 'it says so every time'); await aside(2); await aside(2); assert.equal(await aside(2), true);
  const left = q.now.bullets; heard.length = 0; await q.shoot(20, 20, .3); await q.shoot(20, 20, .1); assert.deepEqual([left - q.now.bullets, heard], [1, ['shot', 'click']]);
  assert.equal(q.now.empty, 0); const from = clock; for (let k = 0; k < 30; k++) { q.now.herd.length = 0; await run(.1); } const s = (clock - from) / 1000; assert.ok(Math.abs(q.now.empty - s) < .1, `nothing about for ${s} s, and it counts ${q.now.empty}`); }
// From the keyboard. The arrow keys bring up a ring in the middle of the ground and move it while they are held, and Space or
// Enter is one shot at it, however long it is held, unless it's for a button. The first press only brings the ring up. A tap
// puts it away. Escape heads back, and then nothing is listening.
{ const q = await hunting(B.GRASS), S = H / 400, tapKey = async (key, more) => { send(win, 'keydown', { key, ...more }); send(win, 'keyup', { key }); await run(1 / 30); }, shots = () => 90 - q.now.bullets, ears = () => [win, doc, q.c].flatMap(q => Object.values(q.on)).reduce((n, q) => n + q.size, 0);
  assert.equal(q.now.ring.on, false); await tapKey(' '); assert.deepEqual([q.now.ring.on, q.now.ring.x, q.now.ring.y, shots()], [true, W / 2, H * .74, 0]);
  await tapKey('ArrowLeft'); const step = W / 2 - q.now.ring.x; assert.ok(step > 3 * S && step < 14 * S, `a touch of a key moved it ${step.toFixed(1)}`);
  send(win, 'keydown', { key: 'ArrowRight' }); send(win, 'keydown', { key: 'ArrowUp' }); await run(.5); const { x, y } = q.now.ring; assert.ok(x > W / 2 + 60 * S && y < H * .74 - 60 * S, 'two keys together don’t move it aslant'); send(win, 'blur'); await run(.3); assert.deepEqual([q.now.ring.x, q.now.ring.y], [x, y], 'a key let go in another window went on moving it');
  for (const key of ['ArrowLeft', 'ArrowDown']) send(win, 'keydown', { key }); await run(2.5); for (const key of ['ArrowLeft', 'ArrowDown']) send(win, 'keyup', { key }); assert.deepEqual([q.now.ring.x, q.now.ring.y], [0, H], 'it left the picture');
  Object.assign(q.beast, { x: 60 * S, y: H * .72 + 40 * S, v: 0, hp: 1 }); const z = q.beast.b.s * q.beast.sc * S; Object.assign(q.now.ring, { x: q.beast.x, y: q.beast.y - 30 * z });
  for (let k = 0; k < 20; k++) { send(win, 'keydown', { key: ' ', repeat: k > 0 }); await run(.06); } send(win, 'keyup', { key: ' ' }); assert.equal(shots(), 1, 'Space held down should be one shot'); assert.ok(q.now.lb > 0, 'the shot didn’t go where the ring was');
  await tapKey(' ', { target: { closest: () => true } }); assert.equal(shots(), 1, 'a press of Head back was a shot'); await tapKey('Enter'); assert.equal(shots(), 2); await run(.7); await q.shoot(20, 20, .7); assert.deepEqual([shots(), q.now.ring.on], [3, false]);
  await tapKey('ArrowLeft'); await tapKey('Escape'); assert.equal(ears(), 0, 'the hunt is still listening'); await tapKey(' '); while (!q.res) await run(.1); assert.equal(q.res.shots, 3); await still('the hunt'); }
Math.random = random;
console.log('the hunt and the raft: all good');
