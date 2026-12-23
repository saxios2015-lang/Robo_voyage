# Rowboat Voyage

A 3D browser game about one person in a tiny rowboat trying to reach a destination very far away. The camera rides behind the boat. Built with Three.js, TypeScript and Vite.

The game now runs from `src/three/` (sea leg 1 in 3D with a realistic sea, landing at Gull Rock). The earlier top-down Phaser version is still in `src/scenes/` as reference while islands are rebuilt in 3D; it is no longer loaded by `index.html`. Game data (`src/data/`) and the save (`src/systems/save.ts`) are shared.

## Play it locally

```sh
npm install
npm run dev
```

Then open the address Vite prints (usually http://localhost:5173).

## Controls

| At sea | |
| --- | --- |
| A / D or Left / Right | Pull the left or right oar. Alternate at a steady beat to row fast. Tap one side only to turn that way. Mashing is slow. |
| Tap the left or right half of the screen | Same, on touch screens |
| Esc (MENU on a phone) | Menu: save, save online, return to the last island, exit to the title |

| On an island | |
| --- | --- |
| Arrow keys or WASD | Walk; the camera stays behind you (or tap where you want to go, or hold a finger to lead him) |
| E | Talk to people. Hold E for 2 seconds to dig. |

## What's in this slice

- **Rowing** with rhythm, stamina (green bar) and turning by rowing one side.
- **Compass** (top right) always pointing at the island, and a **distance bar** along the top.
- **Hazards** from the spec's leg 1: a side current, a big wave (turn the bow into it, side-on capsizes you), a whirlpool ringed by rocks, a current pushing back, and random swells.
- **Hull** (planks, top left) and **tilt** (yellow bar). Capsizing or sinking washes you back to the start with a full hull, but costs you your catch. Every trip from an island starts with a full hull; only a save made at sea keeps its damage.
- **Gull Rock**: landing saves silently. Walk the island, dig at the cracked X and find two more hidden spots (watch for a glint). Treasure totals 150 coin. The fisher and the shipwright are there but their shops are for the next build.
- **Escort ships**: shipwrights from Frisland on (`ESCORTS_FROM` in `src/data/escorts.ts`) sell up to two armed ships that sail beside you and fight pirates that come after you (`src/three/fleet.ts`). They can be sunk; any shipwright raises one for a third of her price.
- **Save**: progress is kept in the browser's localStorage. Landing saves by itself, and **Save game** or **Save and exit** in the Esc menu also keeps your place at sea. The title screen offers Continue.
- **Online save**: **Save online** in the Esc menu takes a name and hands out a 4-digit number. Typing both under **Load my game** on another device's title screen carries the voyage on there. No password or email.

## Online saves

`api/save.js` is a Vercel Function that keeps saves in Redis. To switch it on, add an Upstash Redis database to the Vercel project (Storage), which sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`, and redeploy. Without them the game hides the online save buttons and saves in the browser only, which is also what `npm run dev` does.

Setting `RESERVED_PLAYER` to a name and number (`Name 1234`) in Vercel gives that number to the first player who takes that name.

The browser's save stays the one the game plays from. `src/systems/cloud.ts` sends changes a few seconds after they happen and fetches a newer save on the title screen. If two devices both moved on, the title screen asks which voyage to keep.

## 3D version (`src/three/`)

```
src/three/
  main.ts    game loop, rowing physics, hazards, chase camera
  boat.ts    wooden rowboat, rower (arms follow the oars) and animated oars
  water.ts   ocean shader: rolling swells, normal-map ripples, sky reflection, sun glitter, foam;
             big waves, whirlpools and currents shape the water itself; waveHeight() for floating
  world.ts   physical sky (also lights the scene), clouds, rocks, islands built from their maps
  quality.ts automatic picture quality: lowers detail when the frame rate drops, raises it again later
  fps.ts     frame rate counter (V, the title screen, or the captain's log)
  hud.ts     HTML overlay: labelled stamina, tilt and hull, coin, compass, distance, touch oars
  toon.ts    shared PBR materials and procedural wood, paint and grain textures
public/textures/waternormals.jpg   water normal map from the three.js examples (MIT)
```

Console helpers: `game.teleport(700, 3500)`, `game.advance(5)` (run 5 s of game time), `game.debugState()`.

## Layout (top-down reference version)

```
src/
  main.ts            game config (480 x 270, pixel art, scaled to fit)
  art/               palette and placeholder textures
  data/legs.ts       sea legs: size, start, island, hazard set piece
  data/islands.ts    island maps, dig spots, people
  scenes/            Boot, Title, Sea, Island
  systems/save.ts    localStorage save
```

New legs and islands are added by editing `src/data/`.

## Build

```sh
npm run build    # type check, then a static build in dist/
npm run preview  # serve dist/ locally
npm run smoke    # start the built game in Chrome and check nothing crashes
```
