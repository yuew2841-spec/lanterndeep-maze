// Depth recipes for the descent. Each depth is bigger, darker and hungrier
// than the last, and the reason is always visible: more shards to recover,
// more Wardens on patrol, less oil in the lamp, a tighter lantern radius.

const DEPTH_TABLE = [
  // cellsW, cellsH, shards, wardens, braziers, oilSeconds, lanternTiles, braid
  { w: 13, h: 10, shards: 3, wardens: 1, braziers: 3, oil: 210, lantern: 5.6, braid: 0.16 },
  { w: 16, h: 12, shards: 3, wardens: 2, braziers: 3, oil: 205, lantern: 5.3, braid: 0.14 },
  { w: 19, h: 14, shards: 4, wardens: 2, braziers: 4, oil: 200, lantern: 5.0, braid: 0.13 },
  { w: 22, h: 16, shards: 4, wardens: 3, braziers: 4, oil: 195, lantern: 4.8, braid: 0.12 },
  { w: 25, h: 18, shards: 5, wardens: 3, braziers: 5, oil: 190, lantern: 4.6, braid: 0.11 },
  { w: 28, h: 20, shards: 5, wardens: 4, braziers: 5, oil: 185, lantern: 4.4, braid: 0.10 },
];

const DEPTH_NAMES = [
  'The Drowned Vestibule',
  'Galleries of Silt',
  'The Cartographer\'s Folly',
  'Vaults of the Ninth Bell',
  'The Sunken Meridian',
  'Where the Map Ends',
];

export function depthConfig(depth) {
  const i = Math.min(depth - 1, DEPTH_TABLE.length - 1);
  const base = DEPTH_TABLE[i];
  const beyond = Math.max(0, depth - DEPTH_TABLE.length);
  return {
    depth,
    name: DEPTH_NAMES[i] + (beyond > 0 ? ` +${beyond}` : ''),
    cellsW: base.w + beyond * 3,
    cellsH: base.h + beyond * 2,
    shards: base.shards + Math.floor(beyond / 2),
    wardens: base.wardens + Math.floor(beyond / 2),
    braziers: base.braziers + Math.floor(beyond / 2),
    oilSeconds: Math.max(120, base.oil - beyond * 5),
    lanternTiles: Math.max(3.6, base.lantern - beyond * 0.12),
    braid: base.braid,
    wardenSpeed: 1.55 + Math.min(0.85, (depth - 1) * 0.11),
    parSeconds: 75 + depth * 35,
  };
}

// Score for clearing a depth: shards and speed pay, dawdling and backtracking
// (steps) quietly tax you, leftover oil is worth banking.
export function depthScore({ cfg, time, steps, shards, oilLeft }) {
  const shardPoints = shards * 250;
  const speedBonus = Math.max(0, Math.round((cfg.parSeconds - time) * 6));
  const oilBonus = Math.round(oilLeft * 3);
  const stepTax = Math.round(steps * 0.35);
  const depthBonus = cfg.depth * 400;
  return {
    shardPoints, speedBonus, oilBonus, stepTax, depthBonus,
    total: Math.max(100, shardPoints + speedBonus + oilBonus + depthBonus - stepTax),
  };
}
