# Broken Axle

**Play it: [broken-axle.junkdrawer.works](https://broken-axle.junkdrawer.works/)**

**Take five people and a wagon 2,000 miles west, across a country that isn't on any map.** It's the old school-computer wagon trail, but the land is grown from scratch each time. The rivers, passes, deserts and towns are really there on the map, and you choose your way between them. Buy too little food, ford too deep a river or reach the mountains in November, and somebody gets a board beside the trail with whatever you write on it.

<p align="center">
  <img src="docs/phone-trail.png" alt="The wagon on the move, with how far to the next stop, how each of the five travelers is doing and what's in the wagon" width="200">
  &nbsp;
  <img src="docs/phone-ways.png" alt="A mostly blank map with three numbered ways west, and what each one means: miles, how far there is to go after it, days, rivers, height and borders" width="200">
  &nbsp;
  <img src="docs/phone-river.png" alt="A river three and a half feet deep, with the choice to ford it, float the wagon, look for a better place or wait" width="200">
  &nbsp;
  <img src="docs/phone-grave.png" alt="A board beside the trail: Peg Larkin. Mended four axles. Not the fifth." width="200">
</p>

## How it plays

- **Set out.** Pick a trade (a banker has money, a farmer has very little and scores three times as much), name five people, choose a month and buy what you can.
- **Choose your way.** Each stop offers up to three ways on. The map is blank until you've been somewhere or been told about it. What it shows is real: a way that crosses three rivers has three rivers to cross.
- **Keep them alive.** Set the pace and the meals, rest when they're worn down, hunt when the food runs low, trade at a stop when the money does, and decide what to do about the bear.
- **Cross the rivers.** Ford, float (you steer), pay for a ferry, look for a better place or wait. Rain and spring melt raise them, dry days bring them back down, and a long frost freezes them.
- **Or let the party do it.** A switch in the Menu has whoever is healthiest hunt and steer for you. They bring back less than you could.
- **Leave word.** Graves stay beside the trail, with whatever you wrote on the board. Cross the same country again and they're still there. A way that passes one says so. At the end you can read the whole journal.
- **Race a friend.** Send somebody the trail and they set out with the same luck as you did, past the graves you left. A stop you both make says when your wagon came through, and at the end the map shows both ways. The link itself carries it all: the trail and its luck, your boards, your score, your first traveler's name, the date you set out, and each stop you made with the day you reached it.
- **Today's trail** is the same country, with the same luck, for everyone that day. It's kept apart from your other crossing, so you can have both under way, and yesterday's waits until you finish it or give it up. A trail number brings any country back.
- No account and no server. The crossings under way, the record book and the boards stay in your browser. It works offline and installs to a phone's home screen.

Keys: 1 to 5 pick an answer, Space stops and starts, M opens the map, where the arrow keys move it, + and − zoom and 0 goes back to how it opened. Hunting, the arrow keys move a ring, Space shoots at it and Escape heads back. On the raft, the arrow keys steer.

## Running it

It's a static site: plain HTML, CSS and JavaScript, with no build step.

```sh
npx serve .                   # or any static file server, then open the printed address
npm test                      # 80 crossings by the rules alone, the rules the game explains, the hunt and the raft, then the real page and the one-file build in Chromium (needs Playwright)
node tools/screenshots.mjs    # redraws docs/*.png and og.png
node tools/make-icons.mjs     # redraws the PNG icons from the SVGs
npm run build                 # one self-contained file in dist/, for hosts that take a single page
```

To put it online with GitHub Pages: **Settings → Pages → Build and deployment → Deploy from a branch**, then pick `main` and `/ (root)`.

### Files

- `js/world.js`: grows the country. It's the world engine from [Terra Incognita](https://github.com/junkdrawerworks/terra-incognita), unchanged in what it makes, so a trail number is the same world there.
- `js/trail.js`: finds the way from the eastern shore to the western one, puts stops along it and works out what each way between them crosses.
- `js/game.js`, `js/events.js`: the rules and everything that can happen. No page in either, so the tests can play them.
- `js/towns.js`: what places are like and what people there say.
- `js/scene.js`: the picture. `js/map.js`: the map. `js/poster.js`: the poster at the end.
- `js/hunt.js`, `js/raft.js`, `js/sound.js`: hunting, floating the wagon, and the noises, which are all made in the browser.
- `js/main.js`: the screens, the save and the links. `js/edge-guard.js`: on the map and the raft, keeps a drag that starts at the edge of a phone's screen from going Back.
- `fonts/`: League Gothic and Zilla Slab (SIL Open Font License), served from here so nothing loads from elsewhere.
- `sw.js`: keeps a copy for using offline, and opens from it when the connection isn't answering. `FILES` in it is a fingerprint of the files it keeps: change one and `npm test` says what to set it to, so a release never leaves the copy half old.
- `test/`: what `npm test` runs. `rules.mjs` plays whole crossings with `bot.mjs` making the choices, `promises.mjs` holds the rules the game explains to what happens, `minigames.mjs` hunts and floats, and `e2e.mjs` plays the real page.
- `tools/`: draws the README pictures and the icons. `scripts/build.mjs`: makes the single file.
