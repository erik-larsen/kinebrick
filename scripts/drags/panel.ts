// The Mechanisms card's test (decisions 697, 699 and 704), which writes the panel's records
// (data/panel/<set>.json; never written by hand): for each model with a panel, every function the
// card could play in this stage (the viewer opened with option=paneltest, which lists them all),
// its Play pressed, from the model as loaded (Reset before each), twice; a stage 1 row in a model
// with a stage 2 row once more, right after that row's Play with no Reset (decision 716: Play on
// another row puts back what the earlier row set), then from where that leaves the model. Measured
// while it plays (sampled every SAMPLE_MS for PLAY_S seconds, the largest move kept): the control, and each part
// the list says moves or stays, against what the list measures it against (the frame unless it
// names a part), as the sweep measures them; where the row has first steps, what stays is measured from the
// moment its motor starts, once they are done. Then Pause: nothing may move over a second. Then the
// one-at-a-time rule: Play on the next row leaves only that row playing.
//
// A run passes when the control moved, it was still playing at the end (a motor that stops by
// itself at an end, without turning back, isn't), every listed moving part moved, no listed staying
// part moved, Pause held it still, and only one row played at a time. A function "plays" when both
// runs pass; else "does not play", with the reason both runs share, or "unsteady" where one passed.
// The card lists a function only where its record says it plays.
//
// An air row (stage 3, ruled 2026-12-09) plays as long as it takes its valve to `down` and `up`
// with the air stopped after each (the account of startAir in interaction.ts), up to AIR_PLAY_MS;
// a run passes besides only where the lever reached both places and the air finished each time.
//
// A row of several controls worked one at a time (PanelRow.controls) plays until each control it plays has
// gone there and back (the page's own account, cardTurn in main.ts), up to TURNS_MS; a run passes besides
// only where each of those controls moved, and what it is there to show with it (a motor's: only the latter).
//
// A row with a pushed control that has ends then plays on, till each such control has gone ROUNDS times there and
// back, up to ROUNDS_MS, and is judged by where it turned back (push-rounds.ts). All else is judged, and its frames
// counted, over the time before that, as in every row; and so is the run after a stage 2 row, whose control
// need not begin where the check's did.
//
// The page is given up to ANSWER_MS to answer each click, so that the machine's load does not
// decide a verdict (ruled 2026-12-09): the verdict comes from the motion alone. A row's longest freeze
// (the longest any one call to the page waited for its answer, over its runs) is stored with the
// load average at that time, as numbers, for the speed work; no row loses its button for it.
//
// The frame measure (the orchestrator's ruling of 2026-12-10, Erik's bar of 10 frames a second): each
// run's frames from the Play click to the end of its PLAY_S seconds, the click's own freeze as pressMs
// (see FrameFigures in drag.ts), kept in the run. The first run's are kept apart, as `firstPlay`, and the row's `fps`
// comes from the plays after it: from the second run alone, or where that is not enough from three or nine (see
// row-figure.ts). Such further plays are for the frames only: they are kept in `further`, and one that would fail
// changes no verdict, and is printed in a list at the end. A row not done in ROW_LIMIT_S (both runs, and the run after a stage 2 row) does
// not play, "too slow", with its time, and the test goes on in the model opened afresh: the 8110's
// rows held a run for 48 minutes.
//
// `stall`: the longest gap between frames after the first frame that follows the click, of all the row's runs,
// with what else ran on the machine in that run (`beside`). A report only: no verdict reads it (STALLS_NOT_JUDGED).
//
// The third run's frames stay apart from the row's own, as `afterAnother`, with the row played before it (the
// orchestrator, 27 December 2026: "The third run is a different condition"). Under the bar they count against the
// set only once played again: with KB_PANEL_REPLAY=1, as the gate plays its list again on a quiet machine, the row
// is played twice after the other row, and `afterAnother` is the better of the two, marked `twice` (green.ts).
//
// The chains, tracks and belts that a row moves are read four times a second while it plays (scripts/loop-joints.ts), and kept
// in each run as `loops`: how wide their joints came open, against the model file. A run in which one fails does not pass.
//
// Between two samples (some 22 frames) a part listed to stay can swing out and back unseen. So the page also
// keeps the most each such part goes in any one frame, from the motor's start (each-frame.ts): printed with
// each run and in a list at the end, and no part of the verdict yet. The same is kept of each control of a row
// of several and of what it shows, and there it counts as moved: a short round is over between two samples.
//
// Each control of a row that works several, there and back, should end where it began. The page says how far
// from there each one ended (cardTurn's `home`): printed in a list at the end where it is HOME_MOST or more, and
// no part of the verdict yet. A row whose first control shows all there is, as a row of one control, goes on
// till it is paused, wherever it then is: it has no home to come to.
//
//   npx tsx scripts/drags/panel.ts <viewer> [--site | --all | <set or model file>...] [--out <file.jsonl>]
//
// --site: the models packed for the site (models/); --all: every model with a panel. The record of a
// set is written once all its models are done, to KB_PANEL_OUT (a folder) or data/panel. Prints a
// line for each run and a table at the end.
// KB_PANEL_OPENED=1: another run, for the first play alone (decision 788: it counts against the bar). Each row that plays
// by its record is played once, as a visitor meets it: in the model opened afresh, right after that is ready, with no Reset
// before; and where that is slow, twice more so (see openedPlays in row-figure.ts). Only its `firstPlay` goes into its record, marked `opened` with the commit and the time, and the rest stays as
// it is. A row that this commit has measured so already is left out, so that a run cut short goes on where it was.
// KB_PANEL_ONLY=<file.json>: only these rows, a list of "<set> <function>" as the sweep's KB_SWEEP_ONLY;
// a set's record is then not whole, so it needs KB_PANEL_OUT.
import { execSync } from 'node:child_process';
import { loadavg } from 'node:os';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { panelsOf, type Panel, type PanelRecord } from '../../src/panel-rows.ts';
import { AIR_WAIT_MS } from '../../src/airPlay.ts';
import { loopsAfter, BAR_FPS, betterFigures, frameFigures, longestStall, open, STALLS_NOT_JUDGED, withoutWaits, type FrameFigures, type Stall, type Viewer } from './drag.ts';
import { EACH_FRAME } from './each-frame.ts';
import { MOST_LOAD, type FirstPlay, type Waited } from '../green.ts';
import { type Aside, endOfRun, type Heard, putAside, thrownIn, withOfTheSet } from './page-errors.ts';
import { pushedControls, ROUNDS, turnsBack, whyRoundsFail, type PushedControl } from './push-rounds.ts';
import { OPENED_MOST, openedPlays, playsNeeded, rowFigure, wasMixed, type RowFigure } from './row-figure.ts';
import { progress } from '../progress.ts';
import { type LoopMoved, loopWords, ofThisRow } from '../loop-joints.ts';

