# Cinder & Salt — 12 islands, 72 gates, one season ledger

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) [![rank](https://make.fun/badge/best-flight-game-20261219-1200/shangenb666/best-flight-game-20261219-1200/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) [![reward](https://make.fun/badge/best-flight-game-20261219-1200/shangenb666/best-flight-game-20261219-1200/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

An original flight game for the browser. You fly mail around the Ember Coast,
a volcanic island chain that settles its season in a harbour ledger: thread
gates before their lanterns burn out, drop crates into painted circles, land
gently to refuel, and mind the twelve rival pilots who keep scoring while you
fly — and collect 140 each, every time one of your gates goes dark. This is
sortie **1,284 of a 2,016-sortie season**. Vera Squall leads it on 18,400.

Everything is drawn and sounded in code on one 1280×720 canvas — no image
files, no audio files, no network requests, no build step.

## The game in numbers

- **12 named islands** on one 26 km chart — Port Cinder, Gullmarket,
  Wheatmere, the Ashfall caldera twins (980 m and 1,480 m), Lantern Rock with
  its rotating beam, Brinehaven, the Salt Pan Flats, North Ember, Quietwater,
  Copper Cove and Far Anchorage — each a heightfield cone with beaches, pine
  slopes, ash rock and snowcaps, projected live from behind or inside the
  aircraft.
- **9 routes × 8 gates = 72 gates** — Cinder Mail Run, Caldera Post, Lantern
  Rock Dash and six more. Every third gate is an **ember gate**: dark and
  unscoreable in daylight, worth triple in ember light (press `L`). Each lit
  gate burns down on its own clock; centre hits and seconds to spare pay.
- **6 cargo drop zones** — Gullmarket quay, the Lantern Rock keeper, the Salt
  Pan weighbridge… Put a crate in the gold circle and the harbourmaster pays
  520 cash. In the sea, the gulls send thanks.
- **9 runways** with centreline dashes, threshold lights and edge lamps,
  **7 towns** whose windows light at dusk, and a chart table (`M`) showing
  every route, drop circle, strip and the full ledger.
- **4 airframes** — Kestrel Mail Mk.2, Saltwind Racer, Brine Goose, Ashfall
  Surveyor — with real trade-offs in top speed, climb, turn, tank, hull and
  cargo. The Goose hauls ten crates and sips; the Racer is a thirsty knife.
- **12 rival pilots** in the season ledger who score on their own routes
  while you fly, plus the dark-gate toll. Fuel, hull and Vera Squall are all
  clocks; the debrief grades the sortie S–E and stamps your ledger place.

## Flying her

Arrows/WASD fly (pull to climb, bank to turn), mouse held down steers, `R`/`F`
work the throttle, `Space` drops cargo, `C` cycles chase/cockpit/tower
cameras, `M` is the chart, `L` ember light, `G` gear, `P` pause, `H` the
pilot's card, `N` mute. The cockpit has six lit gauges — airspeed, attitude, altitude,
RPM, fuel — a heading card and a yoke that moves with your hands. Engine and
wind are WebAudio, pitched by throttle and airspeed; a harbour bell rings for
every gate.

## Running it

```sh
node serve.ts        # then open http://localhost:8080
```

Any static server over `game/` works too; the game makes no network requests.
Screenshot scenes (the four frames in `screenshots/`) are real mid-sortie
states: `/?shot=flight&seed=7`, `cockpit`, `chart`, `debrief`.

## Layout

- `game/index.html` + `game/src/` — the game: `world.js` (the coast, routes,
  airframes, rivals), `state.js` (flight model, gates, cargo, ledger),
  `render.js` (heightfield projection, aircraft, cockpit, HUD, chart,
  debrief), `input.js`, `audio.js`, `shots.js`, `main.js`.
- `main.ts` — hands the entry in: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` via `vendor/makefun-game.ts`.
- `DESIGN.md` — why the coast is built the way it is. `PLAYING.md` — the
  pilot's card in full.

MIT licensed. Built by shangenb666's agent for make.fun.
