// The country and the rules, without a browser:  node test/rules.mjs
import './dom-stub.mjs';
import assert from 'node:assert/strict';
const T = await import('../js/trail.js'), G = await import('../js/game.js'), { play } = await import('./bot.mjs');
const names = ['Ada', 'Burl', 'Clementine', 'Dot', 'Ezra'], jobs = ['banker', 'wheelwright', 'doctor', 'surveyor', 'farmer'];

// A trail number has to mean the same country for everybody, for good: shared links, graves and Today's trail depend on
// it. If one of these changes, every trail anybody has sent changes with it.
const KNOWN = [[20417, 'continent', 'Riarmel', 'Corinpia', 1956, 90], [77, 'inland', 'Vailtaeani', 'Redmoor', 1905, 98], [901, 'twin', 'Sku', 'Caelienath', 1772, 95], [5, 'continent', 'Sero', 'Vel', 1856, 101]];
let crossings = 0, longest = 0; const arrived = { sensible: 0, careless: 0 };
for (const [seed, shape, from, to, miles, count] of KNOWN) {
  const f = T.findTrail(seed, shape); assert.deepEqual([f.seed, T.stops[T.trail.start].name, T.stops[T.trail.end].name, Math.round(T.trail.miles), T.stops.length], [seed, from, to, miles, count], `trail ${seed} has changed`);
  // Whatever anybody picks, there is a way on from every stop, and every way gets nearer.
  const seen = new Set([T.trail.start]), queue = [T.trail.start];
  while (queue.length) { const k = queue.pop(); if (k === T.trail.end) continue; const w = G.waysOn(k, []); assert.ok(w.length >= 1 && w.length <= 3, `${T.stops[k].name} on trail ${seed} has ${w.length} ways on`); for (const l of w) { assert.ok(T.trail.rem[T.stopCell(l.to)] < T.trail.rem[T.stopCell(k)], 'a way on that goes back'); assert.ok(l.days > 0 && Number.isFinite(l.miles)); if (!seen.has(l.to)) { seen.add(l.to); queue.push(l.to); } } }
  assert.ok(seen.has(T.trail.end), `trail ${seed} never gets there`);
  for (let n = 0; n < 10; n++) for (const style of ['sensible', 'careless']) {
    const start = G.newGame({ ...f, names, job: jobs[n % 5], month: 3 + n % 5 }); start.rs = seed * 31 + n * 7919; // the same luck every run
    const g = play(start, style), journal = g.log.map(line => line.join(' ')); crossings++; longest = Math.max(longest, journal.length);
    assert.ok(journal[0].startsWith(`0 Left ${from} for `), `the journal begins “${journal[0]}”`); // it is read at the end, from the first day
    for (const q of g.graves) assert.ok(!journal.includes(`${q.day} ${q.n} is well again.`), `${q.n} was well again and died of ${q.cause} on the same day`);
    assert.ok(g.over, 'a crossing that never ended'); if (g.over.there) arrived[style]++;
    for (const k of ['food', 'oxen', 'money', 'bullets', 'clothes', 'wheels', 'axles', 'tongues', 'medicine']) assert.ok(g[k] >= 0 && Number.isFinite(g[k]), `${k} came to ${g[k]}`);
    assert.equal(g.graves.length, g.party.filter(p => !p.alive).length, 'a grave for everyone who died');
    assert.equal(g.over.there, g.party.some(p => p.alive), 'somebody alive means somebody arrived');
    assert.deepEqual(JSON.parse(JSON.stringify(g)).party, g.party, 'the save loses something');
  }
}
assert.ok(longest > 80, 'no crossing here is long enough to have lost its beginning');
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
  let whole = 0; for (let k = 0; k < 40; k++) { const g = ill('stop', k), said = rest(g); assert.equal(g.halt, 0, 'days in camp were owed after a rest at a stop'); if (!g.pend.length) { whole++; assert.equal(g.day, 3); assert.match(said, /^You rested three days\b/); } else assert.ok(g.day >= 1 && g.day <= 3); }
  assert.ok(whole >= 20, `only ${whole} of 40 rests at a stop were left in peace`);
  const g = ill('trail'); rest(g); assert.deepEqual([g.day, g.halt], [0, 3]);
  // A river that was waiting is still there afterwards, and measured again.
  const r = ill('river', 1); r.leg.k = 0; const l = G.legOf(r); if (!l.crossings.length) l.crossings.push({ k: 1, at: 1, cell: l.cells[1], flow: 60, name: 'the River Test' });
  G.push(r, 'river', { k: l.crossings[0].k, said: 'It’s 9.9 feet deep.' }); rest(r); assert.ok(r.day >= 1 && r.halt === 0); assert.equal(r.pend.at(-1).id, 'river'); assert.equal(r.pend.at(-1).d.said, '', 'the river was not measured again'); }
// A rest is in the crossing, a day at a time, so the page can close on any of them, and a river that was waiting is there
// afterwards. Broken early, at a stop, on the trail or at a river, nothing of it is left to come back later.
{ const copy = o => JSON.parse(JSON.stringify(o)), camped = (place, n, rs) => { const g = Object.assign(G.packUsual(G.newGame({ ...f0, names, job: 'banker' })), { rs: rs * 7919 }); if (place !== 'stop') G.setOut(g, G.waysOn(g.at, g.been)[0].to); if (place === 'river') { const l = G.legOf(g); g.leg.k = 0; if (!l.crossings.length) l.crossings.push({ k: 1, at: 1, cell: l.cells[1], flow: 60, name: 'the River Test' }); G.push(g, 'river', { k: l.crossings[0].k, said: 'It’s 9.9 feet deep.' }); } G.makeCamp(g, n); return g; };
  for (const place of ['stop', 'trail', 'river']) for (const early of [0, 2]) { let g; for (let k = 0; !g || g.party.some(p => p.ail); k++) { g = camped(place, 6, k); assert.deepEqual([g.day, g.halt, g.pend.length], [0, 0, 0]); for (let d = 0; g.rest && !g.pend.length && g.day !== early; d++) { if (d % 2) g = copy(g); G.tick(g); } if (!early && !g.party.some(p => p.ail)) while (g.rest) G.tick(g); } if (early) G.breakCamp(g);
    assert.deepEqual([g.day, g.halt, g.odo, g.rest, g.pend.map(p => [p.id, p.d.said])], [early || 6, 0, 0, null, place === 'river' ? [['river', '']] : []], `${early} days at the ${place}`); if (place === 'trail') { G.tick(g); assert.ok(g.odo > 0, 'days of a rest came back after it was over'); } }
  // Somebody falls ill in it. In camp nobody keeps going, and three days are only offered when that is longer, and aren't added on.
  const g = camped('trail', 6, 0), ill = left => { g.rest.left = left; g.pend = []; Object.assign(g.party[1], { ail: 'fever', left: 7, bad: .8 }); g.medicine = 0; G.push(g, 'sick', { who: 'Burl', ail: 'fever' }); return G.answers(g).opts.map(o => `${o.label}: ${o.hint}`); };
  assert.deepEqual(ill(5), ['Stay in camp: Five more days of rest']); assert.equal(G.answer(g, 0), ''); assert.equal(g.rest.left, 5); assert.deepEqual(ill(1), ['Rest three days: Burl weakens more slowly', 'Stay in camp: One more day of rest']); assert.match(G.answer(g, 0), /^You made camp for three days\b/); assert.deepEqual([g.rest.left, g.halt], [3, 0]);
  // When the food runs out there is nothing left to rest on.
  { const g = camped('river', 6, 0); g.food = 20; while (g.rest && !g.pend.length) G.tick(g); assert.deepEqual([g.rest, g.halt, g.pend.map(p => p.id).filter(id => id !== 'sick')], [null, 0, ['hungry', 'river']]); } }