const MOVED = 1; // LDU or degrees, as the check's MOVED
const HOME_MOST = 0.5; // LDU or degrees: a control that ended further from where it began did not come home
// The most an air row plays: its two waits for the air at their limit, and 30 s for the lever's turns.
const AIR_PLAY_MS = 2 * AIR_WAIT_MS + 30_000;
// The most a row of several controls plays: each of the 8012's twelve leg joints goes on until it stops, or
// once round, there and back: about 100 radians in all, 65 s at TURNS_RPM.
const TURNS_MS = 120_000;
// Such a row plays at the page's own speed: at RPM a joint of the 8012's that turns 0.4 radians each way was
// there and back between two samples, and read as not moved.
const TURNS_RPM = 15;
// The most a pushed row plays for its ROUNDS rounds: the slowest, the 42065's function 5, takes 65 s.
const ROUNDS_MS = 120_000;
const PLAY_S = Number(process.env.KB_PANEL_PLAY_S ?? 5);
// Not a whole fraction of a turn at 60 rpm: at every half second, a valve train was seen at the same
// two crank angles each time, where its valves could both be shut (the 858's, unsteady).
// Nor evenly apart: a crank that turns 2.78 times a second stood within 10 degrees of the same place at
// every 370 ms (the 42063's pistons, seen not to move in one run of two, on gate 757's tree too).
const SAMPLE_MS = 370; // in the mean
const SAMPLE_GAPS = [0, -80, 80, -40, 40]; // ms, added in turn
// And no slower than the row's own Play (PanelRow.rpm), so that its frames are those a person sees.
const RPM = 60;
const ANSWER_MS = 120_000;
const ROW_LIMIT_S = Number(process.env.KB_PANEL_ROW_S ?? 240); // and ROUNDS_MS more for each run of ROUNDS rounds
// The most one further play for the frames takes (see row-figure.ts): an air row's own limit, and its first steps.
const FURTHER_LIMIT_S = 150;
const MODE = `rpm=${RPM} or the row's own where that is more, option=paneltest, sampled every ${SAMPLE_MS + Math.min(...SAMPLE_GAPS)} to ${SAMPLE_MS + Math.max(...SAMPLE_GAPS)} ms for ${PLAY_S} s, twice; a stage 1 row once more after a stage 2 row; a pushed row with ends on till ${ROUNDS} rounds, at most ${ROUNDS_MS / 1000} s; ${ANSWER_MS / 1000} s for the page to answer a click`;
const outDir = process.env.KB_PANEL_OUT || 'data/panel';
const commit = execSync('git rev-parse --short HEAD').toString().trim();
const only: Set<string> | null = process.env.KB_PANEL_ONLY ? new Set(JSON.parse(readFileSync(process.env.KB_PANEL_ONLY, 'utf8'))) : null;
const opened = process.env.KB_PANEL_OPENED === '1';
if (only && !process.env.KB_PANEL_OUT && !opened) {
  console.error('KB_PANEL_ONLY plays some rows of a set only: give KB_PANEL_OUT=<dir>, so that no record in data/panel is written over');
  process.exit(1);
}
const args = process.argv.slice(3);
const outAt = args.indexOf('--out');
const out = outAt >= 0 ? args[outAt + 1] : null;
const wanted = args.filter((a, i) => !a.startsWith('--') && (outAt < 0 || i !== outAt + 1));

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const holds = read('data/holds.json');
const kinds = read('data/mechanisms.json').kinds;
const models: [string, string, Panel][] = [];
for (const set of readdirSync('data/sets').filter((f) => /^\d[^/]*-\d+\.json$/.test(f)).map((f) => f.replace(/\.json$/, ''))) {
  const viewer = existsSync(`data/viewer/${set}.json`) ? read(`data/viewer/${set}.json`) : null;
  const all = [...panelsOf(set, read(`data/sets/${set}.json`), viewer, holds, kinds, 'all')].filter(([, p]) => p.rows.length);
  // A set's record is written whole: all its models, or none.
  const take = args.includes('--all') || (args.includes('--site') && all.some(([m]) => m.startsWith('models/'))) || wanted.includes(set) || all.some(([m]) => wanted.includes(m));
  for (const [model, panel] of take ? all : []) {
    models.push([set, model, panel]);
  }
}
console.log(`${models.length} models, ${models.reduce((n, [, , p]) => n + p.rows.length, 0)} rows`);

const wait = (v: Viewer, ms: number) => v.page.waitForTimeout(ms);
// The longest any one call to the page has waited for its answer in this run (see run).
let freeze = 0;
const timed = async <T>(answer: Promise<T>): Promise<T> => {
  const t = Date.now();
  try {
    return await answer;
  } finally {
    freeze = Math.max(freeze, Date.now() - t);
  }
};
const buttons = 'ul.mechanisms li:not(.cannot) button.play';
const click = (v: Viewer, i: number) => timed(v.page.evaluate(([sel, i]) => (document.querySelectorAll(sel as string)[i as number] as HTMLButtonElement).click(), [buttons, i] as const));
// Until a row has done what it does before its motor (its first steps, a search for pins): its note ends in "…" till then.
const rowReady = async (v: Viewer, i: number) => void (await v.page.waitForFunction(([sel, k]) => { const note = document.querySelectorAll(sel as string)[k as number].closest('li')!.querySelector('.note') as HTMLElement; return note.hidden || !note.textContent!.endsWith('…'); }, [buttons, i] as const, { timeout: ANSWER_MS }));
const state = (v: Viewer) =>
  timed(v.page.evaluate((sel) => {
    const all = [...document.querySelectorAll(sel)];
    return { on: all.flatMap((b, i) => (b.classList.contains('on') ? [i] : [])), notes: [...document.querySelectorAll('ul.mechanisms .note')].filter((n) => !(n as HTMLElement).hidden).map((n) => n.textContent) };
  }, buttons));
// A part's move against `against` (-1: the frame) since `before`, the larger of LDU and degrees.
// With `atStart`, since the row's motor started (see keepStart).
const watch = async (v: Viewer, part: number, against: number, atStart = false) => {
  const parts = against >= 0 ? [part, against] : [part];
  const before = await timed(v.where(parts, atStart));
  return async () => {
    const [m] = await timed(v.moved(parts, before, against));
    return Math.max(m.ldu, m.degrees);
  };
};

// Has the page keep where every part is as the next row's motor starts: a row's note clears in the same
// moment, so a reading made after it finds the motor running. The 956's gear lever swings with the shaft
// it hangs on for the first three frames, 1 degree in the first, and then stands upright again: read in
// that frame, it was "a part listed to stay moved (p559 by 1)" (gate 759). From then on it also keeps, at
// each frame, how far the parts of `stays` go, and how far each of `controls` turns (see each-frame.ts).
const keepStart = async (v: Viewer, stays: [number, number][], controls: number[], pushed: PushedControl[]) => {
  await timed(v.page.evaluate(EACH_FRAME));
  await timed(v.page.evaluate(`window.kbEach.watch(${JSON.stringify(stays)}, ${JSON.stringify(controls)}, ${JSON.stringify(pushed.map((c) => [c.part, turnsBack(c)]))})`));
};

