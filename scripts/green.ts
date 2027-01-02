// Whether a set is green, and its colour bucket, as the status page shows it (ruled 2026-12-10):
// every checked function that counts works (spring functions don't yet: SPRINGS_COUNT_TOWARDS_GREEN), its track (if any) is read as a track, and nothing it was seen to
// do in the viewer is below Erik's bar of 10 frames a second (decision 730; see noProof below),
// and no row of its Mechanisms card fails the Play test (see playFaults), and every row with a Play button
// plays when the model is opened from the menu (the menu's test,
// decision 739), and a model that stands on tyres or tracks moves as a whole when they move (the
// locomotion gate, Erik's word of 2026-12-12), and each function of it that a control works was shown
// in the viewer and has a frame figure (see notProven), and no row of its card fails after another
// row (the test of the pairs of rows, see pairFaults), and nothing stands by the set as a whole that nobody has explained
// (see standingFaults).
// The kind of model says what proves it in the viewer: all that is a Technic set's, from its own tests
// there. A train layout (data/trains) has tests of its own instead, and is asked for those (see
// TrainProof and trainFaults); that every function works, and the bar, are asked of both kinds.
// Used by the status page (scripts/status-page.ts) for its boxes, and for the viewer's Working sets
// menu (data/working-sets.json, see workingSets below), so that the two agree.

import { type Aside, errorWords, type Heard } from './drags/page-errors.ts';
import { type LoopsRecord, recordFaults } from './loops-record.ts';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type MotorMark, shownBy } from '../src/shown-by.ts';
import type { Beside } from './beside.ts';

// Erik's bar (2026-12-10): BAR frames a second in the worst second; NEAR and under is near it.
export const BAR = 10;
export const NEAR = 15;
// A machine's load can only take frames away, never give them (the orchestrator's ruling of 23
// December 2026, which narrows decision 734's point 5). So a figure of BAR or more is proof at any
// load, and one under BAR counts where the load was MOST_LOAD or less. One under BAR at a higher load
// is no proof either way: it keeps its set from green until it is measured again on a quiet machine.
// The same for Play: a row that plays under load plays, one that fails under load is played again.
export const MOST_LOAD = 12;
// Nor is one of a row played after another row (`after`: see Played) under BAR, until it was played twice on a
// quiet machine (`twice`; the orchestrator, 27 December 2026): under BAR in both, the row is under the bar.
export const noProof = (f: { worst: number; load: number; after?: number; twice?: true }) => f.worst < BAR && (f.load > MOST_LOAD || (f.after !== undefined && !f.twice));
// Whether a row's first play counts against the bar: it does, on Erik's word of 31 December 2026, "It counts" (decision
// 788). The bar counts the press's freeze, and a visitor always meets the first play. Up to join 765 the better of two
// plays was the row's figure, and the first counted for nothing.
// Which play that is, decision 788's rule (ii) made exact by the orchestrator on 31 December 2026: "a row's first play is
// the play right after the model is opened afresh for that row". Such a `firstPlay` says so in its record (`opened`). One
// without that is the first of a Play test's or a gate's plays of the row, in a page where other rows had played and
// readings were made already: the gate's report shows it, and it counts against no set.
// A set leaves the green sets only on a first play that was measured: a row whose record has none of that kind yet, or
// one under BAR at a load that makes it no proof (see noProof), is listed as not yet measured (`firstPlaysMissing`), and
// holds nothing back.
export const FIRST_PLAY_COUNTS = true;
// What such a figure is called, after its function: "fn 3 in its first play".
export const IN_FIRST_PLAY = ' in its first play';
// Whether a set that works in full but has no frame figure yet counts as green (decision 730): it
// did until the all-set frame sweep was stored (11 December 2026, decision 738); it no longer does.
export const UNMEASURED_COUNTS_GREEN = false;
// Whether a spring function (one whose list entry carries springBack) counts towards green. Erik, 21
// December 2026: "spring functions show their verdict but do not count towards green until the springs
// stage is finished". So while this is false, no verdict of one, works, partly or no, makes a set green
// or keeps it from green; its verdict shows everywhere as it is, and it counts in the set's share of
// functions that work. No other kind of function is touched. To be taken out when the orchestrator
// declares the springs stage finished in a decision.
export const SPRINGS_COUNT_TOWARDS_GREEN = false;

// Whether a set whose pairs of rows were not tested counts as green (see pairFaults): it does until the
// first run over all sets is stored (data/pairs); then this is to be false.
export const UNTESTED_PAIRS_COUNT_GREEN = false;