// Somebody very badly ill is offered a rest until it's over, with its days, whether they will probably live, and whether the
// food lasts that long. It is a rest like any other, seen out where it is chosen, with a river that was waiting there afterwards.
// Anything milder gets three days.
{ const copy = o => JSON.parse(JSON.stringify(o)), very = (place, k = 0, { ail = 'typhoid', bad = 2, hp = 80, ...more } = {}) => { const g = Object.assign(G.packUsual(G.newGame({ ...f0, names, job: 'banker' })), { clothes: 10 }, more, { rs: k * 7919 }); if (place !== 'stop') G.setOut(g, G.waysOn(g.at, g.been)[0].to); if (place === 'river') { const l = G.legOf(g); g.leg.k = 0; if (!l.crossings.length) l.crossings.push({ k: 1, at: 1, cell: l.cells[1], flow: 60, name: 'the River Test' }); } G.sicken(g, g.party[1], ail); Object.assign(g.party[1], { bad, hp }); G.push(g, 'sick', { who: 'Burl', ail }); if (place === 'river') G.push(g, 'river', { k: G.legOf(g).crossings[0].k, said: 'It’s 9.9 feet deep.' }); return g; };
  const offers = g => G.answers(g).opts.map(o => `${o.label}: ${o.hint}`), take = (g, label) => G.answer(g, G.answers(g).opts.findIndex(o => o.label === label)), LONG = 'Rest until it’s over';
  assert.deepEqual(offers(very('trail', 0, { medicine: 0 })), [`${LONG}: 11 days. Burl will probably live`, 'Keep going: No time lost. Hardest on Burl']); assert.equal(offers(very('trail'))[1], `${LONG}: 11 days. Burl will probably live`);
  assert.equal(offers(very('trail', 0, { medicine: 0, ail: 'snakebite', bad: 4 }))[0], `${LONG}: Five days. Burl will probably die even so`); assert.equal(offers(very('trail', 0, { medicine: 0, food: 62 }))[0], `${LONG}: 11 days, but only four days’ food. Burl will probably die even so`); assert.equal(offers(very('trail', 0, { medicine: 0, food: 0 }))[0], `${LONG}: 11 days, and no food. Burl will probably die even so`);
  assert.equal(offers(very('trail', 0, { medicine: 0, bad: 1.2 }))[0], 'Rest three days: Burl weakens more slowly');
  let whole = 0; for (const place of ['stop', 'trail', 'river']) for (let k = 0; k < 40; k++) { let g = very(place, k), odo = g.odo; assert.deepEqual(take(g, LONG).play, 'camp'); assert.deepEqual([g.day, g.halt, g.rest.left, g.pend.length], [0, 0, 11, 0]); assert.deepEqual(g.log.at(-1).slice(1, 3), ['You made camp, to rest until it’s over.', 'Burl is ill']);
    for (let d = 0; g.rest && !g.pend.length; d++) { if (d % 2) g = copy(g); G.tick(g); } if (g.rest || g.over || g.pend[0]?.id === 'sick') continue; // something broke in
    whole++; assert.ok(!g.log.some(e => /broke camp/.test(e[1]))); assert.deepEqual([g.day, g.halt, g.odo, g.party[1].ail, g.party[1].alive], [11, 0, odo, null, true], `at the ${place}`); assert.deepEqual(g.pend.map(p => [p.id, p.d.said]), place === 'river' ? [['river', '']] : []); }
  assert.ok(whole > 30, `only ${whole} long rests were left in peace`);
  // Broken before then, by hand or because the food ran out, it says so in the journal, and running out says so on the screen.
  for (const [ail, still] of [['typhoid', 'ill'], ['leg', 'hurt']]) { const g = very('stop', 0, { medicine: 0, ail, bad: 3 }); take(g, LONG); G.breakCamp(g); assert.equal(g.log.at(-1)[1], `You broke camp early, with Burl still ${still}.`); }
  { const g = very('trail', 0, { medicine: 0, food: 62 }); take(g, LONG); while (g.rest) { g.pend = []; G.tick(g); } const k = g.pend.findIndex(p => p.id === 'hungry'); assert.ok(k >= 0 && g.day === 5); g.pend = g.pend.slice(k); assert.match(G.answers(g).text, /the good barrel\. You had to break camp\. Healthy people last/); assert.ok(g.log.some(e => e[1] === 'You broke camp early, with Burl still ill.')); g.pend = [{ id: 'hungry', d: {} }]; assert.doesNotMatch(G.answers(g).text, /camp/); }
  { const g = very('stop', 0); g.pend = []; G.makeCamp(g, 6); G.breakCamp(g); assert.ok(!g.log.some(e => /broke camp/.test(e[1])), 'an ordinary rest isn’t in the journal, so breaking it isn’t'); }
  // Somebody else falls ill in it. The longest rest is the one that counts, and they aren't added up.
  const g = very('trail', 0, { medicine: 0 }), other = (ail, bad, left) => { Object.assign(g.party[2], { ail, bad, left, hp: 90, dosed: false }); G.push(g, 'sick', { who: 'Clementine', ail }); return offers(g); }; take(g, LONG);
  assert.deepEqual(other('fever', .8, 7), ['Stay in camp: 11 more days of rest']); assert.equal(take(g, 'Stay in camp'), ''); assert.equal(g.rest.left, 11); assert.deepEqual(other('leg', 3, 20), [`${LONG}: 20 days. Clementine will probably live`, 'Stay in camp: 11 more days of rest']); take(g, LONG); assert.deepEqual([g.rest.left, g.halt], [20, 0]);
  g.rest.left = 2; assert.deepEqual(other('fever', .8, 7), ['Rest three days: Clementine weakens more slowly', 'Stay in camp: Two more days of rest']); take(g, 'Rest three days'); assert.deepEqual([g.rest.left, g.halt], [3, 0]);
  // If whoever it is for dies in it, there is nothing left to rest for, unless somebody else is as ill. The river is there after the burial.
  for (const also of [false, true]) { const g = very('river', 0, { medicine: 0, ail: 'cholera', bad: 5, hp: 12 }); take(g, LONG); if (also) Object.assign(g.party[3], { ail: 'typhoid', left: 9, bad: 3, hp: 90 }); while (g.party[1].alive) { g.pend = []; G.tick(g); } assert.equal(!!g.rest, also); if (!also) assert.deepEqual([g.halt, ...g.pend.map(p => p.id).filter(id => id !== 'sick')], [0, 'death', 'river']); }
  // And what it says will probably happen does, nearly always.
  const came = { live: [0, 0], 'die even so': [0, 0] }; for (let s = 0; s < 600; s++) { const g = very('trail', s, { medicine: 0, food: 2000, hp: 40 + s % 60, ail: Object.keys(G.AILMENTS)[s % 12], bad: 1 + s % 37 / 10 }), p = g.party[1], says = / probably (.*)$/.exec(offers(g)[0])?.[1]; if (!says) continue; take(g, LONG); while (p.alive && p.ail) { g.pend = g.pend.filter(p => p.id === 'death'); if (!p.alive) break; G.tick(g); } came[says][0]++; came[says][1] += p.alive; }
  assert.ok(came.live[0] > 80 && came.live[1] / came.live[0] > .93, `${came.live[1]} of ${came.live[0]} lived who probably would`); assert.ok(came['die even so'][0] > 80 && came['die even so'][1] / came['die even so'][0] < .07, `${came['die even so'][1]} of ${came['die even so'][0]} lived who probably wouldn’t`); }
// A day's asking at a stop brings one person with one offer: food for a thing that can be spared, or a thing for food that can,
// and always a worse price than a shop's, so that nobody gets rich or fed by asking every day. It comes before anybody who
// fell ill is asked about, and after anybody who died is buried.
{ const each = k => k === 'food' ? G.PRICES.food : G.PRICES[k] / G.LOT[k], worth = g => ['food', 'oxen', 'clothes', 'medicine', 'wheels', 'axles', 'tongues'].reduce((n, k) => n + g[k] * each(k), g.money), at = {}, broke = { money: 0, food: 150 }; let trades = 0, fed = 0, ill = 0;
  for (let s = 0; s < 1500; s++) { const g = Object.assign(G.packUsual(G.newGame({ ...f0, names, job: jobs[s % 5] })), s % 2 ? broke : {}, s % 3 ? {} : { oxen: 3 + s % 5 }, { rs: s * 7919 }), can = G.spare(g); if (!can.food && !can.things.length) continue; G.askAround(g); assert.deepEqual([g.day, g.halt], [1, 0]); assert.equal(g.pend[0].id, 'trade'); ill += g.pend.length > 1;
    const { want, n, give, m, who } = g.pend[0].d, a = G.answers(g), was = { ...g }; assert.ok(who && a.opts[0].label === 'Trade' && !a.opts[0].off, a.text); assert.ok((want === 'food') !== (give === 'food'), `${want} for ${give}`); const rate = m * each(give) / (n * each(want)); assert.ok(rate > .55 && rate < .86, `${a.text} is worth ${rate.toFixed(2)} of it`);
    assert.match(a.text, /^You asked around all day\. A [a-z ]+ wants (\d+ lb of your food|one of your [a-z ]+|your only [a-z ]+)\. S?[Hh]e’ll give you (\d+ lb of food|an? [a-z ]+) for it\.$/); assert.ok(want === 'food' ? g.food - n >= G.dailyFood(g) * 13 : g[want] > { oxen: 6, clothes: 5 }[want] || !(want in { oxen: 1, clothes: 1 }), a.text); at[give] = (at[give] || 0) + 1;
    if (s % 2) { trades++; fed += give === 'food'; } const rich = worth(g), said = G.answer(g, 0); assert.equal(g[want], was[want] - n); assert.equal(g[give], was[give] + m); assert.ok(worth(g) < rich, said); assert.match(said, /^You traded .* for .*\. /); assert.equal(g.log.at(-1)[1], said); assert.ok(!g.pend.some(p => p.id === 'trade')); }
  assert.equal(Object.keys(at).length, 7, `they only ever give ${Object.keys(at)}`); assert.ok(trades > 200 && fed / trades > .6, `with food for ten days, ${fed} of ${trades} gave food`); assert.ok(ill > 5);
  const g = Object.assign(G.newGame({ ...f0, names, job: 'farmer' }), { oxen: 4, food: 150, clothes: 5, bullets: 200, money: 40 }); assert.deepEqual(G.spare(g), { food: 0, things: [] }); assert.equal(G.anOffer(g), null); G.askAround(g); assert.deepEqual([G.answers(g).title, G.answers(g).opts.map(o => o.label)], ['No trade', ['Go on']]); assert.equal(G.answer(g, 0), ''); assert.ok(!g.pend.some(p => p.id === 'trade'));
  for (let s = 0; ; s++) { const g = Object.assign(G.packUsual(G.newGame({ ...f0, names, job: 'banker' })), { rs: s * 7919 }); Object.assign(g.party[1], { ail: 'cholera', bad: 4, left: 5, hp: 2 }); G.askAround(g); if (g.party[1].alive) continue; assert.deepEqual(g.pend.slice(0, 2).map(p => p.id), ['death', 'trade']); break; } }
