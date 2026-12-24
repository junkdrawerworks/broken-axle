// Floating the wagon across: seen from above, the far bank coming up on the left, everything else coming down the river.
import { inkFor, mixCss, grain, CREAM } from './scene.js';

export function raft({ canvas, view, depth, sfx, hud, size }) {
  return new Promise(done => {
    const c = canvas.getContext('2d'), I = inkFor({ ...view, dark: 0 }), hard = Math.min(1, (depth - 2) / 5), LEN = 15 + hard * 5;
    let t = 0, last = performance.now(), y = .5, vy = 0, aim = .5, hits = 0, shake = 0, safe = 0, over = false, gone = false, next = .4; const junk = [], wake = [], held = new Set();
    const move = e => { if (e.type === 'pointermove' && !e.buttons && e.pointerType !== 'mouse') return; const r = canvas.getBoundingClientRect(); aim = Math.max(.08, Math.min(.92, (e.clientY - r.top) / r.height)); e.preventDefault(); };
    // A key moves where the wagon is making for, which it trails behind. Let go, it makes for a little way on from where it is.
    const letGo = d => { if (d ? held.delete(d) : held.size) aim = Math.max(.08, Math.min(.92, y + vy * .12)); if (!d) held.clear(); }, away = () => letGo();
    const key = e => { const d = { arrowup: -1, w: -1, arrowdown: 1, s: 1 }[e.key?.toLowerCase()]; if (d) { e.type === 'keydown' ? held.add(d) : letGo(d); e.preventDefault(); } };
    canvas.addEventListener('pointerdown', move); canvas.addEventListener('pointermove', move); addEventListener('keydown', key); addEventListener('keyup', key); addEventListener('blur', away); document.addEventListener('visibilitychange', away); // a key let go in another window is never heard of
    const end = () => { over = true; canvas.removeEventListener('pointerdown', move); canvas.removeEventListener('pointermove', move); removeEventListener('keydown', key); removeEventListener('keyup', key); removeEventListener('blur', away); document.removeEventListener('visibilitychange', away); setTimeout(() => { gone = true; done({ hits }); }, 650); }; // gone: the result is up, and the picture is the trail's again
    const w1 = mixCss(I.raw.top, '#2f7f92', .45), w2 = mixCss(I.raw.top, I.raw.hor, .32), w3 = mixCss(I.raw.top, I.raw.ink, .38);
    (function frame(now) {
      if (gone) return;
      const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt; const { w, h } = size(), S = Math.min(w / 560, h / 330), go = Math.min(1, t / LEN), rx = w * .7, speed = (74 + hard * 40) * S;
      // The far bank's edge at height Y, once it is in sight. Whatever has reached it is under the land, and in nobody's way.
      const far = Math.min(rx - 45 * S, rx - 47 * S - (LEN - t) * speed), edge = Y => far + 13 * S + Math.sin(Y / h * 12 * 1.9 - 1) * 9 * S, landed = j => far > -60 && j.x < edge(j.y);
      for (const d of held) aim = Math.max(.08, Math.min(.92, aim + d * dt * .85)); vy += ((aim - y) * 11 - vy * 4.4) * dt; vy += .1 * hard * dt; y = Math.max(.06, Math.min(.94, y + vy * dt)); shake = Math.max(0, shake - dt * 2.4); safe = Math.max(0, safe - dt);
      next -= dt; if (next <= 0 && go < .84 && far < -72 * S) { const log = Math.random() < .42; junk.push({ log, x: -50 * S, y: h * (log ? -.1 + Math.random() * .75 : Math.random()), r: (log ? 14 : 15 + Math.random() * 15) * S, a: Math.random() * 3, s: Math.random() * 99 | 0, vy: log ? (30 + Math.random() * 36) * S : 0 }); next = (.98 - hard * .4) * (.6 + Math.random() * .8); }
      const ry = y * h; for (const j of junk) { j.x += speed * dt * (j.log ? 1.12 : 1); j.y += j.vy * dt; j.a += dt * (j.log ? .5 : 0); if (!j.hit && !safe && !over && !landed(j)) { const dx = Math.max(0, Math.abs(j.x - rx) - 43 * S), dy = Math.max(0, Math.abs(j.y - ry) - 21 * S); if (dx * dx + dy * dy < (j.r * .85) ** 2) { j.hit = 1; hits++; shake = 1; safe = .9; vy += (ry > j.y ? 1 : -1) * .75; sfx.thud(); sfx.splash(); } } } while (junk[0] && junk[0].x > w + 60) junk.shift();
      c.fillStyle = w1; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 44; i++) { const X = ((i * 137.5 + t * speed) % (w + 160)) - 80, Y = ((i * 89.3 + t * (26 + (i % 5) * 9) * S) % (h + 40)) - 20, L = (17 + (i * 31) % 40) * S; c.fillStyle = i % 3 ? w2 : w3; c.globalAlpha = .55; c.beginPath(); c.moveTo(X - L, Y); c.quadraticCurveTo(X, Y - 4.5 * S, X + L, Y); c.quadraticCurveTo(X, Y + 1.5 * S, X - L, Y); c.fill(); } c.globalAlpha = 1;
      const bank = (x, side) => { const line = d => { for (let q = 0; q <= 12; q++) c.lineTo(x - side * d + Math.sin(q * 1.9 + side) * 9 * S, h * q / 12); }; // a dark lip, the land behind it, and a line of foam
        for (const [d, col] of [[13 * S, mixCss(I.raw.ground, I.raw.ink, .38)], [5 * S, I.ground]]) { c.fillStyle = col; c.beginPath(); c.moveTo(side < 0 ? -9 : w + 9, -9); line(d); c.lineTo(side < 0 ? -9 : w + 9, h + 9); c.closePath(); c.fill(); }
        c.strokeStyle = CREAM; c.globalAlpha = .6; c.lineWidth = 2.4 * S; c.lineJoin = 'round'; c.beginPath(); line(16 * S); c.stroke(); c.globalAlpha = 1; };
      const near = w * .87 + t * speed; if (near < w + 50) bank(near, 1);
      for (const j of junk) { c.save(); c.translate(j.x, j.y); if (j.log) { c.rotate(.5 + Math.sin(j.a) * .4); c.fillStyle = mixCss('#6b4630', I.raw.ink, .2); c.beginPath(); c.roundRect(-34 * S, -7 * S, 68 * S, 14 * S, 6 * S); c.fill(); c.fillStyle = '#9a6d48'; c.fillRect(-28 * S, -5 * S, 54 * S, 4 * S); c.fillStyle = '#d8b487'; c.beginPath(); c.ellipse(32 * S, 0, 4 * S, 6.6 * S, 0, 0, 7); c.fill(); } else { c.fillStyle = w2; c.beginPath(); c.ellipse(4 * S, 3 * S, j.r * 1.35, j.r * 1.05, 0, 0, 7); c.fill(); const n = 7, pt = (k, m) => { const a = k / n * 6.283, r = j.r * m * (.82 + ((j.s * (k + 3)) % 10) / 28); return [Math.cos(a) * r, Math.sin(a) * r]; }; c.fillStyle = mixCss(I.raw.farS, I.raw.ink, .42); c.beginPath(); for (let k = 0; k < n; k++) c.lineTo(...pt(k, 1)); c.closePath(); c.fill(); c.fillStyle = mixCss(I.raw.far, CREAM, .25); c.beginPath(); for (let k = 0; k < n; k++) { const p = pt(k, .62); c.lineTo(p[0] - j.r * .15, p[1] - j.r * .18); } c.closePath(); c.fill(); } c.restore(); }
      if (far > -60) bank(far, -1);
      if (Math.random() < .5) wake.push({ x: rx + 45 * S, y: ry + (Math.random() - .5) * 34 * S, t: 0 }); for (const q of wake) { q.t += dt; q.x += speed * dt; q.y += 18 * dt * S; c.fillStyle = `rgba(251,241,218,${Math.max(0, .5 - q.t * .55)})`; c.beginPath(); c.arc(q.x, q.y, (2 + q.t * 4) * S, 0, 7); c.fill(); } while (wake[0] && wake[0].t > .9) wake.shift();
      c.save(); c.translate(rx + Math.sin(t * 60) * shake * 3, ry); c.rotate(vy * .5 + Math.sin(t * 2.3) * .03 + Math.sin(t * 34) * shake * .06); c.scale(S, S); c.fillStyle = 'rgba(16,32,40,.25)'; c.beginPath(); c.ellipse(4, 7, 55, 28, 0, 0, 7); c.fill();
      for (const q of [-25, 25]) { c.fillStyle = '#7a5236'; c.beginPath(); c.roundRect(-46, q - 5, 92, 10, 5); c.fill(); c.fillStyle = '#a97a50'; c.fillRect(-42, q - 3.6, 84, 2.6); } c.fillStyle = I.boxS; c.fillRect(-39, -21, 78, 42); c.fillStyle = I.box; c.fillRect(-48, -13, 14, 26); c.fillStyle = I.canvas; c.beginPath(); c.roundRect(-35, -19, 70, 38, 7); c.fill(); c.fillStyle = I.canvasS; c.fillRect(-35, 7, 70, 12); for (const q of [-19, -2, 15]) c.fillRect(q, -19, 2.4, 38);
      for (const [px, py, col] of [[-42, -6, I.acc], [-41, 7, I.top]]) { c.fillStyle = col; c.beginPath(); c.arc(px, py, 6, 0, 7); c.fill(); c.fillStyle = I.ink; c.beginPath(); c.arc(px, py, 4, 0, 7); c.fill(); } c.restore(); grain(c, w, h);
      hud({ go, hits }); if (!over && t >= LEN) end(); requestAnimationFrame(frame);
    })(last);
  });
}
