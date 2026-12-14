"use strict";
/* ============================================================
   RIFT RUSH — 60-Second Arena
   An original booth mini game: dodge telegraphed Rift blasts,
   grab orbs, chain near-misses into a combo multiplier.
   Pure HTML/CSS/JS + Canvas 2D. No build step, no external
   assets, runs offline from file:// — built for event booths:
   instant to understand, 60s rounds, attract-mode demo AI,
   local leaderboard, auto-reset for the next player.
   ============================================================ */

const W = 960, H = 640;                 // logical arena size
const ROUND_SECONDS = 60;
const ARENA = { x: 26, y: 76, w: W - 52, h: H - 102 }; // playfield (HUD lives above)
const RANKS = [
  [8500, "CHALLENGER"], [6000, "GRANDMASTER"], [4200, "MASTER"],
  [2800, "DIAMOND"], [1800, "PLATINUM"], [1100, "GOLD"],
  [600, "SILVER"], [250, "BRONZE"], [0, "ROOKIE"]
];
const SEED_BOARD = [
  { name: "CLOUDY", score: 4200 }, { name: "PRO", score: 3100 },
  { name: "FAN-01", score: 2100 }, { name: "GG", score: 1200 },
  { name: "NOOB", score: 500 }
];

/* ---------- deterministic RNG (seedable for tests) ---------- */
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const params = new URLSearchParams(location.search);
let rng = mulberry32(parseInt(params.get("seed") || (Date.now() % 2147483647), 10));
const rand = (a, b) => a + rng() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);
const lerp = (a, b, t) => a + (b - a) * t;

/* ---------- persistent storage (guarded: file:// sandboxes may throw) ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem("riftrush." + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem("riftrush." + k, JSON.stringify(v)); } catch (e) { /* booth still runs */ } }
};
let best = store.get("best", 0);
let board = store.get("board", null);
if (!Array.isArray(board) || !board.length) { board = SEED_BOARD.slice(); store.set("board", board); }
let muted = store.get("muted", false);
let attractOn = store.get("attract", true);

/* ---------- audio: WebAudio synth, zero audio assets ---------- */
let AC = null, masterGain = null;
function ensureAudio() {
  if (AC) { if (AC.state === "suspended") AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = AC.createGain(); masterGain.gain.value = muted ? 0 : 0.5;
    masterGain.connect(AC.destination);
  } catch (e) { AC = null; }
}
function tone(freq, dur, type, vol, slideTo, delay) {
  if (!AC || muted) return;
  const t0 = AC.currentTime + (delay || 0);
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type || "sine"; o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  g.gain.setValueAtTime(vol || 0.2, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g); g.connect(masterGain); o.start(t0); o.stop(t0 + dur + 0.02);
}
function noiseBurst(dur, vol, freq) {
  if (!AC || muted) return;
  const n = Math.floor(AC.sampleRate * dur), buf = AC.createBuffer(1, n, AC.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = AC.createBufferSource(); src.buffer = buf;
  const f = AC.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = freq || 900; f.Q.value = 0.8;
  const g = AC.createGain(); g.gain.value = vol || 0.25;
  src.connect(f); f.connect(g); g.connect(masterGain); src.start();
}
const sfx = {
  collect(combo) { const base = 520 + Math.min(combo, 24) * 28; tone(base, 0.12, "sine", 0.22, base * 1.6); },
  golden() { [660, 880, 1320].forEach((f, i) => tone(f, 0.16, "triangle", 0.22, null, i * 0.06)); },
  shield() { tone(392, 0.2, "triangle", 0.2, 784); },
  nearMiss() { noiseBurst(0.12, 0.12, 2400); tone(1180, 0.08, "sine", 0.08, 1560); },
  dash() { noiseBurst(0.18, 0.2, 600); tone(300, 0.16, "sawtooth", 0.05, 90); },
  hit() { tone(160, 0.3, "sawtooth", 0.3, 50); noiseBurst(0.25, 0.3, 300); },
  blast() { noiseBurst(0.22, 0.1, 500); tone(90, 0.2, "sine", 0.16, 40); },
  beep() { tone(880, 0.1, "square", 0.12); },
  go() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.18, "triangle", 0.2, null, i * 0.07)); },
  over(win) { (win ? [523, 659, 784, 1046, 1318] : [392, 330, 262, 196]).forEach((f, i) => tone(f, 0.24, "triangle", 0.2, null, i * 0.11)); },
  beat(hi) { tone(hi ? 110 : 55, 0.09, "sine", hi ? 0.05 : 0.09); if (hi) noiseBurst(0.03, 0.03, 6000); }
};

/* ---------- game state ---------- */
const G = {
  state: "menu",           // menu | playing | demo | gameover | paused
  prevState: "playing",
  time: 0, elapsed: 0, timeLeft: ROUND_SECONDS,
  score: 0, combo: 0, comboTimer: 0, maxCombo: 0,
  lives: 3, orbsGot: 0, dodges: 0, dashes: 0,
  shake: 0, flash: 0, lastBeep: -1, beatTimer: 0, beatHi: false,
  idleTimer: 0, overIdle: 0, savedThisRun: false, newBest: false, endReason: "time",
  orbTimer: 0, goldenTimer: 8, hazardTimer: 1.2, beamTimer: 6, shieldAt: [18, 42],
  pointer: { x: W / 2, y: H / 2 + 60, active: false },
  keys: {},
  player: null, orbs: [], hazards: [], beams: [], particles: [], floaters: []
};
function newPlayer() {
  return { x: W / 2, y: ARENA.y + ARENA.h / 2, r: 17, vx: 0, vy: 0, face: 0,
           invuln: 0, dashT: 0, dashCd: 0, dashDx: 1, dashDy: 0, shield: false, trail: [] };
}
G.player = newPlayer();

function multiplier() { return Math.min(8, 1 + Math.floor(G.combo / 5)); }
function rankFor(score) { for (const [min, name] of RANKS) if (score >= min) return name; return "ROOKIE"; }
function qualifies(score) { return score > 0 && (board.length < 5 || score > board[board.length - 1].score); }

