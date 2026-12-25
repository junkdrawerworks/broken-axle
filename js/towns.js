// What a stop looks like, what people there say, and what there is to find. The advice is true: it is read off the road ahead.
import { D, B, GOODS, realmDisplay, hash3, fmtInt, world } from './world.js';
import { stops, trail, waysOn } from './trail.js';
import { one, chance, fresh, recall, gain, alive, riverNow, howDeep, usual, dateOf, sicken, push, snap, tell } from './game.js';
import { POSTS } from './trail.js';

export const FT = 3.2808;
const LMK = { ruin: 'Ruins', tower: 'A tower', temple: 'A temple', cave: 'Caves', battle: 'An old battlefield', monument: 'A monument' };
export function kindOf(s) { return s.kind === 'landmark' ? LMK[s.sub] : s.kind === 'post' ? POSTS[s.sub].label : { capital: 'A capital', city: 'A city', town: 'A town', village: 'A village' }[s.kind]; }
export function realmAt(i) { const o = D.owner[i]; return o >= 0 && D.realms[o] ? D.realms[o] : null; }
const ofRealm = r => realmDisplay(r.place.realm).replace(/^The /, 'the ');
export function subtitle(s) { const r = realmAt(s.i); return `${kindOf(s)}${s.pop ? ` of ${fmtInt(s.pop)}` : ''}${r ? `, in ${ofRealm(r)}` : ', in nobody’s country'}`; }

export function describeStop(g) {
  const s = stops[g.at], b = D.biome[s.i], good = GOODS[b] || ['bread'], h = hash3(s.i, 4, world.seed), pickd = a => a[h % a.length];
  if (g.at === trail.start) return `Everyone here is going somewhere else, and has opinions about axles. The sea is behind you. The other one is ${fmtInt(trail.miles)} miles west, at ${stops[trail.end].name}, and nobody here has seen it.`;
  if (s.kind === 'capital') return pickd([`Broad streets, a palace, and a line for something. The line has been here longer than the palace.`, `The capital is proud of its ${good[0]}, its bridges and its smell, in that order.`]);
  if (s.kind === 'city') return pickd([`A city that lives on ${good[0]}. People step around your oxen without looking up.`, `There are nine bakers and one wheelwright here, and the wheelwright is at lunch.`]);
  if (s.kind === 'town') return pickd([`A market town. Today’s market is ${good[0]}, and so was yesterday’s.`, `The whole town came out to look at the wagon, then went back in, satisfied.`, `The inn is called The Last Good Bed. There are two beds.`]);
  if (s.kind === 'village') return pickd([`Eleven houses and a dog that belongs to all of them.`, `The village deals in ${good[0]}, when somebody comes. Nobody comes.`, `An old man is sitting outside the only shop. He is the shop.`]);
  const before = g.been.filter(k => stops[k].kind === 'post' && stops[k].sub === s.sub).length, turn = (...ways) => ways[(world.seed + before) % ways.length]; // the two that come up most take it in turns
  if (s.kind === 'post') return { ferry: turn('A landing, a rope and a flat boat with a lot of patches. The ferryman watches you work out that there’s no bridge.', 'A landing, a bell, and a flat boat on the far side. You ring. Somebody over there waves, and sits back down.'), pass: 'A stone hut with a stove, a long way up. The wind has a room here all year round.', wells: 'Three holes in the ground with water at the bottom, and somebody charging for the bucket.', woods: turn('Tents, stumps and the sound of axes. Everyone here is missing at least one fingertip and will show you where.', 'A cook tent, a saw pit and smoke. They’ve cut down every tree you can see, and they know about some others.'), plains: 'One building with a flag on it, and grass to the edge of the world on every side.', ice: 'A hut that smells of furs and lamp oil. They’re pleased to see you in a way that suggests it’s been a while.', marsh: 'A house on legs. You can hear the frogs from here, and probably from anywhere.' }[s.sub];
  return { ruin: `Whoever built this meant it to last, and it has, longer than whoever they were.`, tower: 'It stands by itself and looks a long way in every direction. The door’s open.', temple: 'Steps, a great many of them, and somebody sweeping the top one.', cave: 'A cold breath comes out of the hill, and then it goes back in.', battle: 'Flags, mostly rags now. The grass is very green.', monument: 'It has a name on it. The name’s worn away, and people have been adding their own.' }[s.sub];
}

