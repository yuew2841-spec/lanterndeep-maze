// The living depth: state creation and simulation. Movement with wall
// collision, lantern oil, Star Shards, the sealed Exit Gate, braziers that
// refill the lamp, patrolling Wardens, chalk marks and compass pulses.
// Simulation emits named events; main.js turns them into sound and screens.

import { carveMaze, bfsField, pathCells, farthestCell, chooseSpreadCells, isWallTile, cellCenter, tileToCell } from './maze-gen.js';
import { depthConfig, depthScore } from './levels.js';
import { makeRng, clamp, dist2 } from './rng.js';

export const PLAYER_RADIUS = 0.30;
const WALK_SPEED = 3.65;      // tiles per second
const SPRINT_SPEED = 5.55;
const ACCEL = 26;

export function createRun(seedBase) {
  return {
    screen: 'title',           // title | playing | paused | help | complete | gameover
    seedBase,
    depth: 1,
    score: 0,
    bestScore: 0,
    bestDepth: 0,
    totalTime: 0,
    muted: false,
    shake: 0,
    redFlash: 0,
    whiteFlash: 0,
    message: { text: '', t: 0 },
    floaters: [],
    particles: [],
    lastSummary: null,
    deathReason: '',
    cfg: null, maze: null, player: null,
    shards: [], braziers: [], wardens: [], gate: null,
    chalkMarks: [], chalk: 12, compass: 3, compassTimer: 0,
    oil: 100, stamina: 1, time: 0, steps: 0, distAcc: 0,
    explored: null, exploredCount: 0,
    gateWarnAt: -9, lowOilWarned: false,
  };
}

export function startDepth(G, depth) {
  const cfg = depthConfig(depth);
  const seed = `${G.seedBase}-depth-${depth}`;
  const maze = carveMaze(cfg.cellsW, cfg.cellsH, seed, cfg.braid);
  const rng = makeRng(`${seed}-placement`);
  const fromStart = bfsField(maze, 0, 0);
  const gateCell = farthestCell(maze, fromStart.dist);
  const taken = new Set([0, gateCell.y * cfg.cellsW + gateCell.x]);

  const shardCells = chooseSpreadCells(maze, fromStart.dist, cfg.shards, rng, {
    minStartDist: Math.floor(gateCell.d * 0.35), preferDeadEnds: true, taken,
  });
  const brazierCells = chooseSpreadCells(maze, fromStart.dist, cfg.braziers, rng, {
    minStartDist: 4, preferDeadEnds: false, taken,
  });
  const wardenCells = chooseSpreadCells(maze, fromStart.dist, cfg.wardens, rng, {
    minStartDist: Math.floor(gateCell.d * 0.45), preferDeadEnds: false, taken: new Set(taken),
  });

  G.depth = depth;
  G.cfg = cfg;
  G.maze = maze;
  const start = cellCenter(0, 0);
  G.player = {
    x: start.x, y: start.y, vx: 0, vy: 0,
    face: Math.PI / 4, moving: 0, stepPhase: 0, invuln: 0, stepAcc: 0,
  };
  G.gate = { cx: gateCell.x, cy: gateCell.y, ...cellCenter(gateCell.x, gateCell.y), open: false, seen: false, openAnim: 0 };
  G.shards = shardCells.map((c, i) => ({ cx: c.x, cy: c.y, ...cellCenter(c.x, c.y), taken: false, seen: false, phase: i * 1.7 }));
  G.braziers = brazierCells.map((c) => ({ cx: c.x, cy: c.y, ...cellCenter(c.x, c.y), fuel: 1, seen: false, flare: 0 }));
  G.wardens = wardenCells.map((c, i) => ({
    x: cellCenter(c.x, c.y).x, y: cellCenter(c.x, c.y).y,
    cx: c.x, cy: c.y, path: [], pathI: 0, repath: i * 0.4, phase: rng.range(0, 6.28),
    hunting: false, rng: makeRng(`${seed}-warden-${i}`),
  }));
  G.chalkMarks = [];
  G.chalk = Math.max(G.chalk, 10);
  G.compass = Math.max(G.compass, 2);
  G.compassTimer = 0;
  G.oil = 100;
  G.stamina = 1;
  G.time = 0;
  G.steps = 0;
  G.distAcc = 0;
  G.explored = new Uint8Array(maze.tilesW * maze.tilesH);
  G.exploredCount = 0;
  G.lowOilWarned = false;
  G.floaters = [];
  G.particles = [];
  markExplored(G);
  say(G, `Depth ${depth} — ${cfg.name}`, 3.2);
  return G;
}

