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
const random = Math.random, { hunt } = await import('../js/hunt.js'), { freshView } = await import('../js/scene.js'), { B } = await import('../js/world.js');
const view = biome => freshView(0, { biome, relief: .5, rough: .5, high: 900, cold: 8, wet: 500 });
// A hunt with one animal in it, standing still, and the same trees every time.
async function hunting(biome, luck = .1) {
  frames = []; timers = []; words = []; heard.length = 0; Math.random = () => luck;
  const h = { c: canvas(), now: null, res: null, shoot: async (x, y, s = .3) => { send(h.c, 'pointerdown', { clientX: x, clientY: y }); await run(s); } };
  hunt({ canvas: h.c, view: view(biome), bullets: 90, sfx, size, stop: q => { h.quit = q; }, hud: s => { h.now = s; } }).then(r => { h.res = r; });
  while (!h.now?.herd.length) await run(.02);
  Math.random = () => .999; [h.beast] = h.now.herd; return h;
}

// In the woods a trunk stops a shot at what is behind it, and says so. It doesn't stop a shot at what is in front of it, or
// one that passes beside it.
{ const S = H / 400, gy = H * .72, trunk = (.08 + .26 + .1 * .12) * W; // the second tree, with luck of .1
  for (const [deep, aside, tree] of [[60, 0, false], [10, 0, true], [10, 7.5, false]]) {
    const q = await hunting(B.TFOREST), a = q.beast; assert.equal(a.name, 'deer'); Object.assign(a, { x: trunk, y: gy + deep * S, v: 0 });
    await q.shoot(trunk + aside * S, a.y - 30 * a.b.s * a.sc * S); const at = `a deer ${deep > 34 ? 'in front of' : 'behind'} a tree, shot ${aside ? 'beside' : 'at'} the trunk`;
    assert.equal(q.now.lb, tree ? 0 : a.b.lb, at); assert.equal(words.includes('Tree'), tree, at); assert.ok(heard.includes('thud'), at);
  } }
Math.random = random;
console.log('the hunt and the raft: all good');
