// Maze growing and maze reading: recursive-backtracker carving, a little
// braiding so loops exist (a pure tree maze makes every wrong turn a long
// walk back; loops let a clever cartographer cut through), and breadth-first
// distance fields used to place the gate, shards, braziers and Wardens where
// they will hurt most fairly.
//
// Coordinates: the maze is a grid of cells (cellsW x cellsH). For movement and
// drawing it is expanded to tiles, (2*cellsW+1) x (2*cellsH+1), where odd
// tile coordinates are cell centres and even ones are wall posts / passages.

import { makeRng } from './rng.js';

export const DIRS = [
  { x: 1, y: 0, name: 'east' },
  { x: -1, y: 0, name: 'west' },
  { x: 0, y: 1, name: 'south' },
  { x: 0, y: -1, name: 'north' },
];

export function carveMaze(cellsW, cellsH, seed, braidChance) {
  const rng = makeRng(seed);
  const tilesW = cellsW * 2 + 1;
  const tilesH = cellsH * 2 + 1;
  const wall = new Uint8Array(tilesW * tilesH).fill(1);
  const at = (x, y) => y * tilesW + x;
  const visited = new Uint8Array(cellsW * cellsH);
  const stack = [{ x: 0, y: 0 }];
  visited[0] = 1;
  wall[at(1, 1)] = 0;

  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const options = [];
    for (const d of DIRS) {
      const nx = cur.x + d.x;
      const ny = cur.y + d.y;
      if (nx < 0 || ny < 0 || nx >= cellsW || ny >= cellsH) continue;
      if (visited[ny * cellsW + nx]) continue;
      options.push({ nx, ny, d });
    }
    if (options.length === 0) { stack.pop(); continue; }
    const { nx, ny, d } = rng.pick(options);
    wall[at(cur.x * 2 + 1 + d.x, cur.y * 2 + 1 + d.y)] = 0; // knock the shared wall
    wall[at(nx * 2 + 1, ny * 2 + 1)] = 0;
    visited[ny * cellsW + nx] = 1;
    stack.push({ x: nx, y: ny });
  }

  // Braid: open some dead ends into loops. Dead ends that stay are where the
  // Star Shards like to hide, so we keep most of them.
  let loopsOpened = 0;
  for (let cy = 0; cy < cellsH; cy++) {
    for (let cx = 0; cx < cellsW; cx++) {
      if (openNeighbours(wall, tilesW, cx, cy).length !== 1) continue;
      if (!rng.chance(braidChance)) continue;
      const closed = DIRS.filter((d) => {
        const nx = cx + d.x, ny = cy + d.y;
        return nx >= 0 && ny >= 0 && nx < cellsW && ny < cellsH &&
          wall[at(cx * 2 + 1 + d.x, cy * 2 + 1 + d.y)] === 1;
      });
      if (closed.length === 0) continue;
      const d = rng.pick(closed);
      wall[at(cx * 2 + 1 + d.x, cy * 2 + 1 + d.y)] = 0;
      loopsOpened++;
    }
  }

  return { cellsW, cellsH, tilesW, tilesH, wall, loopsOpened, seed };
}

export function isWallTile(maze, tx, ty) {
  if (tx < 0 || ty < 0 || tx >= maze.tilesW || ty >= maze.tilesH) return true;
  return maze.wall[ty * maze.tilesW + tx] === 1;
}

export function openNeighbours(wall, tilesW, cx, cy) {
  const out = [];
  for (const d of DIRS) {
    if (wall[(cy * 2 + 1 + d.y) * tilesW + (cx * 2 + 1 + d.x)] === 0) {
      out.push({ x: cx + d.x, y: cy + d.y, dir: d });
    }
  }
  return out;
}

export function cellDegree(maze, cx, cy) {
  return openNeighbours(maze.wall, maze.tilesW, cx, cy).length;
}

