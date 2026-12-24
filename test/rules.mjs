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
    const g = play(start, style); crossings++;
    assert.ok(g.over, 'a crossing that never ended'); if (g.over.there) arrived[style]++;
    for (const k of ['food', 'oxen', 'money', 'bullets', 'clothes', 'wheels', 'axles', 'tongues', 'medicine']) assert.ok(g[k] >= 0 && Number.isFinite(g[k]), `${k} came to ${g[k]}`);
    assert.equal(g.graves.length, g.party.filter(p => !p.alive).length, 'a grave for everyone who died');
    assert.equal(g.over.there, g.party.some(p => p.alive), 'somebody alive means somebody arrived');
    assert.deepEqual(JSON.parse(JSON.stringify(g)).party, g.party, 'the save loses something');
  }
}
assert.ok(arrived.sensible >= 32, `only ${arrived.sensible} of 40 careful crossings arrived`);
assert.ok(arrived.careless <= 30, `${arrived.careless} of 40 careless crossings arrived: too easy`);

// Today's trail deals everybody the same luck: the same choices come out the same.
const f = T.findTrail(5, 'continent'), day = () => { const g = play(G.newGame({ ...f, names, job: 'doctor', month: 4, daily: '2026-12-24' })); return [g.day, g.over.there, g.over.score.total, g.log.length]; };
assert.deepEqual(day(), day());
console.log(`rules: ${crossings} crossings, ${arrived.sensible} of 40 careful ones arrived and ${arrived.careless} of 40 careless ones`);