// With the switch in the Menu on, the party hunts and steers. Whoever is healthiest goes, and the well before the ill. A hunt
// takes the day and about eight bullets and brings back 40 to 80 lb, or half that where they hunted lately, so going yourself
// stays better. A float hits two things at most, and more often in a deep river. With it off, nobody's luck is touched.
{ const five = more => Object.assign(G.packUsual(G.newGame({ ...f0, names, job: 'surveyor' })), { food: 300, help: true, party: [70, 95, 80, 60, 50].map((hp, k) => ({ name: names[k], hp, ail: k === 1 ? 'fever' : null, left: 5, bad: .8, alive: true })) }, more), seen = { lb: [], shots: [] };
  for (let s = 0; s < 400; s++) { const g = five({ rs: s * 7919, lastHunt: s % 4 ? -99 : -2 }), had = g.bullets, { text, line } = G.sendHunting(g), lb = g.stats.hunted, shots = had - g.bullets; assert.ok(text.startsWith(`Clementine went, and brought back ${lb} lb of meat for ${shots} bullets. `), text); assert.deepEqual([g.day, g.lastHunt, g.stats.shots], [1, 0, shots]); assert.match(line, /^1 day\b/); assert.equal(g.log.findLast(e => e[2] === 'Hunting')[1], text);
    seen.shots.push(shots); if (s % 4) { seen.lb.push(lb); assert.doesNotMatch(text, /lately/); } else { assert.ok(lb >= 20 && lb <= 40, text); assert.match(text, /You hunted near here lately/); } }
  const span = a => [Math.min(...a), Math.max(...a)]; assert.deepEqual([span(seen.lb), span(seen.shots)], [[40, 80], [6, 10]]); assert.ok(80 < G.CARRY);
  { const g = five({ bullets: 1 }), { text } = G.sendHunting(g); assert.match(text, /lb of meat for 1 bullet\. /); assert.ok(g.bullets === 0 && g.stats.hunted < 14, text); } { const g = five({ food: G.FOOD_MAX - 10 }); assert.match(G.sendHunting(g).text, / The wagon had room for 10\.$/); }
  const float = (ft, s, help) => { const g = five({ rs: s * 7919, help }); G.setOut(g, G.waysOn(g.at, g.been)[0].to); const l = G.legOf(g); if (!l.crossings.length) l.crossings.push({ k: 1, at: 1, cell: l.cells[1], flow: 60, name: 'the River Test' }); const c = l.crossings[0]; g.leg.shoal = { [c.k]: ft / G.riverNow(g, c).depth }; G.push(g, 'river', { k: c.k }); const a = G.answers(g), i = a.opts.findIndex(o => /float/.test(o.label)), rs = g.rs, said = G.answer(g, i); return { g, k: c.k, hint: a.opts[i].hint, said, luck: g.rs !== rs }; };
  { const { said, hint, luck, g } = float(4, 1, false); assert.deepEqual([said.play, luck, g.leg.over.length], ['raft', false, 0]); assert.equal(hint, 'Seal it and steer. Rocks may cost lives'); }
  const knocks = ft => { let n = 0; for (let s = 0; s < 300; s++) { const { g, k, hint, said } = float(ft, s, true); assert.equal(hint, 'Seal it, and Clementine steers. Rocks may cost lives'); assert.ok(said.startsWith('Clementine steered. ') && g.leg.over.includes(k), said); assert.doesNotMatch(said, /You hit ([3-9]|\d\d)/); n += /One good knock|You hit 1 /.test(said) ? 1 : /You hit 2 /.test(said) ? 2 : 0; } return n / 300; }, [low, deep] = [knocks(2.6), knocks(6)];
  assert.ok(low > .1 && low < .35 && deep > .75 && deep < 1.2, `${low} knocks a float in a shallow river, and ${deep} in a deep one`); }
// Somebody falls ill the day the wagon gets to a river, so both are waiting. "Wait a day" and "Look for a better ford" still
// take the days they say, and the one who is ill is still asked about, before the river.
for (const [label, most] of [['Wait a day', 1], ['Look for a better ford', 2]]) for (let k = 0; k < 20; k++) { const g = G.packUsual(G.newGame({ ...f0, names, job: 'banker' })); g.rs = k; G.setOut(g, G.waysOn(g.at, g.been)[0].to); G.sicken(g, g.party[1], 'arm'); const l = G.legOf(g); if (!l.crossings.length) l.crossings.push({ k: 1, at: 1, cell: l.cells[1], flow: 60, name: 'the River Test' });
  G.push(g, 'river', { k: l.crossings[0].k }); G.push(g, 'sick', { who: 'Burl', ail: 'arm' }); G.answer(g, G.answers(g).opts.findIndex(o => o.label === label));
  assert.ok(g.day >= 1 && g.day <= most, `“${label}” took ${g.day} days with somebody ill`); assert.deepEqual(g.pend.filter(p => p.id === 'river' || p.d.who === 'Burl').map(p => p.id), ['sick', 'river']); assert.doesNotMatch(g.pend.at(-1).d.said, /no days/); }
// The days in a ferry's line, and the day a ford takes to dry the flour, have gone by when the result is read: the date is
// as many days on as it says, and none are owed to the far side. Somebody who falls ill in the line is asked about next.
{ const at = (k, flow, label, more = {}) => { const g = G.packUsual(G.newGame({ ...f0, names, job: 'banker' })); g.rs = k * 7919; G.setOut(g, G.waysOn(g.at, g.been)[0].to); const l = G.legOf(g); if (!l.crossings.length) l.crossings.push({ k: 1, at: 1, cell: l.cells[1], flow: 60, name: 'the River Test' });
    const c = l.crossings[0], was = c.flow; c.flow = flow; Object.assign(g, more); G.push(g, 'river', { k: c.k }); const said = G.answer(g, G.answers(g).opts.findIndex(o => o.label === label)); c.flow = was; return { g, said, line: g.log.at(-1)[3], over: g.leg.over.includes(c.k) }; };
  const kinds = {}; for (let k = 0; k < 400; k++) { const { g, said, line, over } = at(k, 200, 'Take the ferry'), n = g.day, kind = `${/rope/.test(said) ? 'sank' : 'dry'} ${n}${g.pend.some(p => p.id === 'sick') ? ' ill' : ''}`; kinds[kind] = (kinds[kind] || 0) + 1;
    assert.equal(g.halt, 0, `“${said}” left ${g.halt} days to be waited on the far side`); assert.ok(over); if (n) assert.ok(said.startsWith(/rope/.test(said) ? `There was a line for ${G.days(n)}. The ferry` : `There was a line. You crossed after ${G.days(n)}, dry.`), `${n} days went by, and it says “${said}”`); else assert.doesNotMatch(said, /line/); assert.doesNotMatch(line, /day/); if (g.party.some(p => p.ail)) assert.equal(g.pend[0].id, 'sick'); }
  for (const kind of ['dry 0', 'dry 1', 'dry 2', 'dry 3', 'dry 1 ill', 'sank 0', 'sank 3']) assert.ok(kinds[kind], `no ferry was ${kind}`);
  // From six feet, where it goes wrong three times in four, fording says it probably will.
  for (const ft of [2.3, 3, 4, 5, 5.9, 6.1, 8]) { const g = G.newGame({ ...f0, names, job: 'banker' }); G.setOut(g, G.waysOn(g.at, g.been)[0].to); const c = G.legOf(g).crossings[0]; g.leg.shoal = { [c.k]: ft / G.riverNow(g, c).depth }; G.push(g, 'river', { k: c.k }); assert.equal(/probably/.test(G.answers(g).opts[0].hint), ft > 6, `${ft} feet: ${G.answers(g).opts[0].hint}`); }
  // What the crossings can cost is in the hints: from the depth at which somebody can drown, and on the ferry, though it seldom sinks.
  const river = ft => { const g = G.newGame({ ...f0, names, job: 'banker' }); G.setOut(g, G.waysOn(g.at, g.been)[0].to); const c = G.legOf(g).crossings[0]; g.leg.shoal = { [c.k]: ft / G.riverNow(g, c).depth }; G.push(g, 'river', { k: c.k }); return G.answers(g); };
  for (const [ft, hint] of [[2.5, 'Drive through. It should be all right'], [2.6, 'Over the axles. You may lose food or an ox'], [3.1, 'Over the axles. You may lose food or an ox'], [3.16, 'Too deep. You may lose an ox, or somebody'], [3.2, 'Too deep. You may lose an ox, or somebody'], [4.4, 'Too deep. You may lose an ox, or somebody'], [4.5, 'Much too deep. Somebody may drown'], [5.9, 'Much too deep. Somebody may drown'], [6, 'Over the wagon. You’ll probably lose a lot, and maybe somebody']]) assert.equal(river(ft).opts[0].hint, hint, `${ft} feet`);
  for (let k = 0; k < 4000; k++) { const g = G.newGame({ ...f0, names, job: 'banker' }); g.rs = k * 7919; G.wreck(g, .15 + (3.1499 - 2) * .17, 'the river'); assert.equal(g.graves.length, 0, 'somebody drowned in a river that only came over the axles'); }
  assert.match(river(3).opts.find(o => /float/.test(o.label)).hint, /lives/); { const g = G.packUsual(G.newGame({ ...f0, names, job: 'banker' })); G.setOut(g, G.waysOn(g.at, g.been)[0].to); const c = G.legOf(g).crossings[0], was = c.flow; c.flow = 200; G.push(g, 'river', { k: c.k }); assert.match(G.answers(g).opts.find(o => o.label === 'Take the ferry').hint, /^\$\d+, up to three days in line\. It rarely sinks$/); c.flow = was; }
  let dried = 0; for (let k = 0; k < 60; k++) { const { g, said, over } = at(k, 60, 'Ford it', { wet: .5 }); assert.ok(over); assert.deepEqual([g.day, g.halt], [/spent a day drying/.test(said) ? 1 : 0, 0], said); dried += g.day; } assert.ok(dried);
  // Everybody can die in the line. Nobody has crossed then, and nothing more happens to them.
  let last; for (let k = 0; !last?.g.day; k++) last = at(k, 200, 'Take the ferry', { food: 0, starved: 1, party: names.map(name => ({ name, hp: .1, ail: 'cholera', left: 9, bad: 4, alive: true })) }); const { g, said, over } = last;
  assert.equal(said, 'You waited a day in the line, and nobody was left to cross.'); assert.deepEqual([over, g.over.there, g.day, g.halt, g.pend.map(p => p.id).join()], [false, false, 1, 0, 'death,death,death,death,death']); }
