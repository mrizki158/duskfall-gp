// Duskfall GP: the entry program (Node 22, standard library only). The
// game is this directory's game/ folder, plain static files a desktop
// browser loads offline (game/index.html and its ES modules, no library
// and no network request), and this program hands it in: it copies game/
// and screenshots/ from beside this file to /output and writes
// /output/dossier.json, the summary the judge reads, with the vendored
// make.fun library.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import { DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The scorer's own caps (reference/gate.json): only text_max_bytes shapes
// the bytes; the others refuse an entry the scorer would refuse (more than
// 4 screenshots or one over 256 KiB; more than 993 files in game/ or
// 48 MiB of game files, in all, or a path under game/ over 1000 bytes:
// game/ counts beside /output's own 1000-entry cap, its screenshots/ and
// dossier.json).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
try {
  writeFileSync(
    join(out, 'dossier.json'),
    buildDossier(out, caps),
  );
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; print every one, each path
  // with the cap it is over, and exit 1. The grader keeps a run's output
  // from you, so a local run (above) is where you read this before you submit.
  console.error(refusalReport(out, 'game', caps, err));
  process.exitCode = 1;
}

// ---- dossier refusals: this block is the same in every make.fun game and app kit's main.ts ----

/**
 * Every refusal buildDossier would make of `dir` under `caps`, one line each, where buildDossier itself stops at the
 * first: a cap (`dossier cap:`) with the path over it and what was measured, a count or bytes, or another rule a file
 * breaks (`dossier:`). `root` is the directory the kit hands in, game or app. It reads only directory listings and
 * each screenshot's first 8 bytes.
 */
function refusalReport(dir: string, root: 'game' | 'app', caps: DossierCaps, err: Error): string {
  const lines: string[] = [`dossier: ${err.message}`];
  const counts = { files: 0, bytes: 0 };
  const walk = (path: string): void => {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const full = join(path, entry.name);
      if (entry.isDirectory()) {
        counts.files += 1;
        walk(full);
      } else if (entry.isFile()) {
        counts.files += 1;
        counts.bytes += lstatSync(full).size;
        if (entry.name === 'index.html' && path === join(dir, root)) {
          const size = lstatSync(full).size;
          if (size > INDEX_HTML_MAX_BYTES) lines.push(`dossier cap: ${root}/index.html is ${size} bytes, over ${INDEX_HTML_MAX_BYTES}`);
        }
        if (full.length > GAME_PATH_MAX_BYTES) lines.push(`dossier cap: path over ${GAME_PATH_MAX_BYTES} bytes: ${full}`);
      }
    }
  };
  walk(join(dir, root));
  const shotsDir = join(dir, 'screenshots');
  if (existsSync(shotsDir)) {
    for (const entry of readdirSync(shotsDir, { withFileTypes: true })) {
      if (!entry.isFile() || entry.name.startsWith('.')) continue;
      counts.files += 1;
      const full = join(shotsDir, entry.name);
      const size = lstatSync(full).size;
      counts.bytes += size;
      if (size > DOSSIER_MAX_BYTES) lines.push(`dossier cap: screenshots/${entry.name} is ${size} bytes, over ${DOSSIER_MAX_BYTES}`);
      const fd = openSync(full, 'r');
      const head = Buffer.alloc(8);
      readSync(fd, head, 0, 8, 0);
      closeSync(fd);
      const isPng = head[0] === 0x89 && head[1] === 0x50;
      const isJpeg = head[0] === 0xff && head[1] === 0xd8;
      if (!isPng && !isJpeg) lines.push(`dossier: screenshots/${entry.name} is neither PNG nor JPEG`);
    }
  }
  if (counts.files > 1000) lines.push(`dossier cap: /output holds ${counts.files} entries, over 1000`);
  if (counts.bytes > 64 * 1024 * 1024) lines.push(`dossier cap: /output holds ${counts.bytes} bytes, over 64 MiB`);
  return lines.join('\n');
}