type AirAccount = { reached: string[]; strokes: number[]; timedOut: boolean };
// The controls a row of several played, each with how far it moved and what it shows did, and whether
// each had gone there and back by the end; `offHome`: how far from where it began it then stood (LDU or degrees).
type Controls = { played: { part: number; moved: number; offHome?: number; shows: [number, number][] }[]; all: boolean };
// `putBack` (the run after another row): how far what the row lists to stay went while what the earlier row
// had set was put back, before this row's motor started. No fault of this row's, so it decides nothing.
// `eachFrame`: for each part the row lists to stay, the most it went in any one frame from the motor's start,
// and in how many frames it went MOVED or more. A report only, till gate 760's figures give a limit: it
// decides no verdict.
// `turned`: how far each control turned on its joint, in radians, the furthest from where it began (whole turns
// too, where `controlMoved` ends at 180 degrees); for the gate's list alone (turnAlong in gate-close.ts).
// `rounds`: a pushed row's rounds (see push-rounds.ts): where each control turned back, in radians, against how far
// the check turned it, how long they took, and why they fail, if they do.
type Rounds = { seconds: number; ends: { part: number; check: [number, number]; ends: number[] }[]; why: string | null };
// `reached`: for a row whose control is pushed, how far its push went for each LDU it was asked to go, 1 for the full
// speed, over the frames that no end cut short: what the push's budget leaves of its speed, see PUSH_FRAME_BUDGET.
// `waits`: each time its motor or a first step waited for the page's helper to read the mechanism afresh, in seconds.
// `errors`: what went wrong on the page from the row's click to its pause (page-errors.ts). What went wrong before that and after it
// is no doing of the row: it stands by the set, as `asides`.
// `loops`: the chains, tracks and belts it moved, with what is wrong with them (scripts/loop-joints.ts).
// `pushFrames`: for such a row, each of its push's frames in the middle (see pushAccount in src/interaction.ts): how many frames,
// how many of them had missed their first refresh, the steps, those taken in the time lost in such frames, and in ms the
// push, the drawing after it, what was left before the refresh, and the time between two refreshes as the page reads it.
type PushAccount = { asked: number; went: number; frames: number; late: number; more: number; steps: number; stepMs: number; drawMs: number; leftMs: number; refreshMs: number | null };
type PushFrames = Omit<PushAccount, 'asked' | 'went'>;
const pushFramesOf = (a: PushAccount): PushFrames => {
  const each = (sum: number, of: number) => Math.round((10 * sum) / Math.max(1, of)) / 10;
  return { frames: a.frames, late: a.late, more: a.more, steps: a.steps, stepMs: each(a.stepMs, a.frames), drawMs: each(a.drawMs, a.frames), leftMs: each(a.leftMs, a.late), refreshMs: a.refreshMs };
};
type RunResult = { pushFrames?: PushFrames; waits?: number[]; errors?: Heard[]; loops?: LoopMoved[]; rounds?: Rounds; reached?: number; putBack?: [number, number][]; turned?: [number, number][]; eachFrame?: [number, number, number][]; controlMoved: number; moves: [number, number][]; stays: [number, number][]; paused: number; kept: boolean; alone: boolean; notes: string[]; air?: AirAccount; controls?: Controls; freezeMs?: number; load?: number; fps?: FrameFigures | null; after?: number; reason: string | null };
type RowResult = { set: string; model: string; n: number; name: string; control: number; runs: RunResult[]; plays: boolean; reason: string | null; freezeMs: number; load: number; fps: RowFigure | null; firstPlay: FrameFigures | null; further: RunResult[]; afterAnother: (FrameFigures & { after: number; twice?: true }) | null; stall: Stall | null; seconds: number };
const results: RowResult[] = [];
// By set: what went wrong on its pages between its rows' runs, and the loops of links at fault as its models opened.
const asides = new Map<string, Aside[]>();
const asidesOf = (set: string) => asides.get(set) ?? asides.set(set, []).get(set)!;
const openedLoops = new Map<string, { model: string; loop: string; faults: string[] }[]>();

// Why a run fails, the first that holds, or null where it passes.
const reasonOf = (r: Omit<RunResult, 'reason'>) =>
  r.air?.timedOut ? 'the air did not finish'
  : r.air && !(r.air.reached.includes('down') && r.air.reached.includes('up')) ? `the valve did not reach a place (${['down', 'up'].filter((p) => !r.air!.reached.includes(p)).join(', ')})`
  : r.controlMoved < MOVED ? 'the control did not move'
  : !r.kept ? 'it stopped at an end without turning back'
  : r.rounds?.why ? r.rounds.why
  : r.moves.some(([, m]) => m < MOVED) ? `a listed part did not move (${r.moves.filter(([, m]) => m < MOVED).map(([p]) => `p${p}`).join(', ')})`
  : r.controls && !r.controls.all ? `not every control had played within ${TURNS_MS / 1000} s`
  : r.controls?.played.some((c) => c.moved < MOVED) ? `a further control did not move (${r.controls.played.filter((c) => c.moved < MOVED).map((c) => `p${c.part}`).join(', ')})`
  : r.controls?.played.some((c) => c.shows.some(([, m]) => m < MOVED)) ? `a further control did not move its parts (${r.controls.played.flatMap((c) => c.shows.filter(([, m]) => m < MOVED).map(([p]) => `p${c.part}: p${p}`)).join(', ')})`
  : r.stays.some(([, m]) => m >= MOVED) ? `a part listed to stay moved (${r.stays.filter(([, m]) => m >= MOVED).map(([p, m]) => `p${p} by ${m}`).join(', ')})`
  : thrownIn(r.errors ?? []).length ? thrownIn(r.errors!).join(', ')
  : loopWords(r.loops ?? []).length ? loopWords(r.loops!).join(', ')
  : r.paused >= MOVED ? 'it moved while paused'
  : !r.alone ? 'another row went on playing'
  : null;

// The set's record as it is stored, whatever folder this run writes to.
const stored = (set: string) => (existsSync(`data/panel/${set}.json`) ? read(`data/panel/${set}.json`) : null) as { functions: { function: number; fps?: Partial<RowFigure> & { worst: number }; firstPlay?: FirstPlay }[] } | null;

// How far the check turned each control of a function, from the set's record.
const turnedByCheck = (set: string, n: number) => read(`data/sets/${set}.json`).generated?.functions?.[n - 1]?.turned as [number, number][] | undefined;

