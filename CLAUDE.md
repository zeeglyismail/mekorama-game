# CLAUDE.md — StepBot

## What this is

StepBot is a from-scratch, Mekorama-*inspired* isometric block puzzle
(Three.js, no build step). The owner is a DevOps engineer learning gamedev
concepts through it — explain engine/graphics ideas when relevant, and map
concepts to ops vocabulary where it helps (the level service split exists
exactly for that reason).

**Hard rule:** never copy Mekorama's actual assets (WASM, models, sounds,
art) — this project proves the *style* can be rebuilt legally. Downloading
CC0 assets (Kenney.nl, Quaternius, poly.pizza) is fine; keep their license
files next to the assets (see `site/sounds/`, `site/models/`).

## Architecture (microservice-style, on purpose)

```
browser → game (nginx :8090) → serves site/ (static engine)
              └─ /api/levels/* → proxied → levels (nginx, internal)
                                            └─ levels/*.json
```

- Levels are pure JSON data. Adding/breaking level N can never affect the
  engine or other levels. Format is documented in README.md ("Add a level").
- `docker compose up -d` runs everything; port 8090.

## Engine layout (site/)

- `main.js` — orchestrator: level fetch (`?level=N`, default 1), camera
  (orthographic, full 360° orbit: drag; wheel zoom), input/raycast,
  velocity-based walk controller (accelerate → cruise → long glide stop;
  mid-walk clicks re-route from current position, momentum kept), contact
  shadow blob, win flow, ambient start on first pointer gesture.
- `js/grid.js` — the level contract: cell parsing (`at`/`rect` overrides),
  stand heights, movement rules, BFS pathfinding. **Stairs connect only
  along their slope axis** (sideways on/off a stair is illegal — matches
  the real game and avoids "climbing air").
- `js/world.js` — rendering: procedural canvas textures (cobble dirt,
  leafy grass, riveted metal, brick, tile plates), rounded-box terrain,
  stairs as 4 mini-steps per block, declarative entities
  (`house`, `star`, `windmill`), optional water (currently unused by
  level 1 — engine still supports it: refractive volume + wave surface).
- `js/robot.js` — hand-modeled dome-head robot (white dome, dark lens,
  wandering-eye pupil group, golden body/feet). Returns `{ group, joints }`;
  main.js drives the gait (distance-based leg swing) and idle life
  (breathing, sway, random eye glances + head turns, victory hops).
- `js/sfx.js` — WebAudio synth SFX. **Walking sound must stay the synth
  tick** (owner explicitly prefers it over the recorded footsteps that
  still sit unused in `site/sounds/`). Splash variant plays only in water.
  Ambient loop = brown-noise river + gusty wind (LFO-modulated).

## Gotchas learned the hard way

- **Z-fighting**: any face exactly coplanar with another flickers on camera
  moves. Every decoration/step sinks ~0.02 into its support and/or is
  inflated ~0.01 to overlap. Follow that pattern for new geometry.
- Camera polar is clamped to (0.12, π−0.12) to avoid pole flip.
- nginx serves js/css with `Cache-Control: no-cache`, but users still need
  a hard refresh after changes; media is cached 1 day.
- Three.js comes from jsdelivr via import map in `index.html` (`three` and
  `three/addons/`). Offline = vendor it and repoint the import map.
- If water returns in a level: scene background must be an in-scene texture
  (already is) because the transmission pass can't see the CSS backdrop.

## Testing without a visible browser

`requestAnimationFrame` doesn't fire in a hidden tab. The trick used all
session: shim rAF with setTimeout, then dynamically import the engine and
drive it via the debug handle:

```js
window.requestAnimationFrame = cb => setTimeout(() => cb(performance.now()), 16);
await import('/main.js?test=1');           // fresh instance, cache-busted
const g = window.__stepbot;                // { state, goTo, findPath, canStep, START, GOAL, walking }
g.goTo(g.GOAL);                            // ...await, then assert g.state.won
```

## Workflow preferences

- The owner runs `docker compose up`/`down` themselves. If you start the
  stack to test, **tear it down afterwards** unless they say otherwise.
- Keep engine changes and level changes separate — that isolation is the
  point of the project.
- Next likely work: level 2 (new `levels/2.json`), touch controls polish,
  more entity types. Levels need no engine edits; new entity types go in
  `world.js` builders.