export function say(G, text, seconds = 2.4) {
  G.message = { text, t: seconds };
}

export function shardsHeld(G) { return G.shards.filter((s) => s.taken).length; }

export function objectiveText(G) {
  const held = shardsHeld(G);
  if (!G.gate.open) return `Recover ${G.shards.length} Star Shards  (${held}/${G.shards.length})  —  then reach the Exit Gate`;
  return 'The Exit Gate stands open — follow its light and descend';
}

// Line of sight between two tile-space points, sampled finely enough that
// thin wall corners do not leak.
export function hasLineOfSight(maze, ax, ay, bx, by) {
  const d = Math.hypot(bx - ax, by - ay);
  // Stop a little short of the target so a wall's own face counts as seen
  // (the parchment inks wall blocks, not just corridors).
  const reach = Math.max(0, d - 0.42);
  const steps = Math.max(1, Math.ceil(reach / 0.18));
  for (let i = 1; i < steps; i++) {
    const t = (i / steps) * (reach / Math.max(d, 0.001));
    if (isWallTile(maze, Math.floor(ax + (bx - ax) * t), Math.floor(ay + (by - ay) * t))) return false;
  }
  return true;
}

// The parchment map fills in with whatever the lantern has truly seen.
export function markExplored(G) {
  const { maze, player, cfg } = G;
  const r = cfg.lanternTiles * 0.98;
  const x0 = Math.max(0, Math.floor(player.x - r));
  const x1 = Math.min(maze.tilesW - 1, Math.ceil(player.x + r));
  const y0 = Math.max(0, Math.floor(player.y - r));
  const y1 = Math.min(maze.tilesH - 1, Math.ceil(player.y + r));
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const idx = ty * maze.tilesW + tx;
      if (G.explored[idx]) continue;
      const cx = tx + 0.5, cy = ty + 0.5;
      if (dist2(cx, cy, player.x, player.y) > r * r) continue;
      if (!hasLineOfSight(maze, player.x, player.y, cx, cy)) continue;
      G.explored[idx] = 1;
      G.exploredCount++;
    }
  }
  for (const s of G.shards) if (!s.seen && G.explored[s.cy * 2 * maze.tilesW + s.cx * 2 + maze.tilesW + 1]) s.seen = true;
  for (const b of G.braziers) if (!b.seen && G.explored[(b.cy * 2 + 1) * maze.tilesW + b.cx * 2 + 1]) b.seen = true;
  if (!G.gate.seen && G.explored[(G.gate.cy * 2 + 1) * maze.tilesW + G.gate.cx * 2 + 1]) G.gate.seen = true;
}

function circleHitsWall(maze, x, y, r) {
  const x0 = Math.floor(x - r), x1 = Math.floor(x + r);
  const y0 = Math.floor(y - r), y1 = Math.floor(y + r);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (!isWallTile(maze, tx, ty)) continue;
      const nearX = clamp(x, tx, tx + 1);
      const nearY = clamp(y, ty, ty + 1);
      if (dist2(x, y, nearX, nearY) < r * r) return true;
    }
  }
  return false;
}