// Lets a pushed row play on till its ROUNDS rounds are done, it stops, or ROUNDS_MS since it `started`.
async function playRounds(v: Viewer, i: number, first: number, pushed: PushedControl[], started: number): Promise<Rounds> {
  let ends: [number, number[], number][] = [];
  let played: PushedControl[] = [];
  for (;;) {
    ends = (await timed(v.page.evaluate('window.kbEach.ends()'))) as typeof ends;
    // Null: its first control plays on alone (see `turned` in run); or the row stopped, or has one control.
    const turn = (await timed(v.page.evaluate(`window.kinebrick.cardTurn()`))) as { played: number[]; rounds: number } | null;
    played = pushed.filter((c) => (turn?.played ?? [first]).includes(c.part));
    // After its last round a control of several stands at home: an end, where it has only one way to go.
    if (turn && turn.rounds >= ROUNDS) for (const [, at, last] of ends) at.push(last);
    const done = turn ? turn.rounds >= ROUNDS : played.every((c) => (ends.find(([part]) => part === c.part)?.[1].length ?? 0) >= 2 * ROUNDS);
    if (done || Date.now() - started >= ROUNDS_MS || !(await state(v)).on.includes(i)) break;
    await wait(v, SAMPLE_MS);
  }
  await timed(v.page.evaluate('window.kbEach.done()'));
  const endsOf = (c: PushedControl) => ends.find(([part]) => part === c.part)?.[1] ?? [];
  return {
    seconds: Math.round((Date.now() - started) / 100) / 10,
    ends: played.map((c) => ({ part: c.part, check: c.reach, ends: endsOf(c).map((x) => Math.round(x * 1000) / 1000) })),
    why: played.map((c) => whyRoundsFail(c, endsOf(c))).find((why) => why) ?? null,
  };
}

// What a page that is about to be closed still tells, where it answers at all.
const lastErrors = (v: Viewer): Promise<Heard[]> => Promise.race([v.takeErrors().catch(() => []), new Promise<Heard[]>((done) => { setTimeout(() => done([]), 5000).unref(); })]);

// How long the row last played has waited each time for a reading (see shiftReads in main.ts), in seconds: a page that
// waits stays live, so its frames do not show it.
const waitsOf = async (v: Viewer): Promise<number[]> => {
  const { waited, waiting } = (await timed(v.page.evaluate('window.kinebrick.shiftWaits()'))) as { waited: number[]; waiting: number };
  return [...waited, ...(waiting ? [waiting] : [])].map((ms) => Math.round(ms / 100) / 10);
};
// The plays of a row that waited so, for its record: which play, and each wait.
const waitsIn = ({ runs, further }: RowResult): Waited[] => [
  ...runs.map((r, k) => ({ play: r.after !== undefined ? `after fn ${r.after}` : k === 0 ? 'first' : 'second', s: r.waits ?? [] })),
  ...further.map((r, k) => ({ play: `further ${k + 1}`, s: r.waits ?? [] })),
].filter(({ s }) => s.length);

