// The crossing as a poster: the far shore, the names of both ends, and the line you took between them.
import { draw, inkFor, CREAM } from './scene.js';
import { fmtInt } from './world.js';
import { xOf, yOf } from './trail.js';
import { alive, list, trailName } from './game.js';

// Who arrived, and who didn't.
export function arrivals(g) {
  const here = alive(g).map(p => p.name), not = g.party.filter(p => !p.alive).map(p => p.name);
  return !g.over.there ? `${list(not)} set out. Nobody arrived.` : not.length ? `${list(here)} arrived. ${list(not)} did not.` : `${list(here)} all arrived.`;
}

export function poster({ g, view, start, to }) {
  const W = 1080, H = 1440, P = 840, M = 44, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
  const v = { ...view, inks: { ...view.inks }, sky: 'clear', dark: 0, camp: 0, river: 0, grave: 0, going: 1, mood: .8, stopAt: 250, snow: 0, west: g.over.there ? 1 : 0, east: 0, wagon: alive(g).length > 0 || true, narrow: false }, I = inkFor(v);
  c.fillStyle = CREAM; c.fillRect(0, 0, W, H); c.save(); c.beginPath(); c.rect(M, M, W - M * 2, P - M); c.clip(); c.translate(M, M); draw(c, W - M * 2, P - M, v, 3); c.restore();
  c.fillStyle = I.ink; c.fillRect(M, P, W - M * 2, H - P - M); c.fillStyle = CREAM; c.textAlign = 'center';
  const fitText = (t, y, max, size, font = '"League Gothic"') => { c.font = `${size}px ${font}`; const w = c.measureText(t).width; if (w > max) c.font = `${Math.floor(size * max / w)}px ${font}`; c.fillText(t, W / 2, y); };
  fitText(`${start} to ${to}`.toUpperCase(), P + 150, W - M * 2 - 90, 158);
  // The line taken, laid along the width, with a small board wherever somebody was left.
  const pts = g.path, x0 = Math.min(...pts.map(xOf)), x1 = Math.max(...pts.map(xOf)), y0 = Math.min(...pts.map(yOf)), y1 = Math.max(...pts.map(yOf)), bw = W - M * 2 - 180, bh = 150, s = Math.min(bw / Math.max(1, x1 - x0), bh / Math.max(1, y1 - y0)), ox = W / 2 - (x0 + x1) / 2 * s, oy = P + 276 - (y0 + y1) / 2 * s, X = i => ox + xOf(i) * s, Y = i => oy + yOf(i) * s;
  c.lineJoin = c.lineCap = 'round'; c.strokeStyle = CREAM; c.lineWidth = 6; c.setLineDash([2, 13]); c.beginPath(); pts.forEach((i, k) => k ? c.lineTo(X(i), Y(i)) : c.moveTo(X(i), Y(i))); c.stroke(); c.setLineDash([]);
  for (const [i, r] of [[pts[0], 10], [pts[pts.length - 1], 13]]) { c.fillStyle = I.ink; c.beginPath(); c.arc(X(i), Y(i), r + 5, 0, 7); c.fill(); c.fillStyle = r > 11 && g.over.there ? '#f08a5c' : CREAM; c.beginPath(); c.arc(X(i), Y(i), r, 0, 7); c.fill(); }
  for (const q of g.graves) { const x = X(q.c), y = Y(q.c); c.fillStyle = I.ink; c.fillRect(x - 16, y - 34, 32, 40); c.fillStyle = CREAM; c.beginPath(); c.moveTo(x - 11, y); c.lineTo(x - 11, y - 17); c.arc(x, y - 17, 11, Math.PI, 0); c.lineTo(x + 11, y); c.closePath(); c.fill(); }
  const slab = '"Zilla Slab"', wide = W - M * 2 - 90; c.fillStyle = CREAM;
  fitText(`${fmtInt(Math.round(g.odo))} miles in ${g.day} ${g.day === 1 ? 'day' : 'days'}.`, H - M - 136, wide, 42, slab);
  fitText(arrivals(g), H - M - 84, wide, 38, slab);
  c.globalAlpha = .8; fitText(`${trailName(g)} · broken-axle.junkdrawer.works`, H - M - 34, wide, 27, slab); return cv;
}
