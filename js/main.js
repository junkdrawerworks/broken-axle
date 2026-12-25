// The page: screens in the panel under the picture, the picture itself, and the save.
import { W, H, B, clamp, fmtInt, hash3, world } from './world.js';
import * as T from './trail.js';
import * as G from './game.js';
import * as Q from './towns.js';
import { INKS, look, freshView, ease, draw, mix } from './scene.js';
import { drawMap, fit } from './map.js';
import { hunt } from './hunt.js';
import { raft } from './raft.js';
import { sfx, setSound, unlock } from './sound.js';
import { poster } from './poster.js';
import { guardEdges } from './edge-guard.js';

const $ = s => document.querySelector(s), panel = $('#panel'), scene = $('#scene'), chart = $('#chart'), sheet = $('#sheet');
const SITE = 'https://broken-axle.junkdrawer.works/', SAVE = 'broken-axle.v1', TODAY = 'broken-axle.today.', BOOK = 'broken-axle.record', LOST = 'broken-axle.lost', GRAVES = 'broken-axle.graves', PREFS = 'broken-axle.prefs';
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, keep = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; /* private window, or full: the game plays on unsaved */ } };
// What's kept, when it is what the game keeps there. Anything else counts as nothing, and stays as it is until something new is saved over it.
const isMap = o => !!o && typeof o === 'object' && !Array.isArray(o);
const saved = (key = SAVE) => { const s = load(key, null); return isMap(s) && Array.isArray(s.party) && s.party.length && Array.isArray(s.pend) && Number.isInteger(s.seed) && Number.isFinite(s.day + s.doy) ? s : null; };
// Today's trail has a place of its own, one for each day, so it and any other crossing can both be under way. One from an earlier day stays
// until it is finished or given up. Here they are, the latest first.
const placeOf = daily => daily ? TODAY + daily : SAVE;
const dailies = () => { let keys = []; try { keys = Object.keys(localStorage); } catch { /* storage blocked */ } return keys.filter(k => k.startsWith(TODAY)).sort().reverse().map(k => { const s = saved(k); return s && isDay(s.daily) && k === placeOf(s.daily) && s; }).filter(Boolean); };
const crossings = (k, by) => { const b = load(k, []); return Array.isArray(b) ? b.filter(r => isMap(r) && Number.isFinite(r[by])) : []; }, book = () => crossings(BOOK, 'score'), lost = () => crossings(LOST, 'miles'); // the ones that arrived, and the ones nobody finished
const boards = () => { const o = load(GRAVES, {}); return isMap(o) ? o : {}; }, boardsAt = (key, all = boards()) => Array.isArray(all[key]) ? all[key].filter(isMap) : [];
// The boards in each country: yours, and those that came with a trail somebody sent you, marked `sent`, so that they are
// there however you come back to it. There is room for 12 in a country and for 40 countries. When that runs out the ones you
// were sent go first, and none of them ever pushes out one of yours.
const sameBoard = (a, b) => a.n === b.n && a.c === b.c && a.e === b.e;
function keepBoards(key, more) {
  const all = boards(), had = boardsAt(key, all), fresh = more.filter(m => !m.sent || !had.some(q => sameBoard(q, m))); if (!fresh.length) return;
  const list = had.concat(fresh), own = list.filter(m => !m.sent).slice(-12), sent = list.filter(m => m.sent); all[key] = sent.slice(Math.max(0, sent.length + own.length - 12)).concat(own);
  for (let ks; (ks = Object.keys(all)).length > 40;) delete all[ks.find(k => boardsAt(k, all).every(m => m.sent)) ?? ks[0]];
  keep(GRAVES, all);
}
// Builds elements. Everything goes in as text, never as HTML: names and epitaphs can arrive in a link.
function h(tag, props = {}, ...kids) { const [t, ...cls] = tag.split('.'), e = document.createElement(t); if (cls.length) e.className = cls.join(' '); for (const [k, v] of Object.entries(props)) { if (v === undefined || v === null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v); } for (const c of kids.flat(9)) if (c || c === 0) e.append(c); return e; }
const btn = (label, on, { hint, go, off, press } = {}) => h(go ? 'button.go' : 'button', { onclick: on, disabled: !!off, 'aria-pressed': press === undefined ? null : String(press) }, h('span', {}, label), hint && h('small', {}, hint));
const put = (el, ...kids) => el.replaceChildren(...kids.flat(9).filter(Boolean)), show = (...kids) => {
  put(panel, kids); panel.scrollTop = 0; shownAt = performance.now(); const head = panel.querySelector('h2'), board = !panel.querySelector('input') && panel.querySelector('.board');
  // The focus reads out the heading. What's told is the first thing under it, the board in the grass if there is one, and the line that says what changed.
  if (mode !== 'trail') { const said = e => e && e.textContent, full = e => /[.!?…]”?$/.test(said(e)) ? said(e) : `${said(e)}.`; tell([said(panel.querySelector('p')), said(panel.querySelector('p.line')), board && `On the board: ${[...board.children].map(full).join(' ')}`].filter(Boolean).join(' ')); }
  focusOn(head); // the heading, not a button: a Space meant for the last screen mustn't answer this one
};
// Tells somebody who is listening to the page what they can't see change. It is emptied first, so that the same words twice
// are still news, and again some seconds later, so that nobody reading on to the end of the page comes to them there.
let telling = 0, words = ''; const tell = (text, wait = 60) => {
  const live = $('#live'); clearTimeout(telling); live.textContent = ''; words = text.trim(); if (words) telling = setTimeout(() => { live.textContent = words; telling = setTimeout(() => { live.textContent = ''; }, 8000); }, wait);
};
// Gives something the focus where it is, without scrolling to it. A heading can only have it this way, not from Tab.
const focusOn = e => { if (!e) return; if (!e.matches('a, button, input, canvas')) e.tabIndex = -1; e.focus({ preventScroll: true }); };
const called = (el, label) => [...el.querySelectorAll('button')].find(b => b.firstChild.textContent === label); // a button, by what it says
const calm = matchMedia('(prefers-reduced-motion: reduce)'); let keyed = matchMedia('(pointer: fine)').matches; // there's likely to be a keyboard, or one has been used
let shownAt = 0, sheetAt = 0; // when the screen and the sheet came up
const acts = (...kids) => h(kids[0].matches('.link') ? 'div.acts.back' : 'div.acts', {}, ...kids); // the buttons that stay at the foot of the panel, with the way back beside them if there is one
const UPTO5 = ['', 'one', 'two', 'three', 'four', 'five'], plural = (n, a, b = a + 's') => `${fmtInt(n)} ${n === 1 ? a : b}`;
const dollars = v => '$' + v.toFixed(2).replace(/\d(?=\d{3}\.)/, '$&,').replace(/\.00$/, ''); // $884, $16.50, $1,600

let g = null, view = null, mode = 'title', running = false, timer = 0, prefs = load(PREFS, null), incoming = null, cut = false; if (!isMap(prefs)) prefs = { sound: true }; if (!Array.isArray(prefs.names) || prefs.names.length !== 5) delete prefs.names; setSound(prefs.sound);
let kept = true; const UNKEPT = 'This browser isn’t keeping your crossing. It ends when you close the page.'; // storage blocked, or full
// The crossing that is open, or a finished one until it is left, so the page can close on the ending and open on it again. `at` is
// the place it is kept in (see placeOf).
// The record book is written with the save that has the ending in it, and only then, so no crossing is in it twice.
const save = () => { if (!g || elsewhere()) return; if (g.over && !g.booked) { g.booked = 1; enter(); } kept = keep(at, g); if (kept) mine = onDisk(); };
const leave = () => { if (onDisk() === mine) keep(at, null); g = null; view = titleView(); dress(view); }; // its last town and its sea go with it
// The same crossing can be open in two windows, and the one left behind mustn't write over the other. `mine` is what this
// page last read or wrote. Anything else there came from another window: nothing is written, and the screen says so.
let at = SAVE, mine = null; const onDisk = () => { try { return localStorage.getItem(at); } catch { return mine; } }, openAt = key => { at = key; mine = onDisk(); };
function elsewhere() {
  if (onDisk() === mine) return false;
  if (!(g.over && g.booked)) setTimeout(wentOn); // whatever is calling finishes first. An ending is left to be read.
  return true;
}
function wentOn() {
  if (!g || busy) return; const key = at, s = saved(key), same = s && s.seed === g.seed && s.job === g.job && s.party.every((p, k) => g.party[k] && p.name === g.party[k].name);
  pause(); onClose = null; closeSheet(); g = null; camped = { days: 0, news: '' }; mode = 'elsewhere'; chrome();
  show(h('h2', {}, 'Another window'), h('p', {}, !s ? 'This crossing was finished or given up in another window.' : !same ? 'Another crossing was begun in another window, and it has taken this one’s place.' : s.over ? 'This crossing went on in another window, and it has ended there.' : `This crossing went on in another window. It has reached ${G.dateOf(s).text} there.`),
    h('div.opts', {}, s && btn(s.over ? 'See how it ended' : `Go on from ${G.dateOf(s).text}`, () => resume(key), { go: 1 }), btn('Title page', title, { go: !s })));
}
addEventListener('storage', e => { if (e.key !== null && e.key !== SAVE && !e.key.startsWith(TODAY)) return; if (g) elsewhere(); else if (mode === 'title' && sheet.hidden) title(); });