export function dropChalkMark(G, events) {
  if (G.chalk <= 0) { say(G, 'Out of chalk — shards and braziers restock it', 1.8); return false; }
  G.chalk--;
  G.chalkMarks.push({ x: G.player.x, y: G.player.y, angle: G.player.face });
  if (G.chalkMarks.length > 60) G.chalkMarks.shift();
  events.push('chalk');
  return true;
}

export function fireCompassPulse(G, events) {
  if (G.compass <= 0) { say(G, 'The compass is spent — it recharges each depth', 1.8); return false; }
  G.compass--;
  G.compassTimer = 3.2;
  events.push('compass');
  return true;
}

function burst(G, x, y, color, n, speed, life, size) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random() * 0.9);
    G.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.4,
      t: 0, life: life * (0.6 + Math.random() * 0.7), color, size: size * (0.6 + Math.random()),
    });
  }
}

function floater(G, x, y, text, color) {
  G.floaters.push({ x, y, text, color, t: 0 });
}

export function updateWorld(G, dt, move, sprintWanted, events) {
  const { player, cfg, maze } = G;
  G.time += dt;
  G.totalTime += dt;
  if (G.message.t > 0) G.message.t -= dt;
  if (G.compassTimer > 0) G.compassTimer -= dt;
  if (player.invuln > 0) player.invuln -= dt;
  if (G.gate.open && G.gate.openAnim < 1) G.gate.openAnim = Math.min(1, G.gate.openAnim + dt * 0.7);

  // --- movement: accelerate toward the wanted velocity, slide along walls
  const sprinting = sprintWanted && G.stamina > 0.02 && (move.x !== 0 || move.y !== 0);
  const topSpeed = sprinting ? SPRINT_SPEED : WALK_SPEED;
  const k = 1 - Math.exp(-ACCEL * dt / topSpeed);
  player.vx += (move.x * topSpeed - player.vx) * k;
  player.vy += (move.y * topSpeed - player.vy) * k;
  if (move.x !== 0 || move.y !== 0) player.face = Math.atan2(move.y, move.x);

  const oldX = player.x, oldY = player.y;
  const tryX = player.x + player.vx * dt;
  if (!circleHitsWall(maze, tryX, player.y, PLAYER_RADIUS)) player.x = tryX; else player.vx = 0;
  const tryY = player.y + player.vy * dt;
  if (!circleHitsWall(maze, player.x, tryY, PLAYER_RADIUS)) player.y = tryY; else player.vy = 0;

  const travelled = Math.hypot(player.x - oldX, player.y - oldY);
  player.moving = travelled / Math.max(dt, 0.001);
  G.distAcc += travelled;
  const newSteps = Math.floor(G.distAcc * 2);
  if (newSteps > G.steps) {
    G.steps = newSteps;
    player.stepAcc += travelled;
    if (player.stepAcc > 0.85) { player.stepAcc = 0; events.push(sprinting ? 'stepSprint' : 'step'); }
  }
  player.stepPhase += travelled * 3.4;

  if (sprinting && travelled > 0) G.stamina = Math.max(0, G.stamina - dt * 0.34);
  else G.stamina = Math.min(1, G.stamina + dt * 0.22);

  // --- lantern oil: the clock that makes wrong turns cost something
  const drain = (100 / cfg.oilSeconds) * (sprinting && travelled > 0 ? 1.85 : 1);
  G.oil -= drain * dt;
  if (G.oil < 25 && !G.lowOilWarned) {
    G.lowOilWarned = true;
    say(G, 'The lantern gutters — find a brazier', 2.6);
    events.push('lowOil');
  }
  if (G.oil <= 0) {
    G.oil = 0;
    events.push('lanternDied');
    return;
  }

  markExplored(G);

  // --- Star Shards
  for (const s of G.shards) {
    if (s.taken) continue;
    if (dist2(player.x, player.y, s.x, s.y) < 0.62 * 0.62) {
      s.taken = true;
      const held = shardsHeld(G);
      G.chalk = Math.min(20, G.chalk + 3);
      G.compass = Math.min(6, G.compass + 1);
      burst(G, s.x, s.y, '#ffd76a', 26, 2.2, 0.9, 0.09);
      floater(G, s.x, s.y - 0.5, `STAR SHARD  ${held}/${G.shards.length}`, '#ffd76a');
      events.push('shard');
      if (held >= G.shards.length && !G.gate.open) {
        G.gate.open = true;
        G.whiteFlash = Math.max(G.whiteFlash, 0.35);
        say(G, 'The Exit Gate unseals — follow its light', 3.4);
        burst(G, G.gate.x, G.gate.y, '#7df0ff', 60, 3.4, 1.6, 0.11);
        events.push('gateOpen');
      } else {
        say(G, `Star Shard recovered — ${G.shards.length - held} still lost in the dark`, 2.2);
      }
    }
  }

  // --- braziers: stand close and the lamp drinks
  for (const b of G.braziers) {
    b.fuel = Math.min(1, b.fuel + dt * 0.016);
    b.flare = Math.max(0, b.flare - dt * 1.6);
    if (dist2(player.x, player.y, b.x, b.y) < 1.05 * 1.05 && b.fuel > 0.02 && G.oil < 99.5) {
      const sip = Math.min(b.fuel * 55, 34 * dt, 100 - G.oil);
      if (sip > 0) {
        if (b.flare === 0) {
          events.push('brazier');
          if (G.chalk < 20) { G.chalk++; floater(G, b.x, b.y - 0.7, '+1 CHALK', '#f4ead2'); }
        }
        b.fuel -= sip / 55;
        G.oil += sip;
        b.flare = 1;
        if (Math.random() < dt * 14) {
          G.particles.push({ x: b.x + (Math.random() - 0.5) * 0.5, y: b.y - 0.2, vx: 0, vy: -1.1, t: 0, life: 0.8, color: '#ffb042', size: 0.07 });
        }
      }
    }
  }

  // --- the Exit Gate
  const gateD2 = dist2(player.x, player.y, G.gate.x, G.gate.y);
  if (gateD2 < 1.0) {
    if (G.gate.open) { events.push('depthComplete'); return; }
    if (G.time - G.gateWarnAt > 2.4) {
      G.gateWarnAt = G.time;
      say(G, `Sealed — the gate wants ${G.shards.length} Star Shards (${shardsHeld(G)}/${G.shards.length})`, 2.4);
      events.push('gateSealed');
    }
  }

  updateWardens(G, dt, events);
  updateParticles(G, dt);
}