// `before`: a row played first for a moment, with no Reset between (decision 716: Play on another
// row puts back what a stage 2 row set, and only that; the row is then measured from where the
// earlier row left the model, see below).
// `framesOnly`: a further play, for its frames (see row-figure.ts), which a pushed row's rounds come after.
// `afresh`: the model was opened for this play, so nothing is to be put back.
async function run(v: Viewer, panel: Panel, i: number, before?: number, framesOnly = false, afresh = false): Promise<RunResult> {
  const row = panel.rows[i];
  const pushed = before === undefined && !framesOnly ? pushedControls(row, turnedByCheck(panel.set, row.n)) : [];
  freeze = 0;
  if (!afresh) {
    await timed(v.page.click('#reset', { timeout: ANSWER_MS }));
    await wait(v, 300);
  }
  // A control that is a part of the frame cannot move against the frame (the 8851's cab, which a
  // hand slews on the undercarriage, 15 December 2026), so where the row lists its control as a
  // part that moves against another, the control is measured against that part.
  // Where the list has no such part but the control is on the frame all the same, it is measured against the
  // part, not on the frame, that a listed part moves against: the 8270's upper works, turned by a part of
  // their own (p0, the frame's first part), against the chassis. Measured against the frame it read 0 in six
  // gates running while the works turned 198 degrees, and the card had no Play button for the row.
  const onFrame = (part: number) => timed(v.page.evaluate(`window.kinebrick.mech.bodyOf[${part}] === 0`)) as Promise<boolean>;
  let own = row.moves.find(([p, a]) => p === row.control && a >= 0);
  if (!own && (await onFrame(row.control))) for (const m of row.moves) if (!own && m[1] >= 0 && !(await onFrame(m[1]))) own = m;
  let control = await watch(v, row.control, own ? own[1] : -1);
  // A motor's housing does not turn, so a row whose control is a motor (role 'motor') has the part
  // the motor keeps turning measured in its place: its output, as interaction.motorPart() names it
  // once the motor runs (34 of the 71 rows that read "the control did not move" on 2026-12-10 were
  // motors whose output turned, the 8110's fn6 among them: p60's p242).
  const isMotor = async (part: number) => (await timed(v.page.evaluate(`window.kinebrick.mech.roles[${part}] === 'motor'`))) as boolean;
  let measured = (await isMotor(row.control)) ? -1 : row.control;
  let moves = await Promise.all(row.moves.map(([p, a]) => watch(v, p, a)));
  let stays = await Promise.all(row.stays.map(([p, a]) => watch(v, p, a)));
  if (before !== undefined) {
    await click(v, before);
    // Its motor has the moment, not its first steps: the press after it pauses a motor that runs (the 41999's
    // row 7 takes longer than 1.5 s over its doors, and the press came while it was still at them).
    await rowReady(v, before);
    await wait(v, 1500);
    // Play on another row puts back only what the earlier row set (src/row-settings.ts, 18 December
    // 2026): what its motor moved stays where it is. So this row is measured from where the earlier
    // row left the model, not from the model as loaded: the earlier row is paused (a click on it),
    // the parts read where they stand, and then this row played, still with no Reset between.
    await click(v, before);
    await wait(v, 300);
    control = await watch(v, row.control, own ? own[1] : -1);
    moves = await Promise.all(row.moves.map(([p, a]) => watch(v, p, a)));
    stays = await Promise.all(row.stays.map(([p, a]) => watch(v, p, a)));
  }
  // Each control of a row of several, and what it is there to show. A further control that is a motor is
  // measured by what it shows alone (`own` null): its housing stands still in the frame, as above (the
  // 42129's function 1, the 42131's 3 and 4: "a further control did not move", while its parts moved).
  const watchTurns = () => Promise.all((row.controls ?? []).map(async (c) => ({ part: c.part, own: (await isMotor(c.part)) ? null : await watch(v, c.part, c.shows.find(([p, a]) => p === c.part && a >= 0)?.[1] ?? -1), shows: await Promise.all(c.shows.map(([p, a]) => watch(v, p, a))), refs: c.shows, moved: 0, showed: c.shows.map(() => 0) })));
  let turns = await watchTurns();
  await timed(v.page.evaluate(`window.kinebrick.interaction.setMotorRpm(${row.controls ? TURNS_RPM : Math.max(RPM, row.rpm ?? 0)})`));
  let turned = null as { played: number[]; rounds: number; home: [number, number][] } | null;
  await v.takeFrames();
  const pushAccount = () => timed(v.page.evaluate(`window.kinebrick.interaction.pushAccount?.() ?? null`)) as Promise<PushAccount | null>;
  await pushAccount();
  await v.framesOpen(true);
  await timed(v.loopsOpen());
  // Each control of a row of several, and what it is there to show, at each frame too (see `each` below).
  const byFrame = (row.controls ?? []).flatMap((c) => [[c.part, c.shows.find(([p, a]) => p === c.part && a >= 0)?.[1] ?? -1] as [number, number], ...c.shows]);
  await keepStart(v, [...row.stays, ...byFrame], row.controls?.map((c) => c.part) ?? [row.control], pushed);
  const called = `fn ${row.n}${before === undefined ? '' : ` after fn ${panel.rows[before].n}`}`;
  await timed(putAside(v, asidesOf(panel.set), `before ${called}`));
  await click(v, i);
  // What the earlier row had set goes back before this row's motor starts: the click itself may set a
  // lifted model down as it stood (the 851's hitch lever goes back with its harrow), and first steps are
  // undone in the frames after it (the 952's hitch lever, 80 degrees, and the hitch and harrow with it).
  // The card's doing, not this row's motion. So in this run everything is measured from where it stands
  // once the row has done waiting: its note ends in "…" till then.
  const putBack: [number, number][] = [];
  if (before !== undefined || row.first?.length) {
    // Not timed: the row's own waiting is no freeze of the page.
    await rowReady(v, i);
  }
  if (before !== undefined) {
    for (const [k, f] of stays.entries()) putBack.push([row.stays[k][0], Math.round((await f()) * 10) / 10]);
    if (measured >= 0) control = await watch(v, row.control, own ? own[1] : -1);
    moves = await Promise.all(row.moves.map(([p, a]) => watch(v, p, a)));
    // What stays, from where it was as the motor started, not a frame or more after.
    stays = await Promise.all(row.stays.map(([p, a]) => watch(v, p, a, true)));
    turns = await watchTurns();
  } else if (row.first?.length) {
    // A row's own first steps are no motion of its motor's either: the 8862's function 8 raises the boom p264
    // first and then lists it to stay, as the sweep measures it.
    stays = await Promise.all(row.stays.map(([p, a]) => watch(v, p, a, true)));
  }
  let controlMoved = 0;
  const moved = row.moves.map(() => 0);
  const stayed = row.stays.map(() => 0);
  const airOf = () => timed(v.page.evaluate(`window.kinebrick.interaction.airAccount()`)) as Promise<AirAccount | null>;
  const started = Date.now();
  let air: AirAccount | null = null;
  for (let t = 0; ; t++) {
    await wait(v, SAMPLE_MS + SAMPLE_GAPS[t % SAMPLE_GAPS.length]);
    if (measured < 0) {
      const output = (await timed(v.page.evaluate(`window.kinebrick.interaction.motorPart()`))) as number;
      if (output >= 0) [measured, control] = [output, await watch(v, output, -1)];
    }
    if (measured >= 0) controlMoved = Math.max(controlMoved, await control());
    for (const [k, f] of moves.entries()) moved[k] = Math.max(moved[k], await f());
    for (const [k, f] of stays.entries()) stayed[k] = Math.max(stayed[k], await f());
    for (const c of turns) {
      for (const [k, f] of c.shows.entries()) c.showed[k] = Math.max(c.showed[k], await f());
      c.moved = c.own ? Math.max(c.moved, await c.own()) : Math.max(...c.showed);
    }
    if (turns.length) {
      // Null: its first control shows all there is, and plays on as a row of one does; or the row stopped.
      turned = (await timed(v.page.evaluate(`window.kinebrick.cardTurn()`))) as { played: number[]; rounds: number; home: [number, number][] } | null;
      const more = turned !== null && turned.rounds < 1 && (await state(v)).on.includes(i);
      if (more && Date.now() - started < TURNS_MS) continue;
    }
    if (!row.air) {
      // While it waits for a reading nothing of it moves: that time is played on top.
      if (t + 1 >= (PLAY_S * 1000) / SAMPLE_MS && (t + 1) * SAMPLE_MS >= PLAY_S * 1000 + (await waitsOf(v)).reduce((sum, w) => sum + w * 1000, 0)) break;
      continue;
    }
    // An air row: till both its waits for the air are done, it stops, or AIR_PLAY_MS.
    air = await airOf();
    const running = (await state(v)).on.includes(i);
    if (Date.now() - started >= PLAY_S * 1000 && (!running || (air?.strokes.length ?? 0) >= 2 || Date.now() - started >= AIR_PLAY_MS)) break;
  }
  await v.framesClose();
  const each = (await timed(v.page.evaluate('window.kbEach.stop()'))) as [number, number][] | null;
  const turnedBy = (await timed(v.page.evaluate('window.kbEach.turned()'))) as [number, number][];
  // The most of any one frame, where the samples missed it: the 42069's track unit p1799 swings 14 degrees each
  // way and is home again within 17 frames, less than there is between two samples ("a further control did not move").
  let at = row.stays.length;
  for (const c of each ? turns : []) {
    const [own, ...shown] = each!.slice(at, at + 1 + c.shows.length).map(([most]) => most);
    at += 1 + c.shows.length;
    for (const [k, most] of shown.entries()) c.showed[k] = Math.max(c.showed[k], most);
    c.moved = Math.max(c.moved, c.own ? own : Math.max(...c.showed));
  }
  const fps = frameFigures((await v.takeFrames()).map(withoutWaits), v.calibMs, 1);
  const waits = await waitsOf(v);
  const account = await pushAccount();
  const reached = account && account.asked > 0 ? Math.round((1000 * account.went) / account.asked) / 1000 : undefined;
  const { rounds, loops } = await loopsAfter(v, panel.set, async () => (pushed.length ? await playRounds(v, i, row.control, pushed, started) : null));
  const playing = await state(v);
  // Still marked playing after PLAY_S seconds (a motor that stops by itself, jammed, isn't).
  // A row's group (PanelRow.group) shares its play state: its rows listed are all marked playing.
  const group = panel.rows.flatMap((r, k) => (k === i || (row.group?.includes(r.n) ?? false) ? [k] : []));
  const only = (on: number[], rows: number[]) => on.length > 0 && on.every((k) => rows.includes(k));
  const kept = only(playing.on, group) && playing.on.includes(i);
  // Pause: still over a second.
  await click(v, i);
  await wait(v, 300);
  const still = await watch(v, measured >= 0 ? measured : row.control, own && measured === row.control ? own[1] : -1);
  await wait(v, 1000);
  const paused = await still();
  // One at a time: Play on a row of another group leaves only that row's group playing.
  let alone = true;
  const outside = panel.rows.flatMap((_, k) => (group.includes(k) ? [] : [k]));
  const j = outside.find((k) => k > i) ?? outside[0] ?? -1;
  const errors = await endOfRun(v, asidesOf(panel.set), async () => {
    if (j < 0) return null;
    await click(v, j);
    await wait(v, 300);
    const s = await state(v);
    const theirs = panel.rows.flatMap((r, k) => (k === j || (panel.rows[j].group?.includes(r.n) ?? false) ? [k] : []));
    alone = s.on.length === 0 || only(s.on, theirs);
    return `as fn ${panel.rows[j].n} was started after ${called}`;
  });
  // As it ended its first round.
  const offHome = (part: number) => {
    const end = turned?.home.find(([p]) => p === part);
    return end ? { offHome: Math.round(end[1] * 100) / 100 } : {};
  };
  const r = {
    controlMoved: Math.round(controlMoved * 10) / 10,
    moves: row.moves.map(([p], k) => [p, Math.round(moved[k] * 10) / 10] as [number, number]),
    stays: row.stays.map(([p], k) => [p, Math.round(stayed[k] * 10) / 10] as [number, number]),
    paused: Math.round(paused * 100) / 100,
    kept,
    alone,
    notes: playing.notes.filter((n): n is string => !!n),
    ...(turns.length ? { controls: { played: turns.filter((c) => (turned?.played ?? [row.control]).includes(c.part)).map((c) => ({ part: c.part, moved: Math.round(c.moved * 10) / 10, ...offHome(c.part), shows: c.refs.map(([p], k) => [p, Math.round(c.showed[k] * 10) / 10] as [number, number]) })), all: turned === null || turned.rounds >= 1 } } : {}),
    ...(putBack.length ? { putBack } : {}),
    ...(rounds ? { rounds } : {}),
    ...(loops.length ? { loops } : {}),
    ...(errors.length ? { errors } : {}),
    ...(waits.length ? { waits } : {}),
    ...(turnedBy.length ? { turned: turnedBy.map(([p, most]) => [p, Math.round(most * 100) / 100] as [number, number]) } : {}),
    ...(each && row.stays.length ? { eachFrame: each.slice(0, row.stays.length).map(([most, frames], k) => [row.stays[k][0], Math.round(most * 10) / 10, frames] as [number, number, number]) } : {}),
    ...(row.air ? { air: air ?? { reached: [], strokes: [], timedOut: false } } : {}),
    freezeMs: freeze,
    load: Math.round(loadavg()[0] * 10) / 10,
    fps,
    ...(reached === undefined ? {} : { reached }),
    ...(account?.frames ? { pushFrames: pushFramesOf(account) } : {}),
  };
  return { ...r, reason: reasonOf(r) };
}