// ------------------------------------------------------------------ the picture
const sizeOf = el => ({ w: el.clientWidth, h: el.clientHeight });
function context(el) { const { w, h } = sizeOf(el), d = Math.min(2, devicePixelRatio || 1), W2 = Math.round(w * d), H2 = Math.round(h * d); if (el.width !== W2 || el.height !== H2) { el.width = W2; el.height = H2; } const c = el.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); return c; }
const MILE = 9; // how far the near ground moves for a mile, before scaling
const NIGHTS = ['thief', 'wolves', 'goodcamp', 'fiddle'], PARTS_GO = ['axle', 'wheel', 'tongue']; // what happens by the fire, and what brings the wagon to a stop
let last = 0, busy = false, vel = 0, T0 = 0, after = null; // after: the event that has just been answered, while its result is up
function titleView() { return Object.assign(freshView(0, { biome: B.GRASS, relief: innerWidth < 700 ? .85 : .58, rough: .5, high: 900, cold: 8, wet: 500 }), { mood: .1, going: 1, sun: innerWidth < 900 ? [.87, .5] : [.1, .46] }); } // before any country has been grown
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(.05, (now - last) / 1000 || 0); last = now; T0 += dt; if (busy || document.hidden || !view) return;
  const { w, h } = sizeOf(scene); if (!w || !h) return; const v = view, S = h / 400;
  if (g && mode !== 'title') {
    ease(v, look(G.here(g)), dt); const ev = g.pend[0], near = (a, b, r) => a + (b - a) * (1 - Math.exp(-dt * r));
    // The sea: behind for the first 60 miles, and ahead for the last 70. A view that was only just made has it there already.
    const out = G.atStart(g), home = g.leg ? g.leg.to === T.trail.end : g.at === T.trail.end, sea = v.met ? near : (a, b) => b; v.met = true;
    v.east = sea(v.east, out ? g.leg ? clamp(1 - g.leg.gone / 60, 0, 1) : 1 : 0, 1.2); v.west = sea(v.west, home ? g.leg ? clamp(1 - G.toGo(g) / 70, 0, 1) : 1 : 0, 1.2);
    v.sky = g.sky.kind; v.snow = near(v.snow, g.snow, 1); v.party = G.alive(g).length; v.oxen = g.oxen; v.narrow = w < 600;
    const walking = running && !ev && (g.lastMoved || 0) > .2; vel = near(vel, walking ? g.lastMoved * MILE / (DAY / 1000) : 0, 5); v.going = vel > 4; v.scroll -= vel * dt * (calm.matches ? .3 : 1); v.wheel += vel * dt * .075;
    // What's happening is in the picture while its screen is up, and a night stays dark until what came of it has been read.
    const up = mode === 'event' ? after || ev : null, camped = mode === 'rest' || (running && g.halt > 0 && g.lastMoved === 0) || !!(up && NIGHTS.includes(up.id)), bad = ev && PARTS_GO.includes(ev.id); if (bad) v.part = ev.id; v.broke = near(v.broke, bad ? 1 : 0, 6); if (v.broke < .004) v.broke = 0;
    v.dark = near(v.dark, camped ? 1 : 0, 4); v.camp = near(v.camp, camped ? 1 : 0, 6); v.mood = near(v.mood, .5 + .4 * Math.sin(g.day * .42 + 5), 1.4);
    v.river = near(v.river, ev && ev.id === 'river' ? 1 : 0, 3.4); v.ice = !!(ev && ev.id === 'river' && G.riverNow(g, G.riverHere(g, ev.d.k)).ice); v.grave = near(v.grave, ev && (ev.id === 'grave' || ev.id === 'death') || (g.over && !g.over.there) ? 1 : 0, 5);
    // Where you're going comes up on the left; where you've been drops back to the right.
    const px = MILE * S, togo = g.leg ? G.toGo(g) : 0, gone = g.leg ? g.leg.gone : 0; const at = g.leg ? (togo < gone ? [T.stops[g.leg.to], w * .27 - togo * px] : [T.stops[g.at], w * .27 + gone * px]) : [T.stops[g.at], w * .27];
    v.stop = at[0]; const want = at[1]; v.stopAt = Math.abs(want - v.stopAt) > w * 1.4 || !g.leg ? want : near(v.stopAt, want, 5); if (v.stopAt < -260 * S) v.stop = null;
    dress(v);
  } else if (!calm.matches && mode !== 'elsewhere') { v.scroll -= 26 * dt; v.wheel += dt * 2; v.mood = .1 + .03 * Math.sin(T0 * .05); }
  if (sheet.hidden && mode !== 'ways') draw(context(scene), w, h, v, T0); // under a sheet or the ways map nobody can see it
}
let dressed = '';
function dress(v) { const I = INKS[v.biome].ink; if (I === dressed) return; dressed = I; const s = document.documentElement.style, hex = c => '#' + c.map(q => Math.round(q).toString(16).padStart(2, '0')).join(''); s.setProperty('--ink', I); s.setProperty('--ink2', hex(mix(I, '#8fa3a0', .2))); $('meta[name=theme-color]').content = I; }
function sign() { const s = $('#sign'); if (!g || mode === 'title' || busy) { s.hidden = true; return; } s.hidden = false; s.firstChild.textContent = G.dateOf(g).text; s.lastChild.textContent = g.day ? `${G.hotness(g.sky.t)}, ${G.SKY[g.sky.kind]}` : 'Setting out'; }
function chrome() { $('#name').hidden = mode !== 'title' && mode !== 'setup'; $('#b-map').hidden = !g || mode === 'title' || busy; $('#b-menu').hidden = !g || mode === 'title' || busy; sign(); chart.hidden = mode !== 'ways'; }

// ------------------------------------------------------------------ title
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const seedOf = day => { const [y, m, d] = day.split('-').map(Number); return hash3(y, m * 40 + d, 1866) % 90000 + 1000; };
const isDay = d => { const [y, m, n] = typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) ? d.split('-').map(Number) : [], t = new Date(y, m - 1, n); return t.getMonth() === m - 1 && t.getDate() === n; };
const trailFor = d => { const [y, m, n] = d.split('-').map(Number); return d === today() ? 'today’s trail' : `the trail for ${G.MONTHS[m - 1]} ${n}${y === new Date().getFullYear() ? '' : `, ${y}`}`; };
const foot = () => h('footer.jd-foot', {}, h('a', { href: 'https://junkdrawer.works/' }, 'Part of junkdrawer.works'), ' · ', h('a', { href: 'https://junkdrawer.works/privacy.html' }, 'Privacy'));
let drawnOn = ''; // the day the title page was drawn: left open overnight, it is drawn again when it's looked at. Empty until it has been drawn once
function title(said) {
  pause(); mode = 'title'; g = null; camped = { days: 0, news: '' }; view = titleView(); dressed = ''; dress(view); chrome();
  const again = drawnOn, old = saved(), alive = s => s.party.filter(p => p.alive).length, arrived = s => `${alive(s) ? `${alive(s)} of ${s.party.length}` : 'Nobody'} arrived, day ${s.day}`, left = s => `${plural(alive(s), 'traveler')} left`, day = drawnOn = today(), done = book().filter(r => r.daily === day).sort((a, b) => b.score - a.score)[0];
  const daily = s => btn(s.over ? `See how ${trailFor(s.daily)} ended` : `Go on with ${trailFor(s.daily)}, day ${s.day}`, () => resume(placeOf(s.daily)), { go: first === s, hint: s.over ? arrived(s) : left(s) }), begun = dailies(), now = begun.find(s => s.daily === day), first = !incoming && (old || now || begun[0]);
  show(
    typeof said === 'string' && h('p', {}, said), cut && h('p', {}, 'That link was cut short, so the trail in it is lost. Ask for it again.'),
    incoming && h('div', {}, h('p', {}, `${incoming.by && incoming.sent ? G.wagonOf(incoming.by) : incoming.by || 'Somebody'} ${!incoming.sent ? 'sent you a trail.' : `${crossedIt(incoming.sent.how)}.${incoming.g.length ? ` They left ${plural(incoming.g.length, 'grave')} beside it.` : ''}`}`), h('div.opts', {}, btn('Cross the same trail', () => setup({ seed: incoming.s, shape: incoming.h, number: incoming.n, daily: incoming.d, luck: incoming.l, marks: incoming.g, sent: incoming.sent }), { go: 1, hint: (incoming.d || incoming.l !== undefined) && 'With the luck they had' }))),
    !incoming && h('p', {}, 'Five people, one wagon, and 2,000 miles of country that isn’t on any map. It’s never the same country twice.'),
    h('div.opts', {},
      old && btn(old.over ? 'See how it ended' : `Go on from ${G.dateOf(old).text}`, () => resume(), { go: first === old, hint: old.over ? arrived(old) : `${left(old)}, day ${old.day}` }),
      btn('Set out across new country', () => setup({}), { go: !first && !incoming }),
      now ? daily(now) : btn('Today’s trail', () => { const d = today(); setup({ seed: seedOf(d), daily: d }); }, { hint: done ? `Your best: ${fmtInt(done.score)}` : 'The same country for everyone' }),
      begun.filter(s => s !== now).map(daily)),
    h('div.row.fit', { style: 'margin-top:8px' }, h('button', { onclick: record }, 'Record book'), h('button', { onclick: how }, 'How it works'), soundButton()), foot()); if (again) focusOn($('#name')); else tell(''); // as it opens, the page is read from the top
}
// How a crossing went, from what a link says of it. It was their wagon that got there: the traveler it is called after may be in one of the graves.
const crossedIt = ([score, left, days], it = 'this trail') => left ? `crossed ${it} in ${plural(days, 'day')} with ${left} of 5 left, and scored ${fmtInt(score)}` : `got ${plural(days, 'day')} along ${it}, and no farther`;
function resume(key = SAVE) {
  const s = saved(key); if (!s) return title(); openAt(key);
  growing(() => {
    try { if (T.findTrail(s.seed, s.shape).seed !== s.seed) throw new Error('not the country this crossing is in'); g = G.mend(s); view = freshView(G.here(g)); view.scroll = -hash3(g.day, 3) % 5000; g.help = !!prefs.help; place(); }
    catch (e) { console.warn(e); title(`Your crossing from ${G.dateOf(s).text} wouldn’t open. It’s still kept, so try again another day.`); }
  });
}
function growing(then) { show(h('h2', {}, 'Growing the country'), h('p', {}, 'Raising mountains, letting the rivers find the sea, naming the towns.')); setTimeout(then, 60); }

