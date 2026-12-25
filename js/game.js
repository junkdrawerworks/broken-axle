// The crossing itself: days, food, health, weather, rivers. No page in here, so test/rules.mjs can play it to the end
// again and again. Everything it keeps is in one plain object, g, which is also the save.
import { D, B, world, clamp, hash3, elevM, precip, realmMid, makeName, H } from './world.js';
import { trail, stops, stopCell, waysOn, speedAt, milesLeft, retrace, xOf, yOf, GOING } from './trail.js';
import { EVENTS } from './events.js';

export const TRADES = {
  banker: { label: 'Banker', money: 1600, times: 1, blurb: 'Sets out with $1,600.' },
  wheelwright: { label: 'Wheelwright', money: 1000, times: 1.5, blurb: '$1,000. Mends most breakdowns without a spare.' },
  doctor: { label: 'Doctor', money: 1000, times: 1.5, blurb: '$1,000. The sick lose half as much health.' },
  surveyor: { label: 'Surveyor', money: 800, times: 2, blurb: '$800. Starts with the whole map and never gets lost.' },
  farmer: { label: 'Farmer', money: 500, times: 3, blurb: '$500. Oxen stay strong, and food goes further.' },
};
export const PACES = [['Steady', 1], ['Hard', 1.28], ['Grueling', 1.55]];
export const RATIONS = [['Filling', 3], ['Meager', 2], ['Bare bones', 1.1]];
export const PARTS = { wheels: 'wagon wheel', axles: 'wagon axle', tongues: 'wagon tongue' };
export const PRICES = { oxen: 40, food: .2, clothes: 10, bullets: 2, wheels: 10, axles: 10, tongues: 10, medicine: 18 };
export const FOOD_MAX = 2000, OXEN_MAX = 12, CARRY = 120;
// Each illness: how it reads while somebody has it, as it starts and as what they died of; what one like it is called, if
// not a case; the health it takes a day, times how bad it is (see sicken); and how many days it lasts.
export const AILMENTS = {
  dysentery: { has: 'has dysentery', got: 'came down with dysentery', of: 'dysentery', hurt: 5, days: 9 },
  cholera: { has: 'has cholera', got: 'came down with cholera', of: 'cholera', hurt: 7.5, days: 7 },
  typhoid: { has: 'has typhoid', got: 'came down with typhoid', of: 'typhoid', hurt: 5.5, days: 11 },
  measles: { has: 'has the measles', got: 'came down with the measles', of: 'measles', hurt: 4, days: 9 },
  fever: { has: 'has a fever', got: 'came down with a fever', of: 'a fever', hurt: 4, days: 7 },
  leg: { has: 'has a broken leg', got: 'broke a leg', of: 'a broken leg', a: 'break', hurt: 3, days: 20 },
  arm: { has: 'has a broken arm', got: 'broke an arm', of: 'a broken arm', a: 'break', hurt: 2.2, days: 16 },
  snakebite: { has: 'has been bitten by a snake', got: 'was bitten by a snake', of: 'a snakebite', a: 'bite', hurt: 8, days: 5 },
  exhaustion: { has: 'has collapsed from exhaustion', got: 'collapsed from exhaustion', of: 'exhaustion', hurt: 3.5, days: 6 },
  frostbite: { has: 'has frostbite', got: 'got frostbite', of: 'frostbite', hurt: 4, days: 9 },
  heatstroke: { has: 'has heatstroke', got: 'got heatstroke', of: 'heatstroke', hurt: 6, days: 4 },
  thinair: { has: 'has altitude sickness', got: 'came down with altitude sickness', of: 'altitude sickness', hurt: 4.5, days: 4 },
};

// ------------------------------------------------------------------ chance: kept in the save, so a reload doesn't reroll
export function rnd(g) { g.rs = (g.rs + 0x6D2B79F5) | 0; let t = g.rs; t = Math.imul(t ^ t >>> 15, 1 | t); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
export const chance = (g, p) => rnd(g) < p;
export const between = (g, a, b) => a + Math.floor(rnd(g) * (b - a + 1));
export const one = (g, a) => a[Math.floor(rnd(g) * a.length)];
// What comes up again and again has several ways to be told. They are taken in turn, beginning with a different one on each
// trail, so nothing is told the same way twice running. Which one it is asks nothing of chance: a trail number still plays the
// same for everybody.
const nth = (g, what) => { const told = g.told || (g.told = {}); told[what] = (told[what] || 0) + 1; return hash3(g.seed, [...what].reduce((n, c) => n * 31 + c.charCodeAt(0) | 0, 7), 17) % 60 + told[what]; };
export const fresh = (g, what, ways) => ways[nth(g, what) % ways.length];

// Boards other people left beside the trail. Yours, and any that came with a link, join them (see newGame's marks).
const LEFT = [['Josiah Tunk', 'He said it was only a stream.'], ['Philippa Rudge', 'She told everyone it was edible.'], ['Old Marsh', 'The ox is fine.'], ['Wilhelmina Catt', 'Never did find the other boot.'], ['Amos Threlkeld', 'Took the cutoff.'], ['Name unknown', 'He had a good hat. We kept it.'], ['Dorothea Vine', 'She was right about the bridge.'], ['Barnaby Stope', '“One more mile.”'], ['Peg Larkin', 'Mended four axles. Not the fifth.'], ['Tobias Quill', 'Dysentery, as he always said it would be.'], ['Hester Boom', 'Could not be told about bears.'], ['Ephraim Gudge', 'He packed the piano himself.']];
function boards(seed) { const n = trail.cells.length, k0 = hash3(seed, 5, 5) % LEFT.length; return [.12, .31, .5, .67, .86].map((f, k) => { const [name, e] = LEFT[(k0 + k * 5) % LEFT.length]; return { n: name, e, c: trail.cells[Math.floor(n * (f + (hash3(seed, k, 6) % 100) / 1400))] }; }); }

export function newGame({ seed, shape, number = seed, names, job, month = 4, daily = null, luck = null, marks = [], sent = null }) {
  // The luck they set out with is the same for everybody on Today's trail, and for both of you on a trail that was sent. It is a
  // new one each time for a number that was typed.
  const doy = [0, 0, 0, 59, 90, 120, 151, 181][month] || 90, dealt = daily ? 7 : luck ?? ((Math.random() * 1e9) | 0);
  return {
    v: 1, seed, shape, number, daily, sent, job, day: 0, doy, luck: dealt, rs: hash3(seed, dealt, 3) | 0,
    party: names.map(n => ({ name: n, hp: 100, ail: null, left: 0, alive: true })),
    money: TRADES[job].money, oxen: 0, food: 0, clothes: 0, bullets: 0, wheels: 0, axles: 0, tongues: 0, medicine: 0,
    ox: 100, pace: 0, rations: 0, at: trail.start, been: [], reached: [], leg: null, halt: 0, camped: 0, rest: null, help: false, odo: 0,
    sky: { t: 12, kind: 'clear' }, drift: 0, wet: .35, cold: 0, snow: 0, tired: 0,
    path: [stopCell(trail.start)], maps: job === 'surveyor' ? 'all' : [], pend: [], log: [], graves: [], marks: marks.concat(boards(seed)).map(m => ({ ...m })), lastHunt: -99, stats: { hunted: 0, rivers: 0, shots: 0, wrecks: 0 }, over: null,
  };
}

// ------------------------------------------------------------------ where and when
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], LEN = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export function dateOf(g, day = g.day) { let d = (g.doy + day) % 365, m = 0; while (d >= LEN[m]) d -= LEN[m++]; return { d: d + 1, m, text: `${MONTHS[m]} ${d + 1}`, month: MONTHS[m] }; }
export const alive = g => g.party.filter(p => p.alive);
export const here = g => g.leg ? g.leg.cells[g.leg.k] : stopCell(g.at);
export const legOf = g => { const l = waysOn(g.at, g.been).find(l => l.to === g.leg.to); return l; };
export const toGo = g => g.leg ? Math.max(0, g.leg.miles - g.leg.gone) : 0;
export const finish = () => stops[trail.end];
// How far west they have come, of the trail's miles: the most that any place on their path has put behind them, by what the
// ways are chosen by (see waysOn). A quicker road can be a longer one, so counting the miles still to go could run backward.
export const west = (g, cells = []) => { const all = trail.rem[stopCell(trail.start)]; return Math.max(0, ...g.path.concat(cells).map(c => trail.miles * (1 - trail.rem[c] / all))); };
// The miles still to go: what is left of the trail's from there, or from the end of a way they might take, given its cells. The
// trail, the map and the ways on all count by it, so what a way says it leaves is what the other two say on getting there.
export const stillToGo = (g, cells) => trail.miles - Math.round(west(g, cells));
// The usual temperature (°C) at a cell on a day of the year: its yearly mean, swinging wider the further north it lies.
export function usual(cell, doy) { const y = yOf(cell) / H; return D.temp[cell] + (6 + 9 * (1 - y)) * Math.cos((doy - 205) / 365 * 2 * Math.PI) + 2; }
export const hotness = t => t > 36 ? 'Scorching' : t > 29 ? 'Hot' : t > 20 ? 'Warm' : t > 11 ? 'Mild' : t > 3 ? 'Cool' : t > -7 ? 'Cold' : 'Bitter cold';
export const SKY = { clear: 'clear', cloud: 'overcast', rain: 'rain', storm: 'heavy rain', snow: 'snow', blizzard: 'blizzard', fog: 'fog', dust: 'dust' };
export const feel = g => { const a = alive(g); return a.length ? a.reduce((t, p) => t + p.hp, 0) / a.length : 0; };
export const healthWord = hp => hp > 74 ? 'Good' : hp > 48 ? 'Fair' : hp > 24 ? 'Poor' : 'Very poor';

