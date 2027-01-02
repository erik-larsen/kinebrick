// What the runners found in one of the viewer's runs (see STAGES in runner.ts), held against the records that the commit
// stores, and what the main machine then plays itself (the orchestrator's rules, 29 December 2026):
// - every row whose verdict differs, a gain too, and every set for which nothing came back;
// - every row whose stored frames are under UNDER in their worst second, as the green rule's figures come from here. From
//   the second shared gate on (`moved`), when a runner has frames of its own to compare with, only those that stand
//   right at the bar, or that moved on that runner by MOVED or more, either way, against the gate before;
// - every row whose frames on a runner fell by FELL or more against the same runner's at the gate before;
// - every row whose figures differ by chip (CHIP_ROWS);
// - a tenth of the rows that the runners found the same, drawn by chance each time: an audit.
// A runner's own records are never stored in data/: only rows played here are put in there (see takeRows). The one
// exception is a run that is a report only (REPORT_ONLY), whose records go in as they came (see takeReport). What the
// runners' pages showed of the loops, and found wrong in silence, is noted beside the records of every run (see noteSeen).

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { type Hold, type Kind, type PanelRecord, type PanelRow, panelsOf, type SetRecord, type ViewerRecord as Swept } from '../../src/panel-rows.ts';
import { motorWorks, pairsOf, steers } from '../drags/pair-rule.ts';
import { type Aside, withOfTheSet } from '../drags/page-errors.ts';
import { blockedBy, blockedWords, modelName, type PairOfRows, type Pairs, type Played, standingFaults, type Swept as SweptSet } from '../green.ts';
import { loopsIn, measuredIn, type PageRecord, readSeen, SEEN, seenText, silentIn, whyNot } from '../seen-on-runners.ts';
import { STAGES } from './runner.ts';
import { computerNames } from './transport.ts';

const UNDER = 20; // frames a second: twice the bar (BAR in scripts/green.ts)
const FELL = 1 / 3;
const AT_BAR = [8, 12]; // the bar is 10
const MOVED = 0.1;
// Which slow rows the main machine plays: all of them, or by the rule for the second shared gate and later.
export type Slow = 'all' | 'moved';
export const AUDIT = 0.1;
// The functions whose figures differ between this machine's chip and the runners', by the check's records at the close
// of join 763 (12 of 1,232; no result differs).
const CHIP_ROWS = ['8859-1 4', '42000-1 3', '42038-1 1', '42021-1 6', '42105-1 4', '42115-1 4', '8274-1 2', '8245-1 1', '42081-1 1', '854-1 1', '8862-1 1', '42063-1 1'];
// The runs whose records have a row for each function, so that single rows can be played. In the others a set is
// played whole.
export const BY_ROW = ['sweep', 'play'];
// The runs that are a report only (the orchestrator, 30 December 2026): this machine plays none of them itself, and a
// runner's records of them may go into data/, each with the name of its machine, as no verdict and no figure is read from
// them. What they find is a lead, played on this machine's page before anyone acts on it.
export const REPORT_ONLY = ['floor', 'floor-all'];

type Figures = { worst?: number; median?: number; gaps200?: number; load?: number };
// Where a stored row was played, if not with the whole of its record.
interface From {
  commit: string;
  date: string;
  machine: string;
}
interface Row {
  function: number;
  model?: string;
  verdict?: string;
  reason?: string;
  fps?: Figures;
  afterAnother?: Figures;
  runs?: { reached?: number }[]; // Play: how far a pushed row's push went, for each run (1: as far as asked)
  from?: From;
}
type PairLists = Pairs['models'][number];
// A record of any of the runs, as far as it is read here.
interface ViewerRecord {
  commit?: string;
  date?: string;
  mode?: unknown;
  seconds?: number;
  functions?: Row[]; // sweep, play
  roll?: (Figures & { from?: From }) | null; // sweep
  rollFirst?: (Figures & { from?: From }) | null; // sweep: a slow roll measured again, its first figures and its second
  rollAgain?: (Figures & { from?: From }) | null;
  asides?: Aside[]; // play
  openedLoops?: { model: string; loop: string; faults: string[] }[]; // play
  models?: { model: string; error?: string; rows: unknown[]; fails?: { from: number; to: number; why: string }[]; pairs?: number; blocked?: PairLists['blocked']; once?: PairLists['once'] }[]; // menu, pairs
  passes?: boolean | null; // locomotion
  fails?: string[];
}
export type ViewerRecords = Map<string, ViewerRecord>;

// Each verdict in a record, by what it is about. `why` is told beside it, but a difference in it alone is none. `by`: what
// blocks a blocked pair (see blockedBy); a pair that something else blocks now is a difference.
export interface Verdict {
  is: string;
  by?: string;
  why?: string;
}

const pairName = (model: string, { from, to, back }: PairOfRows) => `${model}: function ${from}${back ? ' (turned back)' : ''}, then ${to}`;

export function verdictsOf(stage: string, record: ViewerRecord): Map<string, Verdict> {
  const found = new Map<string, Verdict>();
  // Two rows of a card may have one name: the second is told apart by its place.
  const add = (what: string, verdict: Verdict) => found.set(found.has(what) ? `${what} (${found.size + 1})` : what, verdict);
  if (stage === 'locomotion') {
    const is = record.passes === null || record.passes === undefined ? 'not judged' : record.passes ? 'passes' : `fails: ${(record.fails ?? []).join(', ')}`;
    add('the set', { is });
  }
  for (const f of record.functions ?? []) add(`function ${f.function}`, { is: f.verdict ?? 'no verdict', ...(f.reason ? { why: f.reason } : {}) });
  for (const m of record.models ?? []) {
    if (m.error) add(`${m.model}`, { is: 'error', why: m.error });
    if (stage === 'menu') for (const row of m.rows as { name: string; passes: boolean; why: string | null }[]) add(`${m.model}: ${row.name}`, { is: row.passes ? 'passes' : 'fails', ...(row.why ? { why: row.why } : {}) });
    if (stage === 'pairs') {
      add(`${m.model}: pairs played`, { is: String(m.pairs) });
      for (const f of m.fails ?? []) add(pairName(m.model, f), { is: 'fails', why: f.why });
      for (const b of m.blocked ?? []) add(pairName(m.model, b), { is: 'blocked', why: b.controls.map(blockedWords).join('; '), by: blockedBy(b.controls) });
    }
  }
  return found;
}

// What stands by a whole set in a record of the sweep, of Play or of the pairs and is no row's own (see standingFaults): an error between two rows,
// a loop at fault as the model opened. By what stays the same from run to run: of a loop its name, without its figures. What the
// pages found in silence is left out: it is noted from the runners' records as it is, so no set need be played here for it.
export function standingIn(stage: string, record: ViewerRecord): string[] {
  const all = stage === 'play' ? standingFaults(record as unknown as Played, null, null, null, [], false) : stage === 'sweep' ? standingFaults(null, record as unknown as SweptSet, null, null, [], false) : stage === 'pairs' ? standingFaults(null, null, null, record as unknown as Pairs, [], false) : [];
  return [...new Set(all.map((s) => `${s.kind}: ${/^the page threw/.test(s.words) ? s.words : s.words.split(': ')[0]}`))].sort();
}

