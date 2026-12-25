// Plays the game in Chromium through the real page:  node test/e2e.mjs  (needs Playwright)
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(join(execSync('npm root -g').toString().trim(), 'playwright')); }
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
// The server answers the way GitHub Pages does: a browser may keep each file for ten minutes, and asks again by its
// ETag. `net` is the connection: 'up', 'down' (the server drops every connection), 'stalled' (a train, a captive
// wifi: it takes each request and holds on to it), 'files stalled' (it answers for a page, then holds on to the files
// the page loads) or 'scripts stalled' (it holds on to the scripts only). With `release` set it serves the next
// release (see the end); with `release` 'files', a next release that changes the css and js but not index.html.
let net = 'up', release = false;
const held = [];
let lastAsked = 0;
const server = createServer((req, res) => {
  lastAsked = Date.now();
  const path = new URL(req.url, 'http://x').pathname;
  if (net === 'down') { req.socket.destroy(); return; }
  if (net === 'stalled' || (net === 'files stalled' && !/(\/|\.html)$/.test(path)) || (net === 'scripts stalled' && path.endsWith('.js'))) {
    held.push([req, res]);
    return;
  }
  serve(req, res);
}).listen(0);
async function serve(req, res) {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path.endsWith('/')) path += 'index.html';
  let body;
  try { body = await readFile(join(root, path)); } catch { res.writeHead(404); res.end(); return; }
  if (release && path === '/sw.js') body = Buffer.from(String(body).replace(/const FILES = '[0-9a-f]*'/, "const FILES = 'next'"));
  else if (release && /\.(css|js)$/.test(path)) body = Buffer.concat([body, Buffer.from('\n/* the next release */\n')]);
  if (release === true && path === '/index.html') body = Buffer.concat([body, Buffer.from('<!-- the next release -->\n')]);
  const etag = `"${createHash('sha1').update(body).digest('hex').slice(0, 16)}"`;
  const head = { etag, 'cache-control': 'max-age=600', 'content-type': TYPES[extname(path)] || 'text/html' };
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, head); res.end(); return; }
  res.writeHead(200, head);
  res.end(body);
}
const base = `http://localhost:${server.address().port}/`;
// The connection comes back: the held requests are answered (as things are now, before `release` next changes).
// The browser opens six connections at most, so requests can still be queued there: wait until it has gone quiet.
const unstall = async () => {
  net = 'up';
  await Promise.all(held.splice(0).map(([req, res]) => serve(req, res)));
  for (const end = Date.now() + 10000; Date.now() - lastAsked < 500 && Date.now() < end;) await new Promise(r => setTimeout(r, 100));
};
// How long whatever should happen is given to happen, on a machine that may be busy with other things. Every wait here has
// this long. A shorter limit is only for something that has to be quick, or that shouldn't happen at all, and says so.
const PATIENCE = 30000;
// Waits for ok() to come true, or fails saying what didn't happen.
const until = async (ok, what) => {
  for (const end = Date.now() + PATIENCE; !(await ok());) { assert.ok(Date.now() < end, what); await new Promise(r => setTimeout(r, 100)); }
};

