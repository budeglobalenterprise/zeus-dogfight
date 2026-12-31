# Zeus Dogfight

A browser 3D dogfight over procedural islands with pure-JavaScript flight physics, Three.js visuals, and procedural Web Audio sound effects. No account, no build step, and no external assets required.

Play the hosted version at **[games.budeglobal.in](https://games.budeglobal.in/)**.

![Zeus Dogfight gameplay over procedural islands](docs/screenshot.png)

*Captured from `python plane_game/play.py` in headless Chrome.*

## Quick start

Requires **Python 3.10+** (standard library only) and a modern browser with WebGL (Chrome, Edge, or Firefox).

```sh
python plane_game/play.py
```

The server starts on `http://localhost:8016/` and opens the page automatically. Pass `--no-browser` or `--port N` to customize it.

`play.py` is used instead of `python -m http.server` because it serves `/brand/` and `/shared/` and forces `.js` MIME types to `text/javascript` (some Windows machines default `.js` to `text/plain`, which blocks ES modules).

## Controls

| Action | Controls |
| --- | --- |
| Steer | `W A S D` / arrow keys, or move the mouse (`W` climbs; dive to gain speed) |
| Fire | `Space` or left click (fire in bursts or the gun overheats) |
| Missile | Keep a bandit near the sight until the ring closes, then `R` or right click (auto-fires on phone while firing) |
| Boost | Hold `Shift` (or the Boost button on a phone) |
| Barrel roll | `Q` / `E` (bullets miss while rolling; rockets lose lock) |
| Upgrades | After every second wave, fly through one of three rings |
| Gamepad | Left stick steers, `A`/`RT` fires, `X` missile, `LT` boost, `LB`/`RB` roll, `Start` pauses |
| Phone | Drag left side to steer, hold right side to fire, double-tap right side to roll |
| Other keys | `P` pause, `M` sound |

## Folder map

```text
brand/
  brand.js              Public name and optional branding hooks
  README.md             Original multi-game branding guide
docs/
  screenshot.png        Gameplay screenshot from this repository
plane_game/
  index.html            Game page, menu, controls, and Schematik credit
  package.json          Marks ES module package for Node tests
  play.py               Local Python HTTP server
  game/
    art.js              Procedural plane models and effects
    controller.js       Dormant tilt-controller link code (see Known limits)
    hud.js              2D canvas HUD overlay
    main.js             Main loop, input handling, audio and menu wiring
    sim.js              Pure flight and combat simulation
    sound.js            Procedural Web Audio synthesizer
    style.css           Layout and menu styles
    world.js            Procedural islands, ocean, trees, buildings, sky
    vendor/
      three.module.min.js
      three.LICENSE.txt
  test/
    sim.test.mjs        Node simulation test suite
shared/
  gfx.js                Shared graphics helpers (local copy; see note below)
  models.js             Shared procedural 3D model helpers (local copy)
```

> **Note on `shared/`:** This repository carries its own standalone copy of `shared/gfx.js` and `shared/models.js` (also copied into [ares-arcade](https://github.com/BUDEGlobalEnterprise/ares-arcade)). Edits here do not automatically sync to other repositories.

## Running tests

Requires **Node.js 20+** (no `npm install` needed):

```sh
node --test plane_game/test/sim.test.mjs
```

## Known limits

- **Dormant tilt controller:** `plane_game/game/controller.js` remains in the repository for reference, and `plane_game/index.html` keeps the tilt-controller section hidden. The LiteWing board firmware is **not** included because it contains Schematik's code, which has no open-source licence.
- **No `localStorage` migration yet:** `main.js` still stores preferences and high scores under `litewing-*` keys.
- **Touch / real hardware gamepads:** Tested with automated simulation checks and headless Chrome keyboard input; physical gamepad and phone touch play were not verified in this environment.
- **`brand/README.md`** still describes the original two-game workspace.

## Credits & licence

- Idea inspired by **[Skyflight Dogfight by Schematik](https://www.schematik.io/projects/skyflight-dogfight-game-axtz)**. This page, planes, rules, and procedural sounds are our own. No Schematik firmware or source code is included.
- **Three.js** (`plane_game/game/vendor/three.module.min.js`): MIT License — see `plane_game/game/vendor/three.LICENSE.txt`.
- Our source code is licensed under the **MIT License** — see [LICENSE](LICENSE). Trademarks and brand names (`Bude Made`, `BUDE Global Enterprise`, `CircuitDigest`, `LiteWing`) are excluded from the MIT grant.
- Related projects: [games.budeglobal.in](https://games.budeglobal.in/) · [Ares Arcade](https://github.com/BUDEGlobalEnterprise/ares-arcade) · [Ghost Companion (Debug build)](https://github.com/BUDEGlobalEnterprise/ghost-companion)
