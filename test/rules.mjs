// The country and the rules, without a browser:  node test/rules.mjs
import './dom-stub.mjs';
import assert from 'node:assert/strict';
const T = await import('../js/trail.js'), G = await import('../js/game.js'), { play } = await import('./bot.mjs');
const names = ['Ada', 'Burl', 'Clementine', 'Dot', 'Ezra'], jobs = ['banker', 'wheelwright', 'doctor', 'surveyor', 'farmer'];

// A trail number has to mean the same country for everybody, for good: shared links, graves and Today's trail depend on
// it. If one of these changes, every trail anybody has sent changes with it.
const KNOWN = [[20417, 'continent', 'Riarmel', 'Corinpia', 1956, 90], [77, 'inland', 'Vailtaeani', 'Redmoor', 1905, 98], [901, 'twin', 'Sku', 'Caelienath', 1772, 95], [5, 'continent', 'Sero', 'Vel', 1856, 101]];
let crossings = 0; const arrived = { sensible: 0, careless: 0 };
for (const [seed, shape, from, to, miles, count] of KNOWN) {
  const f = T.findTrail(seed, shape); assert.deepEqual([f.seed, T.stops[T.trail.start].name, T.stops[T.trail.end].name, Math.round(T.trail.miles), T.stops.length], [seed, from, to, miles, count], `trail ${seed} has changed`);
  // Whatever anybody picks, there is a way on from every stop, and every way gets nearer.
  const seen = new Set([T.trail.start]), queue = [T.trail.start];
  while (queue.length) { const k = queue.pop(); if (k === T.trail.end) continue; const w = G.waysOn(k, []); assert.ok(w.length >= 1 && w.length <= 3, `${T.stops[k].name} on trail ${seed} has ${w.length} ways on`); for (const l of w) { assert.ok(T.trail.rem[T.stopCell(l.to)] < T.trail.rem[T.stopCell(k)], 'a way on that goes back'); assert.ok(l.days > 0 && Number.isFinite(l.miles)); if (!seen.has(l.to)) { seen.add(l.to); queue.push(l.to); } } }
  assert.ok(seen.has(T.trail.end), `trail ${seed} never gets there`);
  for (let n = 0; n < 10; n++) for (const style of ['sensible', 'careless']) {
    const start = G.newGame({ ...f, names, job: jobs[n % 5], month: 3 + n % 5 }); start.rs = seed * 31 + n * 7919; // the same luck every run
    const journal = [], keep = start.log.push; start.log.push = function (line) { journal.push(line.join(' ')); return keep.call(this, line); }; // the save keeps only the last of it
    const g = play(start, style); crossings++;
    for (const q of g.graves) assert.ok(!journal.includes(`${q.day} ${q.n} is well again.`), `${q.n} was well again and died of ${q.cause} on the same day`);
    assert.ok(g.over, 'a crossing that never ended'); if (g.over.there) arrived[style]++;
    for (const k of ['food', 'oxen', 'money', 'bullets', 'clothes', 'wheels', 'axles', 'tongues', 'medicine']) assert.ok(g[k] >= 0 && Number.isFinite(g[k]), `${k} came to ${g[k]}`);
    assert.equal(g.graves.length, g.party.filter(p => !p.alive).length, 'a grave for everyone who died');
    assert.equal(g.over.there, g.party.some(p => p.alive), 'somebody alive means somebody arrived');
    assert.deepEqual(JSON.parse(JSON.stringify(g)).party, g.party, 'the save loses something');
  }
}
assert.ok(arrived.sensible >= 32, `only ${arrived.sensible} of 40 careful crossings arrived`);
assert.ok(arrived.careless <= 30, `${arrived.careless} of 40 careless crossings arrived: too easy`);

// The first outfitter sells everything, wherever a crossing starts (on trails 1000 and 225528 it used to be out of oxen
// and other things), and the usual leaves every trade with money that can be counted.
const WARES = Object.keys(G.LOT);
for (const seed of [1000, 225528, ...Array.from({ length: 28 }, (_, k) => 7000 + k * 8887)]) {
  const f = T.findTrail(seed, T.shapeOf(seed)); assert.deepEqual(WARES.filter(w => !(w in G.shop(G.newGame({ ...f, names, job: 'farmer' })))), [], `the first outfitter on trail ${seed} is out of something`);
  for (const job of jobs) { const g = G.packUsual(G.newGame({ ...f, names, job })); assert.ok(g.oxen >= 4 && g.money >= 0 && Number.isFinite(g.money), `the usual on trail ${seed} left a ${job} with ${g.oxen} oxen and $${g.money}`); }
}
// Further on a stop can be out of something, and what it hasn't got can't be bought or taken back.
{ const g = G.newGame({ ...T.findTrail(1000, 'continent'), names, job: 'banker' }); g.been = [g.at]; g.at = T.stops.findIndex((s, k) => { g.at = k; const p = G.shop(g); return p && !p.oxen; }); g.oxen = 4; const before = JSON.stringify(g);
  assert.equal(G.buy(g, 'oxen'), 0); assert.equal(G.unbuy(g, 'oxen', 0), false); assert.equal(JSON.stringify(g), before, 'buying what is not for sale changed something'); }
