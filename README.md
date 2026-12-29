# Button & Broom

[![make.fun bounty](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/keen-falcon-67-8294/best-curling-game-20261228/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/keen-falcon-67-8294/best-curling-game-20261228/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)

A complete curling match in the browser: you skip **Maple Row** against the
AI skip of **Northlight** over 4, 6, 8 or 10 ends, eight stones each per end.
Static files only — open `game/index.html` through any static server and it
plays offline, with no network requests and no build step.

## How to play

- **Aim** the skip's broom with the mouse (←/→ fine aim, ↑/↓ target depth).
  The dotted line previews the stone's curl at draw weight.
- **Pick the turn** with A/D (or Q/E): in-turn curls right, out-turn left.
  Curl bites late, as the stone slows — plan for the break.
- **Charge weight** by holding SPACE or the mouse button; the meter is
  marked in guard / draw / hit zones. Release to deliver.
- **Sweep** by holding the mouse or S while your stone runs. Sweeping warms
  the ice: the stone travels farther and holds its line. The glossy brush
  trail shows where your sweepers have been.
- **F** fast-forward · **H** rule card · **P** pause · **M** mute.

## The curling is real

- Hammer throws last; scoring hands the hammer over, a blank end keeps it,
  and a tied match goes to an extra end.
- Only the closest team scores — one point per stone nearer the pin than
  the opponent's best. Shot rock and counting stones are highlighted, with
  a true-proportion house camera inset.
- Guards, freezes, tap-backs, raises, peels and doubles all emerge from the
  physics: stone-on-stone collisions with restitution and throw, spin-driven
  curl, sweeping that cuts friction and straightens the line.
- The **free guard zone** is enforced for the first five stones of an end
  (guard restored, shooter removed), as are the hog line, back line and
  sidelines.
- Northlight plans like a skip: she imagines draws, guards, freezes and
  takeouts at several weights, simulates each on the same physics, and
  picks the position she likes best — then throws it with human error.
  Three strengths: Club night, Provincial pro, Championship.
- Synthesised WebAudio throughout: granite rumble, the crack of a takeout,
  broom hiss, scoring chimes. No audio files.
- Seeded RNG (`?seed=12345`) makes matches reproducible; `?shot=cover|aim|
  score|title` stages the screenshot scenes.

## Layout

```
game/index.html     the page (canvas + status line)
game/src/main.js    match flow, input, commentary
game/src/render.js  sheet, house, stones, sweepers, HUD, screens
game/src/physics.js sliding, curl, collisions, rest rules, scoring
game/src/ai.js      the Northlight skip: candidates, simulation, evaluation
game/src/audio.js   WebAudio synthesis
game/src/config.js  sheet geometry, teams, difficulties
game/src/rng.js     deterministic seeded random
main.ts             copies game/ + screenshots/ to /output, writes dossier.json
screenshots/        real renders of the game (first is the cover)
```

## Run the entry program

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed. Maple Row, Northlight, Pebble & Sons and every other name on
the boards are original to this game.