const writeRecord = (set: string) => {
  const rows = results.filter((r) => r.set === set);
  if (!rows.length) return;
  // A first play measured in the model opened afresh (KB_PANEL_OPENED) is the one that counts, and stays till it is measured
  // so again: this run's own first play came after other rows.
  const before = stored(set)?.functions ?? [];
  const openedBefore = (r: RowResult) => { const was = before.find((f) => f.function === r.n)?.firstPlay; return was?.opened ? { firstPlay: was } : null; };
  const record: PanelRecord & { stalls: string; asides?: Aside[]; openedLoops?: { model: string; loop: string; faults: string[] }[] } = {
    set,
    commit,
    date: new Date().toISOString(),
    mode: MODE,
    stalls: STALLS_NOT_JUDGED,
    ...(asides.get(set)?.length ? { asides: asides.get(set) } : {}),
    ...(openedLoops.get(set)?.length ? { openedLoops: openedLoops.get(set) } : {}),
    functions: rows.map((r) => ({ function: r.n, model: r.model, ...(waitsIn(r).length ? { waits: waitsIn(r) } : {}), verdict: r.plays ? 'plays' : 'does not play', ...(r.reason ? { reason: r.reason } : {}), freezeMs: r.freezeMs, load: r.load, ...(r.fps ? { fps: r.fps } : {}), ...(openedBefore(r) ?? (r.firstPlay ? { firstPlay: r.firstPlay } : {})), ...(r.afterAnother ? { afterAnother: r.afterAnother } : {}), ...(r.stall ? { stall: r.stall } : {}), seconds: r.seconds, runs: r.runs, ...(r.further.length ? { further: r.further } : {}) })),
  };
  mkdirSync(outDir, { recursive: true });
  writeFileSync(`${outDir}/${set}.json`, JSON.stringify(record, null, 2) + '\n');
};

// A row's first play in the model opened for it, put into its stored record (see KB_PANEL_OPENED above): of one play, or the
// middle one of three where it is slow (see openedPlays in row-figure.ts), whose figures all stay in the record.
const firstPlays: { row: string; worst: number | null }[] = [];
async function playOpened(set: string, model: string, panel: Panel, i: number, ready: () => Promise<Viewer>) {
  const row = panel.rows[i];
  const file = `${outDir}/${set}.json`;
  const from = existsSync(file) ? file : `data/panel/${set}.json`;
  const record = existsSync(from) ? read(from) : null;
  const f = record?.functions.find((x: any) => x.function === row.n && x.model === model);
  if (!f?.verdict.startsWith('plays') || f.firstPlay?.opened?.commit === commit) return;
  const name = `${set} fn${row.n} ${row.name}`;
  const once = async () => {
    const began = Date.now();
    let v: Viewer | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      v = await ready();
      const [viewer, took] = [v, Math.round((Date.now() - began) / 1000)];
      const r = await Promise.race([run(viewer, panel, i, undefined, true, true), new Promise<null>((done) => { timer = setTimeout(() => done(null), ROW_LIMIT_S * 1000); })]);
      if (!r?.fps || r.reason) throw new Error(r ? (r.reason ?? 'no frames') : `not done in ${ROW_LIMIT_S} s`);
      console.log(`${name}: first play ${r.fps.worst} in its worst second, middle ${r.fps.median}, longest frame ${r.fps.longestMs} ms, press ${r.fps.pressMs} ms, load ${r.fps.load}${r.waits ? `, waited ${r.waits.join(' and ')} s` : ''}; open in ${took} s, done in ${Math.round((Date.now() - began) / 1000)} s`);
      return { ...r.fps, ...(r.waits ? { waited: r.waits } : {}) };
    } finally {
      clearTimeout(timer);
      const errors = v ? await lastErrors(v) : [];
      if (errors.length) asidesOf(set).push({ when: `in the first play of fn ${row.n} in the model opened for it`, errors });
      await v?.close().catch(() => {});
    }
  };
  const keep = () => {
    mkdirSync(outDir, { recursive: true });
    writeFileSync(file, JSON.stringify(withOfTheSet(record, { asides: asides.get(set), openedLoops: openedLoops.get(set) }), null, 2) + '\n');
  };
  try {
    const plays: Awaited<ReturnType<typeof once>>[] = [];
    let counted: typeof plays | null = null;
    while (!counted) {
      if (plays.length === OPENED_MOST) throw new Error(`the machine was too busy in ${plays.filter((x) => x.load > MOST_LOAD).length} of ${plays.length} plays`);
      progress(`${set} fn${row.n} ${row.name}, opened for its first play, ${plays.length + 1}`);
      plays.push(await once());
      counted = openedPlays(plays);
    }
    const figure = rowFigure(counted)!;
    const each = counted.map(({ worst, median, longestMs, pressMs, load, waited }) => ({ worst, median, longestMs, pressMs, load, ...(waited ? { waited } : {}) }));
    f.firstPlay = { ...figure, opened: { commit, date: new Date().toISOString(), each } };
    keep();
    firstPlays.push({ row: name, worst: figure.worst });
    if (counted.length > 1) console.log(`${name}: the middle one of ${counted.length} counts: ${figure.worst}`);
  } catch (e) {
    firstPlays.push({ row: name, worst: null });
    console.log(`${name}: no first play kept: ${(e as Error).message.split('\n')[0]}`);
    if (asides.get(set)?.length || openedLoops.get(set)?.length) keep();
  }
}

