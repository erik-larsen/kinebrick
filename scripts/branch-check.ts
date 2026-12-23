// The helper of the workflow "Check every branch" (.github/workflows/branch-check.yml), which runs
// the function check (check-functions.ts) on GitHub's machines, split over several of them.
//
//   npx tsx scripts/branch-check.ts shares 8
//       Splits the sets that have functions into 8 shares of about the same work, by the seconds
//       each set's last check took, and prints them as JSON: [{"share":1,"sets":"8110-1 855-1"}, …].
//       Fails if a set's model file isn't there, so that a failed download is seen at once.
//   npx tsx scripts/branch-check.ts changed <commit>
//       Prints the sets of which something changed since that commit, on one line: these are always
//       checked (see changedSets).
//   npx tsx scripts/branch-check.ts stored <folder> [set …]
//       Compares the record that the branch stores for each of these sets with the one just made, in
//       the folder, and prints as Markdown where they differ. Fails if a function's result differs,
//       or if a set's record was not made.
//   npx tsx scripts/branch-check.ts compare <commit> [file]
//       Compares every function's record in data/sets/ with the one at that commit, and prints, as
//       Markdown, how many are the same to the last digit, each one whose result differs, and each
//       one that has the same result with other details, the largest difference first (at most 40). It
//       names each model that stands on the ground otherwise than it did (see standing.ts), too.
//       It judges nothing: npm run ratchet says what got worse.
//       With a file named, writes every difference there, however small (see figureList), and names it.

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { keptFileName } from '../src/collisions.ts';
import { setOfFile } from '../src/errata.ts';
import { joinSetOf } from '../src/joins.ts';
import { standsOtherwise } from './standing.ts';

const SETS_DIR = 'data/sets';
// What a record holds of the run and not of the model: these differ from run to run.
const OF_THE_RUN = ['seconds', 'peak'];
// So many functions with the same result and other details are named on the summary page.
const MOST_DETAILS = 40;
// The check rounds its figures to a hundredth: two that are no further apart than this are the same.
const ROUNDING = 0.01;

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

// An entry of a record as it is to be compared. Two of them hold parts by their numbers, and a part's
// number is a name, not a size: compared as numbers, another part met at a stop came out as a
// difference of 3790 (the 8012's function 1). So the friction pins freed for a press with Shift
// (shiftPressed) are read as words, and so are the two parts that met at each stop (collisionStops).
// The stops are named by their control and way, not by their place in the list, so that one that is
// gone doesn't set each stop after it against another way's; how far the control had turned there
// stays a number.
function comparable(key: string, value: unknown): unknown {
  if (key === 'shiftPressed' && Array.isArray(value)) return value.map((part) => `p${part}`);
  if (key !== 'collisionStops' || !Array.isArray(value)) return value;
  const stops: Record<string, unknown> = {};
  for (const [control, way, part, other, at, all] of value) {
    let name = `control ${control}, way ${way}`;
    while (name in stops) name += ', again';
    stops[name] = { parts: `p${part} and p${other}`, at, all };
  }
  return stops;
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
    most = Math.max(most, apart(comparable(key, x[key]), comparable(key, y[key])));
  }
  return most;
}

// The largest difference between two numbers at the same place in both records. Unlike apart, it
// passes over words, parts and missing entries.
export function largestGap(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b);
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return 0;
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
  let most = 0;
  for (const key of Object.keys(x)) {
    if (key in y && !OF_THE_RUN.includes(key)) most = Math.max(most, largestGap(comparable(key, x[key]), comparable(key, y[key])));
  }
  return most;
}

// What differs between two records of a function, each with its place in the record, before and after:
// "turned.0.1 1.5 -> 1.49" (a list's entries count from 0). An entry that only one has is shown whole.
export function differences(was: unknown, is: unknown, place = ''): string[] {
  if (was === is) return [];
  if (typeof was !== 'object' || typeof is !== 'object' || was === null || is === null) {
    const shown = (value: unknown) => (value === undefined ? 'not there' : JSON.stringify(value));
    return [`${place} ${shown(was)} -> ${shown(is)}`.trim()];
  }
  const [x, y] = [was as Record<string, unknown>, is as Record<string, unknown>];
  const found: string[] = [];
  for (const key of new Set([...Object.keys(x), ...Object.keys(y)])) {
    if (!OF_THE_RUN.includes(key)) found.push(...differences(comparable(key, x[key]), comparable(key, y[key]), place ? `${place}.${key}` : key));
  }
  return found;
}