function weather(g) {
  const c = here(g); g.drift = g.drift * .75 + (rnd(g) - .5) * 5.5;
  const t = usual(c, g.doy + g.day) + g.drift, b = D.biome[c], wetness = clamp(precip(c) / 3400, .04, .6);
  const wasWet = ['rain', 'storm', 'snow', 'blizzard'].includes(g.sky.kind);
  let kind = 'clear', r = rnd(g);
  if (r < wetness * (wasWet ? 1.35 : .72)) kind = t < 0 ? (chance(g, .16) ? 'blizzard' : 'snow') : chance(g, .24) ? 'storm' : 'rain';
  else if ((b === B.DESERT || b === B.STEPPE) && chance(g, .05)) kind = 'dust';
  else if (chance(g, .035 + wetness * .06)) kind = 'fog';
  else if (chance(g, .28)) kind = 'cloud';
  g.sky = { t: Math.round(t * 10) / 10, kind };
  g.wet = clamp(g.wet * .9 + (kind === 'storm' ? .22 : kind === 'rain' ? .1 : .012), 0, 1);
  g.cold = clamp(g.cold + (t < -4 ? 1 : t < 0 ? .2 : -1.5), 0, 14);
  g.snow = clamp(g.snow + (kind === 'blizzard' ? 9 : kind === 'snow' ? 4 : 0) - (t > 0 ? t * .9 : 0) - .2, 0, 40);
}

// The journal: the day and what happened and, for something that was answered, its title and what it changed. The whole
// crossing is in it, to read at the end: the longest of 1,200 played by the tests' bot came to 112 entries.
const ENTRIES = 400;
export function say(g, text, title = '', line = '') { g.log.push(title || line ? [g.day, text, title, line] : [g.day, text]); if (g.log.length > ENTRIES) g.log.splice(0, g.log.length - ENTRIES); }
export function push(g, id, d = {}) { g.pend.push({ id, d }); }

// ------------------------------------------------------------------ the day
// One day goes by: weather, miles, food, health, then whatever happens. What needs an answer waits in g.pend.
export function tick(g, { rest = !!g.rest } = {}) {
  if (g.over || g.pend.length) return;
  aDay(g, rest); if (g.rest && (--g.rest.left <= 0 || g.over)) breakCamp(g);
}
function aDay(g, rest) {
  const bank = waitingAt(g), was = bank && riverNow(g, bank).depth;
  g.day++;
  weather(g); if (bank) drop(g, bank, was);
  const still = rest || g.halt > 0 || !g.leg; if (g.halt > 0 && !rest) g.halt--;
  let moved = 0;
  if (!still) moved = roll(g);
  g.lastMoved = moved;
  eat(g); bodies(g, still);
  oxen(g, still);
  if (!alive(g).length) return end(g, false);
  if (g.pend.some(p => p.id === 'river')) return;
  if (g.leg && g.leg.gone >= g.leg.miles - .01) return arrive(g);
  if (!still || rest === false) happen(g, still);
}