let lastSet: string | null = null;
for (const [set, model, panel] of models) {
  if (lastSet !== null && lastSet !== set) writeRecord(lastSet);
  lastSet = set;
  // The model opened and ready, its card listing the rows the test expects.
  const ready = async () => {
    const v = await open(model, `rpm=${RPM}&option=paneltest`);
    await v.page.waitForSelector(buttons, { timeout: 600_000 });
    await v.page.waitForFunction(`(document.getElementById('collision-note')?.textContent ?? '') === '' && !!window.kinebrick.collisions() && !window.kinebrick.collisions().waiting`, null, { timeout: 600_000 });
    const listed = await v.page.evaluate((sel) => document.querySelectorAll(sel).length, buttons);
    if (listed !== panel.rows.length) throw new Error(`the card lists ${listed} rows, the test expects ${panel.rows.length}`);
    if (!openedLoops.get(set)?.some((l) => l.model === model)) openedLoops.set(set, [...(openedLoops.get(set) ?? []), ...v.loopsOpened(set).map((l) => ({ model, ...l }))]);
    return v;
  };
  let v: Viewer | null = null;
  if (opened) {
    for (const [i, row] of panel.rows.entries()) if (!only || only.has(`${set} ${row.n}`)) await playOpened(set, model, panel, i, ready);
    continue;
  }
  try {
    for (const [i, row] of panel.rows.entries()) {
      if (only && !only.has(`${set} ${row.n}`)) continue;
      v ??= await ready();
      // A progress line for the hung-task check at each row (scripts/progress.ts): the driver waits on
      // the page and uses almost no processor time while it works.
      progress(`${set} fn${row.n} ${row.name}`);
      let runs: RunResult[];
      const rowStarted = Date.now();
      // The row's runs, raced against ROW_LIMIT_S (see the head of this file).
      const viewer = v;
      const work = (async (): Promise<RunResult[]> => {
        const done = [await run(viewer, panel, i), await run(viewer, panel, i)];
        // A stage 1 row in a model with a stage 2 row that sets something (first steps, the lift,
        // held parts; controls worked together set nothing): once more, right after that row
        // (decision 716).
        const sets = (r: Panel['rows'][number]) => !!(r.first?.length || r.lifted || r.held?.length);
        const stage2 = panel.rows.findIndex(sets);
        const isStage2 = sets(row) || !!row.together?.length;
        if (stage2 >= 0 && !isStage2 && done.every((x) => !x.reason)) for (let k = 0; k < (process.env.KB_PANEL_REPLAY === '1' ? 2 : 1); k++) {
          const after = await run(viewer, panel, i, stage2);
          after.after = panel.rows[stage2].n;
          const its = results.find((r) => r.set === set && r.model === model && r.n === after.after)?.runs.slice(0, 2).flatMap((r) => r.loops ?? []) ?? [];
          if (after.loops) {
            after.loops = ofThisRow(after.loops, after.after, its);
            after.reason = reasonOf(after);
          }
          if (after.reason) after.reason = `after row ${panel.rows[stage2].n}, ${after.reason}`;
          done.push(after);
        }
        return done;
      })();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const limit = ROW_LIMIT_S + (pushedControls(row, turnedByCheck(set, row.n)).length ? (2 * ROUNDS_MS) / 1000 : 0);
      const late = new Promise<null>((done) => { timer = setTimeout(() => done(null), limit * 1000); });
      try {
        const got = await Promise.race([work, late]);
        if (got === null) {
          // Too slow: the page is closed (its calls then fail, and are let go), and the model opened afresh for the next row.
          work.catch(() => {});
          const seconds = Math.round((Date.now() - rowStarted) / 1000);
          const errors = await lastErrors(v);
          runs = [{ ...(errors.length ? { errors } : {}), controlMoved: 0, moves: [], stays: [], paused: 0, kept: false, alone: false, notes: [], freezeMs: freeze, load: Math.round(loadavg()[0] * 10) / 10, reason: `too slow: not done in ${seconds} s (the limit is ${limit} s)` }];
          await v.close().catch(() => {});
          v = null;
        } else runs = got;
      } catch (e) {
        // A row that leaves the viewer not answering (the 8110's PF motor: a click on Reset waited
        // over 30 s) does not play; the set's other rows are tried in the model opened afresh.
        const message = (e as Error).message.split('\n')[0];
        const errors = v ? await lastErrors(v) : [];
        const failed: RunResult = { ...(errors.length ? { errors } : {}), controlMoved: 0, moves: [], stays: [], paused: 0, kept: false, alone: false, notes: [message], freezeMs: freeze, load: Math.round(loadavg()[0] * 10) / 10, reason: `the viewer stopped answering (${message})` };
        runs = [failed];
        await v?.close().catch(() => {});
        v = null;
      } finally {
        clearTimeout(timer);
      }
      const passed = runs.slice(0, 2).filter((r) => !r.reason).length;
      const twice = runs.length === 1 ? runs[0].reason : passed === 2 ? null : passed === 1 ? `unsteady: one of two runs failed (${runs.slice(0, 2).find((r) => r.reason)!.reason})` : runs[0].reason === runs[1].reason ? runs[0].reason : `${runs[0].reason}; then ${runs[1].reason}`;
      // The runs after a stage 2 row, if any, must pass too.
      const reason = twice ?? runs.slice(2).find((r) => r.reason)?.reason ?? null;
      const slowest = runs.reduce((a, b) => ((b.freezeMs ?? 0) > (a.freezeMs ?? 0) ? b : a));
      // The row's frames (see row-figure.ts), with further plays where its second run is not enough.
      const firstPlay = runs[0]?.fps ?? null;
      const later = runs[1]?.fps ? [runs[1].fps] : [];
      const further: RunResult[] = [];
      const known = wasMixed(stored(set)?.functions.find((f) => f.function === row.n)?.fps);
      while (v && !reason && firstPlay && later.length && later.length < playsNeeded(firstPlay, later, known)) {
        progress(`${set} fn${row.n} ${row.name}, play ${later.length + 2} for its frames`);
        const [open, budget] = [v, FURTHER_LIMIT_S * 1000];
        let timer: ReturnType<typeof setTimeout> | undefined;
        const got = await Promise.race([run(open, panel, i, undefined, true).catch(() => null), new Promise<null>((done) => { timer = setTimeout(() => done(null), budget); })]);
        clearTimeout(timer);
        if (got) further.push(got);
        if (got?.fps) later.push(got.fps);
        else {
          // Too slow, or the viewer stopped answering: the row keeps the plays it has, and the next opens the model afresh.
          const errors = await lastErrors(v);
          if (errors.length) asidesOf(set).push({ when: `in a further play of fn ${row.n} that gave no frames`, errors });
          console.log(`${set} fn${row.n}: a further play for its frames gave none; its figure is from ${later.length}`);
          await v.close().catch(() => {});
          v = null;
        }
      }
      const fps = rowFigure(later);
      const third = betterFigures(runs[2]?.fps ?? null, runs[3]?.fps ?? null);
      const afterAnother = third && runs[2].after !== undefined ? { after: runs[2].after, ...(runs[2].fps && runs[3]?.fps ? { twice: true as const } : {}), ...third } : null;
      const stall = longestStall([...runs, ...further].map((x) => x.fps));
      const r: RowResult = { set, model, n: row.n, name: row.name, control: row.control, runs, plays: reason === null, reason, freezeMs: slowest.freezeMs ?? 0, load: slowest.load ?? Math.round(loadavg()[0] * 10) / 10, fps, firstPlay, further, afterAnother, stall, seconds: Math.round((Date.now() - rowStarted) / 1000) };
      results.push(r);
      const show = (x: RunResult) => `control ${x.controlMoved}, moves ${JSON.stringify(x.moves)}, stays ${JSON.stringify(x.stays)}${x.putBack ? `, put back before ${JSON.stringify(x.putBack)}` : ''}${x.eachFrame ? `, stays frame by frame ${JSON.stringify(x.eachFrame)}` : ''}${x.controls ? `, controls ${JSON.stringify(x.controls.played.map((c) => [c.part, c.moved, c.shows]))}${x.controls.all ? '' : ' (not all)'}` : ''}, paused ${x.paused}, kept ${x.kept}, alone ${x.alone}${x.notes.length ? `, said: ${x.notes.join(' / ')}` : ''}`;
      console.log(`${model.replace(/^.*\//, '')} fn${r.n} ${r.name}: ${r.plays ? 'plays' : `does not play: ${reason}`}; freeze ${r.freezeMs} ms at load ${r.load}; ${r.fps ? `${r.fps.median} frames a second, worst second ${r.fps.worst}, press ${r.fps.pressMs} ms${r.fps.plays.of > 1 ? ` (${r.fps.plays.under} of ${r.fps.plays.of} plays under ${BAR_FPS})` : ''}; ` : ''}${r.firstPlay ? `first play ${r.firstPlay.worst}; ` : ''}${r.stall ? `longest stall ${r.stall.stallMs} ms, ${r.stall.stallAt} ms from the click; ` : ''}${r.afterAnother ? `after row ${r.afterAnother.after} worst second ${r.afterAnother.worst}; ` : ''}${r.seconds} s; ${runs.map(show).join(' || ')}`);
      if (out) appendFileSync(out, JSON.stringify(r) + '\n');
    }
  } catch (e) {
    console.log(`${model}: failed: ${(e as Error).message.split('\n')[0]}`);
  } finally {
    if (v) {
      const errors = await lastErrors(v);
      if (errors.length) asidesOf(set).push({ when: 'after the last row', errors });
    }
    await v?.close();
  }
}
// What went wrong between the rows, and the loops at fault as a model opened: neither is any row's.
for (const [set, all] of asides) for (const { when, errors } of all) for (const words of thrownIn(errors)) console.log(`${set}, ${when}: ${words}`);
for (const [set, all] of openedLoops) for (const l of all) console.log(`${set}, as the model opened, ${l.loop}: ${l.faults.join('; ')}`);
if (opened) {
  const under = firstPlays.filter((x) => x.worst !== null && x.worst < BAR_FPS);
  const none = firstPlays.filter((x) => x.worst === null);
  console.log(`\nfirst plays ${firstPlays.length}; under ${BAR_FPS}: ${under.length}; none kept: ${none.length}`);
  for (const x of [...under, ...none]) console.log(`  ${x.row}: ${x.worst ?? 'none kept'}`);
  process.exit(0);
}
if (lastSet !== null) writeRecord(lastSet);

