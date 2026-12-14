# Devpost Submission Draft — Rift Rush

**Hackathon:** Cloud9 × JetBrains Hackathon · **Category:** 3 — Event Mini Game · **Deadline:** Jan 12, 2027, 11:00 AM PT

## Title
Rift Rush — 60-Second Arena

## Tagline
Dodge the Rift. Grab the orbs. Beat the booth. A 60-second mini game that plays itself when nobody's watching — and turns every passer-by into a Challenger.

## Built with
JavaScript (Canvas 2D + WebAudio), HTML5, CSS3, WebStorm / JetBrains AI Assistant (polish pass), Muse (AI pair-programming + automated headless QC)

---

## Inspiration
The 2025 winner of this category proved what an event mini game has to be: playable within seconds at a noisy booth, finished in under two minutes, and ending in a score people want to photograph. We asked: what does that game look like if every second of booth reality is designed for — the queue behind the player, the crowd watching over shoulders, the dead minutes when nobody is playing, the staff member who has no time to restart anything? Rift Rush is the answer.

## What it does
Rift Rush drops you into a neon arena as Rifty, a little robot champion, for exactly 60 seconds. Rift blasts telegraph in red and explode; orbs rain down; you move by mouse or finger (Rifty simply follows your hand) and dash through danger with a click, tap, or SPACE. Orbs and near-misses chain into a combo multiplier up to ×8. Three hits knock you out; survive the minute and you earn a rank from Rookie to Challenger on a photo-ready results screen, with a local "Booth Legends" top-5 leaderboard to defend.

Booth-first systems:
- **Attract mode** — after 10 idle seconds an AI demo plays the game under a "TAP ANYWHERE TO PLAY" banner, so the booth is never a dead screen
- **Queue-proof flow** — fixed 60 s rounds, game-over auto-resets for the next player in 20 s
- **Staff bar** — attract toggle + one-click leaderboard reset on the menu
- **Runs anywhere** — one folder, no install, no account, fully offline; mouse, touch (on-screen DASH button), or keyboard; portrait tablets supported

## How we built it
Pure HTML/CSS/JavaScript — Canvas 2D rendering, DOM overlays for accessible menus, and a fully synthesized WebAudio soundtrack (collect blips rise in pitch with your combo; the bass pulse accelerates as time runs out). Difficulty (spawn rates, telegraph times, targeted blasts, laser beams from 20 s) ramps continuously across the round. The attract-mode AI scores 40 candidate moves per frame against orb attraction and telegraph danger. The project was built AI-first: an AI coding agent designed, implemented and tested the game, including a 33-check headless Chromium QC harness that caught and fixed real layout and balance issues; the final polish pass runs in WebStorm with JetBrains AI tooling. See `AI_SHOWCASE.md` in the repo for the full workflow.

## Challenges we ran into
- **Instant comprehension vs. depth**: pointer-follow movement needs no tutorial, so depth had to come from systems a watcher can read — telegraphs, near-miss bonuses, and the combo meter carry the skill expression.
- **Balance without playtesters**: we calibrated the rank ladder against two simulated players — the attract AI (Master–Grandmaster pace) and a deliberately imperfect "mid-skill human" script (Gold–Platinum pace) — so Challenger stays a stretch goal rather than a participation trophy.
- **Booth-proofing the UI**: menus clipped on short/portrait screens in early tests; the fix was a compact layout system plus a dedicated portrait mode, verified by automated screenshot checks at multiple viewports.

## Accomplishments that we're proud of
- A complete booth loop — attract → play → rank photo moment → leaderboard → auto-reset — in a single offline folder
- 33/33 automated QC checks passing, ~60 fps, zero console errors
- An attract AI good enough to be the game's own balance reference
- Zero external assets: every visual is drawn in code, every sound is synthesized

## What we learned
Event games are service design as much as game design: the "next player" timer, the staff reset button and the self-playing demo matter as much as the core loop. And an AI agent with a real test harness finds the bugs a demo script never would — our best fixes came from screenshots the harness took, not from playing the game ourselves.

## What's next
- WebStorm + JetBrains AI polish pass (inspections, live-edit difficulty tuning)
- Optional 2-player "versus" booth mode (split arena, steal orbs)
- Tournament mode for staff: seeded runs so every player faces the same orb pattern
- Exportable leaderboard (QR code to a results page) for event-day finals

---

## Screenshots (in repo `screenshots/`)
1. `01-menu.png` — menu with PLAY, how-to cards, Booth Legends
2. `02-gameplay.png` — live run: combo ×6, telegraph blast, low-life vignette
3. `03-gameover.png` — Grandmaster rank screen with leaderboard name entry
4. `04-attract-demo.png` — attract mode playing itself

## Demo video script (≤ 3:00, YouTube)
| Time | Visual | Narration / on-screen text |
|---|---|---|
| 0:00–0:15 | Attract mode playing itself; a hand taps → game starts instantly | "This booth game plays itself — until you touch it." |
| 0:15–0:45 | First run: move, grab orbs, combo climbs; get clipped by a blast | "Move with your mouse or finger. Dash through danger. Orbs and near-misses build your combo — getting hit breaks it." |
| 0:45–1:20 | Late round: beams + double blasts, golden star, shield save, last-3-seconds countdown | "Every 10 seconds the Rift gets angrier. Survive the minute…" |
| 1:20–1:45 | Rank screen (Grandmaster), type booth name, leaderboard updates | "…and take your rank photo. Top 5 makes the Booth Legends board." |
| 1:45–2:15 | Staff view: attract toggle, leaderboard reset, tablet portrait, offline (wifi off) | "Built for staff: self-playing attract mode, one-click reset, runs offline on any laptop or tablet." |
| 2:15–2:45 | Code + WebStorm/AI workflow montage: QC harness 33/33, AI showcase doc | "Built AI-first — designed, coded and automatically tested with AI tooling, polished in WebStorm." |
| 2:45–3:00 | PLAY AGAIN, logo card | "Rift Rush. Dodge the Rift. Grab the orbs. Beat the booth." |

Recording notes: capture at 1080p from a static server or `file://`; use `?seed=2026` for a lively run; keep one full 60 s round uncut in the middle segment; end card with repo URL.

## Submission checklist (to Jan 12, 2027, 11:00 AM PT)
- [ ] Register on Devpost (cloud9.devpost.com) and join Category 3
- [ ] Claim JetBrains All Products Pack + AI Ultimate (registrant perk)
- [ ] WebStorm polish pass: open project, run inspections, AI-assistant review of `game.js`; screenshot the pass for `AI_SHOWCASE.md`
- [ ] Push public GitHub repo (this folder; MIT license included)
- [ ] Record + upload demo video (≤ 3 min, YouTube) per script above
- [ ] Fill Devpost form from this draft; attach 4 screenshots + video + repo link
- [ ] Final check: project created/updated after Nov 17, 2026 ✓ · open-source repo ✓ · ≥1 JetBrains tool used ✓ (WebStorm pass) · video ≤ 3 min ✓ · methodology write-up ✓ (`AI_SHOWCASE.md`)