export interface ViewerDifference {
  set: string;
  what: string;
  stored: string;
  there: string;
  machine: string;
}

const told = (v: Verdict | undefined, missing: string) => (v ? `${v.is}${v.why ? ` (${v.why})` : ''}` : missing);

// The pairs of rows that failed once and passed when played again, by name, with why they failed. No verdict: they pass.
function onceIn(record: ViewerRecord): Map<string, string> {
  return new Map((record.models ?? []).flatMap((m) => (m.once ?? []).map((f): [string, string] => [pairName(m.model, f), `failed 1 of ${f.tries} tries: ${f.why}`])));
}

// Whether a pairs record lists its blocked pairs, for the model that `what` is about: the older ones don't (see Pairs).
const tellsBlocked = (record: ViewerRecord, what: string) => (record.models ?? []).some((m) => m.blocked && what.startsWith(`${m.model}: `));

// The verdicts of one set that are not the stored ones, and how many are. `untold`: the pairs that one record calls
// blocked and the other does not name, as it is from before such pairs were listed: that is no difference.
export function differences(stage: string, set: string, stored: ViewerRecord, there: ViewerRecord, machine: string): { differ: ViewerDifference[]; same: number; untold: ViewerDifference[] } {
  const [was, is] = [verdictsOf(stage, stored), verdictsOf(stage, there)];
  // A pairs record names the pairs that fail and those that are blocked, so one it does not name passes.
  const missing = stage === 'pairs' ? 'passes' : 'not there';
  const differ: ViewerDifference[] = [];
  const untold: ViewerDifference[] = [];
  let same = 0;
  for (const what of new Set([...was.keys(), ...is.keys()])) {
    const [a, b] = [was.get(what), is.get(what)];
    const blind = (a?.is === 'blocked' && !b && !tellsBlocked(there, what)) || (b?.is === 'blocked' && !a && !tellsBlocked(stored, what));
    if (blind) untold.push({ set, what, stored: told(a, 'it could not tell'), there: told(b, 'it could not tell'), machine });
    else if (a?.is === b?.is && a?.by === b?.by) same++;
    else differ.push({ set, what, stored: told(a, missing), there: told(b, missing), machine });
  }
  return { differ, same, untold };
}

// The records of a run that a commit stores, by set.
export function storedRecords(checkout: string, commit: string, folder: string): ViewerRecords {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: checkout, encoding: 'utf-8', maxBuffer: 256 * 1024 * 1024 });
  const sets = git('ls-tree', '--name-only', commit, `data/${folder}/`).split('\n').flatMap((path) => /\/(\d[\w]*-\w+)\.json$/.exec(path)?.[1] ?? []);
  return new Map(sets.map((set) => [set, JSON.parse(git('show', `${commit}:data/${folder}/${set}.json`))]));
}

// ---------------------------------------------------------------------------
// The records of the step before (docs/test-runners.md, "The order in a gate")

// Which sets were held against the code of a commit in a shared run, by run and commit. Such a run leaves the records of
// the rows that the runners found the same as they are, with the older commit they were made at, so that the records
// alone don't say that the step was taken. Written by `take`.
const HELD = 'data/viewer-runs.json';
type Held = Record<string, Record<string, string>>; // { play: { <commit>: '42000-1 42022-1 …' } }

// The runs whose records say which rows a run has.
const BEFORE: Record<string, string[]> = { play: ['sweep'], menu: ['sweep', 'play'], pairs: ['sweep', 'play'] };

export interface StepBefore {
  stage: string;
  sets: string[];
  records: Record<string, ViewerRecords>; // the commit's, of the sweep and of Play
  held: Held;
  sameCode(commit: string, stage: string): boolean; // whether a run's code there is this commit's
  countOf(set: string, sweep: Swept, play: PanelRecord | null | 'all'): number; // how many rows, or switches for the pairs, the run has of the set by these records ('all': whatever Play found)
  shown(set: string): Swept; // a sweep's record that shows every function
}

// What is said where the records of a step before were made at a commit with other code, or are not there: for how many
// sets, and how many rows or switches they leave out. Null where all of them are this code's. A set without a record
// counts only if it could have a row: some have nothing to play.
export function olderRecords(o: StepBefore): string | null {
  // What the run has of a set if every function is shown and plays: the most that it can have.
  const most = new Map<string, number>();
  const mostOf = (set: string) => most.get(set) ?? most.set(set, o.countOf(set, o.shown(set), 'all')).get(set)!;
  const older = (stage: string) => {
    const now = new Set(Object.entries(o.held[stage] ?? {}).flatMap(([commit, sets]) => (o.sameCode(commit, stage) ? sets.split(' ') : [])));
    return new Set(o.sets.filter((set) => !now.has(set) && (o.records[stage].has(set) ? !o.sameCode(o.records[stage].get(set)!.commit ?? '', stage) : mostOf(set) > 0)));
  };
  const by = (BEFORE[o.stage] ?? []).map((stage) => ({ stage, older: older(stage) }));
  if (!by.some((b) => b.older.size)) return null;
  const has = (stage: string, set: string) => by.find((b) => b.stage === stage)?.older.has(set) ?? false;
  let out = 0;
  for (const set of o.sets) {
    if (!has('sweep', set) && !has('play', set)) continue;
    const sweep = (o.records.sweep.get(set) ?? null) as Swept;
    const play = BEFORE[o.stage].includes('play') ? ((o.records.play.get(set) ?? null) as PanelRecord | null) : 'all';
    out += (has('sweep', set) ? mostOf(set) : o.countOf(set, sweep, 'all')) - o.countOf(set, sweep, play);
  }
  const which = by.filter((b) => b.older.size).map((b) => {
    const at = new Set([...b.older].map((set) => o.records[b.stage].get(set)?.commit ?? 'none there'));
    return `the ${b.stage === 'play' ? 'Play' : b.stage} records of ${b.older.size} of ${o.sets.length} sets (${[...at].sort().join(', ')})`;
  });
  return `**The step before was not taken on this commit's code:** ${which.join(' and ')} were made at a commit with other code. They leave out ${out} ${o.stage === 'pairs' ? 'switches' : 'rows'}, which are not played here; some of them perhaps rightly, which only new records can say. Take that step, commit its records, and start this run again on that commit.`;
}

// How many switches the pairs' run plays on a card.
export function switchesOf(rows: PanelRow[], record: SetRecord, roles: Record<string, string>): number {
  const those = (is: (n: number) => boolean) => new Set(rows.map((r) => r.n).filter(is));
  return pairsOf(rows, those((n) => steers(record, n)), those((n) => motorWorks(record, n, roles))).length;
}