// The frame figures (FrameFigures in scripts/drags/drag.ts), as far as the bar needs them. `beside`: what else
// ran on the machine meanwhile (scripts/beside.ts), in records from 27 December 2026 on; nothing is judged by it yet.
export type Frames = { median: number; worst: number; pressMs: number | null; load: number; beside?: Beside };
// Where a row's figures were taken, if not with the whole of its record: a gate that shares its runs with the test runners
// plays only some rows on this Mac, and leaves the others as they are stored (takeRows in scripts/runner/viewer.ts).
export type From = { commit: string; date: string; machine: string };
type SetRecord = { set: string; curated: { model: string; functions: { does?: string; kind?: string; model?: string; control?: unknown; springBack?: boolean; byMotor?: MotorMark }[] }; generated?: { functions?: { result?: string }[]; unreadTracks?: unknown } };
// `errors` and `loops` of a page, and those of the same measured again (see standingFaults).
type Met = { errors?: Heard[]; loops?: LoopFault[] };
type Roll = ((Frames & { part: number; moved: number; from?: From }) | { error: string }) & Met;
export type Swept = { functions: { function: number; msOneCall?: number; msPerStep?: number; verdict?: string; fps?: Frames; from?: From; errors?: Heard[]; errorsAgain?: Heard[]; loopsAgain?: LoopFault[] }[]; roll?: Roll | null; rollFirst?: Roll | null; rollAgain?: Roll | null; date: string; commit: string };
// `afterAnother`: a row's frames played right after another row (function `after`), a condition of its own beside
// `fps`, which is from its plays from Reset after the first (scripts/drags/row-figure.ts; the better of two up to join 765);
// in records from gate 762 on.
// `firstPlay`: its first play's, apart (see FIRST_PLAY_COUNTS); in records from the join after 765 on. `opened`: when and
// at which commit the model was opened afresh for that play; without it other rows had played in the page before.
// `waited`: how long the row stood still in it for readings, the page live, in seconds. `plays`: how many plays so opened it
// is the middle one of, and how many of them were under BAR; `each`, in `opened`: the figures of all of them.
export type FirstPlay = Frames & { waited?: number[]; plays?: { of: number; under: number }; opened?: { commit: string; date: string; each?: (Frames & { longestMs: number; waited?: number[] })[] } };
// A row's first play as it counts: made in the model opened afresh, and proof (see noProof); null where there is none.
export const countedFirstPlay = (f: { firstPlay?: FirstPlay }): FirstPlay | null => (f.firstPlay?.opened && !noProof(f.firstPlay) ? f.firstPlay : null);
export type AfterAnother = Frames & { after: number; twice?: true };
// `misjudged`: why the Play test itself misjudges the row (see markMisjudged).
export type Played = { commit?: string; date?: string; functions: { function: number; verdict?: string; reason?: string; fps?: Frames; firstPlay?: FirstPlay; afterAnother?: AfterAnother; waits?: Waited[]; misjudged?: string; from?: From }[]; asides?: Aside[]; openedLoops?: (LoopFault & { model: string })[] };
// A row that plays, but that the Play test says does not (data/play-misjudged.json): `why` it is misjudged,
// and the commit that mends the test, `mend`.
export type Misjudged = { set: string; function: number; why: string; mend: string };
// The menu's test (scripts/drags/menu.ts, data/menu/<set>.json; Erik, 2026-12-11): each packed model
// of the set opened as the menu opens it, Play pressed on each row of its card. A row passes when no
// message shows and something moves; `error` where the model did not open or the page failed.
export type Menu = { models: { model: string; rows: { name: string; passes: boolean; why: string | null; moved: number }[]; error?: string }[] };
// A control that what the earlier row left stops, the parts as the lists name them ("p38 3004"): how far it `went` of how
// far it goes `alone`, and what stopped it each way: the two parts that `met` (one: that part and the ground; none: it
// goes no further that way alone), and `why` (see leftInWay in scripts/drags/places.ts). `of`: the rigid pieces that those
// two belong to, each by its first part, for the same stop has other parts of them named from run to run: the 8245's
// arm p244 runs into the buggy's wheel by its tyre p38 or its rim p37 (30 December 2026).
export type Blocked = { control: string; went: number; alone: number; stops: { met: string[]; of: string[]; why: 'left' | 'own' | 'unseen' }[] };
const STOPPED = { left: '', own: ' (its own stop)', unseen: ' (alone it does not come so far that way)' };
export const blockedWords = ({ control, went, alone, stops }: Blocked): string =>
  `${control} goes ${went.toFixed(1)} of ${alone.toFixed(1)} LDU: ${stops.map(({ met: [a, b = 'the ground'], why }) => (a ? `${a} meets ${b}${STOPPED[why]}` : 'it goes as far as alone')).join(', and the other way ')}`;
// What a blocked pair is told apart by: each control with the rigid pieces that meet at its stops, and whether the earlier
// row left them so. How far the control went is no part of that, nor which parts of the two pieces are named.
export const blockedBy = (controls: Blocked[]): string =>
  JSON.stringify(controls.map((c) => [c.control, c.stops.map((s) => `${[...s.of].sort().join(' ')}${s.why === 'left' ? ' left' : ''}`).sort()]));
// The test of the pairs of rows (scripts/drags/switch.ts --pairs, data/pairs/<set>.json): Play on one row
// after another that leaves something standing. `rows`: the rows its card listed then, by function number;
// `pairs`: how many pairs were played; `fails`: those that failed twice, `load` the machine's at the second;
// `blocked`: those where what the earlier row left stands in the way (see blockedPairs), which is no failure;
// `once`: those that failed the first of `tries` and not the last, which is none either (see failedOnce).
// Records from before 31 December 2026 may lack the last two: they can't tell whether a pair was so.
// `back` marks a steering row worked by a motor that was left at its other end after a round or more, not at its first (see
// pairsOf in scripts/drags/pair-rule.ts).
export type PairOfRows = { from: number; to: number; back?: true };
export type Pairs = { models: { model: string; rows: number[]; pairs: number; fails: (PairOfRows & { why: string; load: number })[]; blocked?: (PairOfRows & { controls: Blocked[] })[]; once?: (PairOfRows & { why: string; load: number; tries: number })[]; errors?: (Partial<PairOfRows> & Heard)[]; error?: string }[] };
export const pairWords = ({ from, to, back }: PairOfRows) => `function ${to} after function ${from}${back ? ' (turned back)' : ''}`;
// The locomotion gate (scripts/drags/locomote.ts, data/locomotion/<set>.json): `passes` null where the
// model stands on no tyres or tracks on the ground; `fails` the ways that fail; `exception` where the
// set is named in data/locomotion/exceptions.json (what locks it, the booklet's page).
export type Locomotion = { passes: boolean | null; fails: string[]; exception?: string };
// Why a set fails the locomotion gate, or null where it passes, stands on no tyres or tracks, or is an
// exception. A set the sweep rolled (it stands on tyres or tracks) with no record is not tested.
export const locomotionFaults = (record: Locomotion | null, rolls: boolean): string[] | null => {
  if (!record) return rolls ? ['not tested for locomotion'] : null;
  return record.passes === false && record.exception === undefined ? record.fails.map((f) => `locomotion: ${f}`) : null;
};

