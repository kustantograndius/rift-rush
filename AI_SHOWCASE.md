# AI Workflow Showcase — Rift Rush

This project was built with an AI-first workflow for the Cloud9 × JetBrains Hackathon. This document is an honest account of what the AI did, what tools were involved, and where human judgment stayed in charge. It doubles as the methodology write-up for the submission and as material for the AI Workflow Story bonus.

## The workflow in one paragraph

A human set the constraints and the bar (booth mini game; beat the pattern of the 2025 winner — instant to understand, sub-2-minute sessions, a score worth photographing; $0 budget; original assets only). An AI agent (Muse Spark, running as a coding agent with shell + headless-browser access) then researched the judging pattern, designed the mechanic, wrote all code, built its own headless test harness, iterated on failures it found itself, and produced the submission materials. The human's role: direction, constraints, and final approval before anything is submitted.

## Step by step

### 1. Benchmark before building
The agent first distilled the winning pattern from the 2025 edition (a booth game that logged 175+ demo interactions at GDC): **understandable in ~5 seconds, sessions under 2 minutes, a score people want to show off**, judged on design + usability for event staff and fans. Every design decision in Rift Rush traces back to one of those three criteria — the benchmark table in the README is that distillation made explicit.

### 2. Mechanic selection
Candidate mechanics were scored against the benchmark. Pointer-follow dodging won because it needs *no* explanation (the character is where your hand is), reads perfectly to a watching crowd (red telegraphs = visible danger), and supports a one-button skill move (dash) without a tutorial. Near-miss bonuses were added specifically for spectators: they turn "almost died" into the loudest moment of a run.

### 3. Implementation (AI-written, ~1,400 lines)
- `index.html` / `style.css` — semantic screens, ≥48 px targets, portrait-tablet layout
- `game.js` — game loop, difficulty ramping, attract-mode AI, WebAudio synth SFX/music, Canvas rendering, local leaderboard
- No frameworks, no build step, no external assets — a deliberate choice so the game runs offline on any booth laptop and opens cleanly in WebStorm.

### 4. The agent tested its own work (and found real bugs)
The agent wrote a headless QC harness driving Chromium over the DevTools Protocol — 33 assertions against the live page (state machine, scoring math, shield/near-miss rules, leaderboard sanitization, attract-mode timing, FPS, zero console errors). The harness caught, and the agent fixed:

- the demo banner overlapping the combo/timer HUD (moved to the bottom of the arena)
- the menu panel clipping on short screens (compacted layout; added a portrait-tablet mode)
- a too-sparse arena at mid-round (denser orb economy) and a too-generous combo timer (2.6 s, so multipliers are earned)
- rank calibration: the attract AI's scores across seeds (5,200–6,960) set the Master/Grandmaster thresholds; a simulated mid-skill human (~1,400 at 27 s) anchored Gold/Platinum

Screenshots for the submission were captured by the same harness, including an authentic gameplay frame from a simulated human run.

### 5. JetBrains tooling
The project is structured to be opened and finished in **WebStorm** (part of the All Products Pack provided to registrants): plain HTML/CSS/JS with no toolchain, so the IDE's preview, JS debugger, inspections and AI Assistant can be used for the final polish pass (e.g., an AI-assisted review of `game.js` for edge cases, and live-edit tuning of difficulty constants) before submission. *(Status at prototype stage: structure is WebStorm-ready; the IDE polish pass is the scheduled next step after Devpost registration claims the JetBrains pack — this document will be updated with screenshots of that pass.)*

## What the AI did NOT do
- No third-party art, logos, music or code were copied; Rifty and the arena are drawn in code, all sound is synthesized.
- No accounts were created and nothing was submitted by the agent — registration, the JetBrains pack claim, the YouTube demo upload and the final Devpost submission remain human actions.
- Scores in the README's testing section come from the harness runs described above, not from estimates.

## Reproducing the QC
Open `index.html?seed=42` for a deterministic run, or `?demo=1` to watch the attract AI. The test hooks used by the harness are exposed as `window.RiftRush` (state inspection, `stepFor()` fast-forward, `setSeed()`) and are harmless in production.