/* ---------- spawning ---------- */
function arenaPos(margin) {
  return { x: rand(ARENA.x + margin, ARENA.x + ARENA.w - margin),
           y: rand(ARENA.y + margin, ARENA.y + ARENA.h - margin) };
}
function spawnOrb(kind) {
  const p = arenaPos(36);
  G.orbs.push({ x: p.x, y: p.y, r: kind === "golden" ? 13 : 11, kind: kind || "orb",
                pulse: rand(0, Math.PI * 2), life: kind === "golden" ? 7 : 14 });
}
function spawnHazard() {
  const t = G.elapsed / ROUND_SECONDS, pl = G.player;
  let x, y;
  if (rng() < 0.45) { // targeted: pressure the player
    x = clamp(pl.x + pl.vx * 0.35 + rand(-70, 70), ARENA.x + 40, ARENA.x + ARENA.w - 40);
    y = clamp(pl.y + pl.vy * 0.35 + rand(-70, 70), ARENA.y + 40, ARENA.y + ARENA.h - 40);
  } else { const p = arenaPos(50); x = p.x; y = p.y; }
  const warn = lerp(1.15, 0.72, t);
  G.hazards.push({ x, y, r: rand(46, 88) * lerp(0.9, 1.15, t), phase: "warn", t: warn, warnDur: warn, hitDone: false });
}
function spawnBeam() {
  const t = G.elapsed / ROUND_SECONDS, pl = G.player;
  const horiz = rng() < 0.5;
  let pos;
  if (rng() < 0.55) pos = horiz ? pl.y + rand(-60, 60) : pl.x + rand(-60, 60);
  else pos = horiz ? rand(ARENA.y + 50, ARENA.y + ARENA.h - 50) : rand(ARENA.x + 50, ARENA.x + ARENA.w - 50);
  pos = horiz ? clamp(pos, ARENA.y + 30, ARENA.y + ARENA.h - 30) : clamp(pos, ARENA.x + 30, ARENA.x + ARENA.w - 30);
  const warn = lerp(1.05, 0.8, t);
  G.beams.push({ horiz, pos, width: 48, phase: "warn", t: warn, warnDur: warn, hitDone: false });
}

/* ---------- particles & floaters ---------- */
function burst(x, y, n, color, speed, life, size) {
  for (let i = 0; i < n && G.particles.length < 320; i++) {
    const a = rand(0, Math.PI * 2), s = rand(speed * 0.3, speed);
    G.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 30,
      life: rand(life * 0.5, life), maxLife: life, color, size: rand(size * 0.5, size), grav: 160 });
  }
}
function confetti() {
  const colors = ["#00AEEF", "#7fdcff", "#ffd94d", "#ffffff", "#ff7ad9"];
  for (let i = 0; i < 130; i++)
    G.particles.push({ x: rand(0, W), y: rand(-160, -10), vx: rand(-40, 40), vy: rand(90, 240),
      life: rand(1.6, 3), maxLife: 3, color: colors[i % colors.length], size: rand(3, 6), grav: 60, spin: rand(0, 6) });
}
function floater(x, y, text, color, size) {
  G.floaters.push({ x, y, text, color: color || "#fff", size: size || 19, life: 0.95, maxLife: 0.95 });
}

/* ---------- core actions ---------- */
function tryDash() {
  const pl = G.player;
  if (pl.dashCd > 0 || pl.dashT > 0) return;
  let dx = G.pointer.x - pl.x, dy = G.pointer.y - pl.y;
  const d = Math.hypot(dx, dy);
  if (d < 8) { dx = pl.vx; dy = pl.vy; const d2 = Math.hypot(dx, dy) || 1; dx /= d2; dy /= d2; }
  else { dx /= d; dy /= d; }
  pl.dashDx = dx; pl.dashDy = dy; pl.dashT = 0.16; pl.dashCd = 1.15;
  pl.invuln = Math.max(pl.invuln, 0.22);
  G.dashes++; sfx.dash();
  burst(pl.x, pl.y, 10, "#7fdcff", 160, 0.35, 4);
}
function damage(sourceX, sourceY) {
  const pl = G.player;
  if (pl.invuln > 0 || pl.dashT > 0) return;
  if (pl.shield) {
    pl.shield = false; pl.invuln = 1.5;
    floater(pl.x, pl.y - 34, "SHIELD SAVED YOU!", "#7fdcff", 21);
    burst(pl.x, pl.y, 22, "#7fdcff", 240, 0.5, 5); sfx.shield(); return;
  }
  G.lives--; G.combo = 0; G.comboTimer = 0;
  pl.invuln = 1.6; G.shake = 15; G.flash = 0.35;
  burst(pl.x, pl.y, 26, "#ff4d5e", 300, 0.6, 5); sfx.hit();
  floater(pl.x, pl.y - 36, G.lives > 0 ? "OUCH! " + G.lives + (G.lives === 1 ? " LIFE" : " LIVES") + " LEFT" : "KNOCKED OUT!", "#ff8a94", 21);
  if (G.lives <= 0) endGame("ko");
}
function collectOrb(o) {
  G.orbsGot++;
  G.combo++; G.comboTimer = 2.6;
  G.maxCombo = Math.max(G.maxCombo, G.combo);
  const m = multiplier();
  if (o.kind === "golden") {
    const pts = 50 * m; G.score += pts;
    floater(o.x, o.y - 18, "GOLDEN +" + pts, "#ffd94d", 24);
    burst(o.x, o.y, 24, "#ffd94d", 260, 0.55, 5); sfx.golden();
  } else if (o.kind === "shield") {
    G.player.shield = true; G.score += 25 * m;
    floater(o.x, o.y - 18, "SHIELD UP!", "#7fdcff", 22);
    burst(o.x, o.y, 18, "#7fdcff", 200, 0.5, 5); sfx.shield();
  } else {
    const pts = 10 * m; G.score += pts;
    floater(o.x, o.y - 16, "+" + pts + (m > 1 ? "  x" + m : ""), "#bdefff", 18);
    burst(o.x, o.y, 10, "#00AEEF", 170, 0.4, 4); sfx.collect(G.combo);
  }
}
function nearMiss(x, y) {
  const m = multiplier(), pts = 5 * m;
  G.score += pts; G.dodges++;
  G.combo++; G.comboTimer = Math.max(G.comboTimer, 1.6);
  G.maxCombo = Math.max(G.maxCombo, G.combo);
  floater(x, y - 30, "CLOSE! +" + pts, "#ffd94d", 18); sfx.nearMiss();
}