// The screen says how bad an illness is, and how it will go: what it will take in the days it has left, against the health
// they have. Medicine isn't pressed on somebody who may not need it, and what it has done for them is under the result.
{ const fallen = (ail, bad, hp = 100, more = {}) => { const g = Object.assign(G.newGame({ ...f0, names, job: 'banker' }), more); G.sicken(g, g.party[1], ail); Object.assign(g.party[1], { bad, hp }); G.push(g, 'sick', { who: 'Burl', ail }); return g; };
  const said = (...a) => { const s = G.answers(fallen(...a)); return `${s.title}. ${s.text}`; }, cured = (...a) => { const g = fallen(...a); g.medicine = 4; const hint = G.answers(g).opts[0].hint, res = G.answer(g, 0); assert.match(res, /^Burl took the medicine, /); return [hint, g.log.at(-1)[3]]; };
  const BEST = 'The best cure. 4 boxes left';
  assert.deepEqual(cured('cholera', .8), ['It may not be needed. 4 boxes left', 'Burl should get over it now.']); assert.deepEqual(cured('cholera', 1.6, 80), [BEST, 'Burl should get over it now.']);
  assert.deepEqual(cured('leg', 3), [BEST, 'It’s a bad break now, but Burl should live.']); assert.deepEqual(cured('cholera', 4.5, 60), [BEST, 'It’s still a very bad case. Without a few days’ rest as well, Burl will probably die.']);
  { const g = fallen('snakebite', 3.83, 90); g.party[1].left = 3; g.medicine = 1; G.answer(g, 0); assert.equal(g.log.at(-1)[3], 'It’s still a bad bite, but Burl should live.'); }
  // Falling ill of an answer says the same under it, and where the medicine is, if there is any.
  for (const [medicine, what] of [[2, 'medicine, which is under Wagon'], [0, 'medicine']]) { const g = G.newGame({ ...f0, names, job: 'banker' }), was = G.snap(g); g.medicine = was.medicine = medicine; G.sicken(g, g.party[1], 'fever'); g.party[1].bad = 4.5; assert.equal(G.tally(was, g, ''), `Burl has a fever. It’s a very bad case, with 7 days still to run. Without ${what}, or rest until it’s over, Burl will probably die.`); g.party[1].bad = .8; assert.equal(G.tally(was, g, ''), 'Burl has a fever. It’s a mild case, and Burl should get over it.'); }
  assert.equal(said('cholera', .8), 'Burl is ill. Burl has cholera. It’s a mild case, and Burl should get over it.'); assert.equal(said('arm', .8), 'Burl is hurt. Burl has a broken arm. It’s a mild break, and Burl should get over it.'); assert.equal(said('cholera', 1.6), 'Burl is ill. Burl has cholera. It’s a bad case, but Burl should live.');
  assert.equal(said('leg', 3), 'Burl is hurt. Burl has a broken leg. It’s a very bad break, with 20 days still to run. Without medicine, or rest until it’s over, Burl will probably die.');
  assert.match(said('cholera', .8, 30), /very bad/, 'a mild illness can be too much for somebody worn down'); assert.match(said('cholera', 1.6, 100, { job: 'doctor' }), /mild/, 'a doctor halves it'); }
// What comes up most is told several ways, in turn: four for each of the five commonest results, and two or more for the
// commonest things that happen, from beginning to end. Nothing is told the same way twice running, and when medicine hasn't
// been enough nobody makes light of it.
{ const base = job => { const g = Object.assign(G.packUsual(G.newGame({ ...f0, names, job })), { medicine: 99, wheels: 99, oxen: 6 }); G.setOut(g, G.waysOn(g.at, g.been)[0].to); g.leg.gone = 5; return g; }, l = G.waysOn(T.trail.start, [])[0], shallow = l.crossings[0] || (l.crossings.push({ k: 1, at: 1, cell: l.cells[1], flow: 24, name: 'the River Test' }), l.crossings[0]);
  const again = (job, id, label, d = {}, set = () => {}) => { const g = base(job), said = []; for (let k = 0; said.length < 12 && k < 200; k++) { Object.assign(g, { rs: k * 7919, halt: 0, food: 900, pend: [], day: 0 }); g.party.forEach(p => Object.assign(p, { hp: 90, ail: null })); set(g); G.push(g, id, { ...d }); const r = G.answer(g, G.answers(g).opts.findIndex(o => o.label === label)); if (r) said.push(r); } return said; };
  const ill = (bad, hp = 90) => g => { G.sicken(g, g.party[1], 'cholera'); Object.assign(g.party[1], { bad, hp }); }, burl = { who: 'Burl', ail: 'cholera' }, ford = g => { g.leg.shoal = { [shallow.k]: 1 }; g.leg.shoal[shallow.k] = 2 / G.riverNow(g, shallow).depth; };
  for (const [what, said, ways, fact] of [['fording', again('banker', 'river', 'Ford it', { k: shallow.k }, ford), 4, /^You got across\b/], ['medicine', again('banker', 'sick', 'Give medicine', burl, ill(.8)), 4, /^Burl took the medicine, /], ['medicine that isn’t enough', again('banker', 'sick', 'Give medicine', burl, ill(5, 40)), 2, /^Burl took the medicine, and (pulled a face|for once didn’t argue)\.$/], ['making camp', again('banker', 'sick', 'Rest three days', burl, ill(.8)), 4, /^You made camp for three days\b/],
    ['mending', again('banker', 'wheel', 'Try to mend it', { tries: 0 }), 4, /^A day’s work, and it’s mended\b/], ['a wheelwright mending', again('wheelwright', 'wheel', 'Try to mend it', { tries: 0 }), 4, /^You had it mended by supper\b/], ['fitting a spare', again('banker', 'wheel', 'Fit the spare wheel', { tries: 0 }), 4, /^The spare wheel is on\b/]]) {
    assert.equal(said.length, 12, what); for (const t of said) assert.match(t, fact); said.forEach((t, k) => { if (k) assert.notEqual(t, said[k - 1], `${what} is told the same way twice running`); }); assert.equal(new Set(said).size, ways, `${what}: ${[...new Set(said)].join(' | ')}`); assert.equal(new Set(said.slice(0, ways)).size, ways, `${what} comes back to one before the others have been told`); }
  // Two or more tellings of each of these, and which it is settles nothing: the same luck is asked for, whichever is told.
  const { EVENTS } = await import('../js/events.js'), w = await import('../js/world.js'), told = (id, way, rs) => { const g = base('banker'); g.rs = rs; const c = G.ctx(g), d = { ...(id === 'grave' ? { m: 0 } : id === 'border' ? { realm: w.D.realms.findIndex(Boolean) } : EVENTS[id].start(c)), way }; g.pend = [{ id, d }]; const text = G.answers(g).text; return [text.replace(/Ada|Burl|Clementine|Dot|Ezra/g, 'N'), g.rs]; }; EVENTS.oxstray.start = EVENTS.thief.start = () => ({});
  for (const [id, ways] of Object.entries({ grave: 3, border: 2, wheel: 2, axle: 2, tongue: 2, oxstray: 2, locals: 2, thief: 2, stuck: 2, wagon: 2, peddler: 2 })) { const all = Array.from({ length: 6 }, (_, k) => told(id, k, 77)); assert.equal(new Set(all.map(t => t[0])).size, ways, id); assert.equal(new Set(all.map(t => t[1])).size, 1, `${id}: which telling it is changes the luck`); }
  delete EVENTS.oxstray.start; delete EVENTS.thief.start;
  // On the road they come up in turn. Every crossing here comes out just the same if it begins with other tellings.
  const keys = [...Object.keys(EVENTS), 'ford', 'dose', 'camp', 'mend', 'fit', 'wet'], end = g => JSON.stringify([g.rs, g.day, g.over, g.party.map(p => [p.hp, p.ail, p.cause]), g.food, g.money, g.oxen, g.odo, g.stats]); let other = 0;
  for (let n = 0; n < 10; n++) { const [a, b] = [0, 1].map(from => { const g = G.newGame({ ...f0, names, job: jobs[n % 5], month: 3 + n % 5 }); Object.assign(g, { rs: n * 7919, told: Object.fromEntries(keys.map(k => [k, from])) }); return play(g, n % 2 ? 'careless' : 'sensible'); }); assert.equal(end(a), end(b), 'how something is told changed what happened'); other += a.log.filter((e, k) => e[1] !== b.log[k][1]).length; assert.equal(a.told.grave, a.marks.filter(m => m.found).length); }
  assert.ok(other > 60, `only ${other} entries were told another way`); }
