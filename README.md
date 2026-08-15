# StepBot

A Mekorama-*style* isometric block puzzle, written from scratch in Three.js.
Original code, original robot, original art — the game *idea* (tap to walk,
climb stairs, reach the star) is inspired by Mekorama; no assets from it are
used.

> Fan-made homage for learning purposes. Not affiliated with, endorsed by,
> or containing any assets from Mekorama / Martin Magni. If you enjoy this
> style of puzzle, go play (and support) the real thing at mekorama.com.

## Architecture — microservice-style

Two containers with a data contract between them. The engine never changes
when a level is added; a broken level 2 can never break level 1.

```
                       ┌──────────────────────────────┐
browser ── :8090 ────> │ game (nginx)                 │
                       │   site/  — engine (static)   │
                       │   /api/levels/* ── proxy ──┐ │
                       └────────────────────────────┼─┘
                                                    v
                       ┌──────────────────────────────┐
                       │ levels (nginx, internal)     │
                       │   levels/1.json, 2.json, …   │
                       └──────────────────────────────┘
```

Engine modules (each owns one concern, `site/js/`):

- `grid.js`  — the **contract**: parses level JSON, stand heights, movement
  rules, BFS pathfinding
- `world.js` — renders the grid: blocks, stairs, water, platforms, and
  declarative entities (`house`, `star`)
- `robot.js` — the rigged character (hip/shoulder pivots for the walk cycle)
- `sfx.js`   — sound (CC0 files in `site/sounds/`, WebAudio synth fallback)
- `main.js`  — orchestrator: camera, input, velocity-based walk controller

Movement is physics-flavored: the robot accelerates, cruises, and brakes so
it eases to a stop exactly on the target block. Clicking mid-walk re-routes
from his current position — momentum kept, no snapping.

## Run

```
docker compose up -d
```

Open http://localhost:8090 — tap to move, drag to rotate, scroll to zoom.

## Add a level (no engine changes)

Drop `levels/2.json` and open `http://localhost:8090/?level=2`. Format:

```jsonc
{
  "name": "My Level",
  "size": 8,
  "default": { "h": 2, "top": "dirt" },          // every cell starts as this
  "cells": [                                       // overrides
    { "rect": [0,0,7,2], "h": 4, "top": "grass" }, // area fill
    { "at": [1,3], "h": 3, "top": "stone", "stair": "-z" }, // ramp up toward -z
    { "at": [2,0], "h": 4, "blocked": true },      // unwalkable (walls)
    { "rect": [4,3,6,4], "h": 4, "top": "tile", "platform": true } // slab on pillars
  ],
  "water": { "top": 3.55, "rect": [0,3,7,7] },   // optional
  "start": { "x": 3, "z": 6 },
  "goal":  { "x": 3, "z": 1 },
  "entities": [ { "type": "star" } ]              // house also available
}
```

Block tops: `dirt`, `grass`, `stone`, `tile`, `metal`, `brick`.
The robot can step between cells of equal height, or ±1 via a stair whose
low side faces the move. Cells inside a water rect below the surface are
walkable underwater.

## Licensing notes

- Sounds: CC0 from Kenney's Interface/Impact packs (kenney.nl) — license
  bundled in `site/sounds/`. Replace `tap.ogg`, `win.ogg`, `step0-3.ogg`
  freely; missing files fall back to the built-in synth.
- Three.js loads from the jsdelivr CDN via an import map; vendor it into
  `site/vendor/` for offline use.