const SKY_GO = { clear: 1, cloud: 1, rain: .84, storm: .55, snow: .7, blizzard: .12, fog: .72, dust: .5 };
const HUNGER = 7; // the strength a day without food takes
const CAMPED = .72; // how much of what an illness takes on the road it takes in camp
export function pull(g) { return clamp(g.oxen / 4, 0, 1) * (.55 + .45 * g.ox / 100); }
// A board is passed where the wagon goes through a cell within two of it. The boards that are still to be found on a way:
const passes = (m, c) => Math.abs(xOf(m.c) - xOf(c)) < 2 && Math.abs(yOf(m.c) - yOf(c)) < 2;
export const boardsOn = (g, l) => g.marks.filter(m => !m.found && l.cells.some((c, k) => k && passes(m, c))); // not where it starts, which has been passed
function roll(g) {
  if (!g.oxen) return 0;
  const leg = legOf(g), L = g.leg;
  let time = PACES[g.pace][1] * SKY_GO[g.sky.kind] * pull(g) * (.92 + rnd(g) * .16) * (g.snow > 8 ? .72 : 1) * (g.wet > .75 ? .9 : 1), went = 0;
  const river = leg.crossings.find(c => !L.over.includes(c.k)), stopAt = river ? river.at : L.miles;
  while (time > 0 && L.gone < stopAt) {
    let k = L.k; while (k < leg.cells.length - 1 && leg.at[k + 1] <= L.gone + .001) k++;
    const next = Math.min(stopAt, k < leg.cells.length - 1 ? leg.at[k + 1] : L.miles), sp = speedAt(leg.cells[Math.min(k + 1, leg.cells.length - 1)], leg.cells[k]);
    const run = Math.min(next - L.gone, time * sp); L.gone += run; went += run; time -= run / sp;
    while (L.k < leg.cells.length - 1 && leg.at[L.k + 1] <= L.gone + .001) { L.k++; g.path.push(leg.cells[L.k]); const c = leg.cells[L.k], m = g.marks.findIndex(m => !m.found && passes(m, c)); if (m >= 0) { g.marks[m].found = true; push(g, 'grave', { m, way: nth(g, 'grave') }); time = 0; } }
    if (run < 1e-6) break;
  }
  g.odo += went;
  const b = leg.borders.find(b => !L.paid.includes(b.k) && b.at <= L.gone);
  if (b) { L.paid.push(b.k); push(g, 'border', { realm: b.realm, way: nth(g, 'border') }); }
  if (river && L.gone >= river.at - .01) {
    const r = riverNow(g, river);
    if (r.depth < 2.1 && !r.ice) { L.over.push(river.k); g.stats.rivers++; say(g, `Splashed across ${river.name}, ${r.depth.toFixed(1)} feet deep.`); }
    else push(g, 'river', { k: river.k });
  }
  return went;
}
// The food a day takes at these meals. A farmer makes it go further.
export const dailyFood = (g, meals = g.rations) => alive(g).length * RATIONS[meals][1] * (g.job === 'farmer' ? .85 : 1);
function eat(g) {
  const need = dailyFood(g);
  g.starved = g.food < need * .5 ? (g.starved || 0) + 1 : 0;
  g.food = Math.max(0, g.food - need);
  if (g.starved === 1) { g.dry = [g.day, Math.max(0, Math.round(trail.miles - west(g)))]; const cut = !!g.rest && g.rest.left > 1; push(g, 'hungry', cut ? { cut } : {}); if (cut) breakCamp(g); } // there's nothing left to rest on
}
function oxen(g, still) {
  const c = here(g), b = D.biome[c]; const grass = [0, 0, -4, -4, -.6, .1, .5, 2, 1, .8, -2.6, 1, .8, .2, -1.6, .4][b];
  g.ox = clamp(g.ox + grass + (still ? 4 : [-.2, -1.8, -3.8][g.pace]) + (g.snow > 6 ? -2 : 0) + (g.job === 'farmer' ? 1.3 : 0), 5, 100);
}
// What a day adds to everyone's health, or takes, before luck and illness: d in all, and base from the pace and the meals
// alone. And what is taking it, the worst first (why): the pace and the meals, against the easiest there are, having no
// food at all, the cold and the heat. bodies() goes by it, and so does the page, to say what is wearing people down.
const MEALS = [.5, -.6, -1.7], MILES = [0, -1.2, -2.7], COLD = 3.2, WEAKENING = -.5; // a day that takes more than that is wearing them down
export function strain(g, { still = false, starved = g.food < dailyFood(g) * .5 } = {}) {
  const n = alive(g).length, sets = n ? g.clothes / n : 0, t = g.sky.t, wet = ['rain', 'storm', 'snow', 'blizzard'].includes(g.sky.kind);
  let d = .22 + MEALS[g.rations] - (starved ? HUNGER : 0) + (still ? 2.6 : MILES[g.pace]); const base = d;
  const chill = Math.max(0, (7 - t) / 9) * (wet ? 1.35 : 1) * clamp(1.75 - sets * .8, .15, 1.75); d -= chill * COLD;
  if (t > 32) d -= (t - 32) * .28;
  if (g.sky.kind === 'storm' || g.sky.kind === 'blizzard') d -= .8;
  const why = [[still ? 0 : -MILES[g.pace], `${PACES[g.pace][0]} pace`], starved ? [HUNGER, 'no food'] : [MEALS[0] - MEALS[g.rations], `${RATIONS[g.rations][0].replace(' ', '-')} meals`], [chill * COLD, sets < 1 ? 'too few clothes' : 'the cold'], [(t - 32) * .28, 'the heat']];
  return { d, base, chill, why: why.filter(w => w[0] > .25).sort((a, b) => b[0] - a[0]).map(w => w[1].toLowerCase()) };
}
// What is wearing people down, two things at most, or nothing when they are holding steady or in camp.
export function weakening(g) { const { d, why } = strain(g, { still: g.halt > 0 }); return d < WEAKENING ? why.slice(0, 2) : []; }
// What the pace and the meals come to together, in a sentence, whatever the weather does.
export function prospect(g) {
  const { d, base } = strain(g), weeks = Math.round(100 / -base / 7), like = g.food < dailyFood(g) * .5 ? 'With no food' : 'Like this', fair = base - d > .25 ? ' in mild weather' : '';
  return base < WEAKENING ? `${like}, healthy people last about ${weeks > 8 ? 'two months' : weeks > 1 ? `${COUNT[weeks]} weeks` : 'a week'}${fair}.` : `${like}, people hold steady${fair}.`;
}
function bodies(g, still) {
  const c = here(g), t = g.sky.t, { d, chill } = strain(g, { still, starved: g.starved });
  for (const p of alive(g)) {
    const q = d + (rnd(g) - .5) * 1.4, ill = p.ail ? AILMENTS[p.ail].hurt * p.bad * (g.job === 'doctor' ? .5 : 1) * (still ? CAMPED : 1) * (p.dosed ? .6 : 1) : 0;
    p.hp = clamp(p.hp + q - ill, 0, 100);
    // An illness kills up to its last day, and hunger is the cause once it has been taking more than the illness for a while.
    if (p.hp <= 0) die(g, p, g.starved >= 2 && ill < HUNGER ? 'hunger' : '');
    else if (p.ail && --p.left <= 0) { say(g, `${p.name} is well again.`); p.ail = null; p.dosed = false; }
  }
  // Who falls ill: more likely run down, badly fed, or in hard country.
  const low = (100 - feel(g)) / 100; let odds = .03 + low * .07 + g.pace * .008 + g.rations * .006 + (chill > .7 ? .02 : 0) + (t > 34 ? .015 : 0);
  if (still) odds *= .5;
  if (chance(g, odds)) {
    const well = alive(g).filter(p => !p.ail); if (!well.length) return;
    const p = one(g, well), b = D.biome[c], e = elevM(c), w = [['dysentery', 3], ['cholera', 1], ['typhoid', 1.2], ['measles', 1], ['fever', 2], ['leg', .7], ['arm', .8], ['exhaustion', 1 + g.pace * 2 + low * 3], ['snakebite', t > 18 ? 1 : 0], ['frostbite', chill > .6 ? 6 : 0], ['heatstroke', t > 33 ? 6 : 0], ['thinair', e > 1800 ? 5 : 0]];
    if (b === B.JUNGLE || b === B.MARSH) { w[2][1] += 2; w[4][1] += 4; }
    sicken(g, p, pickW(g, w)); say(g, `${p.name} ${AILMENTS[p.ail].got}.`); push(g, 'sick', { who: p.name, ail: p.ail });
  }
}
export function pickW(g, w) { let t = 0; for (const x of w) t += x[1]; let r = rnd(g) * t; for (const x of w) if ((r -= x[1]) < 0) return x[0]; return w[0][0]; }
export function sicken(g, p, ail) { p.ail = ail; p.left = AILMENTS[ail].days; p.dosed = p.known = false; p.bad = .75 + rnd(g) ** 3 * 4; recall(p, ail); if (howBad(g, p) > 1) recall(p, 'close', AILMENTS[ail].of); }
// What somebody has been through, kept with them for the end (see became). Nothing on the way depends on it.
export function recall(p, what, v = ((p.past && p.past[what]) || 0) + 1) { (p.past || (p.past = {}))[what] = v; }
// How it will go for somebody who is ill if the wagon keeps going: 0, they'll be all right, 1, it will be hard on them, or
// 2, it will probably kill them. It is what the illness will take in the days it has left, against the health they have.
export function howBad(g, p) { const takes = AILMENTS[p.ail].hurt * p.bad * p.left * (g.job === 'doctor' ? .5 : 1) * (p.dosed ? .6 : 1) / Math.max(1, p.hp); return takes < .55 ? 0 : takes < 1.05 ? 1 : 2; }
export const BADLY = ['mild', 'bad', 'very bad'], ailing = (g, p) => `${AILMENTS[p.ail].of.replace(/^an? /, '').replace(/^./, c => c.toUpperCase())}, ${BADLY[howBad(g, p)]}`;
// How it will go, in words. Once they have had medicine, that is how it goes now, and before is how bad it was without. When
// it will probably kill them, it says what could still save them, and how many days it lasts.
export function outlook(g, p, { medicine = 'medicine', before = 2 } = {}) {
  const n = p.name, bad = howBad(g, p), it = `a ${BADLY[bad]} ${AILMENTS[p.ail].a || 'case'}`;
  if (p.dosed) return [`${n} should get over it now.`, `It’s ${bad < before ? `${it} now` : `still ${it}`}, but ${n} should live.`, `It’s still ${it}. Without a few days’ rest as well, ${n} will probably die.`][bad];
  return `It’s ${it}, ${[`and ${n} should get over it.`, `but ${n} should live.`, `with ${p.left === 1 ? '1 day' : `${p.left} days`} still to run. Without ${medicine}, or rest until it’s over, ${n} will probably die.`][bad]}`;
}
// Whether they will probably live if they rest until it's over: what the illness takes in camp and what the rest gives back, on
// these meals and in weather like today's, and how many days of it there is food for.
export function restingUp(g, p) {
  const takes = AILMENTS[p.ail].hurt * p.bad * (g.job === 'doctor' ? .5 : 1) * (p.dosed ? .6 : 1) * CAMPED, fed = Math.min(p.left, Math.floor(g.food / dailyFood(g)));
  return { fed, lives: p.hp + (strain(g, { still: true, starved: false }).d - takes) * p.left - HUNGER * (p.left - fed) > 0 };
}
// ------------------------------------------------------------------ hunting and steering, and the party doing both
// A hunt is over: what was shot is carried home, as much of it as anybody can, and the day is gone. Gives back what to say
// where the wagon had no room for it all.
export function huntOver(g, { lb, shots }) {
  const got = Math.min(CARRY, lb), before = g.food; g.bullets -= shots; g.stats.shots += shots; gain(g, 'food', got); g.stats.hunted += got; g.lastHunt = g.day; tick(g, { rest: true });
  const took = Math.round(Math.min(got, FOOD_MAX - before)); return took >= got ? '' : took ? ` The wagon had room for ${took}.` : ' The wagon had no room for it.';
}
export const scarce = g => g.day - g.lastHunt < 5; // too soon after the last one, so there is less about
// The wagon is over a river, having hit so many things on the way.
export function floated(g, k, hits) {
  crossed(g, k); return !hits ? 'You floated across without touching a thing. Nobody will believe you.' : hits === 1 && chance(g, .5) ? 'One good knock, a lot of shouting, and you were over.' : `You hit ${hits > 1 ? `${hits} things` : '1 thing'} on the way. ${wreck(g, Math.min(1, hits * .2), riverHere(g, k).name)}`;
}
// With the switch in the Menu on (g.help) whoever is healthiest does both. A hunt takes the same day, about eight bullets, and
// brings back 40 to 80 lb, or half that where game is scarce, when going yourself can bring back 120. A float hits two things at
// most, and the deeper the river the likelier.
export const ablest = g => alive(g).sort((a, b) => !!a.ail - !!b.ail || b.hp - a.hp)[0];
export function sendHunting(g) {
  const { name } = ablest(g), few = scarce(g), was = snap(g), shots = Math.min(g.bullets, between(g, 6, 10)), lb = Math.round(between(g, 40, 80) * (few ? .5 : 1) * Math.min(1, shots / 6)), fits = huntOver(g, { lb, shots });
  const text = `${name} went, and brought back ${lb} lb of meat for ${shots} ${shots > 1 ? 'bullets' : 'bullet'}. ${few ? 'You hunted near here lately, and word has gotten around.' : 'You’ll hear about every one of them.'}${fits}`;
  return { text, line: tell(g, was, 'Hunting', text) };
}
export function steered(g, k, depth) { const { name } = ablest(g), odds = clamp((depth - 1.6) * .11, .08, .5); return `${name} steered. ${floated(g, k, chance(g, odds) + chance(g, odds))}`; }
// How somebody died, to put after their name: died of cholera, or drowned in the river that was the cause.
export const fate = cause => /^drowning/.test(cause) ? cause.replace('drowning', 'drowned') : `died of ${cause}`;
export const diedOf = (name, cause) => `${name} ${fate(cause)}.`; // how the journal says it
export function die(g, p, cause, why) {
  if (!p.alive) return; p.alive = false; p.hp = 0; p.died = g.day;
  p.cause = cause || (p.ail ? AILMENTS[p.ail].of : g.starved ? 'hunger' : g.sky.t < -2 ? 'the cold' : 'exhaustion');
  g.graves.push({ n: p.name, c: here(g), day: g.day, cause: p.cause, e: '', why: why || costing(g, p) });
  say(g, diedOf(p.name, p.cause)); g.pend = g.pend.filter(e => !moot(g, e)); push(g, 'death', { who: p.name, cause: p.cause });
  if (g.rest && g.rest.who === p.name && !alive(g).some(q => q.ail && howBad(g, q) > 1)) breakCamp(g);
}
// What cost somebody their life, as things stood that day: what it was, and how much of it. Only what the game is sure of, and
// what it had shown them beforehand, so an illness counts once they have been asked about it. Otherwise nothing.
function costing(g, p) {
  const were = alive(g).length + 1, ill = p.ail && p.cause === AILMENTS[p.ail].of && !p.dosed && p.known, worn = strain(g, { still: !g.lastMoved, starved: false }).base < WEAKENING;
  if (p.cause === 'hunger') return g.dry && ['food', ...g.dry];
  if (ill && g.medicine >= 1) return ['medicine', g.medicine];
  if ((p.cause === 'the cold' || p.cause === 'frostbite') && g.clothes <= were) return ['clothes', g.clothes, were];
  if (p.cause === 'exhaustion' && worn) return ['pace', g.pace, g.rations];
  return ill ? ['none'] : null;
}
export function hurt(g, n, all = true) { for (const p of all ? alive(g) : [one(g, alive(g))]) { p.hp = Math.max(1, p.hp - n); } }
export function lose(g, what, n) { const k = Math.min(g[what], Math.round(n)); g[what] = Math.max(0, g[what] - k); return Math.round(k); }
export function gain(g, what, n) { n = Math.round(n); g[what] = what === 'food' ? Math.min(FOOD_MAX, g.food + n) : g[what] + n; return n; }