/* ---------- flow ---------- */
function resetRun() {
  G.elapsed = 0; G.timeLeft = ROUND_SECONDS; G.score = 0;
  G.combo = 0; G.comboTimer = 0; G.maxCombo = 0; G.lives = 3;
  G.orbsGot = 0; G.dodges = 0; G.dashes = 0;
  G.shake = 0; G.flash = 0; G.lastBeep = -1; G.beatTimer = 0;
  G.orbTimer = 0.2; G.goldenTimer = rand(9, 13); G.hazardTimer = 1.4; G.beamTimer = 5;
  G.shieldAt = [18, 42]; G.savedThisRun = false; G.newBest = false;
  G.orbs = []; G.hazards = []; G.beams = []; G.particles = []; G.floaters = [];
  G.player = newPlayer();
  G.pointer.x = G.player.x; G.pointer.y = G.player.y;
  for (let i = 0; i < 5; i++) spawnOrb("orb");
}
function startGame() {
  ensureAudio(); resetRun();
  G.state = "playing"; G.idleTimer = 0;
  showOnly(null); document.getElementById("demo-banner").hidden = true;
  document.getElementById("stage").classList.add("playing");
  sfx.go(); floater(W / 2, ARENA.y + 90, "GO! GRAB THE ORBS!", "#7fdcff", 30);
}
function startDemo() {
  resetRun(); G.state = "demo";
  showOnly(null); document.getElementById("stage").classList.add("playing");
  document.getElementById("demo-banner").hidden = false;
}
function toMenu() {
  G.state = "menu"; G.idleTimer = 0;
  G.orbs = []; G.hazards = []; G.beams = []; G.floaters = [];
  G.player = newPlayer();
  for (let i = 0; i < 5; i++) spawnOrb("orb");
  document.getElementById("stage").classList.remove("playing");
  document.getElementById("demo-banner").hidden = true;
  renderBoards(); showOnly("menu");
  document.getElementById("btn-play").focus({ preventScroll: true });
}
function endGame(reason) {
  G.endReason = reason;
  if (G.state === "demo") { toMenu(); return; }
  G.state = "gameover"; G.overIdle = 0;
  document.getElementById("stage").classList.remove("playing");
  G.newBest = G.score > best;
  if (G.newBest) { best = G.score; store.set("best", best); }
  const rank = rankFor(G.score);
  document.getElementById("over-kicker").textContent = reason === "ko" ? "KNOCKED OUT!" : "TIME UP!";
  const badge = document.getElementById("over-rank-badge");
  badge.textContent = rank;
  badge.className = "rank-badge " + (
    rank === "ROOKIE" ? "tier-rookie" : rank === "BRONZE" ? "tier-bronze" :
    rank === "SILVER" ? "tier-silver" : rank === "DIAMOND" ? "tier-diamond" :
    ["MASTER", "GRANDMASTER", "CHALLENGER"].includes(rank) ? "tier-elite" : "");
  document.getElementById("over-score").textContent = G.score.toLocaleString("en-US");
  document.getElementById("over-best-note").textContent =
    G.newBest ? "★ NEW PERSONAL BEST! ★" : (best > 0 ? "Your best: " + best.toLocaleString("en-US") : "");
  document.getElementById("stat-orbs").textContent = G.orbsGot;
  document.getElementById("stat-combo").textContent = G.maxCombo;
  document.getElementById("stat-dodges").textContent = G.dodges;
  document.getElementById("stat-dashes").textContent = G.dashes;
  const canSave = qualifies(G.score);
  document.getElementById("save-score").hidden = !canSave;
  if (canSave) document.getElementById("player-name").value = "";
  renderBoards();
  showOnly("gameover");
  const bigWin = G.newBest || ["DIAMOND", "MASTER", "GRANDMASTER", "CHALLENGER"].includes(rank);
  if (bigWin) confetti();
  sfx.over(bigWin);
  document.getElementById("btn-again").focus({ preventScroll: true });
}
function saveScore(name) {
  name = (name || "PLAYER").toUpperCase().replace(/[^A-Z0-9 _\-]/g, "").slice(0, 12) || "PLAYER";
  board.push({ name, score: G.score });
  board.sort((a, b) => b.score - a.score);
  board = board.slice(0, 5); store.set("board", board);
  G.savedThisRun = true;
  document.getElementById("save-score").hidden = true;
  renderBoards(name);
}

/* ---------- demo AI (attract mode) ---------- */
function aiControl(dt) {
  const pl = G.player;
  // score candidate targets: chase orbs, flee telegraphs
  let bestPt = { x: pl.x, y: pl.y }, bestVal = -Infinity;
  const nearestOrb = G.orbs.filter(o => o.kind !== "shield")
    .sort((a, b) => dist(pl.x, pl.y, a.x, a.y) - dist(pl.x, pl.y, b.x, b.y))[0];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    for (const d of [70, 150]) {
      const cx = clamp(pl.x + Math.cos(a) * d, ARENA.x + 24, ARENA.x + ARENA.w - 24);
      const cy = clamp(pl.y + Math.sin(a) * d, ARENA.y + 24, ARENA.y + ARENA.h - 24);
      let v = 0;
      if (nearestOrb) v -= dist(cx, cy, nearestOrb.x, nearestOrb.y) * 1.4;
      for (const hz of G.hazards) {
        const dd = dist(cx, cy, hz.x, hz.y), danger = hz.r + 46;
        if (dd < danger) v -= (danger - dd) * (hz.phase === "warn" ? 6 : 14);
      }
      for (const bm of G.beams) {
        const dd = bm.horiz ? Math.abs(cy - bm.pos) : Math.abs(cx - bm.pos);
        if (dd < bm.width / 2 + 44) v -= (bm.width / 2 + 44 - dd) * 8;
      }
      v += rand(0, 6); // a little life, not robotic
      if (v > bestVal) { bestVal = v; bestPt = { x: cx, y: cy }; }
    }
  }
  G.pointer.x = bestPt.x; G.pointer.y = bestPt.y; G.pointer.active = true;
  // dash out when a blast is about to land on us
  const inDanger = G.hazards.some(hz => hz.phase === "warn" && hz.t < 0.4 && dist(pl.x, pl.y, hz.x, hz.y) < hz.r + 10)
    || G.beams.some(bm => bm.phase === "warn" && bm.t < 0.4 &&
        (bm.horiz ? Math.abs(pl.y - bm.pos) : Math.abs(pl.x - bm.pos)) < bm.width / 2 + 10);
  if (inDanger) tryDash();
}