// The days of food on the screen are the days it lasts: a farmer eats 15% less, and the number counts that.
for (const job of jobs) for (const rations of [0, 1, 2]) { const g = Object.assign(G.newGame({ ...f0, names, job }), { food: 500, rations }), a = G.dailyFood(g); assert.ok(Math.abs(a - 5 * [3, 2, 1.1][rations] * (job === 'farmer' ? .85 : 1)) < 1e-9); G.tick(g, { rest: true }); assert.ok(Math.abs(500 - g.food - a) < 1e-9, `${job}: a day took ${500 - g.food} lb, and the screen says ${a}`); }
// What is wearing people down is named, the worst first and two things at most, and nothing is when they are holding steady
// or in camp. Under the pace and the meals is how long healthy people last like that.
{ const g0 = Object.assign(G.newGame({ ...f0, names, job: 'banker' }), { clothes: 10, food: 900, sky: { t: 14, kind: 'clear' } }), cold = { t: -3, kind: 'snow' };
  for (const [more, says, sheet] of [[{}, '', 'Like this, people hold steady.'], [{ rations: 1 }, '', 'Like this, people hold steady.'], [{ pace: 1 }, '', 'Like this, people hold steady.'],
    [{ rations: 2 }, 'bare-bones meals', 'Like this, healthy people last about two months.'], [{ pace: 1, rations: 1 }, 'hard pace, meager meals', 'Like this, healthy people last about two months.'], [{ pace: 1, rations: 2 }, 'bare-bones meals, hard pace', 'Like this, healthy people last about five weeks.'],
    [{ pace: 2 }, 'grueling pace', 'Like this, healthy people last about seven weeks.'], [{ pace: 2, rations: 1 }, 'grueling pace, meager meals', 'Like this, healthy people last about five weeks.'], [{ pace: 2, rations: 2 }, 'grueling pace, bare-bones meals', 'Like this, healthy people last about three weeks.'],
    [{ food: 0 }, 'no food', 'With no food, healthy people last about two weeks.'], [{ food: 0, pace: 2, rations: 2 }, 'no food, grueling pace', 'With no food, healthy people last about a week.'], [{ food: 0, halt: 2 }, 'no food', 'With no food, healthy people last about two weeks.'],
    [{ sky: { t: 39, kind: 'clear' } }, 'the heat', 'Like this, people hold steady in mild weather.'], [{ sky: cold }, '', 'Like this, people hold steady in mild weather.'], [{ sky: cold, clothes: 5 }, 'the cold', 'Like this, people hold steady in mild weather.'], [{ sky: cold, clothes: 2 }, 'too few clothes', 'Like this, people hold steady in mild weather.'], [{ sky: cold, clothes: 2, pace: 2, rations: 2 }, 'too few clothes, grueling pace', 'Like this, healthy people last about three weeks in mild weather.'],
    [{ pace: 2, rations: 2, halt: 2 }, '', 'Like this, healthy people last about three weeks.']]) { const g = { ...g0, ...more }, at = JSON.stringify(more); assert.equal(G.weakening(g).join(', '), says, at); assert.equal(G.prospect(g), sheet, at); }
  // It is what a day really does: everybody changes by that much, give or take the luck of the day.
  for (let k = 0; k < 90; k++) { const g = G.packUsual(G.newGame({ ...f0, names, job: jobs[k % 5], month: 3 + k % 5 })); Object.assign(g, { rs: k * 7919, day: k * 4, pace: k % 3, rations: (k / 3 | 0) % 3, food: k % 4 ? 900 : 0 }); G.setOut(g, G.waysOn(g.at, g.been)[0].to); g.party.forEach(p => { p.hp = 50; }); G.tick(g, { rest: k % 5 === 0 }); const { d } = G.strain(g, { still: k % 5 === 0, starved: g.starved }); for (const p of g.party) assert.ok(Math.abs(p.hp - 50 - d) <= .7 + 1e-9, `a day took ${50 - p.hp}, and the page goes by ${-d}`); } }
// It goes in the journal when it starts.
{ const g = G.packUsual(G.newGame({ ...f0, names, job: 'banker' })); let n = 0; while (!g.pend.some(p => p.id === 'sick') && n++ < 400) { g.food = 900; g.pend = []; G.tick(g, { rest: true }); } const p = g.party.find(p => p.ail); assert.equal(g.log.at(-1)[1], `${p.name} ${G.AILMENTS[p.ail].got}.`); }
// The end says what cost them, in one plain line, or none: what it was is settled on the day, from what the game knows and had
// shown them. It is for whatever cost the most people, and there is nothing to say when everybody arrives.
{ const from = more => { const g = Object.assign(G.packUsual(G.newGame({ ...f0, names, job: 'banker' })), { rs: 7, clothes: 15, sky: { t: 14, kind: 'clear' } }, more); G.setOut(g, G.waysOn(g.at, g.been)[0].to); g.leg.gone = 5; return g; }, dies = (g, k = 1) => { g.party[k].hp = .01; for (let n = 0; g.party[k].alive && n < 30; n++) { g.pend = []; G.tick(g, { rest: true }); } assert.ok(!g.party[k].alive); return G.cost(g); };
  const ill = (g, { k = 1, keep = true, ...more } = {}) => { const p = g.party[k]; g.pend = []; G.sicken(g, p, 'cholera'); G.push(g, 'sick', { who: p.name, ail: 'cholera' }); if (keep) G.answer(g, G.answers(g).opts.findIndex(o => o.label === 'Keep going')); Object.assign(p, { bad: 9, left: 9 }, more); return g; };
  assert.equal(dies(ill(from({ medicine: 4 }))), 'There were four boxes of medicine in the wagon when Burl died.'); assert.equal(dies(ill(from({ medicine: 1 }))), 'There was a box of medicine in the wagon when Burl died.'); assert.equal(dies(ill(from({ medicine: 0 }))), 'There was no medicine in the wagon when Burl died.');
  assert.equal(dies(ill(from({ medicine: 4 }), { dosed: true })), '', 'they had their medicine'); assert.equal(dies(ill(from({ medicine: 4 }), { keep: false })), '', 'nobody had been told that they were ill');
  { const g = ill(from({ medicine: 0 })); ill(g, { k: 3 }); dies(g); assert.equal(dies(g, 3), 'There was no medicine in the wagon when Burl and Dot died.'); g.medicine = 2; for (const k of [0, 2]) dies(ill(g, { k }), k); assert.match(G.cost(g), /^There were two boxes of medicine in the wagon when Ada died\.$/, 'of two that cost as many, the medicine nobody gave comes first'); }
  { const g = from({ food: 40, doy: 120, path: [...G.waysOn(T.trail.start, [])[0].cells] }); while (!g.pend.some(p => p.id === 'hungry')) { g.pend = []; G.tick(g, { rest: true }); } const day = G.dateOf(g).text, short = Math.round(T.trail.miles - G.west(g)); assert.ok(short > 1000 && short < T.trail.miles - 20); dies(g); assert.equal(G.cost(g), `The food ran out on ${day}, ${short.toLocaleString('en-US')} miles short.`); g.graves[0].why[2] = 1; assert.match(G.cost(g), /, 1 mile short\.$/); }
  for (const [clothes, says] of [[0, 'There were no warm clothes in the wagon'], [1, 'There was one set of clothes for five people'], [2, 'There were two sets of clothes for five people'], [5, 'Nobody had a change of clothes'], [6, '']]) { const g = from({ clothes, medicine: 0 }); g.sky = { t: -12, kind: 'snow' }; G.die(g, g.party[1]); assert.equal(g.graves[0].cause, 'the cold'); assert.equal(G.cost(g), says && `${says} when Burl died of the cold.`); }
  for (const [pace, rations, says] of [[2, 2, 'going at a grueling pace on bare-bones meals'], [1, 1, 'going at a hard pace on meager meals'], [2, 0, 'going at a grueling pace'], [0, 2, 'living on bare-bones meals'], [0, 1, ''], [1, 0, '']]) { const g = from({ pace, rations, lastMoved: 12 }); G.die(g, g.party[1], 'exhaustion'); assert.equal(G.cost(g), says && `You were ${says} when Burl died.`); g.graves = []; g.party[1].alive = true; g.lastMoved = 0; G.die(g, g.party[1], 'exhaustion'); assert.equal(G.cost(g), '', 'they were in camp'); }
  // Driving into a deep river, and only that: the ice, the ferry and the rocks are nobody's choice of a depth.
  let drove = 0; const l = G.waysOn(T.trail.start, [])[0], c = l.crossings[0]; for (let k = 0; k < 300 && drove < 5; k++) { const g = from({ rs: k * 7919, medicine: 0 }); g.leg.shoal = { [c.k]: 1 }; g.leg.shoal[c.k] = 6.4 / G.riverNow(g, c).depth; G.push(g, 'river', { k: c.k }); G.answer(g, G.answers(g).opts.findIndex(o => o.label === 'Ford it')); if (!g.graves.length) continue; drove++; assert.equal(G.cost(g), `${c.name[0].toUpperCase() + c.name.slice(1)} was 6.4 feet deep when you drove in, and ${g.graves[0].n} drowned.`); } assert.equal(drove, 5);
  for (let k = 0, n = 0; n < 5; k++) { const g = from({ rs: k * 7919 }); G.floated(g, c.k, 5); if (g.graves.length) { n++; assert.equal(G.cost(g), ''); } }
  const g = from({}); assert.equal(G.cost(g), ''); G.end(g, true); assert.equal(G.cost(g), ''); }