// Breadth-first distances (in cells) from a start cell, plus parent pointers
// so Wardens can walk a real shortest path instead of hugging walls.
export function bfsField(maze, startX, startY) {
  const { cellsW, cellsH } = maze;
  const dist = new Int32Array(cellsW * cellsH).fill(-1);
  const parent = new Int32Array(cellsW * cellsH).fill(-1);
  const queue = [startY * cellsW + startX];
  dist[queue[0]] = 0;
  for (let head = 0; head < queue.length; head++) {
    const idx = queue[head];
    const cx = idx % cellsW;
    const cy = (idx / cellsW) | 0;
    for (const n of openNeighbours(maze.wall, maze.tilesW, cx, cy)) {
      const ni = n.y * cellsW + n.x;
      if (dist[ni] !== -1) continue;
      dist[ni] = dist[idx] + 1;
      parent[ni] = idx;
      queue.push(ni);
    }
  }
  return { dist, parent };
}

export function pathCells(maze, field, fromX, fromY, toX, toY) {
  const { cellsW } = maze;
  let idx = toY * cellsW + toX;
  if (field.dist[idx] < 0) return [];
  const cells = [];
  while (idx !== -1) {
    cells.push({ x: idx % cellsW, y: (idx / cellsW) | 0 });
    if (idx === fromY * cellsW + fromX) break;
    idx = field.parent[idx];
  }
  return cells.reverse();
}

export function farthestCell(maze, dist) {
  let best = { x: 0, y: 0, d: -1 };
  for (let y = 0; y < maze.cellsH; y++) {
    for (let x = 0; x < maze.cellsW; x++) {
      const d = dist[y * maze.cellsW + x];
      if (d > best.d) best = { x, y, d };
    }
  }
  return best;
}

export function deadEndCells(maze) {
  const out = [];
  for (let y = 0; y < maze.cellsH; y++) {
    for (let x = 0; x < maze.cellsW; x++) {
      if (cellDegree(maze, x, y) === 1) out.push({ x, y });
    }
  }
  return out;
}

// Pick spread-out placement cells: far from the start, far from each other,
// preferring dead ends (a shard at a dead end makes the wrong turn worth it,
// and makes the walk back out dangerous). Greedy maximin over candidates.
export function chooseSpreadCells(maze, dist, count, rng, { minStartDist, preferDeadEnds, taken }) {
  const dead = new Set(deadEndCells(maze).map((c) => c.y * maze.cellsW + c.x));
  const candidates = [];
  for (let y = 0; y < maze.cellsH; y++) {
    for (let x = 0; x < maze.cellsW; x++) {
      const idx = y * maze.cellsW + x;
      if (taken.has(idx)) continue;
      const d = dist[idx];
      if (d < minStartDist) continue;
      candidates.push({ x, y, d, dead: dead.has(idx) });
    }
  }
  rng.shuffle(candidates);
  const chosen = [];
  while (chosen.length < count && candidates.length > 0) {
    let bestI = 0;
    let bestScore = -Infinity;
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      let nearest = 999;
      for (const o of chosen) nearest = Math.min(nearest, Math.abs(o.x - c.x) + Math.abs(o.y - c.y));
      for (const idx of taken) {
        const ox = idx % maze.cellsW, oy = (idx / maze.cellsW) | 0;
        nearest = Math.min(nearest, Math.abs(ox - c.x) + Math.abs(oy - c.y));
      }
      const score = nearest * 2.2 + c.d * 0.55 + (preferDeadEnds && c.dead ? 7 : 0) + rng.next() * 2;
      if (score > bestScore) { bestScore = score; bestI = i; }
    }
    const [pick] = candidates.splice(bestI, 1);
    chosen.push(pick);
    taken.add(pick.y * maze.cellsW + pick.x);
  }
  return chosen;
}

export const cellCenter = (cx, cy) => ({ x: cx * 2 + 1.5, y: cy * 2 + 1.5 });
export const tileToCell = (t) => Math.max(0, Math.floor((t - 0.5) / 2));
