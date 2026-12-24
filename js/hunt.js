// Hunting: half a minute of animals crossing open ground. A shot takes a moment to get there, so aim ahead.
import { B } from './world.js';
import { inkFor, sky, land, ground, front, air, grain, plant, mix, mixCss, ease, CREAM } from './scene.js';

// size, weight in lb, speed, hits it takes, and how it is built
const BEASTS = {
  rabbit: { lb: 4, v: 150, s: .32, hits: 1, hop: 1, col: '#a98a68', ears: 1 }, bird: { lb: 6, v: 125, s: .34, hits: 1, fly: 1, col: '#5d5148' },
  deer: { lb: 95, v: 118, s: .95, hits: 1, col: '#a8683c', antler: 1, neck: 1 }, antelope: { lb: 75, v: 145, s: .82, hits: 1, col: '#c98f4e', horn: 1, neck: 1 }, reindeer: { lb: 150, v: 92, s: 1.05, hits: 1, col: '#8b7a68', antler: 1.3, neck: .8 },
  boar: { lb: 110, v: 100, s: .72, hits: 1, col: '#5a4438', low: 1 }, goat: { lb: 70, v: 84, s: .72, hits: 1, col: '#e6dcc6', horn: 1.3, neck: .7 }, bison: { lb: 520, v: 62, s: 1.5, hits: 2, col: '#5b3a28', hump: 1, low: .5 }, bear: { lb: 260, v: 78, s: 1.25, hits: 2, col: '#4a3429', low: .8, round: 1 },
};
const LIVES = { [B.GRASS]: ['bison', 'deer', 'rabbit', 'bird', 'antelope', 'rabbit'], [B.STEPPE]: ['antelope', 'bison', 'rabbit', 'bird', 'antelope'], [B.SAVANNA]: ['antelope', 'antelope', 'bison', 'bird', 'boar'], [B.TFOREST]: ['deer', 'boar', 'rabbit', 'bird', 'deer', 'bear'], [B.TRAIN]: ['deer', 'bear', 'bird', 'rabbit'], [B.TAIGA]: ['reindeer', 'deer', 'bear', 'rabbit', 'bird'], [B.TUNDRA]: ['reindeer', 'reindeer', 'rabbit', 'bird'], [B.ICE]: ['bird', 'rabbit', 'reindeer'], [B.SNOW]: ['bird', 'goat', 'rabbit'], [B.DESERT]: ['rabbit', 'bird', 'antelope', 'rabbit'], [B.TROP]: ['boar', 'deer', 'bird', 'boar'], [B.JUNGLE]: ['boar', 'bird', 'boar', 'bird'], [B.ALPINE]: ['goat', 'goat', 'bird', 'rabbit'], [B.MARSH]: ['bird', 'bird', 'boar', 'bird'] };

