// The rules the game explains to people, in How it works and on the screens where they choose, each held to what really
// happens:  node test/promises.mjs
// A crossing can still be played to the end with any one of these gone, so the other tests wouldn't notice. Each promise has
// a check of its own, by name, and all of them are tried before it fails.
import './dom-stub.mjs';
import assert from 'node:assert/strict';
const T = await import('../js/trail.js'), G = await import('../js/game.js'), { EVENTS } = await import('../js/events.js'), { D } = await import('../js/world.js');
const names = ['Ada', 'Burl', 'Clementine', 'Dot', 'Ezra'], found = T.findTrail(77, 'inland'), copy = o => JSON.parse(JSON.stringify(o));
const JANUARY = 0, MAY = 120, AUGUST = 212; // the day of the year each begins on

const broken = []; let held = 0;
const promise = (what, check) => { try { check(); held++; } catch (e) { broken.push(`${what}: ${e.message.split('\n')[0]}`); } };

// Five people with six oxen and plenty of food, and the same five a little way out from the first stop.
const party = (job = 'banker', more = {}) => Object.assign(G.newGame({ ...found, names, job }), { rs: 7, oxen: 6, food: 1500, clothes: 5 }, copy(more));
const under = (job, more) => { const g = party(job, more); G.setOut(g, G.waysOn(g.at, g.been)[0].to); return g; };
const everyone = more => ({ party: names.map(name => ({ name, hp: 80, ail: null, left: 0, alive: true, ...more })) });
// What one day does to them on average, over the same 200 days' luck each time: how far they go, and what it adds to their
// health, which is less than nothing when it takes some.
const day = (more, { job, rest = false } = {}) => {
  let miles = 0, health = 0; for (let k = 0; k < 200; k++) { const g = under(job, { ...more, rs: k * 7919 }), was = G.feel(g); G.tick(g, { rest }); miles += g.odo / 200; health += (G.feel(g) - was) / 200; }
  return { miles, health };
};
// Every stop that can be reached, and every river on the ways between them that is small enough to freeze.
const stops = T.stops.map((_, k) => k).filter(k => k !== T.trail.end && T.trail.rem[T.stopCell(k)] < Infinity);
const rivers = stops.flatMap(k => G.waysOn(k, []).flatMap(l => l.crossings)).filter(r => r.flow < 700), depth = (g, r) => G.riverNow(g, r).depth;

