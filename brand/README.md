# The two games, and how to brand them

| Game | Start it | Opens at |
|---|---|---|
| Plane game | `python plane_game/play.py` | http://localhost:8016 (opens by itself) |
| Rover game | `python rover_game/rover_sim_3d.py` | http://127.0.0.1:8765, 100 levels at `/arcade` |

Both need Python 3.10 or later, and Chrome or Edge. If a game stutters, set **Graphics** to Medium or Low in its menu. The rover game loads its 3D library from the internet; the plane game does not.
No robot is needed to play. The red dots at the top of the rover game mean that no rover, camera or AI server is connected.

## Put your branding on

1. Open `brand/brand.js` and change the names, tagline and colour between the lines.
2. Put your logo in the `brand` folder as `logo.png` or `logo.svg` and write its name at `logo`. Letters in the file name are lower case.
3. Reload the page.

The colour must be dark enough to carry white text. If it is not, the browser's console (F12) says so.
Use only logos and colours that you are allowed to use, in the way their owner asks.

## Before you publish or submit

- **Keep the credit at the bottom of the plane game's menu.** The idea comes from
  [Skyflight Dogfight by Schematik](https://www.schematik.io/projects/skyflight-dogfight-game-axtz). The page, planes, rules and sounds
  are our own. The LiteWing board firmware is not in here on purpose: it contains Schematik's code, which has no open-source licence.
- Three.js is used under its MIT licence (`plane_game/game/vendor/three.LICENSE.txt`). Keep that file.
- Check the competition's rules on earlier work, remixes, AI help and logos.
- **Real rover:** drive it only with somebody next to it. It does not see obstacles in every mode. E-STOP is always at the top right.