// A crossing whose money was lost count of that way gets back what the usual leaves.
const f0 = T.findTrail(225528, 'continent');
{ const g = G.packUsual(G.newGame({ ...f0, names, job: 'farmer' })), left = g.money; g.money = null; assert.equal(G.mend(g).money, left); }

// The board names what killed them: the illness, up to its last day, or hunger once that has been taking more.
{ const cause = (ail, more) => { const g = G.packUsual(G.newGame({ ...f0, names, job: 'banker' })); g.rs = 1; Object.assign(g.party[0], { hp: .1, ail, left: 1, bad: ail === 'typhoid' ? 2 : 1 }); Object.assign(g, more); G.tick(g, { rest: true }); return g.graves[0].cause; };
  assert.equal(cause('typhoid', {}), 'typhoid'); assert.equal(cause('arm', { food: 0, starved: 1 }), 'hunger'); assert.equal(cause('snakebite', { food: 0, starved: 1 }), 'hunger'); assert.equal(cause('arm', { food: 0, starved: 0 }), 'a broken arm'); }

// "Rest three days" is three days' rest where it is chosen: at a stop, or with a river still to cross, the date moves on
// and nothing is owed to the trail; on the trail the wagon stands for three days, as it would for anything else.
{ const ill = (place, k = 0) => { const g = G.packUsual(G.newGame({ ...f0, names, job: 'banker' })); g.rs = k; if (place !== 'stop') G.setOut(g, G.waysOn(g.at, g.been)[0].to); G.sicken(g, g.party[1], 'arm'); g.party[1].bad = .75; G.push(g, 'sick', { who: 'Burl', ail: 'arm' }); return g; };
  const rest = g => G.answer(g, G.answers(g).opts.findIndex(o => o.label === 'Rest three days'));
  let whole = 0; for (let k = 0; k < 40; k++) { const g = ill('stop', k), said = rest(g); assert.equal(g.halt, 0, 'days in camp were owed after a rest at a stop'); if (!g.pend.length) { whole++; assert.deepEqual([g.day, said], [3, 'You rested three days.']); } else assert.ok(g.day >= 1 && g.day <= 3); }
  assert.ok(whole >= 20, `only ${whole} of 40 rests at a stop were left in peace`);
  const g = ill('trail'); rest(g); assert.deepEqual([g.day, g.halt], [0, 3]);
  // A river that was waiting is still there afterwards, and measured again.
  const r = ill('river', 1); r.leg.k = 0; const l = G.legOf(r); if (!l.crossings.length) l.crossings.push({ k: 1, at: 1, cell: l.cells[1], flow: 60, name: 'the River Test' });
  G.push(r, 'river', { k: l.crossings[0].k, said: 'It’s 9.9 feet deep.' }); rest(r); assert.ok(r.day >= 1 && r.halt === 0); assert.equal(r.pend.at(-1).id, 'river'); assert.equal(r.pend.at(-1).d.said, '', 'the river was not measured again'); }
// Somebody who has died isn't still waiting to be asked about.
{ const g = G.newGame({ ...f0, names, job: 'banker' }); G.push(g, 'sick', { who: 'Dot', ail: 'fever' }); G.push(g, 'sick', { who: 'Ada', ail: 'fever' }); G.die(g, g.party[3], 'drowning'); assert.deepEqual(g.pend.map(p => `${p.id} ${p.d.who}`), ['sick Ada', 'death Dot']); }

// Today's trail deals everybody the same luck: the same choices come out the same.
const f = T.findTrail(5, 'continent'), day = () => { const g = play(G.newGame({ ...f, names, job: 'doctor', month: 4, daily: '2026-12-24' })); return [g.day, g.over.there, g.over.score.total, g.log.length]; };
assert.deepEqual(day(), day());
console.log(`rules: ${crossings} crossings, ${arrived.sensible} of 40 careful ones arrived and ${arrived.careless} of 40 careless ones`);
