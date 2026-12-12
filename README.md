# Lanterndeep — The Cartographer's Descent

[![make.fun](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/yuew2841-spec/lanterndeep-maze/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/yuew2841-spec/lanterndeep-maze/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

You are a cartographer descending a drowned, lantern-lit labyrinth that redraws
itself every night. Each depth is a procedurally generated maze. Your lantern
reveals the corridors around you, and everything it has truly seen is inked
onto your parchment map, which fills in as you explore. The glowing **Exit
Gate** is sealed until you recover the depth's **Star Shards** — and the
lantern oil drains the whole time, so every wrong turn costs you. Braziers
refill the lamp; masked **Wardens** patrol the corridors and drink your oil
on contact. Chalk marks and compass pulses change the route you choose.
Deeper depths are bigger, darker, hungrier, and better guarded. Runs are
timed, steps are counted, and clearing a depth pays for shards, speed, and
leftover oil.

## How to play

- **WASD / arrow keys** — walk · **Shift** — sprint (burns oil faster)
- **Space / left-click** — drop a chalk mark (also inked on the map)
- **E / right-click / click the map** — compass pulse: arrows point to shards
  and the gate, and the map pings what is still hidden
- **Mouse** — lean the lantern toward the cursor
- **P** pause · **H** help · **M** mute · **Enter** descend / continue

Recover every Star Shard on a depth to unseal the Exit Gate, then follow its
beacon of light and step through. If the oil reaches zero, the lantern dies
and the run ends.

## Run it

Static files, no build step, no network: serve `game/` with any static server
and open `index.html` in desktop Chrome. A tiny server is included:

```sh
node serve.ts        # then open http://localhost:8080
```

Hand-in (copies `game/` + `screenshots/` and writes `dossier.json`):

```sh
mkdir -p /tmp/maze-out && MAKEFUN_OUTPUT_DIR=/tmp/maze-out node main.ts
```

## Source layout

- `game/src/maze-gen.js` — recursive-backtracker carving, braiding, BFS fields
- `game/src/levels.js` — depth recipes and scoring
- `game/src/world.js` — simulation: movement, oil, shards, gate, Wardens, tools
- `game/src/render.js` — stone, lantern darkness, HUD, screens
- `game/src/minimap.js` — the parchment map that fills as you explore
- `game/src/audio.js` — all sound synthesised with WebAudio, no files
- `game/src/input.js` — keyboard + mouse
- `game/src/main.js` — boot, frame loop, screen flow, staging hooks

Original game, art, and sound, built for the make.fun maze bounty. MIT license.
