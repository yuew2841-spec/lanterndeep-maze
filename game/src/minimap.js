// The cartographer's parchment: a hand-drawn map that fills in as the
// lantern explores. Unexplored stone stays blank parchment; inked corridors,
// chalk marks, braziers, shards and the gate appear once truly seen. A
// compass pulse briefly pings everything still hidden.

import { tileNoise } from './rng.js';

export function drawParchmentMap(ctx, G, rect, now) {
  const { x, y, w, h } = rect;
  drawParchmentSheet(ctx, x, y, w, h);

  ctx.save();
  ctx.fillStyle = '#5a4020';
  ctx.font = '700 15px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('CARTOGRAPHER\'S MAP', x + 14, y + 24);
  ctx.textAlign = 'right';
  ctx.font = 'italic 13px Georgia, serif';
  ctx.fillStyle = '#7a5a30';
  const pct = Math.round((G.exploredCount / (G.maze.tilesW * G.maze.tilesH)) * 100);
  ctx.fillText(`${pct}% charted`, x + w - 14, y + 24);
  ctx.strokeStyle = 'rgba(90,64,32,.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 12, y + 32);
  ctx.lineTo(x + w - 12, y + 32);
  ctx.stroke();

  const mapX = x + 12, mapY = y + 40, mapW = w - 24, mapH = h - 56;
  const maze = G.maze;
  const scale = Math.min(mapW / maze.tilesW, mapH / maze.tilesH);
  const ox = mapX + (mapW - maze.tilesW * scale) / 2;
  const oy = mapY + (mapH - maze.tilesH * scale) / 2;
  const px = (tx) => ox + tx * scale;
  const py = (ty) => oy + ty * scale;

  // Inked tiles: floors are pale washed paths, walls are dark ink blocks.
  for (let ty = 0; ty < maze.tilesH; ty++) {
    for (let tx = 0; tx < maze.tilesW; tx++) {
      const idx = ty * maze.tilesW + tx;
      if (!G.explored[idx]) continue;
      if (maze.wall[idx]) {
        ctx.fillStyle = `rgba(58,42,28,${0.82 + tileNoise(tx, ty, 3) * 0.18})`;
        ctx.fillRect(px(tx), py(ty), scale + 0.6, scale + 0.6);
      } else {
        ctx.fillStyle = 'rgba(255,246,214,.92)';
        ctx.fillRect(px(tx), py(ty), scale + 0.6, scale + 0.6);
      }
    }
  }
  // A faint dotted route memory: where you have chalked, the map remembers.
  ctx.strokeStyle = 'rgba(146,64,32,.75)';
  ctx.lineWidth = 1.6;
  for (const m of G.chalkMarks) {
    const cx = px(m.x), cy = py(m.y);
    const s = Math.max(3.4, scale * 0.55);
    ctx.beginPath();
    ctx.moveTo(cx - s, cy - s); ctx.lineTo(cx + s, cy + s);
    ctx.moveTo(cx + s, cy - s); ctx.lineTo(cx - s, cy + s);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(m.angle) * s * 2.1, cy + Math.sin(m.angle) * s * 2.1);
    ctx.stroke();
  }

  for (const b of G.braziers) {
    if (!b.seen) continue;
    drawMapDot(ctx, px(b.x), py(b.y), Math.max(3, scale * 0.5), '#e06a1b', '#fff2d8');
  }
  const compassing = G.compassTimer > 0;
  for (const s of G.shards) {
    if (s.taken) continue;
    if (s.seen) drawMapStar(ctx, px(s.x), py(s.y), Math.max(5, scale * 0.85), '#c9930a');
    else if (compassing) drawPingRing(ctx, px(s.x), py(s.y), now, '#c9930a');
  }
  if (G.gate.seen || compassing) {
    drawMapGate(ctx, px(G.gate.x), py(G.gate.y), Math.max(6, scale * 1.05), G.gate.open, now);
    if (!G.gate.seen && compassing) drawPingRing(ctx, px(G.gate.x), py(G.gate.y), now, '#0e7d8c');
  }
  for (const wd of G.wardens) {
    const tx = Math.floor(wd.x), ty = Math.floor(wd.y);
    if (tx < 0 || ty < 0 || tx >= maze.tilesW || ty >= maze.tilesH) continue;
    if (!G.explored[ty * maze.tilesW + tx]) continue;
    drawMapDot(ctx, px(wd.x), py(wd.y), Math.max(3.4, scale * 0.55), '#b3232a', '#ffe3de');
  }

  // The cartographer: an amber arrowhead pointing the way they face.
  const cx = px(G.player.x), cy = py(G.player.y);
  const a = G.player.face;
  const r = Math.max(6.5, scale * 1.05);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(a);
  ctx.fillStyle = '#b3540a';
  ctx.strokeStyle = '#fff6da';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(r, 0); ctx.lineTo(-r * 0.75, r * 0.62); ctx.lineTo(-r * 0.35, 0); ctx.lineTo(-r * 0.75, -r * 0.62);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.restore();

  // Compass rose in the corner of the sheet.
  drawCompassRose(ctx, x + w - 34, y + h - 32, 17, now, compassing);
  ctx.restore();
}