function happen(g, still) {
  if (still || g.pend.length || !g.leg) return;
  if (!g.oxen) return push(g, 'noox');
  if (g.day - (g.lastEv || -9) < 2 || !chance(g, .25)) return;
  const c = ctx(g), w = [];
  for (const id in EVENTS) { const e = EVENTS[id]; if (!e.w) continue; let k = e.w(c); if (k > 0) { if ((g.recent || []).includes(id)) k *= .12; w.push([id, k]); } }
  const id = pickW(g, w); g.lastEv = g.day; g.recent = [id, ...(g.recent || [])].slice(0, 9);
  push(g, id, { ...(EVENTS[id].start ? EVENTS[id].start(c) : {}), way: nth(g, id) }); // way: which of its tellings, if it has more than one
}
// What an event can see: the game, and the ground it is on.
export function ctx(g) {
  const cell = here(g), o = D.owner[cell], realm = o >= 0 && D.realms[o] ? D.realms[o] : null;
  return { g, cell, b: D.biome[cell], e: elevM(cell), t: g.sky.t, sky: g.sky.kind, realm, tongue: realm ? realm.tongue : 'vale', month: dateOf(g).m, rough: 1 / GOING[D.biome[cell]] };
}
export function answers(g) { const p = g.pend[0]; if (!p) return null; const e = EVENTS[p.id], c = ctx(g); return { id: p.id, title: typeof e.title === 'function' ? e.title(c, p.d) : e.title, text: e.text(c, p.d), opts: e.opts ? e.opts(c, p.d).filter(Boolean) : [{ label: 'Go on' }] }; }
// Answers the event in front. Gives back what came of it, to read, or '' when there's nothing more to say. The line that
// goes under it is in the journal with it (see tell).
export function answer(g, k) {
  const p = g.pend[0], c = ctx(g), a = answers(g), o = a.opts[k], was = snap(g); g.pend.shift();
  let res = o.go ? o.go(c, p.d) : ''; if (g.halt > was.halt) g.camped = g.halt;
  for (const q of g.party) if (q.ail && !g.pend.some(e => e.id === 'sick' && e.d.who === q.name)) q.known = true; // whoever is ill, and isn't still to be asked about, has been
  if (typeof res === 'object' && res) { if (res.said) say(g, res.said, a.title); return res; } // { play: 'raft' }, a game first, or { play: 'camp' }, a rest to be seen out
  if (res || !g.pend.some(q => q.id === p.id)) tell(g, was, a.title, res); // unless the same thing is about to be asked again
  if (!alive(g).length) end(g, false);
  return res || '';
}