// The list of all functions whose record differs, for the file kept with the run: one line for each,
// its set, its number, the largest difference between two numbers (1e-12 or so is the solver's own noise)
// and all that differs, with tabs between. In the order of the sets, not by size, so that the files of
// two runs can be held against each other line by line (diff).
export interface Changed {
  set: string;
  number: number;
  gap: number;
  differences: string[];
}
export function figureList(changed: Changed[]): string {
  return ['set\tfunction\tlargest difference\twhat differs, before -> after', ...changed.map((c) => `${c.set}\t${c.number}\t${Number(c.gap.toPrecision(3))}\t${c.differences.join('; ')}`)].join('\n') + '\n';
}

// A function with the same result as before but another record.
export interface Detail {
  set: string;
  number: number;
  gap: number;
  // More than numbers differ: a word, a part or an entry.
  more: boolean;
}

// The table of those functions, the largest difference first, at most `most` of them.
export function detailTable(details: Detail[], most: number): string {
  const sorted = [...details].sort((a, b) => b.gap - a.gap || (a.set < b.set ? -1 : a.set > b.set ? 1 : a.number - b.number));
  const lines = ['| Set | Function | Largest difference between two numbers | Also a word, a part or an entry |', '| --- | --- | --- | --- |'];
  for (const d of sorted.slice(0, most)) lines.push(`| ${d.set} | ${d.number} | ${Number(d.gap.toPrecision(3))} | ${d.more ? 'yes' : ''} |`);
  if (sorted.length > most) lines.push('', `And ${sorted.length - most} more.`);
  return lines.join('\n');
}

// A set, the model files its functions are checked on, and the digest of the readings its record names.
export interface SetFiles {
  name: string;
  models: string[];
  readings?: string;
}

// The sets of which one of the files in `paths` is a part: the set's own file (its list and its
// record), its readings, a model file, its errata, its joins made by hand, or what is kept for a model (pivots, pins and
// collisions). A branch that changes such a file is to have the set checked, not left out: where it
// also stores the set's new record, that record agrees with the reading, so the check's --skip
// would leave the set out, and nobody but the branch's author would have made the record.
export function changedSets(paths: string[], sets: SetFiles[]): string[] {
  const changed = new Set(paths);
  const own = (set: SetFiles) => [
    `${SETS_DIR}/${set.name}.json`,
    `data/readings/${set.readings}.json.gz`,
    ...set.models.flatMap((model) => [
      model,
      `data/errata/${setOfFile(model)}.json`,
      `data/joins/${joinSetOf(model)}.json`,
      ...['pivots', 'pins', 'collisions'].map((kept) => `data/${kept}/${keptFileName(model)}.json`),
    ]),
  ];
  return sets.filter((set) => own(set).some((path) => changed.has(path))).map((set) => set.name);
}

interface Checked {
  result: string;
}

// Where the record a branch stores for a set differs from the one just made: the functions whose
// result differs, and those with the same result and other details, beyond the figures' rounding.
export function againstStored(set: string, stored: Checked[], made: Checked[]): { results: string[]; details: Detail[] } {
  const results: string[] = [];
  const details: Detail[] = [];
  for (let i = 0; i < Math.max(stored.length, made.length); i++) {
    const far = apart(stored[i], made[i]);
    if (stored[i]?.result !== made[i]?.result) results.push(`| ${set} | ${i + 1} | ${stored[i]?.result ?? 'not there'} | ${made[i]?.result ?? 'not there'} |`);
    // A hair more, as the difference of two rounded numbers is itself not exact.
    else if (far > ROUNDING + 1e-9) details.push({ set, number: i + 1, gap: largestGap(stored[i], made[i]), more: far === Infinity });
  }
  return { results, details };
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

function printChanged(commit: string) {
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean);
  let paths = git('diff', '--name-only', '--no-renames', '-z', commit, 'HEAD');
  // Until preview keeps readings, a branch that takes them in adds every set's: no set has changed by that.
  if (!git('ls-tree', '-z', '--name-only', commit, 'data/readings').length) paths = paths.filter((path) => !path.startsWith('data/readings/'));
  const sets = setFiles().flatMap((file): SetFiles[] => {
    const { curated, generated } = JSON.parse(readFileSync(join(SETS_DIR, file), 'utf-8'));
    if (!curated?.functions?.length) return [];
    const models: (string | undefined)[] = [curated.model, ...curated.functions.map((f: { model?: string }) => f.model)];
    return [{ name: file.replace('.json', ''), models: [...new Set(models.filter((m) => m !== undefined))], readings: generated?.replay?.readings }];
  });
  console.log(changedSets(paths, sets).join(' '));
}