// Why a set fails the menu's test, or null where it passes: one line for each row or model that fails.
export const menuFaults = (menu: Menu | null): string[] | null => {
  if (!menu || !menu.models.length) return ['not tested from the menu'];
  const faults = menu.models.flatMap((m) => [...(m.error ? [`${m.model}: ${m.error}`] : []), ...m.rows.filter((r) => !r.passes).map((r) => `${m.model}: ${r.name}: ${r.why}`)]);
  return faults.length ? faults : null;
};

// What went wrong on a set's pages, or with its loops without a page, and is no single row's or function's doing, so that none of
// them fails for it. Until it is explained it holds the set from green (the orchestrator, 1 January 2027, after decision 789: no
// swallowed failure goes by unexplained). `kind`: where it came; `when` tells more, in words. The floor's records are no part of
// it, nor what the page finds in silence; and where a record is missing or older than these fields, nothing is
// known to be wrong: the gate's close names those sets and fails until there are none (silentOn in scripts/gate-close.ts).
export type StandingKind = 'between two rows' | 'as the model opened' | 'in the roll' | 'frames measured again' | 'without a page';
// `loop`: whose fault it is, for one of a loop, whose words begin with it and hold its figures.
export type Standing = { kind: StandingKind; when: string; words: string; loop?: string };
// An explanation (data/faults-explained.json), for one set, one kind and the very words of the fault; of a loop's fault it covers
// the figure it names and anything under that, as the figure is a little another on each machine (see covers). `until`: the commit
// that mends it, with which the explanation lapses, or 'its words change' for a fault that stays. Only the orchestrator signs, with
// `decision`, the number of the decision that explains it. Without that, or as `proposed`, an entry explains nothing.
export type Explained = { set: string; kind: StandingKind; words: string; why: string; until: string; decision?: number; proposed?: true };
export const isIn = (commit: string, at: string) => spawnSync('git', ['merge-base', '--is-ancestor', commit, at]).status === 0;
// The entries that still stand at a commit.
export const explainedAt = (all: Explained[], at = 'HEAD') => all.filter((e) => !(/^[0-9a-f]{7,40}$/.test(e.until) && isIn(e.until, at)));
export const isSigned = (e: Explained) => e.decision !== undefined && !e.proposed && !!e.until;
type LoopFault = { loop: string; faults?: string[] };
export function standingFaults(panel: Played | null, sweep: Swept | null, loops?: LoopsRecord | null, pairs?: Pairs | null): Standing[] {
  const out = new Map<string, Standing>();
  const add = (kind: StandingKind, when: string, words: string, loop?: string) => void out.set(`${kind}, ${when}: ${words}`, { kind, when, words, ...(loop ? { loop } : {}) });
  const thrown = (kind: StandingKind, when: string, errors: Heard[] = []) => {
    for (const e of errors) if (e.kind === 'thrown') e.opening ? add('as the model opened', 'as the model opened', errorWords(e)) : add(kind, when, errorWords(e));
  };
  const torn = (kind: StandingKind, when: string, all: LoopFault[] = []) => {
    for (const l of all) for (const fault of l.faults ?? []) add(kind, when, `${l.loop}: ${fault}`, l.loop);
  };
  for (const { when, errors } of panel?.asides ?? []) thrown('between two rows', when, errors);
  for (const m of pairs?.models ?? []) thrown('as the model opened', 'as the model opened', m.errors?.filter((e) => e.opening));
  for (const l of panel?.openedLoops ?? []) torn('as the model opened', `as ${l.model} opened`, [l]);
  for (const f of sweep?.functions ?? []) {
    thrown('as the model opened', 'as the model opened', f.errors?.filter((e) => e.opening));
    thrown('frames measured again', `fn ${f.function}, its frames measured again`, f.errorsAgain);
    torn('frames measured again', `fn ${f.function}, its frames measured again`, f.loopsAgain);
  }
  for (const roll of [sweep?.roll, sweep?.rollFirst, sweep?.rollAgain]) {
    thrown('in the roll', 'in its roll', roll?.errors);
    torn('in the roll', 'in its roll', roll?.loops);
  }
  if (loops) {
    for (const why of recordFaults(loops)) add('without a page', 'one round without a page', why);
    torn('without a page', 'one round without a page', loops.loops.map((l) => ({ loop: `the loop of ${l.links} links from ${l.first.split(' ')[0]}`, faults: l.faults })));
  }
  return [...out.values()];
}
// Whether the words of an explained fault of a loop cover those of one seen now: the same loop, the same sort of fault with the same
// part, and no figure larger than the one explained. How far the row turned a wheel whose links stand still is no measure of that fault.
const FIGURE = /(?<![\w.])\d+(?:\.\d+)?/g;
export function covers(said: string, seen: string, loop: string): boolean {
  if (![said, seen].every((words) => words.startsWith(`${loop}: `))) return false;
  const [a, b] = [said, seen].map((words) => words.slice(loop.length + 2).replace(/\breadings\b/, 'reading'));
  if (a.replace(FIGURE, '#') !== b.replace(FIGURE, '#')) return false;
  const [most, is] = [a, b].map((words) => (words.match(FIGURE) ?? []).map(Number));
  return b.startsWith('its wheel turned') || is.every((v, i) => v <= most[i]);
}
export const fits = (e: Explained, set: string, s: Standing) => e.set === set && e.kind === s.kind && (s.loop ? covers(e.words, s.words, s.loop) : e.words === s.words);
// Why a set is held back so, in words, or null.
export function standingWhy(set: string, all: Standing[], explained: Explained[]): string[] | null {
  const open = all.filter((s) => !explained.some((e) => isSigned(e) && fits(e, set, s)));
  return open.length ? open.map((s) => `${s.when}: ${s.words}, not explained`) : null;
}

