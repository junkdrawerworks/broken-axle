// Plays a crossing the way a sensible (or a careless) person might. Used by the tests and for balancing.
import * as G from '../js/game.js';
// Nothing anybody reads should have a hole in it.
const whole = (...t) => { for (const s of t) if (/undefined|NaN|null|\[object|  /.test(String(s).trim())) throw new Error('a hole in the text: ' + s); };
export function play(g, style = 'sensible') {
  const careful = style === 'sensible', want = { banker: [8, 1100, 10, 100, 2, 2, 1, 4], wheelwright: [6, 900, 8, 100, 1, 1, 1, 3], doctor: [6, 900, 8, 100, 1, 1, 1, 2], surveyor: [6, 850, 6, 80, 1, 1, 0, 2], farmer: [4, 600, 5, 60, 0, 1, 0, 1] }[g.job];
  const keys = ['oxen', 'food', 'clothes', 'bullets', 'wheels', 'axles', 'tongues', 'medicine'];
  const stock = part => { const s = G.shop(g); if (!s) return; keys.forEach((k, n) => { if (k in s) while (g[k] < want[n] * (part && k === 'food' ? Math.min(1, .2 + G.milesLeft(G.here(g)) / 2000) : 1) && G.buy(g, k)); }); };
  stock(false);
  for (let guard = 0; guard < 1500 && !g.over; guard++) {
    if (g.pend.length) {
      const a = G.answers(g); let k = 0; whole(a.title, a.text, ...a.opts.map(o => `${o.label} ${o.hint || ''}`));
      if (a.id === 'river') { const i = s => a.opts.findIndex(o => o.label.startsWith(s) && !o.off), depth = G.riverNow(g, G.riverHere(g, g.pend[0].d.k)).depth; k = i('Walk') >= 0 ? i('Walk') : depth < 2.7 || !careful ? i('Ford') : i('Take') >= 0 ? i('Take') : i('Look') >= 0 ? i('Look') : i('Caulk') >= 0 ? i('Caulk') : i('Ford'); }
      else if (!careful) k = Math.floor(G.rnd(g) * a.opts.length);
      else if (a.id === 'sick') k = 0;
      const d = g.pend[0].d, r = G.answer(g, Math.max(0, k)); if (typeof r === 'string') whole(r);
      if (r && r.play) { G.crossed(g, d.k); if (G.chance(g, .35)) G.wreck(g, .3, 'the river'); }
      continue;
    }
    if (!g.leg) {
      if (g.at === G.trail.end) break; if (g.been.length) stock(true);
      if (careful && G.feel(g) < 55) { G.camp(g, 4); if (g.pend.length || g.over) continue; }
      const w = G.waysOn(g.at, g.been); if (!w.length) throw new Error('stuck at ' + G.stops[g.at].name); G.setOut(g, (careful ? w[0] : w[Math.floor(G.rnd(g) * w.length)]).to); continue;
    }
    if (careful) g.pace = 0; else g.pace = 1;
    const left = G.milesLeft(G.here(g)) / 17 * 15; g.rations = g.food < left * .5 ? 1 : 0;
    if (g.food < 260 && g.bullets > 10 && g.day - g.lastHunt > 4) { G.gain(g, 'food', G.between(g, 80, G.CARRY)); g.bullets -= 9; g.lastHunt = g.day; G.tick(g, { rest: true }); continue; }
    if (careful && G.feel(g) < 32) { G.camp(g, 3); continue; }
    G.tick(g);
  }
  return g;
}
