// Lanterndeep — The Cartographer's Descent.
// Boot, the frame loop, screen flow, and the wiring between input, world,
// rendering and sound. Descend, chart the maze by lantern light, recover the
// Star Shards, unseal the Exit Gate, and do not let the oil run dry.

import { createRun, startDepth, updateWorld, dropChalkMark, fireCompassPulse, finishDepth, shardsHeld, teleportPlayer, say } from './world.js';
import { bfsField, pathCells, cellCenter } from './maze-gen.js';
import { createInput } from './input.js';
import { createLanternAudio } from './audio.js';
import {
  VIEW, drawScene, drawHud, drawSidePanel, layoutButtons,
  drawTitleScreen, drawDepthComplete, drawGameOver, drawPaused, drawHelp,
} from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = createInput(canvas, VIEW);
const audio = createLanternAudio();

function fitCanvasToWindow() {
  const scale = Math.min(window.innerWidth / VIEW.w, window.innerHeight / VIEW.h);
  canvas.style.width = `${Math.floor(VIEW.w * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW.h * scale)}px`;
}
window.addEventListener('resize', fitCanvasToWindow);
fitCanvasToWindow();

const params = new URLSearchParams(window.location.search);
const seedBase = params.get('seed') || `descent-${Math.floor(Math.random() * 1e9)}`;
const G = createRun(seedBase);
loadBest();
startDepth(G, 1);
// Title backdrop: stand mid-maze with a charted neighbourhood, so the first
// thing a player sees is the labyrinth itself, not an empty corner.
{
  const midX = Math.floor(G.cfg.cellsW / 2);
  const midY = Math.floor(G.cfg.cellsH / 2);
  const c = cellCenter(midX, midY);
  teleportPlayer(G, c.x, c.y);
  G.player.face = -0.6;
  G.message.t = 0;
}
G.screen = 'title';

function loadBest() {
  try {
    G.bestScore = Number(window.localStorage.getItem('lanterndeep-best-score')) || 0;
    G.bestDepth = Number(window.localStorage.getItem('lanterndeep-best-depth')) || 0;
  } catch { /* sandboxed storage may refuse; the game must not care */ }
}
function saveBest() {
  try {
    window.localStorage.setItem('lanterndeep-best-score', String(G.bestScore));
    window.localStorage.setItem('lanterndeep-best-depth', String(G.bestDepth));
  } catch { /* see above */ }
}

function beginDescent() {
  audio.ensureStarted();
  audio.uiClick();
  G.score = 0;
  G.totalTime = 0;
  G.chalk = 12;
  G.compass = 3;
  startDepth(G, 1);
  G.screen = 'playing';
}

function descendDeeper() {
  audio.ensureStarted();
  audio.uiClick();
  startDepth(G, G.depth + 1);
  G.screen = 'playing';
}

function handleWorldEvents(events) {
  for (const e of events) {
    if (e === 'step') audio.footstep(false);
    else if (e === 'stepSprint') audio.footstep(true);
    else if (e === 'shard') audio.shardChime(shardsHeld(G));
    else if (e === 'brazier') audio.brazierWhoosh();
    else if (e === 'gateSealed') audio.gateSealed();
    else if (e === 'gateOpen') audio.gateOpenSwell();
    else if (e === 'wardenHit') audio.wardenSting();
    else if (e === 'chalk') audio.chalkMark();
    else if (e === 'compass') audio.compassPulse();
    else if (e === 'depthComplete') {
      finishDepth(G);
      saveBest();
      audio.depthFanfare();
      G.screen = 'complete';
    } else if (e === 'lanternDied') {
      G.deathReason = 'The oil is gone, and the dark keeps its map';
      G.bestScore = Math.max(G.bestScore, G.score);
      G.bestDepth = Math.max(G.bestDepth, G.depth);
      saveBest();
      audio.lanternDying();
      G.screen = 'gameover';
    }
  }
}

function buttonAt(x, y) {
  return layoutButtons(G).find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) || null;
}

function activateButton(id) {
  if (id === 'descend' || id === 'restart') beginDescent();
  else if (id === 'next') descendDeeper();
  else if (id === 'resume' || id === 'close') { audio.uiClick(); G.screen = 'playing'; }
}