function printStored(folder: string, sets: string[]) {
  if (!sets.length) {
    console.log('The branch changes nothing of any one set.');
    return;
  }
  console.log(`${sets.length} ${sets.length === 1 ? 'set was' : 'sets were'} checked because the branch itself changes something of ${sets.length === 1 ? 'it' : 'them'}: ${sets.join(', ')}.`);
  const missing: string[] = [];
  const results: string[] = [];
  const details: Detail[] = [];
  let functions = 0;
  for (const set of sets) {
    const file = join(folder, `${set}.json`);
    if (!existsSync(file)) {
      missing.push(set);
      continue;
    }
    const functionsIn = (text: string): Checked[] => JSON.parse(text).generated?.functions ?? [];
    const made = functionsIn(readFileSync(file, 'utf-8'));
    const stored = functionsIn(execFileSync('git', ['show', `HEAD:${SETS_DIR}/${set}.json`], { encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 }));
    functions += Math.max(made.length, stored.length);
    const found = againstStored(set, stored, made);
    results.push(...found.results);
    details.push(...found.details);
  }
  console.log(`Of their ${functions} functions, found as the branch stores them: ${functions - results.length - details.length}; with the same result and other details: ${details.length}; with another result: ${results.length}.`);
  if (missing.length) console.log(`\n**No record came back for ${missing.join(', ')}.**`);
  if (results.length) console.log(`\n**The branch stores another result than the check finds:**\n\n| Set | Function | Stored | Found |\n| --- | --- | --- | --- |\n${results.join('\n')}`);
  if (details.length) console.log(`\nStored with the same result and other details:\n\n${detailTable(details, MOST_DETAILS)}`);
  if (missing.length || results.length) process.exitCode = 1;
}

function printCompared(commit: string, listFile?: string) {
  let same = 0;
  let standSame = 0;
  const unrecorded: string[] = []; // sets whose record there doesn't say how its models stand
  const standings: string[] = [];
  const details: Detail[] = [];
  const others: string[] = [];
  const changed: Changed[] = [];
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
    const [stands, stood] = [now.generated?.standing, was.generated?.standing];
    if (!stands || !stood) unrecorded.push(now.set);
    else {
      const rows = standsOtherwise(now.set, stood, stands);
      if (rows.length) standings.push(...rows);
      else standSame++;
    }
    for (let i = 0; i < Math.max(is.length, old.length); i++) {
      const far = apart(is[i], old[i]);
      if (far !== 0) changed.push({ set: now.set, number: i + 1, gap: largestGap(is[i], old[i]), differences: differences(old[i], is[i]) });
      if (is[i]?.result !== old[i]?.result) others.push(`| ${now.set} | ${i + 1} | ${old[i]?.result ?? 'not there'} | ${is[i]?.result ?? 'not there'} |`);
      else if (far === 0) same++;
      else details.push({ set: now.set, number: i + 1, gap: largestGap(is[i], old[i]), more: far === Infinity });
    }
  }
  console.log(`Against ${commit.slice(0, 9)}: ${same} functions are the same to the last digit, ${details.length} have the same result with other details, and ${others.length} differ in result.`);
  if (others.length) console.log(`\n| Set | Function | Before | Now |\n| --- | --- | --- | --- |\n${others.join('\n')}`);
  console.log(`\nHow the models stand on the ground: ${standSame} sets as before, ${standings.length} models otherwise${unrecorded.length ? `, and ${unrecorded.length} sets with nothing to compare, as a record of either time doesn't say` : ''}.`);
  if (standings.length) console.log(`\n| Set | Model | Before | Now |\n| --- | --- | --- | --- |\n${standings.join('\n')}`);
  if (details.length) console.log(`\nThe same result with other details:\n\n${detailTable(details, MOST_DETAILS)}`);
  if (listFile) {
    writeFileSync(listFile, figureList(changed));
    console.log(`\nEvery difference, also those not named above, is in the file ${listFile} among this run's downloads: ${changed.length} functions, ${details.length} of them with the same result.`);
  }
}

function main() {
  const [what, value, ...rest] = process.argv.slice(2);
  if (what === 'shares' && Number(value) > 0) printShares(Number(value));
  else if (what === 'changed' && value) printChanged(value);
  else if (what === 'stored' && value) printStored(value, rest);
  else if (what === 'compare' && value) printCompared(value, rest[0]);
  else {
    console.error('Usage: npx tsx scripts/branch-check.ts shares <count> | changed <commit> | stored <folder> [set …] | compare <commit> [file]');
    process.exit(2);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