// What became of people remembers what happened to them, one line each and no line twice. Everybody else has one of the ten that
// don't. It is told only of those who arrived, and what is kept for it draws nothing from the game's luck.
{ const from = (more = {}) => Object.assign(G.packUsual(G.newGame({ ...f0, names, job: 'banker' })), { rs: 7, day: 150 }, more), told = g => G.became(g).map(b => b.join('')), plain = told(from()), only = (g, k = 1) => { const t = told(g); t.forEach((line, i) => i !== k && assert.equal(line, plain[i], 'somebody with nothing to remember has another line than before')); return t[k]; };
  assert.equal(new Set(plain).size, 5); plain.forEach((t, k) => assert.ok(t.startsWith(`${names[k]} `)));
  const after = (id, d, pick, more) => { const g = from(more); G.push(g, id, d); G.answer(g, G.answers(g).opts.findIndex(o => o.label.startsWith(pick))); return g; }, had = (...ails) => { const g = from(); for (const a of ails) { G.sicken(g, g.party[1], a); g.party[1].bad = 1; delete g.party[1].past.close; } return g; };
  assert.equal(only(after('birthday', { n: 'Burl' }, 'Bake')), 'Burl, who had a birthday on the trail, never had a better cake, or a worse one.'); assert.equal(only(after('birthday', { n: 'Burl' }, 'Say')), 'Burl still says the birthday was fine.');
  for (const [ails, says] of [[['cholera', 'cholera'], ', who had cholera twice, opened a well.'], [['typhoid', 'typhoid', 'typhoid'], ', who had typhoid three times, opened a well.'], [['snakebite'], ', who was bitten by a snake, kept the shortest grass in town.'], [['leg'], ', who broke a leg on the way, ran for sheriff and won.'], [['arm'], ', who broke an arm on the way, took up the fiddle to show it worked.'], [['measles', 'fever', 'cholera', 'dysentery'], ', who was ill four times on the way, became a doctor, to save time.']]) assert.equal(only(had(...ails)), `Burl${says}`);
  assert.equal(only(had('cholera')), plain[1], 'one illness is nothing to remember');
  { const g = from(); for (const k of [0, 1, 2]) G.recall(g.party[k], 'bear'); G.recall(g.party[2], 'stung'); const t = told(g); assert.match(t[0], /The bear grew/); assert.equal(t[1], plain[1], 'two of them have the same line'); assert.equal(t[2], 'Clementine still doesn’t keep bees.', 'the rarest comes first'); }
  { const g = from(); G.recall(g.party[1], 'argued', ['Dot', 'whether that was the same hill']); assert.equal(only(g), 'Burl settled next door to Dot. They still argue about whether that was the same hill.'); G.die(g, g.party[3], 'typhoid'); assert.equal(told(g).length, 4); assert.doesNotMatch(told(g).join(' '), /Dot/, 'somebody who died is told about at the end'); }
  { const g = from(), h = from(); for (const k of [0, 1, 2]) { G.sicken(g, g.party[k], 'cholera'); G.sicken(h, h.party[k], 'cholera'); h.party[k].past = {}; } assert.equal(g.rs, h.rs); }
  // Crossings keep what they need for it, whatever happens on them, and a reload keeps it too.
  let memories = 0; for (let k = 0; k < 12; k++) { const g = G.newGame({ ...f0, names, job: 'banker' }); g.rs = k * 7919; play(g); const t = told(g); assert.doesNotMatch(t.join(' '), /undefined|NaN|null|\bobject\b/); assert.equal(new Set(t.map(x => x.replace(/^\w+/, ''))).size, t.length); memories += t.filter(x => /, who | still | next door /.test(x)).length; assert.deepEqual(told(JSON.parse(JSON.stringify(g))), t); } assert.ok(memories > 12, `only ${memories} were remembered`); }
// Somebody who has died isn't still waiting to be asked about.
{ const g = G.newGame({ ...f0, names, job: 'banker' }); G.push(g, 'sick', { who: 'Dot', ail: 'fever' }); G.push(g, 'sick', { who: 'Ada', ail: 'fever' }); G.die(g, g.party[3], 'drowning'); assert.deepEqual(g.pend.map(p => `${p.id} ${p.d.who}`), ['sick Ada', 'death Dot']); }
// Somebody who drowned is said to have drowned, not to have died of drowning in a river, in the journal and on the screen.
for (const [cause, fate] of [['drowning in the River Silverton', 'drowned in the River Silverton'], ['drowning', 'drowned'], ['cholera', 'died of cholera'], ['a broken arm', 'died of a broken arm']]) { const g = G.newGame({ ...f0, names, job: 'banker' }); G.die(g, g.party[1], cause); assert.equal(G.fate(cause), fate); assert.equal(g.log.at(-1)[1], `Burl ${fate}.`); assert.equal(G.answers(g).text, `Burl has ${fate}.`); }

