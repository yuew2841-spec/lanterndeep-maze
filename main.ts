// Lanterndeep — The Cartographer's Descent: hand-in program.
// Copies the static game and its screenshots to the output directory and
// writes dossier.json with the vendored make.fun library, under the same
// caps the scorer applies. Node 22, standard library only.
//
// Local check:  mkdir -p /tmp/maze-out && MAKEFUN_OUTPUT_DIR=/tmp/maze-out node main.ts
// Play locally: node serve.ts   (then open the printed address)

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(outputDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });
if (existsSync(join(repoRoot, 'screenshots'))) {
  cpSync(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
}

const dossier = buildDossier(outputDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(outputDir, 'dossier.json'), dossier);
console.log(`Lanterndeep handed in: game/, screenshots/ and dossier.json (${dossier.length} bytes) written to ${outputDir}`);
