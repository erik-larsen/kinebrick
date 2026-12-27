// Compares the records that a function check made of a commit's sets on a runner (dispatch.ts check) with
// two others: the records that the commit itself stores in data/sets/, and those that the same runner made
// of an earlier commit.
//
// With the stored records it compares what does not turn on a chip's last digits: each function's verdict,
// the counts (see COUNTS), and what the ratchet calls worse. Their figures are not compared: another chip
// gives others. With the same runner's own records every figure counts, as the same chip made both: what
// differs there comes from the code or the data.

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { apart, type Changed, differences, largestGap } from '../branch-check.ts';
import { type Checked, notBackOwn, type SetFile, tornHome, worseIn } from '../ratchet.ts';

export type Records = Map<string, SetFile>;

// As BACK in check-functions.ts: how far from its start, in LDU or degrees, a part counts as not back, and how
// far from its frame, in LDU, as torn.
const BACK = 0.5;
// Figures of one chip that are no further apart than this are the same: other code can leave another rounding.
const SAME = 1e-6;

type Fn = Checked & { torn?: [number, number][][]; strayed?: string[] };

const COUNTS: Record<string, (f: Fn) => number> = {
  'ways not back': (f) => (f.back ?? []).flat().filter(([ldu, degrees]) => ldu > BACK || degrees > BACK).length,
  "ways not back by the solver's own way": notBackOwn,
  'torn ways': (f) => (f.torn ?? []).flat().filter(([ldu]) => ldu > BACK).length,
  'ways whose loops open as the springs go home': tornHome,
  'strayed parts': (f) => f.strayed?.length ?? 0,
  'parts by the wrong amount': (f) => f.wrong?.length ?? 0,
};

export interface Comparison {
  sets: number;
  functions: number;
  verdicts: { set: string; number: number; was: string; is: string }[];
  counts: { set: string; number: number; what: string; was: number; is: number }[];
  worse: string[];
  better: string[]; // the ratchet's worse lines read backwards: what the other records have worse
}

const functionsOf = (file: SetFile | undefined) => (file?.generated?.functions ?? []) as Fn[];
// A function held at its result by a ruling (see holds.ts) has what the check found in `found`.
const whole = (f: Fn): Fn => ({ ...f.found, ...f });
const verdictOf = (f: Fn | undefined) => (!f ? 'not there' : f.hold && f.found ? `${f.result} (held; found ${f.found.result})` : f.result);

// `was` and `is` hold the same sets; a set that only one has is left out.
export function compare(was: Records, is: Records): Comparison {
  const found: Comparison = { sets: 0, functions: 0, verdicts: [], counts: [], worse: [], better: [] };
  for (const [set, now] of is) {
    const earlier = was.get(set);
    if (!earlier) continue;
    found.sets++;
    const [old, made] = [functionsOf(earlier), functionsOf(now)];
    for (let i = 0; i < Math.max(old.length, made.length); i++) {
      found.functions++;
      const [a, b] = [old[i], made[i]];
      if (verdictOf(a) !== verdictOf(b)) found.verdicts.push({ set, number: i + 1, was: verdictOf(a), is: verdictOf(b) });
      if (!a || !b) continue;
      for (const [what, count] of Object.entries(COUNTS)) {
        const [before, after] = [count(whole(a)), count(whole(b))];
        if (before !== after) found.counts.push({ set, number: i + 1, what, was: before, is: after });
      }
    }
    found.worse.push(...worseIn(earlier, now).worse);
    found.better.push(...worseIn(now, earlier).worse);
  }
  return found;
}

// The functions of which any figure or word differs. Only for records of one chip.
export function figures(was: Records, is: Records): Changed[] {
  const changed: Changed[] = [];
  for (const [set, now] of is) {
    if (!was.has(set)) continue;
    const [old, made] = [functionsOf(was.get(set)), functionsOf(now)];
    for (let i = 0; i < Math.max(old.length, made.length); i++) if (apart(old[i], made[i]) > SAME) changed.push({ set, number: i + 1, gap: largestGap(old[i], made[i]), differences: differences(old[i], made[i]) });
  }
  return changed;
}

// Whether something in a comparison is for the branch's owner to look at.
export const toLookAt = (c: Comparison) => c.verdicts.length + c.counts.length + c.worse.length > 0;