function drawParchmentSheet(ctx, x, y, w, h) {
  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, '#e8d3a1');
  grad.addColorStop(0.55, '#dec48e');
  grad.addColorStop(1, '#cdb078');
  ctx.fillStyle = grad;
  roundRectPath(ctx, x, y, w, h, 8);
  ctx.fill();
  // Fibre flecks and age spots, stable per position.
  for (let i = 0; i < 90; i++) {
    const fx = x + tileNoise(i, 11, 5) * w;
    const fy = y + tileNoise(7, i, 9) * h;
    ctx.fillStyle = `rgba(122,90,48,${0.05 + tileNoise(i, i, 2) * 0.1})`;
    ctx.fillRect(fx, fy, 2.2, 1.1);
  }
  ctx.strokeStyle = 'rgba(90,64,32,.8)';
  ctx.lineWidth = 2;
  roundRectPath(ctx, x + 3, y + 3, w - 6, h - 6, 6);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(90,64,32,.35)';
  ctx.lineWidth = 1;
  roundRectPath(ctx, x + 7, y + 7, w - 14, h - 14, 5);
  ctx.stroke();
}

export function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

function drawMapDot(ctx, x, y, r, fill, ring) {
  ctx.fillStyle = fill;
  ctx.strokeStyle = ring;
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
}

export function drawMapStar(ctx, x, y, r, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.strokeStyle = '#fff6da';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const rad = i % 2 === 0 ? r : r * 0.42;
    const px = Math.cos(ang) * rad, py = Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}

function drawMapGate(ctx, x, y, r, open, now) {
  const pulse = 1 + Math.sin(now * 4) * 0.12;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(pulse, pulse);
  ctx.fillStyle = open ? '#0e9db4' : '#37505e';
  ctx.strokeStyle = '#eaffff';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-r * 0.7, r);
  ctx.lineTo(-r * 0.7, -r * 0.25);
  ctx.quadraticCurveTo(0, -r * 1.25, r * 0.7, -r * 0.25);
  ctx.lineTo(r * 0.7, r);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = open ? '#d8fbff' : '#9fc4cf';
  ctx.beginPath(); ctx.arc(0, r * 0.15, r * 0.3, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawPingRing(ctx, x, y, now, color) {
  const t = (now * 0.9) % 1;
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.85 * (1 - t);
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, 4 + t * 16, 0, Math.PI * 2); ctx.stroke();
  ctx.globalAlpha = 1;
  drawMapDot(ctx, x, y, 2.6, color, '#ffffff');
}

function drawCompassRose(ctx, x, y, r, now, spinning) {
  ctx.save();
  ctx.translate(x, y);
  if (spinning) ctx.rotate(Math.sin(now * 6) * 0.5);
  ctx.strokeStyle = 'rgba(90,64,32,.75)';
  ctx.fillStyle = 'rgba(90,64,32,.85)';
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.25, Math.sin(a) * r * 0.25);
    ctx.lineTo(Math.cos(a + 0.32) * r * 0.55, Math.sin(a + 0.32) * r * 0.55);
    ctx.lineTo(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95);
    ctx.lineTo(Math.cos(a - 0.32) * r * 0.55, Math.sin(a - 0.32) * r * 0.55);
    ctx.closePath(); ctx.fill();
  }
  ctx.font = '700 10px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', 0, -r - 3);
  ctx.restore();
}
