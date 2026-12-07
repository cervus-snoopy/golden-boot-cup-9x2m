// Golden Boot Cup — entrypoint (Node 22, TypeScript as-is, no build step).
//
// Hands the game in: copies game/ and screenshots/ from this repository into
// the output directory and writes /output/dossier.json with buildDossier from
// vendor/makefun-game.ts (the kit's copy, unchanged). All paths resolve from
// this file's own location, never from the working directory, so the program
// runs the same from any directory. Outside the grader, MAKEFUN_OUTPUT_DIR
// stands in for /output.

import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

const dossier = buildDossier(out, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});
writeFileSync(join(out, 'dossier.json'), dossier);

console.log(`Golden Boot Cup handed in: ${out} (dossier ${dossier.length} bytes)`);