function handleClicks() {
  for (const click of input.takeClicks()) {
    audio.ensureStarted();
    if (G.screen !== 'playing') {
      const b = buttonAt(click.x, click.y);
      if (b) activateButton(b.id);
      continue;
    }
    const events = [];
    if (click.button === 2) {
      fireCompassPulse(G, events);
    } else if (click.button === 0) {
      if (click.x >= VIEW.panelX) {
        // Clicking the parchment pings the compass: the map answers.
        fireCompassPulse(G, events);
      } else if (click.y > VIEW.hudH) {
        dropChalkMark(G, events);
      }
    }
    handleWorldEvents(events);
  }
}

function handleKeys() {
  if (input.wasPressed('KeyM')) {
    G.muted = audio.toggleMute();
    say(G, G.muted ? 'Sound off' : 'Sound on', 1.2);
  }
  if (G.screen === 'title') {
    if (input.wasPressed('Enter', 'Space')) beginDescent();
    return;
  }
  if (G.screen === 'complete') {
    if (input.wasPressed('Enter', 'Space')) descendDeeper();
    return;
  }
  if (G.screen === 'gameover') {
    if (input.wasPressed('Enter', 'KeyR', 'Space')) beginDescent();
    return;
  }
  if (G.screen === 'paused') {
    if (input.wasPressed('KeyP', 'Escape', 'Enter')) G.screen = 'playing';
    else if (input.wasPressed('KeyR')) beginDescent();
    return;
  }
  if (G.screen === 'help') {
    if (input.wasPressed('KeyH', 'Escape', 'Enter')) G.screen = 'playing';
    return;
  }
  // playing
  if (input.wasPressed('KeyP', 'Escape')) { G.screen = 'paused'; return; }
  if (input.wasPressed('KeyH')) { G.screen = 'help'; return; }
  const events = [];
  if (input.wasPressed('Space')) dropChalkMark(G, events);
  if (input.wasPressed('KeyE')) fireCompassPulse(G, events);
  handleWorldEvents(events);
}

