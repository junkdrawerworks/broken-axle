// Redraws the README pictures (docs/*.png) and the link preview (og.png):  node tools/screenshots.mjs
// The same pictures come out each time, to the byte: Math.random is seeded, and the page has a clock that stands still
// except when run() moves it on, so the wagon is always caught at the same step.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(join(execSync('npm root -g').toString().trim(), 'playwright')); }
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname); let body;
  try { body = await readFile(join(root, path === '/' ? 'index.html' : path)); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'text/html' }); res.end(body);
}).listen(0);
const base = `http://localhost:${server.address().port}/`, browser = await pw.chromium.launch();
await mkdir(join(root, 'docs'), { recursive: true });
async function open(viewport, deviceScaleFactor) {
  const page = await (await browser.newContext({ viewport, deviceScaleFactor, hasTouch: true, serviceWorkers: 'block' })).newPage();
  await page.addInitScript(() => { let a = 4; Math.random = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; });
  await page.addInitScript(() => {
    let now = 0, id = 0; const due = new Map(), at = (ms, f) => { due.set(++id, [now + ms, f]); return id; };
    performance.now = () => now; window.setTimeout = (f, ms = 0) => at(ms, f); window.requestAnimationFrame = f => at(1000 / 60, () => f(now)); window.clearTimeout = id => due.delete(id);
    window.run = ms => { for (const end = now + ms; ;) { const next = [...due].filter(([, [t]]) => t <= end).sort((a, b) => a[1][0] - b[1][0] || a[0] - b[0])[0]; if (!next) { now = end; return; } const [id, [t, f]] = next; due.delete(id); now = t; f(); } };
  });
  await page.goto(base); await run(page, 100); return page;
}
// Lets some of the page's own time go by, with every font it uses there.
const run = (page, ms) => page.evaluate(async ms => { await document.fonts.ready; window.run(ms); }, ms);
// The picture is taken with the mouse on nothing, and with any fading in the css over.
const take = async (page, ms, path) => { await page.mouse.move(0, 0); await run(page, ms); await page.screenshot({ path: join(root, path), animations: 'disabled' }); await page.context().close(); };
// Takes a party west, always by the last way offered, until `when` (run in the page) says to stop. The first
// button is really pressed, as a player presses it: without that, the browser puts the ring that is for keys round later ones.
const go = async (page, when) => { await page.locator('button', { hasText: 'Set out across' }).click(); await page.evaluate(() => axle.begin({ seed: 77, names: ['Ada', 'Burl', 'Clementine', 'Dot', 'Ezra'], job: 'banker', month: 4 })); await run(page, 100); await page.evaluate(src => {
  const ax = window.axle, when = eval(src), g = ax.g, G = ax.G; Object.assign(g, { oxen: 6, food: 1450, clothes: 8, bullets: 120, wheels: 1, axles: 2, medicine: 4, money: 612 });
  for (let n = 0; n < 900 && !g.over; n++) {
    if (g.pend.length) { const e = g.pend[0]; if (when(g, e, ax)) break; if (e.id === 'arrive' || e.id === 'death') { g.pend.shift(); continue; } const a = G.answers(g), k = a.opts.findIndex(o => !o.off && !/float/i.test(o.label)); G.answer(g, k); continue; }
    if (when(g, null, ax)) break; g.food = Math.max(g.food, 420); if (g.oxen < 4) g.oxen = 6;
    if (!g.leg) { const w = G.waysOn(g.at, g.been); G.setOut(g, w[w.length - 1].to); } G.tick(g);
  }
  g.wet = Math.min(g.wet, 1); ax.pause(); ax.place();
}, '(' + when + ')'); };
const shoot = async (name, when, then, wait = 4500) => { const page = await open({ width: 390, height: 844 }, 2); await go(page, when); if (then) await then(page); await take(page, wait, `docs/phone-${name}.png`); };

const card = async () => {
  const page = await open({ width: 1200, height: 630 }, 1);
  await page.addStyleTag({ content: '#app { grid-template-rows: 1fr 112px !important; } #name { font-size: 214px !important; top: 26px !important; } #panel { overflow: hidden; padding: 0 !important; display: grid; place-items: center; } #panel p { font-size: 36px; margin: 0; max-width: none; }' });
  await page.evaluate(() => { document.querySelector('#panel').innerHTML = '<p>Five people, one wagon, and 2,000 miles nobody has mapped.</p>'; Object.assign(axle.view, { plain: true, relief: .5 }); });
  await take(page, 400, 'og.png');
};
await Promise.all([
  card(),
  shoot('trail', (g, e, ax) => !e && g.leg && g.day > 30 && g.sky.kind === 'clear' && g.lastMoved > 5 && g.leg.gone > 40 && ax.G.toGo(g) > 40 && ax.look(ax.G.here(g)).relief > .72 && g.log.length > 6, async page => { await run(page, 4500); await page.locator('#panel button', { hasText: /Go on|Roll out/ }).click(); }, 300), // walking, before the next day comes
  shoot('ways', (g, e, ax) => !e && !g.leg && g.been.length > 3 && ax.G.waysOn(g.at, g.been).length === 3, async page => { await page.locator('#panel button', { hasText: 'Choose the way' }).click(); await page.locator('.ways button').nth(1).click(); }, 600),
  shoot('river', (g, e, ax) => e && e.id === 'river' && g.day > 12 && ax.G.riverNow(g, ax.G.riverHere(g, e.d.k)).depth > 3),
  shoot('grave', (g, e) => e && e.id === 'grave' && g.day > 25),
]);
await browser.close(); server.close(); console.log('pictures drawn');
