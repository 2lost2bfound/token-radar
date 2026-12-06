// Token Radar entrypoint.
//
// Reads one DefiLlama-shaped snapshot, scores the pre-token protocols with
// lib/model.ts, and lays the result out for the judge:
//   board.json   the ranked rows exactly as the model returns them
//   data.js      window.RADAR, the dataset the static dashboard renders
//   dashboard/   the page that reads data.js
//   screenshots/ the hand-in images
//   dossier.json the sealed summary built from the output directory
//
// Environment: MAKEFUN_OUTPUT_DIR replaces /output when running locally.
// Usage: node main.ts [--input <snapshot.json|directory>] [--output <directory>]

import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  copyFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRadar, boardIssue, dataScript, parseSnapshot, SnapshotError } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const ENTRY_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_INPUT = '/input/snapshot.json';
const DEFAULT_OUTPUT = '/output';
const DOSSIER_TEXT_CAP = 65536;
const SHOT_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** The output location: --output wins, then MAKEFUN_OUTPUT_DIR, then /output. */
function outputDirectory(argv: string[]): string {
  return resolve(flagValue(argv, '--output') ?? process.env.MAKEFUN_OUTPUT_DIR ?? DEFAULT_OUTPUT);
}

/** Return the value after a long flag, supporting both `--flag value` and `--flag=value`. */
function flagValue(argv: string[], flag: string): string | undefined {
  const prefix = `${flag}=`;
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]!;
    if (token === flag) {
      const next = argv[i + 1];
      if (next === undefined) throw new Error(`${flag} needs a value`);
      return next;
    }
    if (token.startsWith(prefix)) return token.slice(prefix.length);
  }
  return undefined;
}

/** Turn the --input value (a file or a directory) into the snapshot file to read. */
function snapshotFile(argv: string[]): string {
  const asked = resolve(flagValue(argv, '--input') ?? DEFAULT_INPUT);
  if (!existsSync(asked)) throw new Error(`no snapshot at ${asked}; pass --input <snapshot.json|directory>`);
  const looksLikeDir = statSync(asked).isDirectory() || (!asked.endsWith('.json') && !statSync(asked).isFile());
  return looksLikeDir ? join(asked, 'snapshot.json') : asked;
}

/** Copy regular files from one directory to another, skipping dotfiles and subdirectories. */
function copyFlatDirectory(source: string, destination: string): number {
  if (!existsSync(source)) return 0;
  if (!statSync(source).isDirectory()) throw new Error(`${source} is not a directory`);
  mkdirSync(destination, { recursive: true });
  let count = 0;
  for (const name of readdirSync(source)) {
    if (name.startsWith('.')) continue;
    const from = join(source, name);
    if (!statSync(from).isFile()) continue;
    copyFileSync(from, join(destination, name));
    count += 1;
  }
  return count;
}

function run(): void {
  const argv = process.argv.slice(2);
  const inputFile = snapshotFile(argv);
  const outDir = outputDirectory(argv);

  let raw: string;
  try {
    raw = readFileSync(inputFile, 'utf8');
  } catch (error) {
    throw new Error(`cannot read snapshot ${inputFile}: ${(error as Error).message}`);
  }

  const snapshot = parseSnapshot(raw);
  const { board, radar } = buildRadar(snapshot);
  const problem = boardIssue(board, snapshot);
  if (problem !== null) throw new Error(`the model produced a board the gate rejects: ${problem}`);

  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'board.json'), JSON.stringify({ rows: board }) + '\n');
  writeFileSync(join(outDir, 'data.js'), dataScript(radar));

  const dashboardCopy = copyFlatDirectory(join(ENTRY_DIR, 'dashboard'), join(outDir, 'dashboard'));
  const shotCopy = copyFlatDirectory(join(ENTRY_DIR, 'screenshots'), join(outDir, 'screenshots'));
  if (shotCopy === 0) throw new Error('screenshots/ is empty: the entry needs the board, detail and filtered views');
  for (const name of readdirSync(join(outDir, 'screenshots'))) {
    if (!SHOT_NAME.test(name)) throw new Error(`screenshots/${name}: use letters, digits, dot, underscore or dash`);
  }

  const dossier = buildDossier(outDir, { text_max_bytes: DOSSIER_TEXT_CAP });
  writeFileSync(join(outDir, 'dossier.json'), dossier);

  const progress = [
    `token-radar: scored ${board.length} pre-token protocols`,
    `(${radar.watchlist_covered}/${radar.watchlist_size} watchlist, ${radar.live_size} live)`,
    `from ${snapshot.protocols.length} records`,
  ].join(' ');
  process.stdout.write(
    `${progress}\n` +
      `token-radar: wrote board.json, data.js, ${dashboardCopy} dashboard file(s), ` +
      `${shotCopy} screenshot(s) and dossier.json to ${outDir}\n`,
  );
}

function main(): void {
  try {
    run();
  } catch (error) {
    const prefix = error instanceof SnapshotError ? 'bad snapshot' : 'failed';
    process.stderr.write(`token-radar: ${prefix}: ${(error as Error).message}\n`);
    process.exitCode = 1;
  }
}

main();