// Three people with something to say: at least two of them about the road ahead.
const WHO = ['a carter', 'a woman mending a net', 'the smith', 'a boy on a fence', 'a man with one boot', 'the innkeeper', 'a trapper', 'two sisters selling onions', 'a soldier, off duty', 'a mapmaker’s widow', 'somebody’s grandmother', 'a tinker', 'a man who came back', 'the schoolteacher'];
const IDLE = ['“You’ve got the look of someone who bought one spare axle.”', '“My brother went west. He writes to say it’s mostly more east.”', '“Don’t name the oxen. Well, you can name them.”', '“If a man called Pell offers you a cutoff, it isn’t one.”', '“The trick with dysentery is not to have it.”', '“Everyone asks how far it is. Nobody asks how I am.”', '“I’d come with you, only I’ve just sat down.”', '“Rest your people when they’re tired, not when they fall over. You’d be surprised who gets that wrong.”', '“You can’t eat bullets. I’ve looked into it.”', '“Ice wants a week of hard frost before it’ll take a wagon. I’ve seen it given six days.”', '“A steady pace gets there. A grueling one gets there with fewer people.”', '“There’s good land out west, they say. They said that about here.”', '“I had a wagon once. Now I have a shed, on wheels, that doesn’t move.”', '“Buy clothes before the mountains. In the mountains they know why you’re asking.”', '“Never ford anything you can’t see the bottom of. Never look too hard at the bottom, either.”', '“You’ll want two axles. You’ll want three, but you’ll want two first.”', '“The last party had a piano. You’ll pass it.”', '“Medicine costs a lot because it works. The cheap stuff costs a lot as well.”', '“Oxen are slower than mules and smarter than horses, and they know it.”', '“I tell everyone the same thing, and none of them write it down.”', '“Grass is free. Stop now and then and let them have some.”', '“Hunting’s poor if you stay put. They hear about you.”', '“My cousin drew a map of all this. He’d never been. It was a lovely map.”', '“If you see a hat in the road, there’s sometimes a man under it.”', '“Wait at a high river and it drops. Unless it rains. Then you’ve had a day.”', '“Everybody waves going out.”'];
export function talk(g) {
  if (g.said && g.said.at === g.at && g.said.day === g.day) return g.said.t;
  const s = stops[g.at], seed = hash3(s.i, g.been.length, world.seed), ways = waysOn(g.at, g.been), facts = [], rivers = [];
  ways.forEach((l, k) => {
    const to = stops[l.to].name, deepest = l.crossings.map(c => ({ name: c.name, at: Math.round(c.at), ...riverNow(g, c) })).sort((a, b) => b.depth - a.depth)[0];
    if (deepest && deepest.depth > 2.1) { const k = rivers.findIndex(r => r.name === deepest.name && r.at === deepest.at); if (k < 0) rivers.push(deepest); else if (rivers[k].depth < deepest.depth) rivers[k] = deepest; }
    if (l.top > 900) { let m = -1; const cell = l.cells[l.at.indexOf(l.topAt)], now = g.doy + g.day; for (let d = 0; d < 200; d += 5) if (usual(cell, (now + d) % 365) < 0) { m = d; break; } facts.push([4, `“The way to ${to} climbs to ${fmtInt(Math.round(l.top * FT / 100) * 100)} feet. ${m < 0 ? 'It’s open now, and it’ll stay open a good while.' : m < 20 ? 'There’s snow up there already.' : `You want to be over it before ${dateOf(g, g.day + m).month}. After that it’s snow.`}”`]); }
    const dry = (l.land[B.DESERT] || 0) * 6.2; if (dry > 25) facts.push([3.5, `“There’s ${Math.round(dry / 5) * 5} miles of desert before ${to}. Fill everything that holds water. Fill the hats.”`]);
    const dark = ['JUNGLE', 'TRAIN', 'MARSH'].reduce((t, b) => t + (l.land[B[b]] || 0), 0) * 6.2; if (dark > 40) facts.push([2.5, [`“${to}’s ${Math.round(l.miles)} miles, and most of it’s trees and wet. You’ll wish it was farther and drier.”`, `“It’s ${Math.round(l.miles)} miles to ${to}, most of it trees and wet. Something grew on my hat.”`]]);
    for (const b of l.borders) facts.push([2, `“You’ll cross into ${ofRealm(D.realms[b.realm])} on the way to ${to}. They charge for it. Be polite about the hat.”`]);
    if (stops[l.to].kind === 'landmark') facts.push([1.6, `“${to}? There’s nothing to buy there. Go and look anyway.”`]);
  });
  // The deepest river on each way, once, with every way that meets it there. The remark goes with what fording it says.
  for (const { name, at, depth, ice } of rivers) {
    const on = ways.filter(l => l.crossings.some(c => c.name === name && Math.round(c.at) === at)).map(l => stops[l.to].name), all = on.length > 1 && on.length === ways.length;
    facts.push([3 + depth / 4, `“${all ? 'Whichever way you go, you’ll' : `Going to ${on.join(' or ')}? Then you’ll`} ${at ? `meet ${name}, ${at} ${at > 1 ? 'miles' : 'mile'} out` : `have ${name} to cross first, right here`}. ${ice ? 'It’s frozen from bank to bank this week' : `It was running ${depth.toFixed(1)} feet deep this week${['. You’ll get your knees wet', '. That’s over your axles', '. That’s too deep to drive through'][howDeep(depth)] || ', and I wouldn’t walk it for money'}`}.”`]);
  }
  if (ways.length > 1 && g.been.length % 3 === 1) { const q = ways.slice().sort((a, b) => a.days - b.days)[0]; facts.push([2.4, `“Quickest is ${stops[q.to].name}, if quick’s what you want. People who come through here always say it is.”`]); }
  facts.sort((a, b) => b[0] - a[0]);
  const heard = g.heard || (g.heard = []), unheard = t => !heard.includes(t);
  const out = facts.slice(0, 2).map(f => Array.isArray(f[1]) ? fresh(g, 'wet', f[1]) : f[1]), rest = IDLE.map((t, k) => [hash3(k, seed, 9), t]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  while (out.length < 3) { const t = rest.find(t => unheard(t) && !out.includes(t)) || rest.find(t => !out.includes(t)); out.push(t); }
  for (const t of out) if (IDLE.includes(t) && unheard(t)) heard.push(t);
  g.said = { at: g.at, day: g.day, t: out.map((t, k) => ({ who: WHO[(seed + k * 5) % WHO.length], t })) };
  return g.said.t;
}

// A landmark can be looked into, once.
export function explore(g) {
  const s = stops[g.at], c = alive(g), was = snap(g), p = one(g, c), n = p.name, good = chance(g, .62);
  g.looked = (g.looked || []).concat(g.at);
  const best = () => { for (const q of c) q.hp = Math.min(100, q.hp + 9); };
  const T = {
    ruin: () => good ? (g.money += 35, `${n} moved a loose stone, and there was a jar behind it with $35 in old coins inside. You put the stone back.`) : (p.hp = Math.max(1, p.hp - 12), recall(p, 'stairs'), `${n} went to see what was down the stairs. What was down there was the rest of the stairs, all at once.`),
    tower: () => (g.maps !== 'all' && g.maps.push([s.i, 46]), 'You climbed to the top and could see for days. You drew all of it. It’s on your map.'),
    temple: () => (best(), 'The one with the broom brought out soup and asked no questions. You slept on a stone floor, better than you have in weeks.'),
    cave: () => good ? (gain(g, 'medicine', 2), `Someone has been living in here, neatly. They’ve gone, and left a shelf of bottles. Two of them are medicine.`) : (push(g, 'sick', { who: n, ail: 'fever' }), sicken(g, p, 'fever'), `It goes back a long way, and it’s wet. ${n} came out shivering, with a fever.`),
    battle: () => good ? (gain(g, 'bullets', 40), 'You found forty good bullets in the grass, and walked out more quietly than you walked in.') : 'You read the names on what’s left of the flags. Neither side is anyone you’ve heard of.',
    monument: () => (best(), `Everyone added their name. ${n}’s is the largest and has a drawing of an ox.`),
  };
  const t = T[s.sub](); tell(g, was, s.name, t); return t;
}
export const landWords = l => { const n = { [B.GRASS]: 'grassland', [B.STEPPE]: 'dry plains', [B.SAVANNA]: 'savanna', [B.TFOREST]: 'woods', [B.TRAIN]: 'wet forest', [B.TAIGA]: 'pine forest', [B.TUNDRA]: 'tundra', [B.ICE]: 'ice', [B.SNOW]: 'snowfields', [B.DESERT]: 'desert', [B.TROP]: 'warm forest', [B.JUNGLE]: 'jungle', [B.ALPINE]: 'bare rock', [B.MARSH]: 'marsh' }, t = Object.values(l.land).reduce((a, b) => a + b, 0); const top = Object.entries(l.land).filter(([b, k]) => n[b] && k / t > .16).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([b]) => n[b]); return top.join(' and ') || 'mixed country'; };
