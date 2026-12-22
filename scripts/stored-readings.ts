// Keeps in the repository, in data/readings, the readings that the records in data/sets name.
//
//   npm run readings
//
// A set's record holds only the digest of the readings its check made (see Kept in
// check-functions.ts); the readings themselves are a file in the home folder of the machine that
// made the record. Another machine needs that file to tell that a set's check can't have changed,
// and so to leave the set out: GitHub's, which check every pushed branch (docs/branch-check).
//
// Run it whenever records are stored, before the commit. It copies the files that are missing,
// removes those that no record names any more, and changes nothing if one can't be found.

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { digestOf } from './value-digest.ts';

const SETS_DIR = 'data/sets';
export const STORED = 'data/readings';
// Where the check keeps them on this machine (READINGS in check-functions.ts).
const KEPT = process.env.KINEBRICK_READINGS ?? join(homedir(), '.cache', 'kinebrick', 'readings');

// The file of readings each set's record names, by set. A set never checked to its end names none.
export function namedReadings(setsDir = SETS_DIR): Map<string, string> {
  const named = new Map<string, string>();
  for (const file of readdirSync(setsDir).filter((f) => f.endsWith('.json')).sort()) {
    const digest = JSON.parse(readFileSync(join(setsDir, file), 'utf-8')).generated?.replay?.readings;
    if (digest) named.set(file.replace('.json', ''), `${digest}.json.gz`);
  }
  return named;
}

// The sets whose readings aren't in the folder, and the files there that no record names.
export function unlike(named: Map<string, string>, stored: string[]): { missing: string[]; extra: string[] } {
  const wanted = new Set(named.values());
  return {
    missing: [...named].filter(([, file]) => !stored.includes(file)).map(([set]) => set),
    extra: stored.filter((file) => !wanted.has(file)),
  };
}

// Whether a file holds what its name says: it is named by the digest of what is in it.
function isWhole(dir: string, file: string): boolean {
  try {
    return `${digestOf(gunzipSync(readFileSync(join(dir, file))).toString('utf-8'))}.json.gz` === file;
  } catch {
    return false;
  }
}

function main() {
  mkdirSync(STORED, { recursive: true });
  const named = namedReadings();
  const { missing, extra } = unlike(named, readdirSync(STORED));
  const lost = missing.filter((set) => !existsSync(join(KEPT, named.get(set)!)) || !isWhole(KEPT, named.get(set)!));
  if (lost.length) {
    console.error(`Nothing changed: the readings of ${lost.join(', ')} aren't in ${KEPT}. Check these sets again on this machine, or run this where their records were made.`);
    process.exit(1);
  }
  for (const set of missing) copyFileSync(join(KEPT, named.get(set)!), join(STORED, named.get(set)!));
  for (const file of extra) rmSync(join(STORED, file));
  console.log(`${named.size} sets' readings in ${STORED}: ${missing.length} added, ${extra.length} removed`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