// ------------------------------------------------------------------ what changed
// What came of something tells the story, and the line under it says what changed, in plain words, less whatever the
// story has said already. Take snap(g) first, then tell() writes both in the journal and gives back the line.
export const snap = g => ({ ...g, party: g.party.map(p => ({ ...p })), pend: g.pend.slice() });
export function tell(g, was, title, text) { const line = tally(was, g, text); if (text || line) say(g, text, title, line); return line; }
export const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'], many = (n, a, b) => n > 1 ? `${n} ${b}` : `${/^[aeiou]/.test(a) ? 'an' : 'a'} ${a}`;
export const days = n => n === 1 ? 'a day' : `${COUNT[n] || n} days`;
// Each thing in the wagon: how to say that n of it went, or came, and what in the story means that it has been said.
const THINGS = {
  food: [n => `${n} lb of food gone`, n => `You gained ${n} lb of food`, /\blb\b|pounds/],
  money: [n => `$${n} spent`, n => `You gained $${n}`, /\$\d/],
  bullets: [n => `${n} ${n > 1 ? 'bullets' : 'bullet'} used`, n => `You gained ${many(n, 'bullet', 'bullets')}`, /bullet/],
  medicine: [n => `${n} ${n > 1 ? 'boxes' : 'box'} of medicine used`, n => `You gained ${many(n, 'box of medicine', 'boxes of medicine')}`, /medicine/],
  oxen: [n => `You lost ${many(n, 'ox', 'oxen')}`, n => `You gained ${many(n, 'ox', 'oxen')}`, /\b(an|one|\w+ elderly) ox\b|two oxen|\btook [^.]* oxen\b|That leaves|last one|went on with|One bolted/],
};
for (const [k, a, b] of [['clothes', 'set of clothes', 'sets of clothes'], ['wheels', 'wheel', 'wheels'], ['axles', 'axle', 'axles'], ['tongues', 'tongue', 'tongues']]) THINGS[k] = [n => `You lost ${many(n, a, b)}`, n => `You gained ${many(n, a, b)}`, new RegExp(a.split(' ').pop())];
export function tally(was, g, text = '') {
  const out = [], n = g.day + g.halt - was.day - was.halt, lived = g.day > was.day; // days that have gone by took their own food and health
  if (n > 0 && !new RegExp(`\\b(${n === 1 ? 'a|all|whole' : COUNT[n]}|${n}) days?\\b`, 'i').test(text)) out.push(n === 1 ? '1 day' : `${n} days`);
  for (const k in THINGS) { const d = Math.round(g[k] - was[k]), [went, came, said] = THINGS[k]; if (d && !(lived && k === 'food') && !said.test(text)) out.push(d < 0 ? went(-d) : came(d)); }
  for (const p of g.pend) if (['wheel', 'axle', 'tongue'].includes(p.id) && !was.pend.some(q => q.id === p.id) && !new RegExp(`${p.id} broke|broke an? ${p.id}`).test(text)) out.push(`${p.id === 'axle' ? 'An' : 'A'} ${p.id} is broken`);
  if (!lived) {
    const now = alive(g).map(p => [p, was.party[g.party.indexOf(p)]]);
    for (const [p, q] of now) if (p.ail && p.ail !== q.ail) {
      if (!text.includes(AILMENTS[p.ail].of)) out.push(`${p.name} ${AILMENTS[p.ail].has}`);
      // How bad it is, unless they are about to be asked about, which says it.
      if (!g.pend.some(e => e.id === 'sick' && e.d.who === p.name)) out.push(outlook(g, p, { medicine: g.medicine ? 'medicine, which is under Wagon' : 'medicine' }));
    }
    const treated = ([p, q]) => p.ail && p.dosed && !q.dosed; for (const [p, q] of now.filter(treated)) out.push(outlook(g, p, { before: howBad(was, q) })); // the strength it gave them is in that
    const down = now.filter(([p, q]) => q.hp - p.hp > .5), up = now.filter(([p, q]) => p.hp - q.hp > .5 && !treated([p, q])), names = a => a.map(([p]) => p.name), ox = g.oxen ? g.ox - was.ox : 0;
    let team = ox < -1 ? 'the oxen are weaker' : ox > 1 && !/pulling much better/.test(text) ? 'the oxen are stronger' : '';
    if (down.length > 1) { out.push(`Everyone is weaker${ox < -1 ? ', and so are the oxen' : ''}`); if (ox < -1) team = ''; }
    else if (down.length && !text.includes('is hurt')) out.push(`${names(down)} ${down[0][1].hp - down[0][0].hp < 9 ? 'is weaker' : 'is hurt'}`);
    if (up.length && !/feels better/.test(text)) out.push(up.length > 2 || (up.length > 1 && up.length === now.length) ? 'Everyone feels better' : `${list(names(up))} ${up.length > 1 ? 'feel' : 'feels'} better`);
    if (team) out.push(team[0].toUpperCase() + team.slice(1));
  }
  return out.map(t => t.replace(/\.?$/, '.')).join(' ');
}

