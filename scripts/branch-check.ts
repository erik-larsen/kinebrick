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
//       Compares the record that the branch stores for each set with the one just made, in the folder,
//       and prints as Markdown where they differ and what changed since the record was made (see
//       changedSince): first the sets named, which the branch changes, then by themselves all others
//       in the folder. For the sets named it also lists, by the ratchet's rules (see worseIn in
//       ratchet.ts), what got worse since the branch was cut (see cutOf): what an earlier branch mended
//       and preview doesn't have yet can't be lost unseen, not even by a branch that stores the loss.
//       What preview itself changed since, and the branch merged in, is named but not counted (see lostSinceCut).
//       (The others' records are preview's own: the ratchet itself holds the new ones against those.)
//       Fails if a function's result differs, if one got worse, or if no record was made of a set named.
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
import { type SetFile, worseIn } from './ratchet.ts';
import { standsOtherwise } from './standing.ts';

const SETS_DIR = 'data/sets';
// What a record holds of the run and not of the model: these differ from run to run.
const OF_THE_RUN = ['seconds', 'peak'];
// So many functions with the same result and other details are named on the summary page.
const MOST_DETAILS = 40;
// The check rounds its figures to a hundredth: two that are no further apart than this are the same.
const ROUNDING = 0.01;
// The heading of the column that says what changedSince finds.
const SINCE = 'Changed since the record was made';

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
  // What changed since the stored record was made (see changedSince).
  since?: string;
}