// ------------------------------------------------------------------ setting out
const NAMES = ['Ada', 'Burl', 'Clementine', 'Dot', 'Ezra', 'Fern', 'Gus', 'Hattie', 'Ike', 'Junia', 'Kit', 'Lottie', 'Moss', 'Nell', 'Otis', 'Pearl', 'Quill', 'Rufus', 'Sadie', 'Tuck', 'Una', 'Vern', 'Winnie', 'Zeke', 'Birdie', 'Cyrus', 'Effie', 'Linus', 'Maude', 'Silas'];
const five = () => { const a = NAMES.slice(), o = []; while (o.length < 5) o.push(a.splice(Math.random() * a.length | 0, 1)[0]); return o; };
function setup(o) {
  mode = 'setup'; chrome(); const back = h('button.link', { onclick: title }, 'Back');
  show(h('h2', {}, 'What did you do before this?'), h('p.dim', {}, 'Less money makes the crossing harder, and worth more. First time? Be a banker.'), h('div.opts.two', {}, Object.entries(G.TRADES).map(([k, t]) => btn(t.label, () => who({ ...o, job: k }), { hint: `${t.blurb} Score ×${t.times}.` }))), back);
}
function who(o) {
  // Tapping a name selects it, so typing puts another in its place, and Enter goes to the next one.
  const prev = prefs.names || five(), ins = prev.map((n, i) => h('input', { type: 'text', value: n, maxLength: 12, 'aria-label': i ? `Traveler ${i + 1}` : 'You', autocomplete: 'off', autocapitalize: 'words', enterKeyHint: i < 4 ? 'next' : 'done', onfocus: e => { const x = e.target; setTimeout(() => { if (document.activeElement === x) x.select(); }); }, onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); i < 4 ? ins[i + 1].focus() : e.target.blur(); } } })); let month = 4;
  for (const x of ins) for (const k of ['autocorrect', 'spellcheck']) x.setAttribute(k, k === 'spellcheck' ? 'false' : 'off'); // no phone should make Dot into Dog
  const seg = h('div.seg', {}, [[3, 'March'], [4, 'April'], [5, 'May'], [6, 'June'], [7, 'July']].map(([m, n]) => h('button', { 'aria-pressed': String(m === month), onclick: e => { month = m; for (const b of seg.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); say.textContent = SAY[m]; tell(SAY[m]); } }, n)));
  const SAY = { 3: 'Cold and muddy at first, with time to spare before winter.', 4: 'When most people go. High rivers, good grass after.', 5: 'Rivers are dropping. You’ll want to keep moving.', 6: 'Easy going until autumn catches up with you.', 7: 'You’ll meet winter somewhere, probably on a hill.' }, say = h('p.dim', { style: 'margin-top:6px' }, SAY[4]);
  // Only one crossing is kept in each place, so this one would end the one that is there. What would be lost is said first, before there's
  // anything to fill in, and again if it's another by then: one can be begun in another window.
  const atStake = () => { const under = saved(placeOf(o.daily)); return under && !under.over ? `${under.party[0].name}’s party ${under.day ? `is on day ${under.day}, with ${UPTO5[under.party.filter(p => p.alive).length]} left` : 'hasn’t left yet'}. Going to the outfitter ends that crossing.` : ''; }, lost = h('p', { hidden: !atStake() }, atStake());
  const num = h('input', { type: 'number', min: 1, max: 9999999, inputMode: 'numeric', enterKeyHint: 'go', placeholder: 'Any', 'aria-label': 'Trail number', onkeydown: e => { if (e.key === 'Enter') set(); }, oninput: () => { bad.textContent = ''; } }), bad = h('p.why', { role: 'alert' });
  // A number means the same trail for everybody, so one that isn't a trail's is asked for again, not made into another.
  const asked = () => (!num.value && !num.validity.badInput ? 0 : /^\d+$/.test(num.value) && +num.value >= 1 && +num.value <= 9999999 ? +num.value : -1);
  const set = () => { if (asked() < 0) { bad.textContent = 'A trail number is a whole number from 1 to 9,999,999.'; num.focus(); return; } const now = atStake(); if (now && now !== lost.textContent) { lost.textContent = now; lost.hidden = false; lost.scrollIntoView({ block: 'nearest' }); tell(now); return; } const seen = new Set(), names = ins.map((x, i) => { let n = x.value.trim() || prev[i] || NAMES[i]; while (seen.has(n)) n += ' II'.slice(0, 3); seen.add(n); return n; }); prefs.names = names; keep(PREFS, prefs); begin({ ...o, names, month, seed: o.seed || asked() || (Math.random() * 900000 | 0) + 1000 }); };
  show(h('h2', {}, 'Who’s going?'), lost, h('div.names', {}, ins, h('button', { onclick: () => { const n = five(); n.forEach((n, i) => { ins[i].value = n; }); tell(`${G.list(n)}.`); } }, 'Other names')), h('p.dim.small', { style: 'margin-top:6px' }, 'The first name goes in the record book.'), h('h3', {}, 'When will you leave?'), seg, say,
    !o.seed && h('div', {}, h('h3', {}, 'Trail number'), num, bad, h('p.dim.small', { style: 'margin-top:6px' }, 'Leave it empty for new country, or type a number to cross one again.')),
    acts(h('button.link', { onclick: () => setup(o) }, 'Back'), h('div.opts', {}, btn('To the outfitter', set, { go: 1 }))));
}
function begin(o) {
  growing(() => {
    const t = T.findTrail(o.seed, o.shape || T.shapeOf(o.seed)), key = t.seed + t.shape, old = boardsAt(key), came = (o.marks || []).map(m => ({ n: m[0], c: m[1], e: m[2], sent: 1 })).filter(m => !old.some(q => sameBoard(q, m)));
    const sent = !o.sent || G.theirWay(o.sent) ? o.sent : { ...o.sent, way: null, on: undefined }; // a way that isn't one in this country is no way at all
    keepBoards(key, came); g = G.newGame({ ...o, ...t, sent, number: o.number || o.seed, marks: came.concat(old.map(m => m.sent ? m : { ...m, mine: 1 })) }); incoming = null; cut = false; try { if (location.hash) history.replaceState(null, '', location.pathname + location.search); } catch { /* framed */ }
    view = freshView(G.here(g)); g.help = !!prefs.help; sfx.start(); openAt(placeOf(g.daily)); save(); shop();
  });
}

// ------------------------------------------------------------------ stops
// A screen that comes up by itself can put a button where Stop was a moment ago, so for that moment taps on it go by.
// After the player's own tap nothing waits, but the second tap of a double tap never answers for them (see twice).
let quiet = 0; panel.addEventListener('click', e => { if (performance.now() < quiet) { e.stopPropagation(); e.preventDefault(); } }, true);
const comeUp = () => { quiet = performance.now() + (g.pend[0] && g.pend[0].id === 'death' ? 600 : 350); place(); }, twice = () => performance.now() - shownAt < 260;
function place() { // whichever screen the game is at
  clearTimeout(timer); if (g.over && !g.pend.some(p => p.id === 'death')) return ending(); // everyone gets a board before the end is told
  if (g.pend.length) return event(); if (g.rest) return inCamp(); if (g.leg) return trailScreen(); return stopScreen();
}
function stopScreen() {
  pause(); mode = 'stop'; chrome(); const s = T.stops[g.at], sells = G.shop(g), start = G.atStart(g), look1 = s.kind === 'landmark' && !(g.looked || []).includes(g.at), worst = G.alive(g).filter(p => p.ail && !p.dosed).sort((a, b) => G.howBad(g, b) - G.howBad(g, a))[0], has = G.spare(g);
  show(h('h2', {}, s.name), h('p.dim', { style: 'margin-top:-4px' }, Q.subtitle(s), '.'), h('p', {}, Q.describeStop(g)), G.met(g) && h('p.line', {}, G.met(g)), partyRow(), stores(),
    h('div.opts.two', {}, btn(start ? 'Choose a way west' : 'Choose the way on', ways, { go: 1, hint: g.oxen ? '' : 'You need oxen first', off: !g.oxen && !!sells }), look1 && btn('Look around', () => note(s.name, Q.explore(g), place, lastLine()), { hint: { ruin: 'It may pay off. Somebody may get hurt', cave: 'It may pay off. Somebody may fall ill' }[s.sub] }), sells && btn(start ? 'Outfitter' : 'Buy supplies', shop, { hint: `${dollars(Math.floor(g.money))} left` }), btn('Ask about the road', talkScreen), btn('See who’ll trade', () => { if (twice()) return; G.askAround(g); save(); place(); }, has.food || has.things.length ? { hint: 'A day. They’ll want something of yours' } : { hint: 'You have nothing to spare', off: true }), h('div.pair', {}, btn('Rest here', restScreen, { hint: G.feel(g) < 60 ? 'Everyone is run down' : '' }), btn('Wagon', wagonSheet, { hint: worst && g.medicine ? `${worst.name} could use medicine` : '' })), !sells && btn('Hunt', huntScreen, { hint: g.help && g.bullets ? `${G.ablest(g).name} goes. A day and about ${plural(Math.min(8, g.bullets), 'bullet')}` : `${plural(g.bullets, 'bullet')}`, off: !g.bullets })));
}
function talkScreen() { show(h('h2', {}, 'What people say'), h('div.talk', {}, Q.talk(g).map(t => h('p', {}, h('b', {}, t.who[0].toUpperCase() + t.who.slice(1) + ': '), t.t))), h('div.opts', {}, btn('Back', stopScreen, { go: 1 }))); save(); }
const WARES = { food: ['Food', 'lb'], oxen: ['Oxen', ''], clothes: ['Clothes', ''], bullets: ['Bullets', ''], wheels: ['Spare wheels', ''], axles: ['Spare axles', ''], tongues: ['Spare tongues', ''], medicine: ['Medicine', ''] };
const EACH = { food: 'for 50 lb', oxen: 'a pair. Four go full speed', clothes: 'a warm set, one each', bullets: 'for a box of 20', wheels: 'each', axles: 'each', tongues: 'each. The pole the oxen pull by', medicine: 'a box, for one person' };
const FULL = { food: `The wagon holds ${fmtInt(G.FOOD_MAX)} lb`, oxen: 'Twelve oxen is the most' };
function shop() {
  // Until the party leaves the first stop everything can go back, at what it cost. After that, only what was bought on this visit.
  pause(); mode = 'shop'; chrome(); const first = G.atStart(g), p = G.shop(g), had = Object.fromEntries(Object.keys(WARES).map(k => [k, first ? 0 : g[k]])), rows = {}, purse = h('div.big', {}, ''), why = h('p.why', { role: 'status' }), body = h('table.shop', {});
  const lasts = h('span.lasts', {}, ''), of = UPTO5[G.alive(g).length]; // how long the food will last them
  let repeat = 0;
  const fewer = k => g[k] - G.LOT[k] >= had[k], dim = (b, off) => b.setAttribute('aria-disabled', String(off));
  const sync = () => { lasts.textContent = foodDays() ? `About ${plural(foodDays(), 'day')} for ${of}` : `${of[0].toUpperCase() + of.slice(1)} ${of === 'one' ? 'eats' : 'eat'} ${Math.round(G.dailyFood(g))} lb a day`; purse.textContent = dollars(g.money); for (const k in rows) { rows[k].n.textContent = fmtInt(g[k]); dim(rows[k].less, !fewer(k)); dim(rows[k].more, !!G.noMore(g, k)); } save(); };
  // A press is told a moment after the last of them, so that holding one down is told once.
  const holds = k => `${WARES[k][0]} ${fmtInt(g[k])}${WARES[k][1] && ` ${WARES[k][1]}`}`, now = what => tell(`${what}. ${purse.textContent} left.`, 400);
  // One lot more or less, or the reason it can't be.
  const step = (k, d) => {
    const no = d > 0 ? { full: FULL[k], money: 'Not enough money' }[G.noMore(g, k)] : fewer(k) ? '' : g[k] ? 'They won’t buy yours' : 'You have none';
    why.textContent = no || ''; if (no) return false; if (d > 0) { G.buy(g, k); sfx.pay(); } else G.unbuy(g, k, had[k]); sync(); now(holds(k)); return true;
  };
  // A tap is one lot; holding still goes on buying until you let go. Nothing happens as the finger goes down, since it may be there to scroll.
  const still = () => clearInterval(repeat), stepper = (k, d) => {
    let held = false, at = null; const more = () => { if (!body.isConnected || !step(k, d)) still(); };
    return h('button', { 'aria-label': `${d > 0 ? 'More' : 'Less'} ${WARES[k][0].toLowerCase()}`, onclick: e => { if (held && e.detail) held = false; else step(k, d); },
      onpointerdown: e => { still(); held = false; at = [e.clientX, e.clientY]; if (!e.button) repeat = setTimeout(() => { held = true; more(); repeat = setInterval(more, 90); }, 350); },
      onpointermove: e => { if (at && Math.hypot(e.clientX - at[0], e.clientY - at[1]) > 8) still(); }, onpointerup: still, onpointerleave: still, onpointercancel: still }, d > 0 ? '+' : '−');
  };
  for (const k of Object.keys(WARES)) { if (!(k in p)) continue; const r = rows[k] = { n: h('span.n', {}, ''), less: stepper(k, -1), more: stepper(k, 1) }; body.append(h('tr', {}, h('td', {}, h('b', {}, WARES[k][0]), h('span', {}, `${dollars(G.lotPrice(k, p[k]))} ${EACH[k]}`), k === 'food' && lasts), h('td', {}, h('span.step', {}, r.less, r.n, r.more)))); }
  const usual = () => { G.packUsual(g); why.textContent = ''; sync(); sfx.coin(); now(`Packed. ${Object.keys(WARES).filter(k => g[k]).map(holds).join(', ')}`); };
  const missing = Object.keys(WARES).filter(k => !(k in p)).map(k => WARES[k][0].toLowerCase());
  show(h('h2', {}, first ? 'The outfitter' : 'Supplies'), first ? h('p', {}, `“${fmtInt(T.trail.miles)} miles to ${T.stops[T.trail.end].name}? Call it six months. It all costs more farther west. A thousand pounds of food feeds five for two months, so buy bullets and hunt. Four oxen at least, clothes for five, and an axle. Everyone laughs about the axle.”`) : h('p', {}, missing.length ? `They’re out of ${G.list(missing)}.` : 'They have everything, at a price.'), first && !kept && h('p.dim', {}, UNKEPT), first && g.oxen < 2 && h('div.opts', { style: 'margin:0 auto 10px' }, btn('Pack me the usual', usual, { hint: 'Fits your money. You can change it' })), body,
    h('div.purse', {}, purse, why, btn(first ? 'Load the wagon' : 'Done', () => { still(); if (first && g.oxen < 2) return note('No oxen', 'The outfitter looks at your wagon, and then at the place in front of it where the oxen go. Put something back if you need the money.', shop); stopScreen(); }, { go: 1 }))); sync();
}
function ways() {
  mode = 'ways'; chrome(); const w = G.waysOn(g.at, g.been); let sel = w.length === 1 ? 0 : -1; const list = h('div.opts.ways', {}), go = h('div.opts', {});
  const paint = () => { const { w: cw, h: ch } = sizeOf(chart), c = context(chart), cells = w.flatMap(l => l.cells), o = chart.getBoundingClientRect(), covered = ['#sign', '#b-map', '#b-menu'].map(q => $(q).getBoundingClientRect()).map(r => [r.left - o.left, r.top - o.top, r.right - o.left, r.bottom - o.top]); drawMap(c, cw, ch, fit(cw, ch, cells, cw < 600 ? 46 : 70, 78), g, { ways: w, sel, covered }); };
  // The days a way usually takes, at the pace they're going: weather, shallow rivers and things that happen make it longer
  // than the ground alone, which is what l.days is (measured over 3,400 legs of careful play). Three oxen take a third as
  // long again as four, two twice as long and one four times.
  const usual = l => Math.max(1, Math.round(l.days * [1.4, 1.25, 1.2][g.pace] / clamp(g.oxen / 4, .25, 1))), takes = l => g.oxen ? `about ${plural(usual(l), 'day')}${g.oxen < 4 ? ` with ${TEAM[g.oxen]}` : ''}` : 'no oxen to pull', some = (n, a, with1, with2) => n && (n > 1 ? `${n} ${a}s${with2}` : `${a === 'river' ? 1 : 'a'} ${a}${with1}`);
  // Whether it passes a board that came with the trail, or one of your own. Not whose it is, or what it says: that's for when you get there.
  const board = l => { const on = G.boardsOn(g, l), n = k => on.filter(m => m[k]).length, left = n => n > 1 ? 'left graves this way' : 'left a grave this way', they = n('sent'), you = n('mine'); return you ? `You ${left(you)}${they ? ', and so did somebody you know' : ''}` : they && `Somebody you know ${left(they)}`; };
  const fill = () => {
    list.replaceChildren(...w.map((l, k) => { const to = T.stops[l.to], deep = Math.max(0, ...l.crossings.map(c => G.riverNow(g, c).depth)), rest = G.stillToGo(g, l.cells), time = takes(l), bits = [`${Math.round(l.miles)} miles, then ${rest ? `${fmtInt(rest)} to go` : 'you’re there'}. ${time[0].toUpperCase() + time.slice(1)}, ${Q.landWords(l)}`]; const more = [some(l.crossings.length, 'river', deep > 4.5 ? ', a deep one' : '', deep > 4.5 ? ', one of them deep' : ''), l.top > 1100 && `over ${fmtInt(Math.round(l.top * Q.FT / 100) * 100)} feet`, some(l.borders.length, 'border fee', '', ''), to.kind === 'landmark' ? 'no shop there' : '']; const m = more.filter(Boolean).map(t => t[0].toUpperCase() + t.slice(1)).join('. '); if (m) bits.push(m); if (board(l)) bits.push(board(l)); return h('button', { 'aria-pressed': String(k === sel), onclick: () => { sel = k; fill(); paint(); focusOn(list.children[k]); } }, h('span.n-way', {}, String(k + 1)), h('span', {}, h('b', {}, to.name), ` (${Q.kindOf(to).replace(/^An? /, '').toLowerCase()})`, ...bits.map(b => h('span', {}, b)))); }));
    go.replaceChildren(btn(sel < 0 ? 'Pick a way first' : `Set out for ${T.stops[w[sel].to].name}`, () => { G.setOut(g, w[sel].to); view.stopAt = scene.clientWidth * .27; save(); trailScreen(); play(); }, { go: 1, off: sel < 0, hint: `${sel >= 0 && usual(w[sel]) > foodDays() ? 'Only food' : 'Food'} for ${plural(foodDays(), 'day')}` }));
  };
  show(h('h2', {}, w.length > 1 ? `${['', '', 'Two', 'Three'][w.length]} ways west` : 'One way west'), list, acts(h('button.link', { onclick: stopScreen }, 'Not yet'), go)); fill(); paint(); document.fonts.ready.then(() => mode === 'ways' && paint()); repaint = paint;
}
let repaint = null; addEventListener('resize', () => { if (mode === 'ways' && repaint) repaint(); });

