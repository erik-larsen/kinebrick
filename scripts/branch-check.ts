// The helper of the workflow "Check every branch" (.github/workflows/branch-check.yml), which runs
// the function check (check-functions.ts) on GitHub's machines, split over several of them.
//
//   npx tsx scripts/branch-check.ts shares 8
//       Splits the sets that have functions into 8 shares of about the same work, by the seconds
//       each set's last check took, and prints them as JSON: [{"share":1,"sets":"8110-1 855-1"}, …].
//       Fails if a set's model file isn't there, so that a failed download is seen at once.
//   npx tsx scripts/branch-check.ts compare <commit>
//       Compares every function's record in data/sets/ with the one at that commit, and prints, as
//       Markdown, how many are the same to the last digit, how many differ only in figures, and
//       each one whose result differs. It judges nothing: npm run ratchet says what got worse.

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SETS_DIR = 'data/sets';
// What a record holds of the run and not of the model: these differ from run to run.
const OF_THE_RUN = ['seconds', 'peak'];

export interface Work {
  name: string;
  seconds: number;
}

// The sets in `count` shares: the slowest set first, each to the share with the least work so far.
export function shareOut(sets: Work[], count: number): string[][] {
  const shares = Array.from({ length: count }, () => ({ names: [] as string[], seconds: 0 }));
  const slowestFirst = [...sets].sort((a, b) => b.seconds - a.seconds || (a.name < b.name ? -1 : 1));
  for (const set of slowestFirst) {
    let least = shares[0];
    for (const share of shares) if (share.seconds < least.seconds) least = share;
    least.names.push(set.name);
    // A set takes some time to load, however short its check was.
    least.seconds += Math.max(set.seconds, 1);
  }
  return shares.map((share) => share.names).filter((names) => names.length > 0);
}

// How far two records are apart: 0 if they are the same, the largest difference between two of
// their numbers, or Infinity if anything else in them differs (a word, a part, a missing entry).
export function apart(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b);
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return Infinity;
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
  let most = 0;
  for (const key of new Set([...Object.keys(x), ...Object.keys(y)])) {
    if (OF_THE_RUN.includes(key)) continue;
    if (!(key in x) || !(key in y)) return Infinity;
    most = Math.max(most, apart(x[key], y[key]));
  }
  return most;
}

function setFiles(): string[] {
  return readdirSync(SETS_DIR).filter((f) => f.endsWith('.json')).sort();
}

function printShares(count: number) {
  const sets: Work[] = [];
  const missing: string[] = [];
  for (const file of setFiles()) {
    const { curated, generated } = JSON.parse(readFileSync(join(SETS_DIR, file), 'utf-8'));
    if (!curated?.functions?.length) continue;
    for (const model of [curated.model, ...curated.functions.map((f: { model?: string }) => f.model)]) {
      if (model && !existsSync(model) && !missing.includes(model)) missing.push(model);
    }
    sets.push({ name: file.replace('.json', ''), seconds: generated?.seconds ?? 60 });
  }
  if (missing.length) {
    console.error(`${missing.length} model files are missing:\n  ${missing.join('\n  ')}`);
    process.exit(1);
  }
  console.log(JSON.stringify(shareOut(sets, count).map((names, i) => ({ share: i + 1, sets: names.join(' ') }))));
}

function printCompared(commit: string) {
  let same = 0;
  let figures = 0;
  let largest = 0;
  const others: string[] = [];
  for (const file of setFiles()) {
    const now = JSON.parse(readFileSync(join(SETS_DIR, file), 'utf-8'));
    let was;
    try {
      was = JSON.parse(execFileSync('git', ['show', `${commit}:${SETS_DIR}/${file}`], { encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }));
    } catch {
      others.push(`| ${now.set} | all | not there | new set |`);
      continue;
    }
    const [is, old] = [now.generated?.functions ?? [], was.generated?.functions ?? []];
    for (let i = 0; i < Math.max(is.length, old.length); i++) {
      const far = apart(is[i], old[i]);
      if (is[i]?.result !== old[i]?.result) others.push(`| ${now.set} | ${i + 1} | ${old[i]?.result ?? 'not there'} | ${is[i]?.result ?? 'not there'} |`);
      else if (far === 0) same++;
      else {
        figures++;
        if (far !== Infinity) largest = Math.max(largest, far);
      }
    }
  }
  console.log(`Against ${commit.slice(0, 9)}: ${same} functions are the same to the last digit, ${figures} have the same result with other details (the largest difference between two numbers is ${largest}), and ${others.length} differ in result.`);
  if (others.length) console.log(`\n| Set | Function | Before | Now |\n| --- | --- | --- | --- |\n${others.join('\n')}`);
}

function main() {
  const [what, value] = process.argv.slice(2);
  if (what === 'shares' && Number(value) > 0) printShares(Number(value));
  else if (what === 'compare' && value) printCompared(value);
  else {
    console.error('Usage: npx tsx scripts/branch-check.ts shares <count> | compare <commit>');
    process.exit(2);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