/* ---------- update ---------- */
function updateGame(dt) {
  const pl = G.player;
  G.elapsed += dt; G.timeLeft = Math.max(0, ROUND_SECONDS - G.elapsed);
  const t = G.elapsed / ROUND_SECONDS;

  // countdown beeps + heartbeat music pulse
  const sec = Math.ceil(G.timeLeft);
  if (sec <= 5 && sec > 0 && sec !== G.lastBeep) { G.lastBeep = sec; sfx.beep(); }
  G.beatTimer -= dt;
  if (G.beatTimer <= 0) { G.beatTimer = lerp(0.55, 0.38, t); G.beatHi = !G.beatHi; if (G.state === "playing") sfx.beat(G.beatHi); }

  // spawning — difficulty ramps every 10 seconds
  G.orbTimer -= dt;
  if (G.orbTimer <= 0) { G.orbTimer = lerp(0.95, 0.68, t); if (G.orbs.filter(o => o.kind === "orb").length < 7) spawnOrb("orb"); }
  G.goldenTimer -= dt;
  if (G.goldenTimer <= 0) { G.goldenTimer = rand(11, 15); spawnOrb("golden"); }
  if (G.shieldAt.length && G.elapsed >= G.shieldAt[0]) { G.shieldAt.shift(); spawnOrb("shield"); }
  G.hazardTimer -= dt;
  if (G.hazardTimer <= 0) { G.hazardTimer = lerp(1.7, 0.52, t) * rand(0.8, 1.2); spawnHazard(); if (t > 0.55 && rng() < 0.45) spawnHazard(); }
  if (G.elapsed > 20) { G.beamTimer -= dt; if (G.beamTimer <= 0) { G.beamTimer = lerp(4.6, 3.0, t) * rand(0.85, 1.15); spawnBeam(); } }

  // combo decay
  if (G.comboTimer > 0) { G.comboTimer -= dt; if (G.comboTimer <= 0) G.combo = 0; }

  // movement: follow pointer (mouse/touch) or keyboard
  let tx = pl.x, ty = pl.y, hasTarget = false;
  const kx = (G.keys.right ? 1 : 0) - (G.keys.left ? 1 : 0);
  const ky = (G.keys.down ? 1 : 0) - (G.keys.up ? 1 : 0);
  if (kx || ky) { tx = pl.x + kx * 200; ty = pl.y + ky * 200; hasTarget = true; }
  else if (G.pointer.active) { tx = G.pointer.x; ty = G.pointer.y; hasTarget = true; }
  const px = pl.x, py = pl.y;
  if (pl.dashT > 0) {
    pl.dashT -= dt;
    pl.x += pl.dashDx * 920 * dt; pl.y += pl.dashDy * 920 * dt;
    pl.trail.push({ x: pl.x, y: pl.y, life: 0.25 });
  } else if (hasTarget) {
    const k = Math.min(1, dt * 11);
    pl.x += (tx - pl.x) * k; pl.y += (ty - pl.y) * k;
  }
  pl.x = clamp(pl.x, ARENA.x + pl.r, ARENA.x + ARENA.w - pl.r);
  pl.y = clamp(pl.y, ARENA.y + pl.r, ARENA.y + ARENA.h - pl.r);
  pl.vx = dt > 0 ? (pl.x - px) / dt : 0; pl.vy = dt > 0 ? (pl.y - py) / dt : 0;
  if (Math.hypot(pl.vx, pl.vy) > 30) pl.face = Math.atan2(pl.vy, pl.vx);
  pl.invuln = Math.max(0, pl.invuln - dt);
  pl.dashCd = Math.max(0, pl.dashCd - dt);
  pl.trail = pl.trail.filter(s => (s.life -= dt) > 0);
  document.getElementById("btn-dash").classList.toggle("cooling", pl.dashCd > 0);

  // orbs: magnet + collect
  for (let i = G.orbs.length - 1; i >= 0; i--) {
    const o = G.orbs[i];
    o.pulse += dt * 5; o.life -= dt;
    const d = dist(pl.x, pl.y, o.x, o.y);
    if (d < 76 && d > 1) { o.x += (pl.x - o.x) / d * 190 * dt; o.y += (pl.y - o.y) / d * 190 * dt; }
    if (d < pl.r + o.r + 5) { collectOrb(o); G.orbs.splice(i, 1); continue; }
    if (o.life <= 0) G.orbs.splice(i, 1);
  }

  // hazards: warn -> blast -> fade
  for (let i = G.hazards.length - 1; i >= 0; i--) {
    const hz = G.hazards[i];
    hz.t -= dt;
    if (hz.phase === "warn" && hz.t <= 0) {
      hz.phase = "blast"; hz.t = 0.28; sfx.blast();
      burst(hz.x, hz.y, 14, "#ff8a5e", 260, 0.4, 4);
      const d = dist(pl.x, pl.y, hz.x, hz.y);
      if (d < hz.r + pl.r * 0.55) { hz.hitDone = true; damage(hz.x, hz.y); }
      else if (d < hz.r + 44) nearMiss(pl.x, pl.y);
    } else if (hz.phase === "blast") {
      if (!hz.hitDone && dist(pl.x, pl.y, hz.x, hz.y) < hz.r + pl.r * 0.55) { hz.hitDone = true; damage(hz.x, hz.y); }
      if (hz.t <= 0) { hz.phase = "fade"; hz.t = 0.3; }
    } else if (hz.phase === "fade" && hz.t <= 0) G.hazards.splice(i, 1);
  }

  // beams
  for (let i = G.beams.length - 1; i >= 0; i--) {
    const bm = G.beams[i];
    bm.t -= dt;
    const pd = bm.horiz ? Math.abs(pl.y - bm.pos) : Math.abs(pl.x - bm.pos);
    if (bm.phase === "warn" && bm.t <= 0) {
      bm.phase = "blast"; bm.t = 0.3; sfx.blast(); G.shake = Math.max(G.shake, 4);
      if (pd < bm.width / 2 + pl.r * 0.55) { bm.hitDone = true; damage(pl.x, pl.y); }
      else if (pd < bm.width / 2 + 42) nearMiss(pl.x, pl.y);
    } else if (bm.phase === "blast") {
      if (!bm.hitDone && pd < bm.width / 2 + pl.r * 0.55) { bm.hitDone = true; damage(pl.x, pl.y); }
      if (bm.t <= 0) { bm.phase = "fade"; bm.t = 0.25; }
    } else if (bm.phase === "fade" && bm.t <= 0) G.beams.splice(i, 1);
  }

  if (G.timeLeft <= 0 && G.state !== "gameover") endGame("time");
}