// ------------------------------------------------------------------ on the trail
const DAY = 1000;
// A name's width in ems, so the css can make a long one just small enough to show in full.
const ruler = document.createElement('canvas').getContext('2d'), fitted = n => { ruler.font = '600 100px "Zilla Slab", serif'; const close = n.length > 7 ? .02 : 0; return `--em:${(ruler.measureText(n).width / 100 - close * n.length).toFixed(2)};--set:-${close}em`; };
function partyRow() { return h('ul.party', {}, g.party.map(p => h(p.alive ? 'li' : 'li.gone', {}, h('b', { title: p.name, style: fitted(p.name) }, p.name), h('div.bar', {}, h(p.hp > 30 ? 'i' : 'i.low', { style: `width:${p.hp}%` })), h(p.ail && p.alive ? 'span.ill' : 'span', {}, !p.alive ? 'Died' : p.ail ? [SHORT[p.ail], h('span.unseen', {}, `, in ${G.healthWord(p.hp).toLowerCase()} health`)] : G.healthWord(p.hp))))); }
const SHORT = { dysentery: 'Dysentery', cholera: 'Cholera', typhoid: 'Typhoid', measles: 'Measles', fever: 'Fever', leg: 'Broken leg', arm: 'Broken arm', snakebite: 'Snakebite', exhaustion: 'Exhausted', frostbite: 'Frostbite', heatstroke: 'Heatstroke', thinair: 'Altitude' };
const foodDays = () => Math.floor(g.food / Math.max(1, G.dailyFood(g))); // whole days of it, at the meals they're on
function stores() { const d = foodDays(); return h('p.stores', {}, h(d < 8 ? 'span.low' : 'span', {}, `Food for ${plural(d, 'day')}`), ' · ', h(g.oxen < 4 ? 'span.low' : 'span', {}, plural(g.oxen, 'ox', 'oxen')), ' · ', h('span', {}, plural(g.bullets, 'bullet')), ' · ', h('span', {}, dollars(Math.floor(g.money)))); }
const parts = {};
function trailScreen() {
  // Something that has just happened comes first, though its screen is a moment behind.
  const stopTo = then => () => { pause(); g.pend.length || g.over ? comeUp() : then(); };
  mode = 'trail'; chrome(); parts.top = h('div', {}); parts.main = btn('', stopOrGo, { go: 1 });
  show(h('div.trail', {}, parts.top, acts(h('div.opts', {}, parts.main), h('div.row', {}, h('button', { onclick: stopTo(huntScreen) }, 'Hunt'), h('button', { onclick: stopTo(restScreen) }, 'Rest'), h('button', { onclick: stopTo(wagonSheet) }, 'Wagon'))))); refresh(); focusOn(parts.main); tell(`On the way to ${T.stops[g.leg.to].name}, ${plural(Math.ceil(G.toGo(g)), 'mile')} to go.`);
}
// Pressing Stop tells where they are, how long the food will last and who is in a bad way.
function stopOrGo() {
  if (!running) return play(); pause(); refresh();
  const ill = G.alive(g).map(p => { const is = `in ${G.healthWord(p.hp).toLowerCase()} health`; return p.ail ? `${p.name} ${G.AILMENTS[p.ail].has} and is ${is}.` : p.hp > 48 ? '' : `${p.name} is ${is}.`; });
  tell([`Stopped, ${G.dateOf(g).text}. ${plural(Math.ceil(G.toGo(g)), 'mile')} to ${T.stops[g.leg.to].name}.`, slow() && `${slow()}.`, worn() && `${worn()}.`, `Food for ${plural(foodDays(), 'day')}.`, ...ill].filter(Boolean).join(' '));
}
// What the journal has gained since an entry, in the words of it.
const since = e => g.log.slice(g.log.lastIndexOf(e) + 1).map(q => q[1]).join(' ');
// Something in the journal: what it was about, then what happened. Older crossings kept only what happened.
const told = (text, about, line) => [about && h('b', {}, `${about}. `), text || line];
// All of an entry: the date, that, what it changed and, where somebody died, the words on their board.
const entry = ([d, ...e]) => { const q = g.graves.find(q => q.day === d && e[0] === G.diedOf(q.n, q.cause)); return h('p.small', {}, h('b', {}, `${G.dateOf(g, d).text}. `), told(...e), e[0] && e[2] && h('span.dim', {}, ` ${e[2]}`), q && q.e && h('i', {}, ` “${q.e}”`)); };
// Why the wagon is slower than it should be, when it is (see pull and roll in game.js).
const TEAM = ['no oxen', 'one ox', 'two oxen', 'three oxen'], slow = () => !g.oxen ? 'No oxen' : g.oxen < 4 ? `Slow: only ${TEAM[g.oxen]}` : g.ox <= 40 ? 'Slow: worn-out oxen' : g.snow > 8 ? 'Slow: deep snow' : '';
// Why people are losing health day by day, when they are.
const worn = () => { const why = G.weakening(g); return why.length ? `Weakening: ${why.join(', ')}` : ''; };
function refresh() {
  sign(); if (mode !== 'trail' || !g.leg) return; const to = T.stops[g.leg.to], left = Math.ceil(G.toGo(g)), far = T.trail.miles, west = Math.round(G.west(g)), sea = g.leg.to === T.trail.end && left < 30, last = g.log[g.log.length - 1], news = !sea || last[0] === g.day; // with the sea in sight, only what happened today is worth a word beside it
  parts.top.replaceChildren(h('div.where', {}, h('h2', {}, to.name), h('span.big', {}, plural(left, 'mile'))), h('div.way', {}, h('i', { style: `width:${west / far * 100}%` })), h('p.west', {}, h('span', {}, `${fmtInt(west)} of ${fmtInt(far)} miles west`), slow() && h('span', {}, slow())), partyRow(), worn() && h('p.worn', {}, worn().split(', ').map((t, k) => [k ? ', ' : '', h('span', {}, t)])), stores(), h('p.last', {}, G.campDay(g), sea && 'You can see the sea. ', news && last && told(...last.slice(1))));
  parts.main.firstChild.textContent = running ? 'Stop' : g.day === g.lastEv && g.leg.gone === 0 ? 'Roll out' : 'Go on';
}
function play() { if (running) return; if (g.pend.length || g.over || !g.leg) return place(); if (mode !== 'trail') trailScreen(); running = true; refresh(); timer = setTimeout(day, 380); }
function pause() { running = false; clearTimeout(timer); }
function day() {
  if (!running) return; const had = g.log[g.log.length - 1]; G.tick(g); save();
  if (g.pend.length || g.over) { pause(); refresh(); timer = setTimeout(comeUp, g.pend[0] && g.pend[0].id === 'arrive' ? 520 : 260); return; }
  refresh(); timer = setTimeout(day, DAY); if (since(had)) tell(since(had)); // news with no screen of its own. The miles aren't news
}
document.addEventListener('visibilitychange', () => { if (document.hidden && running) { pause(); refresh(); } if (!document.hidden && mode === 'title' && sheet.hidden && drawnOn !== today()) title(); });