function updateWardens(G, dt, events) {
  const { maze, player, cfg } = G;
  const pcx = tileToCell(player.x);
  const pcy = tileToCell(player.y);
  for (const w of G.wardens) {
    w.repath -= dt;
    const wcx = tileToCell(w.x);
    const wcy = tileToCell(w.y);
    const nearPlayer = dist2(w.x, w.y, player.x, player.y) < 30;
    if (w.repath <= 0) {
      w.repath = 0.55;
      const field = bfsField(maze, wcx, wcy);
      const toPlayer = field.dist[pcy * maze.cellsW + pcx];
      w.hunting = toPlayer >= 0 && toPlayer <= 7;
      let tx, ty;
      if (w.hunting) { tx = pcx; ty = pcy; }
      else {
        // Patrol: drift toward a far random cell, preferring somewhere new.
        tx = w.rng.int(0, maze.cellsW - 1);
        ty = w.rng.int(0, maze.cellsH - 1);
        if (field.dist[ty * maze.cellsW + tx] < 5) { tx = maze.cellsW - 1 - wcx; ty = maze.cellsH - 1 - wcy; }
      }
      w.path = pathCells(maze, field, wcx, wcy, tx, ty).slice(1);
      w.pathI = 0;
    }
    const speed = cfg.wardenSpeed * 1.62 * (w.hunting ? 1.14 : 0.82);
    let budget = speed * dt;
    while (budget > 0 && w.pathI < w.path.length) {
      const cell = w.path[w.pathI];
      const target = cellCenter(cell.x, cell.y);
      // When hunting and adjacent, home straight onto the cartographer.
      const tx = w.hunting && w.pathI === w.path.length - 1 ? player.x : target.x;
      const ty = w.hunting && w.pathI === w.path.length - 1 ? player.y : target.y;
      const dx = tx - w.x, dy = ty - w.y;
      const d = Math.hypot(dx, dy);
      if (d < 0.06) { w.pathI++; continue; }
      const step = Math.min(budget, d);
      w.x += (dx / d) * step;
      w.y += (dy / d) * step;
      budget -= step;
      if (step >= d - 0.001) w.pathI++;
    }
    w.phase += dt * (w.hunting ? 5.2 : 3.1);

    // Contact: the Warden drinks your oil and throws you back.
    if (player.invuln <= 0 && dist2(w.x, w.y, player.x, player.y) < 0.58 * 0.58) {
      player.invuln = 1.6;
      G.oil = Math.max(0, G.oil - 11);
      G.redFlash = 0.55;
      G.shake = Math.max(G.shake, 7);
      const dx = player.x - w.x, dy = player.y - w.y;
      const d = Math.hypot(dx, dy) || 1;
      player.vx = (dx / d) * 7.5;
      player.vy = (dy / d) * 7.5;
      burst(G, player.x, player.y, '#ff5a4e', 20, 2.6, 0.7, 0.09);
      floater(G, player.x, player.y - 0.6, 'WARDEN!  −11 OIL', '#ff7a6a');
      say(G, 'A Warden drinks your lantern oil', 2.0);
      events.push('wardenHit');
      if (G.oil <= 0) events.push('lanternDied');
    }
    void nearPlayer;
  }
}