function updateFx(dt) {
  for (let i = G.particles.length - 1; i >= 0; i--) {
    const p = G.particles[i];
    p.life -= dt; p.vy += (p.grav || 0) * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.life <= 0) G.particles.splice(i, 1);
  }
  for (let i = G.floaters.length - 1; i >= 0; i--) {
    const f = G.floaters[i]; f.life -= dt; f.y -= 44 * dt;
    if (f.life <= 0) G.floaters.splice(i, 1);
  }
  G.shake = Math.max(0, G.shake - dt * 40);
  G.flash = Math.max(0, G.flash - dt * 1.4);
  for (const o of G.orbs) o.pulse += dt * 3;
}

function step(dt) {
  G.time += dt;
  if (G.state === "playing") updateGame(dt);
  else if (G.state === "demo") { aiControl(dt); updateGame(dt); }
  else if (G.state === "menu") {
    G.idleTimer += dt;
    G.player.y = ARENA.y + ARENA.h / 2 + Math.sin(G.time * 2) * 8;
    if (attractOn && G.idleTimer >= 10) startDemo();
  } else if (G.state === "gameover") {
    const typing = !document.getElementById("save-score").hidden &&
      (document.activeElement === document.getElementById("player-name") || document.getElementById("player-name").value.length > 0);
    if (!typing) G.overIdle += dt; else G.overIdle = 0;
    const remain = Math.ceil(20 - G.overIdle);
    document.getElementById("over-reset-note").textContent =
      remain > 0 ? "Next player in " + remain + "s — tap PLAY AGAIN to stay." : "";
    if (G.overIdle >= 20) toMenu();
  }
  updateFx(dt);
}

/* ---------- rendering ---------- */
const STARS = (() => {
  const r = mulberry32(1337), out = [];
  for (let i = 0; i < 46; i++)
    out.push({ x: ARENA.x + r() * ARENA.w, y: ARENA.y + r() * ARENA.h, r: 1.5 + r() * 2, tw: 0.6 + r() * 1.6, ph: r() * 6.28 });
  return out;
})();
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
function fitCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener("resize", fitCanvas); fitCanvas();