// ------------------------------------------------------------------ what happened
function event() {
  pause(); mode = 'event'; after = null; chrome(); const p = g.pend[0]; if (!p) return place();
  if (p.id === 'arrive') { g.pend.shift(); save(); sfx.stop(); return place(); }
  if (p.id === 'death') return deathScreen(p.d);
  const a = G.answers(g); if (PARTS_GO.includes(p.id)) { if (!p.d.tries) sfx.crack(); } else if (p.id === 'sick') sfx.sick(); // it only cracks once, however long it takes to mend
  const m = p.id === 'grave' && g.marks[p.d.m];
  show(h('h2', {}, a.title), h('p', {}, a.text), m && board(m.n, m.e), h('div.opts', {}, a.opts.map((o, k) => btn(o.label, () => choose(k, o.sound), { hint: o.hint, off: o.off, go: a.opts.length === 1 }))), ['river', 'sick'].includes(p.id) && stores());
}
const board = (n, e) => h('div.board', {}, h('b', {}, n), h('span', {}, e || 'No words'));
async function choose(k, sound) {
  if (twice()) return;
  const head = panel.querySelector('h2').textContent, wrecks = g.stats.wrecks, ev = g.pend[0], t = G.answer(g, k); if (t && t.play === 'raft') return float(t, head); save();
  if (typeof t === 'string' && t) { const s = g.stats.wrecks > wrecks && ev.id === 'river' ? 'splash' : sound; if (s) sfx[s](); after = ev; return note(head, t, next, lastLine()); } next();
}
// A rest that was broken into, or has just been chosen, goes on when there's nothing more to answer.
const next = () => { after = null; save(); if (g.pend.length || g.over || g.rest || !g.leg) return place(); trailScreen(); play(); };
const lastLine = () => g.log[g.log.length - 1][3]; // what the last thing in the journal changed, for under it
// `alone` is for one that comes up by itself while keys and taps are still meant for the hunt or the river: the focus is on the
// heading then, and the first taps go by.
function note(head, text, then, line, alone) { mode = 'event'; chrome(); show(head && h('h2', {}, head), h('p', { style: 'font-size:20px' }, text), line && h('p.dim.line', {}, line), h('div.opts', {}, btn('Go on', then, { go: 1 }))); if (alone) quiet = performance.now() + 600; else panel.querySelector('button').focus({ preventScroll: true }); save(); }
function deathScreen(d) {
  sfx.death(); const grave = g.graves.find(q => q.n === d.who && !q.done) || g.graves[g.graves.length - 1], said = h('span', {}, grave.e || '\u00a0'); // the words are kept as they are typed
  const inp = h('input', { type: 'text', maxLength: 60, value: grave.e, placeholder: 'What should the board say?', 'aria-label': 'What should the board say?', autocomplete: 'off', enterKeyHint: 'done', oninput: () => { said.textContent = inp.value || '\u00a0'; grave.e = inp.value; save(); count(); },
    onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) inp.blur(); } }), room = h('p.dim.small', { style: 'text-align:center;margin-bottom:4px' }), count = () => { const n = 60 - inp.value.length; room.textContent = n > 15 ? '' : n ? `Room for ${plural(n, 'more letter')}` : 'The board is full'; room.hidden = n > 15; }; // Enter puts the keyboard away, to read the board before leaving it
  const bury = () => {
    if (twice()) return;
    grave.e = inp.value.trim(); grave.done = 1; keepBoards(g.seed + g.shape, [{ n: grave.n, e: grave.e, c: grave.c }]); g.pend.shift(); next();
  };
  show(h('h2', {}, `${d.who} has ${G.fate(d.cause)}`), h('div.board', {}, h('b', {}, d.who), said), inp, room, acts(h('div.opts', {}, btn(G.alive(g).length ? 'Bury them and go on' : 'Leave the board', bury, { go: 1 })))); count();
}
async function minigame(run) { busy = true; chrome(); $('#app').classList.add('playing'); scene.classList.add('play'); $('#hud').hidden = false; context(scene); const size = () => { context(scene); return sizeOf(scene); }; try { return await run(size); } finally { busy = false; $('#app').classList.remove('playing'); scene.classList.remove('play'); $('#hud').hidden = true; chrome(); } }
async function float(t, head) {
  const was = G.snap(g), hud = $('#hud');
  show(h('h2', {}, 'Afloat'), h('p', {}, 'Slide a finger up and down the picture to steer, or use the arrow keys. Keep off the rocks and timber until the far bank. Every knock may cost you something, and several may cost you somebody.'));
  const across = h('span', {}); let hits = 0, knocks = h('span', {}, 'No knocks'); hud.replaceChildren(across, knocks);
  const r = await minigame(size => raft({ canvas: scene, view, depth: t.depth, sfx, size, hud: s => { if (!busy) return; hud.hidden = false; across.textContent = `${Math.round(s.go * 100)}% across`;
    if (s.hits !== hits) { hits = s.hits; const now = h(hits > 1 ? 'span.knock.hot' : 'span.knock', {}, plural(hits, 'knock')); knocks.replaceWith(now); knocks = now; } } })); // a new one each time, to flash
  const text = G.floated(g, t.k, r.hits), line = G.tell(g, was, head, text); if (!G.alive(g).length) G.end(g, false); note('The far bank', text, next, line, true);
}