function updateParticles(G, dt) {
  for (let i = G.particles.length - 1; i >= 0; i--) {
    const p = G.particles[i];
    p.t += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= (1 - dt * 2.2);
    p.vy *= (1 - dt * 2.2);
    if (p.t >= p.life) G.particles.splice(i, 1);
  }
  for (let i = G.floaters.length - 1; i >= 0; i--) {
    const f = G.floaters[i];
    f.t += dt;
    f.y -= dt * 0.55;
    if (f.t > 1.7) G.floaters.splice(i, 1);
  }
  // Dust motes drifting in the lantern light.
  if (Math.random() < dt * 9) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * G.cfg.lanternTiles * 0.85;
    G.particles.push({
      x: G.player.x + Math.cos(a) * r, y: G.player.y + Math.sin(a) * r,
      vx: (Math.random() - 0.5) * 0.16, vy: -0.05 - Math.random() * 0.1,
      t: 0, life: 2.4 + Math.random() * 2, color: '#ffe9b8', size: 0.028, mote: true,
    });
  }
}

export function finishDepth(G) {
  const summary = depthScore({
    cfg: G.cfg, time: G.time, steps: G.steps,
    shards: shardsHeld(G), oilLeft: G.oil,
  });
  G.score += summary.total;
  G.lastSummary = {
    depth: G.depth, name: G.cfg.name, time: G.time, steps: G.steps,
    shards: shardsHeld(G), oilLeft: G.oil, exploredPct: exploredPercent(G),
    ...summary, runScore: G.score,
  };
  G.bestScore = Math.max(G.bestScore, G.score);
  G.bestDepth = Math.max(G.bestDepth, G.depth);
  return G.lastSummary;
}

export function exploredPercent(G) {
  const total = G.maze.tilesW * G.maze.tilesH;
  return Math.round((G.exploredCount / total) * 100);
}

// Test/staging helpers (also handy for curious players in the console).
export function teleportPlayer(G, tx, ty) {
  G.player.x = tx; G.player.y = ty;
  G.player.vx = 0; G.player.vy = 0;
  markExplored(G);
}