function beast(c, b, x, y, S, dir, a, v) {
  const s = b.s * S * 1.05, col = v.dark ? mixCss(b.col, '#142040', .4) : b.col, sh = mixCss(b.col, '#1c1614', .38); c.save(); c.translate(x, y); c.scale(-dir * s, s);
  if (b.fly) { const f = Math.sin(a * 2.2) * 22; c.fillStyle = col; c.beginPath(); c.ellipse(0, 0, 24, 8, -.1, 0, 7); c.fill(); c.beginPath(); c.moveTo(-18, -2); c.lineTo(-40, -7); c.lineTo(-22, 5); c.fill(); c.fillStyle = sh; c.beginPath(); c.moveTo(-6, -3); c.quadraticCurveTo(4, -26 - f, 22, -28 - f * 1.3); c.quadraticCurveTo(16, -8, 12, 0); c.closePath(); c.fill(); c.restore(); return; }
  c.fillStyle = 'rgba(20,24,30,.2)'; c.beginPath(); c.ellipse(0, 0, 36, 4, 0, 0, 7); c.fill();
  const up = b.hop ? Math.abs(Math.sin(a)) * -16 : Math.sin(a * 2) * -1.6; c.translate(0, up);
  const L = b.low ? 24 - b.low * 7 : 27, leg = (X, ph, cc) => { const q = Math.sin(a + ph) * 11; c.strokeStyle = cc; c.lineWidth = b.hump || b.round ? 7 : 4.2; c.beginPath(); c.moveTo(X, -L); c.lineTo(X + q * .5, -L * .5); c.lineTo(X + q, -up); c.stroke(); };
  if (!b.hop) { leg(-19, 2.4, sh); leg(15, .5, sh); }
  c.fillStyle = col; c.beginPath(); c.moveTo(24, -L - 20); if (b.hump) c.bezierCurveTo(6, -L - 25, -12, -L - 42, -26, -L - 24); else c.bezierCurveTo(8, -L - (b.round ? 32 : 23), -10, -L - (b.round ? 28 : 21), -24, -L - 21); c.bezierCurveTo(-34, -L - 8, -28, -L + 5, -18, -L + 4); c.lineTo(20, -L + 3); c.bezierCurveTo(31, -L, 32, -L - 14, 24, -L - 20); c.fill();
  c.fillStyle = sh; c.beginPath(); c.moveTo(-27, -L - 3); c.quadraticCurveTo(0, -L + 1, 27, -L - 5); c.lineTo(22, -L + 3); c.lineTo(-19, -L + 4); c.closePath(); c.fill();
  const n = b.neck || 0, hx = -34 - n * 6, hy = -L - 18 - n * 20; c.fillStyle = col; c.beginPath(); c.moveTo(-16, -L - 20); c.lineTo(hx + 5, hy - 5); c.lineTo(hx - 13, hy + 6); c.lineTo(hx - 11, hy + 12); c.lineTo(hx + 5, hy + 11); c.lineTo(-25, -L - 2); c.closePath(); c.fill();
  if (b.hump) { c.fillStyle = sh; c.beginPath(); c.arc(-31, -L - 13, 14, 0, 7); c.fill(); } c.fillStyle = '#17130f'; c.beginPath(); c.arc(hx - 2, hy + 3, 1.7, 0, 7); c.fill();
  c.strokeStyle = b.antler ? '#e6d3ac' : sh; c.lineWidth = 2.6; c.beginPath();
  if (b.antler) { const k = b.antler; c.moveTo(hx + 3, hy - 4); c.quadraticCurveTo(hx + 14 * k, hy - 16 * k, hx + 5 * k, hy - 30 * k); c.moveTo(hx + 8 * k, hy - 13 * k); c.lineTo(hx - 5 * k, hy - 21 * k); c.moveTo(hx + 10 * k, hy - 20 * k); c.lineTo(hx + 19 * k, hy - 29 * k); }
  if (b.horn) { c.moveTo(hx + 2, hy - 4); c.quadraticCurveTo(hx + 8, hy - 16 * b.horn, hx + 17 * b.horn, hy - 15 * b.horn); } if (b.ears) { c.lineWidth = 6; c.moveTo(hx + 4, hy); c.lineTo(hx + 11, hy - 24); } if (b.hump) { c.strokeStyle = '#e6d3ac'; c.moveTo(-34, -L - 23); c.quadraticCurveTo(-42, -L - 27, -39, -L - 35); } c.stroke();
  if (!b.hop) { leg(-15, 0, col); leg(20, 2.9, col); } else { c.fillStyle = '#f3ead6'; c.beginPath(); c.arc(28, -L - 9, 7, 0, 7); c.fill(); c.strokeStyle = sh; c.lineWidth = 6; c.beginPath(); c.moveTo(16, -L + 2); c.lineTo(24, -L + 20); c.moveTo(-18, -L + 2); c.lineTo(-24, -L + 18); c.stroke(); } c.restore();
}