// ------------------------------------------------------------------ rivers
// Rain and spring melt bring a river up. On every dry day at its bank it goes down by DROP, as far as its usual depth and no
// further, and what it has gone down by is in g.leg.fell. It is `high` while there is that much to wait for.
const DROP = .25;
export function riverNow(g, r) {
  const c = r.cell, mean = D.temp[c], doy = (g.doy + g.day) % 365, melt = mean < 10 && doy > 80 && doy < 175 ? 1.28 : 1;
  const size = (1.45 + 1.0 * Math.log2(r.flow / 24)) * ((g.leg && g.leg.shoal && g.leg.shoal[r.k]) || 1), full = size * melt * (.78 + g.wet * .55), usual = size * (.78 + .35 * .55);
  const depth = Math.max(.6, Math.min(full, Math.max(usual, full - ((g.leg && g.leg.fell && g.leg.fell[r.k]) || 0))));
  return { name: r.name, depth, full, usual, high: depth - usual > .15, width: Math.round(55 * Math.sqrt(r.flow / 24) * (.9 + g.wet * .3) / 5) * 5, ice: g.cold > 6 && r.flow < 700, flow: r.flow };
}
const waitingAt = g => g.leg && legOf(g).crossings.find(r => !g.leg.over.includes(r.k) && r.at - .01 <= g.leg.gone), DRY = ['clear', 'cloud', 'fog', 'dust'];
function drop(g, r, was) { if (!DRY.includes(g.sky.kind)) return; const fell = g.leg.fell || (g.leg.fell = {}), { full, usual } = riverNow(g, r); fell[r.k] = Math.max(0, Math.min(full - usual, Math.max(fell[r.k] || 0, full - was + DROP))); }
// How deep that is for a wagon: 0, it can drive through, 1, over the axles, 2, too deep, and somebody can drown from here on
// (see wreck), 3, much too deep, or 4, over the wagon. It goes by the depth as it is shown, so one number is one answer.
export const howDeep = depth => [2.6, 3.2, 4.5, 6].filter(ft => +depth.toFixed(1) >= ft).length;
export const riverHere = (g, k) => legOf(g).crossings.find(c => c.k === k);
export function crossed(g, k) { g.leg.over.push(k); g.stats.rivers++; }
// A crossing that went wrong: how bad runs from 0 to 1. `why` is what cost whoever drowns, if something did (see costing).
export function wreck(g, how, name, why) {
  const lost = []; g.stats.wrecks++;
  const f = lose(g, 'food', g.food * how * (.4 + rnd(g) * .4)); if (f) lost.push(`${f} lb of food`);
  for (const [w, s, m] of [['clothes', 'set of clothes', 'sets of clothes'], ['wheels', 'wheel', 'wheels'], ['axles', 'axle', 'axles'], ['medicine', 'box of medicine', 'boxes of medicine']]) if (g[w] && chance(g, how * .75)) { const n = lose(g, w, 1 + rnd(g) * g[w] * how); if (n) lost.push(`${n} ${n > 1 ? m : s}`); }
  if (g.bullets && chance(g, how)) { const n = lose(g, 'bullets', g.bullets * how * .6); if (n) lost.push(n > 1 ? `${n} bullets` : '1 bullet'); }
  if (g.oxen > 1 && chance(g, how * .8)) { const n = lose(g, 'oxen', 1 + (how > .6 ? 1 : 0)); if (n) lost.push(n > 1 ? `${n} oxen` : 'an ox'); }
  let t = lost.length ? `The river took ${list(lost)}.` : 'Everything got wet, and nothing was lost.';
  if (chance(g, (how - .35) * .55)) { const p = one(g, alive(g)); die(g, p, `drowning in ${name}`, why); t += ` ${p.name} drowned.`; }
  return t;
}
export const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];

// ------------------------------------------------------------------ stops
export function setOut(g, to) {
  const l = waysOn(g.at, g.been).find(l => l.to === to);
  g.leg = { to, gone: 0, k: 0, miles: l.miles, over: [], paid: [], cells: l.cells }; g.lastEv = g.day;
  say(g, `Left ${stops[g.at].name} for ${stops[to].name}, ${Math.round(l.miles)} miles.`);
}
function arrive(g) {
  const to = g.leg.to, last = stopCell(to); if (g.path[g.path.length - 1] !== last) g.path.push(last); // a hair's breadth short counts as there, before the wagon is on the last cell of the way
  g.been.push(g.at); g.reached.push([to, g.day]); g.at = to; g.leg = null; g.halt = 0; g.seenStop = false;
  say(g, `Reached ${stops[to].name}.`);
  if (to === trail.end) end(g, true); else push(g, 'arrive', {});
}
// What a stop sells, and for how much. Prices climb away from the coast you left, and way stations charge for being there.
// The outfitter at the start has everything: nobody can set out without oxen.
export const atStart = g => g.at === trail.start && !g.been.length;
export function shop(g) {
  const s = stops[g.at], far = 1 - clamp(trail.rem[s.i] / trail.rem[stopCell(trail.start)], 0, 1), up = { capital: 1, city: 1.05, town: 1.2, village: 1.45, post: 1.65 }[s.kind];
  if (!up) return null;
  const first = atStart(g), k = first ? 1 : up * (1 + far * .45), has = { capital: 9, city: 9, town: 8, village: 5, post: 6 }[s.kind], out = {};
  const all = ['food', 'bullets', 'clothes', 'oxen', 'medicine', 'wheels', 'axles', 'tongues'];
  all.forEach((w, n) => { const stock = first || n < 1 || (hash3(s.i, n, g.been.length + 1) % 9) < has; if (stock) out[w] = Math.round(PRICES[w] * k * (w === 'food' ? 100 : 4)) / (w === 'food' ? 100 : 4); });
  return out;
}
export const LOT = { food: 50, bullets: 20, clothes: 1, oxen: 2, medicine: 1, wheels: 1, axles: 1, tongues: 1 };
export const lotPrice = (w, p) => w === 'food' ? p * 50 : p;
const priceOf = (g, w) => (shop(g) || {})[w]; // nothing, for what isn't sold here
// Why no more of something can be bought: 'full' for a wagon or a team that can't take it, 'money', 'none' for what isn't
// sold here, or nothing at all when it can.
export function noMore(g, w) { const p = priceOf(g, w); return !p ? 'none' : (w === 'food' && g.food + LOT.food > FOOD_MAX) || (w === 'oxen' && g.oxen + LOT.oxen > OXEN_MAX) ? 'full' : g.money + 1e-6 < lotPrice(w, p) ? 'money' : ''; }
export function buy(g, w, n = 1) {
  for (let i = 0; i < n; i++) { if (noMore(g, w)) return i; g.money = Math.round((g.money - lotPrice(w, priceOf(g, w))) * 100) / 100; g[w] += LOT[w]; }
  return n;
}
export function unbuy(g, w, had) { const p = priceOf(g, w); if (!p || g[w] - LOT[w] < had) return false; g[w] -= LOT[w]; g.money = Math.round((g.money + lotPrice(w, p)) * 100) / 100; return true; }
// ------------------------------------------------------------------ trading with whoever is there
// A day's asking around at a stop brings one person, who gives food for one thing of yours, or one thing for some of your
// food, and sooner something you are short of than not. They only ask for what can be spared: not an ox out of a team of six,
// or anybody's only clothes, or the last two weeks' food. What they give is worth about a quarter less than what they get,
// at a shop's prices, and the day has to be eaten through as well, so it's no way to live. Nobody trades in bullets, which
// cost next to nothing and are worth several pounds of meat each.
const PEOPLE = [['A carter', 'He'], ['A schoolteacher', 'She'], ['A drover', 'He'], ['A widow with two wagons', 'She'], ['A trapper', 'He'], ['A midwife', 'She'], ['A tinker', 'He'], ['A cook', 'She']];
const inFood = k => PRICES[k] / LOT[k] / PRICES.food; // what one of something is worth, in pounds of food
export function spare(g) {
  const n = alive(g).length, food = Math.min(150, g.food - dailyFood(g) * 14), over = { oxen: 6, clothes: n, medicine: 0, wheels: 0, axles: 0, tongues: 0 };
  return { food: food < 50 ? 0 : food, things: Object.keys(over).filter(k => g[k] > over[k]) };
}
export function anOffer(g) {
  const n = alive(g).length, { food, things } = spare(g), rate = .65 + rnd(g) * .2, all = [], short = (k, a, b, c) => g[k] < a ? c : g[k] < b ? 1 : .3, hungry = short('food', dailyFood(g) * 25, dailyFood(g) * 50, 6);
  const need = { oxen: g.oxen < 4 ? 6 : g.oxen < 6 ? 1 : 0, clothes: short('clothes', n, n * 2, 3), medicine: short('medicine', 1, 3, 2), wheels: short('wheels', 1, 2, 1.5), axles: short('axles', 1, 2, 1.5), tongues: short('tongues', 1, 2, 1.5) };
  for (const k in need) {
    const gives = Math.floor(inFood(k) * rate / 5) * 5, wants = Math.ceil(inFood(k) / rate / 5) * 5;
    if (things.includes(k) && g.food + gives <= FOOD_MAX) all.push([{ want: k, n: 1, give: 'food', m: gives }, hungry]); if (need[k] && wants <= food) all.push([{ want: 'food', n: wants, give: k, m: 1 }, need[k]]);
  }
  if (!all.length) return null; const [who, they] = one(g, PEOPLE); return { ...pickW(g, all), who, they };
}
// The day, and then whoever it brought, once anybody who died in it has been buried.
export function askAround(g) { pass(g, 1); if (g.over) return; const k = g.pend.findIndex(p => p.id !== 'death'); g.pend.splice(k < 0 ? g.pend.length : k, 0, { id: 'trade', d: anOffer(g) || {} }); }