function differing(c: Comparison, was: string, is: string): string[] {
  const lines: string[] = [];
  if (c.verdicts.length) lines.push('', `| Set | Function | ${was} | ${is} |`, '| --- | --- | --- | --- |', ...c.verdicts.map((v) => `| ${v.set} | ${v.number} | ${v.was} | ${v.is} |`));
  if (c.counts.length) lines.push('', `| Set | Function | Count | ${was} | ${is} |`, '| --- | --- | --- | --- | --- |', ...c.counts.map((n) => `| ${n.set} | ${n.number} | ${n.what} | ${n.was} | ${n.is} |`));
  if (c.worse.length) lines.push('', ...c.worse.map((line) => `- Worse: ${line}`));
  if (c.better.length) lines.push('', `Better than ${was === 'Stored' ? 'stored' : `at ${was}`}, as the ratchet's lines read backwards ("had" is what there is now):`, '', ...c.better.map((line) => `- ${line}`));
  return lines;
}

export interface Base {
  commit: string;
  comparison: Comparison;
  changed: Changed[];
}

export function comparisonReport(o: { stored: Comparison; base: Base | null; runner: string; sameChip: boolean }): string {
  const { stored, base, runner } = o;
  const say = (n: number, what: string) => (n === 0 ? `no ${what} differs` : n === 1 ? `1 ${what} differs` : `${n} ${what}s differ`);
  const lines = [
    '#### Against what the commit stores',
    '',
    `${stored.functions} functions in ${stored.sets} sets: ${stored.verdicts.length ? say(stored.verdicts.length, 'verdict') : 'every verdict as the commit stores it'}; ${say(stored.counts.length, 'count')}; ${stored.worse.length} worse. The figures were not compared${o.sameChip ? '' : ": another chip's last digits differ"}.`,
    ...differing(stored, 'Stored', runner),
  ];
  if (toLookAt(stored)) lines.push('', 'A digit near a limit can tip a verdict or a count on one chip only. And the commit may store records from before its own last change to the code.');
  lines.push('', `#### Against ${runner}'s own records`, '');
  if (!base) lines.push('Of no earlier commit of this branch are the records of all these sets kept.');
  else {
    const c = base.comparison;
    const moved = new Map<string, number[]>();
    for (const f of base.changed) moved.set(f.set, [...(moved.get(f.set) ?? []), f.number]);
    lines.push(`Of ${base.commit.slice(0, 9)}, made on the same chip: ${say(c.verdicts.length, 'verdict')}; ${say(c.counts.length, 'count')}; ${c.worse.length} worse; figures moved in ${moved.size} of ${c.sets} sets.`, ...differing(c, base.commit.slice(0, 9), 'Now'));
    if (moved.size) lines.push('', '| Set | Functions with a figure that moved |', '| --- | --- |', ...[...moved].map(([set, numbers]) => `| ${set} | ${numbers.join(', ')} |`));
  }
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Where the records are

const git = (checkout: string, ...args: string[]) => execFileSync('git', args, { cwd: checkout, encoding: 'utf-8', maxBuffer: 256 * 1024 * 1024 });

// The sets with functions as a commit has them, all or those named.
export function storedAt(checkout: string, commit: string, named: string[] = []): Records {
  const records: Records = new Map();
  for (const path of git(checkout, 'ls-tree', '--name-only', commit, 'data/sets/').split('\n')) {
    const set = /([^/]+)\.json$/.exec(path)?.[1];
    if (!set || (named.length && !named.includes(set))) continue;
    const file: SetFile = JSON.parse(git(checkout, 'show', `${commit}:${path}`));
    if (file.curated?.functions?.length) records.set(set, file);
  }
  const unknown = named.filter((n) => !records.has(n));
  if (unknown.length) throw new Error(`${commit.slice(0, 9)} has no set with functions named ${unknown.join(', ')} (whole names, such as 855-1)`);
  return records;
}

// A runner's records are kept by commit: <folder>/<commit>/<set>.json. Only whole ones are: see runShare.
export function keptAt(folder: string, commit: string, named: Iterable<string>): Records {
  const records: Records = new Map();
  for (const set of named) {
    const file = join(folder, commit, `${set}.json`);
    if (existsSync(file)) records.set(set, JSON.parse(readFileSync(file, 'utf-8')));
  }
  return records;
}

// The nearest earlier commit of a branch of which all these sets' records are kept, or null.
export function baseOf(checkout: string, folder: string, commit: string, sets: string[]): string | null {
  if (!existsSync(folder)) return null;
  const kept = new Set(readdirSync(folder));
  for (const earlier of git(checkout, 'rev-list', '--topo-order', commit).trim().split('\n')) {
    if (earlier !== commit && kept.has(earlier) && sets.every((set) => existsSync(join(folder, earlier, `${set}.json`)))) return earlier;
  }
  return null;
}