// The entries that still stand at a commit: one lapses once the mend of the test is in it, and the row is
// then judged by its record, to be made again with the mended test. A mend that this clone does not know is not in.
export const misjudgedAt = (all: Misjudged[], at = 'HEAD') => all.filter((m) => !isIn(m.mend, at));

// A set's Play record, with its rows that the test misjudges marked so.
export function markMisjudged(set: string, panel: Played | null, misjudged: Misjudged[]): Played | null {
  const why = new Map(misjudged.filter((m) => m.set === set).map((m) => [m.function, m.why]));
  if (!panel || !why.size) return panel;
  return { ...panel, functions: panel.functions.map((f) => (why.has(f.function) ? { ...f, misjudged: why.get(f.function) } : f)) };
}

// The rows that keep a set from green by the Play test (from gate 762 on; the orchestrator, 28 December 2026): the
// function works by the check and is not held (a held one has another result), and its row does not play. The
// card greys such a row, so neither the menu's test nor that of the pairs ever presses it: until gate 762 a set
// was green because its bad rows were hidden. A function with no row has no record, and is not asked; nor is
// a row that the test misjudges, nor a spring function while those don't count.
export function rowsNotPlaying(record: SetRecord, panel: Played | null, springsCount = SPRINGS_COUNT_TOWARDS_GREEN): { function: number; reason: string }[] {
  const rows = (panel?.functions ?? []).filter((f) => {
    const fn = record.curated.functions[f.function - 1];
    return record.generated?.functions?.[f.function - 1]?.result === 'works' && (springsCount || !fn?.springBack) && !f.verdict?.startsWith('plays') && !f.misjudged;
  });
  return rows.map((f) => ({ function: f.function, reason: f.reason ?? 'no reason given' }));
}
// The same, one line for each, or null where there are none.
export function playFaults(record: SetRecord, panel: Played | null, springsCount = SPRINGS_COUNT_TOWARDS_GREEN): string[] | null {
  const faults = rowsNotPlaying(record, panel, springsCount).map((f) => `function ${f.function} does not play: ${f.reason}`);
  return faults.length ? faults : null;
}

// Why a set fails the test of the pairs of rows, or null where it passes (the orchestrator's rule of gate
// 759): a line for each pair that failed twice, each model that did not open, and each row that plays now
// and was not on the card then (its hold was lifted since). A card of one row has no pair to test.
export function pairFaults(record: SetRecord, panel: Played | null, pairs: Pairs | null, untestedCounts = UNTESTED_PAIRS_COUNT_GREEN): string[] | null {
  const playing = (panel?.functions ?? []).filter((f) => f.verdict?.startsWith('plays') && record.generated?.functions?.[f.function - 1]?.result === 'works').map((f) => f.function);
  if (!pairs) return untestedCounts || playing.length < 2 ? null : ['pairs of rows not tested'];
  const faults = pairs.models.flatMap((m) => [...(m.error ? [`${m.model}: ${m.error}`] : []), ...m.fails.map((f) => `${pairWords(f)}: ${f.why}`)]);
  const tested = new Set(pairs.models.flatMap((m) => m.rows));
  faults.push(...playing.filter((n) => !tested.has(n)).map((n) => `function ${n} not in the test of the pairs`));
  return faults.length ? faults : null;
}

// The pairs of rows where a control of the later row can go neither way because of what the earlier row left there, a
// line each: held against no set, but shown on the status page and listed at each gate
// (scripts/gate-close.ts), as a part put back inside another would look the same.
export const blockedPairs = (pairs: Pairs | null): string[] =>
  (pairs?.models ?? []).flatMap((m) => (m.blocked ?? []).map((b) => `${pairWords(b)}: ${b.controls.map(blockedWords).join('; ')}`));

// The pairs of rows that failed at first and not when played again, a line each: held against no set, but counted and
// listed at each gate (scripts/gate-close.ts). A pair that fails three tries in four gets past a gate nearly every other
// time, as the 42124's rows after its steering did in one of two runs on the same code (30 December 2026).
export const failedOnce = (pairs: Pairs | null): string[] =>
  (pairs?.models ?? []).flatMap((m) => (m.once ?? []).map((f) => `${pairWords(f)}: failed 1 of ${f.tries} tries: ${f.why}`));