function drawPlayer(pl) {
  // dash trail
  for (const s of pl.trail) {
    ctx.globalAlpha = s.life * 1.6;
    ctx.fillStyle = "#00AEEF";
    ctx.beginPath(); ctx.arc(s.x, s.y, pl.r * 0.8, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // shadow
  ctx.fillStyle = "rgba(0,0,0,.35)";
  ctx.beginPath(); ctx.ellipse(pl.x, pl.y + pl.r + 4, pl.r * 0.9, 5, 0, 0, Math.PI * 2); ctx.fill();
  const blink = pl.invuln > 0 && pl.dashT <= 0 && Math.floor(G.time * 14) % 2 === 0;
  ctx.globalAlpha = blink ? 0.35 : 1;
  // body: Rifty, our original robot champion
  const g = ctx.createRadialGradient(pl.x - 6, pl.y - 8, 3, pl.x, pl.y, pl.r + 4);
  g.addColorStop(0, "#dff6ff"); g.addColorStop(0.45, "#4fd2ff"); g.addColorStop(1, "#0077b6");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(pl.x, pl.y, pl.r, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = "#eaf7ff"; ctx.stroke();
  // antenna
  ctx.strokeStyle = "#eaf7ff"; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(pl.x, pl.y - pl.r); ctx.lineTo(pl.x, pl.y - pl.r - 7); ctx.stroke();
  ctx.fillStyle = "#ffd94d";
  ctx.beginPath(); ctx.arc(pl.x, pl.y - pl.r - 9, 3.2, 0, Math.PI * 2); ctx.fill();
  // visor toward facing
  const vx = pl.x + Math.cos(pl.face) * 6, vy = pl.y + Math.sin(pl.face) * 5;
  ctx.fillStyle = "#041a2e";
  ctx.beginPath(); ctx.ellipse(vx, vy, 8.5, 6, pl.face, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#7fdcff";
  ctx.beginPath(); ctx.arc(vx + Math.cos(pl.face) * 2, vy + Math.sin(pl.face) * 2 - 1, 2.6, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  // shield ring
  if (pl.shield) {
    ctx.strokeStyle = "rgba(127,220,255,.9)"; ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]); ctx.lineDashOffset = -G.time * 30;
    ctx.beginPath(); ctx.arc(pl.x, pl.y, pl.r + 8, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
  }
  // dash cooldown arc
  if ((G.state === "playing" || G.state === "demo") && pl.dashCd > 0) {
    ctx.strokeStyle = "rgba(255,217,77,.85)"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(pl.x, pl.y, pl.r + 13, -Math.PI / 2, -Math.PI / 2 + (1 - pl.dashCd / 1.15) * Math.PI * 2); ctx.stroke();
  }
}

function draw() {
  ctx.save();
  if (G.shake > 0) ctx.translate(rand(-G.shake, G.shake) * 0.5, rand(-G.shake, G.shake) * 0.5);
  // background
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#07263f"); bg.addColorStop(1, "#020d18");
  ctx.fillStyle = bg; ctx.fillRect(-20, -20, W + 40, H + 40);
  // arena
  ctx.fillStyle = "#041a2e";
  ctx.strokeStyle = "rgba(0,174,239,.75)"; ctx.lineWidth = 3;
  roundRect(ARENA.x, ARENA.y, ARENA.w, ARENA.h, 18); ctx.fill(); ctx.stroke();
  ctx.save();
  roundRect(ARENA.x, ARENA.y, ARENA.w, ARENA.h, 18); ctx.clip();
  // ambient arena stars (precomputed, twinkle only — zero per-frame cost)
  for (const s of STARS) {
    ctx.globalAlpha = 0.25 + 0.2 * Math.sin(G.time * s.tw + s.ph);
    ctx.fillStyle = "#7fdcff";
    ctx.fillRect(s.x, s.y, s.r, s.r);
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = "rgba(127,220,255,.07)"; ctx.lineWidth = 1;
  for (let x = ARENA.x + 48; x < ARENA.x + ARENA.w; x += 48) { ctx.beginPath(); ctx.moveTo(x, ARENA.y); ctx.lineTo(x, ARENA.y + ARENA.h); ctx.stroke(); }
  for (let y = ARENA.y + 48; y < ARENA.y + ARENA.h; y += 48) { ctx.beginPath(); ctx.moveTo(ARENA.x, y); ctx.lineTo(ARENA.x + ARENA.w, y); ctx.stroke(); }
  // center emblem (original rift diamond)
  const cx = W / 2, cy = ARENA.y + ARENA.h / 2;
  ctx.strokeStyle = "rgba(0,174,239,.22)"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, cy, 74, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx, cy - 46); ctx.lineTo(cx + 46, cy); ctx.lineTo(cx, cy + 46); ctx.lineTo(cx - 46, cy); ctx.closePath(); ctx.stroke();

  // beams (under hazards)
  for (const bm of G.beams) {
    const a = bm.phase === "warn" ? 0.14 + 0.3 * (1 - bm.t / bm.warnDur) : bm.phase === "blast" ? 0.9 : 0.3 * (bm.t / 0.25);
    ctx.fillStyle = bm.phase === "blast" ? "rgba(255,90,90," + a + ")" : "rgba(255,77,94," + a + ")";
    if (bm.horiz) ctx.fillRect(ARENA.x, bm.pos - bm.width / 2, ARENA.w, bm.width);
    else ctx.fillRect(bm.pos - bm.width / 2, ARENA.y, bm.width, ARENA.h);
    ctx.strokeStyle = "rgba(255,138,148,.9)"; ctx.lineWidth = 2; ctx.setLineDash([10, 8]);
    ctx.beginPath();
    if (bm.horiz) { ctx.moveTo(ARENA.x, bm.pos); ctx.lineTo(ARENA.x + ARENA.w, bm.pos); }
    else { ctx.moveTo(bm.pos, ARENA.y); ctx.lineTo(bm.pos, ARENA.y + ARENA.h); }
    ctx.stroke(); ctx.setLineDash([]);
  }

  // hazards
  for (const hz of G.hazards) {
    if (hz.phase === "warn") {
      const p = 1 - hz.t / hz.warnDur;
      ctx.fillStyle = "rgba(255,77,94," + (0.13 + 0.17 * p) + ")";
      ctx.beginPath(); ctx.arc(hz.x, hz.y, hz.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(255,77,94,.4)";
      ctx.beginPath(); ctx.arc(hz.x, hz.y, hz.r * p, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#ff4d5e"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(hz.x, hz.y, hz.r, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = "#ffd94d"; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(hz.x, hz.y, hz.r + 5, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2); ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.font = "900 20px 'Segoe UI',system-ui,sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("!", hz.x, hz.y);
    } else if (hz.phase === "blast") {
      ctx.fillStyle = "rgba(255,160,80,.85)";
      ctx.beginPath(); ctx.arc(hz.x, hz.y, hz.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.9)";
      ctx.beginPath(); ctx.arc(hz.x, hz.y, hz.r * 0.55, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.strokeStyle = "rgba(255,138,94," + (hz.t / 0.3) + ")"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(hz.x, hz.y, hz.r * (1.25 - hz.t / 0.3 * 0.25), 0, Math.PI * 2); ctx.stroke();
    }
  }

  // orbs
  for (const o of G.orbs) {
    const pr = o.r + Math.sin(o.pulse) * 2;
    const fade = o.life < 2 ? (Math.sin(G.time * 16) > 0 ? 1 : 0.3) : 1;
    ctx.globalAlpha = fade;
    if (o.kind === "golden") {
      ctx.fillStyle = "rgba(255,217,77,.3)";
      ctx.beginPath(); ctx.arc(o.x, o.y, pr + 9, 0, Math.PI * 2); ctx.fill();
      star(o.x, o.y, pr + 3, "#ffd94d", "#fff3b0");
    } else if (o.kind === "shield") {
      ctx.strokeStyle = "#7fdcff"; ctx.lineWidth = 3;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2 + G.time * 2;
        const hx = o.x + Math.cos(a) * (pr + 3), hy = o.y + Math.sin(a) * (pr + 3);
        i === 0 ? ctx.moveTo(hx, hy) : ctx.lineTo(hx, hy);
      }
      ctx.closePath(); ctx.stroke();
      ctx.fillStyle = "#dff6ff";
      ctx.beginPath(); ctx.arc(o.x, o.y, 5, 0, Math.PI * 2); ctx.fill();
    } else {
      const g = ctx.createRadialGradient(o.x - 3, o.y - 3, 1, o.x, o.y, pr + 3);
      g.addColorStop(0, "#ffffff"); g.addColorStop(0.4, "#7fdcff"); g.addColorStop(1, "#0083c7");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(o.x, o.y, pr, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 1.6; ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  drawPlayer(G.player);

  // particles
  for (const p of G.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
  ctx.restore(); // un-clip arena

  // floaters
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (const f of G.floaters) {
    ctx.globalAlpha = Math.min(1, f.life / (f.maxLife * 0.5));
    ctx.font = "900 " + f.size + "px 'Segoe UI',system-ui,sans-serif";
    ctx.lineWidth = 4; ctx.strokeStyle = "rgba(2,13,24,.85)";
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;

  if (G.state === "playing" || G.state === "demo" || G.state === "paused") drawHUD();
  ctx.restore();

  // full-screen fx
  if (G.flash > 0) { ctx.fillStyle = "rgba(255,40,60," + G.flash * 0.5 + ")"; ctx.fillRect(0, 0, W, H); }
  if ((G.state === "playing") && G.lives === 1) {
    const a = 0.12 + 0.08 * Math.sin(G.time * 6);
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.75);
    vg.addColorStop(0, "rgba(255,0,40,0)"); vg.addColorStop(1, "rgba(255,0,40," + a + ")");
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  }
  if (G.state === "playing" && G.timeLeft <= 3.05 && G.timeLeft > 0) {
    ctx.font = "900 110px 'Segoe UI',system-ui,sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.lineWidth = 10; ctx.strokeStyle = "rgba(2,13,24,.8)";
    const n = String(Math.ceil(G.timeLeft));
    ctx.strokeText(n, W / 2, H / 2); ctx.fillStyle = "#ffd94d"; ctx.fillText(n, W / 2, H / 2);
  }
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function star(x, y, r, fill, core) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.5, a = i / 10 * Math.PI * 2 - Math.PI / 2 + G.time * 2;
    const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
    i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  ctx.fillStyle = core; ctx.beginPath(); ctx.arc(x, y, r * 0.3, 0, Math.PI * 2); ctx.fill();
}
function drawHUD() {
  ctx.textBaseline = "middle";
  // score (top-left)
  ctx.textAlign = "left";
  ctx.font = "900 34px 'Segoe UI',system-ui,sans-serif";
  ctx.lineWidth = 6; ctx.strokeStyle = "rgba(2,13,24,.85)";
  const s = G.score.toLocaleString("en-US");
  ctx.strokeText(s, 30, 32); ctx.fillStyle = "#fff"; ctx.fillText(s, 30, 32);
  ctx.font = "700 13px 'Segoe UI',system-ui,sans-serif"; ctx.fillStyle = "#9fd3ef";
  ctx.fillText("SCORE", 31, 56);
  // combo
  const m = multiplier();
  if (G.combo > 0) {
    ctx.font = "900 22px 'Segoe UI',system-ui,sans-serif";
    ctx.fillStyle = m >= 4 ? "#ffd94d" : "#7fdcff";
    ctx.fillText("COMBO " + G.combo + "  x" + m, 150, 34);
    ctx.fillStyle = "rgba(127,220,255,.25)"; ctx.fillRect(150, 48, 120, 6);
    ctx.fillStyle = "#ffd94d"; ctx.fillRect(150, 48, 120 * clamp(G.comboTimer / 2.6, 0, 1), 6);
  }
  // timer bar (top-center)
  const tw = 340, tx = W / 2 - tw / 2;
  ctx.fillStyle = "rgba(127,220,255,.2)"; roundRect(tx, 16, tw, 18, 9); ctx.fill();
  const frac = G.timeLeft / ROUND_SECONDS;
  ctx.fillStyle = G.timeLeft <= 10 ? "#ff4d5e" : "#00AEEF";
  if (frac > 0) { roundRect(tx, 16, Math.max(18, tw * frac), 18, 9); ctx.fill(); }
  ctx.font = "900 24px 'Segoe UI',system-ui,sans-serif"; ctx.textAlign = "center";
  ctx.lineWidth = 5; ctx.strokeStyle = "rgba(2,13,24,.85)";
  const ts = Math.ceil(G.timeLeft) + "s";
  ctx.strokeText(ts, W / 2, 52); ctx.fillStyle = G.timeLeft <= 10 ? "#ff8a94" : "#fff"; ctx.fillText(ts, W / 2, 52);
  // hearts (top-right, left of utility buttons)
  ctx.textAlign = "right"; ctx.font = "26px 'Segoe UI',system-ui,sans-serif";
  let hearts = "";
  for (let i = 0; i < 3; i++) hearts += i < G.lives ? "❤" : "♡";
  ctx.lineWidth = 5; ctx.strokeText(hearts, W - 140, 32);
  ctx.fillStyle = "#ff4d5e"; ctx.fillText(hearts, W - 140, 32);
  if (G.player.shield) {
    ctx.font = "700 13px 'Segoe UI',system-ui,sans-serif"; ctx.fillStyle = "#7fdcff";
    ctx.fillText("SHIELD ON", W - 140, 56);
  }
}

/* ---------- DOM / overlays ---------- */
const $ = id => document.getElementById(id);
function showOnly(name) {
  $("menu").hidden = name !== "menu";
  $("gameover").hidden = name !== "gameover";
  $("paused").hidden = name !== "paused";
  if (name !== null) $("demo-banner").hidden = true;
}
function boardHTML(highlightName) {
  if (!board.length) return '<li class="empty">No legends yet — be the first!</li>';
  return board.map((e, i) =>
    '<li class="' + (highlightName && e.name === highlightName && G.savedThisRun ? "you" : "") + '">' +
    '<span class="nm">' + (i + 1) + ". " + escapeHTML(e.name) + '</span>' +
    '<span class="sc">' + e.score.toLocaleString("en-US") + "</span></li>").join("");
}
function escapeHTML(s) { return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function renderBoards(highlightName) {
  $("menu-board").innerHTML = boardHTML(highlightName);
  $("over-board").innerHTML = boardHTML(highlightName);
  $("menu-best").textContent = best.toLocaleString("en-US");
  $("menu-best-rank").textContent = best > 0 ? "Rank: " + rankFor(best) + " — can you beat it?" : "No runs yet — be the first legend.";
}
function setMute(m) {
  muted = m; store.set("muted", m);
  $("btn-mute").innerHTML = m ? "&#128263;" : "&#128266;";
  if (masterGain) masterGain.gain.value = m ? 0 : 0.5;
}
function setAttract(on) {
  attractOn = on; store.set("attract", on);
  $("btn-attract").textContent = "Attract demo: " + (on ? "ON" : "OFF");
  $("btn-attract").setAttribute("aria-pressed", String(on));
}
function pauseGame() {
  if (G.state !== "playing") return;
  G.prevState = G.state; G.state = "paused"; showOnly("paused");
  $("btn-resume").focus({ preventScroll: true });
}
function resumeGame() {
  if (G.state !== "paused") return;
  G.state = G.prevState; showOnly(null);
  $("stage").classList.add("playing");
}

/* ---------- input ---------- */
function toLogical(e) {
  const r = canvas.getBoundingClientRect();
  const cx = (e.touches ? e.touches[0].clientX : e.clientX);
  const cy = (e.touches ? e.touches[0].clientY : e.clientY);
  return { x: (cx - r.left) / r.width * W, y: (cy - r.top) / r.height * H };
}
function noteInteraction() {
  G.idleTimer = 0;
  if (G.state === "gameover") G.overIdle = 0;
}
canvas.addEventListener("pointermove", e => {
  const p = toLogical(e); G.pointer.x = p.x; G.pointer.y = p.y; G.pointer.active = true;
  noteInteraction();
});
let touchStart = null;
canvas.addEventListener("pointerdown", e => {
  ensureAudio(); noteInteraction();
  const p = toLogical(e); G.pointer.x = p.x; G.pointer.y = p.y; G.pointer.active = true;
  touchStart = { t: performance.now(), x: p.x, y: p.y };
  if (G.state === "demo") { startGame(); return; }       // tap-to-play promise
  if (G.state === "playing" && e.pointerType === "mouse") tryDash();
});
canvas.addEventListener("pointerup", e => {
  if (G.state === "playing" && e.pointerType === "touch" && touchStart) {
    const p = toLogical(e);
    if (performance.now() - touchStart.t < 220 && dist(p.x, p.y, touchStart.x, touchStart.y) < 26) tryDash();
  }
  touchStart = null;
});
$("btn-dash").addEventListener("pointerdown", e => { e.preventDefault(); ensureAudio(); if (G.state === "playing") tryDash(); });
window.addEventListener("keydown", e => {
  noteInteraction(); ensureAudio();
  const k = e.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
  if (k === "arrowleft" || k === "a") G.keys.left = true;
  if (k === "arrowright" || k === "d") G.keys.right = true;
  if (k === "arrowup" || k === "w") G.keys.up = true;
  if (k === "arrowdown" || k === "s") G.keys.down = true;
  if (k === " ") { if (G.state === "playing") tryDash(); else if (G.state === "menu") startGame(); else if (G.state === "demo") startGame(); }
  if (k === "enter") { if (G.state === "menu") startGame(); else if (G.state === "gameover" && document.activeElement !== $("player-name")) startGame(); }
  if (k === "r" && G.state === "gameover") startGame();
  if (k === "p" || k === "escape") { G.state === "paused" ? resumeGame() : pauseGame(); }
});
window.addEventListener("keyup", e => {
  const k = e.key.toLowerCase();
  if (k === "arrowleft" || k === "a") G.keys.left = false;
  if (k === "arrowright" || k === "d") G.keys.right = false;
  if (k === "arrowup" || k === "w") G.keys.up = false;
  if (k === "arrowdown" || k === "s") G.keys.down = false;
});
document.addEventListener("visibilitychange", () => { if (document.hidden) pauseGame(); });
document.addEventListener("pointerdown", noteInteraction);

$("btn-play").addEventListener("click", startGame);
$("btn-again").addEventListener("click", startGame);
$("btn-menu").addEventListener("click", toMenu);
$("btn-resume").addEventListener("click", resumeGame);
$("btn-quit").addEventListener("click", toMenu);
$("btn-pause").addEventListener("click", () => { G.state === "paused" ? resumeGame() : pauseGame(); });
$("btn-mute").addEventListener("click", () => { ensureAudio(); setMute(!muted); });
$("btn-attract").addEventListener("click", () => setAttract(!attractOn));
$("btn-reset-board").addEventListener("click", () => {
  board = SEED_BOARD.slice(); best = 0; store.set("board", board); store.set("best", 0); renderBoards();
});
$("save-score").addEventListener("submit", e => { e.preventDefault(); saveScore($("player-name").value); });

/* ---------- main loop: fixed-step-ish, dt clamped for 60fps stability ---------- */
let lastTs = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  if (!lastTs) lastTs = ts;
  let dt = (ts - lastTs) / 1000; lastTs = ts;
  dt = Math.min(dt, 1 / 30);            // tab-switch / hiccup guard
  if (G.state !== "paused") step(dt);
  draw();
}

/* ---------- boot ---------- */
setMute(muted); setAttract(attractOn);
toMenu();
if (params.get("demo") === "1") startDemo();
requestAnimationFrame(frame);

/* ---------- test/QC hooks (used by headless verification; harmless in production) ---------- */
window.RiftRush = {
  G, startGame, startDemo, toMenu, tryDash, endGame, saveScore, rankFor, multiplier,
  stepFor(seconds, dt) { const h = dt || 1 / 60; for (let t = 0; t < seconds; t += h) step(h); },
  setSeed(s) { rng = mulberry32(s); },
  get board() { return board; }, get best() { return best; }
};