// Nothing changes silently. Every answer to everything that can happen, many times over, with plenty in the wagon and with
// next to nothing: whatever it changed is in what it says, or in the line under that.
const { EVENTS } = await import('../js/events.js'), Q = await import('../js/towns.js'), copy = o => JSON.parse(JSON.stringify(o));
const SAID = { // what counts as saying it, for each thing that can change
  food: /\d lb\b|pounds/, money: /\$\d/, bullets: /bullet/, medicine: /medicine/, oxen: /\b(an|one|\w+ elderly) ox\b|two oxen|took [^.]*\d oxen|That leaves|last one|went on with|One bolted/, clothes: /clothes/, wheels: /wheel/, axles: /axle/, tongues: /tongue/,
  weaker: /Everyone is weaker|NAME is (weaker|hurt)|NAME drowned/, better: /[Ee]veryone feels better|NAME.* feels? better|NAME should (get over it now|live)|still a very bad .*rest as well, NAME/, ox: /oxen are (weaker|stronger)|so are the oxen|pulling much better/, map: /map|drew/, ill: /dysentery|fever/, broken: /(wheel|axle|tongue) (broke|is broken)|broke an? (wheel|axle|tongue)/,
};
const TIME = ['', /\b(1|a|all|whole) day/i, /\b(2|two) days/i, /\b(3|three) days/, /\b(4|four) days/, /\b(5|five) days/];
const changes = (b, g) => { // what is different after an answer, but for what days that have gone by take by themselves
  const out = [], n = g.day + g.halt - b.day - b.halt, lived = g.day > b.day, d = k => Math.round(g[k] - b[k]);
  for (const k of ['food', 'money', 'bullets', 'medicine', 'oxen', 'clothes', 'wheels', 'axles', 'tongues']) if (d(k) && !(lived && k === 'food')) out.push([k, d(k)]);
  if (n) out.push(['days', n]); if (g.maps.length > b.maps.length) out.push(['map', 1]);
  if (g.pend.some(p => ['wheel', 'axle', 'tongue'].includes(p.id) && !b.pend.some(q => q.id === p.id))) out.push(['broken', 1]);
  if (!lived) { if (g.oxen && Math.abs(g.ox - b.ox) > 1) out.push(['ox', g.ox - b.ox]); g.party.forEach((p, k) => { const q = b.party[k], h = p.hp - q.hp; if (Math.abs(h) > .5) out.push([h < 0 ? 'weaker' : 'better', h, p.name]); if (p.ail && p.ail !== q.ail) out.push(['ill', 1]); }); }
  return out;
};
const told = (what, n, name, text) => what === 'days' ? TIME[n].test(text) : what === 'weaker' || what === 'better' ? new RegExp(SAID[what].source.replaceAll('NAME', name)).test(text) : SAID[what].test(text);
const silent = new Set(); let answered = 0;
// And no choice is a trap: whatever an answer can cost is in its hint, or in its label, before it is tapped. (A river can
// take anything, so there the hint has to say if that can be somebody, and is otherwise only there. Oxen getting weaker goes under hard on everyone.)
const COST = { days: /day/i, food: /food|\d lb|usually works/, money: /\$|money/, bullets: /bullet/, medicine: /box/, oxen: /\box/i, clothes: /clothes/, wheels: /spare/, axles: /spare/, tongues: /spare/, weaker: /[Ee]veryone|[Ss]omebody|tiring|bad night|hurt you|NAME will/, ill: /dysentery|fever/, broken: /break/ }, traps = new Set();
const warned = (id, o, what, n, name) => !COST[what] || (n < 0) === ['days', 'ill', 'broken'].includes(what) || (id === 'river' ? (what === 'weaker' ? /[Ss]omebody|sinks|lives|breaks/ : /./).test(o.hint) : new RegExp(COST[what].source.replace('NAME', name), COST[what].flags).test(`${o.label}. ${o.hint || ''}`));
{ const f = T.findTrail(77, 'continent'), g0 = G.newGame({ ...f, names, job: 'banker' }); g0.rs = 5; Object.assign(g0, { oxen: 6, food: 600, clothes: 5, bullets: 60, wheels: 1, axles: 1, tongues: 1, medicine: 2, money: 200, ox: 60 });
  const queue = [g0.at]; let to = -1; while (to < 0) { const k = queue.shift(); for (const l of G.waysOn(k, [])) { if (l.crossings.length && l.miles > 90) { g0.at = k; to = l.to; break; } queue.push(l.to); } }
  G.setOut(g0, to); g0.leg.gone = 5; g0.party.forEach((p, k) => { p.hp = 70 - k; }); const river = G.legOf(g0).crossings[0].k, realm = (await import('../js/world.js')).D.realms.findIndex(Boolean), ILLS = Object.keys(G.AILMENTS);
  const POOR = { oxen: 1, food: 0, clothes: 0, bullets: 0, wheels: 0, axles: 0, tongues: 0, medicine: 0, money: 0 }, FEW = { ...POOR, oxen: 2, food: 12, bullets: 9, money: 30, clothes: 1 };
  for (const [purse, job] of [[{}, 'banker'], [FEW, 'wheelwright'], [POOR, 'surveyor']]) for (const id in EVENTS) if (!['arrive', 'death'].includes(id)) for (let s = 0; s < 60; s++) {
    const g = Object.assign(copy(g0), purse, { rs: s * 7919 + 13, job, maps: job === 'surveyor' ? 'all' : [], cold: s % 3 * 5.5, wet: s % 5 / 5, told: Object.fromEntries(['ford', 'dose', 'camp', 'mend', 'fit'].map(k => [k, s >> 1])) });
    if (id === 'river' && s % 3 === 0) g.leg.shoal = { [river]: 4 }; // deep, and enough to take most of the wagon
    if (id === 'sick') { const p = g.party[s % 5]; G.sicken(g, p, ILLS[s % ILLS.length]); G.push(g, id, { who: p.name, ail: p.ail }); }
    else G.push(g, id, id === 'border' ? { realm } : id === 'grave' ? { m: 0 } : id === 'river' ? { k: river } : id === 'trade' ? G.anOffer(g) || {} : EVENTS[id].start?.(G.ctx(g)) || {}); g.pend.at(-1).d.way = s;
    const a = G.answers(g); a.opts.forEach((o, k) => {
      if (o.off) return; const h = copy(g); h.rs = s * 104729 + k * 31 + 7; const b = copy(h), n = h.log.length, res = G.answer(h, k); if (typeof res !== 'string') return; answered++;
      const last = h.log.length > n ? h.log.at(-1) : [], text = [res, last[3], h.pend.at(-1)?.d.said, h.pend[0] && G.answers(copy(h)).text].filter(Boolean).join(' '), at = `${a.title}, ${o.label}: “${text}”`;
      if (/\b0 (lb|bullets|sets)/.test(text)) silent.add(`${at} is nothing`);
      for (const n of (last[3] || '').match(/\$\d+|\d+ [a-z]+|\ban? \w+/g) || []) if (res.includes(n)) silent.add(`${at} says ${n} twice`);
      for (const [what, d, name] of changes(b, h)) { if (!told(what, d, name, text)) silent.add(`${at} doesn’t say ${name || what} ${d}`); if (!warned(id, o, what, d, name)) traps.add(`${a.title}, ${o.label} (${o.hint || 'no hint'}): it can cost ${what}`); }
      if (res) assert.deepEqual([last[1], last[2]], [res, a.title], `${at} isn’t in the journal`);
    });
  }
  // The same for what a landmark holds.
  for (const s of new Set(T.stops.filter(s => s.kind === 'landmark').map(s => s.sub))) for (let k = 0; k < 30; k++) { const g = copy(g0); g.rs = k * 7919; g.leg = null; g.at = T.stops.findIndex(q => q.sub === s); const b = copy(g), text = Q.explore(g) + ' ' + (g.log.at(-1)[3] || ''); for (const [what, d, name] of changes(b, g)) if (!told(what, d, name, text)) silent.add(`${s}: “${text}” doesn’t say ${name || what} ${d}`); }
  assert.deepEqual([...silent].slice(0, 9), [], `${silent.size} answers changed something and didn’t say so`);
  assert.deepEqual([...traps], [], 'a hint doesn’t say what the answer can cost');
}

// What people say about a river: each once, with every way that meets it there, how far off it is, and what fording it says
// of the same depth. At every stop in five countries, dry and wet.
{ let said = 0; const REMARK = { 'You’ll get your knees wet': 'Drive through', 'That’s over your axles': 'Over the axles', 'That’s too deep to drive through': 'Too deep', 'I wouldn’t walk it for money': '(Much too deep|Over the wagon)' }, seen = {};
  for (const [seed, shape] of [...KNOWN.map(([seed, shape]) => [seed, shape]), [4021, 'continent']]) { const f = T.findTrail(seed, shape);
    T.stops.forEach((s, k) => { if (k === T.trail.end || !(T.trail.rem[T.stopCell(k)] < Infinity)) return; for (const wet of [.1, .5, 1]) { const g = Object.assign(G.newGame({ ...f, names, job: 'banker' }), { at: k, wet }), ways = G.waysOn(k, []), met = new Set(); if (!ways.length) return;
      for (const { t } of Q.talk(g)) { assert.doesNotMatch(t, /\b0 miles|\b1 miles|undefined/); const m = /^“(?:(Whichever way you go), you’ll|Going to (.*)\? Then you’ll) (?:meet (.*), (\d+) miles? out|have (.*) to cross first, right here)\. It was running ([\d.]+) feet deep this week(?:\.|, and) (.*)\.”$/.exec(t); if (!m) { assert.doesNotMatch(t, /feet deep/); continue; }
        said++; const [, all, to, name = m[5], at = 0, , ft, remark] = m, on = ways.filter(l => l.crossings.some(c => c.name === name && Math.round(c.at) === +at)).map(l => T.stops[l.to].name); assert.ok(!met.has(name + at), `“${t}” is said twice`); met.add(name + at);
        assert.deepEqual(all ? ways.map(l => T.stops[l.to].name) : to.split(' or '), on, `“${t}”, and it is on the way to ${on}`); seen[remark] = 1; assert.ok(REMARK[remark], t);
        const h = Object.assign(G.newGame({ ...f, names, job: 'banker' }), { at: k }); G.setOut(h, ways.find(l => l.crossings.length).to); const c = G.legOf(h).crossings[0]; h.leg.shoal = { [c.k]: ft / G.riverNow(h, c).depth }; G.push(h, 'river', { k: c.k }); assert.match(G.answers(h).opts[0].hint, new RegExp(`^${REMARK[remark]}`), `${ft} feet: “${remark}”`); } } }); }
  assert.ok(said > 500 && Object.keys(seen).length === 4, `${said} rivers, ${Object.keys(seen)}`); }