// The plays of a card row in which its motor, or a first step, waited for the mechanism to be read afresh beside the page
// (see shiftReads in main.ts): which play, and each wait in seconds. The page stays live, so no frame figure shows it.
export type Waited = { play: string; s: number[] };
// A wait this long is listed at each gate and on the status page, in seconds. It is held against no set: whether it
// counts against the bar is Erik's to say.
export const LONG_WAIT = 1;
export const longWaits = (panel: Played | null): { function: number; play: string; s: number[] }[] =>
  (panel?.functions ?? []).flatMap((f) => (f.waits ?? []).map((w) => ({ function: f.function, play: w.play, s: w.s.filter((s) => s >= LONG_WAIT) })).filter((w) => w.s.length));

// A function's frames: its slowest measure (the sweep's hand, the card's Play), by the worst second, as
// [worst, median, the press's freeze in ms, no proof (see noProof)]; null where neither measured it. A
// measure under the bar that counts goes before a slower one that is no proof.
export const framesOf = (...all: (Frames | undefined)[]): [number, number, number | null, boolean] | null => {
  const slowest = all.filter((x): x is Frames => !!x).sort((a, b) => a.worst - b.worst);
  const f = slowest.find((x) => x.worst < BAR && !noProof(x)) ?? slowest[0];
  return f ? [f.worst, f.median, f.pressMs, noProof(f)] : null;
};

// The zone whose days the pages write: where the records are made, and not where a page is (GitHub makes the site's in UTC).
const PAGES_ZONE = 'America/New_York';
const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: PAGES_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

// The day of a record's stamp in that zone: the stamps are in UTC ("2027-01-02T00:21", with or without seconds and a Z),
// which in the evening is already the next day. A stamp that is a day alone stays as it is.
export const localDay = (stamp: string): string => {
  if (!stamp.includes('T')) return stamp.slice(0, 10);
  const parts = DAY.formatToParts(new Date(stamp.endsWith('Z') ? stamp : `${stamp}Z`));
  return ['year', 'month', 'day'].map((type) => parts.find((p) => p.type === type)!.value).join('-');
};

// When and at which commit a row's figures were taken: the row's own word, else its record's.
type Taken = { commit?: string; date?: string };
export const takenAt = (record: Taken, row: { from?: From }): [string, string] => [localDay(row.from?.date ?? record.date ?? ''), row.from?.commit ?? record.commit ?? ''];

// A set's frame figures by where they were taken, the newest first, as [date, commit, how many]. Figures of an earlier
// gate count for green as they stand: a runner found their rows unchanged since. This is what shows that they are older.
export function figuresFrom(sweep: Swept | null, panel: Played | null): [string, string, number][] {
  const found = new Map<string, [string, string, number]>();
  const add = (record: Taken, row: { from?: From }) => {
    const [date, commit] = takenAt(record, row);
    const one = found.get(`${date} ${commit}`) ?? [date, commit, 0];
    one[2]++;
    found.set(`${date} ${commit}`, one);
  };
  for (const f of sweep?.functions ?? []) if (f.fps) add(sweep!, f);
  if (sweep?.roll && 'worst' in sweep.roll) add(sweep, sweep.roll);
  for (const f of panel?.functions ?? []) if (f.fps && f.verdict?.startsWith('plays')) add(panel!, f);
  return [...found.values()].sort((a, b) => b[0].localeCompare(a[0]) || b[2] - a[2]);
}

// The functions that count and work in the check, but that the viewer's records don't prove (the orchestrator,
// 24 December 2026), one line for each: `never shown` where neither the sweep nor, for a function worked by its
// motor, its Play shows it (see src/shown-by.ts) (a function
// that began to work after the last sweep: the 956's gear lever), `no frame figure` where it was shown
// but neither the sweep nor a card's row that plays measured its frames, so nothing says that it meets
// Erik's bar. A function with no control (parts that stay rigid) has nothing to turn, and is not asked.
// Nor is a train layout's track, run, drag, switch or coupling (a function with a `kind`): the trains'
// own tests are for those (see trainFaults). Its doors, cranes and the like are asked as a set's are.
export const notProven = (record: SetRecord, sweep: Swept | null, panel: Played | null, springsCount = SPRINGS_COUNT_TOWARDS_GREEN): string[] => unproved(record, sweep, panel, springsCount).map(({ n, shown }) => `${shown ? 'no frame figure' : 'never shown'}: function ${n}`);
// The same, with what the sweep said of each (undefined where it was never swept).
function unproved(record: SetRecord, sweep: Swept | null, panel: Played | null, springsCount = SPRINGS_COUNT_TOWARDS_GREEN) {
  const out: { n: number; does: string; shown: boolean; said: string | undefined }[] = [];
  record.curated.functions.forEach((f, i) => {
    if (record.generated?.functions?.[i]?.result !== 'works' || f.control === undefined || f.kind !== undefined || (f.springBack && !springsCount)) return;
    const swept = sweep?.functions.find((x) => x.function === i + 1);
    const played = panel?.functions.find((x) => x.function === i + 1 && x.verdict?.startsWith('plays'));
    const shown = shownBy(f, swept?.verdict, played?.verdict) !== null;
    if (!shown || (!swept?.fps && !played?.fps)) out.push({ n: i + 1, does: f.does ?? '', shown, said: swept?.verdict });
  });
  return out;
}