let last = performance.now();
function frame(nowMs) {
  const now = nowMs / 1000;
  const dt = Math.min(0.05, Math.max(0, (nowMs - last) / 1000));
  last = nowMs;

  handleClicks();
  handleKeys();

  if (G.screen === 'playing') {
    const events = [];
    updateWorld(G, dt, input.moveVector(), input.isDown('ShiftLeft', 'ShiftRight'), events);
    handleWorldEvents(events);
    audio.tickAmbience(dt);
  }
  G.shake = Math.max(0, G.shake - dt * 26);
  G.redFlash = Math.max(0, G.redFlash - dt * 1.8);
  G.whiteFlash = Math.max(0, G.whiteFlash - dt * 1.4);
  if (G.screen !== 'playing' && G.message.t > 0) G.message.t -= dt;

  // Title shows the living maze behind the words; other screens keep the
  // depth, HUD and parchment visible around their panels.
  drawScene(ctx, G, now, input.mouse);
  if (G.screen !== 'title') {
    drawHud(ctx, G, now);
    drawSidePanel(ctx, G, now);
  }
  if (G.screen === 'title') drawTitleScreen(ctx, G, now, input.mouse);
  else if (G.screen === 'complete') drawDepthComplete(ctx, G, now, input.mouse);
  else if (G.screen === 'gameover') drawGameOver(ctx, G, now, input.mouse);
  else if (G.screen === 'paused') drawPaused(ctx, G, now, input.mouse);
  else if (G.screen === 'help') drawHelp(ctx, G, now, input.mouse);

  input.endFrame();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Staging hooks for screenshots and playtests: read state, start a seeded
// run, walk the true path to a cell (charting the map honestly on the way),
// collect shards, open the gate, finish the depth, set the oil.
window.__lanterndeep = {
  state() {
    return {
      screen: G.screen, depth: G.depth, seed: G.seedBase,
      time: Math.round(G.time * 10) / 10, steps: G.steps,
      oil: Math.round(G.oil), score: G.score,
      shards: `${shardsHeld(G)}/${G.shards.length}`, gateOpen: G.gate.open,
      player: { x: Math.round(G.player.x * 100) / 100, y: Math.round(G.player.y * 100) / 100 },
      gate: { x: G.gate.x, y: G.gate.y },
      shardCells: G.shards.map((s) => ({ x: s.x, y: s.y, taken: s.taken })),
      braziers: G.braziers.map((b) => ({ x: b.x, y: b.y })),
      wardens: G.wardens.map((w) => ({ x: Math.round(w.x * 10) / 10, y: Math.round(w.y * 10) / 10, hunting: w.hunting })),
      exploredPct: Math.round((G.exploredCount / (G.maze.tilesW * G.maze.tilesH)) * 100),
      chalk: G.chalk, compass: G.compass,
    };
  },
  start(seed) {
    if (seed) G.seedBase = seed;
    beginDescent();
    return this.state();
  },
  toDepth(n) { startDepth(G, n); G.screen = 'playing'; return this.state(); },
  teleport(x, y) { teleportPlayer(G, x, y); return this.state(); },
  // Walk the shortest corridor path to a cell, charting everything the
  // lantern passes and counting the steps and seconds it would have taken.
  walkPathToCell(cx, cy) {
    const pcx = Math.max(0, Math.floor((G.player.x - 0.5) / 2));
    const pcy = Math.max(0, Math.floor((G.player.y - 0.5) / 2));
    const field = bfsField(G.maze, pcx, pcy);
    const cells = pathCells(G.maze, field, pcx, pcy, cx, cy);
    for (const cell of cells) {
      const c = cellCenter(cell.x, cell.y);
      teleportPlayer(G, c.x, c.y);
      G.steps += 4;
      G.distAcc += 2;
      G.time += 1.15;
      G.oil = Math.max(8, G.oil - 0.55);
    }
    return this.state();
  },
  collectShard(i) {
    const s = G.shards[i];
    if (s && !s.taken) {
      this.walkPathToCell(s.cx, s.cy);
      const events = [];
      updateWorld(G, 0.016, { x: 0, y: 0 }, false, events);
      handleWorldEvents(events);
    }
    return this.state();
  },
  collectAllShards() {
    for (let i = 0; i < G.shards.length; i++) {
      if (!G.shards[i].taken) this.collectShard(i);
      // Let the pickup logic run for a beat at each shard.
      const events = [];
      updateWorld(G, 0.016, { x: 0, y: 0 }, false, events);
      handleWorldEvents(events);
    }
    return this.state();
  },
  goToGate() { return this.walkPathToCell(G.gate.cx, G.gate.cy); },
  // Walk to a cell a few corridors short of the gate and face it, so the
  // opened gate can be admired (or photographed) without stepping through.
  approachGate(cellsBack = 2) {
    const field = bfsField(G.maze, G.gate.cx, G.gate.cy);
    let best = null;
    for (let y = 0; y < G.maze.cellsH; y++) {
      for (let x = 0; x < G.maze.cellsW; x++) {
        if (field.dist[y * G.maze.cellsW + x] !== cellsBack) continue;
        const c = cellCenter(x, y);
        const d = Math.hypot(c.x - G.player.x, c.y - G.player.y);
        if (!best || d < best.d) best = { x, y, d };
      }
    }
    if (best) {
      this.walkPathToCell(best.x, best.y);
      G.player.face = Math.atan2(G.gate.y - G.player.y, G.gate.x - G.player.x);
    }
    return this.state();
  },
  finishDepthNow() {
    const events = [];
    teleportPlayer(G, G.gate.x, G.gate.y);
    updateWorld(G, 0.016, { x: 0, y: 0 }, false, events);
    handleWorldEvents(events);
    return this.state();
  },
  setOil(v) { G.oil = v; return this.state(); },
  dropChalk() { const e = []; dropChalkMark(G, e); return this.state(); },
  compass() { const e = []; fireCompassPulse(G, e); handleWorldEvents(e); return this.state(); },
  face(angle) { G.player.face = angle; return this.state(); },
};
