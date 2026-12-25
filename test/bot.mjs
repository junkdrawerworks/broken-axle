// Plays a crossing the way a sensible (or a careless) person might. Used by the tests and for balancing.
import * as G from '../js/game.js';
// Nothing anybody reads should have a hole in it.
const whole = (...t) => { for (const s of t) if (/undefined|NaN|null|\[object|  /.test(String(s).trim())) throw new Error('a hole in the text: ' + s); };
const low = g => g.food < 260 && g.bullets > 10 && g.day - g.lastHunt > 4, hunt = g => { if (g.help) return G.sendHunting(g); G.gain(g, 'food', G.between(g, 80, G.CARRY)); g.bullets -= 9; g.lastHunt = g.day; G.tick(g, { rest: true }); };
// `each` is told of the crossing before everything they do.
export function play(g, style = 'sensible', each = () => {}) {
  let asked = -1;
  const careful = style === 'sensible', want = { banker: [8, 1100, 10, 100, 2, 2, 1, 4], wheelwright: [6, 900, 8, 100, 1, 1, 1, 3], doctor: [6, 900, 8, 100, 1, 1, 1, 2], surveyor: [6, 850, 6, 80, 1, 1, 0, 2], farmer: [4, 600, 5, 60, 0, 1, 0, 1] }[g.job];
  const keys = ['oxen', 'food', 'clothes', 'bullets', 'wheels', 'axles', 'tongues', 'medicine'];
  const stock = part => { const s = G.shop(g); if (!s) return; keys.forEach((k, n) => { if (k in s) while (g[k] < want[n] * (part && k === 'food' ? Math.min(1, .2 + G.milesLeft(G.here(g)) / 2000) : 1) && G.buy(g, k)); }); };
  if (G.atStart(g)) stock(false);
  for (let guard = 0; guard < 1500 && !g.over; guard++) {
    each(g);
    if (g.pend.length) {
      const a = G.answers(g); let k = 0; whole(a.title, a.text, ...a.opts.map(o => `${o.label} ${o.hint || ''}`));
      if (a.id === 'river') { const i = s => a.opts.findIndex(o => o.label.startsWith(s) && !o.off), depth = G.riverNow(g, G.riverHere(g, g.pend[0].d.k)).depth; k = i('Walk') >= 0 ? i('Walk') : depth < 2.7 || !careful ? i('Ford') : i('Take') >= 0 ? i('Take') : i('Look') >= 0 ? i('Look') : i('Caulk') >= 0 ? i('Caulk') : i('Ford'); }
      else if (!careful) k = Math.floor(G.rnd(g) * a.opts.length);
      // Medicine, or the rest that is offered. The long one only if it will save them, and with four weeks' food left after it.
      else if (a.id === 'sick') k = a.opts[0].label !== 'Rest until it’s over' || (/ live$/.test(a.opts[0].hint) && g.food / G.dailyFood(g) >= g.party.find(p => p.name === g.pend[0].d.who).left + 28) ? 0 : a.opts.length - 1;
      // What is offered, if it isn't food they need themselves or something they have.
      else if (a.id === 'trade') k = a.opts.length > 1 && !a.opts[0].off && (g.pend[0].d.want === 'food' ? g.food > 45 * G.dailyFood(g) || g.oxen < 4 : true) && g[g.pend[0].d.give] < ({ food: 60 * G.dailyFood(g), oxen: 6, clothes: 2 * G.alive(g).length, medicine: 3 }[g.pend[0].d.give] || 1) ? 0 : a.opts.length - 1;
      const d = g.pend[0].d, r = G.answer(g, Math.max(0, k)); if (typeof r === 'string') whole(r);
      if (r && r.play === 'raft') { G.crossed(g, d.k); if (G.chance(g, .35)) G.wreck(g, .3, 'the river'); }
      continue;
    }
    // A long rest is seen out. When the food is low the careful break camp to hunt, and then go back to it.
    if (g.rest) { if (careful && low(g)) { const { left } = g.rest; G.breakCamp(g); if (!g.pend.length) { hunt(g); if (!g.over && left > 1) G.makeCamp(g, left - 1); } } else G.tick(g); continue; }
    if (!g.leg) {
      if (g.at === G.trail.end) break; if (g.been.length) stock(true);
      // Out of money, and short of food or of oxen: a day at each stop to see who'll trade.
      if (careful && asked !== g.at && g.been.length && g.money < 30 && (g.food < 30 * G.dailyFood(g) || g.oxen < 4)) { asked = g.at; const { food, things } = G.spare(g); if (food || things.length) { g.traded = (g.traded || 0) + 1; G.askAround(g); continue; } }
      if (careful && G.feel(g) < 55) { G.camp(g, 4); if (g.pend.length || g.over) continue; }
      const w = G.waysOn(g.at, g.been); if (!w.length) throw new Error('stuck at ' + G.stops[g.at].name); G.setOut(g, (careful ? w[0] : w[Math.floor(G.rnd(g) * w.length)]).to); continue;
    }
    if (careful) g.pace = 0; else g.pace = 1;
    const left = G.milesLeft(G.here(g)) / 17 * 15; g.rations = g.food < left * .5 ? 1 : 0;
    if (low(g)) { hunt(g); continue; }
    if (careful && G.feel(g) < 32) { G.camp(g, 3); continue; }
    G.tick(g);
  }
  return g;
}