// What proves a train layout in the viewer (the orchestrator's order of 26 December 2026; asked for a
// Technic set's tests, which no layout has, every one was held back from 12 December on): its train
// dragged there, every part in its place (scripts/drags/train-drag.ts, data/train-viewer.json), and its
// frames a second with the train running (scripts/train-fps.ts, data/train-fps.json; `fromPress`: counted from the press on,
// so that its Run row's first play is measured). Null: not tested.
export type TrainProof = { dragged: { result: string; why: string[] } | null; fps: { average: number; lowest: number; load: number; fromPress?: true } | null };
// Why a layout is not proved in the viewer, or null where it is: one line for each. (Its frames against
// the bar are judged with every other figure, in statusOf.) `panel`: its Run row's record
// (data/panel/trains), the one row that a layout's card has, where its run works (trainPanel in
// src/panel-rows.ts): it is to play, and one row has no pair to test. A layout with no such row is not
// asked. Its functions that are not the train's running (a door, a crane) are to be shown by the sweep,
// as a Technic set's are (the orchestrator, 26 December 2026: green means the same on both pages).
export function trainFaults(record: SetRecord, sweep: Swept | null, panel: Played | null, { dragged, fps }: TrainProof): string[] | null {
  const faults: string[] = [];
  // (What the viewer saw, the set's name taken off each line, and the lines that say all is well.)
  const seen = (dragged?.why ?? []).filter((w) => !/dragged, every part in its place$/.test(w)).map((w) => w.replace(/^\S+ /, ''));
  if (!dragged) faults.push('its train was never dragged in the viewer');
  else if (dragged.result !== 'works') faults.push(`the viewer's drag of its train fails: ${seen.join('; ')}`);
  if (!fps) faults.push('no frame figure with its train running');
  const run = record.curated.functions.findIndex((f) => f.kind === 'run' && f.control);
  if (run >= 0 && record.generated?.functions?.[run]?.result === 'works') {
    const row = panel?.functions.find((f) => f.function === run + 1);
    if (!row) faults.push('its Run row was never played in the viewer');
    else if (row.verdict !== 'plays') faults.push('its Run row does not play in the viewer');
  }
  for (const { n, does, shown, said } of unproved(record, sweep, null)) {
    faults.push(`function ${n} ${shown ? 'has no frame figure' : said === undefined ? 'was never swept in the viewer' : said === 'not decided' ? 'was swept in the viewer, which could not decide whether it works' : 'was swept in the viewer and did not show'}${does ? ` (${does})` : ''}`);
  }
  return faults.length ? faults : null;
}

// The colour bucket of a set by its functions' verdicts (see Status.bucket): `held` where something else
// keeps it from green. Green asks only the functions that count (see SPRINGS_COUNT_TOWARDS_GREEN), and at
// least one of them; every other bucket goes by the share of all checked functions that work. The status
// page's graph (scripts/status-history.ts) uses it too.
export function bucketOf(results: { result?: string }[], functions: { springBack?: boolean }[], held: boolean, springsCount = SPRINGS_COUNT_TOWARDS_GREEN): number {
  const checked = (all: { result?: string }[]) => all.filter((f) => f.result === 'works' || f.result === 'partly' || f.result === 'no');
  const all = checked(results);
  const counted = checked(results.filter((_, i) => springsCount || !functions[i]?.springBack));
  if (all.length === 0) return 5;
  const share = all.filter((f) => f.result === 'works').length / all.length;
  if (counted.length > 0 && counted.every((f) => f.result === 'works')) return held ? 3 : 4;
  return share >= 0.75 ? 3 : share >= 0.5 ? 2 : share > 0 ? 1 : 0;
}

export type Status = {
  works: number;
  partly: number;
  no: number;
  share: number | null;
  // 4 all work (that count, see bucketOf), 3 75% to 99% (or all work but held back), 2 50% to 74%, 1 1% to 49%, 0 none, 5 nothing checked.
  bucket: number;
  // The functions (by number, "fn 5 after fn 2" for one played after another row, and "roll" for the model pushed along the ground) below the bar, near
  // it, and `loaded`: below it at a load that makes it no proof; each as [what, worst second, press ms].
  slow: { below: [string, number, number | null][]; near: [string, number, number | null][]; loaded: [string, number, number | null][] };
  // The rows below the bar in their first play (see FIRST_PLAY_COUNTS), as in `slow`; and the functions whose rows play,
  // but whose first play is not yet measured.
  firstPlays: [string, number, number | null][];
  firstPlaysMissing: number[];
  // Whether anything of it has frame figures.
  measured: boolean;
  // Where its frame figures were taken (see figuresFrom).
  figures: [string, string, number][];
  // Why it fails the menu's test (see menuFaults); null where it passes or the test was not asked.
  menu: string[] | null;
  // Why it fails the locomotion gate (see locomotionFaults); null where it passes, doesn't apply or
  // was not asked.
  locomotion: string[] | null;
  // Why it fails the test of the pairs of rows (see pairFaults); null where it passes or was not asked.
  pairs: string[] | null;
  // Its rows that do not play (see playFaults); null where there are none.
  play: string[] | null;
  // Its functions that work in the check and are not proved in the viewer (see notProven).
  notProven: string[];
  // Why a train layout is not proved in the viewer (see trainFaults); null where it is, and for a Technic set.
  train: string[] | null;
  // What stands by the set as a whole and nobody has explained (see standingFaults); null where there is nothing.
  standing: string[] | null;
};