const TRUNKS = ['pine', 'tall', 'broad', 'jungle', 'round']; // what grows here that a shot can't go through
const RELOAD = .62; // seconds before it will fire again
const WAY = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }, SLOW = 90, FAST = 420; // the ring, in four hundredths of the picture's height a second
// Runs a hunt on a canvas and resolves with { lb, shots, got } when the time, the bullets or the person's patience runs out.
export function hunt({ canvas, view, bullets, scarce = 0, sfx, hud, stop, size }) {
  return new Promise(done => {
    const c = canvas.getContext('2d'), v = { ...view, inks: { ...view.inks }, wagon: false, river: 0, grave: 0, camp: 0, stop: null, going: 0, dark: 0 }, kinds = LIVES[v.biome] || LIVES[B.GRASS];
    let left = 30, t = 0, last = performance.now(), next = .3, shots = 0, lb = 0, reload = 0, over = false, gone = false, waited = false, empty = 0, said = -9, aim = [0, 0]; const herd = [], fly = [], fx = [], got = {};
    const trees = []; for (let k = 0; k < 4; k++) trees.push({ x: .08 + k * .26 + Math.random() * .12, s: .8 + Math.random() * .4 });
    const kind = { [B.TAIGA]: 'pine', [B.TRAIN]: 'tall', [B.TROP]: 'broad', [B.JUNGLE]: 'jungle', [B.SAVANNA]: 'acacia', [B.DESERT]: 'cactus', [B.MARSH]: 'reed', [B.ALPINE]: 'pine', [B.STEPPE]: 'bush', [B.TUNDRA]: 'bush', [B.GRASS]: 'bush', [B.ICE]: 'none', [B.SNOW]: 'none' }[v.biome] || 'round';
    const at = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const fire = e => { e.preventDefault(); ring.on = false; shoot(...at(e)); }, shoot = (x, y) => { if (over || shots >= bullets) return; if (reload > 0) return sfx.click(); shots++; reload = RELOAD; aim = [x, y]; fly.push({ x, y, t: .14 }); fx.push({ x, y, t: 0, k: 'aim' }); sfx.shot(); };
    // From the keyboard, the arrow keys bring up a ring and move it: a small step for a touch, then faster the longer one is
    // held. Space or Enter shoots at it, unless it's for a button, and Escape heads back.
    const ring = { on: false, x: 0, y: 0, pace: 0 }, held = new Set(), letGo = () => held.clear();
    const move = (k, by) => { const { w, h } = size(); ring.x = Math.max(0, Math.min(w, ring.x + WAY[k][0] * by * h / 400)); ring.y = Math.max(0, Math.min(h, ring.y + WAY[k][1] * by * h / 400)); }, raise = () => { if (ring.on) return; const { w, h } = size(); Object.assign(ring, { on: true, x: w / 2, y: h * .74 }); };
    const key = e => {
      if (e.type === 'keyup') return held.delete(e.key); if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (WAY[e.key]) { e.preventDefault(); if (e.repeat) return; raise(); held.add(e.key); move(e.key, 5); }
      else if (e.key === 'Escape') quit();
      else if ((e.key === ' ' || e.key === 'Enter') && !e.target?.closest?.('button')) { e.preventDefault(); if (e.repeat) return; if (ring.on) shoot(ring.x, ring.y); else raise(); }
    };
    const quit = () => { if (over) return; over = true; canvas.removeEventListener('pointerdown', fire); removeEventListener('keydown', key); removeEventListener('keyup', key); removeEventListener('blur', letGo); setTimeout(leave, 500); };
    // A last kill's weight is read before the result comes up. After that the picture is the trail's again.
    const leave = () => { if (!waited && fx.some(f => / lb$/.test(f.s))) { waited = true; return setTimeout(leave, 400); } gone = true; done({ lb, shots, got }); };
    canvas.addEventListener('pointerdown', fire); addEventListener('keydown', key); addEventListener('keyup', key); addEventListener('blur', letGo); stop(quit);
    (function frame(now) {
      if (gone) return;
      const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt; reload = Math.max(0, reload - dt); if (!over) left -= dt; const { w, h } = size(), S = h / 400, gy = h * .72, foot = gy + 34 * S; // foot: where the trees stand
      ring.pace = held.size ? Math.min(1, ring.pace + dt / .5) : 0; if (!over) for (const k of held) move(k, (SLOW + (FAST - SLOW) * ring.pace) * dt);
      next -= dt; if (next <= 0 && !over && left > 2) { const b = BEASTS[kinds[Math.floor(Math.random() * kinds.length)]], name = Object.keys(BEASTS).find(k => BEASTS[k] === b), dir = Math.random() < .5 ? -1 : 1, deep = Math.random(); herd.push({ b, name, dir, x: dir > 0 ? -70 * S : w + 70 * S, y: b.fly ? h * (.2 + Math.random() * .3) : gy + (8 + deep * 72) * S, sc: .78 + deep * .42, a: Math.random() * 6, hp: b.hits, v: b.v * (.8 + Math.random() * .5) }); next = (.55 + Math.random() * 1.5) * (1 + scarce * 1.6); }
      for (const q of herd) { if (q.dead) { q.dead += dt; continue; } q.x += q.dir * q.v * S * dt * (q.scared ? 1.7 : 1); q.a += dt * (q.b.hop ? 7 : 8) * (q.scared ? 1.5 : 1); if (q.b.fly) q.y += Math.sin(t * 2 + q.a) * 9 * dt * S; }
      for (const f of fly) { f.t -= dt; if (f.t <= 0 && !f.hit) { f.hit = 1;
        // The nearest animal the shot is on. A trunk at that spot stops it, unless the animal is this side of the tree.
        const off = q => { const z = q.b.s * q.sc * S; return [(q.x - f.x) * q.dir / Math.max(17, 36 * z), ((q.b.fly ? q.y : q.y - 30 * z) - f.y) / Math.max(16, 25 * z)]; }, on = q => { const [u, v] = off(q); return !q.dead && u * u + v * v < 1.15; }; // how far behind the middle of it the shot is, and how far above, in halves of the animal
        const hit = herd.filter(on).sort((a, b) => b.y - a.y)[0], trunk = TRUNKS.includes(kind) && !(hit && hit.y > foot) && f.y > gy - 70 * S && f.y < foot && trees.some(q => Math.abs(f.x - q.x * w) < 6 * S);
        if (trunk) { fx.push({ x: f.x, y: f.y - 14 * S, t: 0, k: 'lb', s: 'Tree', z: .8 }, { x: f.x, y: f.y, t: 0, k: 'bark' }); sfx.thud(); }
        else if (hit) { hit.hp--; hit.scared = 1; if (hit.hp <= 0) { hit.dead = .001; lb += hit.b.lb; got[hit.name] = (got[hit.name] || 0) + 1; fx.push({ x: hit.x, y: hit.y - 46 * S, t: 0, k: 'lb', s: `${hit.b.lb} lb` }); sfx.thud(); } else fx.push({ x: f.x, y: f.y, t: 0, k: 'lb', s: 'Hit' }); }
        else { // a shot that went by close behind says so, but not every time
          if (shots - said > 3 && herd.some(q => { const [u, v] = off(q); return !q.dead && u > 0 && u < 3 && Math.abs(v) < 1; })) { said = shots; fx.push({ x: f.x, y: f.y - 22 * S, t: 0, k: 'lb', s: 'Behind it', z: .8 }); }
          fx.push({ x: f.x, y: f.y, t: 0, k: 'dust', sky: f.y < gy - 12 * S }); }
        for (const q of herd) if (Math.abs(q.x - f.x) < 130 * S) q.scared = 1; } }
      for (let k = herd.length - 1; k >= 0; k--) if ((herd[k].dead || 0) > 1.6 || herd[k].x < -120 * S || herd[k].x > w + 120 * S) herd.splice(k, 1); for (let k = fly.length - 1; k >= 0; k--) if (fly[k].hit) fly.splice(k, 1);
      empty = herd.some(q => !q.dead && q.x > -20 * S && q.x < w + 20 * S) ? 0 : empty + dt;
      const I = inkFor(v); sky(c, w, h, v, I, S, gy, t); land(c, w, h, v, I, S, gy, t); ground(c, w, h, { ...v, rough: .05 }, { ...I, road: I.ground }, S, gy);
      const things = herd.map(q => ({ y: q.b.fly ? -1 : q.y, f: () => { c.save(); if (q.dead) { c.globalAlpha = Math.max(0, 1 - q.dead / 1.6); c.translate(q.x, q.y); if (q.b.fly) c.translate(0, q.dead * 150 * S); c.scale(1, -.92); c.translate(-q.x, -q.y - (q.b.fly ? 0 : 0)); beast(c, q.b, q.x, q.y + (q.b.fly ? 0 : 26 * q.b.s * q.sc * S), S * q.sc, q.dir, 0, v); } else beast(c, q.b, q.x, q.y, S * q.sc, q.dir, q.a, v); c.restore(); } }));
      if (kind !== 'none') for (const q of trees) things.push({ y: foot, f: () => plant(c, kind, q.x * w, foot, 84 * S * q.s * (kind === 'bush' || kind === 'reed' ? .7 : 1), mixCss(I.raw.mid2, I.raw.ink, .6), mixCss(I.raw.mid2, I.raw.ink, .2), Math.round(q.x * 100), v) });
      things.sort((a, b) => a.y - b.y).forEach(q => q.f()); front(c, w, h, v, I, S, gy); air(c, w, h, v, I, S, t); grain(c, w, h);
      for (let k = fx.length - 1; k >= 0; k--) { const f = fx[k]; f.t += dt; const u = f.t / (f.k === 'lb' ? 1.1 : f.k === 'aim' ? .35 : .6); if (u > 1) { fx.splice(k, 1); continue; } if (f.k === 'aim') { c.strokeStyle = `rgba(251,241,218,${1 - u})`; c.lineWidth = 2.5; c.beginPath(); c.arc(f.x, f.y, 21 - u * 15, 0, 7); c.stroke(); } 
        else if (f.k === 'dust') { c.globalAlpha = 1 - u * u; for (const [edge, col] of [[2.2, I.ink], [0, f.sky ? CREAM : mixCss(I.raw.ground, '#6a4526', .72)]]) { c.fillStyle = col; for (let q = 0; q < 9; q++) { const z = q * 5 % 9 / 8, far = (.2 + z) * (.35 + .65 * Math.sqrt(u)); c.beginPath(); c.arc(f.x + Math.cos(q * 2.4) * 22 * far * S, f.y + (Math.sin(q * 2.4) * 13 * far - 16 * u) * S, ((8 - z * 5) * (1 - u * .55) + edge) * S, 0, 7); c.fill(); } } c.globalAlpha = 1; }
        else if (f.k === 'bark') { c.globalAlpha = 1 - u * u; for (let q = 0; q < 8; q++) { c.save(); c.translate(f.x + Math.cos(q * 2.4) * (6 + 30 * u) * S, f.y + (Math.sin(q * 2.4) * 22 * u - 26 * u + 62 * u * u) * S); c.rotate(q + u * 5); c.fillStyle = I.ink; c.fillRect(-5 * S, -3 * S, 10 * S, 6 * S); c.fillStyle = q % 2 ? '#b98a58' : '#8a5f3c'; c.fillRect(-3.8 * S, -1.8 * S, 7.6 * S, 3.6 * S); c.restore(); } c.globalAlpha = 1; }
        else { c.font = `${26 * (f.z || 1) * Math.max(.8, S)}px "League Gothic", sans-serif`; c.textAlign = 'center'; c.lineWidth = 5; c.strokeStyle = I.ink; c.globalAlpha = 1 - u * u; const half = c.measureText(f.s).width / 2 + 6, x = Math.max(half, Math.min(w - half, f.x)); c.strokeText(f.s, x, f.y - u * 32); c.fillStyle = '#fbf1da'; c.fillText(f.s, x, f.y - u * 32); c.globalAlpha = 1; c.textAlign = 'left'; } }
      // A ring round the last shot closes while the rifle is loaded again, and a tap before then does nothing.
      if (reload > 0 && !over && shots < bullets) { const k = 1 - reload / RELOAD; c.lineWidth = 3.5; c.strokeStyle = 'rgba(28,24,20,.35)'; c.beginPath(); c.arc(aim[0], aim[1], 27, 0, 7); c.stroke(); c.strokeStyle = CREAM; c.beginPath(); c.arc(aim[0], aim[1], 27, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); c.stroke(); }
      if (ring.on && !over) { c.beginPath(); c.arc(ring.x, ring.y, 16 * Math.max(.9, S), 0, 7); for (const [wide, col] of [[7, I.ink], [3, CREAM]]) { c.lineWidth = wide; c.strokeStyle = col; c.stroke(); } }
      hud({ left: Math.max(0, left), bullets: bullets - shots, lb, reload, got, herd, empty, ring });
      if (!over && (left <= 0 || (shots >= bullets && !fly.length))) quit();
      requestAnimationFrame(frame);
    })(last);
  });
}