// Files under scripts/ that a run's script reads and that change no result: who else uses the machine, its memory, and how far a run is.
const NO_RESULT = ['beside', 'check-pool', 'pool-watch', 'installed', 'progress'].map((name) => `scripts/${name}.ts`);
// A run's script at a commit, and every file under scripts/ that it reads, by what each of them imports. What it reads of src/ is
// left out, as all of src/ is compared.
function readBy(checkout: string, commit: string, script: string): string[] {
  const git = (...args: string[]) => spawnSync('git', args, { cwd: checkout, encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 });
  const own = `scripts/drags/${script}.ts`;
  const reads = new Map<string, string[]>();
  const said = git('grep', '--no-line-number', '--no-column', '--no-color', '-oE', `['"]\\.{1,2}/[^'"]+\\.ts['"]`, commit, '--', 'scripts');
  for (const line of said.stdout.split('\n').filter(Boolean)) {
    const [, file, path] = line.split(':');
    reads.set(file, [...(reads.get(file) ?? []), posix.join(posix.dirname(file), path.slice(1, -1))]);
  }
  // Its own imports are counted in its text too: where git did not find them all, the comparison would be of less than was asked.
  const imports = git('show', `${commit}:${own}`).stdout.match(/\bfrom ['"]\.{1,2}\/[^'"]+\.ts['"]/g)?.length ?? 0;
  if (said.status! > 1 || (reads.get(own)?.length ?? 0) < imports) throw new Error(`what ${own} reads at ${commit.slice(0, 9)} was not found (${said.stderr.trim() || `${reads.get(own)?.length ?? 0} of ${imports} imports`})`);
  const all = new Set([own]);
  for (const file of all) for (const next of reads.get(file) ?? []) all.add(next); // a set gives what is added to it while it is read
  return [...all].filter((file) => file.startsWith('scripts/') && !NO_RESULT.includes(file));
}

// Whether a run's pages, its script and what that reads under scripts/ are the same at two commits.
function sameCodeAt(checkout: string, a: string, b: string, run: string): boolean {
  if (![a, b].every((at) => /^[0-9a-f]{7,40}$/.test(at) && spawnSync('git', ['cat-file', '-e', `${at}^{commit}`], { cwd: checkout, stdio: 'ignore' }).status === 0)) return false;
  const { status } = spawnSync('git', ['diff', '--quiet', a, b, '--', 'src', ...readBy(checkout, b, STAGES[run].script)], { cwd: checkout, stdio: 'ignore' });
  if (status! > 1) throw new Error(`git could not compare ${a.slice(0, 9)} with ${b.slice(0, 9)}`);
  return status === 0;
}