// A set's status from its records: the check's (data/sets), the sweep's (data/viewer), the card's
// test's (data/panel), the menu's test's (data/menu); the last three may be missing. Without `menu`
// (not given at all) the menu's test is not asked: so are the sets found that are green but for it,
// which are packed for the menu and then tested there (omrToPack below, scripts/drags/menu.ts).
// Without `locomotion` (not given at all) the locomotion gate is not asked either, nor without `pairs`
// the test of the pairs of rows, which asks a packed model too. Without `explained` nothing that stands by the set is explained.
// `train`, given for a train layout and not for a Technic set, is the kind of model: with it the layout's
// own proof is asked, with its Run row's record as `panel`, and none of the Technic sets' tests. (The
// sweep's frame figures of its doors, cranes and the like stand against the bar as a set's do.)
export function statusOf(record: SetRecord, sweep: Swept | null, panel: Played | null, menu?: Menu | null, locomotion?: Locomotion | null, pairs?: Pairs | null, springsCount = SPRINGS_COUNT_TOWARDS_GREEN, firstPlayCounts = FIRST_PLAY_COUNTS, explained: Explained[] = [], loops?: LoopsRecord | null, train?: TrainProof): Status {
  if (train) [menu, locomotion, pairs] = [undefined, undefined, undefined];
  const results = record.generated?.functions ?? [];
  const count = (r: string) => results.filter((f) => f.result === r).length;
  const [works, partly, no] = [count('works'), count('partly'), count('no')];
  const checked = works + partly + no;
  const share = checked ? works / checked : null;
  // The card's frames count only for a row that plays: one that does not is not on the card
  // (src/panel-rows.ts), so nobody sees its frames.
  const playFrames = new Map((panel?.functions ?? []).filter((f) => f.verdict?.startsWith('plays')).map((f) => [f.function, f.fps]));
  const all: [string, number, number, number | null, boolean][] = [];
  for (const f of sweep?.functions ?? []) {
    const x = framesOf(f.fps, playFrames.get(f.function));
    if (x) all.push([`fn ${f.function}`, ...x]);
  }
  // And after another row, on its own: it may be under the bar where the row from Reset is not.
  for (const f of panel?.functions ?? []) {
    const x = f.verdict?.startsWith('plays') ? f.afterAnother : undefined;
    if (x) all.push([`fn ${f.function} after fn ${x.after}`, x.worst, x.median, x.pressMs, noProof(x)]);
  }
  // And in its first play (see FIRST_PLAY_COUNTS), where that was measured.
  const playing = (panel?.functions ?? []).filter((f) => f.verdict?.startsWith('plays'));
  // (A train layout's one row, Run, is measured in its first play always: `train.fps`, where it is counted from the press on.)
  const firstPlaysMissing = playing.filter((f) => (train ? !train.fps?.fromPress : !countedFirstPlay(f))).map((f) => f.function);
  const firstPlays = playing.flatMap((f) => { const x = countedFirstPlay(f); return x && x.worst < BAR ? [[f.function, x] as const] : []; });
  if (firstPlayCounts) for (const [n, x] of firstPlays) all.push([`fn ${n}${IN_FIRST_PLAY}`, x.worst, x.median, x.pressMs, false]);
  const roll = sweep?.roll && 'worst' in sweep.roll ? sweep.roll : null;
  if (roll) all.push(['roll', roll.worst, roll.median, roll.pressMs, noProof(roll)]);
  // A layout's figure: the lowest of its seconds with the train running, from the press of Play on.
  if (train?.fps) {
    const f = { worst: train.fps.lowest, median: train.fps.average, pressMs: null, load: train.fps.load };
    all.push(['its train running', f.worst, f.median, null, noProof(f)]);
  }
  const pick = (test: (x: (typeof all)[number]) => boolean) => all.filter(test).map(([what, worst, , press]) => [what, worst, press] as [string, number, number | null]);
  const slow = { below: pick((x) => !x[4] && x[1] < BAR), near: pick((x) => x[1] >= BAR && x[1] <= NEAR), loaded: pick((x) => x[4]) };
  const measured = all.length > 0;
  // A set whose track isn't read as a track is never green, whatever its functions' results; nor one
  // below the bar (the worst second of a function or of its roll, the press's freeze counted), nor
  // one with a figure below it that is no proof (see noProof), nor (once UNMEASURED_COUNTS_GREEN is off) one with no
  // frame figure, nor one with a row that fails the menu's test or that was not tested there.
  const menuWhy = menu === undefined ? null : menuFaults(menu);
  // Nor one that stands on tyres or tracks and fails the locomotion gate, or was not tested by it.
  const locomotionWhy = locomotion === undefined ? null : locomotionFaults(locomotion, !!sweep?.roll);
  // Nor one with a row that fails after another.
  const pairsWhy = pairs === undefined ? null : pairFaults(record, panel, pairs);
  // Nor one with a function that was never shown in the viewer, or that has no frame figure.
  const unproved = notProven(record, sweep, train ? null : panel, springsCount);
  // Nor a train layout that its own tests don't prove.
  const trainWhy = train ? trainFaults(record, sweep, panel, train) : null;
  // Nor one with a row of its card that does not play. (A train layout's own proof asks its Run row.)
  const playWhy = train ? null : playFaults(record, panel, springsCount);
  // Nor one with something that stands by the set as a whole and that nobody has explained.
  const standing = standingWhy(record.set, standingFaults(panel, sweep, loops, pairs), explained);
  const heldBack = standing !== null || trainWhy !== null || unproved.length > 0 || playWhy !== null || !!record.generated?.unreadTracks || slow.below.length > 0 || slow.loaded.length > 0 || (!measured && !UNMEASURED_COUNTS_GREEN) || menuWhy !== null || locomotionWhy !== null || pairsWhy !== null;
  const bucket = bucketOf(results, record.curated.functions, heldBack, springsCount);
  return { works, partly, no, share, bucket, slow, firstPlays: firstPlays.map(([n, x]) => [`fn ${n}`, x.worst, x.pressMs]), firstPlaysMissing, measured, figures: figuresFrom(sweep, panel), menu: menuWhy, locomotion: locomotionWhy, pairs: pairsWhy, play: playWhy, notProven: unproved, standing, train: trainWhy };
}

