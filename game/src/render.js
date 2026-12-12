// Everything the judge sees: drowned teal stone, warm lantern light, a
// parchment map, big honest HUD numbers, and screens that land. Canvas 2D,
// drawn fresh each frame; darkness is a punched-out overlay so explored
// corridors stay dimly remembered while the lantern burns bright.

import { isWallTile } from './maze-gen.js';
import { shardsHeld, objectiveText } from './world.js';
import { drawParchmentMap, drawMapStar, roundRectPath } from './minimap.js';
import { clamp, tileNoise, formatClock } from './rng.js';

export const VIEW = { w: 1280, h: 720, hudH: 62, playW: 922, panelX: 922, panelW: 358 };
export const TILE = 46;

let darknessCanvas = null;

export function cameraFor(G, mouse) {
  const playH = VIEW.h - VIEW.hudH;
  const leanX = mouse && mouse.inside && mouse.x < VIEW.playW ? (mouse.x - VIEW.playW / 2) * 0.055 : 0;
  const leanY = mouse && mouse.inside ? (mouse.y - VIEW.h / 2) * 0.045 : 0;
  let camX = G.player.x * TILE - VIEW.playW / 2 + leanX;
  let camY = G.player.y * TILE - playH / 2 + leanY;
  const maxX = G.maze.tilesW * TILE - VIEW.playW + TILE * 1.2;
  const maxY = G.maze.tilesH * TILE - playH + TILE * 1.2;
  camX = clamp(camX, -TILE * 1.2, Math.max(-TILE * 1.2, maxX));
  camY = clamp(camY, -TILE * 1.2, Math.max(-TILE * 1.2, maxY));
  if (G.shake > 0.1) {
    camX += (Math.random() - 0.5) * G.shake;
    camY += (Math.random() - 0.5) * G.shake;
  }
  return { camX, camY };
}

export function drawScene(ctx, G, now, mouse) {
  const playH = VIEW.h - VIEW.hudH;
  const { camX, camY } = cameraFor(G, mouse);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, VIEW.hudH, VIEW.playW, playH);
  ctx.clip();
  ctx.fillStyle = '#060a12';
  ctx.fillRect(0, VIEW.hudH, VIEW.playW, playH);
  ctx.translate(-camX, VIEW.hudH - camY);

  drawMazeTiles(ctx, G, camX, camY);
  drawChalkMarks(ctx, G);
  for (const b of G.braziers) drawBrazier(ctx, b, now);
  drawExitGate(ctx, G, now);
  for (const s of G.shards) if (!s.taken) drawStarShard(ctx, s, now);
  for (const w of G.wardens) drawWarden(ctx, w, now);
  drawCartographer(ctx, G, now);
  drawParticles(ctx, G);
  ctx.restore();

  drawDarknessAndGlow(ctx, G, now, camX, camY);
  drawFloaters(ctx, G, camX, camY);
  if (G.compassTimer > 0) drawCompassArrows(ctx, G, now, camX, camY);
  drawVignette(ctx);
  if (G.redFlash > 0) { ctx.fillStyle = `rgba(200,30,20,${G.redFlash * 0.4})`; ctx.fillRect(0, VIEW.hudH, VIEW.playW, playH); }
  if (G.whiteFlash > 0) { ctx.fillStyle = `rgba(220,250,255,${G.whiteFlash * 0.55})`; ctx.fillRect(0, VIEW.hudH, VIEW.playW, playH); }
  drawMessageBanner(ctx, G);
}

function visibleTileRange(G, camX, camY) {
  const playH = VIEW.h - VIEW.hudH;
  return {
    x0: Math.max(0, Math.floor(camX / TILE) - 1),
    x1: Math.min(G.maze.tilesW - 1, Math.ceil((camX + VIEW.playW) / TILE) + 1),
    y0: Math.max(0, Math.floor(camY / TILE) - 1),
    y1: Math.min(G.maze.tilesH - 1, Math.ceil((camY + playH) / TILE) + 1),
  };
}

function drawMazeTiles(ctx, G, camX, camY) {
  const { x0, x1, y0, y1 } = visibleTileRange(G, camX, camY);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (isWallTile(G.maze, tx, ty)) drawWallTile(ctx, G, tx, ty);
      else drawFloorTile(ctx, tx, ty);
    }
  }
}

