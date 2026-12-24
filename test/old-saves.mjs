// Opens crossings saved by the first version people played:  node test/old-saves.mjs
// old-saves.json has one for every event that can be waiting, for several waiting at once, in camp, at a stop, and both
// endings, just as the page kept them, but for the journal and the path, which are cut short. Somebody's crossing may
// be waiting in their browser on any of these. So an event's id, and what it keeps in `d`, can't change, and a name in
// POSTS (js/trail.js) can only be replaced, never added or taken away: that would move every stop after it.
import './dom-stub.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const T = await import('../js/trail.js'), G = await import('../js/game.js'), { EVENTS } = await import('../js/events.js'), { play } = await import('./bot.mjs');
const saves = Object.entries(JSON.parse(readFileSync(new URL('old-saves.json', import.meta.url)))).sort((a, b) => a[1].seed - b[1].seed);
const copy = o => JSON.parse(JSON.stringify(o)), whole = (at, ...t) => { for (const s of t) assert.doesNotMatch(String(s), /undefined|NaN|\[object/, `${at}: a hole in the text`); };
let grown = '';
for (const [at, s] of saves) {
  const key = s.seed + s.shape; if (key !== grown) { assert.equal(T.findTrail(s.seed, s.shape).seed, s.seed, `${at}: another country`); grown = key; }
  for (const p of s.pend) assert.ok(p.id in EVENTS, `${at}: there is no event called ${p.id} now`);
  assert.deepEqual(G.mend(copy(s)), s, `${at}: opened with something changed`);
  if (s.over) continue;
  // Every answer to what is waiting can be given, and says something whole.
  const first = s.pend[0];
  if (first && !['arrive', 'death'].includes(first.id)) G.answers(copy(s)).opts.forEach((_, k) => {
    const g = copy(s), a = G.answers(g); whole(at, a.title, a.text, ...a.opts.map(o => o.label + (o.hint || '')));
    if (!a.opts[k].off) { const r = G.answer(g, k); if (typeof r === 'string') whole(at, r); }
  });
  assert.ok(play(copy(s), 'careless').over, `${at}: never ended`);
}

// One this version can't follow opens too: an event it doesn't know is dropped, and a party on a way that isn't there
// any more is back at the stop it left. Either way there is a crossing to go on with.
const some = k => copy(saves.find(([at]) => at === k)[1]), grow = s => { T.findTrail(s.seed, s.shape); return s; };
let g = grow(some('waiting-river+sick')); g.pend.unshift({ id: 'an event with another name', d: {} });
assert.deepEqual(G.mend(g).pend.map(p => p.id), ['river', 'sick']);
g = grow(some('waiting-river+sick')); const left = g.at; g.leg.to = left; G.mend(g);
assert.deepEqual([g.leg, g.at, g.halt, g.pend.map(p => p.id)], [null, left, 0, ['sick']]);
assert.ok(play(g, 'careless').over, 'a crossing put back at a stop never ended');
console.log(`old saves: all ${saves.length} open, answer and finish`);