// ------------------------------------------------------------------ hunting, resting, the wagon
const MANY = { deer: 'deer', bison: 'bison', reindeer: 'reindeer', antelope: 'antelope' };
const bagged = got => G.list(Object.entries(got).map(([k, q]) => q > 1 ? `${q} ${MANY[k] || k + 's'}` : `${/^[aeiou]/.test(k) ? 'an' : 'a'} ${k}`)); // 2 birds, a rabbit and a bison
function huntScreen() {
  const back = () => g.leg ? trailScreen() : stopScreen(), home = () => { save(); g.pend.length || g.over ? place() : back(); }; if (!g.bullets) return note('No bullets', 'You can’t hunt without them. You could throw things, but you’ve seen how that goes.', back);
  if (g.help) { if (twice()) return; const { text, line } = G.sendHunting(g); sfx.shot(); return note('Back at the wagon', text, home, line); }
  mode = 'event'; chrome(); const again = G.scarce(g);
  show(h('h2', {}, 'Hunting'), h('p', {}, `It takes the rest of the day. Tap an animal to shoot, a little ahead of it if it’s running.${keyed ? ' From the keyboard, the arrow keys move a ring and Space shoots at it.' : ''} Bison and bears take two shots. You can carry ${G.CARRY} lb back.`), again && h('p', {}, 'You hunted near here lately, and word has gotten around. There’ll be fewer animals.'), h('div.opts', {}, btn('Go out', async () => {
    const hud = $('#hud'); let quit = null; const stop = h('button', { onclick: () => quit && quit() }, 'Head back'), a = h('span', {}), b = h('span', {}), c = h('span', {}); hud.replaceChildren(a, b, c, stop); const aim = keys => keys ? 'Tap an animal to shoot, or move a ring with the arrow keys and press Space. Aim a little ahead of the animal.' : 'Tap an animal to shoot. Aim a little ahead of it.', bag = h('p', {}, aim(keyed)); show(bag); tell(''); focusOn(bag);
    const r = await minigame(size => hunt({ canvas: scene, view, bullets: g.bullets, scarce: again ? 1 : 0, sfx, size, stop: q => { quit = q; }, hud: s => { if (!busy) return; hud.hidden = false; a.textContent = `${Math.ceil(s.left)} s`; b.textContent = plural(s.bullets, 'bullet'); b.style.opacity = s.reload ? .5 : 1; const full = s.lb >= G.CARRY; c.textContent = full ? `Full: ${G.CARRY} lb` : `${s.lb} of ${G.CARRY} lb`; stop.classList.toggle('go', full);
      const line = s.empty > 3 && !full ? 'No animals in sight. Wait, or head back.' : s.lb ? `So far: ${bagged(s.got)}.${full ? ' That’s all you can carry. Anything more is left where it falls.' : ''}` : aim(keyed); if (line !== bag.textContent) bag.textContent = line; } }));
    const was = G.snap(g), got = Math.min(G.CARRY, r.lb), fits = G.huntOver(g, r), text = !r.lb ? (r.shots ? `You came back with nothing, and ${plural(r.shots, 'bullet')} lighter.` : 'You didn’t fire a shot, but it was a nice walk.') : r.lb > G.CARRY ? `You shot ${bagged(r.got)}, ${fmtInt(r.lb)} lb in all, and could carry ${G.CARRY}.${fits}` : `You shot ${bagged(r.got)}, and brought back ${got} lb of meat.${fits}`; const line = G.tell(g, was, 'Hunting', text); note('Back at the wagon', text, home, line, true);
  }, { go: 1, hint: plural(g.bullets, 'bullet') }), btn('Not today', back)));
}
function restScreen() {
  mode = 'event'; chrome();
  show(h('h2', {}, 'How long will you rest?'), h('p', {}, 'The well get some health back, the sick lose less, and the oxen get stronger. The food goes down at the same rate.'), partyRow(), stores(), h('div.opts', {}, [1, 3, 6].map(n => btn(plural(n, 'day'), () => { G.makeCamp(g, n); save(); inCamp(); })), btn('Never mind', place)));
}
// The days in camp are told together at the end of them, or when something breaks in, and before whatever the next screen has to tell.
let camped = { days: 0, news: '' }; function campOver(then) { const { days, news } = camped; camped = { days: 0, news: '' }; then(); if (days) tell(`${plural(days, 'day')} in camp. ${news}${words}`); }
// A rest under way: the days left of it are in the crossing (see makeCamp in game.js), so the page can close on it. Breaking
// camp ends it with the day on the sign, and says who that will probably kill.
function inCamp() {
  mode = 'rest'; chrome(); const line = h('p', {}, ''), p = h('div', {}), risk = h('small', {}), up = btn('Break camp', () => { if (twice()) return; clearTimeout(timer); G.breakCamp(g); save(); campOver(place); }); up.append(risk);
  const fill = () => { const dying = G.alive(g).filter(q => q.ail && G.howBad(g, q) > 1).map(q => q.name); line.textContent = g.rest ? `${plural(g.rest.left, 'more day')}.` : 'Time to go.'; risk.textContent = dying.length ? `${G.list(dying)} will probably die` : ''; p.replaceChildren(partyRow(), stores()); sign(); }; show(h('h2', {}, 'In camp'), line, p, acts(h('div.opts', {}, up))); fill();
  const step = () => {
    if (mode !== 'rest') return; if (g.pend.length || g.over) return campOver(comeUp); // the days left are still there afterwards (see next)
    if (!g.rest) return campOver(place); const had = g.log[g.log.length - 1]; G.tick(g); camped.days++; if (!g.pend.some(p => G.ASK.includes(p.id)) && since(had)) camped.news += `${since(had)} `; save(); fill(); timer = setTimeout(step, 720);
  }; timer = setTimeout(step, 700);
}
// The page behind an open sheet is out of reach, so Tab and a screen reader stay in the sheet.
function openSheet(head, ...kids) { if (sheet.hidden) opener = document.activeElement; put(sheet, h('div.top', {}, h('h2', { id: 'sheet-name' }, head), h('button', { onclick: closeSheet }, 'Close')), ...kids); sheet.hidden = false; sheetAt = performance.now(); sheet.querySelector('button').focus(); $('#app').inert = true; enterSheet(); }
// Back closes an open sheet, as it would in any app. The sheet has an entry in the page's history, one however many
// sheets are opened from it, and closing it any other way uses that entry up.
const inSheet = () => { try { return !!history.state?.sheet; } catch { return false; } };
function enterSheet() { if (inSheet()) return; try { if (history.state?.__edgeGuard && guard.adopt()) history.replaceState({ sheet: 1 }, ''); else history.pushState({ sheet: 1 }, ''); } catch { /* framed */ } }
let stepping = false; const leaveSheet = () => setTimeout(() => { if (sheet.hidden && inSheet()) { stepping = true; history.back(); } }); // not if another has opened in its place
addEventListener('popstate', () => {
  if (stepping) { stepping = false; if (!sheet.hidden) enterSheet(); return; } // our own step, unless a sheet opened meanwhile
  if (sheet.hidden) return leaveSheet(); // on past an entry with no sheet to go with it
  if (inSheet()) return; if (guard.slip()) return enterSheet(); closeSheet(); // a swipe across the map isn't a Back
});
// Once a sheet that stopped the game is closed: the wagon rolls on if it was rolling, a camp goes on with the days left of
// it, and anything that had just happened is shown.
const carryOn = was => { if (mode === 'rest') inCamp(); else if (mode === 'trail' && (was || g.pend.length || g.over)) play(); };
let onClose = null, opener = null; // what to do once it is closed, and what had the focus before it was opened
function closeSheet() {
  const up = !sheet.hidden, from = opener, f = onClose; opener = onClose = null; sheet.hidden = true; sheetAt = performance.now(); sheet.replaceChildren(); $('#app').inert = false; if (f) f();
  // The focus goes to the button that keeps the wagon going, or away from the trail back to the button that opened the
  // sheet. A screen that has come up since has it already.
  if (up && document.activeElement === document.body) focusOn(mode === 'trail' ? parts.main : from && from !== document.body && from.isConnected ? from : panel.querySelector('h2') || $('#name'));
  leaveSheet();
}
function wagonSheet() {
  let sick; const box = h('div.in', {}), seg = (names, cur, set) => h('div.seg', {}, names.map((n, k) => h('button', { 'aria-pressed': String(k === cur), onclick: () => { set(k); save(); fill(); const b = called(box, n[0]); focusOn(b); tell(`${b.parentNode.nextSibling.textContent} ${G.prospect(g)}`); } }, n[0])));
  const fill = () => put(box, h('h3', { style: 'margin-top:0' }, 'Pace'), seg(G.PACES, g.pace, k => { g.pace = k; }), h('p.dim', {}, ['Easiest on people and oxen. The usual way to arrive.', 'About a quarter faster. It wears down people and oxen.', 'Three days’ miles in two, while it lasts. People get ill and oxen lie down.'][g.pace]), h('h3', {}, 'Meals'), seg(G.RATIONS, g.rations, k => { g.rations = k; }), h('p.dim', {}, `${Math.round(G.dailyFood(g))} lb a day. ${['Keeps people well.', 'They’ll manage, and mention it.', 'Not for long.'][g.rations]}`), h('p', {}, G.prospect(g)),
    G.alive(g).some(p => p.ail) && h('div', {}, sick = h('h3', {}, 'The sick'), h('div.opts', { style: 'margin-top:4px' }, G.alive(g).filter(p => p.ail).map(p => btn(`Give ${p.name} medicine`, () => { const before = G.howBad(g, p); if (G.dose(g, p)) { G.say(g, `Gave ${p.name} medicine.`); sfx.better(); } save(); fill(); focusOn(sick.parentNode.querySelector('button:enabled') || sick); tell(`Gave ${p.name} medicine. ${G.outlook(g, p, { before })}`); }, { hint: `${G.ailing(g, p)}. ${p.dosed ? 'Already had some' : g.medicine ? `${plural(g.medicine, 'box', 'boxes')} left` : 'No medicine left'}`, off: p.dosed || !g.medicine })))),
    h('h3', {}, 'In the wagon'), h('table', {}, [['Food', `${fmtInt(g.food)} lb`], ['Oxen', `${g.oxen}${g.oxen ? `, ${g.ox > 70 ? 'strong' : g.ox > 40 ? 'tired' : 'worn out'}` : ''}`], ['Sets of clothes', g.clothes], ['Bullets', g.bullets], ['Spare wheels', g.wheels], ['Spare axles', g.axles], ['Spare tongues', g.tongues], ['Medicine', plural(g.medicine, 'box', 'boxes')], ['Money', dollars(g.money)]].map(([a, b]) => h('tr', {}, h('td', {}, a), h('td', {}, String(b))))),
    h('h3', {}, 'The journal'), g.log.slice(-14).reverse().map(entry));
  fill(); openSheet('The wagon', box); onClose = () => { if (mode === 'trail') refresh(); else if (mode === 'stop') { const y = panel.scrollTop; stopScreen(); tell(''); panel.scrollTop = y; focusOn(called(panel, 'Wagon')); } };
}
const mapCanvas = h('canvas', { role: 'img' });
// Terra Incognita grows the same country from the same number, and has something to say about every town in it. It takes
// numbers up to 999,999. Its map is the whole of it, so this is only for the end.
const atlas = () => g.seed <= 999999 && h('a', { href: `https://terra-incognita.junkdrawer.works/#seed=${g.seed}&shape=${g.shape}`, target: '_blank', rel: 'noopener' }, 'Read about this country in Terra Incognita');
function mapSheet() {
  const was = running; pause(); refresh(); const theirs = (g.over && G.theirWay(g.sent)) || []; // how the wagon came that was raced, once it can't give anything away
  const c = mapCanvas, ears = new AbortController(), signal = ears.signal, stop = k => T.stops[k].name, before = g.been.slice(-4), miles = `${plural(Math.round(g.odo), 'mile')} behind you, about ${fmtInt(G.stillToGo(g))} to go.`;
  // For somebody who can't see it: where they are, where they have just come through, and how far there is to go.
  c.setAttribute('aria-label', [g.over ? 'The map.' : 'Your map.', !g.over && (g.leg ? `On the way from ${stop(g.at)} to ${stop(g.leg.to)}, ${plural(Math.ceil(G.toGo(g)), 'mile')} to go.` : `At ${stop(g.at)}.`), before.length && `You came through ${G.list(before.map(stop))}.`, theirs.length > 1 && g.sent.way.length > 0 && `${G.wagonOf(g.sent.by)} came through ${G.list(g.sent.way.slice(-5).map(([k]) => stop(k)))}.`, miles].filter(Boolean).join(' ')); c.tabIndex = 0;
  openSheet(g.over ? world.name : 'Your map', c); const { w, h: ch } = sizeOf(c), opening = (w, h) => fit(w, h, g.over ? g.path.concat(theirs) : [...g.path.slice(-40), ...(g.leg ? g.leg.cells : G.waysOn(g.at, g.been).flatMap(l => l.cells)), ...(w > 700 ? [T.stopCell(T.trail.end)] : [])], 40); let v = opening(w, ch);
  // When the phone is turned, the middle of the map stays in the middle.
  const least = () => { const s = sizeOf(c); return Math.min(s.w / W, s.h / H) * .9; }, paint = () => { const s = sizeOf(c); if (!s.w) return; v.s = clamp(v.s, least(), 14); v.ox = clamp(v.ox, s.w * .5 - W * v.s, s.w * .5); v.oy = clamp(v.oy, s.h * .5 - H * v.s, s.h * .5); drawMap(context(c), s.w, s.h, v, g, { whole: !!g.over, theirs }); }, turned = () => { const s = sizeOf(c); if (!s.w) return; v.ox += Math.round((s.w - had.w) / 2); v.oy += Math.round((s.h - had.h) / 2); had = s; soon(); }; let raf = 0, had = { w, h: ch }; const soon = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); };
  const pts = new Map(), zoom = (k, x, y) => { const s = clamp(v.s * k, least(), 14); /* as far as it is drawn, or zooming out at the limit pushes the country off the picture */ v.ox = x - (x - v.ox) * s / v.s; v.oy = y - (y - v.oy) * s / v.s; v.s = s; soon(); }, xy = e => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); pts.set(e.pointerId, xy(e)); }, { signal }); const up = e => pts.delete(e.pointerId); c.addEventListener('pointerup', up, { signal }); c.addEventListener('pointercancel', up, { signal });
  c.addEventListener('pointermove', e => { const p = pts.get(e.pointerId); if (!p) return; const n = xy(e); if (pts.size === 1) { v.ox += n[0] - p[0]; v.oy += n[1] - p[1]; } else { const o = [...pts].find(([i]) => i !== e.pointerId)[1], a = Math.hypot(p[0] - o[0], p[1] - o[1]), b = Math.hypot(n[0] - o[0], n[1] - o[1]); if (a > 5) zoom(b / a, (n[0] + o[0]) / 2, (n[1] + o[1]) / 2); } pts.set(e.pointerId, n); soon(); }, { signal });
  c.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * .0015), ...xy(e)); }, { passive: false, signal }); addEventListener('resize', turned, { signal });
  // From the keyboard, the arrow keys move it by a sixth of what's in view, + and − zoom about the middle, and 0 goes back to how it opened.
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; const s = sizeOf(c), [x, y] = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key] || [], by = { '+': 1.3, '=': 1.3, '-': 1 / 1.3, '−': 1 / 1.3, _: 1 / 1.3 }[e.key];
    if (x !== undefined) { v.ox += Math.round(x * s.w / 6); v.oy += Math.round(y * s.h / 6); soon(); } else if (by) zoom(by, s.w / 2, s.h / 2); else if (e.key === '0') { v = opening(s.w, s.h); soon(); } else return; e.preventDefault();
  }, { signal });
  const legend = theirs.length > 1 && h('span.legend', {}, `Your way is in red. ${g.sent.by ? `${g.sent.by}’s` : 'Theirs'} is in dark ink.`), about = g.over && atlas(), tip = g.over ? (legend || about) && h('p.small', {}, legend, about) : h('p.dim.small', {}, `${miles}${g.maps === 'all' ? '' : ' The map fills in where you’ve been, or been told about.'}${keyed ? ' Arrow keys move it, + and − zoom.' : ''}`); if (tip) sheet.append(tip); turned(); paint();
  onClose = () => { ears.abort(); carryOn(was); };
}
// The whole crossing, from the first day, to read once it is over.
function journalSheet(start, to) {
  const all = g.log.map(entry), b = btn('Copy it', () => copy([`${start} to ${to}`, ...all.map(p => p.textContent), `${G.trailName(g)} · ${new URL(SITE).host}`].join('\n'), b, 'Copied', 'The journal'));
  openSheet('The journal', h('div.in', {}, all), h('div.opts', {}, b));
}
// Puts something on the clipboard, and the button says so. Where the clipboard is shut, it is shown, to copy by hand.
async function copy(text, b, done, head, shown = text) {
  try { await navigator.clipboard.writeText(text); b.lastChild.textContent = done; tell(`${done}.`); }
  catch { const long = shown.includes('\n'), o = { value: shown, readOnly: true, 'aria-label': head, onfocus: e => e.target.select() }; openSheet(head, h('div.in', {}, h('p', {}, 'Copy this:'), long ? h('textarea', o) : h('input', { type: 'text', ...o }))); }
}
// The party hunts and steers for anybody who'd rather not (see game.js), and it is kept with the sound, for every crossing.
const helpButton = () => { const say = () => `${prefs.help ? 'On' : 'Off'}. They bring back less than you could`, b = btn('The party hunts and steers', () => { prefs.help = !prefs.help; keep(PREFS, prefs); if (g) { g.help = prefs.help; save(); } b.setAttribute('aria-pressed', String(prefs.help)); b.lastChild.textContent = say(); sfx.coin(); }, { hint: say(), press: !!prefs.help }); return b; };
// On the title page and in the menu, and the same setting in both.
const soundButton = () => { const say = () => prefs.sound ? 'Sound is on' : 'Sound is off', b = btn(say(), () => { prefs.sound = !prefs.sound; setSound(prefs.sound); keep(PREFS, prefs); b.firstChild.textContent = say(); sfx.coin(); }); return b; };
for (const e of ['pointerup', 'keydown']) addEventListener(e, unlock, true);
function menu() {
  const was = running, had = prefs.help; pause(); refresh(); save(); const twiceTo = (label, ask, then) => { let sure = !ask; const b = btn(label, () => { if (!sure) { sure = true; b.firstChild.textContent = ask; tell(ask); return; } onClose = null; closeSheet(); then(); }); return b; };
  const quit = twiceTo('Give up this crossing', 'Give it up for good? Press again.', () => { leave(); title(); }), later = twiceTo('Leave it here for now', !kept && 'It isn’t kept, so this ends it. Press again.', title);
  openSheet('Broken Axle', h('div.in', {}, g && h('p', {}, `${world.name}. ${G.trailName(g)}. ${kept ? 'Your crossing is saved after every day.' : UNKEPT}`), h('div.opts', {}, soundButton(), helpButton(), btn('How it works', () => { const then = onClose; onClose = null; closeSheet(); how(); onClose = then; }), later, g && !g.over && quit), foot())); onClose = () => { if (prefs.help !== had) { if (mode === 'stop') stopScreen(); else if (g.pend[0]?.id === 'river' && /Caulk/.test(panel.textContent)) event(); } carryOn(was); }; // what they say about hunting and floating goes by the switch
}
function how() {
  openSheet('How it works', h('div.in', {}, ['Get your party from the eastern shore to the western one. At each stop you choose the way on, and the ways really do differ: the rivers, passes and deserts on the map are the ones you’ll meet.',
    'Buy oxen, food and clothes before you go. Four oxen pull at full speed, and fewer are slower. Clothes keep out the cold. A spare wheel, axle or tongue (the pole the oxen pull by) saves days when one breaks. Food runs out faster than you think. Hunt when it does, or see who’ll trade: a day at any stop brings somebody who wants something of yours. A shop’s prices are better.',
    'Health goes down with hard travel, short meals, cold and illness, and comes back with rest. Medicine helps most when somebody is badly ill. Set the pace and the meals under Wagon. Steady and well fed gets most people there.', 'At a river you can ford it (drive straight through), caulk the wagon (seal the gaps) and float it across, pay for a ferry, look for a better place or wait. Anything much over three feet deep is trouble to ford. Spring melt and rain raise it, dry days bring it back down, and a long frost freezes it.', 'If you’d rather not hunt or steer the wagon yourself, turn on “The party hunts and steers” in the Menu. A hunt takes them a day and about eight bullets, and brings back less than you could.', 'High passes fill with snow in autumn. So does the north.', 'Your score counts who arrived and how healthy they are, what’s left in the wagon, and how many days before December you got in, while there’s good land left. Then it’s multiplied for your trade, from 1 for a banker to 3 for a farmer.', 'Graves stay beside the trail, with whatever you wrote on the board. They’re there if you cross the same country again. A way that passes one says so.', 'When you’ve finished, you can send somebody the trail. They set out with the same luck as you did, and race your wagon: a stop you came through says when, and at the end the map has both ways on it. The link carries your boards, your score, your first traveler’s name, the date you set out, and each stop you made with the day you reached it.'].map(t => h('p', {}, t)), h('p.dim.small', {}, 'The country is grown by the world engine from ', h('a', { href: 'https://terra-incognita.junkdrawer.works/' }, 'Terra Incognita'), '. Keys: 1 to 5 pick an answer, Space stops and starts, M opens the map, where the arrow keys move it, + and − zoom and 0 goes back to how it opened. Hunting, the arrow keys move a ring, Space shoots at it and Escape heads back. On the raft, the arrow keys steer.')));
}