// What the outfitter packs for each trade when asked for the usual.
const [RICH, FAIR, THIN, POOR] = [[8, 1500, 10, 160, 2, 2, 1, 5], [6, 1100, 8, 100, 1, 1, 1, 4], [6, 1000, 7, 80, 1, 1, 0, 2], [4, 800, 5, 60, 0, 1, 0, 1]];
const USUAL = { banker: RICH, wheelwright: FAIR, doctor: FAIR, surveyor: THIN, farmer: POOR };
export function packUsual(g) { ['oxen', 'food', 'clothes', 'bullets', 'wheels', 'axles', 'tongues', 'medicine'].forEach((k, i) => { while (g[k] < USUAL[g.job][i] && buy(g, k)); }); return g; }

// A save from an older version, or a damaged one, made fit to go on from. The country it is in has to be grown first.
export function mend(g) {
  // Asking for the usual where something was out of stock used to lose count of the money. What the usual leaves, then.
  if (!Number.isFinite(g.money)) g.money = packUsual(newGame({ ...g, names: ['Anybody'] })).money;
  if (g.leg && !legOf(g)) { g.leg = null; g.halt = 0; say(g, `The way on was gone, so you went back to ${stops[g.at].name}.`); }
  g.pend = g.pend.filter(p => p.id in EVENTS && !moot(g, p) && (p.id !== 'river' || (g.leg && riverHere(g, p.d.k))));
  return g;
}

// Days in camp because of an answer. On the trail they go by as the wagon would have (see tick). At a stop, or with a
// river still to cross, they go by now, with whatever else is waiting put aside until they have. Gives back how many did.
export function stay(g, n) {
  if (g.rest) { makeCamp(g, n); return 0; } // in camp already
  if (g.leg && !g.pend.some(p => p.id === 'river')) { g.halt += n; return 0; }
  return pass(g, n);
}
// Those days are counted off on the trail, since what came of the answer has told them already: day 1 of 3, not 3 more.
export const campDay = g => !g.halt ? '' : g.camped > 1 ? `In camp, day ${g.camped - g.halt + 1} of ${g.camped}. ` : 'In camp today. ';
// Days that go by now, whatever else is waiting. It is put aside until they have. Gives back how many did.
export function pass(g, n) {
  const from = g.day, aside = later(g.pend); g.pend = []; camp(g, n); if (!g.over) g.pend.push(...aside.filter(p => !moot(g, p)));
  return g.day - from;
}
const later = pend => pend.map(p => p.id === 'river' ? { ...p, d: { ...p.d, said: '' } } : p); // the river will have moved since anyone measured it
// A rest that is seen out a day at a time (see tick), and can be cut short. It is all in g.rest: the days left of it, and what
// was waiting when it began, put aside until it is over. Whatever there is to ask about people is asked first, and what breaks
// into the rest is answered before it goes on. Breaking camp leaves nothing of it, and nothing owed. The journal said what a
// long rest was for, so it says when one is broken before then.
export const ASK = ['sick', 'hungry', 'death'];
// A rest until somebody's illness is over (who) is over as well if they die, unless somebody else is as badly ill.
export function makeCamp(g, n, who = '') { if (g.rest) { if (n > g.rest.left) Object.assign(g.rest, { left: n, who }); return; } g.rest = { left: n, who, aside: later(g.pend.filter(p => !ASK.includes(p.id))) }; g.pend = g.pend.filter(p => ASK.includes(p.id)); }
export function breakCamp(g) { const r = g.rest, p = r && r.left > 0 && alive(g).find(p => p.name === r.who && p.ail); g.rest = null; if (p) say(g, `You broke camp early, with ${p.name} still ${AILMENTS[p.ail].a ? 'hurt' : 'ill'}.`); if (r && !g.over) g.pend.push(...r.aside.filter(p => !moot(g, p))); }
// Nobody needs asking about somebody who has died.
const moot = (g, p) => p.id === 'sick' && !g.party.some(q => q.name === p.d.who && q.alive);
export function camp(g, days) { for (let i = 0; i < days && !g.pend.length && !g.over; i++) tick(g, { rest: true }); }
export function dose(g, p) { if (g.medicine < 1 || !p.ail || p.dosed) return false; g.medicine--; p.dosed = true; p.left = Math.ceil(p.left * .7); p.hp = Math.min(100, p.hp + 5); return true; }

// ------------------------------------------------------------------ the wagon of whoever sent the trail
// A trail somebody sent you comes with their own crossing of it, in g.sent: the name of their first traveler (by), their score, how
// many of the five were left and the days it took (how), the day of the year they left (out), the stops they made after the
// first, each with the day they reached it (way) and, if they were lost between two, the next one and how far along they were (on).
// Where the two of you came through the same stop, this says when they did. It goes by the date, which is on the sign.
export const wagonOf = by => `${by || 'Somebody'}’s wagon`;
export function met(g) {
  const { by, out, way } = g.sent || {}, stop = way && way.find(([k]) => k === g.at); if (!stop) return '';
  const n = g.doy + g.day - out - stop[1], date = dateOf({ doy: out }, stop[1]).text;
  return `${wagonOf(by)} ${n > 0 ? `came through here on ${date}, ${days(n)} ahead of you.` : n ? `won’t get here until ${date}. You’re ${days(-n)} ahead.` : 'came through here today too. You’re even.'}`;
}
// Their way on the map of the country it is in, or nothing if it can't be drawn. What a link says of it may not be so.
// Somebody who arrived made the last stop. Somebody who was lost never did, though they may have been in sight of it.
export const theirWay = sent => { const made = sent && sent.way && sent.way.map(([k]) => k), path = made && retrace(made, sent.on); return path && (made[made.length - 1] === trail.end) === (sent.how[1] > 0) ? path : null; };
// What a link says of your own: only when it can be drawn again from that to the cell, since a wrong line is worse than none.
export function ownWay(g) {
  const on = g.leg ? [g.leg.to, g.leg.k] : undefined, path = retrace(g.reached.map(([k]) => k), on);
  return path && path.length === g.path.length && path.every((c, k) => c === g.path[k]) ? { way: g.reached, on } : {};
}