promise('the score is multiplied for the trade, from 1 for a banker to 3 for a farmer', () => {
  for (const [job, times] of Object.entries({ banker: 1, wheelwright: 1.5, doctor: 1.5, surveyor: 2, farmer: 3 })) { const s = G.score(party(job)); assert.ok(s.sum > 0); assert.equal(s.total, Math.round(s.sum * times), `a ${job}’s ${s.sum} came to ${s.total}`); }
});
promise('the sick lose half as much health with a doctor', () => {
  const takes = job => day(everyone(), { job }).health - day(everyone({ ail: 'cholera', left: 7, bad: 1 }), { job }).health, [banker, doctor] = [takes('banker'), takes('doctor')];
  assert.ok(banker > 5 && Math.abs(doctor / banker - .5) < .02, `cholera takes ${doctor.toFixed(1)} a day from a doctor’s party, and ${banker.toFixed(1)} from a banker’s`);
});
promise('clothes keep out the cold', () => {
  const [none, five, ten] = [0, 5, 10].map(clothes => day({ ...everyone(), doy: JANUARY, clothes }).health); assert.ok(none < five - .1 && five < ten - .1, `a day in January adds ${none.toFixed(2)} to their health with no clothes, ${five.toFixed(2)} with five sets and ${ten.toFixed(2)} with ten`);
});
promise('clothes are the answer to a hard winter', () => {
  // A day on the road in snow at ten below, for five people with one set of clothes each and with two. One set each and they are
  // finished in about two weeks, and two is a winter they feel and get through.
  const [one, two] = [5, 10].map(clothes => -G.strain(under('banker', { clothes, sky: { t: -10, kind: 'snow' } })).d); assert.ok(one > 6 && one < 9, `it takes ${one.toFixed(1)} a day from people with one set of clothes each`); assert.ok(two > .3 && two < 1, `it takes ${two.toFixed(1)} a day from people with two`);
});
promise('four oxen pull at full speed, and fewer are slower', () => {
  const [one, two, three, four, twelve] = [1, 2, 3, 4, 12].map(oxen => day({ oxen }).miles); assert.equal(four, twelve, 'more than four are faster');
  // As the ways west say: three take a third as long again, two twice as long and one four times.
  for (const [n, miles] of [[1, one], [2, two], [3, three]]) assert.ok(Math.abs(miles / four - n / 4) < .06, `with ${n} the wagon goes ${miles.toFixed(1)} miles a day, and with four ${four.toFixed(1)}`);
});
promise('spring melt raises the rivers', () => {
  const cold = rivers.filter(r => D.temp[r.cell] < 10), warm = rivers.filter(r => D.temp[r.cell] > 15), rise = r => depth(party('banker', { doy: MAY }), r) / depth(party('banker', { doy: AUGUST }), r);
  assert.ok(cold.length > 10 && warm.length > 10); for (const r of cold) assert.ok(rise(r) > 1.2, `${r.name}, in the cold country, is ${rise(r).toFixed(2)} times as deep in May as in August`); for (const r of warm) assert.equal(rise(r), 1, `${r.name}, where there is no snow to melt, rises in May`);
});
promise('rain raises the rivers', () => {
  // Four hundred days of August in camp: what a day of rain does to the depth of a river, and what a dry one does.
  const g = party(), r = rivers[0], sum = { wet: 0, dry: 0 }, n = { wet: 0, dry: 0 };
  for (let k = 0; k < 400; k++) {
    Object.assign(g, { day: 0, doy: AUGUST, food: 1500, pend: [], ...everyone() }); const was = depth(g, r); G.tick(g, { rest: true });
    const kind = { rain: 'wet', storm: 'wet', clear: 'dry', cloud: 'dry' }[g.sky.kind]; if (kind) { sum[kind] += depth(g, r) - was; n[kind]++; }
  }
  const [wet, dry] = [sum.wet / n.wet, sum.dry / n.dry]; assert.ok(n.wet > 20 && n.dry > 20); assert.ok(wet > .05 && dry < 0, `${r.name} changes by ${wet.toFixed(2)} feet on a day of rain, and by ${dry.toFixed(2)} on a dry one`);
});
promise('a high river drops about 3 inches on a dry day beside it, to as low as it gets, and rises if it rains', () => {
  // Two weeks beside a river, begun high after rain or with the melt, a day at a time: waiting, and in a rest that was chosen there.
  const seen = { dry: 0, wet: 0, low: 0 }; let three = 0, tries = 0;
  for (let s = 0; s < 60; s++) { const g = under('banker', { doy: s % 2 ? AUGUST : MAY, wet: .9, rs: s * 7919 }), r = G.legOf(g).crossings[0], flow = r.flow; r.flow = 150; Object.assign(g.leg, { gone: r.at, k: r.k }); let dry = 0; const first = depth(g, r);
    for (let d = 0; d < 14; d++) {
      Object.assign(g, { food: 1500, rest: null, pend: [{ id: 'river', d: { k: r.k } }], ...everyone() }); const was = G.riverNow(g, r), a = G.answers(g), wait = a.opts.find(o => o.label === 'Wait a day'); if (was.ice) break;
      assert.match(a.text, was.high ? /deep at the middle, running high\./ : /deep at the middle, about as low as it gets\./); assert.match(wait.hint, was.high ? /^Drops about 3 inches if it’s dry, rises if it rains$/ : /^It won’t drop much more, and rises if it rains$/);
      if (d % 3) G.answer(g, a.opts.indexOf(wait)); else { G.makeCamp(g, 1); G.tick(g); } const now = G.riverNow(g, r), fell = was.depth - now.depth; if (now.ice) break;
      const at = `${was.depth.toFixed(2)} feet and ${now.depth.toFixed(2)} after a day of ${g.sky.kind}, usually ${now.usual.toFixed(2)}`;
      if (['rain', 'storm'].includes(g.sky.kind)) { seen.wet++; dry = -99; assert.ok(fell < .001, at); } else if (['clear', 'cloud', 'fog', 'dust'].includes(g.sky.kind)) { seen.dry++; if (was.high) assert.ok(Math.abs(fell - Math.min(.25, was.depth - now.usual)) < .02 || (now.full < was.depth - .25 && fell > .25), at); else { seen.low++; assert.ok(fell > -.001 && fell < .2, at); } if (++dry === 3) { tries++; three += first - now.depth; } }
      if (!G.answers(g).title.match(/ill|hurt/) && d % 3) assert.match(G.answers(g).text, now.high ? /running high\.$/ : /about as low as it gets\.$/);
    } r.flow = flow; }
  assert.ok(seen.dry > 100 && seen.wet > 100 && seen.low > 40 && tries > 10, JSON.stringify([seen, tries])); assert.ok(Math.abs(three / tries - .75) < .06, `three dry days took ${(three / tries).toFixed(2)} feet off it`);
  { const g = under('banker', { wet: .9 }), r = G.legOf(g).crossings[0], was = depth(g, r); g.sky.kind = 'clear'; assert.equal(depth(party('banker', { wet: .9 }), r), was, 'a river nobody has waited at has dropped'); }
});
promise('a long frost freezes the rivers', () => {
  const at = stops.reduce((a, b) => D.temp[T.stopCell(a)] < D.temp[T.stopCell(b)] ? a : b), frozen = (doy, days) => { const g = party('banker', { at, doy }); for (let k = 0; k < days; k++) { Object.assign(g, { food: 1500, pend: [], ...everyone() }); G.tick(g, { rest: true }); } return rivers.filter(r => G.riverNow(g, r).ice).length; };
  assert.equal(frozen(JANUARY, 1), 0, 'one cold day froze them'); assert.equal(frozen(JANUARY, 30), rivers.length, 'thirty days of January in the mountains left some of them running'); assert.equal(frozen(AUGUST, 30), 0, 'they froze in August');
});
promise('the boards you left are met again on the same trail', () => {
  const l = G.waysOn(T.trail.start, [])[0], c = l.cells[l.cells.length >> 1], g = Object.assign(party(), { marks: [{ n: 'Ottoline', c, e: 'Said it was only a stream', mine: 1 }] }); G.setOut(g, l.to); const met = [];
  for (let k = 0; k < 90 && g.leg; k++) { // nothing but the road, the rivers and what is beside them
    Object.assign(g, { oxen: 8, ox: 100, food: 1500, halt: 0, lastEv: g.day, ...everyone() }); G.tick(g);
    for (const p of g.pend) if (p.id === 'river') g.leg.over.push(p.d.k); else if (p.id === 'grave') met.push(G.answers({ ...g, pend: [p] }).text); g.pend = [];
  }
  assert.equal(met.length, 1, `it was met ${met.length} times`); assert.match(met[0], /You put the board here yourself/);
});
promise('a surveyor never gets lost', () => {
  const lost = job => stops.filter(at => ['clear', 'fog'].some(kind => EVENTS.lost.w(G.ctx(party(job, { at, sky: { t: 12, kind } }))) > 0)).length; assert.ok(lost('banker') > 0, 'nobody gets lost'); assert.equal(lost('surveyor'), 0, `there are ${lost('surveyor')} stops where a surveyor can`);
});
promise('rest brings health back', () => {
  const low = everyone({ hp: 40 }), [road, camp] = [false, true].map(rest => day(low, { rest }).health); assert.ok(camp > 2 && camp > road + 1.5, `a day adds ${camp.toFixed(1)} in camp and ${road.toFixed(1)} on the road`);
});

assert.deepEqual(broken, [], 'the game says these, and they aren’t so');
console.log(`promises: all ${held} hold`);