// ------------------------------------------------------------------ the end
const FAME = [['Cornelius Ape', 7650], ['Prudence Voss', 5920], ['The Harbottle Sisters', 4800], ['Ned Cutler', 3400], ['A Mr. Pell', 1200]];
const SHOWN = 14, NTH = 'First Second Third Fourth Fifth Sixth Seventh Eighth Ninth Tenth Eleventh Twelfth Thirteenth Fourteenth'.split(' ');
const standing = () => book().map(r => [r.n, r.score, `${r.to}, ${r.alive} of 5, ${plural(r.days, 'day')}`, r]).concat(FAME).sort((a, b) => b[1] - a[1]);
// Where a score comes in the record book, and who is just ahead.
function placing(score) {
  const rows = standing(), k = rows.filter(r => r[1] > score).length, by = rows[k - 1], best = g.daily && book().filter(r => r.daily === g.daily);
  return `${!k ? `First in the record book, ahead of ${FAME[0][0]}.` : k < SHOWN ? `${NTH[k]} in the record book, behind ${by[3] ? 'another of yours' : by[0]}.` : `The record book only shows the best ${SHOWN}, and this isn’t one.`}${best && best.length > 1 && best.every(r => r.score <= score) ? ' Your best on this trail.' : ''}`;
}
// How it went against whoever sent the link, if a link came with how they did: their score, how many of the five were left
// and the days it took them. It may be months since the link was opened, so it says that there was one.
function against({ by: who, how: [score, left, days] }) {
  const o = g.over, d = g.day - days, p = o.there ? o.score.total - score : 0, by = (n, a, b, unit) => `${plural(Math.abs(n), unit)} ${n < 0 ? a : b}`;
  const they = `${who ? `${G.wagonOf(who)}, which sent you this trail,` : 'Whoever sent you the link to this trail'} ${crossedIt([score, left, days], 'it')}.`;
  if (!o.there) return `${they} You ${left ? `got ${plural(g.day, 'day')} along it` : `lasted ${d ? by(d, 'less', 'longer', 'day') : 'just as long'}`}.`;
  if (!left) return `${they} You got all the way.`;
  return `${they} You ${d ? `were ${by(d, 'quicker', 'slower', 'day')}` : 'took just as long'} and ${p ? `${d ? '' : 'were '}${by(p, 'behind', 'ahead', 'point')}` : 'scored just the same'}.`;
}
// Each crossing of yours has its trail number, and a tap on it sets out across that country again, as the end screen does.
function record() {
  const rows = standing().slice(0, SHOWN), gone = lost(), again = r => { closeSheet(); setup({ seed: r.seed, shape: r.shape, number: G.numberOf(r), daily: r.daily === today() ? r.daily : undefined }); };
  const yours = (r, how) => r.seed > 0 ? h('button.again', { onclick: () => again(r) }, h('b', {}, r.n), h('span.dim.small', {}, `${how}, `, h('u', {}, `trail ${G.numberOf(r)}`))) : [h('b', {}, r.n), h('div.dim.small', {}, how)];
  openSheet('Record book', h('div.in', {}, (gone.length > 0 || rows.some(r => r[3])) && h('p.dim', {}, 'Tap a crossing of yours to set out across that country again.'),
    h('table', {}, rows.map(([n, score, how, r]) => h('tr', {}, h('td', {}, r ? yours(r, how) : n), h('td', {}, fmtInt(score))))),
    gone.length > 0 && [h('h3', {}, 'Lost crossings'), h('table', {}, gone.map(r => h('tr', {}, h('td', {}, yours(r, `Nobody arrived, ${plural(r.miles, 'mile')}`)))))]));
}
// A crossing that is over goes in the record book: by its score if anybody arrived, and among the last ten that were lost if not.
function enter() {
  const row = { n: g.party[0].name, days: g.day, seed: g.seed, shape: g.shape, number: G.numberOf(g), daily: g.daily }; if (!g.over.there) return keep(LOST, [{ ...row, miles: Math.round(G.west(g)) }, ...lost()].slice(0, 10));
  keep(BOOK, [...book(), { ...row, score: g.over.score.total, to: T.stops[T.trail.end].name, alive: G.alive(g).length }].sort((x, y) => y.score - x.score).slice(0, 40));
}
function ending() {
  pause(); mode = 'end'; chrome(); save(); const o = g.over, start = T.stops[T.trail.start].name, to = T.stops[T.trail.end].name, a = G.alive(g), west = Math.round(G.west(g)), short = T.trail.miles - west;
  if (o.there) sfx.arrive();
  // What a link carries: the country, the luck, the boards you left, your first traveler's name, how it went, the day you left,
  // and the stops you made with the day you reached each. How it works says so.
  const { way, on } = G.ownWay(g), by = g.party[0].name, link = SITE + '#t=' + btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify({ s: g.seed, h: g.shape, n: G.numberOf(g) === g.seed ? undefined : g.number, d: g.daily || undefined, l: g.daily ? undefined : g.luck, g: g.graves.map(q => [q.n, q.c, q.e]), r: [o.there ? o.score.total : 0, o.there ? a.length : 0, g.day], f: by, o: way && g.doy, w: way, e: on })))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const send = btn('Send somebody this trail', async () => { const text = o.there ? `I got ${a.length} of 5 from ${start} to ${to} in ${plural(g.day, 'day')}.` : `Nobody made it from ${start} to ${to}. Mind the graves.`; try { if (navigator.share && matchMedia('(pointer: coarse)').matches) return await navigator.share({ title: 'Broken Axle', text, url: link }); } catch (e) { if (e.name === 'AbortError') return; } copy(`${text} ${link}`, send, 'Link copied', 'The link', link); }, { hint: `They race ${G.wagonOf(by)}${g.graves.length ? ', past your graves' : ''}` });
  // Crossing it again: the same trail, with the boards you left and the ones that were sent with it. Today's trail only counts as today's today.
  const same = { seed: g.seed, shape: g.shape, number: G.numberOf(g), daily: g.daily === today() ? g.daily : undefined, luck: g.sent ? g.luck : undefined, marks: (g.marks || []).filter(m => m.sent).map(m => [m.n, m.c, m.e]), sent: g.sent };
  const more = [h('div.opts.two', {}, send, btn('Cross this country again', () => { leave(); setup(same); }, { hint: boardsAt(g.seed + g.shape).some(m => !m.sent) ? 'Your graves are still there' : '' }), h('div.pair', {}, btn('Read the journal', () => journalSheet(start, to)), btn('See the map', mapSheet)), btn('Title page', () => { leave(); title(); })), h('p.dim.small', { style: 'margin-top:12px' }, `${G.trailName(g)}.`),
    acts(h('div.row', {}, btn('Make a poster', () => posterSheet(start, to)), btn('Set out again', () => { leave(); setup({}); }, { go: 1 })))];
  const cost = G.cost(g) && h('p', {}, G.cost(g));
  if (!o.there) return show(h('h2', {}, 'Nobody got there'), h('p', {}, `The wagon stands ${plural(west, 'mile')} west of ${start}, ${short ? fmtInt(short) : 'just'} short of ${to}. Grass is coming up through the floor. Somebody will find it, and look inside.`), g.sent && h('p', {}, against(g.sent)), g.graves.map(q => h('p', {}, h('b', {}, q.n), `, ${G.dateOf(g, q.day).text}, ${G.fate(q.cause)}.`, q.e ? h('i', {}, ` “${q.e}”`) : '')), cost, more);
  const s = o.score; show(h('h2', {}, `${to}, at last`), h('p.score', {}, h('span.big', {}, `Score ${fmtInt(s.total)}`), ' ', h('span.dim', {}, placing(s.total)), ' ', g.sent && h('span', {}, against(g.sent))), h('p', {}, `You reached the western sea on ${o.date}, after ${G.list([plural(g.day, 'day'), plural(Math.round(g.odo), 'mile'), g.stats.rivers && plural(g.stats.rivers, 'river')].filter(Boolean))}. It looks a good deal like the other one.`), G.became(g).map(([name, then]) => h('p', {}, h('b', {}, name), then)), g.graves.length ? h('p', {}, `Left beside the trail: ${G.list(g.graves.map(q => q.n))}.`) : '', cost,
    h('table', { style: 'margin-top:14px' }, s.rows.map(r => h('tr', {}, h('td', {}, `${fmtInt(r[0])} ${r[1]}`), h('td', {}, fmtInt(r[2])))), h('tr', {}, h('td', {}, `For a ${G.TRADES[g.job].label.toLowerCase()}`), h('td', {}, `× ${s.times}`)), h('tr.total', {}, h('td', {}, 'Score'), h('td', {}, fmtInt(s.total)))), more);
}
async function posterSheet(start, to) {
  await document.fonts.ready; const c = poster({ g, view, start, to }), url = c.toDataURL('image/png'), img = h('img', { src: url, alt: `A poster of the crossing from ${start} to ${to}` });
  const saveIt = async () => { const blob = await new Promise(r => c.toBlob(r, 'image/png')), file = new File([blob], 'broken-axle.png', { type: 'image/png' }); if (navigator.canShare && navigator.canShare({ files: [file] }) && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ files: [file] }); } catch { /* closed */ } return; } const a = h('a', { href: URL.createObjectURL(blob), download: 'broken-axle.png' }); a.click(); };
  let framed = false; try { framed = window.self !== window.top; } catch { framed = true; } openSheet('Your poster', h('div.in', {}, img, framed ? h('p', {}, 'Press and hold the picture, or right-click it, to save it.') : h('div.opts', {}, btn('Save the picture', saveIt, { go: 1 }))));
}