const read = (path: string) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf-8')) : null);

// The rows the Play test misjudges, by the file, that still stand in this tree.
let misjudgedHere: Misjudged[] | null = null;
export const misjudgedNow = () => (misjudgedHere ??= misjudgedAt(read(join('data', 'play-misjudged.json')) ?? []));

// The explanations in this tree, by the file.
let explainedHere: Explained[] | null = null;
export const explainedNow = () => (explainedHere ??= explainedAt(read(join('data', 'faults-explained.json')) ?? []));

// A set's status from the files on disk (its name as data/sets has it: "852-1"); with `withMenu`
// false, without the menu's test and that of the pairs of rows (see statusOf).
export function statusOfSet(set: string, withMenu = true): Status {
  const menu = withMenu ? (read(join('data', 'menu', `${set}.json`)) as Menu | null) : undefined;
  const pairs = withMenu ? (read(join('data', 'pairs', `${set}.json`)) as Pairs | null) : undefined;
  return statusOf(read(join('data', 'sets', `${set}.json`)), read(join('data', 'viewer', `${set}.json`)), markMisjudged(set, read(join('data', 'panel', `${set}.json`)), misjudgedNow()), menu, read(join('data', 'locomotion', `${set}.json`)), pairs, undefined, undefined, explainedNow(), read(join('data', 'loops', `${set}.json`)));
}

// A train layout's proof in the viewer and its Run row's record, from the files on disk.
export const trainProofOf = (set: string): TrainProof => ({ dragged: read(join('data', 'train-viewer.json'))?.[set] ?? null, fps: read(join('data', 'train-fps.json'))?.[set] ?? null });
export const trainPlayed = (set: string): Played | null => read(join('data', 'panel', 'trains', `${set}.json`));
export const statusOfTrain = (set: string): Status => statusOf(read(join('data', 'trains', `${set}.json`)), read(join('data', 'viewer', `${set}.json`)), trainPlayed(set), undefined, undefined, undefined, undefined, undefined, explainedNow(), undefined, trainProofOf(set));

// A model file's name as the viewer knows it: "models/855-Mobile Crane.mpd" is "855-Mobile Crane".
export const modelName = (file: string | undefined) => (file ?? '').replace(/^.*\//, '').replace(/\.(ldr|mpd)$/i, '');

// The Working sets menu (ruled 2026-12-10): the viewer's packed models (packed/models.json) that are
// a model of a green set, sorted. Written to data/working-sets.json beside the status page; the
// viewer reads it, and every other set model goes under Work in progress.
export function workingSets(): string[] {
  const packed = new Set(Object.keys(JSON.parse(readFileSync(join('packed', 'models.json'), 'utf-8'))));
  const out = new Set<string>();
  for (const file of readdirSync(join('data', 'sets')).filter((f) => /^\d.*\.json$/.test(f))) {
    const record: SetRecord = read(join('data', 'sets', file));
    if (!(record.generated?.functions ?? []).length) continue;
    const status = statusOfSet(record.set);
    // Said for the one who writes the list: the sets that all but this would make green.
    const why = [...status.notProven, ...(status.play ?? []), ...(status.pairs ?? []), ...(status.standing ?? [])];
    if (why.length && bucketOf(record.generated!.functions!, record.curated.functions, false) === 4) console.log(`${record.set} held back: ${why.join('; ')}`);
    if (status.bucket !== 4) continue;
    for (const model of [record.curated.model, ...record.curated.functions.map((f) => f.model)]) if (model && packed.has(modelName(model))) out.add(modelName(model));
  }
  return [...out].sort();
}

// The OMR's files the viewer packs beside models/ (ruled 2026-12-10, Erik's yes): each green set's
// omr/ model files, and every file packed so before (data/packed-omr.json), sorted. A set that turns
// green is packed by the next `npm run pack`; one that stops being green keeps its packed file, and
// the menu shows it under Work in progress (it leaves data/working-sets.json). The set records keep
// their "omr/…" model names: no key moves. Green here is without the menu's test, which can only be
// run on a model that is packed.
export function omrToPack(): string[] {
  const files = new Set<string>(read(join('data', 'packed-omr.json')) ?? []);
  for (const file of readdirSync(join('data', 'sets')).filter((f) => /^\d.*\.json$/.test(f))) {
    const record: SetRecord = read(join('data', 'sets', file));
    if (!(record.generated?.functions ?? []).length || statusOfSet(record.set, false).bucket !== 4) continue;
    for (const model of [record.curated.model, ...record.curated.functions.map((f) => f.model)]) if (model?.startsWith('omr/')) files.add(model);
  }
  return [...files].sort();
}