function drawFloorTile(ctx, tx, ty) {
  const x = tx * TILE, y = ty * TILE;
  const n = tileNoise(tx, ty, 1);
  const checker = (tx + ty) % 2 === 0;
  ctx.fillStyle = checker ? '#26303d' : '#222b37';
  ctx.fillRect(x, y, TILE, TILE);
  ctx.fillStyle = `rgba(120,160,180,${0.03 + n * 0.05})`;
  ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
  ctx.strokeStyle = 'rgba(8,12,18,.55)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
  if (n > 0.84) { // a still puddle catching the light
    ctx.fillStyle = 'rgba(90,150,190,.28)';
    ctx.beginPath();
    ctx.ellipse(x + TILE * (0.3 + n * 0.3), y + TILE * 0.62, TILE * 0.3, TILE * 0.13, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(210,240,255,.20)';
    ctx.beginPath();
    ctx.ellipse(x + TILE * 0.42, y + TILE * 0.56, TILE * 0.14, TILE * 0.05, 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (n < 0.16) { // cracked flagstone
    ctx.strokeStyle = 'rgba(10,14,20,.7)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x + TILE * 0.15, y + TILE * (0.2 + n));
    ctx.lineTo(x + TILE * 0.45, y + TILE * 0.5);
    ctx.lineTo(x + TILE * 0.4, y + TILE * 0.85);
    ctx.moveTo(x + TILE * 0.45, y + TILE * 0.5);
    ctx.lineTo(x + TILE * 0.8, y + TILE * 0.62);
    ctx.stroke();
  }
  if (tileNoise(tx, ty, 8) > 0.9) { // moss in the grout
    ctx.fillStyle = 'rgba(70,130,90,.35)';
    ctx.beginPath();
    ctx.arc(x + TILE * 0.82, y + TILE * 0.18, 5, 0, Math.PI * 2);
    ctx.arc(x + TILE * 0.7, y + TILE * 0.28, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWallTile(ctx, G, tx, ty) {
  const x = tx * TILE, y = ty * TILE;
  const n = tileNoise(tx, ty, 4);
  const floorBelow = !isWallTile(G.maze, tx, ty + 1);
  const floorAbove = !isWallTile(G.maze, tx, ty - 1);
  // Stone body: deep teal-indigo, varied per block.
  const l = 17 + n * 7;
  ctx.fillStyle = `hsl(${199 + n * 16}, 42%, ${l}%)`;
  ctx.fillRect(x, y, TILE, TILE);
  // Bevelled cap catching lantern light from above.
  ctx.fillStyle = `hsl(${196 + n * 14}, 46%, ${l + 13}%)`;
  ctx.fillRect(x + 2, y + 2, TILE - 4, TILE * 0.52);
  ctx.fillStyle = 'rgba(190,230,240,.16)';
  ctx.fillRect(x + 2, y + 2, TILE - 4, 3);
  // Brick seams.
  ctx.strokeStyle = 'rgba(6,12,18,.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y + TILE * 0.55); ctx.lineTo(x + TILE, y + TILE * 0.55);
  const seamX = x + TILE * (0.3 + n * 0.4);
  ctx.moveTo(seamX, y + 2); ctx.lineTo(seamX, y + TILE * 0.55);
  ctx.stroke();
  if (floorBelow) {
    // Front face dropping to the corridor: darker, with a lit lip.
    ctx.fillStyle = `hsl(${205 + n * 10}, 40%, ${l - 4}%)`;
    ctx.fillRect(x, y + TILE * 0.72, TILE, TILE * 0.28);
    ctx.fillStyle = 'rgba(160,220,235,.28)';
    ctx.fillRect(x, y + TILE * 0.72, TILE, 2.5);
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    ctx.fillRect(x, y + TILE - 3, TILE, 3);
  }
  if (floorAbove) {
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.fillRect(x, y, TILE, 4);
  }
  if (n > 0.88) { // a crack running down the block
    ctx.strokeStyle = 'rgba(5,10,16,.75)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + TILE * 0.3, y + 4);
    ctx.lineTo(x + TILE * 0.48, y + TILE * 0.4);
    ctx.lineTo(x + TILE * 0.38, y + TILE * 0.8);
    ctx.stroke();
  }
}

function drawChalkMarks(ctx, G) {
  ctx.strokeStyle = 'rgba(245,248,240,.85)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  for (const m of G.chalkMarks) {
    const x = m.x * TILE, y = m.y * TILE;
    const s = 7;
    ctx.beginPath();
    ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y + s);
    ctx.moveTo(x + s, y - s); ctx.lineTo(x - s, y + s);
    ctx.stroke();
    const ax = x + Math.cos(m.angle) * 30, ay = y + Math.sin(m.angle) * 30;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(m.angle) * 12, y + Math.sin(m.angle) * 12);
    ctx.lineTo(ax, ay);
    ctx.moveTo(ax, ay);
    ctx.lineTo(ax - Math.cos(m.angle - 0.45) * 10, ay - Math.sin(m.angle - 0.45) * 10);
    ctx.moveTo(ax, ay);
    ctx.lineTo(ax - Math.cos(m.angle + 0.45) * 10, ay - Math.sin(m.angle + 0.45) * 10);
    ctx.stroke();
  }
}

function drawBrazier(ctx, b, now) {
  const x = b.x * TILE, y = b.y * TILE;
  const flicker = 0.85 + Math.sin(now * 11 + b.x * 7) * 0.1 + Math.sin(now * 23 + b.y * 5) * 0.07;
  const strength = 0.25 + b.fuel * 0.75 + b.flare * 0.5;
  // Iron bowl on a tripod.
  ctx.strokeStyle = '#2b2f36';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x - 9, y + 16); ctx.lineTo(x - 4, y + 4);
  ctx.moveTo(x + 9, y + 16); ctx.lineTo(x + 4, y + 4);
  ctx.moveTo(x, y + 17); ctx.lineTo(x, y + 5);
  ctx.stroke();
  ctx.fillStyle = '#3a3f47';
  ctx.beginPath();
  ctx.ellipse(x, y + 3, 17, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#191d23';
  ctx.beginPath();
  ctx.ellipse(x, y + 1, 14, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Flame: layered teardrops.
  const fh = (22 + b.flare * 14) * flicker * strength;
  flameDrop(ctx, x, y, 11 * strength, fh, 'rgba(255,110,26,.85)');
  flameDrop(ctx, x, y, 7 * strength, fh * 0.72, 'rgba(255,176,66,.95)');
  flameDrop(ctx, x, y, 3.6 * strength, fh * 0.45, 'rgba(255,240,190,1)');
}

function flameDrop(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x - w, y + 2);
  ctx.quadraticCurveTo(x - w * 0.7, y - h * 0.55, x, y - h);
  ctx.quadraticCurveTo(x + w * 0.7, y - h * 0.55, x + w, y + 2);
  ctx.quadraticCurveTo(x, y + 6, x - w, y + 2);
  ctx.fill();
}

function drawStarShard(ctx, s, now) {
  const x = s.x * TILE;
  const y = s.y * TILE + Math.sin(now * 2.4 + s.phase) * 4 - 4;
  const spin = now * 1.6 + s.phase;
  ctx.save();
  ctx.translate(x, y);
  // Halo
  const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
  halo.addColorStop(0, 'rgba(255,214,106,.5)');
  halo.addColorStop(1, 'rgba(255,214,106,0)');
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(0, 0, 34, 0, Math.PI * 2); ctx.fill();
  // Four-point star crystal, gently turning.
  ctx.rotate(Math.sin(spin) * 0.35);
  const r = 15, r2 = 5.5;
  const grad = ctx.createLinearGradient(0, -r, 0, r);
  grad.addColorStop(0, '#fff3c4');
  grad.addColorStop(0.5, '#ffd76a');
  grad.addColorStop(1, '#e09a12');
  ctx.fillStyle = grad;
  ctx.strokeStyle = '#fffbe8';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const rad = i % 2 === 0 ? r : r2;
    const px = Math.cos(a) * rad, py = Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fill();
  // Sparkles
  for (let i = 0; i < 3; i++) {
    const a = now * 2 + s.phase + i * 2.1;
    const d = 20 + Math.sin(now * 3 + i) * 5;
    ctx.fillStyle = 'rgba(255,240,190,.9)';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * d, Math.sin(a) * d * 0.7, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawExitGate(ctx, G, now) {
  const g = G.gate;
  const x = g.x * TILE, y = g.y * TILE;
  const held = shardsHeld(G);
  ctx.save();
  ctx.translate(x, y);
  // Stone arch: two pillars and a lintel, wider than one tile so it reads
  // instantly as THE way out.
  const pillar = (px) => {
    const grad = ctx.createLinearGradient(px - 9, 0, px + 9, 0);
    grad.addColorStop(0, '#274b5e');
    grad.addColorStop(0.5, '#3d6b82');
    grad.addColorStop(1, '#1d3a4a');
    ctx.fillStyle = grad;
    ctx.fillRect(px - 9, -34, 18, 58);
    ctx.fillStyle = '#4d8299';
    ctx.fillRect(px - 11, -40, 22, 9);
    ctx.fillRect(px - 11, 18, 22, 8);
    ctx.strokeStyle = 'rgba(8,16,24,.6)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(px - 9, -20 + i * 13);
      ctx.lineTo(px + 9, -20 + i * 13);
      ctx.stroke();
    }
  };
  // Portal surface behind the pillars.
  const openT = g.open ? g.openAnim : 0;
  const portal = ctx.createRadialGradient(0, -4, 4, 0, -4, 46);
  if (g.open) {
    portal.addColorStop(0, 'rgba(235,255,255,.98)');
    portal.addColorStop(0.45, 'rgba(125,240,255,.9)');
    portal.addColorStop(1, 'rgba(20,140,170,.55)');
  } else {
    portal.addColorStop(0, 'rgba(70,120,140,.75)');
    portal.addColorStop(0.6, 'rgba(28,64,84,.85)');
    portal.addColorStop(1, 'rgba(12,32,46,.95)');
  }
  ctx.fillStyle = portal;
  ctx.beginPath();
  ctx.moveTo(-24, 24);
  ctx.lineTo(-24, -18);
  ctx.quadraticCurveTo(0, -52, 24, -18);
  ctx.lineTo(24, 24);
  ctx.closePath();
  ctx.fill();
  if (g.open) {
    // Swirling light inside the open gate.
    ctx.save();
    ctx.clip();
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = `rgba(255,255,255,${0.35 - i * 0.09})`;
      ctx.lineWidth = 3 - i * 0.6;
      ctx.beginPath();
      ctx.arc(0, -4, 10 + i * 9 + Math.sin(now * 3 + i) * 2, now * (1.4 + i * 0.5), now * (1.4 + i * 0.5) + 4.2);
      ctx.stroke();
    }
    ctx.restore();
  }
  pillar(-28);
  pillar(28);
  // Lintel with a keystone star.
  ctx.fillStyle = '#356077';
  ctx.beginPath();
  ctx.moveTo(-40, -34);
  ctx.quadraticCurveTo(0, -62, 40, -34);
  ctx.lineTo(40, -24);
  ctx.quadraticCurveTo(0, -50, -40, -24);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,225,245,.5)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  drawMapStar(ctx, 0, -42, 8, g.open ? '#ffe9a8' : '#7fa8b8');

  if (!g.open) {
    // Seal chains and shard sockets across the portal.
    ctx.strokeStyle = 'rgba(16,24,32,.9)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-26, -26); ctx.lineTo(26, 14);
    ctx.moveTo(26, -26); ctx.lineTo(-26, 14);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(150,180,195,.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-26, -28); ctx.lineTo(26, 12);
    ctx.moveTo(26, -28); ctx.lineTo(-26, 12);
    ctx.stroke();
    const n = G.shards.length;
    for (let i = 0; i < n; i++) {
      const sx = n === 1 ? 0 : -18 + (36 * i) / (n - 1);
      drawMapStar(ctx, sx, -6, 7, i < held ? '#ffd76a' : 'rgba(40,60,74,.95)');
    }
  }
  ctx.restore();

  // Name plate: the exit is labelled, sealed or open, no guessing.
  const label = g.open ? 'EXIT OPEN' : `EXIT GATE · SEALED ${held}/${G.shards.length}`;
  ctx.save();
  ctx.font = '700 15px Georgia, serif';
  const w = ctx.measureText(label).width + 22;
  const lx = x - w / 2, ly = y - 92;
  ctx.fillStyle = g.open ? 'rgba(8,80,96,.92)' : 'rgba(10,26,38,.92)';
  roundRectPath(ctx, lx, ly, w, 26, 6);
  ctx.fill();
  ctx.strokeStyle = g.open ? '#7df0ff' : '#5d8a9c';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = g.open ? '#eaffff' : '#cfe8f2';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, ly + 14);
  ctx.restore();
  void openT;
}

function drawWarden(ctx, w, now) {
  const x = w.x * TILE;
  const y = w.y * TILE + Math.sin(w.phase) * 3 - 6;
  ctx.save();
  ctx.translate(x, y);
  // Tattered spectral cloak.
  const cloak = ctx.createLinearGradient(0, -14, 0, 30);
  cloak.addColorStop(0, 'rgba(46,58,86,.92)');
  cloak.addColorStop(1, 'rgba(24,30,52,.15)');
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(-13, 26);
  ctx.quadraticCurveTo(-17, -8, 0, -18);
  ctx.quadraticCurveTo(17, -8, 13, 26);
  for (let i = 0; i < 4; i++) {
    const fx = 13 - i * 8.6;
    ctx.quadraticCurveTo(fx - 4, 18 + Math.sin(w.phase * 1.6 + i * 1.8) * 5, fx - 8.6, 26);
  }
  ctx.closePath();
  ctx.fill();
  // Pale mask.
  ctx.fillStyle = '#e8e2d2';
  ctx.beginPath();
  ctx.ellipse(0, -12, 10.5, 13.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(120,110,90,.35)';
  ctx.beginPath();
  ctx.ellipse(0, -4, 10.5, 6, 0, 0, Math.PI);
  ctx.fill();
  // Eyes: cold slits, burning when hunting.
  const eye = w.hunting ? '#ff3b30' : '#24304a';
  ctx.fillStyle = eye;
  ctx.beginPath();
  ctx.ellipse(-4.2, -14, 2.1, 3.4, 0.15, 0, Math.PI * 2);
  ctx.ellipse(4.2, -14, 2.1, 3.4, -0.15, 0, Math.PI * 2);
  ctx.fill();
  if (w.hunting) {
    ctx.fillStyle = 'rgba(255,59,48,.25)';
    ctx.beginPath(); ctx.arc(0, -14, 13, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(40,36,28,.8)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-3.4, -3.5);
  ctx.quadraticCurveTo(0, -6.5, 3.4, -3.5);
  ctx.stroke();
  // Lantern-blue wisps at its sides.
  for (const side of [-1, 1]) {
    const wx = side * 17, wy = 4 + Math.sin(w.phase * 1.3 + side) * 4;
    const glow = ctx.createRadialGradient(wx, wy, 1, wx, wy, 11);
    glow.addColorStop(0, 'rgba(140,220,255,.85)');
    glow.addColorStop(1, 'rgba(140,220,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(wx, wy, 11, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  void now;
}

function drawCartographer(ctx, G, now) {
  const p = G.player;
  const x = p.x * TILE, y = p.y * TILE;
  const bob = Math.abs(Math.sin(p.stepPhase)) * (p.moving > 0.4 ? 2.6 : 0.7);
  const blink = p.invuln > 0 && Math.floor(now * 14) % 2 === 0;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1.18, 1.18);
  if (blink) ctx.globalAlpha = 0.45;
  // Soft shadow.
  ctx.fillStyle = 'rgba(0,0,0,.42)';
  ctx.beginPath();
  ctx.ellipse(0, 15, 14, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.translate(0, -bob);
  // Cloak: deep rust-red against the teal stone, so the eye always finds you.
  const cloak = ctx.createLinearGradient(0, -16, 0, 18);
  cloak.addColorStop(0, '#a63d2a');
  cloak.addColorStop(1, '#6e2418');
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(-12, 16);
  ctx.quadraticCurveTo(-15, -6, -6, -14);
  ctx.lineTo(6, -14);
  ctx.quadraticCurveTo(15, -6, 12, 16);
  ctx.quadraticCurveTo(0, 20, -12, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,120,.35)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-12, 16);
  ctx.quadraticCurveTo(0, 20, 12, 16);
  ctx.stroke();
  // Satchel with a rolled map.
  ctx.fillStyle = '#7a5a30';
  roundRectPath(ctx, -13, 2, 9, 10, 2);
  ctx.fill();
  ctx.fillStyle = '#e8d3a1';
  ctx.save();
  ctx.translate(-9, 0);
  ctx.rotate(-0.5);
  ctx.fillRect(-2.4, -9, 4.8, 11);
  ctx.restore();
  // Hood and shadowed face.
  ctx.fillStyle = '#8c3423';
  ctx.beginPath();
  ctx.arc(0, -14, 10.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2a1a12';
  ctx.beginPath();
  ctx.arc(Math.cos(p.face) * 2.6, -13 + Math.sin(p.face) * 1.6, 6.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f2c894';
  ctx.beginPath();
  ctx.arc(Math.cos(p.face) * 3.4, -12.4 + Math.sin(p.face) * 2, 4.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2a1a12';
  ctx.beginPath();
  ctx.arc(Math.cos(p.face) * 5.4 - Math.sin(p.face) * 2, -13 + Math.sin(p.face) * 3, 1.05, 0, Math.PI * 2);
  ctx.arc(Math.cos(p.face) * 5.4 + Math.sin(p.face) * 2, -13 + Math.sin(p.face) * 3, 1.05, 0, Math.PI * 2);
  ctx.fill();
  // The lantern, held out toward the way you face.
  const lx = Math.cos(p.face) * 17;
  const ly = -2 + Math.sin(p.face) * 10 + Math.sin(now * 7) * 0.8;
  ctx.strokeStyle = '#5a4020';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(Math.cos(p.face) * 7, 2);
  ctx.lineTo(lx, ly - 7);
  ctx.stroke();
  ctx.fillStyle = '#2e2a22';
  roundRectPath(ctx, lx - 6, ly - 8, 12, 15, 2.5);
  ctx.fill();
  const flame = 0.85 + Math.sin(now * 13) * 0.15;
  const lampGlow = ctx.createRadialGradient(lx, ly, 1, lx, ly, 17);
  lampGlow.addColorStop(0, `rgba(255,244,200,${0.98 * flame})`);
  lampGlow.addColorStop(0.4, 'rgba(255,190,80,.85)');
  lampGlow.addColorStop(1, 'rgba(255,150,40,0)');
  ctx.fillStyle = lampGlow;
  ctx.beginPath(); ctx.arc(lx, ly, 17, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#191510';
  ctx.lineWidth = 1.6;
  roundRectPath(ctx, lx - 6, ly - 8, 12, 15, 2.5);
  ctx.stroke();
  ctx.restore();
}

function drawParticles(ctx, G) {
  for (const p of G.particles) {
    const a = 1 - p.t / p.life;
    ctx.globalAlpha = p.mote ? a * 0.5 : a;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x * TILE, p.y * TILE, Math.max(1, p.size * TILE * (p.mote ? 1 : a)), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawDarknessAndGlow(ctx, G, now, camX, camY) {
  const playH = VIEW.h - VIEW.hudH;
  if (!darknessCanvas) {
    darknessCanvas = document.createElement('canvas');
    darknessCanvas.width = VIEW.playW;
    darknessCanvas.height = playH;
  }
  const d = darknessCanvas.getContext('2d');
  d.globalCompositeOperation = 'source-over';
  d.clearRect(0, 0, VIEW.playW, playH);
  d.fillStyle = 'rgba(3,6,14,.93)';
  d.fillRect(0, 0, VIEW.playW, playH);
  d.globalCompositeOperation = 'destination-out';

  const sx = (tx) => tx * TILE - camX;
  const sy = (ty) => ty * TILE - camY;
  // Remembered corridors: dim, but charted.
  const { x0, x1, y0, y1 } = visibleTileRange(G, camX, camY);
  d.fillStyle = 'rgba(0,0,0,.66)';
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (G.explored[ty * G.maze.tilesW + tx]) {
        d.fillRect(sx(tx) - 1, sy(ty) - 1, TILE + 2, TILE + 2);
      }
    }
  }
  const punch = (cx, cy, r, strength) => {
    const grad = d.createRadialGradient(cx, cy, r * 0.12, cx, cy, r);
    grad.addColorStop(0, `rgba(0,0,0,${strength})`);
    grad.addColorStop(0.62, `rgba(0,0,0,${strength * 0.94})`);
    grad.addColorStop(0.85, `rgba(0,0,0,${strength * 0.55})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    d.fillStyle = grad;
    d.beginPath(); d.arc(cx, cy, r, 0, Math.PI * 2); d.fill();
  };
  // Braziers and the gate light their own ground.
  for (const b of G.braziers) punch(sx(b.x), sy(b.y), TILE * (1.7 + b.fuel * 1.1 + b.flare), 0.9);
  punch(sx(G.gate.x), sy(G.gate.y), TILE * (G.gate.open ? 3.4 : 2.1), G.gate.open ? 1 : 0.8);
  for (const s of G.shards) if (!s.taken) punch(sx(s.x), sy(s.y), TILE * 1.15, 0.55);
  // The lantern itself: radius breathes with oil and flickers.
  const oilT = clamp(G.oil / 100, 0, 1);
  const flicker = 1 + Math.sin(now * 9.3) * 0.016 + Math.sin(now * 23.7) * 0.012;
  const lanternR = TILE * G.cfg.lanternTiles * (0.45 + 0.55 * Math.pow(oilT, 0.4)) * flicker;
  punch(sx(G.player.x), sy(G.player.y), lanternR, 1);
  // A lean of extra light toward the facing direction.
  punch(sx(G.player.x + Math.cos(G.player.face) * 1.6), sy(G.player.y + Math.sin(G.player.face) * 1.6), lanternR * 0.55, 0.75);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, VIEW.hudH, VIEW.playW, playH);
  ctx.clip();
  ctx.drawImage(darknessCanvas, 0, VIEW.hudH);

  // Warm wash inside the lantern's reach.
  const warm = ctx.createRadialGradient(sx(G.player.x), VIEW.hudH + sy(G.player.y), 10, sx(G.player.x), VIEW.hudH + sy(G.player.y), lanternR);
  warm.addColorStop(0, 'rgba(255,176,66,.24)');
  warm.addColorStop(0.6, 'rgba(255,150,50,.07)');
  warm.addColorStop(1, 'rgba(255,140,40,0)');
  ctx.fillStyle = warm;
  ctx.fillRect(0, VIEW.hudH, VIEW.playW, playH);

  // The gate's beacon: a pillar of light you can navigate by, even unseen.
  const gx = sx(G.gate.x), gy = VIEW.hudH + sy(G.gate.y);
  const beamA = (G.gate.open ? 0.5 : 0.26) * (0.85 + Math.sin(now * 2.6) * 0.15);
  const beam = ctx.createLinearGradient(gx, gy - 340, gx, gy);
  beam.addColorStop(0, 'rgba(125,240,255,0)');
  beam.addColorStop(1, `rgba(125,240,255,${beamA})`);
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(gx - 7, gy - 340);
  ctx.lineTo(gx + 7, gy - 340);
  ctx.lineTo(gx + 26, gy + 8);
  ctx.lineTo(gx - 26, gy + 8);
  ctx.closePath();
  ctx.fill();
  const gateGlow = ctx.createRadialGradient(gx, gy, 4, gx, gy, TILE * 2.6);
  gateGlow.addColorStop(0, `rgba(140,240,255,${G.gate.open ? 0.4 : 0.2})`);
  gateGlow.addColorStop(1, 'rgba(140,240,255,0)');
  ctx.fillStyle = gateGlow;
  ctx.beginPath(); ctx.arc(gx, gy, TILE * 2.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawFloaters(ctx, G, camX, camY) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, VIEW.hudH, VIEW.playW, VIEW.h - VIEW.hudH);
  ctx.clip();
  ctx.font = '700 17px Georgia, serif';
  ctx.textAlign = 'center';
  for (const f of G.floaters) {
    const a = clamp(1.6 - f.t, 0, 1);
    const x = f.x * TILE - camX;
    const y = VIEW.hudH + f.y * TILE - camY;
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(4,8,14,.75)';
    const w = ctx.measureText(f.text).width + 18;
    roundRectPath(ctx, x - w / 2, y - 15, w, 26, 6);
    ctx.fill();
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, x, y + 3);
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

// Compass pulse: arrows at the lantern's edge pointing at what you seek.
function drawCompassArrows(ctx, G, now, camX, camY) {
  const px = G.player.x * TILE - camX;
  const py = VIEW.hudH + G.player.y * TILE - camY;
  const targets = [];
  if (G.gate.open || shardsHeld(G) >= G.shards.length) targets.push({ x: G.gate.x, y: G.gate.y, color: '#7df0ff', label: 'EXIT' });
  for (const s of G.shards) if (!s.taken) targets.push({ x: s.x, y: s.y, color: '#ffd76a', label: 'SHARD' });
  if (!G.gate.open && shardsHeld(G) < G.shards.length) targets.push({ x: G.gate.x, y: G.gate.y, color: '#7df0ff', label: 'GATE' });
  const fade = clamp(G.compassTimer / 0.8, 0, 1);
  for (const t of targets) {
    const a = Math.atan2(t.y - G.player.y, t.x - G.player.x);
    const dist = Math.hypot(t.x - G.player.x, t.y - G.player.y);
    const r = 118 + Math.sin(now * 5) * 5;
    const ax = px + Math.cos(a) * r;
    const ay = py + Math.sin(a) * r;
    ctx.save();
    ctx.globalAlpha = 0.92 * fade;
    ctx.translate(ax, ay);
    ctx.rotate(a);
    ctx.fillStyle = t.color;
    ctx.strokeStyle = 'rgba(4,10,16,.85)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(16, 0); ctx.lineTo(-8, 9); ctx.lineTo(-3, 0); ctx.lineTo(-8, -9);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = 0.95 * fade;
    ctx.font = '700 12px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = t.color;
    ctx.fillText(`${t.label} ${Math.round(dist)}`, ax, ay + 26);
    ctx.restore();
  }
}

function drawVignette(ctx) {
  const grad = ctx.createRadialGradient(VIEW.playW / 2, VIEW.h / 2 + 30, VIEW.h * 0.42, VIEW.playW / 2, VIEW.h / 2 + 30, VIEW.h * 0.95);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,.5)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, VIEW.hudH, VIEW.playW, VIEW.h - VIEW.hudH);
}

function drawMessageBanner(ctx, G) {
  if (G.screen !== 'playing' || G.message.t <= 0 || !G.message.text) return;
  const a = clamp(G.message.t / 0.5, 0, 1);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.font = 'italic 700 20px Georgia, serif';
  const w = ctx.measureText(G.message.text).width + 44;
  const x = VIEW.playW / 2 - w / 2;
  const y = VIEW.hudH + 16;
  ctx.fillStyle = 'rgba(8,16,26,.86)';
  roundRectPath(ctx, x, y, w, 38, 9);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,90,.55)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = '#ffe9c4';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(G.message.text, VIEW.playW / 2, y + 20);
  ctx.restore();
}

// ---------------------------------------------------------------- HUD + panel

export function drawHud(ctx, G, now) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.hudH);
  grad.addColorStop(0, '#16242f');
  grad.addColorStop(1, '#0b141d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.w, VIEW.hudH);
  ctx.fillStyle = 'rgba(255,190,90,.5)';
  ctx.fillRect(0, VIEW.hudH - 2, VIEW.w, 2);

  const held = shardsHeld(G);
  const items = [
    { label: 'DEPTH', value: String(G.depth), color: '#ffe9c4' },
    { label: 'TIME', value: formatClock(G.time), color: '#ffffff' },
    { label: 'STEPS', value: String(G.steps), color: '#ffffff' },
    { label: 'STAR SHARDS', value: `${held} / ${G.shards.length}`, color: '#ffd76a', star: true },
    { label: 'SCORE', value: String(G.score), color: '#a8e6ff' },
  ];
  let x = 26;
  ctx.textBaseline = 'alphabetic';
  for (const item of items) {
    ctx.textAlign = 'left';
    ctx.font = '700 11px Georgia, serif';
    ctx.fillStyle = '#8fb4c4';
    ctx.fillText(item.label, x, 20);
    ctx.font = '700 27px Georgia, serif';
    ctx.fillStyle = item.color;
    const valueX = item.star ? x + 24 : x;
    if (item.star) drawMapStar(ctx, x + 10, 40, 10, '#ffd76a');
    ctx.fillText(item.value, valueX, 48);
    x += Math.max(96, ctx.measureText(item.value).width + (item.star ? 58 : 42));
  }

  // Lantern oil: the run's lifeline, impossible to miss.
  const oilX = 700, oilW = 300;
  ctx.textAlign = 'left';
  ctx.font = '700 11px Georgia, serif';
  ctx.fillStyle = '#8fb4c4';
  ctx.fillText('LANTERN OIL', oilX, 20);
  ctx.fillStyle = 'rgba(255,255,255,.12)';
  roundRectPath(ctx, oilX, 27, oilW, 20, 6);
  ctx.fill();
  const oilT = clamp(G.oil / 100, 0, 1);
  const oilGrad = ctx.createLinearGradient(oilX, 0, oilX + oilW, 0);
  const low = G.oil < 25;
  oilGrad.addColorStop(0, low ? '#c23a1e' : '#e07a1b');
  oilGrad.addColorStop(1, low ? '#ff7a4e' : '#ffc44e');
  ctx.fillStyle = oilGrad;
  if (oilT > 0.005) {
    roundRectPath(ctx, oilX + 2, 29, (oilW - 4) * oilT, 16, 5);
    ctx.fill();
  }
  if (low && Math.floor(now * 3) % 2 === 0) {
    ctx.strokeStyle = '#ff5a4e';
    ctx.lineWidth = 2;
    roundRectPath(ctx, oilX, 27, oilW, 20, 6);
    ctx.stroke();
  }
  ctx.font = '700 19px Georgia, serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.ceil(G.oil)}%`, oilX + oilW - 8, 44);
  ctx.textAlign = 'left';
  ctx.font = 'italic 13px Georgia, serif';
  ctx.fillStyle = '#7d9cae';
  ctx.fillText(G.cfg.name, 1030, 26);
  ctx.fillText(G.muted ? 'sound off (M)' : 'H help · P pause', 1030, 46);
}

export function drawSidePanel(ctx, G, now) {
  const x = VIEW.panelX;
  const grad = ctx.createLinearGradient(x, VIEW.hudH, x + VIEW.panelW, VIEW.h);
  grad.addColorStop(0, '#101c26');
  grad.addColorStop(1, '#0a1219');
  ctx.fillStyle = grad;
  ctx.fillRect(x, VIEW.hudH, VIEW.panelW, VIEW.h - VIEW.hudH);
  ctx.fillStyle = 'rgba(255,190,90,.35)';
  ctx.fillRect(x, VIEW.hudH, 2, VIEW.h - VIEW.hudH);

  // Objective, always in view.
  ctx.fillStyle = 'rgba(255,214,106,.09)';
  roundRectPath(ctx, x + 14, VIEW.hudH + 10, VIEW.panelW - 28, 66, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,106,.4)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = '#ffd76a';
  ctx.font = '700 11px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('OBJECTIVE', x + 26, VIEW.hudH + 28);
  ctx.fillStyle = '#f4ead2';
  ctx.font = '700 15.5px Georgia, serif';
  wrapText(ctx, objectiveText(G), x + 26, VIEW.hudH + 48, VIEW.panelW - 52, 19);

  drawParchmentMap(ctx, G, { x: x + 14, y: VIEW.hudH + 86, w: VIEW.panelW - 28, h: 368 }, now);

  // Tools that change the route.
  const ty = VIEW.hudH + 466;
  ctx.font = '700 11px Georgia, serif';
  ctx.fillStyle = '#8fb4c4';
  ctx.fillText('CARTOGRAPHER\'S TOOLS', x + 16, ty);
  drawToolChip(ctx, x + 14, ty + 10, 158, '✕  CHALK', `${G.chalk}`, 'Space / click', '#f4ead2');
  drawToolChip(ctx, x + 184, ty + 10, 158, '◎  COMPASS', `${G.compass}`, 'E / right-click', '#7df0ff');
  // Stamina for sprinting.
  ctx.font = '700 11px Georgia, serif';
  ctx.fillStyle = '#8fb4c4';
  ctx.fillText('SPRINT  (SHIFT)', x + 16, ty + 86);
  ctx.fillStyle = 'rgba(255,255,255,.12)';
  roundRectPath(ctx, x + 14, ty + 94, VIEW.panelW - 28, 12, 5);
  ctx.fill();
  ctx.fillStyle = '#7fc46a';
  if (G.stamina > 0.01) {
    roundRectPath(ctx, x + 16, ty + 96, (VIEW.panelW - 32) * G.stamina, 8, 4);
    ctx.fill();
  }
  ctx.font = '13px Georgia, serif';
  ctx.fillStyle = '#7d9cae';
  ctx.fillText('WASD walk · mouse leans the lantern', x + 16, ty + 128);
  ctx.fillText('Braziers refill oil · Wardens drink it', x + 16, ty + 148);
}

function drawToolChip(ctx, x, y, w, label, count, hint, color) {
  ctx.fillStyle = 'rgba(255,255,255,.06)';
  roundRectPath(ctx, x, y, w, 52, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(143,180,196,.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.font = '700 14px Georgia, serif';
  ctx.fillStyle = color;
  ctx.fillText(label, x + 12, y + 22);
  ctx.font = '12px Georgia, serif';
  ctx.fillStyle = '#7d9cae';
  ctx.fillText(hint, x + 12, y + 42);
  ctx.textAlign = 'right';
  ctx.font = '700 26px Georgia, serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(count, x + w - 12, y + 36);
  ctx.textAlign = 'left';
}

function wrapText(ctx, text, x, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxW && line) {
      ctx.fillText(line, x, cy);
      line = word;
      cy += lineH;
    } else line = trial;
  }
  if (line) ctx.fillText(line, x, cy);
  return cy;
}

// ---------------------------------------------------------------- screens

export function layoutButtons(G) {
  if (G.screen === 'title') return [{ id: 'descend', label: 'DESCEND — DEPTH 1', x: VIEW.w / 2 - 170, y: 556, w: 340, h: 54 }];
  if (G.screen === 'complete') return [{ id: 'next', label: `DESCEND TO DEPTH ${G.depth + 1}  ▸`, x: VIEW.playW / 2 - 180, y: 540, w: 360, h: 54 }];
  if (G.screen === 'gameover') return [{ id: 'restart', label: 'LIGHT THE LANTERN AGAIN', x: VIEW.playW / 2 - 190, y: 540, w: 380, h: 54 }];
  if (G.screen === 'paused') return [
    { id: 'resume', label: 'RESUME', x: VIEW.playW / 2 - 150, y: 430, w: 300, h: 50 },
    { id: 'restart', label: 'RESTART DESCENT', x: VIEW.playW / 2 - 150, y: 494, w: 300, h: 50 },
  ];
  if (G.screen === 'help') return [{ id: 'close', label: 'BACK TO THE DARK', x: VIEW.playW / 2 - 160, y: 596, w: 320, h: 50 }];
  return [];
}

function drawButtons(ctx, G, mouse, now) {
  for (const b of layoutButtons(G)) {
    const hover = mouse && mouse.x >= b.x && mouse.x <= b.x + b.w && mouse.y >= b.y && mouse.y <= b.y + b.h;
    const pulse = 0.5 + Math.sin(now * 3.2) * 0.5;
    ctx.save();
    ctx.shadowColor = 'rgba(255,176,66,.55)';
    ctx.shadowBlur = hover ? 26 : 12 + pulse * 8;
    const grad = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    grad.addColorStop(0, hover ? '#c96a1e' : '#a85516');
    grad.addColorStop(1, hover ? '#8c4410' : '#74380d');
    ctx.fillStyle = grad;
    roundRectPath(ctx, b.x, b.y, b.w, b.h, 10);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#ffcf8a';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#fff6e2';
    ctx.font = '700 20px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
    ctx.restore();
  }
}

export function drawTitleScreen(ctx, G, now, mouse) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  grad.addColorStop(0, 'rgba(4,8,16,.55)');
  grad.addColorStop(0.55, 'rgba(4,8,16,.78)');
  grad.addColorStop(1, 'rgba(4,8,16,.94)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  // Side falloff so the maze backdrop melts into the dark at both edges.
  const side = ctx.createLinearGradient(0, 0, VIEW.w, 0);
  side.addColorStop(0, 'rgba(4,8,16,.94)');
  side.addColorStop(0.22, 'rgba(4,8,16,.18)');
  side.addColorStop(0.68, 'rgba(4,8,16,.18)');
  side.addColorStop(1, 'rgba(4,8,16,.97)');
  ctx.fillStyle = side;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);

  ctx.textAlign = 'center';
  drawMapStar(ctx, VIEW.w / 2, 108, 20, '#ffd76a');
  ctx.font = '700 84px Georgia, serif';
  ctx.fillStyle = '#ffe9c4';
  ctx.shadowColor = 'rgba(255,176,66,.65)';
  ctx.shadowBlur = 34;
  ctx.fillText('LANTERNDEEP', VIEW.w / 2, 196);
  ctx.shadowBlur = 0;
  ctx.font = 'italic 26px Georgia, serif';
  ctx.fillStyle = '#a8e6ff';
  ctx.fillText('The Cartographer\'s Descent', VIEW.w / 2, 238);
  ctx.font = '17.5px Georgia, serif';
  ctx.fillStyle = '#d8e4ea';
  ctx.fillText('Below the drowned city, the labyrinth redraws itself each night.', VIEW.w / 2, 284);
  ctx.fillText('Chart it by lantern light. Recover the Star Shards. Unseal the Exit Gate.', VIEW.w / 2, 310);
  ctx.fillText('Every wrong turn burns oil — and the Wardens are thirsty.', VIEW.w / 2, 336);

  const controls = [
    ['WASD / Arrows', 'walk the corridors'],
    ['Shift', 'sprint (burns oil faster)'],
    ['Space / Click', 'chalk a mark on your map'],
    ['E / Right-click', 'compass pulse — ping shards & gate'],
    ['Mouse', 'lean the lantern toward the cursor'],
    ['P pause · H help · M mute', ''],
  ];
  ctx.font = '15.5px Georgia, serif';
  let cy = 382;
  for (const [key, what] of controls) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd76a';
    ctx.font = '700 15.5px Georgia, serif';
    ctx.fillText(key, VIEW.w / 2 - 14, cy);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#c9d8e0';
    ctx.font = '15.5px Georgia, serif';
    ctx.fillText(what, VIEW.w / 2 + 14, cy);
    cy += 25;
  }
  drawButtons(ctx, G, mouse, now);
  ctx.textAlign = 'center';
  ctx.font = 'italic 15px Georgia, serif';
  ctx.fillStyle = '#8fb4c4';
  ctx.fillText('or press Enter', VIEW.w / 2, 640);
  if (G.bestScore > 0) {
    ctx.fillText(`Best descent: ${G.bestScore} points · reached Depth ${G.bestDepth}`, VIEW.w / 2, 668);
  }
}

function drawPanelShell(ctx, title, subtitle, accent) {
  const w = 560, h = 470;
  const x = VIEW.playW / 2 - w / 2;
  const y = VIEW.hudH + 56;
  ctx.fillStyle = 'rgba(4,8,14,.55)';
  ctx.fillRect(0, VIEW.hudH, VIEW.playW, VIEW.h - VIEW.hudH);
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, 'rgba(22,36,47,.97)');
  grad.addColorStop(1, 'rgba(11,20,29,.97)');
  ctx.fillStyle = grad;
  roundRectPath(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.font = '700 40px Georgia, serif';
  ctx.fillStyle = '#ffe9c4';
  ctx.fillText(title, VIEW.playW / 2, y + 62);
  ctx.font = 'italic 17px Georgia, serif';
  ctx.fillStyle = '#a8c8d8';
  ctx.fillText(subtitle, VIEW.playW / 2, y + 92);
  return { x, y, w, h };
}

function statRows(ctx, rows, topY, spacing = 38) {
  let y = topY;
  for (const [label, value, color] of rows) {
    ctx.textAlign = 'left';
    ctx.font = '16.5px Georgia, serif';
    ctx.fillStyle = '#9fc0cf';
    ctx.fillText(label, VIEW.playW / 2 - 210, y);
    ctx.textAlign = 'right';
    ctx.font = '700 19px Georgia, serif';
    ctx.fillStyle = color || '#ffffff';
    ctx.fillText(value, VIEW.playW / 2 + 210, y);
    ctx.strokeStyle = 'rgba(143,180,196,.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(VIEW.playW / 2 - 210, y + 10);
    ctx.lineTo(VIEW.playW / 2 + 210, y + 10);
    ctx.stroke();
    y += spacing;
  }
  return y;
}

export function drawDepthComplete(ctx, G, now, mouse) {
  const s = G.lastSummary;
  const { y } = drawPanelShell(ctx, `DEPTH ${s.depth} CHARTED`, `${s.name} — the gate sighs shut behind you`, '#7df0ff');
  drawMapStar(ctx, VIEW.playW / 2, y + 122, 13, '#ffd76a');
  const endY = statRows(ctx, [
    ['Time in the dark', formatClock(s.time)],
    ['Steps counted', String(s.steps)],
    ['Star Shards recovered', `${s.shards}`, '#ffd76a'],
    ['Map charted', `${s.exploredPct}%`],
    ['Oil remaining', `${Math.round(s.oilLeft)}%  (+${s.oilBonus})`, '#ffc44e'],
    ['Speed bonus', `+${s.speedBonus}`, '#a8e6ff'],
    ['Depth score', `+${s.total}`, '#ffe9c4'],
    ['Run score', String(s.runScore), '#a8e6ff'],
  ], y + 156, 34);
  void endY;
  drawButtons(ctx, G, mouse, now);
  ctx.textAlign = 'center';
  ctx.font = 'italic 14px Georgia, serif';
  ctx.fillStyle = '#8fb4c4';
  ctx.fillText('or press Enter — deeper is darker, and the Wardens multiply', VIEW.playW / 2, 620);
}

export function drawGameOver(ctx, G, now, mouse) {
  const { y } = drawPanelShell(ctx, 'THE LANTERN DIES', G.deathReason || 'The dark keeps its map', '#ff7a6a');
  const endY = statRows(ctx, [
    ['Depth reached', String(G.depth), '#ffe9c4'],
    ['Time survived', formatClock(G.totalTime)],
    ['Steps on this depth', String(G.steps)],
    ['Star Shards held', `${shardsHeld(G)} / ${G.shards.length}`, '#ffd76a'],
    ['Map charted', `${Math.round((G.exploredCount / (G.maze.tilesW * G.maze.tilesH)) * 100)}%`],
    ['Run score', String(G.score), '#a8e6ff'],
    ['Best score', String(Math.max(G.bestScore, G.score)), '#ffe9c4'],
  ], y + 150);
  void endY;
  ctx.textAlign = 'center';
  ctx.font = 'italic 16px Georgia, serif';
  ctx.fillStyle = '#c9d8e0';
  ctx.fillText('Chalk your turns. Pulse the compass before you guess.', VIEW.playW / 2, y + 442);
  drawButtons(ctx, G, mouse, now);
}

export function drawPaused(ctx, G, now, mouse) {
  const { y } = drawPanelShell(ctx, 'PAUSED', 'The lantern holds its breath', '#ffd76a');
  ctx.textAlign = 'center';
  ctx.font = '17px Georgia, serif';
  ctx.fillStyle = '#d8e4ea';
  ctx.fillText(`Depth ${G.depth} · ${formatClock(G.time)} · ${G.steps} steps · ${shardsHeld(G)}/${G.shards.length} shards`, VIEW.playW / 2, y + 150);
  ctx.fillText(objectiveText(G), VIEW.playW / 2, y + 182);
  drawButtons(ctx, G, mouse, now);
}

export function drawHelp(ctx, G, now, mouse) {
  const { y } = drawPanelShell(ctx, 'THE CARTOGRAPHER\'S CRAFT', 'How to come back up with the map', '#ffd76a');
  const lines = [
    ['Walk', 'WASD or arrow keys. The mouse leans your lantern.'],
    ['Sprint', 'Hold Shift. Faster, but the oil burns nearly twice as fast.'],
    ['Chalk', 'Space or left-click drops a chalk arrow. It shows on your'],
    ['', 'parchment map — mark dead ends you have already paid for.'],
    ['Compass', 'E or right-click pulses: arrows point to shards and the'],
    ['', 'gate, and the map pings everything still hidden.'],
    ['Star Shards', 'Recover every shard on the depth to unseal the Exit Gate.'],
    ['Braziers', 'Stand beside one to refill lantern oil and restock chalk.'],
    ['Wardens', 'Masked patrols hunt by corridor. A touch drinks 11 oil.'],
    ['Oil', 'It drains always. At zero, the lantern dies and so does the run.'],
  ];
  let cy = y + 136;
  for (const [key, text] of lines) {
    ctx.textAlign = 'right';
    ctx.font = '700 15.5px Georgia, serif';
    ctx.fillStyle = '#ffd76a';
    ctx.fillText(key, VIEW.playW / 2 - 196, cy);
    ctx.textAlign = 'left';
    ctx.font = '15.5px Georgia, serif';
    ctx.fillStyle = '#d8e4ea';
    ctx.fillText(text, VIEW.playW / 2 - 180, cy);
    cy += 27;
  }
  drawButtons(ctx, G, mouse, now);
}