// The table of those functions, the largest difference first, at most `most` of them; with what
// changed since their records were made, if that is known.
export function detailTable(details: Detail[], most: number): string {
  const sorted = [...details].sort((a, b) => b.gap - a.gap || (a.set < b.set ? -1 : a.set > b.set ? 1 : a.number - b.number));
  const since = details.some((d) => d.since);
  const lines = [`| Set | Function | Largest difference between two numbers | Also a word, a part or an entry |${since ? ` ${SINCE} |` : ''}`, `| --- | --- | --- | --- |${since ? ' --- |' : ''}`];
  for (const d of sorted.slice(0, most)) lines.push(`| ${d.set} | ${d.number} | ${Number(d.gap.toPrecision(3))} | ${d.more ? 'yes' : ''} |${since ? ` ${d.since ?? ''} |` : ''}`);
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

// What a set's record holds, as far as it is read here. `replay` is what the check keeps of how the
// record was made (see Kept in check-functions.ts): digests of its code, the solver's with it, of its
// options, of the set's holds and of the readings of the model, and how the work was split.
export interface Generated {
  commit?: string;
  functions?: Checked[];
  replay?: { code: string; options: string; holds: string; plan: string; readings: string };
}

// What changed between the making of the stored record and of the one just made, where they differ.
// The code comes first: a record made with other code may differ for that alone. Most such records
// don't differ at all, as any change to the solver changes the digest, so this is asked only of
// those that do. "Read otherwise" takes in the model's text, its part data and its list too.
export function changedSince(stored: Generated | undefined, made: Generated | undefined): string {
  const [was, is] = [stored?.replay, made?.replay];
  if (!was) return "not known: the stored record doesn't say how it was made";
  if (!is) return 'not known: the new check did not finish';
  if (was.code !== is.code) return `the code: the record is from ${stored?.commit ?? 'an unnamed commit'}`;
  if (was.holds !== is.holds) return "the set's holds";
  if (was.options !== is.options) return "the check's options";
  if (was.plan !== is.plan) return "not known: the check's work was split otherwise";
  if (was.readings !== is.readings) return 'how the model is read';
  return 'nothing: the check does not repeat itself';
}

// Where the record a branch stores for a set differs from the one just made: the functions whose
// result differs, and those with the same result and other details, beyond the figures' rounding.
// `since` says what changed since the stored record was made, if that is to be shown.
export function againstStored(set: string, stored: Checked[], made: Checked[], since?: string): { results: string[]; details: Detail[] } {
  const results: string[] = [];
  const details: Detail[] = [];
  for (let i = 0; i < Math.max(stored.length, made.length); i++) {
    const far = apart(stored[i], made[i]);
    if (stored[i]?.result !== made[i]?.result) results.push(`| ${set} | ${i + 1} | ${stored[i]?.result ?? 'not there'} | ${made[i]?.result ?? 'not there'} |${since ? ` ${since} |` : ''}`);
    // A hair more, as the difference of two rounded numbers is itself not exact.
    else if (far > ROUNDING + 1e-9) details.push({ set, number: i + 1, gap: largestGap(stored[i], made[i]), more: far === Infinity, ...(since ? { since } : {}) });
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

// Where a branch was cut, which git does not keep: the nearest commit that another branch has too. `mine` are the branch's own commits since it left preview, the last one first, and
// `others` the same of each other branch; both by first parents, so that a gate that merged this branch
// doesn't count as sharing it. A branch that has even the last commit was cut from this one, and is left out.
// (Where another branch was cut from an earlier commit of this one, that commit is found: what was lost
// before it stood in the run of that commit.)
export function cutOf(mine: string[], others: Map<string, Set<string>>): { commit: string; branches: string[] } | null {
  const elsewhere = [...others].filter(([, commits]) => !commits.has(mine[0]));
  for (const commit of mine) {
    const branches = elsewhere.filter(([, commits]) => commits.has(commit)).map(([name]) => name);
    if (branches.length) return { commit, branches };
  }
  return null;
}

// The function a line of the ratchet's is about ("42082-1 function 9"), or the set, for a line about how a model stands.
const aboutOf = (line: string) => /^\S+ function \d+/.exec(line)?.[0] ?? line.split(':')[0];

// What a set lost since the branch was cut, by four of its files: at the cut (`cut`), at the commit of preview that the
// cut stood on (`under`), at the commit of preview that the branch stands on now (`preview`), and as just checked
// (`now`). A branch that lives long merges preview again and again, and preview may have lowered a function for good
// reason, by a hold: on 30 December 2026 the train branch was red on every push for the 42082's function 9 and the
// 8865's function 11, which worked where another branch had been cut from it and are held at partly in preview since.
// So a function that was no better at the cut than in the preview under it, and is no worse now than in the preview
// under the branch, is `lowered`, not lost: the branch has only what preview gave it.
export function lostSinceCut(cut: SetFile, under: SetFile | null, preview: SetFile | null, now: SetFile): { lost: string[]; lowered: string[] } {
  const { worse } = worseIn(cut, now);
  // A set that preview does not have is the branch's own.
  if (!under || !preview) return { lost: worse, lowered: [] };
  const ownOf = [...worseIn(cut, under).worse, ...worseIn(preview, now).worse].map(aboutOf);
  return { lost: worse.filter((line) => ownOf.includes(aboutOf(line))), lowered: worse.filter((line) => !ownOf.includes(aboutOf(line))) };
}

// What got worse in these sets, by the records just made, since the branch was cut from another.
function printSinceCut(folder: string, sets: string[]) {
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 }).split('\n').filter(Boolean);
  const own = `origin/${git('rev-parse', '--abbrev-ref', 'HEAD')[0]}`;
  const [left] = git('merge-base', 'HEAD', 'origin/preview');
  const since = (branch: string) => git('rev-list', '--first-parent', branch, `^${left}`);
  const others = new Map<string, Set<string>>();
  for (const name of git('for-each-ref', '--format=%(refname:lstrip=2)', 'refs/remotes/origin')) {
    if (name !== own && name !== 'origin/HEAD' && name !== 'origin/preview') others.set(name.replace('origin/', ''), new Set(since(name)));
  }
  const cut = cutOf(since('HEAD'), others);
  if (!cut) {
    console.log('\nThe branch was cut from preview itself: what it lost stands below, against preview.');
    return;
  }
  const [under] = git('merge-base', cut.commit, 'origin/preview');
  const fileAt = (commit: string, set: string): SetFile | null => {
    if (!git('ls-tree', '--name-only', commit, `${SETS_DIR}/${set}.json`).length) return null;
    return JSON.parse(execFileSync('git', ['show', `${commit}:${SETS_DIR}/${set}.json`], { encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 }));
  };
  const worse: string[] = [];
  const lowered: string[] = [];
  for (const set of sets.filter((name) => existsSync(join(folder, `${name}.json`)))) {
    const was = fileAt(cut.commit, set);
    // A set that the branch itself brought in has no record there.
    if (!was) continue;
    const found = lostSinceCut(was, fileAt(under, set), fileAt(left, set), JSON.parse(readFileSync(join(folder, `${set}.json`), 'utf-8')));
    worse.push(...found.lost);
    lowered.push(...found.lowered);
  }
  const more = cut.branches.length > 3 ? ` and ${cut.branches.length - 3} more` : '';
  console.log(`\n#### Worse than where the branch was cut: ${worse.length}\n\nCut at ${cut.commit.slice(0, 9)}, which it shares with ${cut.branches.slice(0, 3).join(', ')}${more}. If that commit is one of this branch's own, another branch was cut from it since: what this branch lost before it stands only in the run of that commit.`);
  if (worse.length) {
    console.log(`\n${worse.map((line) => `- ${line}`).join('\n')}`);
    process.exitCode = 1;
  }
  if (lowered.length) console.log(`\nNot counted: ${lowered.length} that preview itself changed since then, from ${under.slice(0, 9)} to ${left.slice(0, 9)}, and that the branch has as preview has them:\n\n${lowered.map((line) => `- ${line}`).join('\n')}`);
}

// The records the branch stores for these sets held against those just made, in the folder.
function heldAgainst(folder: string, sets: string[]) {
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
    const recordIn = (text: string): Generated => JSON.parse(text).generated ?? {};
    const made = recordIn(readFileSync(file, 'utf-8'));
    const stored = recordIn(execFileSync('git', ['show', `HEAD:${SETS_DIR}/${set}.json`], { encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 }));
    const [was, is] = [stored.functions ?? [], made.functions ?? []];
    functions += Math.max(is.length, was.length);
    const found = againstStored(set, was, is, changedSince(stored, made));
    results.push(...found.results);
    details.push(...found.details);
  }
  return { missing, results, details, functions };
}

