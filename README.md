# RIFT RUSH — 60-Second Arena

An original **booth mini game** built for the Cloud9 × JetBrains Hackathon (Category 3: Event Mini Game).

**Dodge the Rift. Grab the orbs. Beat the booth.**

You are Rifty, a little robot champion loose in a neon arena. For exactly **60 seconds**, Rift blasts telegraph and explode around you while score orbs rain down. Move with mouse or finger, dash through danger, chain orbs and near-misses into a combo multiplier up to ×8, and climb the rank ladder from Rookie to **Challenger**. Three hits and you're knocked out — survive the minute and the clock decides.

![Menu](screenshots/01-menu.png)
![Gameplay](screenshots/02-gameplay.png)
![Game over — rank screen](screenshots/03-gameover.png)

## Why it's built for a booth

The 2025 winning mini game set the bar: instantly playable at a GDC booth, understood in seconds, with a score worth bragging about. Rift Rush is engineered around the realities of a staffed event booth:

| Booth reality | Rift Rush answer |
|---|---|
| A stranger walks up mid-conversation | First screen is one giant **PLAY — 60 SECONDS** button; movement is "the character follows your mouse/finger" — zero tutorial |
| Queue behind the player | Fixed 60-second rounds; game-over screen auto-resets to the menu after 20 s idle ("Next player in Xs") |
| Nobody is playing right now | **Attract mode**: after 10 s idle, an AI demo plays the game itself under a "TAP ANYWHERE TO PLAY" banner — the booth never looks dead |
| Crowd watching over shoulders | Telegraphed red blasts, near-miss bonuses ("CLOSE! +30"), combo meter and big floating score popups read clearly from 2 metres away |
| Photo/social moment | End screen is a rank badge (Rookie → Challenger) + giant score + run stats, designed to be screenshotted |
| Rivalry drives rematches | Local **Booth Legends** top-5 leaderboard; qualify and type your booth name in seconds |
| Staff have zero time to babysit | Staff bar on the menu: attract-demo toggle, one-click leaderboard reset; runs offline from a single folder, no installs, no accounts |
| Any hardware at the venue | Mouse, touch (with on-screen DASH button), or keyboard; responsive down to portrait tablets; 60 fps Canvas 2D |

## How to play

- **Move** — mouse or finger; Rifty follows your pointer (WASD/arrows also work)
- **Dash** — click / tap / SPACE / on-screen DASH button. Dashing makes you briefly invulnerable — dash *through* a blast for style points
- **Score** — blue orbs +10, golden stars +50, shield pickups block one hit. Every pickup and near-miss builds your combo; every 5 combo raises the multiplier (max ×8). Getting hit resets the combo and costs one of 3 lives
- **Survive** — blast circles and (from 20 s) laser beams telegraph before they fire; difficulty ramps every 10 seconds
- **Ranks** — Bronze 250 · Silver 600 · Gold 1,100 · Platinum 1,800 · Diamond 2,800 · Master 4,200 · Grandmaster 6,000 · Challenger 8,500

## Run it

No build step, no dependencies, works offline:

```bash
# Option A — just open the file
open index.html            # or double-click it

# Option B — any static server
python3 -m http.server 8000
# then visit http://localhost:8000
```

Useful URL parameters: `?demo=1` starts straight in attract mode; `?seed=42` makes orb/blast patterns reproducible (used by the QC harness).

## Project structure

```
index.html     screens, overlays, buttons (semantic HTML, ≥48px targets)
style.css      high-contrast booth UI, responsive incl. portrait tablets
game.js        the whole game: loop, spawning, AI demo, synth audio, rendering
screenshots/   submission screenshots
README.md      this file
AI_SHOWCASE.md how AI tools were used to build this (hackathon bonus category)
DEVPOST-DRAFT.md submission copy + 3-minute demo video script
LICENSE        MIT
```

The project opens as-is in **WebStorm** (or any JetBrains IDE): no transpiler, no package manager — use the IDE's built-in preview/debugger against `index.html`.

## Architecture & methodology

- **Rendering**: Canvas 2D with a fixed logical arena (960×640) scaled by device pixel ratio; DOM overlays for menus so buttons, focus states and text entry are native and accessible. `requestAnimationFrame` loop with delta-time clamped to 1/30 s so tab hiccups can't tunnel the player through a blast.
- **Game feel**: pointer-follow movement with smoothing, orb magnet radius, dash i-frames + trail, screen shake, hit flash, low-life vignette, last-3-seconds countdown, particle bursts and floating score text. All audio is synthesized with WebAudio (collect blips rise in pitch with your combo; a bass pulse accelerates as the clock runs down) — zero audio assets.
- **Difficulty curve**: spawn rates, telegraph times, blast radius and beam frequency are all lerped across the 60 s round; ~45% of blasts are targeted at the player's predicted position so standing still is never safe.
- **Attract AI**: the demo player scores 40 candidate move targets per frame (orb attraction vs. telegraph danger) and dashes out of imminent blasts — it survives full rounds and scores in the Master–Grandmaster band, which calibrated the rank ladder (a first-time human typically lands Bronze–Gold).
- **Persistence**: best score + leaderboard in `localStorage`, guarded so sandboxed `file://` contexts still run. The leaderboard ships with seed "Booth Legends" so the board is never empty; staff can reset it in one click.
- **Accessibility**: every interactive target ≥ 48 px (PLAY is 520×64), high-contrast palette, large HUD numerals, keyboard play + pause (P/Esc), focus-visible outlines, `prefers-reduced-motion` respected for UI animation, mute toggle persisted.
- **Originality**: all art is drawn in code (Rifty the robot, arena, effects); the palette is esports-blue inspired but no third-party logos, characters or assets are used.

## Testing

Headless QC was run against the real page in Chromium (CDP-driven, 33 checks, all passing):

- state machine: menu → play → pause/resume → KO & time-up game-overs → restart resets
- scoring logic: orb collect, combo multiplier, near-miss bonus, shield absorption, life loss, combo reset
- leaderboard: qualification, name sanitization, top-5 ordering, personal-best tracking
- booth systems: 10 s idle → attract demo, tap-to-play from demo, 20 s game-over auto-reset
- performance: ~60 fps sustained in headless Chromium; zero console errors/exceptions
- layout: menu fits 1280×860 and 834×1112 portrait without clipping; all targets ≥ 48 px
- balance: attract AI across 3 seeds scores 5,200–6,960 (Master–Grandmaster); a simulated mid-skill human reaches ~1,400 by 27 s with 1 life left — Gold/Platinum pace, Challenger stays a stretch goal

## License

MIT — see [LICENSE](LICENSE).