// ------------------------------------------------------------------ keys, links, start
$('#b-map').onclick = mapSheet; $('#b-menu').onclick = menu;
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return; if (e.key === 'Escape' && !sheet.hidden) return closeSheet(); if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return; keyed = true;
  // A key that is still down from the last screen, or pressed just as this one comes up, was meant for that one, and does
  // nothing here. Holding one down on + or − goes on buying.
  const on = e.target.closest?.('button'), press = e.key === ' ' || e.key === 'Enter';
  if ((press || /^[1-9]$/.test(e.key)) && !(on && on.closest('.step')) && (e.repeat || performance.now() - Math.max(shownAt, sheetAt) < 260)) { if (press && (on || mode === 'trail')) e.preventDefault(); return; }
  if (busy || !sheet.hidden || (e.key === ' ' && on && on !== parts.main)) return; // Space presses the button it's on
  if (e.key === ' ' && mode === 'trail') { e.preventDefault(); stopOrGo(); } else if (e.key.toLowerCase() === 'm' && g && mode !== 'title') mapSheet(); else if (/^[1-9]$/.test(e.key) && ['event', 'ways', 'stop', 'title', 'setup', 'rest'].includes(mode)) { const b = panel.querySelectorAll('.opts button')[+e.key - 1]; if (b && !b.disabled) b.click(); }
});
function readLink() {
  const t = /[#&]t=([\w-]*)/.exec(location.hash), s = /[#&]seed=(\d+)/.exec(location.hash), sh = /shape=(continent|inland|twin)/.exec(location.hash), whole = (n, a, b) => Number.isInteger(n) && n >= a && n <= b; incoming = null; cut = false;
  if (!t) { if (s && +s[1] % 1e7) incoming = { s: +s[1] % 1e7, h: sh ? sh[1] : 'continent', d: null, g: [], sent: null }; return; }
  try {
    const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t[1].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)))); if (!whole(o.s, 1, 1e7 + 11)) throw new Error('no trail in it');
    const boards = (Array.isArray(o.g) ? o.g : []).filter(q => Array.isArray(q) && whole(q[1], 0, W * H - 1)).slice(0, 5).map(q => [String(q[0]).slice(0, 16), q[1], String(q[2] || '').slice(0, 60)]);
    // How they did, if it can be true: a score, how many of the five were left, and the days it took.
    const r = Array.isArray(o.r) && o.r.length === 3 && whole(o.r[0], 0, 99999) && whole(o.r[1], 0, 5) && whole(o.r[2], 1, 2000) ? o.r : null;
    // Who they were, on one line and no longer than a name can be here, and the stops they made, each no sooner than the last. Whether
    // there is such a way is seen once the country has been grown (see begin).
    const by = typeof o.f === 'string' ? Array.from(o.f.replace(/[\p{C}\s]+/gu, ' ').trim()).slice(0, 16).join('').trim() : '', two = q => Array.isArray(q) && q.length === 2 && q.every(n => whole(n, 0, 9999));
    const way = r && whole(o.o, 0, 364) && Array.isArray(o.w) && o.w.length <= 60 && o.w.every((q, k) => two(q) && q[1] <= r[2] && (!k || q[1] >= o.w[k - 1][1])) ? o.w : null, on = way && two(o.e) ? o.e : undefined;
    incoming = { s: o.s, h: ['continent', 'inland', 'twin'].includes(o.h) ? o.h : 'continent', n: whole(o.n, Math.max(1, o.s - 11), o.s) ? o.n : undefined, d: isDay(o.d) && seedOf(o.d) === (o.n ?? o.s) && T.shapeOf(seedOf(o.d)) === o.h ? o.d : null, l: whole(o.l, 0, 1e9) ? o.l : undefined, g: boards, by, sent: r && { by, how: r, out: o.o, way, on } };
  } catch { cut = true; }
}
addEventListener('hashchange', () => { readLink(); if ((incoming || cut) && (mode === 'title' || !g)) title(); });
const guard = guardEdges({ surfaces: [scene, mapCanvas] }); if (inSheet()) history.replaceState(null, ''); // reloaded with a sheet open
readLink(); title(); requestAnimationFrame(frame);
if ('serviceWorker' in navigator && location.protocol.startsWith('http') && window.self === window.top) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
// For the tests and the screenshots.
window.axle = { look, get g() { return g; }, set g(v) { g = v; }, G, T, Q, get view() { return view; }, get mode() { return mode; }, place, pause, play, begin, title, save, event, ending };