const count = (f: (r: RowResult) => boolean) => results.filter(f).length;
console.log(`\nrows ${results.length}; plays ${count((r) => r.plays)}; does not play ${count((r) => !r.plays)}`);
const reasons = new Map<string, number>();
for (const r of results) if (r.reason) {
  const kind = r.reason.replace(/ \(.*$/, '').replace(/:.*$/, '');
  reasons.set(kind, (reasons.get(kind) ?? 0) + 1);
}
for (const [reason, n] of [...reasons].sort((a, b) => b[1] - a[1])) console.log(`  ${reason}: ${n}`);
// The rows that play, but where a control did not end where it began (see HOME_MOST).
const ends = results.flatMap((r) => r.runs.flatMap((x) => x.controls?.played ?? []).filter((c) => c.offHome !== undefined));
const away = results.flatMap((r) => {
  const parts = r.runs.flatMap((x) => (x.controls?.played ?? []).filter((c) => (c.offHome ?? 0) >= HOME_MOST).map((c) => `p${c.part} by ${c.offHome}`));
  return r.plays && parts.length ? [`  ${r.set} function ${r.n}: ${parts.join(', ')}`] : [];
});
console.log(`rows that play, with a control that ended ${HOME_MOST} or more from where it began (a report only): ${away.length}, of ${ends.length} controls played there and back`);
for (const line of away) console.log(line);
// The rows that play, but where a part listed to stay went MOVED or more in some frame (see eachFrame).
const swung = results.flatMap((r) => {
  const parts = r.runs.flatMap((x) => (x.eachFrame ?? []).filter(([, most]) => most >= MOVED).map(([p, most, frames]) => `p${p} by ${most} in ${frames} frames`));
  return r.plays && parts.length ? [`  ${r.set} function ${r.n}: ${parts.join(', ')}`] : [];
});
// The rows that stood still for a while, their page live, as the mechanism was read afresh (see waitsOf).
const waiting = results.flatMap((r) => waitsIn(r).map(({ play, s }) => `  ${r.set} function ${r.n}, ${play} play: ${s.join(', ')} s`));
console.log(`plays that waited for a reading of the mechanism (a report only): ${waiting.length}`);
for (const line of waiting) console.log(line);
console.log(`rows that play, with a part listed to stay that went ${MOVED} or more in some frame (a report only): ${swung.length}`);
for (const line of swung) console.log(line);
// Further plays for the frames that would not have passed: the first runs' verdict stands.
const further = results.flatMap((r) => r.further.flatMap((x, k) => (x.reason ? [`  ${r.set} function ${r.n}, further play ${k + 1} of ${r.further.length}: ${x.reason}`] : [])));
console.log(`further plays for the frames: ${results.reduce((n, r) => n + r.further.length, 0)} in ${count((r) => r.further.length > 0)} rows; not passing, with the verdict left as it is (a report only): ${further.length}`);
for (const line of further) console.log(line);