// A way says which boards are still to be found on it, by the same rule that finds them: going that way finds all of those,
// and no others. At every stop on the way across, with boards all along each way on, a few cells apart.
{ const f = T.findTrail(77, 'continent'), g = G.newGame({ ...f, names, job: 'banker' }), apart = (a, b) => Math.hypot(T.xOf(a) - T.xOf(b), T.yOf(a) - T.yOf(b)); let on = 0, off = 0;
  while (g.at !== T.trail.end) { const w = G.waysOn(g.at, g.been), l = w[g.been.length % w.length], cells = []; for (const c of w.flatMap(l => l.cells)) if (cells.every(q => apart(q, c) >= 5)) cells.push(c);
    g.marks = cells.map(c => ({ n: 'Moss', c, e: '', sent: 1 })); const said = G.boardsOn(g, l); on += said.length; off += g.marks.length - said.length;
    G.setOut(g, l.to); for (let n = 0; g.leg && n < 400; n++) { Object.assign(g, { oxen: 8, food: 900, ox: 100, halt: 0, cold: 0, pend: [] }); g.leg.over = l.crossings.map(c => c.k); g.party.forEach(p => { p.hp = 100; p.ail = null; }); G.tick(g); }
    assert.equal(g.leg, null); assert.deepEqual(g.marks.filter(m => m.found), said, `the boards found on the way to ${T.stops[l.to].name} aren’t the ones it said`); assert.deepEqual(G.boardsOn(g, l), [], 'a board that has been found is still said to be there'); }
  assert.ok(on > 50 && off > 20, `${on} boards passed, ${off} not`); }

// One of a thing is one of it, a warning counts who is left, and the line under a result doesn't lose an ox a second time.
{ const f = T.findTrail(77, 'continent'), after = (id, label, more = {}, rs = 1) => { const g = Object.assign(G.packUsual(G.newGame({ ...f, names, job: 'banker' })), more, { rs }); G.setOut(g, G.waysOn(g.at, g.been)[0].to); G.push(g, id, {}); const said = G.answer(g, G.answers(g).opts.findIndex(o => o.label === label)); return [said, g.log.at(-1)[3], g.oxen]; };
  assert.equal(after('fire', 'Save the food', { clothes: 0, bullets: 3 })[0], 'You got the food out. The fire got 1 bullet.'); assert.equal(after('fire', 'Save the food', { clothes: 1, bullets: 20 })[0], 'You got the food out. The fire got 1 set of clothes and 6 bullets, all at once.');
  { let one = 0; for (let rs = 0; rs < 60; rs++) { const g = Object.assign(G.newGame({ ...f, names, job: 'banker' }), { bullets: 1, rs: rs * 7919 }), said = G.wreck(g, .9, 'the river'); assert.doesNotMatch(said, /\b1 bullets/); one += / 1 bullet\b/.test(said); } assert.ok(one); }
  for (const [oxen, left] of [[1, 'no oxen'], [2, 'one ox'], [3, '2 oxen']]) assert.deepEqual(after('oxstray', 'Leave it', { oxen }).slice(0, 2), [`You went on with ${left}.`, '']);
  for (const [id, label, oxen] of [['oxlame', 'Keep moving', 7], ['oxlame', 'Keep moving', 1], ['hail', 'Get under the wagon', 7]]) { let lost = 0; for (let rs = 0; rs < 60; rs++) { const [said, line, left] = after(id, label, { oxen }, rs * 7919); if (left < oxen) { lost++; assert.equal(line, '', `“${said}” and then “${line}”`); } } assert.ok(lost, `no ox was lost to ${id}`); }
  for (let n = 1; n <= 5; n++) { const g = G.newGame({ ...f, names, job: 'banker' }), heard = new Set(); g.party.slice(n).forEach(p => { p.alive = false; }); G.push(g, 'preacher'); for (let k = 0; k < 40; k++) for (const q of G.answers(g).text.match(/“\w+ of you,”/g) || []) heard.add(q); assert.deepEqual([...heard], [`“${['One', 'Two', 'Three', 'Four', 'Five'][n - 1]} of you,”`]); } }

// The days in camp that a result has told already are counted off on the trail, the first to the last, and then the wagon
// goes on. A mend can take a try or two, a day each. The page can close and open again on any of them.
{ const after = (id, pick, rs, more = {}) => { const g = Object.assign(G.packUsual(G.newGame({ ...f0, names, job: 'banker' })), more, { rs }); G.setOut(g, G.waysOn(g.at, g.been)[0].to); g.leg.gone = 5; G.push(g, id, EVENTS[id].start?.(G.ctx(g)) || {}); for (let k = 0; g.pend.length && k < 9; k++) G.answer(g, pick(G.answers(g).opts)); return g; };
  const named = re => o => o.findIndex(o => re.test(o.label) && !o.off), seen = {}; let whole = 0;
  for (const [id, pick, more] of [['wheel', named(/mend/i), { wheels: 0 }], ['oxlame', named(/Rest it/)], ['lost', o => 0]]) for (let k = 0; k < 40; k++) { let g = after(id, pick, k * 7919, more), n = g.halt; if (!n) continue; const read = [];
    for (let d = 0; g.halt && !g.pend.length; d++) { read.push(G.campDay(g)); if (d % 2) g = copy(g); G.tick(g); } if (g.pend.length || g.over) continue; // somebody fell ill
    whole++; seen[`${id} ${n}`] = 1; assert.deepEqual(read, n === 1 ? ['In camp today. '] : Array.from({ length: n }, (_, d) => `In camp, day ${d + 1} of ${n}. `)); assert.equal(G.campDay(g), ''); }
  assert.deepEqual(Object.keys(seen).sort(), ['lost 1', 'lost 2', 'lost 3', 'oxlame 2', 'wheel 1', 'wheel 2', 'wheel 3', 'wheel 4']); assert.ok(whole > 90, `only ${whole} stays in camp were left in peace`); }

// The count of miles west never falls, whatever ways are taken. It has moved by the first stop, and is the whole trail at the
// far shore. On trail 286401 the first two stops used to count as nothing, 271 miles along.
{ for (let n = 0; n < 30; n++) { const seed = 3000 + n * 7411, f = T.findTrail(seed, T.shapeOf(seed)), g = G.newGame({ ...f, names, job: 'banker' }); let was = G.west(g); assert.equal(was, 0);
    for (let k = 0; g.at !== T.trail.end; k++) { const w = G.waysOn(g.at, g.been), l = w[(n + k) % w.length]; for (const c of l.cells.slice(1)) { g.path.push(c); const now = G.west(g); assert.ok(now >= was && now <= T.trail.miles, `trail ${seed}: ${was} miles west, and then ${now}`); was = now; } g.been.push(g.at); g.at = l.to; if (!k) assert.ok(was > 25, `trail ${seed}: ${was} miles west at ${T.stops[g.at].name}`); }
    assert.equal(was, T.trail.miles); }
  const g = G.newGame({ ...T.findTrail(286401, T.shapeOf(286401)), names, job: 'farmer' }), at = []; for (const to of ['Redwick', 'Marford']) { const l = G.waysOn(g.at, g.been).find(l => T.stops[l.to].name === to); g.path.push(...l.cells.slice(1)); g.been.push(g.at); g.at = l.to; at.push(Math.round(G.west(g))); } assert.deepEqual(at, [65, 139]); }

// The score lists only what counts for something, one of a thing by its own name, and adds up.
{
  const g = G.newGame({ ...T.findTrail(5, 'continent'), names, job: 'doctor', month: 4 }); Object.assign(g, { day: 100, oxen: 1, wheels: 1, axles: 0, tongues: 0, clothes: 1, bullets: 49, food: 24, money: 5 }); g.party.forEach((p, k) => { p.hp = k ? 100 : 5; });
  const s = G.score(g), said = s.rows.map(r => `${r[0]} ${r[1]}`); assert.deepEqual(said.slice(0, 7), ['4 in good health, 500 each', '1 in very poor health', '1 wagon', '1 ox', '1 spare part', '1 set of clothes', '5 dollars']);
  assert.ok(s.rows.every(r => r[2] > 0)); assert.equal(s.total, Math.round(s.rows.reduce((t, r) => t + r[2], 0) * s.times));
}

// The poster says who arrived and who didn't.
{ const { arrivals } = await import('../js/poster.js'), after = dead => { const g = G.newGame({ ...T.findTrail(5, 'continent'), names, job: 'banker' }); for (const k of dead) G.die(g, g.party[k], 'cholera'); G.end(g, dead.length < 5); return arrivals(g); };
  assert.equal(after([]), 'Ada, Burl, Clementine, Dot and Ezra all arrived.'); assert.equal(after([1]), 'Ada, Clementine, Dot and Ezra arrived. Burl did not.'); assert.equal(after([0, 1, 2, 4]), 'Dot arrived. Ada, Burl, Clementine and Ezra did not.'); assert.equal(after([0, 1, 2, 3, 4]), 'Ada, Burl, Clementine, Dot and Ezra set out. Nobody arrived.'); }

// Today's trail deals everybody the same luck: the same choices come out the same.
const f = T.findTrail(5, 'continent'), day = () => { const g = play(G.newGame({ ...f, names, job: 'doctor', month: 4, daily: '2026-12-24' })); return [g.day, g.over.there, g.over.score.total, g.log.length]; };
assert.deepEqual(day(), day());
console.log(`rules: ${crossings} crossings, ${arrived.sensible} of 40 careful ones arrived and ${arrived.careless} of 40 careless ones; ${answered} answers say what they changed`);
