// Builds the game as one file, for the Artifact viewer:  node scripts/build.mjs  (fetches esbuild with npx)
// The result is dist/broken-axle.html, a whole page with nothing beside it. The site itself needs no build.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = new URL('..', import.meta.url), read = p => readFile(new URL(p, root), 'utf8');
const dataUri = async (path, type) => `data:${type};base64,${(await readFile(new URL(path, root))).toString('base64')}`;
let css = await read('css/app.css');
for (const [, file] of css.matchAll(/url\(\.\.\/(fonts\/[^)]+\.woff2)\)/g)) css = css.replace(`url(../${file})`, `url(${await dataUri(file, 'font/woff2')})`);
// There's no sw.js beside a single file, so asking for one comes out.
let js = execFileSync('npx', ['--yes', 'esbuild@0.25', 'js/main.js', '--bundle', '--format=esm', '--charset=utf8'], { cwd: fileURLToPath(root), maxBuffer: 1 << 26 }).toString();
const SW = /if \("serviceWorker" in navigator[^;]*?navigator\.serviceWorker\.register\("sw\.js"\)\.catch\(\(\) => \{\s*\}\)\);/;
if (!SW.test(js)) throw new Error('scripts/build.mjs: the service worker registration in js/main.js has moved; update SW to match it');
js = js.replace(SW, '').replace(/<\/script/gi, '<\\/script');
const icon = await dataUri('icon.svg', 'image/svg+xml');
const ABOUT = 'A wagon-trail game in the style of The Oregon Trail. Lead five people and an ox wagon about 2,000 miles west across a country that is grown new each time: choose a route at each stop, buy supplies, ford rivers, hunt, rest, and deal with broken axles, bears and dysentery. Drawn as a flat 1930s park poster that scrolls as the wagon moves, with a map that fills in as you go.';
const html = (await read('index.html'))
  .replace('</title>\n', () => `</title>\n  <meta name="claude:search" content="${ABOUT}">\n`)
  .replace(/ *<link rel="(manifest|apple-touch-icon|preload)"[^>]*>\n/g, '')
  .replace('href="icon.svg"', () => `href="${icon}"`)
  .replace('<link rel="stylesheet" href="css/app.css">', () => `<style>\n${css}</style>`)
  .replace('<script type="module" src="js/main.js"></script>', () => `<script type="module">\n${js}</script>`);
await mkdir(new URL('dist/', root), { recursive: true });
await writeFile(new URL('dist/broken-axle.html', root), html);
console.log(`dist/broken-axle.html  ${(html.length / 1024).toFixed(0)} KB`);