function printStored(folder: string, sets: string[]) {
  const others = setFiles().map((file) => file.replace('.json', '')).filter((set) => !sets.includes(set) && existsSync(join(folder, `${set}.json`)));
  const print = ({ missing, results, details, functions }: ReturnType<typeof heldAgainst>, otherResult: string) => {
    console.log(`Of their ${functions} functions, found as the branch stores them: ${functions - results.length - details.length}; with the same result and other details: ${details.length}; with another result: ${results.length}.`);
    if (missing.length) console.log(`\n**No record came back for ${missing.join(', ')}.**`);
    if (results.length) console.log(`\n**${otherResult}**\n\n| Set | Function | Stored | Found | ${SINCE} |\n| --- | --- | --- | --- | --- |\n${results.join('\n')}`);
    if (details.length) console.log(`\nStored with the same result and other details:\n\n${detailTable(details, MOST_DETAILS)}`);
    if (missing.length || results.length) process.exitCode = 1;
  };
  if (!sets.length) console.log('The branch changes nothing of any one set.');
  else {
    console.log(`${sets.length} ${sets.length === 1 ? 'set was' : 'sets were'} checked because the branch itself changes something of ${sets.length === 1 ? 'it' : 'them'}: ${sets.join(', ')}.`);
    print(heldAgainst(folder, sets), 'The branch stores another result than the check finds:');
    printSinceCut(folder, sets);
  }
  if (!others.length) return;
  console.log(`\n#### Records the branch does not change\n\nSets of which the branch changes no file: ${others.length}. Their records are those of the commit where it left preview.`);
  const found = heldAgainst(folder, others);
  print(found, 'The stored record has another result than the check finds:');
  if (found.results.length || found.details.length) console.log("\nThese records no longer say what the check finds. This table can't tell whether this branch moved the figures or an earlier merge did: for that, check the set at the commit where the branch left preview.");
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