// The same for a commit in a checkout.
export function olderRecordsAt(checkout: string, commit: string, stage: string, sets: string[]): string | null {
  if (!BEFORE[stage]) return null;
  const git = (...args: string[]) => execFileSync('git', args, { cwd: checkout, encoding: 'utf-8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  const read = <T>(path: string, none: T): T => {
    try {
      return JSON.parse(git('show', `${commit}:${path}`));
    } catch {
      return none;
    }
  };
  const same = new Map<string, boolean>();
  const sameCode = (at: string, run: string) => {
    const key = `${at} ${run}`;
    if (!same.has(key)) same.set(key, sameCodeAt(checkout, at, commit, run));
    return same.get(key)!;
  };
  const [holds, kinds] = [read<Hold[]>('data/holds.json', []), read<{ kinds: Kind[] }>('data/mechanisms.json', { kinds: [] }).kinds];
  const roles = read<Record<string, string>>('data/roles.json', {});
  // The menu and the pairs open the packed models only.
  const packed = stage === 'play' ? null : new Set(Object.keys(read<Record<string, unknown>>('packed/models.json', {})));
  const records = new Map<string, SetRecord>();
  const recordOf = (set: string) => {
    if (!records.has(set)) records.set(set, read<SetRecord>(`data/sets/${set}.json`, { curated: { model: '', functions: [] } }));
    return records.get(set)!;
  };
  return olderRecords({
    stage,
    sets,
    records: { sweep: storedRecords(checkout, commit, STAGES.sweep.records), play: storedRecords(checkout, commit, STAGES.play.records) },
    held: read<Held>(HELD, {}),
    sameCode,
    countOf: (set, sweep, play) => {
      const record = recordOf(set);
      const cards = [...panelsOf(set, record, sweep, holds, kinds, play)].filter(([model]) => !packed || packed.has(modelName(model)));
      return cards.reduce((n, [, { rows }]) => n + (stage === 'pairs' ? switchesOf(rows, record, roles) : rows.length), 0);
    },
    shown: (set) => ({ functions: recordOf(set).curated.functions.map((_, i) => ({ function: i + 1, verdict: 'shown' })) }),
  });
}

// ---------------------------------------------------------------------------

// A runner's records of a run, as they are kept.
export function keptRecords(folder: string): ViewerRecords {
  if (!existsSync(folder)) return new Map();
  return new Map(readdirSync(folder).flatMap((name) => (name.endsWith('.json') ? [[name.replace('.json', ''), JSON.parse(readFileSync(join(folder, name), 'utf-8'))] as [string, ViewerRecord]] : [])));
}

// What the main machine plays: one row of a set ("function 3", "roll"), or the whole set (null).
export interface Here {
  set: string;
  row: string | null;
  why: string;
  audit?: true;
  there?: string; // the verdict a runner gave the row
}

// The worst second of each row's frames, and of the roll's. A row may have two figures, played first and played after
// another row. `beside`: only those that this other record has too, for a comparison of the two. (At gate 764 the 8289's
// five rows had a figure after another row for the first time, a lower one, and counted as fallen; none was.)
function framesOf(record: ViewerRecord, beside?: ViewerRecord): Map<string, number> {
  const frames = new Map<string, number>();
  for (const f of record.functions ?? []) {
    const other = beside?.functions?.find((g) => g.function === f.function);
    const worst = (['fps', 'afterAnother'] as const).filter((k) => !beside || other?.[k]?.worst !== undefined).map((k) => f[k]?.worst).filter((w) => w !== undefined);
    if (worst.length) frames.set(`function ${f.function}`, Math.min(...worst));
  }
  if (record.roll?.worst !== undefined) frames.set('roll', record.roll.worst);
  return frames;
}

// The figures under UNDER of a record that this other one of the same machine lacks: there is nothing to compare them with.
// With `stored`, for a machine that has no record of its own to compare with: those that are stored at UNDER or more, or not at all.
function firstSlow(record: ViewerRecord, base: ViewerRecord, stored?: ViewerRecord): { row: string; words: string }[] {
  const found: { row: string; words: string }[] = [];
  const look = (row: string, now: number | undefined, was: number | undefined, when = '') => {
    if (now === undefined || now >= UNDER || (was !== undefined && !(stored && was >= UNDER))) return;
    found.push({ row, words: `${now} frames in its worst second${when}${was === undefined ? '' : `, stored ${was}`}` });
  };
  const than = stored ?? base;
  for (const f of record.functions ?? []) {
    const other = than.functions?.find((g) => g.function === f.function);
    look(`function ${f.function}`, f.fps?.worst, other?.fps?.worst);
    look(`function ${f.function}`, f.afterAnother?.worst, other?.afterAnother?.worst, ' after another row');
  }
  look('roll', record.roll?.worst, than.roll?.worst);
  return found;
}

const keyOf = (h: { set: string; row: string | null }) => `${h.set} ${h.row ?? ''}`;

// The rows that the main machine plays whatever the runners find, so that it can start with them at once.
export function knownHere(stage: string, sets: string[], stored: ViewerRecords, slow: Slow = 'all'): Here[] {
  if (REPORT_ONLY.includes(stage)) return [];
  const found = new Map<string, Here>();
  const add = (set: string, row: string, why: string) => {
    const h: Here = { set, row: BY_ROW.includes(stage) ? row : null, why };
    if (!found.has(keyOf(h))) found.set(keyOf(h), h);
  };
  for (const set of sets) {
    const record = stored.get(set);
    if (!record) continue;
    for (const row of CHIP_ROWS) if (row.startsWith(`${set} `)) add(set, `function ${row.split(' ')[1]}`, 'its figures differ by chip');
    for (const [row, worst] of framesOf(record)) {
      if (slow === 'all' && worst < UNDER) add(set, row, `stored under ${UNDER} frames a second`);
      if (slow === 'moved' && worst >= AT_BAR[0] && worst <= AT_BAR[1]) add(set, row, `stored at ${AT_BAR.join(' to ')} frames a second, at the bar`);
    }
  }
  return [...found.values()];
}

export interface Found {
  machine: string;
  records: ViewerRecords;
  before: ViewerRecords | null; // the same machine's at the gate before, none where it is new; null where no gate is named
}

export interface Compared {
  differ: ViewerDifference[];
  same: number;
  untold: ViewerDifference[]; // see differences
  once: ViewerDifference[]; // the pairs that failed once and passed when played again, there or in the stored record
  unmeasured: string[]; // the rows that no page measured there, whatever their verdict
  slowUncompared: number; // without a gate before: the rows that have a figure under UNDER there and are not stored so; a count only
  slowFirst: string[]; // the figures under UNDER that the runner has for the first time, which nothing compares
  fresh: string[]; // sets with no stored record
  missing: string[]; // sets of which no record came back
  then: Here[]; // what the main machine plays beside knownHere
}

// Holds the runners' records against the stored ones. `nothing` are the sets for which the run has nothing to do.
export function compareRecords(o: { stage: string; sets: string[]; stored: ViewerRecords; found: Found[]; nothing: string[]; first: Here[]; audit: number; slow?: Slow; random?: () => number }): Compared {
  const { stage, stored } = o;
  const byRow = BY_ROW.includes(stage);
  const result: Compared = { differ: [], same: 0, untold: [], once: [], unmeasured: [], slowUncompared: 0, slowFirst: [], fresh: [], missing: [], then: [] };
  const taken = new Set(o.first.map(keyOf));
  const add = (h: Here) => {
    if (REPORT_ONLY.includes(stage)) return;
    if (taken.has(keyOf(h)) || taken.has(keyOf({ set: h.set, row: null }))) return;
    taken.add(keyOf(h));
    result.then.push(h);
  };
  const alike: Here[] = [];
  const slow = new Set<string>();
  for (const { machine, records, before } of o.found) {
    for (const [set, record] of records) {
      let was = stored.get(set);
      // The two runs on the floor share their records, and one plays fewer functions: those it did not play are left out.
      if (was && REPORT_ONLY.includes(stage)) was = { ...was, functions: (was.functions ?? []).filter((f) => record.functions?.some((g) => g.function === f.function)) };
      if (!was) {
        result.fresh.push(set);
        add({ set, row: null, why: 'no stored record' });
        continue;
      }
      const { differ, same, untold } = differences(stage, set, was, record, machine);
      result.differ.push(...differ);
      result.same += same;
      result.untold.push(...untold);
      const [then, now] = [onceIn(was), onceIn(record)];
      const tells = !!was.models?.some((m) => m.once);
      for (const what of new Set([...then.keys(), ...now.keys()])) result.once.push({ set, what, stored: then.get(what) ?? told(verdictsOf(stage, was).get(what), tells ? 'passes' : 'passes, or failed once: it could not tell'), there: now.get(what) ?? told(verdictsOf(stage, record).get(what), 'passes'), machine });
      // What stands by the whole set is in no row, so single rows played here would not bring it into the record.
      const [stood, stands] = [standingIn(stage, was), standingIn(stage, record)];
      if (stood.join() !== stands.join()) {
        result.differ.push({ set, what: 'by no row of its own', stored: stood.join('; ') || 'nothing', there: stands.join('; ') || 'nothing', machine });
        add({ set, row: null, why: 'something went wrong there that is no single row\'s, or no longer does' });
      }
      for (const d of differ) add({ set, row: byRow ? d.what : null, why: 'its verdict differs', there: d.there });
      if (untold.length) add({ set, row: null, why: 'a pair is blocked, and the stored record could not tell' });
      const base = before?.get(set) ?? {};
      const [earlier, later] = [framesOf(base, record), framesOf(record, base)];
      const storedFrames = framesOf(was);
      for (const [row, lowest] of byRow ? framesOf(record) : []) {
        const once = earlier.get(row);
        const worst = later.get(row) ?? lowest;
        if (o.slow === 'moved' && (storedFrames.get(row) ?? UNDER) < UNDER) {
          if (once === undefined) add({ set, row, why: 'stored slow, and the runner has no frames of its own to compare with' });
          else if (Math.abs(worst - once) >= once * MOVED && worst !== once) add({ set, row, why: `stored slow, and its frames on ${machine} moved from ${once} to ${worst}` });
        }
        if (once !== undefined && worst < once && worst <= once * (1 - FELL)) add({ set, row, why: `its frames on ${machine} fell from ${once} to ${worst}` });
      }
      if (byRow && !before) firstSlow(record, base, was).forEach(({ row }) => slow.add(`${set} ${row}`));
      // Only where a gate before is named. A machine that is new has no figure there, and is held against the stored ones.
      for (const { row, words } of byRow && before ? firstSlow(record, base, before.size ? undefined : was) : []) {
        result.slowFirst.push(`${set} ${row} on ${machine}: ${words}`);
        add({ set, row, why: `its first figure on ${machine} is ${words}` });
      }
      // A row whose page died there, was too slow, or cut its motor off has the stored verdict by chance: nobody has looked at it on
      // this commit.
      const page = record as unknown as PageRecord;
      for (const what of measuredIn(page).no) {
        result.unmeasured.push(`${set} ${what}, on ${machine}: ${whyNot(page, what)}`);
        add({ set, row: byRow ? what.replace(/^fn /, 'function ') : null, why: 'no page measured it there, though its verdict is the stored one' });
      }
      const differing = new Set(differ.map((d) => d.what));
      if (byRow) for (const [row, v] of verdictsOf(stage, record)) if (!differing.has(row)) alike.push({ set, row, why: 'audit', audit: true, there: v.is });
      if (!byRow && !differ.length) alike.push({ set, row: null, why: 'audit', audit: true });
    }
  }
  result.slowUncompared = slow.size;
  const back = (set: string) => o.found.some((f) => f.records.has(set));
  for (const set of o.sets) {
    // The run of the named functions on the floor has nothing to play in most sets, whose stored record is from the run of all of them.
    if (back(set) || (o.nothing.includes(set) && (stage === 'floor' || !stored.has(set)))) continue;
    result.missing.push(set);
    add({ set, row: null, why: o.nothing.includes(set) ? 'nothing to do there, though a record is stored' : 'no record came back' });
  }
  const pool = alike.filter((h) => !taken.has(keyOf(h)) && !taken.has(keyOf({ set: h.set, row: null })));
  const random = o.random ?? Math.random;
  for (let n = Math.ceil(pool.length * o.audit); n > 0; n--) add(pool.splice(Math.floor(random() * pool.length), 1)[0]);
  return result;
}

// ---------------------------------------------------------------------------
// How each row's speed compares with the last Play round on the same machine (decision 787). A report only: no verdict
// reads it, and nothing is played for it.

const SLOWER = 0.75; // a row is named if its middle value is this share of the one before, or less
const GAPS = 3; // or if it has so many more gaps of over 200 ms
const LOW = 10; // or if its worst second falls below this
// The two rounds can only be compared if the machine was about as busy in both: on the PC, a round with a load of 8.7
// had 104 of 786 rows a quarter slower than one with 2.9 (31 December 2026), and one with 3.2 had 3.
const BUSIER = 1.5;

export interface Speeds {
  lines: string[]; // for the report
  table: string; // every row, for a file of its own
}

export function speedsOf(found: Found[]): Speeds {
  const table = ['| Set | Function | Machine | Middle value, before | now | Worst second, before | now | Gaps over 200 ms, before | now | How far the push went |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |'];
  const named: string[] = [];
  const pushed: string[] = [];
  const busy: string[] = [];
  let compared = 0;
  let alone = 0;
  const middle = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
  for (const { machine, records, before } of found) {
    const loads: [number, number][] = [];
    for (const [set, record] of records) {
      for (const f of record.functions ?? []) {
        const reached = (f.runs ?? []).flatMap((r) => (r.reached === undefined ? [] : [r.reached]));
        if (reached.length) pushed.push(`${set} function ${f.function}: ${reached.join(', ')}`);
        const earlier = before?.get(set)?.functions?.find((g) => g.function === f.function);
        for (const [now, was, name] of [[f.fps, earlier?.fps, `${f.function}`], [f.afterAnother, earlier?.afterAnother, `${f.function} after another row`]] as const) {
          if (!now) continue;
          if (was) compared++;
          else alone++;
          table.push(`| ${[set, name, machine, was?.median ?? '', now.median ?? '', was?.worst ?? '', now.worst ?? '', was?.gaps200 ?? '', now.gaps200 ?? '', reached.join(', ')].join(' | ')} |`);
          if (!was) continue;
          if (was.load !== undefined && now.load !== undefined) loads.push([was.load, now.load]);
          const why: string[] = [];
          if (was.median && now.median !== undefined && now.median <= was.median * SLOWER) why.push(`middle value from ${was.median} to ${now.median}`);
          if (was.gaps200 !== undefined && now.gaps200 !== undefined && now.gaps200 >= was.gaps200 + GAPS) why.push(`gaps from ${was.gaps200} to ${now.gaps200}`);
          if (was.worst !== undefined && now.worst !== undefined && was.worst >= LOW && now.worst < LOW) why.push(`worst second from ${was.worst} to ${now.worst}`);
          if (why.length) named.push(`${set} function ${name} (${machine}): ${why.join('; ')}`);
        }
      }
    }
    if (!loads.length) continue;
    const [then, now] = [middle(loads.map((l) => l[0])), middle(loads.map((l) => l[1]))];
    const apart = Math.max(then, now) > Math.min(then, now) * BUSIER;
    busy.push(`${machine}: load ${then} then, ${now} now${apart ? '. **Not alike: these rows say nothing about the code**' : ''}`);
  }
  const lines = [`**Speed against the last round on the same machine:** ${compared} figures compared, ${named.length} slower${alone ? `; ${alone} have none of that machine to be compared with` : ''}. Every one is in speeds.md.`];
  if (busy.length) lines.push('', ...busy.map((b) => `- ${b}`));
  if (named.length) lines.push('', ...named.map((n) => `- ${n}`));
  if (pushed.length) lines.push('', `**How far each pushed row's push went, by run (1: as far as asked), ${pushed.length} rows:**`, '', ...pushed.map((n) => `- ${n}`));
  return { lines, table: `${table.join('\n')}\n` };
}

// The list for KB_SWEEP_ONLY and KB_PANEL_ONLY. A whole set is every function it has, and its roll.
export function onlyList(rows: Here[], functions: Map<string, number>): string[] {
  return rows.flatMap(({ set, row }) => (row ? [`${set} ${row.replace('function ', '')}`] : [...Array.from({ length: functions.get(set) ?? 0 }, (_, i) => `${set} ${i + 1}`), `${set} roll`]));
}

// The command that plays them on the main machine, as the gate does. Single rows go to a folder of the run's own,
// from which takeRows puts them into data/; whole sets go to data/ at once.
export function commandHere(stage: string, rows: Here[], only: string, folder: string): string {
  const { script, args, env, out } = STAGES[stage];
  const options = args('').filter((a) => a.startsWith('--') && a !== '--one');
  const settings = Object.entries({ ...env, ...(BY_ROW.includes(stage) ? { [out.replace('_OUT', '_ONLY')]: `"${only}"`, [out]: `"${folder}"` } : {}) }).map((e) => e.join('='));
  const sets = BY_ROW.includes(stage) ? (stage === 'sweep' ? ['--jobs 2'] : ['--all']) : [...new Set(rows.map((h) => h.set))];
  return [...settings, 'npx tsx', `scripts/drags/${script}.ts`, 'http://localhost:5174', ...sets, ...options].join(' ');
}

const cell = (text: string) => text.replaceAll('|', '/').replaceAll('\n', ' ');

export function viewerReport(stage: string, c: Compared, first: Here[], commands: { first: string; then: string; take: string }): string {
  const lines = [`${stage}: ${c.same} verdicts as the commit stores them, ${c.differ.length} differ.`];
  const table = (words: string, found: ViewerDifference[]) => {
    if (!found.length) return;
    lines.push('', ...(words ? [words, ''] : []), '| Set | What | Stored | There | Machine |', '| --- | --- | --- | --- | --- |');
    for (const d of found) lines.push(`| ${[d.set, d.what, d.stored, d.there, d.machine].map(cell).join(' | ')} |`);
  };
  table('', c.differ);
  table(`**Blocked by what the earlier row left, where one of the two records could not tell (${c.untold.length}):** it is from before such pairs were listed. Not counted above, and no failure.`, c.untold);
  table(`**Failed once and passed when played again, there or in the stored record (${c.once.length}):** a report only, for which nothing is played here.`, c.once);
  if (c.fresh.length) lines.push('', `**No stored record to compare with, for ${c.fresh.length} sets:** ${c.fresh.join(', ')}`);
  if (c.missing.length) lines.push('', `**No record came back for ${c.missing.length} sets:** ${c.missing.join(', ')}`);
  if (c.unmeasured.length) lines.push('', `**Not measured there, as the page died, was too slow, or cut the row's motor off (${c.unmeasured.length}):** its verdict is what that left.`, '', ...c.unmeasured.map((s) => `- ${s}`));
  if (REPORT_ONLY.includes(stage)) {
    lines.push('', '**A report only:** this machine plays none of it. What a runner found is a lead: play it on this machine\'s page before anyone acts on it.');
    lines.push('', `Its records go into data/${STAGES[stage].records}, each with the name of its machine:`, '', '```bash', commands.take, '```');
    return lines.join('\n');
  }
  const what = BY_ROW.includes(stage) ? 'rows' : 'sets';
  const counts = new Map<string, number>();
  for (const h of [...first, ...c.then]) {
    const why = h.why.startsWith('its frames on') ? 'its frames on a runner fell by a third or more' : h.why.startsWith('its first figure on') ? `a first figure on a runner under ${UNDER} frames a second` : h.why.startsWith('stored slow, and its') ? 'stored slow, and its frames on a runner moved by a tenth or more' : h.why;
    counts.set(why, (counts.get(why) ?? 0) + 1);
  }
  lines.push('', `**This machine plays ${first.length + c.then.length} ${what} itself:** ${[...counts].map(([why, n]) => `${n} ${why}`).join('; ') || 'none'}.`);
  if (c.slowFirst.length) lines.push('', `**Under ${UNDER} frames a second at the first time a runner has the figure (${c.slowFirst.length}):** nothing of its own compares them, so this machine plays these rows.`, '', ...c.slowFirst.map((s) => `- ${s}`));
  const command = (words: string, rows: Here[], text: string) => {
    if (rows.length) lines.push('', `${words} (${rows.length}):`, '', '```bash', text, '```');
  };
  command('Those known beforehand, which need not wait for the runners', first, commands.first);
  command('Those that the runners\' results call for', c.then, commands.then);
  command('Then what it found is compared, and stored', [...first, ...c.then], commands.take);
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// What the main machine played, taken into the records

// A stored record with some rows played anew. Each row says where it is from, so that no older frames pass for new ones.
export function takeRows(stored: ViewerRecord, played: ViewerRecord, rows: string[], machine: string): ViewerRecord {
  const from = (r: ViewerRecord): From => ({ commit: r.commit ?? '', date: r.date ?? '', machine });
  const functions = (stored.functions ?? []).map((f) => ({ ...f, from: f.from ?? from(stored) }));
  for (const f of played.functions ?? []) {
    if (!rows.includes(`function ${f.function}`)) continue;
    const at = functions.findIndex((g) => g.function === f.function);
    functions.splice(at < 0 ? functions.length : at, at < 0 ? 0 : 1, { ...f, from: from(played) });
  }
  functions.sort((a, b) => a.function - b.function);
  const roll = rows.includes('roll') && played.roll ? { ...played.roll, from: from(played) } : stored.roll ? { ...stored.roll, from: stored.roll.from ?? from(stored) } : stored.roll;
  const { rollFirst, rollAgain, ...rest } = stored;
  // A roll played anew brings both measures of its own, or none.
  const measures = rows.includes('roll') && played.roll ? { rollFirst: played.rollFirst, rollAgain: played.rollAgain } : { rollFirst, rollAgain };
  const both = Object.fromEntries(Object.entries(measures).filter(([, v]) => v !== undefined));
  return withOfTheSet({ ...rest, functions, ...(roll === undefined ? {} : { roll }), ...both }, played);
}

// The words over the rows that noteSeen gives back.
const NOT_MEASURED = 'Not measured (the page died, it was too slow, or its motor was cut off), though there is a verdict, so nobody has looked at them on this commit:';
// The record of a set that is stored after a run, as far as it is of that run: what this machine played of it, without the rows that
// it was not asked for, and whether that was the whole set; or, of a run on the floor, the runner's record that was taken (`on`).
type PlayedHere = { record: PageRecord; whole: boolean; on?: string };
// The words without the paths in them that stand in no quotes. A folder's name may have spaces, so a path goes on to the last
// word with a slash, or to a file's name with its ending, unless a comma, a colon or another path comes before.
const FILE = /\.[a-z]\w{0,4}(:\d+)*[,;:.]?$/i;
const withoutPaths = (words: string): string =>
  words.replace(/(^|[\s('"`=:])((?:~?\/|[a-z]:\\)[^\s'"`)][^'"`)]*)/gi, (_, before: string, found: string) => {
    const parts = found.split(' ');
    let last = 0;
    for (let k = 1; k < parts.length && !FILE.test(parts[last]) && !/[,;:]$/.test(parts[k - 1]) && !/^(~?\/|[a-z]:\\)/i.test(parts[k]); k++) {
      if (/[\\/]/.test(parts[k]) || FILE.test(parts[k])) last = k;
    }
    return before + ['(a path)', ...(last + 1 < parts.length ? [withoutPaths(parts.slice(last + 1).join(' '))] : [])].join(' ');
  });
// What a page said as it failed, fit for the repository: its first line, without addresses, paths and the names of computers:
// `names`, those that this machine knows of, and whatever a failed look-up of a name was for.
export const plainly = (words: string, names = computerNames()) =>
  withoutPaths(
    words
      .replace(/\x1b\[[0-9;]*m/g, '')
      .trim()
      .split('\n')[0]
      .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s'"`)]+/gi, '(an address)')
      .replace(/(['"`])(~?\/|[a-z]:\\)[^'"`]*\1/gi, '(a path)'),
  )
    .replace(/[^\s'"`()]+[\\/][^\s'"`()]+[\\/][^\s'"`()]*/g, '(a path)')
    .replace(/\b(\d{1,3}(\.\d{1,3}){3}|localhost|[\w-]+(\.[\w-]+)*\.(local|lan|home|internal))\b(:\d+)?/gi, '(an address)')
    .replace(/(\b(?:ENOTFOUND|EAI_AGAIN|resolve host(?:name)?:?) +['"`]?)[\w.-]+/gi, '$1(an address)')
    .split(/([\w.-]+)/)
    .map((word) => (names.some((name) => name.toLowerCase() === word.toLowerCase().replace(/\.$/, '')) ? '(an address)' : word))
    .join('')
    .slice(0, 200);
// Notes what the runners' pages showed of these sets in a run (see scripts/seen-on-runners.ts), in place of what was noted of them
// before. Not of a row whose verdict there is not the stored one: that one was played here, and its record here stands (but of a run
// that is a report only nothing is). Where two runners have a record of a set, both are noted. A set of which no runner's record came
// back, but that this machine played whole, is noted from that. Gives back the rows that no page measured, on a runner or here, and
// the sets whose record has no row at all. Why a row was not measured is kept without what tells of a computer (see plainly).
export function noteSeen(checkout: string, stage: string, commit: string, sets: string[], there: { machine: string; records: ViewerRecords }[], here = new Map<string, PlayedHere>()): string[] {
  const file = join(checkout, SEEN);
  const all = readSeen(file);
  const run = { ...all[stage] };
  const left: string[] = [];
  const kept = keptRecords(join(checkout, 'data', STAGES[stage].records));
  for (const set of sets) {
    delete run[set];
    const own = here.get(set);
    const verdicts = verdictsOf(stage, kept.get(set) ?? {});
    const stored = (record: ViewerRecord) => ({ ...record, functions: (record.functions ?? []).filter((f) => REPORT_ONLY.includes(stage) || verdicts.get(`function ${f.function}`)?.is === (f.verdict ?? 'no verdict')) }) as unknown as PageRecord;
    const found = there.filter(({ records }) => records.has(set)).map(({ machine, records }) => ({ machine, rows: !!records.get(set)!.functions?.length, record: stored(records.get(set)!) }));
    if (!found.length && own?.whole) found.push({ machine: `${process.platform} ${process.arch}`, rows: !!own.record.functions?.length, record: own.record });
    if (!found.length) continue;
    const measured = found.map(({ record }) => measuredIn(record));
    const machine = found.map((f) => f.machine).join(' and ');
    // A record without a row, a roll or a model says nothing of its set.
    if (!found.some(({ rows }, i) => rows || measured[i].yes.length || measured[i].no.length)) {
      left.push(`${set}: its record has no row at all, on ${machine}`);
      continue;
    }
    // A row is measured if it was in the record that is stored: this machine's, if it played it, or the one taken of two runners'.
    const on = own?.on ?? 'the main machine';
    const ofHere = own ? measuredIn(own.record) : { yes: [], no: [] };
    const seen = new Set([...measured.flatMap(({ yes }) => yes), ...ofHere.yes].filter((what) => !ofHere.no.includes(what)));
    const notSeen = [...new Set([...measured.flatMap(({ no }) => no), ...ofHere.no])].filter((what) => !seen.has(what)).map((what) => {
      const where = found.filter((f, i) => f.machine !== on && f.record !== own?.record && measured[i].no.includes(what)).map((f) => `on ${f.machine}: ${plainly(whyNot(f.record, what))}`);
      return `${what} (${[...where, ...(ofHere.no.includes(what) ? [`on ${on}: ${plainly(whyNot(own!.record, what))}`] : [])].join('; ')})`;
    });
    const records = found.map(({ record }) => record);
    const [loops, silent] = [loopsIn(...records), silentIn(...records)];
    run[set] = { commit, machine, ...(loops.length ? { loops } : {}), ...(silent.length ? { silent } : {}), ...(notSeen.length ? { notSeen } : {}) };
    left.push(...notSeen.map((what) => `${set} ${what}`));
  }
  writeFileSync(file, seenText({ ...all, [stage]: run }));
  return left;
}

// Puts the runners' records of a run that is a report only into data/, as they came. `files`: each set's, by its name, one for each
// runner that has one, of which the one with the most measured functions is taken; `sets`: those asked for, as only their records are
// taken; `missing`: those of which none came back. A record with fewer functions
// than the one there writes over it only where that one is from an earlier gate (from other code). What their pages showed is noted
// either way, for a fault seen in such a run is still a fault seen.
export function takeReport(o: { checkout: string; commit: string; stage: string; sets: string[]; missing: string[]; files: Record<string, string | string[]> }): { text: string; toLookAt: boolean } {
  const folder = join(o.checkout, 'data', STAGES[o.stage].records);
  const taken: string[] = [];
  const problems: string[] = [];
  const gone: string[] = [];
  const there: { machine: string; records: ViewerRecords }[] = [];
  const fuller: string[] = [];
  const best = new Map<string, PlayedHere>(); // the record of each set that is taken
  const crashed: string[] = []; // what another runner's record of it did not measure
  for (const [set, from] of Object.entries(o.files)) {
    if (!o.sets.includes(set)) {
      problems.push(`${set}: it was not asked for`);
      continue;
    }
    const came: { text: string; machine: string; record: ViewerRecord; measured: number }[] = [];
    for (const path of [from].flat()) {
      const text = existsSync(path) ? readFileSync(path, 'utf-8') : null;
      const record: ViewerRecord & { madeOn?: string } = text ? JSON.parse(text) : {};
      if (!text || !record.madeOn) {
        problems.push(`${set}: ${text ? 'it does not say which machine made it' : `there is no ${path}`}`);
        continue;
      }
      const machine = record.madeOn.split(':')[0];
      there.push({ machine, records: new Map([[set, record]]) });
      came.push({ text, machine, record, measured: measuredIn(record as unknown as PageRecord).yes.length });
    }
    if (!came.length) continue;
    // Of two runners' the one in which the most was measured, then the one with the most functions, then the later.
    const { text, machine, record } = came.reduce((best, next) => (next.measured - best.measured || (next.record.functions ?? []).length - (best.record.functions ?? []).length) >= 0 ? next : best);
    best.set(set, { record: record as unknown as PageRecord, whole: false, on: machine });
    for (const other of came) if (other.machine !== machine) for (const what of measuredIn(other.record as unknown as PageRecord).no) crashed.push(`${set} ${what}, on ${other.machine}: ${whyNot(other.record as unknown as PageRecord, what)}`);
    const file = join(folder, `${set}.json`);
    const before: ViewerRecord = existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : {};
    const lost = (before.functions ?? []).map((f) => f.function).filter((n) => !record.functions?.some((f) => f.function === n));
    if (lost.length && before.commit && record.commit && (before.commit === record.commit || sameCodeAt(o.checkout, before.commit, record.commit, o.stage))) {
      fuller.push(`${set}: function ${lost.join(', ')}`);
      continue;
    }
    if (lost.length) gone.push(`${set}: function ${lost.join(', ')}`);
    mkdirSync(folder, { recursive: true });
    writeFileSync(file, text);
    taken.push(machine);
  }
  const unmeasured = there.length ? noteSeen(o.checkout, o.stage, o.commit, [...new Set(there.flatMap(({ records }) => [...records.keys()]))], there, best) : [];
  const lines = [`${o.stage}: ${taken.length} records put into ${folder}, made on ${[...new Set(taken)].sort().join(' and ') || 'no machine'}.`];
  const list = (words: string, items: string[]) => {
    if (items.length) lines.push('', `**${words}**`, '', ...items.map((item) => `- ${item}`));
  };
  list('In the record before and not in the new one, as this run does not play them:', gone);
  list(NOT_MEASURED, unmeasured);
  list('Not measured by one of two runners, whose record is not the one taken:', crashed);
  list('Not taken, as the record there is of the same code and has these functions too:', fuller);
  list('No record came back. What was stored of them before, if anything, still stands:', o.missing);
  list('Not taken:', problems);
  return { text: lines.join('\n'), toLookAt: problems.length + gone.length + fuller.length + crashed.length + o.missing.length + unmeasured.length > 0 };
}

// Takes the rows that this machine played after a shared run into data/, and says what it found: what changed against
// the stored records, and where the audit found another verdict than the runner's.
export function take(o: { checkout: string; commit?: string; sets?: string[]; stage: string; stored: ViewerRecords; lists: { rows: Here[]; folder: string }[]; there?: { machine: string; records: ViewerRecords }[] }): { text: string; toLookAt: boolean } {
  const { stage, stored } = o;
  const byRow = BY_ROW.includes(stage);
  const folder = join(o.checkout, 'data', STAGES[stage].records);
  const machine = `${process.platform} ${process.arch}`;
  const changed: string[] = [];
  const ofSets: string[] = []; // what stands by a whole set, where that is another now
  const audit: string[] = [];
  const problems: string[] = [];
  const unmeasured: string[] = []; // see noteSeen
  const died: string[] = []; // played here, and not measured here either
  const byHere = new Map<string, PlayedHere>();
  let played = 0;
  let audited = 0;
  for (const { rows, folder: own } of o.lists) {
    for (const set of new Set(rows.map((h) => h.set))) {
      const its = rows.filter((h) => h.set === set);
      const [file, at] = [join(folder, `${set}.json`), join(byRow ? own : folder, `${set}.json`)];
      const here: ViewerRecord | null = existsSync(at) ? JSON.parse(readFileSync(at, 'utf-8')) : null;
      const was = stored.get(set);
      if (!here || (!byRow && here.date === was?.date)) {
        problems.push(`${set}: not played here`);
        continue;
      }
      const whole = its.some((h) => h.row === null);
      const now: ViewerRecord | null = existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : null;
      if (byRow && !whole && JSON.stringify(now?.mode) !== JSON.stringify(here.mode)) {
        problems.push(`${set}: its stored record was made in another way (its mode), so single rows can't go into it: play the whole set`);
        continue;
      }
      const verdicts = verdictsOf(stage, here);
      const asked = (row: string) => whole || its.some((h) => h.row === row);
      const itsRows = { ...here, functions: (here.functions ?? []).filter((f) => asked(`function ${f.function}`)), roll: asked('roll') ? here.roll : undefined } as unknown as PageRecord;
      for (const what of measuredIn(itsRows).no) died.push(`${set} ${what}: ${whyNot(itsRows, what)}`);
      // Played in both lists: what the later one played stands.
      const earlier = byHere.get(set);
      const again = new Set(itsRows.functions!.map((f) => f.function));
      byHere.set(set, { whole: whole || !!earlier?.whole, record: { ...itsRows, functions: [...(earlier?.record.functions ?? []).filter((f) => !again.has(f.function)), ...itsRows.functions!], roll: itsRows.roll ?? earlier?.record.roll } });
      for (const h of its) {
        if (h.row === 'roll' ? !here.roll : h.row && !verdicts.has(h.row)) {
          problems.push(`${set} ${h.row}: not played here`);
          continue;
        }
        played++;
        if (!h.audit) continue;
        audited++;
        const is = h.row ? told(verdicts.get(h.row), '') : '';
        const apart = h.row ? verdicts.get(h.row)?.is !== h.there : was && differences(stage, set, was, here, '').differ.length;
        if (apart) audit.push(`${set}${h.row ? ` ${h.row}: ${h.there} on the runner, ${is} here` : ': not as on the runner'}`);
      }
      for (const d of differences(stage, set, was ?? {}, here, '').differ) if (whole || (verdicts.has(d.what) && its.some((h) => h.row === d.what)) || !byRow) changed.push(`${set} ${d.what}: ${was ? `${d.stored}, now ` : ''}${d.there}`);
      const kept = !byRow || whole || !now ? here : takeRows(now, here, its.map((h) => h.row!), machine);
      // What stands by the whole set is in no row's verdict, so it is told for itself.
      const [stood, stands] = [standingIn(stage, was ?? {}), standingIn(stage, kept)].map((all) => all.join('; ') || 'nothing');
      if (stood !== stands) ofSets.push(`${set}: ${stood}, now ${stands}`);
      if (byRow) writeFileSync(file, `${JSON.stringify(kept, null, 2)}\n`);
    }
  }
  // With what was played here, these sets are held against the run's commit (see HELD). The pairs too, as their older records
  // would otherwise not tell that the run looked for errors as the model opened.
  if ((byRow || stage === 'pairs') && o.commit && o.sets) {
    const left = new Set(problems.map((p) => p.split(/[ :]/)[0]));
    const file = join(o.checkout, HELD);
    const held: Held = existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : {};
    const now = o.sets.filter((set) => !left.has(set));
    const others = Object.entries(held[stage] ?? {}).map(([commit, sets]) => [commit, sets.split(' ').filter((set) => !now.includes(set)).join(' ')]);
    const before = held[stage]?.[o.commit]?.split(' ') ?? [];
    if (now.length) held[stage] = Object.fromEntries([...others.filter(([commit, sets]) => sets && commit !== o.commit), [o.commit, [...new Set([...before, ...now])].sort().join(' ')]]);
    if (now.length) writeFileSync(file, `${JSON.stringify(held, null, 2)}\n`);
    if (now.length && o.there) unmeasured.push(...noteSeen(o.checkout, stage, o.commit, now, o.there, byHere));
  }
  const lines = [`${stage}: ${played} ${byRow ? 'rows' : 'sets'} played here, ${changed.length} verdicts not as the commit stores them; now in ${folder}.`];
  const list = (words: string, items: string[]) => {
    if (items.length) lines.push('', `**${words}**`, '', ...items.map((item) => `- ${item}`));
  };
  list('Changed:', changed);
  list('What stands by a whole set and is no single row\'s, changed:', ofSets);
  if (stage === 'sweep' && changed.length) lines.push('', "Play's, the menu's and the pairs' rows hang on the sweep's verdicts: run those with these records committed.");
  lines.push('', `Audit: ${audited} played, ${audit.length} not as on the runner.`);
  list('A finding, which widens the audit (share … --audit 0.3):', audit);
  list('Played here and not measured here either, as the page died, was too slow, or cut its motor off. What is stored of them now is what that left, and no verdict:', died);
  list(NOT_MEASURED, unmeasured);
  list('Not taken:', problems);
  if (byRow) {
    // Which commit each stored row's figures are from.
    const from = new Map<string, number>();
    for (const [, record] of keptRecords(folder)) for (const f of record.functions ?? []) from.set(f.from?.commit ?? record.commit ?? '?', (from.get(f.from?.commit ?? record.commit ?? '?') ?? 0) + 1);
    lines.push('', '| Rows | Played at |', '| --- | --- |', ...[...from].sort((a, b) => b[1] - a[1]).map(([commit, n]) => `| ${n} | ${commit} |`));
  }
  return { text: lines.join('\n'), toLookAt: audit.length + problems.length + died.length + unmeasured.length > 0 };
}