const browser = await pw.chromium.launch();
// Every page the tests open is watched, a second window too: for errors, for files it didn't get and for anything it asked
// for off the site. None of that should have happened by the time the next one is opened, or at the end. A request may only
// fail while the test itself has the connection down or stalled, or is serving the next release.
const problems = [], clean = () => assert.deepEqual(problems, [], 'problems while using it');
const watched = async opts => {
  const c = await browser.newContext(opts); c.setDefaultTimeout(PATIENCE);
  c.on('weberror', e => problems.push(e.error().message));
  c.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
  c.on('requestfailed', r => { if (net === 'up' && !release) problems.push(`failed, ${r.failure()?.errorText}: ${r.url()}`); });
  c.on('response', r => { if (r.status() >= 400) problems.push(`${r.status()}: ${r.url()}`); });
  c.on('request', r => { if (!r.url().startsWith(base)) problems.push('left the site: ' + r.url()); });
  // The same patience for a wait inside the page, which would otherwise go on for good.
  await c.addInitScript(ms => { window.soon = async ok => { for (const end = Date.now() + ms; !ok();) { if (Date.now() > end) throw new Error(`waited ${ms / 1000} s for ${ok}`); await new Promise(f => setTimeout(f, 5)); } }; }, PATIENCE);
  return c;
};
// When anything fails, what was on each open page is printed after it: the screen, the sheet over it and the words.
process.on('uncaughtException', async e => {
  console.error(e);
  for (const p of browser.contexts().flatMap(c => c.pages())) {
    const on = await Promise.race([p.evaluate(() => ({ mode: window.axle?.mode, sheet: document.querySelector('#sheet:not([hidden])')?.innerText, panel: document.querySelector('#panel')?.innerText })), new Promise(f => setTimeout(f, 3000))]).catch(() => null);
    console.error(`\nOn screen at ${p.url()}:`, on ? `axle.mode is ${on.mode}\n--- the panel\n${on.panel}\n--- ${on.sheet === undefined ? 'no sheet is open' : `the sheet over it\n${on.sheet}`}` : 'the page doesn’t answer');
  }
  if (problems.length) console.error('\nProblems so far:', problems);
  process.exit(1);
});
const ctx = await watched({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
const page = await ctx.newPage();

await page.goto(base);
await page.evaluate(() => document.fonts.ready);

const press = async (text, p = page) => p.locator('#panel button, #sheet button', { hasText: text }).first().click();
const mode = (p = page) => p.evaluate(() => axle.mode);
const wide = (p = page) => p.evaluate(() => [document.documentElement, ...document.querySelectorAll('#panel, #sheet, #sheet .in')].some(e => e.scrollWidth > e.clientWidth + 1));
const fits = async (what, p) => assert.equal(await wide(p), false, `${what} scrolls sideways on a phone`);

// Setting out: a trade, five names, a month, the outfitter.
await press('Set out across');
assert.match(await page.textContent('#panel'), /First time\? Be a banker\./, 'nothing says which trade to begin with');
await press('Banker');
await page.fill('#panel input[type=text]', 'Ottoline');
await page.fill('#panel input[type=number]', '77');
await fits('choosing names');
await press('To the outfitter');
await page.waitForSelector('text=The outfitter');
await press('Load the wagon');
assert.match(await page.textContent('#panel'), /where the oxen go/, 'you can set out with no oxen');
await press('Go on');
{ const said = await page.textContent('#panel'); for (const fact of [/It all costs more farther west/, /Four oxen at least/, /\$40 a pair\. Four go full speed/]) assert.match(said, fact, 'the outfitter leaves out something that matters'); }
await press('Pack me the usual');
await fits('the outfitter');
const packed = await page.evaluate(() => ({ ...axle.g }));
assert.ok(packed.oxen >= 6 && packed.food >= 1000 && packed.money >= 0 && packed.party[0].name === 'Ottoline', 'the usual was not packed');
assert.equal(await page.textContent('.shop .lasts'), `About ${Math.floor(packed.food / 15)} days for five`, 'the outfitter does not say how long the food will last');
await page.locator('button[aria-label="Less food"]').click();
assert.equal(await page.evaluate(() => axle.g.food), packed.food - 50, 'a tap on − should take one lot of food back');
await press('Load the wagon');
await press('Ask about the road');
await press('Back');
await press('Choose a way');
await page.locator('.ways button').first().click();
await fits('choosing a way');
{ // the days it usually takes, and the food there is for it
  const n = await page.evaluate(() => { const { g, G } = axle, l = G.waysOn(g.at, g.been)[0]; return [Math.round(l.days * 1.4), Math.floor(g.food / 15)]; });
  assert.ok((await page.textContent('.ways button')).includes(`About ${n[0]} days`), 'the days on a way are not the ones it usually takes');
  assert.ok((await page.locator('button', { hasText: 'Set out for' }).textContent()).endsWith(`Food for ${n[1]} days`)); }
await press('Set out for');
await page.waitForFunction(() => axle.g.day >= 2 || axle.g.pend.length);

// The crossing is kept: the page can close and open again on the same day.
await page.evaluate(() => { axle.pause(); axle.save(); });
const was = await page.evaluate(() => [axle.g.day, axle.g.food, axle.g.odo]);
await page.reload();
await press('Go on from');
await page.waitForFunction(() => axle.g);
assert.deepEqual(await page.evaluate(() => [axle.g.day, axle.g.food, axle.g.odo]), was, 'the crossing did not come back as it was');

// The map, the wagon and the menu open over the trail and close again.
await page.evaluate(() => { axle.g.pend = []; axle.pause(); axle.place(); });
await page.click('#b-map');
await page.keyboard.press('Escape');
await press('Wagon');
await press('Meager');
assert.equal(await page.evaluate(() => axle.g.rations), 1, 'the meals did not change');
assert.doesNotMatch(await page.textContent('#sheet'), /\[object|undefined|NaN|false/, 'the wagon sheet shows something it should not');
await fits('the wagon sheet');
await press('Close');

// Under what came of an answer is a line with what it changed. It is read aloud, and it is in the journal.
await page.evaluate(() => { const g = axle.g; g.halt = 0; g.party.forEach(p => { p.hp = 60; }); g.pend = [{ id: 'nowater', d: {} }]; axle.event(); });
await page.waitForTimeout(300);
await press('Travel by night');
assert.equal(await page.textContent('#panel .line'), '1 day. Everyone is weaker.');
await page.waitForFunction(() => / 1 day\. Everyone is weaker\.$/.test(document.querySelector('#live').textContent)); // it is told
assert.deepEqual(await page.evaluate(() => axle.g.log.at(-1).slice(2)), ['No water', '1 day. Everyone is weaker.']);
// The trail shows the last thing that happened and what it was about, how far west they are, and why when they're slow. An
// entry from an older crossing has only its day and its words.
await page.evaluate(() => { Object.assign(axle.g, { halt: 0, pend: [], oxen: 6, ox: 90, snow: 0 }); axle.g.log.splice(-1, 0, [axle.g.day, 'An older entry.']); axle.place(); });
assert.match(await page.textContent('#panel .last'), /^No water\. You slept under the wagon/);
assert.match(await page.textContent('#panel .west'), /^[\d,]+ of [\d,]+ miles west$/);
await page.evaluate(() => { axle.g.ox = 30; axle.place(); }); assert.match(await page.textContent('#panel .west'), /west\s*Slow: worn-out oxen$/);
await page.evaluate(() => { axle.g.ox = 90; axle.place(); });
await press('Wagon');
{ const said = await page.textContent('#sheet'); assert.match(said, /\. No water\. You slept under the wagon.*1 day\. Everyone is weaker\./); assert.match(said, /\d\. An older entry\./); assert.doesNotMatch(said, /undefined/); }
await page.keyboard.press('Escape');

// Hunting and floating the wagon both start, take a tap and finish.
await press('Hunt');
await press('Go out');
await page.waitForSelector('#hud button');
const box = await page.locator('#scene').boundingBox();
await page.mouse.click(box.x + box.width / 2, box.y + box.height * .8);
await page.waitForTimeout(300);
await page.click('#hud button');
await page.waitForSelector('text=Back at the wagon');
assert.equal(await page.evaluate(() => axle.g.stats.shots), 1, 'one tap should be one shot');
await page.evaluate(() => { axle.g.pend = [{ id: 'river', d: { k: 0 } }]; const l = axle.G.waysOn(axle.g.at, axle.g.been).find(l => l.to === axle.g.leg.to); if (!l.crossings.length) l.crossings.push({ k: 0, at: 0, cell: l.cells[0], flow: 60, name: 'River Test' }); axle.pause(); axle.event(); });
await page.waitForTimeout(300);
await press('float it');
await page.waitForSelector('text=Afloat');
await page.mouse.move(box.x + 100, box.y + 120);
await page.waitForSelector('#panel h2:text("The far bank")');
assert.equal(await page.isHidden('#hud'), true, 'the counter stayed up after the river');
assert.equal(await page.evaluate(() => document.activeElement.textContent), 'The far bank', 'a result that came up by itself had the focus on its button, where the last key of the crossing would press it');

// Somebody dies, is given a board, and it is there the next time this country is crossed.
// The river may have drowned somebody else, and only one is meant to be missing at the end.
await page.evaluate(() => { Object.assign(axle.g, { pend: [], graves: [] }); axle.g.party.forEach(p => { p.alive = true; }); axle.G.die(axle.g, axle.g.party[1], 'dysentery'); axle.pause(); axle.event(); });
await page.fill('#panel input[type=text]', 'Said it was only a stream');
await fits('the grave');
await page.waitForTimeout(700); // the river's result came up by itself a moment ago, and takes no taps for 600 ms
await press('Bury them');
assert.match(await page.evaluate(() => localStorage['broken-axle.graves']), /only a stream/, 'the board was not kept');

// The end: score, record book, poster, map.
await page.evaluate(() => { axle.pause(); axle.g.pend = []; axle.g.leg = null; axle.g.at = axle.T.trail.end; axle.g.path.push(axle.T.stopCell(axle.T.trail.end)); axle.G.end(axle.g, true); axle.place(); });
assert.match(await page.textContent('#panel h2'), /at last/);
await fits('the end');
await page.evaluate(() => { const C = CanvasRenderingContext2D.prototype, { fillText } = C; window.lettered = []; C.fillText = function (t, ...a) { lettered.push(t); return fillText.call(this, t, ...a); }; });
await press('Make a poster');
await page.waitForSelector('#sheet img');
{ const [who, lost, lettered] = await page.evaluate(() => [axle.g.party.filter(q => q.alive).map(q => q.name), axle.g.party[1].name, window.lettered]); assert.ok(lettered.includes(`${who.slice(0, 3).join(', ')} and ${who[3]} arrived. ${lost} did not.`), `the poster says “${lettered.join(' | ')}”`); }
assert.deepEqual(await page.evaluate(async () => { const i = document.querySelector('#sheet img'); await i.decode(); return [i.naturalWidth, i.naturalHeight]; }), [1080, 1440]);
await fits('the poster');
await press('Close');
await press('See the map');
await press('Close');
await press('Title page');
assert.equal(await page.locator('text=Go on from').count(), 0, 'a finished crossing should not be offered again');
await press('Record book');
assert.match(await page.textContent('#sheet'), /Ottoline/);
await press('Close');

// A trail somebody sent, with a name that tries to be HTML. It shows as text, and their board is on the trail.
const link = Buffer.from(JSON.stringify({ s: 77, h: 'continent', g: [['<img src=x>', 60000, '<b>ha</b>']], r: [1234, 3, 150] })).toString('base64url');
await page.goto(base + '#t=' + link);
await page.waitForSelector('text=Cross the same trail');
assert.match(await page.textContent('#panel'), /150 days with 3 of 5 left.*1,234.*1 grave/);
await press('Cross the same trail');
await press('Farmer');
await press('To the outfitter');
await page.waitForSelector('text=The outfitter');
const marks = await page.evaluate(() => axle.g.marks);
assert.ok(marks.some(m => m.sent && m.n === '<img src=x>'), 'their grave did not come along');
assert.ok(marks.some(m => m.mine && /only a stream/.test(m.e)) || (await page.evaluate(() => axle.g.shape)) !== 'continent', 'your own grave is gone');
await page.evaluate(() => { axle.g.marks[0].found = true; axle.g.pend = [{ id: 'grave', d: { m: 0 } }]; axle.pause(); axle.event(); });
assert.equal(await page.locator('#panel img').count(), 0, 'a name in a link was read as HTML');
assert.match(await page.textContent('.board'), /<img src=x>/);
// A link cut short opens the title page, and says that it was.
await page.goto(base + 'index.html#t=eyJzIjo3');
await page.waitForSelector('text=Set out across');
assert.match(await page.textContent('#panel'), /That link was cut short/);

// The checks from here to the next heading each have a page of their own, in a browser that has kept only what is given.
const KEPT = { save: 'broken-axle.v1', record: 'broken-axle.record', lost: 'broken-axle.lost', graves: 'broken-axle.graves' };
const another = async (kept = {}, opts = {}, init = null) => {
  clean(); const c = await watched({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', ...opts }), p = await c.newPage();
  if (Object.keys(kept).length) { await p.goto(base + 'icon.svg'); await p.evaluate(k => { for (const [key, v] of k) localStorage[key] = v; }, Object.entries(kept).map(([k, v]) => [KEPT[k], typeof v === 'string' ? v : JSON.stringify(v)])); }
  if (init) await p.addInitScript(init);
  await p.goto(base); await p.waitForFunction(() => window.axle);
  return p;
};
const onScreen = p => p.textContent('#panel'), keptBy = (p, k) => p.evaluate(k => localStorage[k] ?? null, KEPT[k]);
const goOn = async p => { await press(/Go on from|See how it ended/, p); await p.waitForFunction(() => axle.g); };
const begin = (p, seed, job, o = {}) => p.evaluate(async ([seed, job, o]) => { axle.begin({ seed, job, month: 4, names: ['Ada', 'Burl', 'Clem', 'Dot', 'Ezra'], ...o }); await soon(() => axle.mode === 'shop'); }, [seed, job, o]);

// A page that can't start says so on its first screen. With JavaScript off, that it needs it, and nothing about loading.
const height = 844, byHand = async (opts = {}) => { clean(); return (await watched({ viewport: { width: 390, height }, isMobile: true, hasTouch: true, serviceWorkers: 'block', ...opts })).newPage(); }, STUCK = 'If this stays here, the game didn’t load. Reload the page to try again.';
const says = async (p, text) => { const b = await p.locator('#panel p:visible').boundingBox(); assert.equal(await p.locator('#panel p:visible').textContent(), text); assert.ok(b.y > 0 && b.y + b.height < height, `“${text}” is off the screen, at ${b.y}`); };
{ const off = await byHand({ javaScriptEnabled: false }); await off.goto(base); await says(off, 'Broken Axle needs JavaScript to grow the country and drive the wagon.'); await off.context().close();
  // With one of its scripts missing, that it didn't load, but not until it has had the time to.
  const stuck = await byHand(); await stuck.route('**/js/world.js', r => r.abort()); await stuck.goto(base); await stuck.waitForSelector('#stuck'); await says(stuck, STUCK); assert.equal(await stuck.evaluate(() => window.axle), undefined);
  assert.deepEqual(problems.splice(0).sort(), ['Failed to load resource: net::ERR_FAILED', `failed, net::ERR_FAILED: ${base}js/world.js`], 'the missing script'); await stuck.context().close();
  // When the scripts are only slow, it goes as the game starts. When they aren't, it is never there: each frame of the first
  // two seconds is looked at, until the title page has taken its place.
  const slow = await byHand(); net = 'scripts stalled'; await slow.goto(base, { waitUntil: 'commit' }); await slow.waitForSelector('#stuck'); await unstall(); await slow.waitForFunction(() => window.axle); assert.match(await slow.textContent('#panel'), /^Five people.*Set out across/); assert.equal(await slow.locator('#stuck').count(), 0); await slow.context().close();
  const quick = await byHand(); await quick.addInitScript(() => { window.seen = []; const look = () => { const e = document.querySelector('#stuck'); if (e) seen.push(getComputedStyle(e).visibility === 'visible' && performance.now() < 2000); if (!window.axle) requestAnimationFrame(look); }; look(); });
  await quick.goto(base); await quick.waitForFunction(() => window.axle); assert.equal(await quick.locator('#stuck').count(), 0); assert.equal(await quick.evaluate(() => seen.includes(true)), false, 'a page that starts flashes the line for one that doesn’t'); await quick.context().close(); }

// What a browser has kept can be damaged. The page still opens, and leaves it as it was until there's something to save.
let p = await another({ save: '{}', record: '{}', graves: '[]' });
assert.equal(await p.locator('#panel button', { hasText: 'Set out across' }).count(), 1, 'a damaged save left the page blank');
assert.equal(await p.locator('#panel button', { hasText: 'Go on from' }).count(), 0, 'a damaged save was offered');
await press('Record book', p);
assert.match(await p.textContent('#sheet'), /Cornelius Ape/);
assert.deepEqual([await keptBy(p, 'save'), await keptBy(p, 'record'), await keptBy(p, 'graves')], ['{}', '{}', '[]'], 'opening the page wrote over what was kept');
await p.context().close();
// A crossing with something waiting that the game doesn't know goes on without it.
p = await another(); await begin(p, 77, 'banker'); const whole = JSON.parse(await keptBy(p, 'save')); await p.context().close();
p = await another({ save: { ...whole, pend: [{ id: 'an event with another name', d: {} }] } });
await goOn(p);
assert.equal(await p.evaluate(() => axle.mode), 'stop', 'a crossing with an unknown event waiting did not open');
await p.context().close();
// One that can't be opened at all is kept, and the title page says so.
p = await another({ save: { ...whole, at: 99999 } });
await press('Go on from', p);
await p.waitForSelector('text=wouldn’t open');
assert.equal(JSON.parse(await keptBy(p, 'save')).at, 99999, 'a crossing that would not open was thrown away');
assert.equal(await p.locator('#panel button', { hasText: 'Go on from' }).count(), 1);
await p.context().close();

// The outfitter on trail 225528 used to be out of tongues, and asking for the usual there made the money $NaN for good.
p = await another();
await begin(p, 225528, 'farmer');
await press('Pack me the usual', p);
assert.match(await p.textContent('.purse .big'), /^\$[1-9]\d*(\.\d\d)?$/, 'the usual left no money to count');
assert.equal(await p.locator('.shop tr').count(), 8, 'the first outfitter is out of something');
// A crossing saved with the money already lost opens with some again.
const lost = JSON.parse(await keptBy(p, 'save')), purse = lost.money;
await p.context().close();
p = await another({ save: { ...lost, money: null } });
await goOn(p);
assert.equal(await p.evaluate(() => axle.g.money), purse);
await press('Outfitter', p);
assert.match(await p.textContent('.purse .big'), /^\$[1-9]/);
await p.context().close();

// The outfitter's buttons on a phone. A swipe that starts on one scrolls the list and buys nothing, a tap buys one lot,
// and holding still goes on buying.
p = await another();
await begin(p, 77, 'farmer');
const finger = await p.context().newCDPSession(p), touch = (type, x, y) => finger.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
const middle = async name => { const b = await p.locator(`button[aria-label="${name}"]`).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
const inShop = () => p.evaluate(() => ({ money: axle.g.money, food: axle.g.food, oxen: axle.g.oxen, clothes: axle.g.clothes, scroll: document.querySelector('#panel').scrollTop }));
await p.evaluate(() => { document.querySelector('#panel').scrollTop = 120; }); // up from under the purse
let [x, y] = await middle('More clothes');
await touch('touchStart', x, y); for (let k = 1; k <= 8; k++) { await touch('touchMove', x, y - k * 15); await p.waitForTimeout(16); } await touch('touchEnd');
await p.waitForTimeout(300);
let shopped = await inShop();
assert.ok(shopped.scroll > 180, 'a swipe from a + did not scroll the shop');
assert.deepEqual([shopped.money, shopped.clothes], [500, 0], 'a swipe that started on a + bought something');
await p.touchscreen.tap(...await middle('More clothes'));
assert.equal((await inShop()).clothes, 1, 'a tap on + should buy one');
[x, y] = await middle('More clothes');
await touch('touchStart', x, y); await p.waitForTimeout(1000); await touch('touchEnd'); await p.waitForTimeout(300);
shopped = await inShop();
assert.ok(shopped.clothes >= 4, `holding + for a second bought ${shopped.clothes - 1}`);
await p.waitForTimeout(400);
assert.equal((await inShop()).clothes, shopped.clothes, 'it went on buying after the finger was gone');
// A button that can't do anything is dimmed and says why.
const dimmed = async name => { const b = p.locator(`button[aria-label="${name}"]`); await b.click({ force: true }); assert.equal(await b.getAttribute('aria-disabled'), 'true', `${name} should be dimmed`); return p.textContent('.why'); };
for (let k = 0; k < 40 - shopped.food / 50; k++) await p.locator('button[aria-label="More food"]').click();
assert.equal(await dimmed('More food'), 'The wagon holds 2,000 lb');
for (let k = 0; k < 3 && (await inShop()).money >= 40; k++) await p.locator('button[aria-label="More medicine"]').click();
assert.equal(await dimmed('More oxen'), 'Not enough money');
assert.equal(await dimmed('Less oxen'), 'You have none');
// Spending it all before buying oxen isn't the end: the outfitter takes things back until the party leaves.
await press('Load the wagon', p);
await press('Go on', p);
await p.locator('button[aria-label="Less food"]').click();
assert.equal((await inShop()).food, 1950, 'the outfitter would not take the food back');
assert.equal(await p.getAttribute('button[aria-label="More food"]', 'aria-disabled'), 'false');
for (let k = 0; k < 4; k++) await p.locator('button[aria-label="Less food"]').click();
await p.locator('button[aria-label="More oxen"]').click();
await press('Load the wagon', p);
await press('Outfitter', p);
assert.match(await onScreen(p), /The outfitter/);
await p.locator('button[aria-label="Less oxen"]').click();
assert.equal((await inShop()).oxen, 0, 'the outfitter would not take the oxen back once the wagon was loaded');
// Closing the page in the outfitter's comes back to a shop that can still pack the usual.
await p.reload();
await goOn(p);
await press('Outfitter', p);
assert.equal(await p.locator('text=Pack me the usual').count(), 1);
await p.context().close();

// Everyone who dies gets a board, the last one too, and the crossing is kept until its ending has been seen and left.
const outfit = p => p.evaluate(() => Object.assign(axle.g, { rs: 12345, oxen: 8, food: 1500, clothes: 10, bullets: 100, wheels: 2, axles: 2, tongues: 1, medicine: 4 }));
const onTheTrail = async (p, seed = 77) => { await begin(p, seed, 'banker'); await outfit(p); await p.evaluate(() => { const g = axle.g; axle.G.setOut(g, axle.G.waysOn(g.at, g.been)[0].to); g.marks.forEach(m => { m.found = true; }); axle.save(); axle.place(); }); };
// A mile short of the far shore, with nothing left in the way.
const nearlyThere = async p => {
  await begin(p, 77, 'banker'); await outfit(p);
  await p.evaluate(() => {
    const { G, T } = axle, g = axle.g; g.marks.forEach(m => { m.found = true; });
    for (let l; ;) { const w = G.waysOn(g.at, g.been); l = w.find(l => l.to === T.trail.end) || w[0]; if (l.to !== T.trail.end) { g.been.push(g.at); g.at = l.to; continue; } G.setOut(g, l.to); Object.assign(g.leg, { over: l.crossings.map(c => c.k), paid: l.borders.map(b => b.k), k: l.cells.length - 2, gone: l.miles - 1 }); break; }
    axle.save(); axle.place();
  });
};
const roll = p => press(/Roll out|^Go on/, p), rows = async p => JSON.parse(await keptBy(p, 'record') || '[]').length;
p = await another();
await onTheTrail(p);
await p.evaluate(() => { const g = axle.g; g.party.slice(1).forEach(q => axle.G.die(g, q, 'hunger')); g.graves.forEach(q => { q.done = 1; }); g.pend = []; g.party[0].hp = .1; g.food = 0; axle.place(); });
await roll(p);
await p.waitForSelector('text=Ada has died of');
await p.fill('#panel input', 'She saw it first');
// The page closes with the last board half written, and opens on it again with the words still there.
await p.reload();
assert.match(await onScreen(p), /See how it ended.*Nobody arrived, day 1/);
await goOn(p);
assert.equal(await p.inputValue('#panel input'), 'She saw it first', 'the words on the board were lost');
await p.waitForTimeout(300);
await press('Leave the board', p);
assert.match(await onScreen(p), /Nobody got there.*She saw it first/s);
assert.match(await keptBy(p, 'graves'), /"Ada","e":"She saw it first"/, 'the last board was not kept');
assert.equal(await rows(p), 0);
await press('Title page', p);
assert.equal(await p.locator('text=See how it ended').count(), 0, 'a crossing that was left came back');
await p.context().close();
// Somebody who drowned: over the board, in the journal with the words on it, and in the list of a crossing nobody finished.
p = await another(); await onTheTrail(p); await p.evaluate(() => { const { g, G } = axle; G.die(g, g.party[1], 'drowning in the River Silverton'); axle.pause(); axle.place(); });
assert.match(await onScreen(p), /^Burl has drowned in the River Silverton/); await p.fill('#panel input', 'He could swim'); await p.waitForTimeout(300); await press('Bury them', p); await p.evaluate(() => { axle.pause(); axle.place(); });
await press('Wagon', p); assert.match(await p.textContent('#sheet'), /Burl drowned in the River Silverton\. “He could swim”/); await press('Close', p);
await p.evaluate(() => { const { g, G } = axle; g.party.forEach(q => G.die(g, q, 'cholera')); g.graves.forEach(q => { q.done = 1; }); g.pend = []; G.end(g, false); axle.ending(); }); assert.match(await onScreen(p), /Burl, \w+ \d+, drowned in the River Silverton\. “He could swim”.*Ada, \w+ \d+, died of cholera\./s);
await p.context().close();
// Both endings say in one line what cost them, once, after the names of those who died. When everybody arrives there is nothing to say.
p = await another(); await nearlyThere(p); await p.evaluate(() => { const { g, G } = axle; G.sicken(g, g.party[1], 'cholera'); G.push(g, 'sick', { who: 'Burl', ail: 'cholera' }); axle.pause(); axle.place(); }); await p.waitForTimeout(300); await press('Keep going', p);
await p.evaluate(() => { axle.pause(); Object.assign(axle.g.party[1], { bad: 9, hp: 1 }); axle.place(); }); await roll(p); await p.waitForSelector('text=Burl has died of cholera'); await p.waitForTimeout(700); await press('Bury them', p);
{ const COST = 'There were four boxes of medicine in the wagon when Burl died.', lines = () => p.locator('#panel p').allTextContents(); let on = await lines(); assert.equal(on[on.indexOf('Left beside the trail: Burl.') + 1], COST); assert.equal(on.filter(t => t.includes('medicine')).length, 1); await fits('an end that says what cost them', p);
  await p.reload(); await goOn(p); assert.ok((await lines()).includes(COST), 'a reload forgot what cost them');
  await p.evaluate(() => { const { g, G } = axle; g.over = null; g.party.forEach(q => G.die(g, q, 'typhoid')); g.graves.forEach(q => { q.done = 1; }); g.pend = []; G.end(g, false); axle.ending(); }); on = await lines(); assert.match(on[on.indexOf(COST) - 1], /^Ezra, .* died of typhoid\.$/); assert.match(on[0], /^The wagon stands/);
  await p.evaluate(() => { const { g, G } = axle; Object.assign(g, { over: null, graves: [] }); g.party.forEach(q => { q.alive = true; q.hp = 80; }); G.end(g, true); axle.ending(); }); assert.doesNotMatch((await lines()).join(' '), /medicine|ran out|Left beside/); }
await p.context().close();
// Sixty letters on a board with no space in them, which is as long as one can be, wrap wherever they are shown: in the grass,
// in the journal on the trail and at the end, and on both endings.
for (const width of [390, 320]) {
  p = await another({}, { viewport: { width, height: 844 } }); await onTheTrail(p); const long = 'W'.repeat(60), at = what => `${what} at ${width}`;
  await p.evaluate(() => { axle.G.die(axle.g, axle.g.party[1], 'altitude sickness'); axle.pause(); axle.place(); }); await p.fill('#panel input', long); await fits(at('a long board'), p); await p.waitForTimeout(300); await press('Bury them', p); await p.evaluate(() => { axle.pause(); axle.place(); });
  await press('Wagon', p); assert.ok((await p.textContent('#sheet')).includes(long)); await fits(at('a long board in the wagon’s journal'), p); await press('Close', p);
  for (const there of [false, true]) {
    await p.evaluate(there => { const { g, G } = axle; g.over = null; if (!there) g.leg = null; G.end(g, there); axle.ending(); }, there); if (!there) assert.ok((await onScreen(p)).includes(long)); await fits(at('an ending with a long board'), p);
    await press('Read the journal', p); assert.ok((await p.textContent('#sheet')).includes(long)); await fits(at('the whole journal with a long board'), p); await press('Close', p); }
  await p.evaluate(e => { const { g } = axle; g.over = null; g.marks.push({ n: 'M'.repeat(16), e, c: 1, sent: 1, found: true }); g.pend = [{ id: 'grave', d: { m: g.marks.length - 1 } }]; axle.place(); }, long); assert.ok((await onScreen(p)).includes(long)); await fits(at('a long board in the grass'), p);
  await p.context().close();
}
// How far west they are: the first two stops on this trail used to count as nothing, and the ending counted something else. It
// says what the trail said, and the rest of the way with it.
p = await another(); await begin(p, 286401, 'farmer'); await outfit(p);
await p.evaluate(() => { const { g, G, T } = axle; for (const to of ['Redwick', 'Marford']) { const l = G.waysOn(g.at, g.been).find(l => T.stops[l.to].name === to); g.path.push(...l.cells.slice(1)); g.odo += l.miles; g.been.push(g.at); g.at = l.to; } G.setOut(g, G.waysOn(g.at, g.been)[0].to); axle.place(); });
assert.equal(await p.textContent('#panel .west'), '139 of 1,916 miles west'); assert.ok(Math.abs(parseFloat(await p.evaluate(() => document.querySelector('#panel .way i').style.width)) - 7.25) < .1, 'the bar is not as full as the count');
await p.evaluate(() => { const { g, G } = axle; g.party.forEach(q => G.die(g, q, 'cholera')); g.graves.forEach(q => { q.done = 1; }); g.pend = []; G.end(g, false); axle.ending(); }); assert.match(await onScreen(p), /The wagon stands 139 miles west of Fernholt, 1,777 short of /);
await p.evaluate(() => { const { g, T } = axle; g.path.push(T.stopCell(T.trail.end)); axle.ending(); }); assert.match(await onScreen(p), /The wagon stands 1,916 miles west of Fernholt, just short of /);
await p.context().close();
// A way says how far there is still to go after it, and on getting there the map and the trail say the same, all the way to the sea.
p = await another({}, { viewport: { width: 360, height: 640 } }); await begin(p, 286401, 'banker'); await outfit(p);
for (let k = 0, end = false; !end; k++) {
  await p.evaluate(() => axle.place()); await press(/^Choose/, p); const ways = await p.locator('.ways button').allTextContents(), n = k % ways.length, [, miles, to] = /(\d+) miles, then (?:([\d,]+) to go|you’re there)\. About \d+ days?, /.exec(ways[n]) || [];
  assert.ok(miles, `a way doesn’t say how far it leaves them: ${ways[n]}`); await fits('a way with what it leaves', p); { const b = await p.locator('.acts button.go').boundingBox(); assert.ok(b.y > 0 && b.y + b.height <= 640, 'the ways push the button that sets out off the screen'); }
  end = await p.evaluate(n => { const { g, G, T } = axle, l = G.waysOn(g.at, g.been)[n]; g.path.push(...l.cells.slice(1)); g.been.push(g.at); g.at = l.to; axle.place(); return g.at === T.trail.end; }, n);
  assert.equal(to === undefined, end, `“${ways[n]}”`); await p.click('#b-map'); assert.match(await p.locator('#sheet canvas').getAttribute('aria-label'), new RegExp(`about ${to || 0} to go\\.$`), `the map disagrees with “${ways[n]}”`); await press('Close', p); if (end) break;
  const [west, far] = await p.evaluate(() => { const { g, G } = axle, was = g.leg; G.setOut(g, G.waysOn(g.at, g.been)[0].to); axle.place(); const t = document.querySelector('#panel .west').textContent; g.leg = was; return t.match(/[\d,]+/g).map(n => +n.replace(',', '')); }); assert.equal(far - west, +to.replace(',', ''), `the trail disagrees with “${ways[n]}”`); }
await p.context().close();
// The days a way takes go by the oxen there are, and so does the warning about the food. From four up they all pull the same.
p = await another(); await begin(p, 77, 'banker'); await outfit(p);
{ const at = (oxen, food = 1500) => p.evaluate(([oxen, food]) => { const { g } = axle; Object.assign(g, { oxen, food }); axle.place(); [...document.querySelectorAll('#panel button')].find(b => /Choose/.test(b.textContent)).click(); document.querySelector('.ways button').click(); return [document.querySelector('.ways button b').nextSibling.nextSibling.textContent, [...document.querySelectorAll('#panel button')].find(b => /^Set out/.test(b.textContent)).lastChild.textContent, axle.G.waysOn(g.at, g.been)[0].days * 1.4]; }, [oxen, food]);
  const [four, , n] = await at(4), says = (d, team = '') => four.replace(/About \d+ days/, `About ${Math.round(d)} days${team}`); assert.equal(four, says(n)); assert.ok(n > 5);
  for (const oxen of [5, 8, 12]) assert.equal((await at(oxen))[0], four, `${oxen} oxen`); assert.equal((await at(3))[0], says(n * 4 / 3, ' with three oxen')); assert.equal((await at(2))[0], says(n * 2, ' with two oxen')); assert.equal((await at(1))[0], says(n * 4, ' with one ox'));
  await fits('a way with one ox', p); const days = Math.ceil(n * 1.5); assert.equal((await at(4, days * 15))[1], `Food for ${days} days`); assert.equal((await at(2, days * 15))[1], `Only food for ${days} days`); }
await p.context().close();
// Money has its comma wherever it shows, as every other number does, and its cents when there are any.
p = await another(); await begin(p, 77, 'banker'); await outfit(p);
for (const [money, all, whole] of [[1600, '$1,600', '$1,600'], [1059.5, '$1,059.50', '$1,059'], [884, '$884', '$884'], [7.25, '$7.25', '$7']]) { await p.evaluate(m => { axle.g.money = m; axle.place(); }, money); assert.ok((await p.textContent('#panel .stores')).endsWith(` · ${whole}`)); assert.equal(await p.locator('#panel button', { hasText: 'Outfitter' }).locator('small').textContent(), `${whole} left`);
  await press('Wagon', p); assert.ok((await p.textContent('#sheet')).includes(`Money${all}The journal`)); await press('Close', p); await press('Outfitter', p); assert.equal(await p.textContent('.purse .big'), all); }
await p.context().close();
// With the sea in sight, what the trail says with it is from today, or it is only the sea.
p = await another(); await nearlyThere(p);
{ const last = (day, left = 1) => p.evaluate(([day, left]) => { const { g, G } = axle; Object.assign(g, { day: 40, log: [] }); g.leg.gone = g.leg.miles - left; G.say(g, 'You got across.', 'River Test'); g.log[0][0] = day; axle.place(); return document.querySelector('#panel .last').textContent; }, [day, left]);
  assert.equal(await last(38), 'You can see the sea. '); assert.equal(await last(40), 'You can see the sea. River Test. You got across.'); assert.equal(await last(38, 40), 'River Test. You got across.', 'old news is still the last news while the sea is out of sight'); }
await p.context().close();
// Two days that a result has told are counted off on the trail, not waited out as two more, and the page can close partway.
p = await another(); await onTheTrail(p); await p.evaluate(() => { axle.g.pend = [{ id: 'oxlame', d: {} }]; axle.place(); }); await p.waitForTimeout(300); await press('Rest it two days', p); assert.match(await onScreen(p), /After two days of grass it walked fine/);
{ const last = () => p.textContent('#panel .last'), day = () => p.evaluate(() => { axle.G.tick(axle.g); axle.save(); axle.place(); }), again = async () => { await p.reload(); await goOn(p); };
  assert.match(await p.evaluate(() => { [...document.querySelectorAll('#panel button')].find(b => b.textContent === 'Go on').click(); axle.pause(); return document.querySelector('#panel .last').textContent; }), /^In camp, day 1 of 2\. A lame ox\. After two days of grass it walked fine/);
  await again(); assert.match(await last(), /^In camp, day 1 of 2\. /); await day(); assert.match(await last(), /^In camp, day 2 of 2\. /); await again(); assert.match(await last(), /^In camp, day 2 of 2\. /); await day(); assert.doesNotMatch(await onScreen(p), /In camp/); assert.equal(await p.evaluate(() => axle.g.day), 2); }
await p.context().close();
// The ways map can be read. On these trails a number used to lie over a town's name, or one name over another. What is written
// on the map is noted as it is drawn, with the way they came.
p = await another({}, {}, () => { const C = CanvasRenderingContext2D.prototype, { fillText, lineTo, beginPath, stroke, arc } = C; let line = []; window.drawn = [];
  C.beginPath = function () { line = []; return beginPath.call(this); }; C.lineTo = function (x, y) { line.push([x, y]); return lineTo.call(this, x, y); }; C.stroke = function (...a) { if (this.strokeStyle === '#b8402a' && line.length > 60) window.route = line; return stroke.apply(this, a); };
  C.arc = function (x, y, r, ...a) { if (r === 9.5) window.drawn.push(['the wagon', [x - 9.5, y - 9.5, x + 9.5, y + 9.5]]); return arc.call(this, x, y, r, ...a); };
  C.fillText = function (t, x, y) { const n = this.textAlign === 'center'; window.drawn.push([n ? `number ${t}` : t, n ? [x - 11, y - 16, x + 11, y + 6] : [x - 2, y - 12, x + this.measureText(t).width + 2, y + 4]]); return fillText.call(this, t, x, y); }; });
{ await p.evaluate(() => document.fonts.ready); const muddled = []; let maps = 0;
  for (const seed of [193224, 12022, 19577, 21088, 46502]) { await begin(p, seed, 'banker'); await outfit(p);
    muddled.push(...await p.evaluate(seed => { const { g, G, T } = axle, out = [], hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1], chart = document.querySelector('#chart'); window.maps = 0;
      for (let n = 0; g.at !== T.trail.end; n++) { axle.place(); drawn.length = 0; [...document.querySelectorAll('#panel button')].find(b => /Choose/.test(b.textContent)).click(); maps++; const w = G.waysOn(g.at, g.been), o = chart.getBoundingClientRect(), at = `trail ${seed}, ${T.stops[g.at].name}`;
        for (const k of [g.at, ...w.map(l => l.to)]) if (!drawn.some(q => q[0] === T.stops[k].name)) out.push(`${at}: no name for ${T.stops[k].name}`); if (drawn.filter(q => /^number/.test(q[0])).length !== w.length) out.push(`${at}: a number is missing`);
        const over = ['#sign', '#b-map', '#b-menu'].map(q => { const r = document.querySelector(q).getBoundingClientRect(); return [q, [r.left - o.left, r.top - o.top, r.right - o.left, r.bottom - o.top]]; }); drawn.concat(over).forEach(([a, box], i, all) => { for (const [b, other] of all.slice(i + 1)) if (hit(box, other) && !/^#.*#/.test(a + b) && !(b === 'the wagon' && a === T.stops[g.at].name)) out.push(`${at}: ${a} and ${b}`); });
        const l = w[n % w.length]; g.path.push(...l.cells.slice(1)); g.been.push(g.at); g.at = l.to; }
      return out; }, seed)); maps += await p.evaluate(() => window.maps);
    // At the end, the two end names keep clear of the way they came.
    await p.evaluate(() => { const { g, G } = axle; G.end(g, true); axle.ending(); drawn.length = 0; [...document.querySelectorAll('#panel button')].find(b => /See the map/.test(b.textContent)).click(); }); await p.waitForTimeout(100);
    muddled.push(...await p.evaluate(seed => { const { T } = axle, ends = [T.trail.start, T.trail.end].map(k => T.stops[k].name), last = ends.map(n => drawn.findLast(q => q[0] === n)); return last.flatMap((q, k) => !q ? `trail ${seed}: no ${ends[k]} at the end` : route.some(([x, y]) => x > q[1][0] && x < q[1][2] && y > q[1][1] && y < q[1][3]) ? `trail ${seed}: the way they came runs through ${ends[k]}` : []); }, seed)); await press('Close', p); }
  assert.ok(maps > 50); assert.deepEqual(muddled, []); }
await p.context().close();
// Two people who die on the day everyone else arrives.
p = await another(); await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
await nearlyThere(p); await p.evaluate(() => { const { g, G } = axle; g.log.length = 0; for (let k = 1; k <= 120; k++) G.say(g, `Entry ${k}.`); }); // a long journal
assert.match(await onScreen(p), /You can see the sea/); await p.waitForFunction(() => axle.view.west > .9 && axle.view.east < .1); // the far sea is in the picture, and the near one has gone
await p.evaluate(() => { for (const k of [1, 2]) Object.assign(axle.g.party[k], { hp: .1, ail: 'cholera', left: 5, bad: 4 }); });
await roll(p);
for (const who of ['Burl', 'Clem']) { await p.waitForSelector(`text=${who} has died of cholera`); await p.fill('#panel input', `${who} heard the sea`); await p.waitForTimeout(700); await press(/Bury them|Leave the board/, p); } // a death that comes up by itself takes no taps for its first 600 ms
assert.match(await onScreen(p), /at last.*Left beside the trail: Burl and Clem/s);
assert.match(await keptBy(p, 'graves'), /Burl heard the sea.*Clem heard the sea/);
// The whole journal can be read there, from the first day, with the words from each board, and copied. Where the clipboard is shut, it is shown.
{ await press('Read the journal', p); await fits('the journal', p);
  const read = await p.locator('#sheet .in p').allTextContents(), [from, to] = await p.evaluate(() => { const { stops, trail } = axle.T; return [stops[trail.start].name, stops[trail.end].name]; }); assert.ok(read.length > 120); assert.equal(read[0], 'April 1. Entry 1.', 'the journal lost its beginning'); assert.ok(read.at(-1).endsWith(`. Reached ${to}.`), read.at(-1));
  for (const who of ['Burl', 'Clem']) assert.equal(read.filter(t => t.endsWith(`${who} died of cholera. “${who} heard the sea”`)).length, 1, `${who}’s board isn’t in the journal`);
  await press('Copy it', p); await p.waitForSelector('#sheet :text("Copied")');
  const copied = await p.evaluate(() => navigator.clipboard.readText()); assert.equal(copied, [`${from} to ${to}`, ...read, 'Trail 77 · broken-axle.junkdrawer.works'].join('\n'));
  await press('Close', p); await p.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('shut')); }); await press('Read the journal', p); await press('Copy it', p); assert.equal(await p.inputValue('#sheet textarea'), copied); await press('Close', p); }
// The score is at the top, with its place in the record book. The same country can be crossed again, with those two boards in it.
assert.match(await onScreen(p), /at last.*Score [\d,]+.*in the record book, behind .*You reached the western sea.*3 in \w+ health, \d00 each.*Trail 77\./is);
const same = () => p.evaluate(() => [axle.g.seed, axle.g.shape]), crossed = await same();
await p.locator('#panel button', { hasText: 'Cross this country again', has: p.locator('text=Your graves are still there') }).click();
assert.deepEqual(await p.evaluate(() => { const v = axle.view; return [v.stop, v.west, v.grave].map(Boolean); }), [false, false, false], 'the town you reached and its sea are still in the picture, and walk along');
await press('Banker', p); assert.equal(await p.locator('input[aria-label="Trail number"]').count(), 0, 'a trail number was asked for when the country was already chosen');
await press('To the outfitter', p); await p.waitForFunction(() => axle.g && axle.mode === 'shop');
assert.deepEqual(await same(), crossed, 'crossing it again went to another country');
assert.deepEqual(await p.evaluate(() => axle.g.marks.filter(m => m.mine).map(m => m.e)), ['Burl heard the sea', 'Clem heard the sea'], 'your own boards are missing from it');
await p.context().close();
// The page closes at the moment of arriving. The ending is still there, with one row in the record book however often it is opened.
p = await another();
await nearlyThere(p);
await roll(p);
await p.waitForFunction(() => axle.g.over, null, { polling: 5 });
await p.reload();
assert.equal(await rows(p), 1, 'the record book missed a crossing');
assert.match(await onScreen(p), /See how it ended.*5 of 5 arrived/);
await press('Set out across', p);
await press('Banker', p);
assert.doesNotMatch(await onScreen(p), /ends that crossing/, 'a finished crossing was called one under way');
await press('Back', p);
await press('Back', p);
await goOn(p);
const score = await p.textContent('.total');
assert.match(await onScreen(p), /at last/);
await p.reload();
await goOn(p);
assert.deepEqual([await p.textContent('.total'), await rows(p)], [score, 1], 'opening the ending again changed it');
await press('Set out again', p);
assert.equal(await keptBy(p, 'save'), null, 'a finished crossing was still kept after setting out again');
await p.context().close();

// Somebody dies while the wagon is moving, and their screen comes up under a thumb on its way to Stop. A tap meant for Stop goes by.
p = await another();
await onTheTrail(p);
await p.evaluate(() => { for (const k of [1, 2]) Object.assign(axle.g.party[k], { hp: .1, ail: 'cholera', left: 5, bad: 4 }); });
await roll(p);
const stray = await p.evaluate(async () => {
  const wait = ms => new Promise(f => setTimeout(f, ms));
  await soon(() => /died of/.test(document.querySelector('#panel').textContent) && axle.mode === 'event');
  const hit = document.querySelector('#panel .go'); hit.click(); await wait(300); hit.click();
  const buried = [hit.textContent, axle.g.graves.filter(q => q.done).length]; await wait(400);
  // Then a double tap on it buries one of them, not both.
  const bury = () => document.querySelector('#panel .go').click(); bury(); await wait(90); bury();
  return [...buried, axle.g.graves.filter(q => q.done).length];
});
assert.deepEqual(stray, ['Bury them and go on', 0, 1], 'a tap as the screen came up, or a double tap, buried somebody');
await p.context().close();
// A tap on Hunt, Rest or Wagon in the moment before that screen comes up goes to it. Hunting then used to take no time at all.
for (const button of ['Hunt', 'Rest', 'Wagon']) {
  p = await another();
  await onTheTrail(p);
  await p.evaluate(() => { Object.assign(axle.g.party[1], { hp: .1, ail: 'cholera', left: 5, bad: 4 }); });
  await roll(p);
  await p.evaluate(async button => { await soon(() => axle.g.pend.length); [...document.querySelectorAll('#panel button')].find(b => b.textContent === button).click(); }, button);
  assert.match(await onScreen(p), /^Burl has died of/, `${button} came up over somebody who had just died`); assert.equal(await p.isVisible('#sheet'), false);
  await p.context().close();
}

// The hunt's counter shows how much there is room for and says when that is all, on one line down to 320 px wide. What was
// shot is listed, not named after whatever there was most of. (The animals are caught as they come, and made to stand still.)
p = await another({}, {}, () => { const { push } = Array.prototype; Array.prototype.push = function (...a) { if (a[0]?.hp && a[0].b) window.herd = this; return push.apply(this, a); }; });
await onTheTrail(p); await p.evaluate(() => { axle.pause(); axle.place(); axle.pause(); }); await p.waitForTimeout(300); await press(/^Hunt$/, p); await press('Go out', p);
const counts = async (what, says) => { for (const width of [320, 360, 390]) { await p.setViewportSize({ width, height: 844 }); const row = await p.evaluate(() => new Promise(f => requestAnimationFrame(() => f([...document.querySelectorAll('#hud > *')].map(e => { const r = e.getBoundingClientRect(); return [e.textContent, r.left, r.right, r.height]; })))));
  assert.equal(row[2][0], says); row.forEach(([text, left, right, high], k) => assert.ok(high < 46 && right <= width - 12 && left >= (k ? row[k - 1][2] + 6 : 12), `${what}: “${text}” doesn’t fit in the row at ${width}`)); } };
await p.evaluate(() => soon(() => { if (window.herd) herd.length = 0; return document.querySelector('#panel').textContent === 'No animals in sight. Wait, or head back.'; }));
assert.equal(await p.textContent('#panel'), 'No animals in sight. Wait, or head back.');
for (const [name, lb, after] of [['bird', 6, '6 of 120 lb'], ['rabbit', 4], ['bird', 6, '16 of 120 lb'], ['bison', 520, 'Full: 120 lb']]) {
  await p.evaluate(async ([name, lb]) => { const scene = document.querySelector('#scene'); let q; await soon(() => (q = window.herd?.find(q => !q.dead)) && document.querySelector('#hud span + span').style.opacity === '1');
    const { left, top, width, height } = scene.getBoundingClientRect(); Object.assign(q, { name, hp: 1, v: 0, sc: 1, x: width / 2, y: height * .8, b: { ...q.b, fly: 1, lb } }); scene.dispatchEvent(new PointerEvent('pointerdown', { clientX: left + q.x, clientY: top + q.y })); await soon(() => q.dead); }, [name, lb]);
  if (after) await counts(name, after);
}
assert.equal(await p.textContent('#panel'), 'So far: 2 birds, a rabbit and a bison. That’s all you can carry. Anything more is left where it falls.');
assert.equal(await p.locator('#hud button.go').textContent(), 'Head back');
await p.click('#hud button'); await p.waitForSelector('text=Back at the wagon');
assert.match(await onScreen(p), /You shot 2 birds, a rabbit and a bison, 536 lb in all, and could carry 120\. ?1 day\. 4 bullets used\./);
await p.context().close();

// The whole hunt from the keyboard. How to is only said where there is likely to be one, or once one has been used. The
// result has the focus on its heading, so the last shot can't press Go on.
for (const touch of [true, false]) {
  p = await another({}, touch ? {} : { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false }); await onTheTrail(p); await p.waitForTimeout(300);
  await press(/^Hunt$/, p); assert.equal(/Space/.test(await onScreen(p)), !touch); if (touch) await press('Go out', p); else { await p.waitForTimeout(300); await p.keyboard.press('1'); }
  assert.equal(await onScreen(p), touch ? 'Tap an animal to shoot. Aim a little ahead of it.' : 'Tap an animal to shoot, or move a ring with the arrow keys and press Space. Aim a little ahead of the animal.');
  await p.waitForTimeout(300); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('Space'); await p.waitForTimeout(100); assert.equal(await p.textContent('#hud span + span'), '99 bullets'); if (touch) await p.waitForFunction(() => /So far|No animals|Space/.test(document.querySelector('#panel').textContent));
  await p.keyboard.press('Escape'); await p.waitForSelector('text=Back at the wagon'); await p.keyboard.press('Space'); await p.keyboard.press('Enter'); await p.waitForTimeout(400); assert.match(await onScreen(p), /^Back at the wagon.*1 bullet/);
  assert.deepEqual(await p.evaluate(() => [axle.g.stats.shots, document.activeElement.textContent]), [1, 'Back at the wagon']); await p.context().close();
}

// Resting. A rest that somebody falls ill in carries on afterwards for the days that were left of it, and "Rest three
// days" at a stop is three days there and then. (quiet() finds luck with nothing else in it for a while.)
const quiet = p => p.evaluate(() => { for (let rs = 1; ; rs++) { const g = structuredClone(axle.g); g.rs = rs; axle.G.camp(g, 12); if (!g.pend.length) { axle.g.rs = rs; return; } } });
const day = p => p.evaluate(() => axle.g.day), rested = p => p.waitForFunction(() => axle.mode !== 'rest');
p = await another();
await begin(p, 77, 'banker'); await outfit(p); await quiet(p); await p.evaluate(() => axle.place());
await press('Rest here', p);
await press('6 days', p);
await p.waitForFunction(() => axle.g.day === 2);
await p.evaluate(() => { const g = axle.g; Object.assign(g.party[2], { ail: 'arm', left: 9, bad: .75 }); axle.G.push(g, 'sick', { who: 'Clem', ail: 'arm' }); });
await p.waitForSelector('text=Clem is hurt');
await p.waitForTimeout(400);
assert.match(await onScreen(p), /Four more days of rest/); await press('Stay in camp', p);
await rested(p);
assert.deepEqual([await day(p), await p.evaluate(() => axle.mode)], [6, 'stop'], 'a rest that was interrupted was forgotten');
await quiet(p);
await p.evaluate(() => { axle.G.push(axle.g, 'sick', { who: 'Clem', ail: 'arm' }); axle.place(); });
await p.waitForTimeout(300);
await press('Rest three days', p);
assert.match(await onScreen(p), /You rested three days/);
await press('Go on', p);
assert.deepEqual([await day(p), await p.evaluate(() => axle.g.halt), await p.evaluate(() => axle.mode)], [9, 0, 'stop'], 'three days of rest at a stop were not taken there');
// Camp can be broken early: the day on the sign is the last of it, and none of the others come back. The second tap of a
// double tap on "6 days" doesn't break it.
await quiet(p); await p.evaluate(() => axle.place()); await press('Rest here', p); await p.waitForTimeout(300); await p.evaluate(async () => { const tap = t => [...document.querySelectorAll('#panel button')].find(b => b.textContent.startsWith(t)).click(); tap('6 days'); tap('Break camp'); }); assert.equal(await mode(p), 'rest', 'a double tap broke camp');
await p.waitForFunction(() => axle.g.day === 11); await press('Break camp', p); { const now = await day(p); assert.ok(now === 11 || now === 12); assert.deepEqual(await p.evaluate(() => [axle.mode, axle.g.rest, axle.g.halt]), ['stop', null, 0]); await p.waitForTimeout(1600); assert.equal(await day(p), now, 'the rest went on after camp was broken'); }
// See who'll trade: a day, and one person with one offer, who can be taken up on it or not. With nothing to spare there's nobody to see.
{ const stock = o => p.evaluate(o => { Object.assign(axle.g, { food: 200, oxen: 4, clothes: 5, medicine: 0, wheels: 0, tongues: 0 }, o); axle.place(); }, o), trader = p.locator('#panel button', { hasText: 'See who’ll trade' }), now = await day(p);
  await stock({ axles: 0 }); assert.equal(await trader.isDisabled(), true); assert.equal(await trader.locator('small').textContent(), 'You have nothing to spare');
  await stock({ axles: 1 }); assert.equal(await trader.locator('small').textContent(), 'A day. They’ll want something of yours'); await quiet(p); await p.waitForTimeout(300); await trader.click(); await p.waitForSelector('#panel h2:text("A trade")'); assert.equal(await day(p), now + 1); await fits('a trade', p);
  const lb = +/^A tradeYou asked around all day\. A [a-z ]+ wants your only spare axle\. S?[Hh]e’ll give you (\d+) lb of food for it\./.exec(await onScreen(p))[1], food = await p.evaluate(() => axle.g.food); await p.waitForTimeout(300); await press('Trade', p); await p.waitForSelector(`text=You traded a spare axle for ${lb} lb of food.`); assert.deepEqual(await p.evaluate(() => [axle.g.axles, axle.g.food]), [0, food + lb]); await p.waitForTimeout(300); await press('Go on', p); assert.equal(await mode(p), 'stop');
  await stock({ axles: 1 }); await quiet(p); await p.waitForTimeout(300); await trader.click(); await p.waitForSelector('#panel h2:text("A trade")'); await p.waitForTimeout(300); await press('No thanks', p); assert.deepEqual([await mode(p), await p.evaluate(() => axle.g.axles)], ['stop', 1]); }
await p.context().close();
// Somebody very badly ill can rest until it's over, on the same In camp screen. It can be left there and come back to, and
// broken early, which says what that will probably do. The wagon is on its way again the next day.
p = await another(); await onTheTrail(p); await p.evaluate(() => { Object.assign(axle.g, { medicine: 0, lastEv: 99, sky: { t: 14, kind: 'clear' } }); }); await quiet(p);
await p.evaluate(() => { const { g, G } = axle; Object.assign(g.party[2], { ail: 'typhoid', left: 11, bad: 2, hp: 80 }); g.pend = [{ id: 'sick', d: { who: 'Clem', ail: 'typhoid' } }]; axle.place(); }); await p.waitForTimeout(300);
assert.deepEqual(await p.locator('#panel .opts button').evaluateAll(b => b.map(b => [...b.children].map(e => e.textContent).join(': '))), ['Rest until it’s over: 11 days. Clem will probably live', 'Keep going: No time lost. Hardest on Clem']); assert.match(await p.textContent('#panel .stores'), /^Food for \d+ days/); await fits('the very ill', p);
await press('Rest until', p); assert.equal(await mode(p), 'rest'); await p.waitForFunction(() => axle.g.day === 2); await p.reload(); await goOn(p); assert.match(await onScreen(p), /In camp ?9 more days\..*Break camp ?Clem will probably die/); await p.waitForFunction(() => axle.g.day === 3); await p.waitForTimeout(100); await p.keyboard.press('1');
{ const now = await day(p); assert.deepEqual(await p.evaluate(() => [axle.mode, axle.g.rest, axle.g.halt, axle.g.odo]), ['trail', null, 0, 0]); assert.match(await onScreen(p), /You broke camp early, with Clem still ill\./); await roll(p); await p.waitForFunction(d => axle.g.day > d, now); assert.ok(await p.evaluate(() => axle.g.odo > 0), 'the wagon was still in camp'); }
await p.context().close();

// The party can hunt and steer for them: a switch in the Menu, off to start with and kept like the sound. With it on, Hunt and
// floating the wagon go straight to what happened, and say who did it.
p = await another(); await onTheTrail(p); await quiet(p);
{ const flick = async (from, to) => { await p.click('#b-menu'); const b = p.locator('#sheet button', { hasText: 'The party hunts and steers' }); assert.equal(await b.getAttribute('aria-pressed'), String(from)); assert.equal(await b.locator('small').textContent(), `${from ? 'On' : 'Off'}. They bring back less than you could`); if (to !== from) { await b.click(); assert.deepEqual([await b.getAttribute('aria-pressed'), await b.locator('small').textContent()], [String(to), `${to ? 'On' : 'Off'}. They bring back less than you could`]); } await fits('the menu', p); await p.keyboard.press('Escape'); await p.waitForTimeout(300); };
  const river = () => p.evaluate(() => { const { g, G } = axle, l = G.legOf(g), c = l.crossings[0] || (l.crossings.push({ k: 1, at: 1, cell: l.cells[1], flow: 60, name: 'the River Test' }), l.crossings[0]); g.leg.over = []; g.leg.shoal = { [c.k]: 1 }; g.leg.shoal[c.k] = 4 / G.riverNow(g, c).depth; g.pend = [{ id: 'river', d: { k: c.k } }]; axle.place(); });
  await river(); assert.match(await onScreen(p), /Seal it and steer\./); await flick(false, true); assert.match(await onScreen(p), /Seal it, and [A-Z][a-z]+ steers\. Rocks may cost lives/, 'the screen behind the Menu didn’t hear of the switch');
  await press('float it', p); await p.waitForFunction(() => / steered\. /.test(document.querySelector('#panel').textContent)); assert.equal(await p.isHidden('#hud'), true); await p.evaluate(() => { axle.g.pend = []; axle.g.party.forEach(q => { q.alive = true; q.hp = 80; }); axle.place(); });
  await p.waitForTimeout(300); const now = await day(p), had = await p.evaluate(() => axle.g.bullets); await press('Hunt', p); assert.match(await onScreen(p), /^Back at the wagon[A-Z][a-z]+ went, and brought back \d+ lb of meat for \d+ bullets\./); assert.equal(await day(p), now + 1); assert.ok(await p.evaluate(() => axle.g.bullets) < had);
  await p.evaluate(() => { axle.g.pend = []; axle.save(); }); await p.reload(); await goOn(p); await p.waitForTimeout(300); assert.equal(await p.evaluate(() => axle.g.help), true, 'the switch wasn’t kept'); await flick(true, false); await press('Hunt', p); assert.match(await onScreen(p), /^Hunting.*Go out/); }
await p.context().close();

// On a small phone, and on one turned on its side, the button each screen is for is on the screen without scrolling, and
// Stop stays in one place whatever the news says.
for (const [width, height] of [[360, 640], [844, 390]]) {
  p = await another({}, { viewport: { width, height } });
  const at = `at ${width}x${height}`, sees = async (what, text) => { const b = await p.locator('#panel button', { hasText: text }).first().boundingBox(); assert.ok(b.y >= 0 && b.y + b.height <= height, `${what}: “${text}” is off the screen ${at} (${Math.round(b.y)} to ${Math.round(b.y + b.height)})`); return Math.round(b.y); };
  await press('Set out across', p); await press('Banker', p); await sees('Who’s going', 'To the outfitter');
  await begin(p, 77, 'banker'); await outfit(p);
  await p.evaluate(() => { const { g, G, T } = axle; g.been = [g.at]; g.at = T.stops.findIndex((s, k) => k !== T.trail.start && T.trail.rem[T.stopCell(k)] < Infinity && G.waysOn(k, g.been).length === 3); axle.place(); });
  await press('Choose the way on', p); await sees('three ways', 'Pick a way first');
  await p.locator('.ways button').first().click(); await sees('three ways', 'Set out for');
  await onTheTrail(p); await p.evaluate(() => { axle.g.lastEv = 99; }); await roll(p);
  const stops = []; for (const news of ['It rained.', 'It took all day. They thanked you, and drove back into the ditch as you left, all of them, waving. It took all day.']) { await p.evaluate(news => { axle.pause(); axle.g.log.push([axle.g.day, news, 'A wagon in a ditch', '']); axle.place(); axle.play(); }, news); stops.push(await sees('the trail', 'Stop')); await sees('the trail', 'Wagon'); }
  assert.equal(stops[0], stops[1], `Stop moves with the news ${at}`);
  // What is wearing people down is a line of its own. It doesn't move Stop, or push three lines of news under it.
  await p.evaluate(() => { axle.pause(); Object.assign(axle.g, { pace: 2, rations: 2, sky: { t: 14, kind: 'clear' }, money: 1033, clothes: 10 }); axle.g.log.push([axle.g.day, 'It took all day. The mother turns out to be a druggist, and gave you a box of medicine.', 'A wagon in a ditch', '']); axle.place(); });
  assert.equal(await p.textContent('#panel .worn'), 'Weakening: grueling pace, bare-bones meals'); assert.equal(await sees('the trail', /Go on|Roll out/), stops[0], `Stop moves when they are weakening ${at}`); if (width === 360) assert.ok(await p.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('.last')); return r.getBoundingClientRect().bottom <= document.querySelector('.acts').getBoundingClientRect().top; }), 'the news is under Stop');
  await p.evaluate(() => { axle.pause(); axle.g.pend = []; axle.G.die(axle.g, axle.g.party[1], 'typhoid'); axle.place(); }); await sees('a death', 'Bury them');
  await p.context().close();
}
// With the keyboard up. Enter goes from one name to the next, and a tapped name is selected, so typing replaces it. On the
// board Enter only puts the keyboard away. It counts the last of the 60 letters.
p = await another();
await press('Set out across', p); await press('Banker', p);
const names = p.locator('.names input'), focused = () => p.evaluate(() => [...document.querySelectorAll('.names input')].indexOf(document.activeElement));
await names.nth(0).tap(); await p.waitForTimeout(60); await p.keyboard.type('Bess'); await p.keyboard.press('Enter');
assert.equal(await focused(), 1, 'Enter did not go to the next name'); await p.waitForTimeout(60); await p.keyboard.type('Gil');
assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.names input')].slice(0, 2).map(i => i.value)), ['Bess', 'Gil'], 'typing did not replace the names');
await names.nth(4).evaluate(i => { i.focus(); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); }); await p.waitForTimeout(60); assert.equal(await focused(), -1, 'Enter on the last name should put the keyboard away');
await onTheTrail(p);
await p.evaluate(() => { axle.G.die(axle.g, axle.g.party[1], 'typhoid'); axle.pause(); axle.place(); });
await p.locator('#panel input').tap(); await p.waitForTimeout(300); await p.keyboard.type('Sang flat'); await p.keyboard.press('Enter'); await p.waitForTimeout(100);
assert.deepEqual(await p.evaluate(() => [document.activeElement.tagName, document.querySelector('.board span').textContent, axle.g.graves[0].done ?? 0]), ['BODY', 'Sang flat', 0], 'Enter on the board should put the keyboard away and bury nobody');
await p.fill('#panel input', 'x'.repeat(57)); assert.match(await onScreen(p), /Room for 3 more letters/);
await p.context().close();
// A breakdown is on the wagon while it lasts, and what happens at night is in the dark until its result has been read.
p = await another();
await onTheTrail(p);
const happens = (id, d = {}, at = p) => at.evaluate(([id, d]) => { axle.pause(); axle.g.pend = [{ id, d }]; axle.place(); }, [id, d]), pictured = f => p.waitForFunction(f);
await happens('axle', { tries: 0 }); await pictured(() => axle.view.broke > .9 && axle.view.part === 'axle');
await press('Fit the spare', p); await pictured(() => axle.view.broke < .1);
await happens('thief'); await pictured(() => axle.view.dark > .9 && axle.view.camp > .9);
await p.waitForTimeout(300); await press('Shout', p); await p.waitForTimeout(900);
assert.equal(await p.evaluate(() => axle.view.dark > .9), true, 'day broke before the end of the night was read');
await p.evaluate(() => { axle.g.pend = []; }); await press('Go on', p); await pictured(() => axle.view.dark < .1);
await p.context().close();
// Sound can be turned off before the first tune, on the title page. The menu says the same, and it's still off after a reload.
// Nothing can be heard here, so the sounds that start are counted.
p = await another();
await p.addInitScript(() => { window.played = 0; const go = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { played++; return go.apply(this, a); }; }); await p.reload();
await press('Sound is on', p); await p.reload();
assert.equal(await p.locator('#panel button', { hasText: 'Sound is off' }).count(), 1, 'turning the sound off was forgotten');
await begin(p, 77, 'banker'); assert.equal(await p.evaluate(() => played), 0, 'a tune was played with the sound off');
await p.locator('#b-menu').click(); await press('Sound is off', p); assert.equal(await p.locator('#sheet button', { hasText: 'Sound is on' }).count(), 1); assert.ok(await p.evaluate(() => played) > 0, 'turning the sound on made no sound');
await press('Close', p);
// A shot, a crossing, a mend and a purchase each make one. A part that's still broken after a day's work doesn't crack again.
const sounds = async f => { await p.waitForTimeout(300); await p.evaluate(() => { played = 0; }); await f(); await p.waitForTimeout(120); return p.evaluate(() => played); };
assert.ok(await sounds(() => p.locator('button[aria-label="More food"]').click()) > 0, 'buying made no sound');
await outfit(p); await p.evaluate(() => { const { g, G } = axle, on = G.waysOn(g.at, g.been), l = on.find(l => l.crossings.length) || on[0]; G.setOut(g, l.to); if (!l.crossings.length) l.crossings.push({ k: 0, at: 0, cell: l.cells[0], flow: 60, name: 'River Test' }); g.cold = 0; });
assert.ok(await sounds(() => happens('axle', { tries: 0 })) > 0, 'an axle broke in silence'); assert.equal(await sounds(() => happens('axle', { tries: 1 })), 0, 'the axle cracked again');
for (const [id, d, label] of [['axle', { tries: 0 }, 'Fit the spare'], ['thief', {}, 'Fire in the air'], ['river', { k: await p.evaluate(() => axle.G.waysOn(axle.g.at, axle.g.been).find(l => l.to === axle.g.leg.to).crossings[0].k) }, 'Ford it']]) { await happens(id, d); assert.ok(await sounds(() => press(label, p)) > 0, `“${label}” made no sound`); }
await p.context().close();
// With the map up, the picture under it isn't drawn. When the phone is turned, what was in the middle of the map still is.
p = await another();
await onTheTrail(p);
const strokes = () => p.evaluate(async () => { const c = document.querySelector('#scene').getContext('2d'), own = c.fill; let n = 0; c.fill = function (...a) { n++; return own.apply(this, a); }; await new Promise(r => setTimeout(r, 300)); delete c.fill; return n; });
assert.ok(await strokes() > 0); await p.locator('#b-map').click(); await p.waitForTimeout(100); assert.equal(await strokes(), 0, 'the picture was drawn under the map');
const core = () => p.evaluate(() => { const c = document.querySelector('#sheet canvas'), d = c.getContext('2d').getImageData(c.width / 2 - 60 | 0, c.height / 2 - 60 | 0, 120, 120).data; return Array.from({ length: 120 * 120 }, (_, i) => d[i * 4]); });
const upright = await core(); await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(300); const turned = await core();
const alike = Math.max(...[-2, -1, 0, 1, 2].flatMap(dx => [-2, -1, 0, 1, 2].map(dy => { let n = 0, of = 0; for (let y = 4; y < 116; y++) for (let x = 4; x < 116; x++) { of++; if (Math.abs(upright[y * 120 + x] - turned[(y + dy) * 120 + x + dx]) < 24) n++; } return n / of; })));
assert.ok(alike > .8, `the map lost its place when the phone was turned (${alike.toFixed(2)} of the middle is the same)`);
await p.mouse.move(400, 200); await p.mouse.down(); await p.mouse.move(300, 220, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(100); assert.notDeepEqual(await core(), turned, 'the map can’t be dragged');
// The keyboard moves it and zooms too, and 0 puts it back as it opened. What it says of itself is where they are and where they have been.
{ const key = async k => { await p.keyboard.press(k); await p.waitForTimeout(100); return core(); }, home = await key('0'); for (const k of ['ArrowLeft', 'ArrowUp', '+', '-']) { assert.notDeepEqual(await key(k), home, `${k} did nothing to the map`); assert.deepEqual(await key('0'), home, `0 did not undo ${k}`); }
  // However often it is zoomed out, it stops at the whole country, and doesn't push that off the picture.
  const all = () => p.evaluate(() => document.querySelector('#sheet canvas').toDataURL()), out = async n => { for (let k = 0; k < n; k++) await p.keyboard.press('-'); await p.waitForTimeout(100); return all(); }; assert.equal(await out(10) === await out(10), true, 'zooming out at the limit moves the map'); assert.deepEqual(await key('0'), home);
  await p.locator('#sheet button').focus(); await p.keyboard.press('Tab'); const own = await p.evaluate(() => [document.activeElement.tagName, document.activeElement.getAttribute('aria-label')]); assert.equal(own[0], 'CANVAS'); assert.match(own[1], /^Your map\. On the way from Brornzar to Krar, 107 miles to go\. 0 miles behind you, about 1,9\d\d to go\.$/);
  await p.keyboard.press('Escape'); await p.evaluate(() => { const { g, T } = axle; Object.assign(g, { leg: null, been: T.stops.map((s, k) => k).slice(0, 6), at: 6 }); axle.place(); }); await p.locator('#b-map').click(); const names = await p.evaluate(() => axle.T.stops.slice(2, 7).map(s => s.name)); assert.ok((await p.getAttribute('#sheet canvas', 'aria-label')).startsWith(`Your map. At ${names[4]}. You came through ${names.slice(0, 3).join(', ')} and ${names[3]}. `)); }
await p.context().close();
// Back closes whichever sheet is open and leaves the game where it was. Closing one any other way leaves nothing behind for
// Back to trip over, however often it's done, and a sheet opened from another shares its place.
p = await another();
await p.goto(base + '?before'); await p.goto(base); await p.waitForFunction(() => window.axle);
const where = () => p.evaluate(() => [location.href, axle.mode, axle.g ? axle.g.day : -1, document.querySelector('#sheet').hidden]), back = async what => { const was = await where(); await p.waitForFunction(() => !document.querySelector('#sheet').hidden); await p.goBack(); await p.waitForTimeout(80); const is = await where(); assert.deepEqual(is, [...was.slice(0, 3), true], `Back on ${what} did more, or less, than close it`); };
await press('How it works', p); await back('How it works'); await press('Record book', p); await back('the record book');
await onTheTrail(p); await p.locator('#b-map').click(); await back('the map'); await press('Wagon', p); await back('the wagon'); await p.locator('#b-menu').click(); await back('the menu');
await p.locator('#b-menu').click(); await press('How it works', p); await p.waitForTimeout(80); await back('How it works, from the menu');
await p.locator('#b-map').click(); await press('Close', p); await p.waitForTimeout(80); const long = await p.evaluate(() => history.length);
for (let k = 0; k < 10; k++) { await p.locator('#b-map').click(); await (k % 2 ? press('Close', p) : p.keyboard.press('Escape')); await p.waitForTimeout(40); }
assert.equal(await p.evaluate(() => history.length), long, 'every sheet left something behind in the history'); assert.equal((await where())[3], true);
await p.goBack(); await p.waitForTimeout(200); assert.match(p.url(), /\?before$/, 'with no sheet open, Back should leave');
await p.context().close();
// From the keyboard. While a sheet is open nothing behind it can be reached, and it is named by its heading. However it is
// closed, the focus goes to the trail's main button, or away from the trail back to what opened it.
p = await another({}, { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });
const focus = q => q.evaluate(() => { const a = document.activeElement; return a === document.body ? 'the page' : a.getAttribute('aria-label') || (a.firstElementChild || a).textContent; }), hit = async (what, key, q) => { await q.locator(what).focus(); await q.waitForTimeout(300); await q.keyboard.press(key); await q.waitForTimeout(80); };
await onTheTrail(p);
for (const [way, close] of [['Escape', () => p.keyboard.press('Escape')], ['Close', () => p.keyboard.press('Enter')], ['Back', () => p.goBack()]]) {
  await hit('#b-map', 'Enter', p); assert.equal(await p.getByRole('dialog', { name: 'Your map' }).count(), 1, 'the map has no name');
  for (let k = 0; k < 8; k++) { await p.keyboard.press('Tab'); assert.equal(await p.evaluate(() => document.querySelector('#app').contains(document.activeElement)), false, `Tab ${k + 1} went behind the map, to ${await focus(p)}`); }
  await p.locator('#sheet button').focus(); await p.waitForTimeout(300); await close(); await p.waitForTimeout(80); assert.equal(await p.isHidden('#sheet'), true); assert.equal(await focus(p), 'Roll out', `the focus after ${way}`);
}
await begin(p, 77, 'banker'); await outfit(p); await p.evaluate(() => axle.place());
// Space presses the button it's on. On the trail's main button, or on none, it stops and starts the wagon.
await onTheTrail(p); await p.evaluate(() => { axle.g.lastEv = 99; }); const heads = () => p.evaluate(() => document.querySelector(document.querySelector('#sheet').hidden ? '#panel h2' : '#sheet h2').textContent);
for (const [what, head] of [['Hunt', 'Hunting'], ['Rest', 'How long will you rest?'], ['Wagon', 'The wagon'], ['#b-map', 'Your map'], ['#b-menu', 'Broken Axle']]) { await p.evaluate(() => { axle.pause(); axle.place(); }); await hit(what[0] === '#' ? what : `#panel button:text-is("${what}")`, 'Space', p); assert.equal(await heads(), head, `Space on ${what}`); await p.keyboard.press('Escape'); }
await p.evaluate(() => { axle.pause(); axle.place(); }); for (const says of ['Stop', 'Go on', 'Stop', 'Go on']) { if (says === 'Go on') await p.waitForFunction(d => axle.g.day > d, await day(p)); await hit('.trail .go', 'Space', p); assert.match(await p.textContent('.trail .go'), says === 'Stop' ? /Stop/ : /Go on|Roll out/, 'Space on the main button'); }
await begin(p, 77, 'banker'); await outfit(p); await p.evaluate(() => axle.place());
for (const [what, name] of [['#b-map', 'Map'], ['#b-menu', 'Menu'], ['#panel button:has-text("Wagon")', 'Wagon']]) { await hit(what, 'Enter', p); await p.keyboard.press('Escape'); await p.waitForTimeout(80); assert.equal(await focus(p), name, `the focus after closing what ${name} opened`); }
await p.context().close();
// The focus is never left nowhere: every screen puts it on its heading, the trail on its main button, and a choice that
// draws its list again on the one just made.
p = await another({}, { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });
const strike = async key => { await p.waitForTimeout(300); await p.keyboard.press(key); await p.waitForTimeout(80); return focus(p); };
await p.locator('#panel button', { hasText: 'Set out across' }).focus(); assert.equal(await strike('Enter'), 'What did you do before this?'); await press('Back', p); assert.equal(await focus(p), 'Broken Axle');
await begin(p, 77, 'banker'); assert.equal(await focus(p), 'The outfitter'); await outfit(p);
await p.evaluate(() => { const { g, G, T } = axle; g.been = [g.at]; g.at = T.stops.findIndex((s, k) => k !== T.trail.start && T.trail.rem[T.stopCell(k)] < Infinity && G.waysOn(k, g.been).length === 3); g.lastEv = 99; axle.place(); });
await p.locator('#panel button', { hasText: 'Choose the way on' }).focus(); assert.equal(await strike('Enter'), 'Three ways west');
for (const n of ['1', '3']) assert.equal(await strike(n), n, 'the way just picked'); await p.keyboard.press('Shift+Tab'); assert.equal(await strike('Space'), '2'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab');
assert.match(await focus(p), /^Set out for/); assert.equal(await strike('Enter'), 'Stop'); assert.match(await strike('Space'), /Go on|Roll out/);
await hit('#panel button:text-is("Wagon")', 'Enter', p); await p.evaluate(() => { const { g, G } = axle; for (const k of [1, 2]) Object.assign(g.party[k], { ail: 'fever', left: 5, bad: .8 }); }); for (const what of ['Hard', 'Meager']) { await p.locator('#sheet button', { hasText: what }).focus(); assert.equal(await strike('Enter'), what); }
for (const [who, then] of [['Burl', 'Give Clem medicine'], ['Clem', 'The sick']]) { await p.locator('#sheet button', { hasText: `Give ${who} medicine` }).focus(); assert.equal(await strike('Enter'), then); } await p.keyboard.press('Escape');
// A key held down does nothing on the screens that come up after the one it was pressed on, and nor does a second press as
// one comes up. Holding it on + goes on buying.
const holdKey = async (key, times) => { for (let k = 0; k < times; k++) { await p.keyboard.down(key); await p.waitForTimeout(30); } await p.keyboard.up(key); }, happened = () => p.evaluate(() => { axle.pause(); Object.assign(axle.g, { halt: 0, lastEv: 99, pend: [{ id: 'nowater', d: {} }] }); axle.place(); });
for (const key of ['Enter', '1']) { await happened(); await p.locator('#panel .opts button').first().focus(); await p.waitForTimeout(300); await holdKey(key, 20); assert.match(await onScreen(p), /^No water.*Go on$/, `${key}, held, went past what came of it`); }
await p.waitForTimeout(300); await holdKey('Enter', 20); assert.equal(await p.textContent('.trail .go'), 'Stop', 'Enter, held on Go on, pressed Stop'); await p.waitForTimeout(300); await holdKey(' ', 20); assert.match(await p.textContent('.trail .go'), /Go on|Roll out/, 'Space, held, stopped and started');
await happened(); await p.locator('#panel .opts button').first().focus(); await p.waitForTimeout(300); await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); await p.waitForTimeout(80); assert.match(await onScreen(p), /^No water.*Go on$/, 'pressing Enter twice went past what came of it');
await p.waitForTimeout(300); await p.locator('#b-map').focus(); await holdKey('Enter', 20); assert.equal(await p.isVisible('#sheet'), true, 'Enter, held on Map, closed it again'); await p.keyboard.press('Escape');
await begin(p, 77, 'banker'); const lb = await p.evaluate(() => axle.g.food); await p.locator('button[aria-label="More food"]').focus(); await holdKey('Enter', 6); assert.equal(await p.evaluate(() => axle.g.food), lb + 300); assert.equal(await focus(p), 'More food');
await p.context().close();
// By ear. The focus reads out the heading, and what is told is the rest, each thing once: setting out, stopping, the news
// that has no screen of its own, what came of an answer, the words on a board and the days in camp. Never the daily miles.
p = await another({}, {}, () => { window.told = []; addEventListener('DOMContentLoaded', () => new MutationObserver(() => { const t = document.querySelector('#live').textContent; if (t) told.push(t); }).observe(document.querySelector('#live'), { childList: true })); });
const heard = async (ms = 200) => { await p.waitForTimeout(ms); return p.evaluate(() => told.splice(0)); };
// Finds luck with so many days ahead on the road in which nothing stops the wagon, and so many lines in the journal.
const uneventful = (days, lines) => p.evaluate(([days, lines]) => { const { g, G } = axle; g.lastEv = 99; for (let rs = 1; rs < 5000; rs++) { const q = structuredClone(g); q.rs = rs; if (!q.leg) G.setOut(q, G.waysOn(q.at, q.been)[0].to); const n = q.log.length; for (let k = 0; k < days; k++) G.tick(q); if (!q.pend.length && q.log.length === n + lines) { g.rs = rs; return; } } throw new Error('no such luck'); }, [days, lines]);
await begin(p, 77, 'banker'); await outfit(p); await uneventful(6, 0); await p.evaluate(() => axle.place());
// At the outfitter, one line for however many presses, with the money that's left, and one for the usual.
await p.evaluate(() => { axle.g.money = 500; axle.g.food = 1000; [...document.querySelectorAll('#panel button')].find(b => b.textContent.startsWith('Outfitter')).click(); }); await heard(); for (let k = 0; k < 3; k++) await p.locator('button[aria-label="More food"]').click(); assert.deepEqual(await heard(700), [`Food 1,150 lb. ${await p.textContent('.purse .big')} left.`]);
await p.locator('button[aria-label="Less oxen"]').click(); assert.deepEqual(await heard(700), [`Oxen 6. ${await p.textContent('.purse .big')} left.`]); assert.equal(await p.locator('#panel output').count(), 0, 'every count is told by itself'); await p.evaluate(() => { Object.assign(axle.g, { oxen: 0, food: 0, clothes: 0, bullets: 0, wheels: 0, axles: 0, tongues: 0, medicine: 0, money: 1600 }); axle.place(); });
await press('Outfitter', p); await heard(); await press('Pack me the usual', p); { const said = await heard(700); assert.equal(said.length, 1); assert.match(said[0], /^Packed\. Food [\d,]+ lb, Oxen \d+, Clothes \d+, Bullets \d+, .*\. \$[\d,.]+ left\.$/); }
await outfit(p); await p.evaluate(() => axle.place()); await uneventful(6, 0);
await press('Choose a way', p); await heard(); await press('Set out for', p); await p.waitForFunction(() => axle.g.day >= 5);
const from = await p.evaluate(() => axle.T.stops[axle.g.leg.to].name); assert.deepEqual(await heard(), [`On the way to ${from}, 107 miles to go.`], 'five quiet days');
await p.evaluate(() => axle.pause()); await p.waitForFunction(() => !document.querySelector('#live').textContent); // it doesn't stay at the end of the page
await p.evaluate(() => { const { g } = axle; axle.play(); Object.assign(g.party[1], { ail: 'dysentery', left: 9, bad: 1, hp: 7 }); g.party[3].hp = 40; g.food = 600; [...document.querySelectorAll('.trail .go')][0].click(); });
{ const now = await p.evaluate(() => [axle.G.dateOf(axle.g).text, Math.ceil(axle.G.toGo(axle.g))]); assert.deepEqual(await heard(), [`Stopped, ${now[0]}. ${now[1]} miles to ${from}. Food for 40 days. Burl has dysentery and is in very poor health. Dot is in poor health.`]); }
// So is what is wearing people down, and in the wagon how long they last at the pace and on the meals just chosen.
await p.evaluate(() => { const { g } = axle; Object.assign(g, { pace: 2, sky: { t: 14, kind: 'clear' }, pend: [] }); axle.play(); document.querySelector('.trail .go').click(); }); assert.match((await heard()).join('|'), / Weakening: grueling pace\. Food for/);
await press('Wagon', p); await heard(); for (const [what, says] of [['Bare bones', '6 lb a day. Not for long. Like this, healthy people last about three weeks.'], ['Steady', 'Easiest on people and oxen. The usual way to arrive. Like this, healthy people last about two months.'], ['Filling', '15 lb a day. Keeps people well. Like this, people hold steady.']]) { await press(what, p); assert.deepEqual(await heard(), [says]); assert.ok((await p.textContent('#sheet')).includes(/Like this.*/.exec(says)[0])); } await p.keyboard.press('Escape');
await p.evaluate(() => { Object.assign(axle.g.party[1], { ail: null, hp: 90 }); Object.assign(axle.g.party[2], { ail: 'arm', left: 1, bad: 0, hp: 90 }); }); await uneventful(2, 1); { const d = await day(p); await roll(p); await p.waitForFunction(d => axle.g.day >= d + 2, d); } assert.deepEqual(await heard(0), ['Clem is well again.'], 'good news on the road');
await p.evaluate(() => { const { g } = axle; axle.pause(); g.halt = 0; g.party.forEach(q => { q.hp = 60; }); g.pend = [{ id: 'nowater', d: {} }]; axle.place(); }); assert.deepEqual(await heard(), [await p.textContent('#panel p')]);
await p.waitForTimeout(200); await press('Travel by night', p); { const said = await heard(); assert.equal(said.length, 1); assert.match(said[0], /^You slept under.* 1 day\. Everyone is weaker\.$/); }
await p.evaluate(() => { const { g } = axle; g.marks.push({ n: 'Moss', e: 'Told us not to go that way', c: 1, sent: 1, found: true }); g.pend = [{ id: 'grave', d: { m: g.marks.length - 1 } }]; axle.place(); }); assert.match((await heard()).join('|'), /^Somebody you know [^|]*\S On the board: Moss\. Told us not to go that way\.$/);
// Words that end in a full stop of their own don't get a second one.
await p.evaluate(() => { const { g } = axle; Object.assign(g.marks[g.marks.length - 1], { n: 'Moss', e: 'He had a good hat. We kept it.' }); g.pend = [{ id: 'grave', d: { m: g.marks.length - 1 } }]; axle.place(); }); assert.match((await heard()).join('|'), /\S On the board: Moss\. He had a good hat\. We kept it\.$/);
await begin(p, 77, 'banker'); await outfit(p); await p.evaluate(() => { const { g, G } = axle; G.setOut(g, G.waysOn(g.at, g.been)[0].to); }); await quiet(p); await p.evaluate(() => { Object.assign(axle.g.party[2], { ail: 'arm', left: 2, bad: 0, hp: 90 }); axle.place(); });
await press(/^Rest$/, p); await press('3 days', p); await heard(); await rested(p); assert.deepEqual(await heard(), [`3 days in camp. Clem is well again. On the way to ${from}, 107 miles to go.`], 'a rest');
// A rest left in the middle goes on when the crossing does, and only the days since then are told at the end of it.
await quiet(p); await press(/^Rest$/, p); const slept = await day(p); await press('3 days', p); await p.waitForFunction(d => axle.g.day > d, slept); await p.click('#b-menu'); await press('Leave it here', p); assert.equal(await mode(p), 'title'); const yet = JSON.parse(await keptBy(p, 'save')).rest.left; await goOn(p); await rested(p); assert.equal(await day(p), slept + 3); assert.ok((await heard()).at(-1).startsWith(`${yet} ${yet > 1 ? 'days' : 'day'} in camp. `), 'days from before the crossing was left were told again');
await p.context().close();
// Medicine can be given at a stop, from the same sheet as on the trail, and the stop shows it when that closes.
p = await another();
await begin(p, 77, 'banker'); await outfit(p);
await p.evaluate(() => { const { g, G } = axle; Object.assign(g.party[1], { ail: 'fever', left: 5, bad: .8 }); Object.assign(g.party[3], { ail: 'leg', left: 20, bad: 3 }); axle.place(); });
await p.locator('#panel button', { hasText: 'Dot could use medicine' }).tap();
await press('Give Dot medicine', p); assert.equal(await p.evaluate(() => axle.g.medicine), 3); await p.waitForFunction(() => document.querySelector('#live').textContent === 'Gave Dot medicine. It’s a bad break now, but Dot should live.');
await press('Hard', p); await press('Close', p);
assert.match(await onScreen(p), /Burl could use medicine/, 'the stop did not change when the wagon was closed'); assert.equal(await p.evaluate(() => axle.g.pace), 1);
await p.evaluate(() => { axle.g.medicine = 0; axle.place(); }); assert.doesNotMatch(await onScreen(p), /could use medicine/, 'medicine was suggested with none in the wagon');
await p.context().close();
// Under the party, an illness is on one line and a long name is shown in full.
for (const width of [360, 390]) {
  p = await another({}, { viewport: { width, height: 700 } });
  await onTheTrail(p);
  const cut = await p.evaluate(() => { const { g, G } = axle, out = []; g.party[2].name = 'Clementine'; for (const ail of Object.keys(G.AILMENTS)) { G.sicken(g, g.party[2], ail); axle.place(); const [b, s] = document.querySelectorAll('.party li')[2].querySelectorAll('b, span'); if (b.scrollWidth > b.clientWidth) out.push(b.textContent); if (!s.firstChild.textContent.includes(' ') && (s.scrollWidth > s.clientWidth || s.offsetHeight > 24)) out.push(s.textContent); } return out; });
  assert.deepEqual(cut, [], `cut short or broken over two lines at ${width}`);
  await p.context().close();
}

// How they are is said as well as the illness, to somebody who can't see the bar. In a high-contrast mode the bars, the
// buttons' edges and what has been chosen are still there to see.
p = await another({}, { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, forcedColors: 'active' }); await onTheTrail(p);
await p.evaluate(() => { const { g, G } = axle; G.sicken(g, g.party[1], 'dysentery'); g.party[1].hp = 7; axle.place(); }); assert.equal(await p.locator('.party li').nth(1).textContent(), 'BurlDysentery, in very poor health');
const shade = (what, k) => p.locator(what).first().evaluate((e, k) => getComputedStyle(e)[k], k); assert.notEqual(await shade('.bar i', 'backgroundColor'), await shade('body', 'backgroundColor')); assert.equal(await shade('.bar i.low', 'backgroundColor'), await shade('.bar i', 'backgroundColor')); for (const e of ['.bar', '.way', '.trail .go', '#b-map']) assert.equal(await shade(e, 'borderTopWidth'), '1px', `${e} has no edge`);
await press('Wagon', p); assert.notEqual(await shade('.seg button[aria-pressed="true"]', 'backgroundColor'), await shade('.seg button[aria-pressed="false"]', 'backgroundColor')); await p.context().close();
// Zoomed in until a phone is 195 px across, or a small window 320 by 256, the date isn't under the Map button, no button is
// cut short or off the side, and each of the party is in full.
for (const [width, height] of [[195, 422], [320, 256], [300, 640]]) {
  p = await another({}, { viewport: { width, height } }); const at = `at ${width}x${height}`;
  const whole = async what => assert.deepEqual(await p.evaluate(() => { const up = document.querySelector('#sheet:not([hidden])') || document.querySelector('#app'), box = e => e.getBoundingClientRect(), seen = e => box(e).width > 0, out = [...up.querySelectorAll('button, .where *, .purse *, .party li, .party li *:not(.unseen, i)')].filter(seen).filter(e => box(e).left < 0 || box(e).right > innerWidth + .5 || (e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 1)).map(e => e.textContent.slice(0, 30));
    const [a, b] = ['#sign', '#corner'].map(s => box(document.querySelector(s))); if (up.id === 'app' && a.width && a.right > b.left && a.bottom > b.top) out.push('the date is under Map'); return out; }), [], `${what} ${at}`);
  await press('Set out across', p); await whole('the trades'); await press('Banker', p); await whole('the names'); await begin(p, 77, 'banker'); await whole('the outfitter'); await outfit(p); await p.evaluate(() => { axle.g.day = 1; axle.g.sky = { ...axle.g.sky, t: 41, kind: 'cloud' }; axle.place(); }); assert.match(await p.textContent('#sign'), /Scorching, overcast/); await whole('the stop'); await press('Choose a way', p); await whole('the ways');
  await onTheTrail(p); await p.evaluate(() => { const { g, G } = axle; g.party[2].name = 'Clementine'; G.sicken(g, g.party[1], 'heatstroke'); axle.place(); }); await whole('the trail'); if (width < 280) assert.deepEqual(await p.evaluate(() => { const [b, s] = [...document.querySelectorAll('.party li')[2].querySelectorAll('b, span')]; return [b.scrollWidth > b.clientWidth, b.getBoundingClientRect().right > s.getBoundingClientRect().left]; }), [false, false]); await press('Wagon', p); await whole('the wagon'); await p.context().close();
}
// The map and the menu stop a camp and the wagon while they are open, and both go on afterwards. So does How it works,
// opened from the menu.
p = await another();
await begin(p, 77, 'banker'); await outfit(p); await quiet(p); await p.evaluate(() => axle.place());
await press('Rest here', p);
await press('6 days', p);
const past = async n => p.waitForFunction(n => axle.g.day === n, n);
await past(1);
await p.click('#b-map'); const inMap = await day(p); await p.waitForTimeout(900); assert.equal(await day(p), inMap, 'the camp went on behind the map'); await press('Close', p);
await past(2);
await p.click('#b-menu'); await press('Close', p);
await past(3);
await p.keyboard.press('m'); await p.waitForSelector('#sheet canvas'); await p.keyboard.press('Escape');
await past(4);
assert.equal(JSON.parse(await keptBy(p, 'save')).day, 4, 'a day in camp was not saved');
await rested(p);
assert.deepEqual([await day(p), await p.locator('#panel button', { hasText: 'Rest here' }).count()], [6, 1], 'a rest did not outlast the map and the menu');
await onTheTrail(p);
await p.evaluate(() => { axle.g.lastEv = 99; }); // nothing happens on the way for a while
await roll(p);
await p.waitForFunction(() => axle.g.day >= 1);
await p.click('#b-menu');
const read = await day(p);
await press('How it works', p);
await p.waitForTimeout(2500);
assert.equal(await day(p), read, 'the wagon went on behind How it works');
await press('Close', p);
await p.waitForFunction(d => axle.g.day > d || axle.g.pend.length, read);
await p.context().close();

// The same crossing open in two windows. The one left behind doesn't write over the other: it says how far that one has
// got, and goes on from there. (It hears of it as it happens, so `deaf` is what it's like when it doesn't: a page the
// phone had put to sleep.)
p = await another();
await onTheTrail(p);
const second = await p.context().newPage(), stillMine = () => keptBy(p, 'save').then(s => JSON.parse(s));
const deaf = q => q.addInitScript(() => addEventListener('storage', e => e.stopImmediatePropagation(), true));
// What one window keeps reaches the other a moment later. Nobody is quicker than that from one window to the next, but a
// test can be, and then the older window rightly thinks that it's the newer.
const reached = async (q, from) => { const s = await keptBy(from, 'save'); await q.waitForFunction(([k, s]) => (localStorage[k] ?? null) === s, [KEPT.save, s]); };
await deaf(second);
await second.goto(base); await goOn(second);
await p.evaluate(() => { Object.assign(axle.g, { day: 80 }); axle.save(); });
await reached(second, p); await roll(second);
await second.waitForSelector('text=went on in another window');
assert.match(await onScreen(second), /It has reached June 20 there/);
assert.equal((await stillMine()).day, 80, 'an older window wrote over the crossing');
await press('Go on from June 20', second);
await second.waitForFunction(() => axle.g?.day === 80);
// The first is the older one now, and it hears of the next day in the other as soon as it is saved.
await second.evaluate(() => { axle.g.day = 81; axle.save(); });
await p.waitForSelector('text=It has reached June 21 there');
await press('Go on from June 21', p);
await p.waitForFunction(() => axle.g?.day === 81);
// Nor does it bring back a crossing that has ended, or put it in the record book.
await p.evaluate(() => { const g = axle.g; g.leg = null; g.at = axle.T.trail.end; axle.G.end(g, true); axle.place(); });
await reached(second, p); await second.evaluate(() => { const g = axle.g; g.leg = null; g.at = axle.T.trail.end; axle.G.end(g, true); axle.save(); });
await second.waitForSelector('text=it has ended there');
assert.equal(await rows(p), 1, 'two windows put one crossing in the record book twice');
await press('Title page', p);
await reached(second, p); await second.reload();
await press('Set out across', second);
await second.evaluate(() => axle.title());
assert.equal(await second.locator('#panel button', { hasText: /Go on from|See how/ }).count(), 0, 'a crossing that was left came back');
await p.context().close();

// A browser that won't keep anything (storage blocked), or has no more room, says so instead of saying it is saved.
for (const [what, init] of [['blocked', () => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError'); } })], ['full', () => { Storage.prototype.setItem = () => { throw new DOMException('no', 'QuotaExceededError'); }; }]]) {
  p = await another({}, {}, init);
  await begin(p, 77, 'banker');
  assert.match(await onScreen(p), /isn’t keeping your crossing/, `storage ${what}: the outfitter did not say so`);
  await p.click('#b-menu');
  assert.match(await p.textContent('#sheet'), /isn’t keeping your crossing. It ends when you close the page/);
  assert.doesNotMatch(await p.textContent('#sheet'), /saved after every day/);
  await press('Leave it here for now', p);
  assert.match(await p.textContent('#sheet'), /this ends it. Press again/);
  assert.ok(await p.evaluate(() => axle.g), 'a crossing that is not kept was left at one press');
  await press('Press again', p);
  assert.equal(await p.evaluate(() => axle.mode), 'title');
  await p.context().close();
}

// A trail opened from a link says at the end how it went against whoever sent it, and still does after a reload. One that
// nobody sent says nothing about it.
p = await another();
await p.goto(base + '#t=' + Buffer.from(JSON.stringify({ s: 77, h: 'inland', g: [], r: [7179, 4, 163] })).toString('base64url')); await p.reload();
await press('Cross the same trail', p); await press('Farmer', p); await press('To the outfitter', p); await p.waitForSelector('text=The outfitter');
const finish = (there, day, more = {}, q = p) => q.evaluate(([there, day, more]) => { const { g, G, T } = axle; Object.assign(g, { day, leg: null, pend: [], at: T.trail.end, over: null }); G.end(g, there); if (g.over.score) Object.assign(g.over.score, more); axle.place(); }, [there, day, more]);
const SENDER = 'Whoever sent you the link to this trail crossed it in 163 days with 4 of 5 left, and scored 7,179. ', LOST = 'Whoever sent you the link to this trail got 95 days along it, and no farther. ', versus = async () => (await onScreen(p)).match(/Whoever.*?\. .*?\./)?.[0];
await finish(true, 147, { total: 3202 }); assert.equal(await versus(), `${SENDER}You were 16 days quicker and 3,977 points behind.`);
await p.reload(); await goOn(p); assert.equal(await versus(), `${SENDER}You were 16 days quicker and 3,977 points behind.`, 'a reload forgot who sent the trail');
for (const [sent, there, day, total, says] of [[[7179, 4, 163], true, 164, 7180, `${SENDER}You were 1 day slower and 1 point ahead.`], [[7179, 4, 163], true, 163, 7179, `${SENDER}You took just as long and scored just the same.`], [[7179, 4, 163], true, 163, 7000, `${SENDER}You took just as long and were 179 points behind.`], [[7179, 4, 163], true, 160, 7179, `${SENDER}You were 3 days quicker and scored just the same.`], [[7179, 4, 163], false, 95, 0, `${SENDER}You got 95 days along it.`],
  [[0, 0, 95], true, 170, 900, `${LOST}You got all the way.`], [[0, 0, 95], false, 107, 0, `${LOST}You lasted 12 days longer.`], [[0, 0, 95], false, 94, 0, `${LOST}You lasted 1 day less.`], [[0, 0, 95], false, 95, 0, `${LOST}You lasted just as long.`]]) {
  await p.evaluate(how => { axle.g.sent = { by: '', how, way: null }; }, sent); await finish(there, day, { total }); assert.equal(await versus(), says); }
await finish(true, 147); await press('Cross this country again', p); await press('Banker', p); await press('To the outfitter', p); await p.waitForFunction(() => axle.g && axle.mode === 'shop');
await finish(true, 150); assert.match(await versus(), /^Whoever sent you the link/, 'crossing it again forgot who sent it');
await press('Title page', p); await begin(p, 77, 'banker'); for (const there of [true, false]) { await finish(there, 150); assert.equal(await versus(), undefined, 'a trail nobody sent said that somebody did'); }
await p.context().close();

// Racing the wagon that sent the trail. The link says who they were and which stops they made on which day, so a stop you both
// make says when they came through, and at the end their way is on the map, under yours. You set out with the luck they had.
// Goes west by the game's own days, always by way `pick`, to the sea or until so many stops are behind them.
const goWest = (q, pick, until = 99) => q.evaluate(([pick, until]) => { const { g, G, T } = axle; axle.pause(); while (!g.over && (g.leg || g.been.length < until)) { if (g.pend.length) { const e = g.pend.shift(); if (e.id === 'river') G.crossed(g, e.d.k); continue; } Object.assign(g, { oxen: 8, food: 1500, halt: 0, rest: null }); g.party.forEach(q => { q.hp = 90; q.ail = null; }); if (g.leg) G.tick(g); else G.setOut(g, G.waysOn(g.at, g.been).at(pick).to); } g.pend = []; axle.save(); axle.place(); }, [pick, until]);
const noClipboard = () => { for (const k of ['clipboard', 'share']) Object.defineProperty(navigator, k, { value: undefined }); }, linkFrom = async q => { await press('Send somebody this trail', q); const l = await q.inputValue('#sheet input'); await press('Close', q); return l; }, inLink = l => JSON.parse(Buffer.from(l.split('#t=')[1], 'base64url')), toLink = o => '#t=' + Buffer.from(JSON.stringify(o)).toString('base64url');
const follow = async (hash, trade = 'Farmer') => { const q = await another({}, {}, () => { for (const k of ['clipboard', 'share']) Object.defineProperty(navigator, k, { value: undefined }); const C = CanvasRenderingContext2D.prototype, { beginPath, lineTo, stroke } = C; let n = 0; window.inked = 0; C.beginPath = function () { n = 1; return beginPath.call(this); }; C.lineTo = function (...a) { n++; return lineTo.apply(this, a); }; C.stroke = function (...a) { if (this.strokeStyle === '#3a3128' && this.lineWidth.toFixed(1) === '4.8') window.inked = n; return stroke.apply(this, a); }; }); await q.goto(base + '?sent' + hash); await q.waitForFunction(() => window.axle); const said = await onScreen(q); await press('Cross the same trail', q); await press(trade, q); await press('To the outfitter', q); await q.waitForFunction(() => axle.g && axle.mode === 'shop'); return [q, said]; };
const onMap = async q => { await q.evaluate(() => { window.inked = 0; }); await q.click('#b-map'); const at = [await q.evaluate(() => inked), await q.locator('#sheet').innerText(), await q.locator('#sheet canvas').getAttribute('aria-label')]; await press('Close', q); await q.waitForFunction(() => !history.state?.sheet); return at; }; // closed when Back is done too, or it would take away a link opened right after
p = await another({}, {}, noClipboard); await begin(p, 77, 'banker', { shape: 'inland', names: ['Moss', 'Burl', 'Clem', 'Dot', 'Ezra'] }); const luck = await p.evaluate(() => axle.g.rs); await goWest(p, 0);
{ assert.match(await p.locator('#panel button', { hasText: 'Send somebody' }).textContent(), /They race Moss’s wagon$/); const l = await linkFrom(p), o = inLink(l), theirs = await p.evaluate(() => [axle.g.path.length, axle.g.been.slice(1).concat(axle.g.at), axle.g.day]); assert.ok(l.length < 480, `the link is ${l.length} characters`); assert.deepEqual([o.f, o.o, o.w.map(q => q[0]), o.w.at(-1)[1]], ['Moss', 90, theirs[1], theirs[2]]);
  let [q, said] = await follow(l.slice(l.indexOf('#'))); assert.match(said, /^Moss’s wagon crossed this trail in \d+ days with 5 of 5 left, and scored [\d,]+\.Cross the same trailWith the luck they had/); assert.equal(await q.evaluate(() => axle.g.rs), luck, 'the two set out with different luck');
  await q.evaluate(() => { axle.g.doy -= 10; }); await goWest(q, 0, 1); let line = await q.textContent('#panel p.line'); assert.match(line, /^Moss’s wagon won’t get here until April \d+\. You’re \S+ days ahead\.$/); await q.waitForFunction(t => document.querySelector('#live').textContent.includes(t), line);
  await q.evaluate(() => { axle.g.doy += 30; axle.save(); }); await q.reload(); await goOn(q); assert.match(await q.textContent('#panel p.line'), /^Moss’s wagon came through here on April \d+, \S+ days ahead of you\.$/, 'a reload forgot the race'); await fits('a stop with a race on', q);
  let [ink, words, label] = await onMap(q); assert.equal(ink, 0, 'their way was on the map before the end'); assert.doesNotMatch(words + label, /Moss/);
  await goWest(q, -1, 2); assert.equal(await q.evaluate(() => { const { g } = axle; return g.sent.way.some(([k]) => k === g.at); }), await q.locator('#panel p.line').count() > 0, 'the line is at a stop they didn’t make, or isn’t at one they did');
  await goWest(q, -1); [ink, words, label] = await onMap(q); assert.equal(ink, theirs[0], 'their way isn’t on the map, or not all of it'); assert.match(words, /Your way is in red\. Moss’s is in dark ink\./); assert.match(label, /Moss’s wagon came through .* and Redmoor\./); assert.match(await onScreen(q), /Moss’s wagon, which sent you this trail, crossed it in \d+ days with 5 of 5 left, and scored [\d,]+\. You were/);
  // Crossed again, it is the same race with the same luck. Sent on, it is your own wagon that they race.
  assert.equal(inLink(await linkFrom(q)).l, o.l); await press('Cross this country again', q); await press('Banker', q); await press('To the outfitter', q); await q.waitForFunction(() => axle.g && axle.mode === 'shop'); assert.deepEqual(await q.evaluate(() => [axle.g.rs, axle.g.sent.by]), [luck, 'Moss']); await q.context().close();
  // What a link says of somebody can be anything. A name is one line of text, no longer than a name, and a way that isn't one is no way: no line on the map, and nothing at a stop.
  [q] = await follow(toLink({ ...o, w: [[9999, 3], ...o.w] })); assert.equal(await q.evaluate(way => { const { g, G } = axle; return way.map(([k]) => G.met({ ...g, at: k })).join(''); }, o.w), ''); await finish(true, 150, {}, q); [ink, words] = await onMap(q); assert.equal(ink, 0); assert.doesNotMatch(words, /dark ink/);
  for (const [what, more, by = 'Moss', way = false] of [['a name that tries to be HTML', { f: '<img src=x onerror=alert(1)>' }, '<img src=x onerr', true], ['a long one on several lines', { f: `  Mo\u202e\n\n\tss ${'x'.repeat(5000)}` }, 'Mo ss xxxxxxxxxx', true], ['no name', { f: { a: 1 } }, '', true], ['stops the wrong way round', { w: o.w.map(([, d], k) => [o.w.at(-1 - k)[0], d]) }], ['days that run backward', { w: o.w.map(([k], n) => [k, 100 - n]) }], ['a day after the last', { w: o.w.map(([k], n) => [k, 9000 + n]) }], ['a way that stops short of the sea', { w: o.w.slice(0, 3) }], ['far too many stops', { w: Array.from({ length: 5000 }, () => o.w[0]) }], ['a way of another kind', { w: { length: 1 }, e: 'x' }], ['no date', { o: 'May' }]]) {
    await q.evaluate(hash => { axle.title(); location.hash = hash; }, toLink({ ...o, ...more })); await q.waitForSelector('text=Cross the same trail'); assert.ok((await onScreen(q)).startsWith(`${by ? `${by}’s wagon` : 'Somebody'} crossed this trail in `), what); await fits(what, q); assert.equal(await q.locator('#panel img').count(), 0);
    await press('Cross the same trail', q); await press('Farmer', q); await press('To the outfitter', q); await q.waitForFunction(() => axle.g && axle.mode === 'shop'); assert.deepEqual(await q.evaluate(() => [axle.g.sent.by, !!axle.g.sent.way]), [by, way], what);
    if (way) { await goWest(q, 0, 1); assert.ok((await q.textContent('#panel p.line')).startsWith(`${by || 'Somebody'}’s wagon `), what); await fits(what, q); assert.equal(await q.locator('#panel img').count(), 0); } }
  await q.context().close(); }
// If your own way can't be drawn again from its stops, the link goes without it. And one that was lost goes as far as it got.
await p.evaluate(() => { axle.g.path.splice(40, 1); axle.ending(); }); { const o = inLink(await linkFrom(p)); assert.deepEqual([o.f, o.w, o.o, o.e], ['Moss', undefined, undefined, undefined], 'a way that would be drawn wrong was sent'); }
await begin(p, 77, 'banker', { shape: 'inland' }); await goWest(p, 0, 2); await p.evaluate(() => { const { g, G } = axle; G.setOut(g, G.waysOn(g.at, g.been)[0].to); g.leg.over = G.legOf(g).crossings.map(r => r.k); while (g.leg.k < 6) { g.pend = []; g.oxen = 8; G.tick(g); } g.party.forEach(q => G.die(g, q, 'cholera')); g.graves.forEach(q => { q.done = 1; }); g.pend = []; G.end(g, false); axle.place(); });
{ const o = inLink(await linkFrom(p)), got = await p.evaluate(() => [axle.g.path.length, axle.g.leg.to, axle.g.leg.k]); assert.deepEqual([o.w.length, o.e], [2, got.slice(1)]); const [q, said] = await follow(toLink(o)); assert.match(said, /^Ada’s wagon got \d+ days along this trail, and no farther\. They left 5 graves beside it\./); await finish(false, 40, {}, q); assert.equal((await onMap(q))[0], got[0]); await q.context().close(); }
await p.context().close();

// The ending says where the score comes in the record book and who is just ahead of it, or that it isn't in what the book shows.
p = await another(); await begin(p, 77, 'banker'); await outfit(p);
const MINE = (score, more = {}) => ({ n: 'Ada', score, to: 'Thjamhavn', alive: 5, days: 150, ...more }), APE = 'First in the record book, ahead of Cornelius Ape.';
for (const [had, total, says, daily = null] of [[[], 7651, APE], [[], 5000, 'Third in the record book, behind Prudence Voss.'], [[], 100, 'Sixth in the record book, behind A Mr. Pell.'], [[MINE(9000)], 8000, 'Second in the record book, behind another of yours.'],
  [Array.from({ length: 13 }, (_, k) => MINE(9000 + k)), 8000, 'Fourteenth in the record book, behind another of yours.'], [Array.from({ length: 14 }, (_, k) => MINE(9000 + k)), 8000, 'The record book only shows the best 14, and this isn’t one.'],
  [[MINE(100, { daily: '2026-12-24' })], 8000, `${APE} Your best on this trail.`, '2026-12-24'], [[MINE(8001, { daily: '2026-12-24' })], 8000, 'Second in the record book, behind another of yours.', '2026-12-24']]) {
  await p.evaluate(([k, had, daily]) => { localStorage[k] = JSON.stringify(had); Object.assign(axle.g, { daily, booked: 0 }); }, [KEPT.record, had, daily]); await finish(true, 150, { total });
  assert.equal(await p.textContent('.score .dim'), says); assert.equal(await rows(p), had.length + 1, 'the score isn’t in the record book'); }
await p.context().close();

// The ending counts the days, the miles and the rivers, and what became of somebody remembers what happened to them, also after a reload.
p = await another(); await begin(p, 77, 'banker'); await outfit(p); await p.evaluate(() => { const { g, G } = axle; g.party.forEach((q, k) => { q.alive = k === 1; }); g.pend = []; G.push(g, 'honey', {}); G.answer(g, 0); g.party.forEach(q => { q.alive = true; }); });
for (const [rivers, odo, says] of [[14, 2016, '163 days, 2,016 miles and 14 rivers'], [1, 1, '163 days, 1 mile and 1 river'], [0, 1850, '163 days and 1,850 miles']]) { await p.evaluate(([rivers, odo]) => { axle.g.odo = odo; axle.g.stats.rivers = rivers; }, [rivers, odo]); await finish(true, 163); assert.ok((await p.textContent('#panel')).includes(`, after ${says}. It looks`), says); }
await p.evaluate(() => axle.save()); await p.reload(); await goOn(p); assert.equal(await p.locator('#panel p', { hasText: 'bees' }).textContent(), 'Burl still doesn’t keep bees.');
await p.context().close();

// The record book has the trail number on each crossing of yours, and below the scores the ones that nobody finished, the last
// first. A tap on any of them sets out across that country again, with the same warning as any new crossing.
p = await another({ record: [{ n: 'Ottoline', score: 6000, to: 'Thjamhavn', alive: 5, days: 150, seed: 77, shape: 'continent' }, MINE(5000)], lost: [{ n: 'Nobody' }, null, 7] });
const inBook = async () => { await p.evaluate(() => axle.title()); await press('Record book', p); return p.locator('#sheet tr').allTextContents(); }, country = () => p.evaluate(() => { const { g, G, T } = axle; return [g.seed, g.shape, G.numberOf(g), T.trail.miles]; });
{ let on = await inBook(); assert.deepEqual(on.slice(1, 4), ['OttolineThjamhavn, 5 of 5, 150 days, trail 776,000', 'Prudence Voss5,920', 'AdaThjamhavn, 5 of 5, 150 days5,000']); assert.equal(on.length, 7, 'a row that can’t be read is in the book'); assert.match(await p.textContent('#sheet .in'), /1,200$/, 'there is something below the scores with nothing lost'); await press('Close', p);
  await begin(p, 901, 'banker', { shape: 'twin', number: 4021377 }); await outfit(p); const there = await country(), far = await p.evaluate(() => { const { g, G } = axle; G.setOut(g, G.waysOn(g.at, g.been)[0].to); while (g.leg && G.west(g) < 60) { g.pend = []; g.oxen = 6; G.tick(g, {}); } g.pend = []; g.party.forEach(q => { q.hp = 90; }); axle.pause(); axle.save(); return Math.round(G.west(g)); });
  assert.equal(await keptBy(p, 'lost').then(b => JSON.parse(b).length), 3, 'a crossing under way is already lost');
  // Giving one up isn't losing it, and until then the book gives the same warning.
  await inBook(); await press('Ottoline', p); assert.match(await onScreen(p), /What did you do before this/i); await press('Farmer', p); assert.match(await onScreen(p), /Ada’s party is on day \d+, with five left\. Going to the outfitter ends that crossing\./); assert.equal(await p.locator('input[aria-label="Trail number"]').count(), 0);
  await p.evaluate(() => axle.title()); await goOn(p); await p.evaluate(() => { const { g, G } = axle; axle.pause(); g.party.forEach(q => G.die(g, q, 'typhoid')); g.graves.forEach(q => { q.done = 1; }); g.pend = []; G.end(g, false); axle.save(); axle.place(); }); assert.match(await onScreen(p), /Nobody got there/i);
  await p.reload(); await goOn(p); on = await inBook(); assert.deepEqual(on.slice(7), [`AdaNobody arrived, ${far} miles, trail 4021377`], 'a lost crossing is missing, or there twice'); assert.equal(on.length, 8); assert.equal(await rows(p), 2, 'a lost crossing has a score'); await fits('the record book', p);
  await press(`Nobody arrived, ${far}`, p); await press('Banker', p); assert.doesNotMatch(await onScreen(p), /ends that crossing/); await press('To the outfitter', p); await p.waitForFunction(() => axle.g && axle.mode === 'shop'); assert.deepEqual(await country(), there, 'the book went to another country');
  // It keeps the last ten.
  for (let k = 0; k < 11; k++) await p.evaluate(k => { const { g, G } = axle; Object.assign(g, { over: null, booked: 0, number: 100 + k }); G.end(g, false); axle.save(); }, k);
  on = await inBook(); assert.deepEqual(on.slice(7).map(t => +t.match(/\d+$/)[0]), [110, 109, 108, 107, 106, 105, 104, 103, 102, 101]); }
await p.context().close();

// A way that passes a grave you were sent, or one of your own, says so until it has been found, and a way that doesn't is
// silent. It doesn't say whose it is or what is on it.
p = await another(); await begin(p, 77, 'banker'); await outfit(p);
await p.evaluate(() => { const { g, G, T } = axle; g.been = [g.at]; g.at = T.stops.findIndex((s, k) => k !== T.trail.start && T.trail.rem[T.stopCell(k)] < Infinity && G.waysOn(k, g.been).length === 3); });
const boardLines = marks => p.evaluate(marks => { const { g, G } = axle, w = G.waysOn(g.at, g.been), at = w[1].cells.find((c, k) => k && !w.some((l, n) => n !== 1 && G.boardsOn({ marks: [{ c }] }, l).length)); g.marks = marks.map(m => ({ n: 'Moss', e: 'Told us', c: at, ...m })); axle.place(); [...document.querySelectorAll('#panel button')].find(b => b.textContent.startsWith('Choose the way on')).click(); return [...document.querySelectorAll('.ways button')].map(b => /[^.]*graves? this way.*/.exec([...b.querySelectorAll('span span')].at(-1).textContent)?.[0] ?? (/grave|board|Moss|Told/.test(b.textContent) ? b.textContent : '')); }, marks);
for (const [marks, says] of [[[{ sent: 1 }], 'Somebody you know left a grave this way'], [[{ sent: 1 }, { sent: 1 }], 'Somebody you know left graves this way'], [[{ mine: 1 }], 'You left a grave this way'], [[{ mine: 1 }, { sent: 1 }], 'You left a grave this way, and so did somebody you know'], [[{}], ''], [[{ sent: 1, found: true }], ''], [[], '']]) {
  const said = await boardLines(marks); assert.ok(said.length > 1); assert.deepEqual(said, said.map((_, k) => k === 1 ? says : ''), JSON.stringify(marks)); }
await boardLines([{ mine: 1 }, { sent: 1 }]); for (const width of [320, 390]) { await p.setViewportSize({ width, height: 844 }); await fits('a way with a board on it', p); }
await p.context().close();

// Boards that came with a trail are kept with your own, as sent. They are there again when its number is typed, once each,
// and never in place of one of yours, or called yours. A link you send has only your own.
const SENT = [['Moss', 60000, 'Told us not to go that way'], ['Junia', 61000, '']], linkTo = (g, more = {}) => base + '#t=' + Buffer.from(JSON.stringify({ s: 77, h: 'continent', g, r: [7179, 4, 163], ...more })).toString('base64url');
const cross = async (q, how) => { await q.waitForSelector(`#panel button:has-text("${how}")`); await press(how, q); await press('Farmer', q); if (how === 'Set out across') await q.fill('input[type=number]', '77'); await press('To the outfitter', q); await q.waitForFunction(() => axle.g && axle.mode === 'shop'); };
const theirs = q => q.evaluate(() => axle.g.marks.filter(m => m.sent).map(m => [m.n, m.c, m.e])), ours = q => q.evaluate(() => axle.g.marks.filter(m => m.mine).map(m => m.n)), store = async q => JSON.parse(await keptBy(q, 'graves') || '{}'), once = (a, b, why) => assert.deepEqual(a.map(String).sort(), b.map(String).sort(), why);
p = await another(); await p.context().grantPermissions(['clipboard-read', 'clipboard-write']); await p.goto(linkTo(SENT)); await p.reload();
await cross(p, 'Cross the same trail'); once(await theirs(p), SENT); await finish(true, 150);
assert.equal(await p.locator('text=Your graves are still there').count(), 0, 'somebody else’s boards were called yours');
await cross(p, 'Cross this country again'); once(await theirs(p), SENT, 'crossing it again lost their boards, or has them twice'); await finish(true, 150); await press('Title page', p);
await cross(p, 'Set out across'); once(await theirs(p), SENT, 'their boards are not there when the number is typed, or are there twice'); assert.deepEqual(await ours(p), []);
await p.evaluate(() => { const { g, G } = axle; G.setOut(g, G.waysOn(g.at, g.been)[0].to); G.die(g, g.party[1], 'typhoid'); axle.pause(); axle.place(); }); await p.waitForTimeout(300); await press('Bury them', p); const burl = await p.evaluate(() => { axle.pause(); return [axle.g.party[1].name]; });
await finish(true, 150); assert.equal(await p.locator('text=Your graves are still there').count(), 1); await press('Send somebody this trail', p); await p.waitForSelector('text=Link copied');
const passedOn = await p.evaluate(() => navigator.clipboard.readText()); assert.deepEqual(JSON.parse(Buffer.from(passedOn.split('#t=')[1], 'base64url')).g.map(q => q[0]), burl, 'a link passed on somebody else’s boards');
await press('Title page', p); await p.goto(base + '?' + passedOn.slice(passedOn.indexOf('#'))); await cross(p, 'Cross the same trail'); once(await ours(p), burl, 'your own link turned your board into somebody else’s'); once(await theirs(p), SENT);
await p.context().close();
// With no room left, theirs give way: the twelve in this country, or the forty countries.
const own = n => Array.from({ length: n }, (_, k) => ({ n: `Own ${k}`, e: '', c: 5000 + k * 900 }));
for (const [kept, left] of [[{ '77continent': own(11) }, ['Junia', ...own(11).map(m => m.n)]], [{ '77continent': own(12) }, own(12).map(m => m.n)], [Object.fromEntries(Array.from({ length: 40 }, (_, k) => [`${k + 1}continent`, own(1)])), undefined]]) {
  p = await another({ graves: kept }); await p.goto(linkTo(SENT)); await p.reload(); await cross(p, 'Cross the same trail'); once(await theirs(p), SENT, 'a board had to be kept to be on the trail');
  const now = await store(p); assert.deepEqual(now['77continent']?.map(m => m.n), left); for (const k in kept) assert.deepEqual(now[k].filter(m => !m.sent), kept[k], 'a board that was sent pushed out one of yours'); assert.ok(Object.keys(now).length <= 40);
  await p.context().close();
}
// Your own board, in a country that makes 41, takes the place of a country with only sent ones in it, though it isn't the oldest.
p = await another({ graves: Object.fromEntries(Array.from({ length: 40 }, (_, k) => [`${k + 1}continent`, own(1).map(m => k === 20 ? { ...m, sent: 1 } : m)])) }); await onTheTrail(p);
await p.evaluate(() => { axle.G.die(axle.g, axle.g.party[1], 'typhoid'); axle.pause(); axle.place(); }); await p.waitForTimeout(300); await press('Bury them', p);
{ const now = await store(p); assert.deepEqual([Object.keys(now).length, '1continent' in now, '21continent' in now, now['77continent'].map(m => m.n)], [40, true, false, ['Burl']]); }
await p.context().close();

// Under the map at the end, and only then, is the way to the same country in Terra Incognita, which takes numbers up to 999,999.
p = await another(); const atlas = async () => { await p.locator('#b-map').click(); const a = p.locator('#sheet a'), there = await a.count() ? [await a.textContent(), ...await a.evaluate(a => [a.href, a.target, a.rel])] : null; await press('Close', p); return there; };
for (const [seed, shape, there] of [[77, 'inland', 1], [901, 'twin', 1], [1000003, 'continent', 0]]) {
  await begin(p, seed, 'banker', { shape }); await outfit(p); const grown = await p.evaluate(() => [axle.g.seed, axle.g.shape]); assert.equal(grown[0] > 999999, !there);
  assert.equal(await atlas(), null, 'the whole map was a tap away during a crossing'); await p.evaluate(() => { const { g, G } = axle; G.setOut(g, G.waysOn(g.at, g.been)[0].to); axle.place(); }); assert.equal(await atlas(), null);
  for (const arrived of [true, false]) { await finish(arrived, 150); assert.deepEqual(await atlas(), there ? ['Read about this country in Terra Incognita', `https://terra-incognita.junkdrawer.works/#seed=${grown[0]}&shape=${grown[1]}`, '_blank', 'noopener'] : null); }
}
await p.context().close();

// Setting out while a crossing is under way says whose it is, how far they have got and that this ends it: on the screen as
// it opens, not dim, and read aloud, whichever trail was chosen.
p = await another({}, { viewport: { width: 360, height: 640 } }); await onTheTrail(p); const warned = async (how, says) => {
  await p.evaluate(() => { axle.pause(); axle.save(); axle.title(); }); await press(how, p); await press('Farmer', p); const line = p.locator('#panel p', { hasText: 'ends that crossing' }), foot = await p.locator('#panel .acts').boundingBox();
  assert.equal(await line.textContent(), says); const b = await line.boundingBox(); assert.ok(b.y > 0 && b.y + b.height <= foot.y, 'the warning is off the screen'); assert.equal(await line.evaluate(e => getComputedStyle(e).color), 'rgb(251, 241, 218)', 'the warning is dim'); await p.waitForFunction(says => document.querySelector('#live').textContent.includes(says), says); };
await p.evaluate(() => { axle.g.day = 95; }); await warned('Set out across', 'Ada’s party is on day 95, with five left. Going to the outfitter ends that crossing.');
await p.evaluate(() => axle.title()); await goOn(p); await p.evaluate(() => { for (const k of [1, 2, 3, 4]) axle.g.party[k].alive = false; }); await warned('Set out across', 'Ada’s party is on day 95, with one left. Going to the outfitter ends that crossing.');
await p.goto(linkTo(SENT)); await p.reload(); await press('Cross the same trail', p); await press('Farmer', p); assert.match(await onScreen(p), /Ada’s party is on day 95, with one left\. Going/);
await begin(p, 77, 'banker'); await warned('Set out across', 'Ada’s party hasn’t left yet. Going to the outfitter ends that crossing.');
await p.context().close();

// Today's trail has a place of its own, one for each day. It and any other crossing are both kept, whichever is begun, finished or
// given up, and one from an earlier day stays on the title page until it is done with. `late` is how many days on from December 24 it is.
p = await another({}, {}, () => { const Then = Date; window.Date = class extends Then { constructor(...a) { a.length ? super(...a) : super(new Then(2026, 11, 24 + Number(localStorage.late || 0), 12).getTime()); } }; });
{ const late = (n, q = p) => q.evaluate(n => { localStorage.late = n; axle.title(); }, n), offers = async (q = p) => (await q.locator('#panel .opts button').allTextContents()), first = (q = p) => q.locator('#panel .go').allTextContents(), at = d => `broken-axle.today.${d}`;
  const there = (q = p) => q.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter(k => /\.v1$|\.today\./.test(k)).sort().map(k => [k.slice(12), JSON.parse(localStorage[k]).day]))), reach = (day, q = p) => q.evaluate(day => { axle.g.day = day; axle.save(); }, day), leaveIt = (q = p) => q.evaluate(() => { axle.pause(); axle.title(); });
  const setOut = async (how, warns, q = p) => { await press(how, q); await press('Farmer', q); assert.equal(/ends that crossing/.test(await q.innerText('#panel')), warns, `${how}: warned wrongly`); await press('To the outfitter', q); await q.waitForFunction(() => axle.g && axle.mode === 'shop'); }, open = async (how, q = p) => { await press(how, q); await q.waitForFunction(() => axle.g); return q.evaluate(() => [axle.g.daily, axle.g.day]); };
  const arrive = (q = p) => q.evaluate(() => { const g = axle.g; g.leg = null; g.pend = []; g.at = axle.T.trail.end; g.path.push(axle.T.stopCell(g.at)); axle.G.end(g, true); axle.place(); });
  assert.deepEqual(await offers(), ['Set out across new country', 'Today’s trailThe same country for everyone']);
  await setOut('Set out across', false); await reach(12); await leaveIt(); await setOut('Today’s trail', false); assert.deepEqual(await there(), { 'today.2026-12-24': 0, v1: 12 }, 'starting Today’s trail ended the other crossing'); await reach(40); await leaveIt();
  const both = ['Go on from April 135 travelers left, day 12', 'Set out across new country', 'Go on with today’s trail, day 405 travelers left']; assert.deepEqual(await offers(), both); assert.deepEqual(await first(), [both[0]]); await fits('a title page with two crossings on it', p);
  await p.reload(); assert.deepEqual(await offers(), both); assert.deepEqual(await open(/^Go on with today/), ['2026-12-24', 40]); await p.reload(); assert.deepEqual(await open(/^Go on from/), [null, 12]);
  // Given up, one leaves the other. A new crossing warns only of the one whose place it takes.
  await p.click('#b-menu'); await press('Give up this crossing', p); await p.waitForTimeout(400); await press('Press again', p); assert.deepEqual(await offers(), both.slice(1)); assert.deepEqual(await first(), [both[2]]);
  await setOut('Set out across', false); await reach(3); await leaveIt(); await setOut('Set out across', true); await reach(5); await leaveIt(); assert.deepEqual(await there(), { 'today.2026-12-24': 40, v1: 5 });
  // Midnight: today's is another trail. Yesterday's goes on in its own place, also when it was open as the day turned.
  await open(/^Go on with today/); await p.evaluate(() => { localStorage.late = 1; }); await reach(41); await p.reload(); assert.deepEqual(await offers(), ['Go on from April 65 travelers left, day 5', 'Set out across new country', 'Today’s trailThe same country for everyone', 'Go on with the trail for December 24, day 415 travelers left']);
  await setOut('Today’s trail', false); await reach(7); await leaveIt(); assert.deepEqual(await there(), { 'today.2026-12-24': 41, 'today.2026-12-25': 7, v1: 5 }, 'today’s trail took the place of yesterday’s'); assert.deepEqual((await offers()).slice(2), ['Go on with today’s trail, day 75 travelers left', 'Go on with the trail for December 24, day 415 travelers left']); await fits('a title page with three crossings on it', p);
  await late(10); assert.deepEqual((await offers()).slice(2), ['Today’s trailThe same country for everyone', 'Go on with the trail for December 25, 2026, day 75 travelers left', 'Go on with the trail for December 24, 2026, day 415 travelers left']); await late(1);
  // Finished, it is in the record book once, however often the page opens on its ending, and it stays until it is left.
  await open(/December 24/); await arrive(); assert.equal(await rows(p), 1); await p.reload(); assert.equal((await offers())[3], 'See how the trail for December 24 ended5 of 5 arrived, day 41'); await open(/December 24 ended/); await p.reload(); await open(/December 24 ended/); assert.deepEqual(JSON.parse(await keptBy(p, 'record')).map(r => r.daily), ['2026-12-24']);
  // Crossed again once its day is over, it's a crossing like any other.
  await setOut('Cross this country again', true); assert.deepEqual(await p.evaluate(() => axle.g.daily ?? null), null); assert.deepEqual(await there(), { 'today.2026-12-25': 7, v1: 0 }); await leaveIt();
  await open(/today/); await arrive(); await leaveIt(); assert.equal((await offers())[2], 'See how today’s trail ended5 of 5 arrived, day 7'); await open(/today’s trail ended/); await press('Title page', p); assert.match((await offers())[2], /^Today’s trailYour best: [\d,]+$/); assert.equal(await rows(p), 2); assert.deepEqual(await there(), { v1: 0 });
  // Two windows. Each can have its own crossing open, and neither stops the other. With the same one open, the older says so and goes on from where the newer is.
  const q = await p.context().newPage(), day = async q => q.evaluate(() => axle.g && axle.g.day); await q.goto(base); await open(/^Go on from/, q); await setOut('Today’s trail', false); await reach(20); await reach(6, q); await p.waitForTimeout(200); assert.deepEqual([await day(p), await day(q), await there()], [20, 6, { 'today.2026-12-25': 20, v1: 6 }]);
  await leaveIt(q); await open(/today/, q); await reach(30, q); await p.waitForSelector('text=went on in another window'); await press(/^Go on from/, p); await p.waitForFunction(() => axle.g?.day === 30); assert.equal(await p.evaluate(() => axle.g.daily), '2026-12-25');
  await arrive(p); await q.waitForSelector('text=it has ended there'); assert.equal(await rows(p), 3); await press('See how it ended', q); await q.waitForFunction(() => axle.g); assert.equal(await rows(q), 3, 'two windows put today’s trail in the record book twice'); await press('Title page', p); await press('Title page', q);
  // A trail begun in another window while this one was asking who's going is said to be there before it is ended.
  await press('Today’s trail', q); await press('Farmer', q); await setOut('Today’s trail', false); await reach(9); await press('To the outfitter', q); assert.match(await q.innerText('#panel'), /party is on day 9, with five left\. Going to the outfitter ends that crossing\./); assert.deepEqual(await there(), { 'today.2026-12-25': 9, v1: 6 }, 'a crossing begun in another window was ended without a word'); await press('To the outfitter', q); await q.waitForFunction(() => axle.g && axle.mode === 'shop'); assert.equal((await there())['today.2026-12-25'], 0); await q.close();
  // What isn't a crossing there is no crossing, and a link can't call another trail Today's.
  await p.evaluate(() => { localStorage['broken-axle.today.2026-12-25'] = '{}'; localStorage['broken-axle.today.2026-02-31'] = localStorage['broken-axle.today.<b>'] = localStorage['broken-axle.v1']; }); await p.reload(); assert.equal((await offers()).length, 3); assert.match((await offers())[2], /^Today’s trailYour best/);
  await p.goto(linkTo([], { d: '2026-12-25' })); await p.reload(); await setOut('Cross the same trail', true); assert.deepEqual(await p.evaluate(() => [axle.g.daily, axle.g.seed]), [null, 77]); }
await p.context().close();

// A result that can't be true is left out of what a link says, and the trail in it still opens.
for (const r of [[1e300, 1e9, 1e12], [-5, -2, -7], [12.5, 2.5, 100.25]]) {
  p = await another();
  await p.goto(base + '#t=' + Buffer.from(JSON.stringify({ s: 77, h: 'inland', g: [], r })).toString('base64url')); await p.reload();
  assert.match(await onScreen(p), /^Somebody sent you a trail\.Cross the same trail/);
  await p.context().close();
}
// A trail number is digits, from 1 to 9,999,999. Anything else is asked for again, and never quietly made into another.
p = await another();
await press('Set out across', p);
await press('Farmer', p);
for (const n of ['1e5', '3.7', '12345678', '0', '-5']) {
  await p.fill('#panel input[type=number]', n);
  await press('To the outfitter', p);
  assert.match(await onScreen(p), /A trail number is a whole number from 1 to 9,999,999/, `${n} was taken for a trail number`);
}
await p.fill('#panel input[type=number]', '77');
await p.keyboard.press('Enter');
await p.waitForFunction(() => axle.mode === 'shop');
assert.equal(await p.evaluate(() => axle.g.seed), 77);
// 110965 has no trail in it, so it takes the next country that has. The number shown at the end is still the one that brings this
// country back, for you and for somebody you send it to: 110966, typed, is a country of another shape.
const over = p => p.evaluate(() => { const g = axle.g; g.leg = null; g.at = axle.T.trail.end; g.path.push(axle.T.stopCell(g.at)); axle.G.end(g, true); axle.ending(); });
const typed = async n => { await p.evaluate(() => axle.title()); await press('Set out across', p); await press('Farmer', p); await p.fill('#panel input[type=number]', n); await press('To the outfitter', p); await p.waitForFunction(() => axle.g && axle.mode === 'shop'); return p.evaluate(() => axle.g.seed + axle.g.shape); };
const moved = await typed('110965'); assert.equal(moved, '110966continent');
await over(p); assert.match(await onScreen(p), /Trail 110965\./, 'the ending shows a number that is another country');
assert.notEqual(await typed('110966'), moved); assert.equal(await typed('110965'), moved);
await p.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined })); await p.evaluate(() => Object.defineProperty(navigator, 'share', { value: undefined }));
await over(p); await press('Send somebody this trail', p); const sent = await p.inputValue('#sheet input'), friend = await another();
await friend.goto(base + sent.slice(sent.indexOf('#'))); await friend.reload(); await press('Cross the same trail', friend); await press('Farmer', friend); await press('To the outfitter', friend); await friend.waitForFunction(() => axle.g && axle.mode === 'shop');
assert.deepEqual(await friend.evaluate(() => [axle.g.seed + axle.g.shape, axle.G.trailName(axle.g)]), [moved, 'Trail 110965'], 'the trail came with another number');
await friend.context().close(); await p.keyboard.press('Escape');
// Today's trail is today's when it's tapped, not when the title page was opened.
await p.evaluate(() => { axle.title(); const Then = Date; window.Date = class extends Then { constructor(...a) { a.length ? super(...a) : super(Then.now() + 864e5); } }; });
const tomorrow = await p.evaluate(() => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-'); });
await press('Today’s trail', p);
await press('Farmer', p);
await press('To the outfitter', p);
await p.waitForFunction(() => axle.mode === 'shop');
assert.equal(await p.evaluate(() => axle.g.daily), tomorrow, 'a title page left open overnight gave yesterday’s trail');
await p.context().close();

// The game as one file (npm run build), in a frame that lets it run scripts and nothing else, as a host for single pages has
// it. It gets to the outfitter without asking for anything but itself, and says that nothing is kept there.
let esbuild = true; try { execSync('npx --yes esbuild@0.25 --version', { stdio: 'ignore', timeout: 60000 }); } catch { esbuild = false; }
if (!esbuild) console.log('NOT TESTED: the game as one file. Building it takes esbuild, and npx couldn’t get it');
else {
  execSync('node scripts/build.mjs', { cwd: root, stdio: 'ignore' }); const file = `${base}dist/broken-axle.html`, asked = [], outer = await byHand(); outer.on('request', r => asked.push(r.url()));
  await outer.setContent(`<iframe sandbox="allow-scripts" src="${file}" style="width: 370px; height: 800px"></iframe>`); const framed = await (await outer.waitForSelector('iframe')).contentFrame(); await framed.waitForFunction(() => window.axle);
  await press('Set out across', framed); await press('Banker', framed); await press('To the outfitter', framed); await framed.waitForSelector('text=The outfitter'); assert.match(await onScreen(framed), /isn’t keeping your crossing/);
  await press('Pack me the usual', framed); await press('Load the wagon', framed); await press('Choose a way', framed); assert.ok(await framed.locator('.ways button').count() > 0); assert.equal(await framed.evaluate(() => [...document.fonts].filter(f => f.status === 'loaded').length > 1), true, 'its fonts aren’t in it');
  assert.deepEqual(asked, [file], 'the game as one file asked for something else'); await outer.context().close();
}

// Installs as an app.
const cdp = await ctx.newCDPSession(page);
await page.goto(base);
assert.deepEqual((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors.map(e => e.errorId).filter(e => e !== 'in-incognito'), []);

// Fits a phone: nothing scrolls sideways.
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'the page scrolls sideways on a phone');

// Works offline once it has been opened. The server goes down as well as the browser: in some Chromium builds the
// browser's offline switch alone doesn't stop the service worker's own requests, and this passed with no copy at all.
await page.waitForFunction(() => navigator.serviceWorker?.controller);
const title = await page.title();
// The page opened from a link with a query string (a shared link's ?fbclid=…) is kept in the copy under its plain
// address: see the release below.
await page.goto(base + '?x=1');
await page.goto(base);
net = 'down';
await ctx.setOffline(true);
await page.reload();
assert.equal(await page.title(), title, 'the page did not open offline');
await page.waitForSelector('text=Set out across');
await ctx.setOffline(false);

// On a connection that's up but not answering, it opens from the copy too, after the worker's few seconds' wait for
// the network: the page and every file it loads (were any of them left waiting on the network, it wouldn't open). How
// quick it is is what's tested here, so these two have ten seconds and must take less.
net = 'stalled';
const t0 = Date.now();
await page.reload({ timeout: 10000 }).catch(() => {});
const took = Date.now() - t0;
assert.ok(took < 8000, `the page took ${took} ms to open on a stalled connection`);
assert.equal(await page.title(), title, 'the page did not open on a stalled connection');
await unstall();

// On a connection that answers for the page but then holds on to the files it loads, it opens too: after the same
// wait, a file the copy has comes from it, and the rest of that page's files come from it straight away.
net = 'files stalled';
const t1 = Date.now();
await page.reload({ timeout: 10000 }).catch(() => {});
const took1 = Date.now() - t1;
assert.ok(took1 < 7000 && await page.evaluate(() => document.readyState) === 'complete', `the page took ${took1} ms to open when the files it loads stalled`);
await unstall();

// But never as a mix of two releases: a page the network has started sending newer files than the copy's (here the
// next release's css, the page itself unchanged), or a page newer than the copy's, waits on for the network.
const waitsForNetwork = async what => {
  await page.reload({ timeout: 5500 }).catch(() => {}); // longer than the worker's own wait, after which it shouldn't have opened
  assert.notEqual(await page.evaluate(() => document.readyState), 'complete', what);
};
release = 'files';
net = 'scripts stalled';
await waitsForNetwork("the copy's scripts opened a page beside the next release's css");
release = false;
await unstall();
await page.waitForFunction(() => document.readyState === 'complete');
release = true;
net = 'files stalled';
await waitsForNetwork("the copy's files opened the next release's page");
await unstall();
await page.waitForFunction(() => document.readyState === 'complete');

// A new release: every file in the new copy comes from the server, though the browser still has its own copies of
// the old ones for ten minutes. (The next release changes index.html, and so FILES in sw.js, as a real one does.)
release = true;
await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
await until(() => page.evaluate(async () => !!(await (await caches.match('index.html'))?.text())?.includes('<!-- the next release -->')),
  "the new release's offline copy kept the old index.html");
// With the network down, the page opens from the new release's copy, not from an old page kept under ?x=1 (which
// would run the old index.html with the new release's files).
net = 'down';
await ctx.setOffline(true);
await page.reload();
assert.equal(await page.evaluate(() => [...document.childNodes].some(n => n.nodeType === Node.COMMENT_NODE && n.data.includes('the next release'))), true,
  'offline after a release, the page opened from an old copy kept under its query string');
assert.deepEqual(await page.evaluate(async () => (await (await caches.open((await caches.keys())[0])).keys()).map(r => r.url).filter(u => u.includes('?'))), [],
  'the copy kept a page under its query string');
await ctx.setOffline(false);
net = 'up';
release = false;

clean();
await browser.close();
server.close();

// sw.js changes whenever a file it keeps does, so a release replaces the whole offline copy at once: FILES in sw.js is
// a fingerprint of every file in SHELL (sha1 of each, in the list's order, an address like './' read as its
// index.html; the first 8 hex of the sha1 of those).
const sw = await readFile(join(root, 'sw.js'), 'utf8');
const shell = [...sw.match(/SHELL = \[([^\]]*)\]/)[1].replace(/\/\/.*/g, '').matchAll(/'([^']*)'/g)].map(m => m[1]);
const all = createHash('sha1');
for (const f of shell) all.update(createHash('sha1').update(await readFile(join(root, f.endsWith('/') ? f + 'index.html' : f))).digest());
const files = all.digest('hex').slice(0, 8);
assert.equal(sw.match(/const FILES = '([0-9a-f]*)'/)?.[1], files, `a file sw.js keeps for offline has changed: set FILES in sw.js to '${files}'`);
console.log('all good');
