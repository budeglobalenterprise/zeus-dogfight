# Contributing to Zeus Dogfight

Thanks for your interest in contributing to **Zeus Dogfight**!

## Setup

You only need:
- **Python 3.10+** (standard library only, no `pip install` needed) to run the local dev server.
- **Node.js 20+** to run the simulation tests.
- A modern browser with WebGL support (Chrome, Edge, or Firefox).

Start the game locally:

```sh
python plane_game/play.py
```

Open `http://localhost:8016/` if the browser does not open automatically.

## Running tests

```sh
node --test plane_game/test/sim.test.mjs
```

Keep simulation logic in `plane_game/game/sim.js` pure (no DOM or Three.js dependencies) so tests remain fast and runnable in Node.

## How to propose a change

1. Fork the repository and create a branch from `main`.
2. Keep changes focused and small. Do not commit secrets, personal paths, or hardware firmware with incompatible licences.
3. Run `node --test plane_game/test/sim.test.mjs` and check the game in a browser (with DevTools console open for errors or missing files).
4. Open a pull request describing what changed, why, and how you tested it.

## Good first issues

These come from real gaps in the current codebase:

1. **Add tests for controller parsing and tap detection** — `plane_game/game/controller.js` (`makeTapWatcher` and packet parsing) has no Node unit tests yet; only `sim.js` is tested in `plane_game/test/sim.test.mjs`.
2. **Rename legacy `localStorage` keys with migration** — `plane_game/game/main.js` still stores settings and high scores under `litewing-axes`, `litewing-setup`, and `litewing-record`. Migrate them cleanly to `zeus-dogfight-*` keys while reading old saves once.
3. **Add a mute/sound-toggle button on the HUD** — Pressing `M` toggles audio, but keyboard-free phone players have no visible button in `#hud` inside `plane_game/index.html`.
4. **Update `brand/brand.js` and `brand/README.md` for standalone use** — `brand/brand.js` still carries `roverName` / `arcadeName` keys from the original multi-game workspace, and `brand/README.md` still references the rover server command.
5. **Document or decouple the dormant tilt controller** — `plane_game/game/controller.js` and the hidden `<section>` in `plane_game/index.html` remain wired into `main.js`. Cleaning up unused DOM event listeners when hidden (or documenting the expected JSON/serial protocol) would make the code clearer.