// ------------------------------------------------------------------ the end
export function end(g, there) { g.over = { there, day: g.day, date: dateOf(g).text }; g.pend = g.pend.filter(p => p.id === 'death'); if (there) g.over.score = score(g); }
// The one plain line about what cost them, for the end: whatever cost the most people, and of two that cost as many, the first
// here. Nothing if nobody died, or the game isn't sure.
const COST = {
  medicine: q => { const { n, why: [, boxes] } = q.reduce((a, b) => b.why[1] > a.why[1] ? b : a); return `There ${boxes > 1 ? `were ${COUNT[boxes] || boxes} boxes` : 'was a box'} of medicine in the wagon when ${n} died.`; },
  food: ([{ why: [, day, miles] }], g) => `The food ran out on ${dateOf(g, day).text}, ${miles === 1 ? '1 mile' : `${miles.toLocaleString('en-US')} miles`} short.`,
  river: ([{ n, why: [, name, depth] }]) => `${name[0].toUpperCase() + name.slice(1)} was ${depth.toFixed(1)} feet deep when you drove in, and ${n} drowned.`,
  clothes: ([{ n, cause, why: [, sets, were] }]) => `${!sets ? 'There were no warm clothes in the wagon' : sets < were ? `There ${sets > 1 ? `were ${COUNT[sets]} sets` : 'was one set'} of clothes for ${COUNT[were]} people` : 'Nobody had a change of clothes'} when ${n} ${fate(cause)}.`,
  pace: ([{ n, why: [, pace, meals] }]) => { const eat = meals && `${RATIONS[meals][0].toLowerCase().replace(' ', '-')} meals`; return `You were ${pace ? `going at a ${PACES[pace][0].toLowerCase()} pace${eat ? ` on ${eat}` : ''}` : `living on ${eat}`} when ${n} died of exhaustion.`; },
  none: q => `There was no medicine in the wagon when ${list(q.map(q => q.n))} died.`,
};
export function cost(g) {
  const by = k => g.graves.filter(q => q.why && q.why[0] === k), [k] = Object.keys(COST).filter(k => by(k).length).sort((a, b) => by(b).length - by(a).length);
  return k ? COST[k](by(k), g) : '';
}
// What became of everybody who arrived. Somebody with something to remember has a line about it, the rarest first, and no two of
// them the same one. Everybody else has one of the ten. A doctor who sets out is one already, so doesn't become one.
const FATES = ['opened a wheelwright’s, and never sold a bad axle.', 'took up farming, and complained about it for forty years.', 'became mayor, by one vote.', 'wrote a book about the crossing. Everyone in it is braver.', 'built a house with no wheels on it whatsoever.', 'kept the oxen.', 'went back for the piano.', 'ran the ferry, and charged a fair price for it.', 'never went anywhere again, happily.', 'taught school, and began every year with the bear.'];
const LATER = {
  stairs: () => ', who fell down the stairs in the ruins, built a house with only one floor.',
  jumped: () => ', who had to jump from the wagon, walked beside every one after that.',
  thinair: () => ', who had altitude sickness, settled at sea level, and had it measured.',
  frostbite: () => ', who had frostbite, opened a shop that sold stoves, and kept them all lit.',
  heatstroke: () => ', who had heatstroke, went into the ice business.',
  nocake: () => ' still says the birthday was fine.',
  often: n => `, who was ill ${COUNT[n] || n} times on the way, became a doctor, to save time.`,
  walked: ([n, part]) => `, who walked ${days(n)} for a ${part}, kept three more in the barn.`,
  bear: () => ', who was knocked flat by a bear, told the story for years. The bear grew.',
  leg: () => ', who broke a leg on the way, ran for sheriff and won.',
  twice: ([n, what]) => `, who had ${what} ${n > 2 ? `${COUNT[n] || n} times` : 'twice'}, opened a well.`,
  snakebite: () => ', who was bitten by a snake, kept the shortest grass in town.',
  arm: () => ', who broke an arm on the way, took up the fiddle to show it worked.',
  stung: () => ' still doesn’t keep bees.',
  cake: () => ', who had a birthday on the trail, never had a better cake, or a worse one.',
  argued: ([who, on]) => ` settled next door to ${who}. They still argue about ${on}.`,
  close: what => `, who nearly died of ${what}, never missed a birthday after that.`,
  close2: () => ', who wasn’t expected to live, had nineteen grandchildren.',
  exhaustion: () => ', who collapsed on the way, slept until noon ever after.',
};
export function became(g) {
  const a = alive(g), said = new Set();
  return a.map((p, k) => {
    const past = { ...p.past }, n = Object.keys(AILMENTS).reduce((t, k) => t + (AILMENTS[k].a ? 0 : past[k] || 0), 0), well = ['cholera', 'typhoid', 'dysentery'].find(k => past[k] > 1);
    if (n > 3 && (g.job !== 'doctor' || p !== g.party[0])) past.often = n; if (well) past.twice = [past[well], well]; if (past.close) past.close2 = 1; if (past.argued && !a.some(q => q.name === past.argued[0])) delete past.argued;
    const what = Object.keys(LATER).find(k => past[k] && !said.has(k)); said.add(what); return [p.name, what ? LATER[what](past[what]) : ` ${FATES[(hash3(g.seed, g.day, 2) + k * 3) % FATES.length]}`];
  });
}
// What a trail is called: its number, and the day it was everybody's, if it was.
// The number the trail was asked for by. A number with no trail in it takes the next one that has, and that one, typed, can be
// a country of another shape, so it's the first that brings this country back.
export const numberOf = g => g.number || g.seed;
export const trailName = g => { const [y, m, d] = (g.daily || '').split('-').map(Number); return `Trail ${numberOf(g)}${m ? `, the trail for ${MONTHS[m - 1]} ${d}, ${y}` : ''}`; };
export function score(g) {
  const rows = [], a = alive(g), add = (n, one, many, pts) => { if (n > 0 && Math.round(pts) > 0) rows.push([n, n === 1 ? one : many, Math.round(pts)]); }; // nothing that counts for nothing
  for (const w of ['Good', 'Fair', 'Poor', 'Very poor']) { const n = a.filter(p => healthWord(p.hp) === w).length, each = { Good: 500, Fair: 400, Poor: 300, 'Very poor': 200 }[w]; add(n, `in ${w.toLowerCase()} health`, `in ${w.toLowerCase()} health, ${each} each`, n * each); }
  add(1, 'wagon', '', 50); add(g.oxen, 'ox', 'oxen', g.oxen * 4); add(g.wheels + g.axles + g.tongues, 'spare part', 'spare parts', (g.wheels + g.axles + g.tongues) * 2);
  add(g.clothes, 'set of clothes', 'sets of clothes', g.clothes * 2); add(g.bullets, 'bullet', 'bullets', Math.floor(g.bullets / 50)); add(Math.round(g.food), 'lb of food', 'lb of food', Math.floor(g.food / 25)); add(Math.floor(g.money), 'dollar', 'dollars', Math.floor(g.money / 5));
  const early = a.length ? Math.max(0, 335 - ((g.doy + g.day) - 0)) : 0; add(early, 'day ahead of December, for the pick of the land', 'days ahead of December, for the pick of the land', early * 3);
  const sum = rows.reduce((t, r) => t + r[2], 0); return { rows, sum, times: TRADES[g.job].times, total: Math.round(sum * TRADES[g.job].times) };
}
export { waysOn, stops, trail, milesLeft, makeName, realmMid };
