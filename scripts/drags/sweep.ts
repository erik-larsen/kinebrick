// The viewer sweep (decision 236 of 2026-11-19): every function the check marks works, tried in the
// viewer, so that "works" is something the viewer is seen to show, not only the check's word (Erik
// opened the 9397 and found its steering dead under his hand and seconds a frame). For each such
// function, with its list's first steps done first:
//   A, the turn: each control turned with the viewer's own turnPart (as a drag turns it, holding what
//      that doesn't need, stopping where parts meet once the collision pass is ready), as far as the
//      check's record turned it, each way; a motor run instead, by the viewer's own motor, until its
//      output has turned that far or a minute has gone. Recorded: how far it went, the collision
//      stops, each listed part's move against what the list measures it against, the parts listed to
//      stay, and the time per solver step (the turn's time over its steps of MAX_STEP).
//   B, the hand: the pointer aimed at the control (reach, aim), pressed (with Shift first where the
//      check freed pins) and pushed four ways, as 42082-fn9.ts does; a motor Ctrl-clicked and left
//      running, as 8110-crane.ts does, until it has turned as far as the check's record or is at an
//      end. Recorded: whether the control could be seen and taken, and which listed parts then moved
//      (with a motor: the furthest that each came while it ran).
// The verdict per function: shown (A moves every listed part, in some way of some control, and none
// listed to stay; and B moves a listed part), else not shown, with which of A or B failed and how.
// No threshold for slow: the ms per step is reported beside it.
// A collision stop is then judged (decision 252, see judge()): where the real part turns without
// end (a wheel that rolls, a track, an engine, a rotor), a stop makes the function not shown, however
// far its parts moved first; where it has an end and a travel of 0.2 rad or less each way (or slides
// 20 LDU or less by hand), the booklet's picture decides, by hand, in data/viewer/judged.json, and until then it is "not decided".
// A model the viewer can't open is recorded "does not open", and the sweep goes on.
//
// One record per set in data/viewer/<set>.json, with the commit and the date; a set already swept
// at this commit is skipped unless --force. Each set runs in a process of its own, through the
// machine's pool (scripts/check-pool.ts), 3 at a time unless --jobs says, the slowest first, each
// writing a progress line at each function and control for the hung-task check (scripts/progress.ts), on the viewer whose address
// is given (your own server, not 5174's).
//   npx tsx scripts/drags/sweep.ts http://localhost:5208 [set …] [--then-all] [--force] [--jobs 3]
//   npx tsx scripts/drags/sweep.ts http://localhost:5208 --one 9397-1      (one set, in this process)
//   npx tsx scripts/drags/sweep.ts --judge      (the records judged again, with no browser)
//   npx tsx scripts/drags/sweep.ts --table      (data/viewer/table.csv from the records: every
//      function swept, slowest one call first; decision 258)
//   … --a      part A alone (decision 257: every working function timed first). The model is opened
//      once for the set, and the viewer's state set back (kin.restore) before each function; a
//      function after which a restore can't be trusted (the mechanism rebuilt by a shift, a new
//      Kinematics, the tyres' scrub raised) has the model opened afresh for the next, and its
//      record says why ("reopened"). Its records say part "A".
//   … --quiet  the quiet pass (decision 261): every function whose msOneCall is QUIET_OVER ms or more
//      timed again alone, one set at a time, each set's browser holding the whole pool (16,000 MB),
//      part A's way. It adds msOneCallQuiet, msPerStepQuiet, loadQuiet (the load average as the
//      set's timing starts) and commitQuiet to the function's line in the set's record, and changes
//      nothing else there.
//   … --shift  where the check freed friction pins for a function (its record's `freed`), part A
//      presses Shift on the control first, as a user does (the viewer's pinsToShift and freePins),
//      and first on each other part its record's freedFor names (decision 304; part B too),
//      then turns it; what it freed is in the record (decision 267's sorting).
//   … --listed  the list's settings as a user makes them (decision 267's sorting): the model opened
//      lifted where the list says `lifted` (the viewer's "Lift off the ground", ?lifted=1), the parts
//      it says are `held` frozen after the first steps (as Alt-click freezes them), and each of A's
//      turns ended as a drag ends (setup.onDragEnded), so that a catch the turn took past its shift
//      angle shifts its ring, as the check counts it; where that works the mechanism out afresh, the
//      model is opened afresh for the next way.
//   … --new-mode  with --force, a record swept in another mode (its options --a, --shift, --listed,
//      stored as `mode`) is written over; without both, such a run says so at its start and end and
//      leaves the record as it is (decision 474).
//   … --floor  the steerings whose list has the model lifted, played with it standing on the floor (the orchestrator,
//      30 December 2026: the 42022's steering stayed at its end on the floor only, where no test looked): those that the
//      check runs there too (alsoOnFloor in scripts/on-floor.ts), at each gate. As there, what the list has to stay is
//      not asked. With --all-lifted as well, the other lifted functions too (onFloor in pull-home.ts): when a join changes
//      the hand's code or anything of the ground, or brings a piece of the stepping work.
//      Its records are in data/viewer-floor, a report only: no verdict reads them, the gate's close prints them. They may
//      be a runner's, each with the machine's name (madeOn).
//      No roll, and no frames measured again.
//   … --no-pull  without part B's pulls home after each way (see pull-home.ts; on by default).
//   … --no-settle  part B's strokes without the wait after each pointer move (decision 506; the
//      wait is on by default, and part of the mode).
//   KB_SWEEP_ONLY=<file.json>  only these functions: a list of "<set> <function>" (or "<set> roll"); KB_SWEEP_OUT=<dir>
//      writes the records there, not in data/viewer (a sorting run beside part A's records).
//   KB_VIEWER_SETTINGS=<settings>  put on every viewer address (e.g. freeparts=off), and stored in the record's mode as `viewer` (in the mode guard). Never with records in data/viewer: give KB_SWEEP_OUT too.
// The frame measure (the orchestrator's ruling of 2026-12-10, Erik's bar of 10 frames a second, the
//   press's freeze counted): each of part B's controls keeps `fps` (FrameFigures in drag.ts: the median
//   and the worst whole second over its strokes, or a motor's run, the longest frame, pressMs, the
//   steps, the page's calibration, the load, the cores and the pages at once, and `loaded`), and the
//   function keeps its slowest control's as `fps`. A set that stands on tyres or tracks keeps `roll`,
//   its model pushed along the ground by its body (see rollMeasure). After all its sets, the sweep
//   measures again, one set at a time (--frames-again), each function and roll whose worst second is
//   under AGAIN_FPS, and keeps the better. KB_SWEEP_PAGES: the pages at once, set by the sweep for its sets.
//   … --one <set> --frames-again   that pass for one set's record as stored.
//   What the page does as the pointer lets go is measured apart (letGoFigures in drag.ts): `letGo`, of
//   each control and of the function (its control with the longest gap then), printed beside the row's
//   worst second and longest gap. For one gate it counts for nothing (the orchestrator, 2026-12-26).
// How far a hand moved the parts is read just before the pointer lets go and as the let-go's own event ends, the larger
//   kept: what the hand did, and what the viewer does at the let-go to finish it (a ring slid, a stepper put on its step),
//   not what springs, the ground or gravity do afterwards (keepAtRelease in drag.ts). Records of code before 457c234bf
//   (2026-12-29) were read after the let-go only, when the springs had begun to settle: their distances of sprung parts read shorter for the same
//   motion, so where a newer record's reads further, that by itself is no change of the model.
// Each set's browser claims 1,000 MB and 0.85 MB a part from the pool (decision 255), as open-all.ts.
import { execSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { partCounts } from '../check-pool.ts';
import { AGAIN_FPS, betterFigures, frameFigures, frames, letGoFigures, type LetGoFigures, LAUNCH, type HandReading, LIBRARY, measureStroke, nextPage, open, rollSeen, slowestFigures, STALLS_NOT_JUDGED, VIEWER_SETTINGS, SETTLE_POLL, type CloseView, type FrameFigures, type FrameWindow, type Viewer, turnsFromHere, watchMotor, turnFellShort } from './drag.ts';
import { whichTells } from '../../src/givesWay.ts';
import { EDGE_ON } from '../../src/turn.ts';
import { progress } from '../progress.ts';
import { type LoopMoved, loopWords } from '../loop-joints.ts';
import { foundOf } from '../holds.ts';
import { alsoOnFloor, floorRow } from '../on-floor.ts';
import { handTravel, judgedByHand, MOVED, SHORT, slowlyMoved } from './by-hand.ts';
import { pinsShiftFrees, pressForPins } from './pins-press.ts';
import { type Follows, handSaid, watchHand } from './hand-way.ts';
import { type Began, began, hasEnd, onFloor, PULL_TITLES, pullHome, pullLines, type PullLines, type PullsHome, stayed, under } from './pull-home.ts';
import { AIR_WAIT_MS, collisionsReady, firstSteps, refOf, type Ref } from './first.ts';
import { EACH_FRAME } from './each-frame.ts';
import { Furthest, motorGuardOf, noNumberIn, noNumberWords, shownByHand, sweptVerdict } from './motor-run.ts';
import { type Heard, thrownIn } from './page-errors.ts';
import { ENDLESS_WORDS, endlessKinds, endlessPart } from '../endless.ts';

const PLAY_CAP = 2; // LDU: a rigid row's part moved on play only is noted under this, counted from it (decision 732)
const MAX_STEP = 0.035; // radians: the solver's largest turn step (MAX_TURN_STEP in kinematics.ts)
const MOTOR_MOST_MS = 60_000;
const MOTOR_STANDS = 60; // turns of a motor in which its output came no further: it stands at an end (see watchMotor)
// The roll (see rollMeasure): pixels, in ms, and the most it waits for the viewer to catch up.
const ROLL_PX = 200;
const ROLL_MS = 2000;
const ROLL_CATCH_MS = 60_000;
const PUSHES: [number, number][] = [[120, 0], [-120, 0], [0, 120], [0, -120]];
// A person's drag on a control (see handWays): round its middle by this much on the screen, in
// radians, as a knob is turned; or this many pixels along the way it goes.
const HAND_TURN = 1.5;
const HAND_PUSH = 150;
// Part B waits after each pointer move of a stroke until the viewer has worked it off (decision 506),
// at most this long a move, in ms: a control that turns without end or a slow model doesn't hang the
// sweep. A way whose moves met it says how many (movesLimited in its drag).
const MOVE_SETTLE_MS = 10_000;
// How a collision stop is judged (decision 252 of 2026-11-20). A stop is right where the real part
// has an end (a door against its frame, steering at its lock), and wrong where it turns without
// end. The kinds that turn without end are a first sieve (a function with one of them and no kind
// with an end); the words of the function's text that say so are recorded beside them.
// (A travel of SHORT or less each way is compared with the booklet's picture; by hand see handTravel, both in by-hand.ts.)
// Judgements made by hand where the sweep can't tell (a short travel against the booklet's
// picture): data/viewer/judged.json, {"<set> <function>": {stop, why, page}}, stop "shown",
// "not shown" or "not decided".
const judged: Record<string, { stop: string; why: string; page?: string }> = existsSync('data/viewer/judged.json') ? JSON.parse(readFileSync('data/viewer/judged.json', 'utf-8')) : {};
// The check's collision stops by function, as read (see checkStopsOf).
const checkStopsRead = new Map<string, number[][]>();

// A rigid row and the length of its hand's strokes, in pixels (see sweepRigid).
const RIGID_STROKE = 120;
// A spring row's judge (see sweepSpring): the slack on the check's share, the most a part may be left
// off (LDU), and how long one round may take.
const SPRING_SLACK = 0.05;
const SPRING_BACK = 0.5;
const SPRING_ROUND_MS = 60_000;
// A hangs row's judge (see sweepHangs): the most a hanging part may tilt from where it hung (degrees),
// how far what carries it must turn for that to prove anything (degrees; both as the check's HANG_TILT
// and HANG_PROVED), how fast the control is kept turning (rpm) and for how long at most each way.
const HANGS_TILT = 5;
const HANGS_CARRIED = 10;
const HANGS_RPM = 60;
const HANGS_WAY_MS = 30_000;
const rigidRow = (fn: any) => !fn.control && Array.isArray(fn.stays) && fn.stays.length > 0 && Array.isArray(fn.mechanisms) && fn.mechanisms.length > 0 && fn.mechanisms.every((m: string) => /^rigid\b/.test(m));

const args = process.argv.slice(2);
const base = args[0];
const force = args.includes('--force');
const aOnly = args.includes('--a');
const shiftFirst = args.includes('--shift');
const listed = args.includes('--listed');
const floor = args.includes('--floor');
const allLifted = args.includes('--all-lifted');
// After a way of part B, the control is pulled home (see pull-home.ts), which took the place of the stroke back of
// decision 502 (--back). --no-pull leaves it out. Not in the mode (decision 474), as it turns no verdict.
const pulled = !args.includes('--no-pull') && !args.includes('--frames-again');
// Decision 506: part B waits after each pointer move until the viewer has worked it off (see
// MOVE_SETTLE_MS), so that how far a stroke takes the model doesn't turn on the machine's load (the
// 8245's function 2: p28 went 261, 287 and 320 degrees on the same code). --no-settle sends the moves
// one after another, as before; it is part of the mode.
const settleMoves = !args.includes('--no-settle');
const part = (aOnly ? 'A' : 'A and B') + (shiftFirst ? ', Shift where the check freed pins' : '') + (listed ? ', the list\'s lifted and held, each turn ended as a drag' : '') + (floor ? ', the lifted ones on the floor' : '');
// The sweep's mode (decision 474): its options, stored in each record. A run whose mode differs from
// a set's stored record says so as it starts and as it ends, and writes no record over it unless
// given --force and --new-mode both (a sweep without --shift --listed gives other verdicts).
// `viewer`: the settings KB_VIEWER_SETTINGS put on every viewer address (e.g. freeparts=off), absent
// where there are none (the orchestrator's ruling of 2026-12-03): a record made with a setting never
// writes over one made without, or the other way, unless --force --new-mode.
type Mode = { a: boolean; shift: boolean; listed: boolean; settle: boolean; floor?: true; viewer?: string };
const mode: Mode = { a: aOnly, shift: shiftFirst, listed, settle: settleMoves, ...(floor ? { floor } : {}), ...(process.env.KB_VIEWER_SETTINGS ? { viewer: process.env.KB_VIEWER_SETTINGS } : {}) };
const newMode = args.includes('--new-mode');
// A record's mode: its own, or, for a record from before decision 474, read from its `part`.
// A record from before decision 506 was swept without the settle.
const modeOf = (rec: { mode?: Partial<Mode>; part?: string }): Mode => (rec.mode ? { a: !!rec.mode.a, shift: !!rec.mode.shift, listed: !!rec.mode.listed, settle: rec.mode.settle === true, ...(rec.mode.floor ? { floor: true } : {}), ...(rec.mode.viewer ? { viewer: rec.mode.viewer } : {}) } : { a: (rec.part ?? 'A and B').startsWith('A') && !(rec.part ?? 'A and B').startsWith('A and B'), shift: (rec.part ?? '').includes('Shift'), listed: (rec.part ?? '').includes('lifted and held'), settle: false });
const modeText = (m: Mode) => [m.a ? '--a' : '', m.shift ? '--shift' : '', m.listed ? '--listed' : '', m.settle ? '' : '--no-settle', m.floor ? '--floor' : '', m.viewer ? `KB_VIEWER_SETTINGS=${m.viewer}` : ''].filter(Boolean).join(' ') || 'no options';
// How the set's stored record's mode differs from this run's, or null where it doesn't (or there is none).
const modeDiffers = (set: string): string | null => {
  if (!existsSync(outFile(set))) return null;
  const stored = modeOf(JSON.parse(readFileSync(outFile(set), 'utf-8')));
  return stored.a === mode.a && stored.shift === mode.shift && stored.listed === mode.listed && stored.settle === mode.settle && stored.floor === mode.floor && (stored.viewer ?? '') === (mode.viewer ?? '') ? null : `${set}: MODE DIFFERS: its stored record was swept with ${modeText(stored)}, this run with ${modeText(mode)}`;
};
const only: Set<string> | null = process.env.KB_SWEEP_ONLY ? new Set(JSON.parse(readFileSync(process.env.KB_SWEEP_ONLY, 'utf-8'))) : null;
const outDir = process.env.KB_SWEEP_OUT || (floor ? 'data/viewer-floor' : 'data/viewer');
// A record made with a viewer setting is never kept in data/viewer (the orchestrator's ruling of
// 2026-12-03): such a run must write its records elsewhere (KB_SWEEP_OUT).
if (mode.viewer && resolve(outDir) === resolve('data/viewer')) {
  console.error(`KB_VIEWER_SETTINGS=${mode.viewer} writes no records into data/viewer: give KB_SWEEP_OUT=<dir>`);
  process.exit(1);
}
if (allLifted && !floor) {
  console.error('--all-lifted goes with --floor');
  process.exit(1);
}
if (floor && resolve(outDir) === resolve('data/viewer')) {
  console.error('--floor writes no records into data/viewer');
  process.exit(1);
}
const browserMb = (parts: number | undefined) => (parts ? Math.round(1000 + 0.85 * parts) : 3000);
// The commit a run records, set once by the run that starts the sets (so the records can be
// committed while it goes on).
const commit = process.env.KB_SWEEP_COMMIT || execSync('git rev-parse --short HEAD').toString().trim();
process.env.KB_SWEEP_COMMIT = commit;
const setFile = (set: string) => `data/sets/${set}.json`;
// The viewers a function opened for itself (not part A's kept ones), closed by sweepSet if the
// function fails: a part B viewer left open kept its process from ending (the 42037's function 4,
// whose process then stood idle until the hung-task check found it).
const fnViewers = new Set<Viewer>();
const own = (v: Viewer) => (fnViewers.add(v), v);
const outFile = (set: string) => `${outDir}/${set}.json`;
// A held function (data/holds.json) is swept by what the check found (decision 279): a sweep that
// shows it is what may lift its hold.
const plays = (fn: any, g: any): boolean => g?.result === 'works' && (!floor || (allLifted ? onFloor(fn, g) : alsoOnFloor(fn)));
const worksIn = (set: string): number => {
  const { curated, generated } = JSON.parse(readFileSync(setFile(set), 'utf-8'));
  return (generated?.functions ?? []).filter((g: any, i: number) => plays(curated.functions[i], foundOf(g))).length;
};

const oneAt = args.indexOf('--one');
const quiet = args.includes('--quiet');
// --frames-again (with --one): the frame measure made once more for the functions and the roll of the
// set's record whose worst second is under AGAIN_FPS, part B alone; the better of the two measures
// is kept (see againFrames). Run by the sweep itself after all its sets, one set at a time.
const framesAgain = args.includes('--frames-again');
const QUIET_OVER = 250;
// The functions a set's quiet pass times: those whose msOneCall is QUIET_OVER or more.
const quietFunctions = (set: string): number[] => (existsSync(outFile(set)) ? (JSON.parse(readFileSync(outFile(set), 'utf-8')).functions as any[]).filter((f) => f.msOneCall != null && f.msOneCall >= QUIET_OVER).map((f) => f.function) : []);
if (args[0] === '--judge') {
  // The records judged again (after a change to judge() or to judged.json), with no browser.
  for (const f of readdirSync('data/viewer').filter((f) => /^\d.*\.json$/.test(f))) {
    const rec = JSON.parse(readFileSync(`data/viewer/${f}`, 'utf-8'));
    const data = JSON.parse(readFileSync(setFile(rec.set), 'utf-8'));
    const [fns, generated] = [data.curated.functions, data.generated?.functions ?? []];
    rec.functions = rec.functions.map((line: any) => {
      if (!line.A) return line;
      const { stopsJudged, stopVerdict, byHand, moved, ...rest } = line;
      const base = moved ? { ...rest, verdict: moved.verdict, why: moved.why } : rest;
      if (!base.why) delete base.why;
      const out = judge(`${rec.set} ${line.function}`, fns[line.function - 1], judgedByHand(fns[line.function - 1], base, foundOf(generated[line.function - 1])?.rates, fns));
      // The keys in the order the record had them, new ones after, so that a judgment that changes
      // nothing leaves the record as it was.
      return Object.fromEntries([...Object.keys(line).filter((k) => k in out), ...Object.keys(out).filter((k) => !(k in line))].map((k) => [k, out[k]]));
    });
    writeFileSync(`data/viewer/${f}`, JSON.stringify(rec, null, 2) + '\n');
  }
} else if (args[0] === '--table') {
  // Every function swept, with its control's time for one call of one step (the slowest of its
  // controls and ways) and for a step of the long turn, slowest one call first.
  const counts = partCounts();
  const rows: (string | number | null)[][] = [];
  for (const f of readdirSync('data/viewer').filter((f) => /^\d.*\.json$/.test(f))) {
    const rec = JSON.parse(readFileSync(`data/viewer/${f}`, 'utf-8'));
    for (const line of rec.functions) {
      const slowest = (line.A ?? []).filter((a: any) => a.msOneCall != null).sort((a: any, b: any) => b.msOneCall - a.msOneCall)[0];
      const stop = line.stop ? `${line.stop.control} way ${line.stop.way > 0 ? '+' : '-'}: went ${line.stop.went} of ${line.stop.asked}, ${line.stop.by.join(' ')}` : '';
      rows.push([rec.set, line.function, slowest?.control ?? [...new Set((line.A ?? []).map((a: any) => a.control))].join(' / '), rec.parts ?? counts.get(rec.set) ?? null, line.msOneCall ?? null, line.msPerStep ?? null, line.verdict, line.why ?? '', stop, rec.part ?? 'A and B', rec.commit, rec.load ?? null, line.msOneCallQuiet ?? null, line.msPerStepQuiet ?? null, line.loadQuiet ?? null, line.commitQuiet ?? null]);
    }
  }
  rows.sort((a, b) => Number(b[4] ?? -1) - Number(a[4] ?? -1) || Number(b[5] ?? -1) - Number(a[5] ?? -1));
  const cell = (x: string | number | null) => (x === null ? '' : /[",\n]/.test(String(x)) ? `"${String(x).replace(/"/g, '""')}"` : String(x));
  const head = ['set', 'function', 'control', 'parts', 'msOneCall', 'msPerStep', 'verdict', 'why', 'collision stop', 'part', 'commit', 'load', 'msOneCallQuiet', 'msPerStepQuiet', 'loadQuiet', 'commitQuiet'];
  writeFileSync('data/viewer/table.csv', [head, ...rows].map((r) => r.map(cell).join(',')).join('\n') + '\n');
  console.log(`${rows.length} functions in data/viewer/table.csv`);
} else if (oneAt >= 0) {
  await sweepSet(args[oneAt + 1]);
} else if (quiet) {
  // One set at a time, slowest first, each holding the whole pool.
  const named = args.slice(1).filter((a) => !a.startsWith('--'));
  const sets = (named.length ? named : readdirSync('data/viewer').filter((f) => /^\d.*\.json$/.test(f)).map((f) => f.replace(/\.json$/, '')))
    .filter((s) => quietFunctions(s).length && (force || (JSON.parse(readFileSync(outFile(s), 'utf-8')).functions as any[]).some((f) => quietFunctions(s).includes(f.function) && f.commitQuiet !== commit)));
  const slowest = (s: string) => Math.max(...(JSON.parse(readFileSync(outFile(s), 'utf-8')).functions as any[]).map((f) => f.msOneCall ?? 0));
  sets.sort((a, b) => slowest(b) - slowest(a));
  console.log(`${sets.length} sets, ${sets.reduce((n, s) => n + quietFunctions(s).length, 0)} functions, for the quiet pass`);
  for (const set of sets) {
    const started = Date.now();
    const code = await new Promise<number>((done) => {
      const child = spawn('npx', ['tsx', 'scripts/check-pool.ts', 'run', '--mb', '16000', '--meant', '--what', `quiet pass ${set}`, '--', 'npx', 'tsx', 'scripts/drags/sweep.ts', base, '--one', set, '--a', '--quiet'], { stdio: ['ignore', 'inherit', 'inherit'] });
      child.on('close', (c) => done(c ?? 1));
    });
    console.log(`${set}: ${code === 0 ? 'done' : `failed (${code})`} in ${Math.round((Date.now() - started) / 1000)} s`);
  }
} else {
  const named = args.slice(1).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--jobs');
  const jobsAt = args.indexOf('--jobs');
  // How many sets at a time: 3 unless --jobs says (decision 389's step 9). More finish sooner where
  // the machine has room, but each browser's times and waits then share it.
  const jobs = Math.max(1, jobsAt >= 0 ? Number(args[jobsAt + 1]) : 3);
  const all = readdirSync('data/sets').filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, ''));
  // A set named must be swept or said not to be (20 December 2026: three names with no record in
  // data/sets, train layouts', were left out, the run said "0 sets to sweep" and ended well).
  const unknown = named.filter((s) => !all.includes(s));
  if (unknown.length) {
    console.error(`no set's record for ${unknown.join(', ')} in data/sets: nothing swept`);
    process.exit(1);
  }
  const nothing = named.filter((s) => worksIn(s) === 0);
  for (const s of nothing) console.error(`${s}: NOT SWEPT: no function that the check found to work${floor ? ' and that is played on the floor' : ''}`);
  if (nothing.length) process.exitCode = 1;
  const counts = partCounts();
  // Sets named go in the order named; else the slowest first (decision 389's step 9), as the check
  // orders its sets: the time of each set's last sweep, from its record, and a set never swept
  // before those, the largest first. Smallest first, the 8110 (2.2 hours alone) started last and
  // ran on by itself for hours after the rest.
  // --then-all: the sets named first, in that order, then every other, as with none named.
  const thenAll = args.includes('--then-all');
  const sweptFor = (set: string): number => {
    try {
      return JSON.parse(readFileSync(outFile(set), 'utf-8')).seconds ?? Infinity;
    } catch {
      return Infinity;
    }
  };
  const slowestFirst = (a: string, b: string) => sweptFor(b) - sweptFor(a) || (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || a.localeCompare(b);
  const sets = (named.length ? [...named, ...(thenAll ? all.filter((s) => !named.includes(s)).sort(slowestFirst) : [])] : all.sort(slowestFirst))
    .filter((s) => worksIn(s) > 0)
    .filter((s) => !only || [...only].some((o) => o.startsWith(`${s} `)))
    .filter((s) => {
      if (force || !existsSync(outFile(s))) return true;
      const rec = JSON.parse(readFileSync(outFile(s), 'utf-8'));
      return rec.commit !== commit || (rec.part ?? 'A and B') !== part;
    });
  for (const s of named) if (!sets.includes(s) && !nothing.includes(s)) console.log(`${s}: not swept again: ${only ? 'not in KB_SWEEP_ONLY, or ' : ''}its record is of this commit (--force sweeps it)`);
  console.log(`${sets.length} sets to sweep, ${jobs} at a time`);
  for (const set of sets) {
    const differs = modeDiffers(set);
    if (differs) console.log(`${differs}; ${force && newMode ? 'its record will be written over (--force --new-mode)' : 'its record will not be written over (that takes --force --new-mode)'}`);
  }
  const queue = [...sets];
  const modeArgs = [...(aOnly ? ['--a'] : []), ...(shiftFirst ? ['--shift'] : []), ...(listed ? ['--listed'] : []), ...(force ? ['--force'] : []), ...(newMode ? ['--new-mode'] : []), ...(pulled ? [] : ['--no-pull']), ...(settleMoves ? [] : ['--no-settle']), ...(floor ? ['--floor'] : []), ...(allLifted ? ['--all-lifted'] : [])];
  await Promise.all(Array.from({ length: jobs }, async () => {
    for (let set = queue.shift(); set; set = queue.shift()) {
      const started = Date.now();
      const code = await new Promise<number>((done) => {
        const child = spawn('npx', ['tsx', 'scripts/check-pool.ts', 'run', '--mb', String(browserMb(counts.get(set))), '--what', `sweep ${set}`, '--', 'npx', 'tsx', 'scripts/drags/sweep.ts', base, '--one', set, ...modeArgs], { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, KB_SWEEP_PAGES: String(jobs) } });
        child.on('close', (c) => done(c ?? 1));
      });
      console.log(`${set}: ${code === 0 ? 'done' : `failed (${code})`} in ${Math.round((Date.now() - started) / 1000)} s`);
    }
  }));
  // The frame measure once more, alone (one set at a time, after all the sets): each function and
  // roll whose worst second came out under AGAIN_FPS (see againFrames).
  const again = aOnly || floor ? [] : sets.filter(framesDue);
  if (again.length) console.log(`${again.length} sets with frames to measure again, one at a time`);
  for (const set of again) {
    const started = Date.now();
    const code = await new Promise<number>((done) => {
      const child = spawn('npx', ['tsx', 'scripts/check-pool.ts', 'run', '--mb', String(browserMb(counts.get(set))), '--what', `sweep ${set} frames again`, '--', 'npx', 'tsx', 'scripts/drags/sweep.ts', base, '--one', set, '--frames-again', ...modeArgs], { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, KB_SWEEP_PAGES: '1' } });
      child.on('close', (c) => done(c ?? 1));
    });
    console.log(`${set} frames again: ${code === 0 ? 'done' : `failed (${code})`} in ${Math.round((Date.now() - started) / 1000)} s`);
  }
}

async function sweepSet(set: string) {
  const data = JSON.parse(readFileSync(setFile(set), 'utf-8'));
  const model: string = data.curated.model;
  // `load`: the machine's load average when the set's timing starts (decision 261): the times
  // hold as ratios on a loaded machine, not as times.
  if (framesAgain) return againFrames(set, data, model);
  if (floor && !worksIn(set)) return console.log(`${set}: nothing of it is played on the floor`);
  const out: { set: string; commit: string; date: string; load: number; part: string; mode: Mode; stalls: string; parts: number | null; seconds: number; functions: unknown[]; roll?: unknown } = { set, commit, date: new Date().toISOString(), load: Math.round(loadavg()[0] * 10) / 10, part, mode, stalls: STALLS_NOT_JUDGED, parts: partCounts().get(set) ?? null, seconds: 0, functions: [] };
  const differs = quiet ? null : modeDiffers(set);
  if (differs) console.log(`${differs}: the verdicts below are this mode's, not the record's`);
  // Part A alone: one viewer per model file, kept open between functions (see --a).
  const viewers = new Map<string, Viewer>();
  // Keyed by the file and its settings (a lifted model is opened lifted).
  const viewerFor = async (file: string, settings = '') => {
    const key = `${file}?${settings}`;
    let v = viewers.get(key);
    // A viewer whose mechanism was worked out afresh (a ring shifted at a drag's end) can't be set
    // back: it is opened afresh.
    if (v && (await v.page.evaluate(() => { const k = (window as any).kinebrick; const home = (window as any).sweepHome; return k.mech !== home.mech || k.kin !== home.kin; }).catch(() => true))) {
      await v.close().catch(() => {});
      viewers.delete(key);
      v = undefined;
    }
    if (!v) {
      v = await open(file, settings);
      await collisionsReady(v);
      await v.page.evaluate(() => {
        const k = (window as any).kinebrick;
        (window as any).sweepHome = { snap: k.kin.snapshot(), mech: k.mech, kin: k.kin, scrub: k.kin.scrub };
      });
      viewers.set(key, v);
    } else {
      await v.page.evaluate(() => {
        const k = (window as any).kinebrick;
        k.kin.restore((window as any).sweepHome.snap);
        k.kin.frozen = new Set(); // what a function before froze (see hold)
      });
      await v.stops();
    }
    return v;
  };
  const late: Heard[] = []; // what went wrong on a kept page that was closed during the function
  // Why the viewer's state can't be set back after a function, or null.
  const untrusted = async (file: string, settings = ''): Promise<string | null> => {
    const key = `${file}?${settings}`;
    const v = viewers.get(key);
    if (!v) return null;
    const why = await v.page.evaluate(() => {
      const k = (window as any).kinebrick;
      const home = (window as any).sweepHome;
      if (k.mech !== home.mech) return 'the mechanism was rebuilt (a ring shifted)';
      if (k.kin !== home.kin) return 'the kinematics was made anew';
      if (k.kin.scrub !== home.scrub) return `the tyres' scrub was raised (${home.scrub} to ${k.kin.scrub})`;
      return null;
    }).catch((e) => `the page failed: ${String(e).slice(0, 100)}`);
    if (why) {
      late.push(...(await v.takeErrors().catch(() => [])));
      await v.close();
      viewers.delete(key);
    }
    return why;
  };
  const wasSwept = existsSync(outFile(set)) ? JSON.parse(readFileSync(outFile(set), 'utf-8')) : null; // the record that this run writes over
  const started = Date.now();
  // A model that the viewer can't open: every working function recorded so, and the sweep goes on.
  // (Asked only once a function's sweep fails, since a load costs as much as a function.)
  const fails = new Map<string, string | null>();
  const onlyQuiet = quiet ? new Set(quietFunctions(set)) : null;
  for (const [i, listedFn] of (data.curated.functions as any[]).entries()) {
    const stored = data.generated.functions[i];
    const g = foundOf(stored);
    if (!plays(listedFn, g)) continue;
    const fn = floor ? floorRow(listedFn) : listedFn;
    if (onlyQuiet && !onlyQuiet.has(i + 1)) continue;
    if (only && !only.has(`${set} ${i + 1}`)) continue;
    const fnStarted = Date.now();
    progress(`${set} fn${i + 1}`);
    let line: Record<string, any>;
    const file: string = fn.model ?? model;
    try {
      if (fails.get(file)) throw new Error('known');
      line = fn.springBack ? await sweepSpring(file, fn, g, `${set} ${i + 1}`) : fn.hangs?.length ? await sweepHangs(file, fn, `${set} ${i + 1}`) : rigidRow(fn) ? await sweepRigid(file, fn, `${set} ${i + 1}`) : judge(`${set} ${i + 1}`, fn, judgedByHand(fn, await sweepFunction(file, fn, g, aOnly ? (f) => viewerFor(f, listed && fn.lifted ? 'lifted=1' : '') : null, `${set} ${i + 1}`), g.rates, data.curated.functions));
      if (aOnly) {
        const why = await untrusted(file, listed && fn.lifted ? 'lifted=1' : '');
        if (why) line.reopened = why;
      }
    } catch (e) {
      for (const viewer of fnViewers) await viewer.close().catch(() => {});
      for (const [key, viewer] of [...viewers].filter(([key]) => key.startsWith(`${file}?`))) {
        late.push(...(await viewer.takeErrors().catch(() => [])));
        await viewer.close().catch(() => {});
        viewers.delete(key);
      }
      if (!fails.has(file)) fails.set(file, await opens(file));
      const fail = fails.get(file);
      line = fail ? { verdict: 'does not open', why: fail } : { verdict: 'not shown', why: `the sweep failed: ${String(e).slice(0, 200)}` };
    }
    // What went wrong on its pages, the kept one's and those of its own, which are closed by now.
    const errors: Heard[] = [...[...fnViewers].flatMap((viewer) => viewer.errors), ...late.splice(0)];
    for (const viewer of viewers.values()) errors.push(...(await viewer.takeErrors().catch(() => [])));
    fnViewers.clear();
    const thrown = thrownIn(errors);
    if (errors.length) line = { ...line, errors: [...new Map(errors.map((e) => [JSON.stringify({ ...e, times: 0 }), e])).values()] };
    if (thrown.length) line = { ...line, ...(line.verdict === 'shown' ? { verdict: 'not shown' } : {}), why: [line.why, ...thrown].filter(Boolean).join('; ') };
    // A chain, track or belt that came apart under the hand: the function is not shown by it, whatever else moved.
    const torn = loopWords((Array.isArray(line.B) ? line.B : []).flatMap((b: { loops?: LoopMoved[]; loopsAgain?: LoopMoved[] }) => [...(b.loops ?? []), ...(b.loopsAgain ?? [])]));
    if (torn.length) line = { ...line, ...(line.verdict === 'shown' ? { verdict: 'not shown' } : {}), why: [line.why, ...torn].filter(Boolean).join('; ') };
    const record: Record<string, any> = { function: i + 1, does: fn.does, ...(stored?.hold ? { held: { result: stored.result, reason: stored.hold.reason } } : {}), ...line, seconds: Math.round((Date.now() - fnStarted) / 1000) };
    out.functions.push(record);
    console.log(`${set} fn${i + 1}: ${record.verdict}${record.why ? ` (${record.why})` : ''}; ${(line.msOneCall as number | undefined) ?? '-'} ms one call, ${(line.msPerStep as number | undefined) ?? '-'} ms a step${line.time ? `; s: ${Object.entries(line.time as Record<string, number>).map(([k, n]) => `${k} ${n}`).join(', ')}` : ''}`);
    const pulls = pullLines(set, { functions: [record as { function: number }] }, wasSwept);
    for (const kind of Object.keys(PULL_TITLES) as (keyof PullLines)[]) for (const one of pulls[kind]) console.log(`${one} (a report only)`);
    const [fps, letGo] = [line.fps as FrameFigures | undefined, line.letGo as LetGoFigures | undefined];
    if (letGo) console.log(`${set} fn${i + 1}: worst second ${fps?.worst ?? '-'}, longest gap ${fps?.longestMs ?? '-'} ms; let go (not counted): worst second ${letGo.worst ?? '-'}, longest gap ${letGo.longestMs} ms, ${letGo.ms} ms in all${letGo.limited ? `, ${letGo.limited} let-gos cut off by the next stroke or the end of the wait (the page may have been idle: no sign of slow work)` : ''}; load ${fps?.load ?? '-'}`);
  }
  for (const v of viewers.values()) await v.close();
  // The roll (see rollMeasure), for a whole sweep of the set: not with --a or the quiet pass, and with KB_SWEEP_ONLY
  // only where that names it ("<set> roll").
  if (!aOnly && !quiet && !floor && (!only || only.has(`${set} roll`))) {
    progress(`${set} roll`);
    out.roll = await rollMeasure(model, set).catch((e) => ({ error: String(e).slice(0, 200) }));
    for (const viewer of fnViewers) await viewer.close().catch(() => {});
    fnViewers.clear();
    const r = out.roll as Record<string, any> | null;
    console.log(`${set} roll: ${!r ? 'stands on no wheels or tracks' : r.error ? `failed (${r.error})` : `p${r.part}, moved ${r.moved} LDU, ${r.median} frames a second (worst second ${r.worst}), press ${r.pressMs} ms`}`);
  }
  if (quiet) {
    // The quiet times beside part A's, in the record as it is.
    const rec = JSON.parse(readFileSync(outFile(set), 'utf-8'));
    for (const q of out.functions as any[]) {
      const f = rec.functions.find((x: any) => x.function === q.function);
      if (f) Object.assign(f, { msOneCallQuiet: q.msOneCall ?? null, msPerStepQuiet: q.msPerStep ?? null, loadQuiet: out.load, commitQuiet: commit, ...(q.verdict !== f.verdict ? { verdictQuiet: q.verdict } : {}) });
    }
    writeFileSync(outFile(set), JSON.stringify(rec, null, 2) + '\n');
    return;
  }
  out.seconds = Math.round((Date.now() - started) / 1000);
  if (differs) {
    console.log(`${differs}; ${force && newMode ? 'its record written over (--force --new-mode)' : 'its record NOT written over (that takes --force --new-mode)'}`);
    if (!(force && newMode)) return;
  }
  mkdirSync(outDir, { recursive: true });
  writeFileSync(outFile(set), JSON.stringify(out, null, 2) + '\n');
}

// The roll (the orchestrator's ruling of 2026-12-10): a model that stands on its tyres or tracks,
// pushed along the ground by its body as a visitor rolls it, ROLL_PX pixels in ROLL_MS, one pointer
// move a frame, with no wait for the viewer between moves (as Erik rolled the 42129, at 3 frames a
// second or less); then as long as the viewer takes to catch up with the pointer, ROLL_CATCH_MS at
// most. No listed function takes this path. The part grabbed: the part nearest the middle of the
// screen, as the model opens, of the body it stands on (the ground body, decision 717, where it has
// one and a press on it pushes; else its frame), found by rings of hover tests round the middle; pushed the way its first
// tyre on the ground rolls (forward, at right angles to its axle), as drawn on the screen there.
// The frame figures (see FrameFigures) with the part, its name, the way, how far the part went (LDU),
// whether the viewer caught up, and the time. Null for a model with no tyre on the ground.
async function rollMeasure(file: string, set: string): Promise<Record<string, unknown> | null> {
  const v = own(await open(file));
  try {
    return await rollSeen(v, set, () => rollOn(v));
  } finally {
    await v.close();
    fnViewers.delete(v);
  }
}
async function rollOn(v: Viewer): Promise<Record<string, unknown> | null> {
  await collisionsReady(v);
  // As a string: a function here would be given esbuild's __name, which the page lacks.
  const grab = (await v.page.evaluate(`(() => {
    const k = window.kinebrick;
    const kin = k.kin;
    if (!kin.contactTreads.length || kin.frameFixed()) return null;
    const ground = kin.groundBody();
    // Not a ground body that a press turns (it hangs on a joint the viewer turns like a knob, see
    // takePart in interaction.ts): an excavator's or crane's undercarriage on its turntable, whose
    // press turned the turntable, and the roll's straight stroke moved nothing (the 8270, 8851,
    // 42006, 42121, 8837 and 42081, decision 740's trace). The frame's part is taken there.
    const turned = ground > 0 && kin.parentLink(ground) !== null && kin.turnsLikeAKnob(ground);
    const bodies = new Set(ground > 0 && !turned ? [ground] : kin.frames);
    const canvas = k.setup.renderer.domElement;
    const r = canvas.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const camera = k.setup.camera;
    const toScreen = (p) => { const v = p.clone().applyMatrix4(k.setup.ldrawSpace.matrixWorld).project(camera); return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height]; };
    for (let ring = 0; ring <= 80; ring++) for (let n = 0; n < Math.max(1, ring * 8); n++) {
      const a = (2 * Math.PI * n) / Math.max(1, ring * 8);
      const x = cx + ring * 4 * Math.cos(a), y = cy + ring * 4 * Math.sin(a);
      canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, pointerId: 1, bubbles: true, pointerType: 'mouse', isPrimary: true }));
      const p = k.setup.appearance.hoveredPart;
      if (p === null || p === undefined || p < 0 || !bodies.has(k.mech.bodyOf[p])) continue;
      const tread = k.mech.treads[kin.contactTreads[0]];
      const axis = tread.axis.clone().transformDirection(kin.poses[tread.body]);
      const forward = camera.position.clone().set(0, 1, 0).cross(axis).normalize();
      const at = camera.position.clone().setFromMatrixPosition(k.matrices()[p]);
      const [x0, y0] = toScreen(at);
      const [x1, y1] = toScreen(at.clone().addScaledVector(forward, 20));
      const len = Math.hypot(x1 - x0, y1 - y0);
      if (len < 1e-6) return { part: p, name: k.parts[p].name, x, y, dir: null };
      return { part: p, name: k.parts[p].name, x, y, dir: [(x1 - x0) / len, (y1 - y0) / len] };
    }
    return { part: -1 };
  })()`)) as { part: number; name?: string; x?: number; y?: number; dir?: [number, number] | null } | null;
  if (!grab) return null;
  if (grab.part < 0) return { error: 'no part of the body it stands on is under the middle of the screen' };
  if (!grab.dir) return { part: grab.part, name: grab.name, error: 'the way it rolls is end-on to the camera' };
  const [x, y] = [grab.x!, grab.y!];
  const [dx, dy] = grab.dir;
  const before = await v.where([grab.part]);
  await v.page.mouse.move(x, y);
  await v.takeFrames();
  await v.framesOpen();
  const t0 = Date.now();
  await v.page.mouse.down();
  const frameMs = 1000 / 60;
  const moves = Math.round(ROLL_MS / frameMs);
  for (let i = 1; i <= moves; i++) {
    await v.page.mouse.move(x + (ROLL_PX * dx * i) / moves, y + (ROLL_PX * dy * i) / moves);
    await v.page.waitForTimeout(frameMs);
  }
  let caughtUp = false;
  const until = Date.now() + ROLL_CATCH_MS;
  while (Date.now() < until && !(caughtUp = !(await v.page.evaluate(() => (window as any).kinebrick.interaction.dragBusy())))) await v.page.waitForTimeout(SETTLE_POLL);
  await v.framesClose();
  const ms = Date.now() - t0;
  const now = await v.where([grab.part]); // before the let-go, from which on the springs settle
  await v.page.mouse.up();
  const moved = round(Math.hypot(now[0][12] - before[0][12], now[0][13] - before[0][13], now[0][14] - before[0][14]));
  const fps = frameFigures(await v.takeFrames(), v.calibMs);
  return { part: grab.part, name: grab.name, way: [round(dx), round(dy)], ...fps, moved, caughtUp, ms };
}

// The frame measure once more (--frames-again), for the set's record as stored: each function whose
// worst second is under AGAIN_FPS, by its part B alone, and the roll. Load only slows a frame, so the
// better of the two is kept as `fps` (or `roll`), the first as `fpsFirst` (`rollFirst`) and the
// second as `fpsAgain` (`rollAgain`). Nothing else in the record changes.
async function againFrames(set: string, data: any, model: string) {
  if (!existsSync(outFile(set))) return;
  const rec = JSON.parse(readFileSync(outFile(set), 'utf-8'));
  for (const f of rec.functions as any[]) {
    if (!f.fps || f.fps.worst >= AGAIN_FPS || f.fpsAgain !== undefined) continue;
    const i = f.function - 1;
    const fn = data.curated.functions[i];
    const g = foundOf(data.generated.functions[i]);
    progress(`${set} fn${f.function} frames again`);
    let again: FrameFigures | null = null;
    const loops: LoopMoved[] = [];
    try {
      const swept = await sweepFunction(fn.model ?? model, fn, g, null, `${set} ${f.function}`);
      again = (swept.fps as FrameFigures | undefined) ?? null;
      for (const b of (Array.isArray(swept.B) ? swept.B : []) as { loops?: LoopMoved[]; loopsAgain?: LoopMoved[] }[]) loops.push(...(b.loops ?? []), ...(b.loopsAgain ?? []));
    } catch (e) {
      console.log(`${set} fn${f.function}: the frames again failed: ${String(e).slice(0, 200)}`);
    }
    for (const viewer of fnViewers) await viewer.close().catch(() => {});
    // What its strokes met this time is told beside the first time's, and the verdict stays as it was.
    const errors = [...fnViewers].flatMap((viewer) => viewer.errors);
    if (errors.length) f.errorsAgain = errors;
    if (loops.length) f.loopsAgain = loops;
    fnViewers.clear();
    f.fpsFirst = f.fps;
    f.fpsAgain = again;
    f.fps = betterFigures(f.fps, again);
    console.log(`${set} fn${f.function}: worst second ${f.fpsFirst.worst}, again ${again?.worst ?? '-'}`);
  }
  if (rec.roll && typeof rec.roll.worst === 'number' && rec.roll.worst < AGAIN_FPS && rec.rollAgain === undefined) {
    progress(`${set} roll again`);
    const again = await rollMeasure(model, set).catch((e) => ({ error: String(e).slice(0, 200) })) as Record<string, any> | null;
    rec.rollFirst = rec.roll;
    rec.rollAgain = again;
    if (again && typeof again.worst === 'number' && again.worst > rec.roll.worst) rec.roll = again;
    console.log(`${set} roll: worst second ${rec.rollFirst.worst}, again ${again?.worst ?? '-'}`);
  }
  writeFileSync(outFile(set), JSON.stringify(rec, null, 2) + '\n');
}

// Whether a set's stored record has a function or a roll whose frames are to be measured again.
function framesDue(set: string): boolean {
  if (!existsSync(outFile(set))) return false;
  const rec = JSON.parse(readFileSync(outFile(set), 'utf-8'));
  return (rec.functions as any[]).some((f) => f.fps && f.fps.worst < AGAIN_FPS && f.fpsAgain === undefined) || (rec.roll && typeof rec.roll.worst === 'number' && rec.roll.worst < AGAIN_FPS && rec.rollAgain === undefined);
}

// One function, A and B. `fn` is the list's entry, `g` the check's record of it.
// With `viewerFor`, part A alone, on a viewer kept open for the set (see --a).
// A rigid row (as the check has it, see rigidRow in scripts/check-functions.ts): a function whose
// mechanisms are all "rigid…", with parts that stay and no control. It has no control to turn, so no
// part A and no stop to judge: it is judged by hand as the check judges it. Each part in its `stays`
// is reached, pressed and pushed four ways along the screen (right, left, down, up: both ways along
// each), RIGID_STROKE pixels, the model opened afresh for the row; shown if none moves MOVED LDU or
// more against what it is measured against (a turn in place not counted, as in the check), else not
// shown, naming each part that moved and how far, or could not be seen; a stroke that went on play
// is noted and not counted while under PLAY_CAP LDU, and counted from it. Its line has `rigid: true`,
// its strokes in B, and no frame measure: nothing is meant to move. (RIGID_STROKE and rigidRow are
// with refOf, above: the sweep's top level uses them.)
// A spring row (the list's springBack; decision 755, stage 1): the viewer's own spring row played,
// the Springs option on (interaction.startSpring: each control pushed until its shock absorbers have
// gone half their travel or met their end, let go, and settled by the springs), one round, then
// stopped. Shown where each shock absorber in `moves` was pushed as far as the check found (its
// record's `springs` share, less SPRING_SLACK), or half its travel, every spring is at rest, and
// every part is back within SPRING_BACK LDU of where it stood; else not shown, with why.
async function sweepSpring(file: string, fn: any, g: any, fnKey: string): Promise<Record<string, any>> {
  progress(`${fnKey} spring`);
  const v = own(await open(file, 'lifted=1'));
  const controls = [fn.control].flat().map((ref: string) => refOf(ref).part);
  const shocks = (fn.moves as string[]).map((ref) => ({ ref, part: refOf(ref).part }));
  const t0 = Date.now();
  // As a string: the page lacks esbuild's __name.
  const out = await v.page.evaluate(`(async () => {
    const controls = ${JSON.stringify(controls)}, shocks = ${JSON.stringify(shocks.map((s) => s.part))}, ms = ${SPRING_ROUND_MS};
    const k = window.kinebrick;
    const place = () => k.parts.map((p, i) => { const m = k.kin.poses[k.mech.bodyOf[i]].clone().multiply(p.matrix); return [m.elements[12], m.elements[13], m.elements[14]]; });
    const before = place();
    const why = k.interaction.startSpring(controls, shocks, true);
    if (why) return { why };
    const until = performance.now() + ms;
    while (performance.now() < until) {
      await new Promise((r) => setTimeout(r, 100));
      const a = k.interaction.springAccount();
      if (a && a.rounds >= 1) break;
    }
    k.interaction.stopMotor();
    const a = k.interaction.springAccount();
    const after = place();
    let back = 0;
    after.forEach((x, i) => (back = Math.max(back, Math.hypot(x[0] - before[i][0], x[1] - before[i][1], x[2] - before[i][2]))));
    return { account: a, back, atRest: k.kin.springTargets(1 / 30).length === 0 };
  })()`);
  await v.close();
  const seconds = Math.round((Date.now() - t0) / 1000);
  if ((out as any).why) return { verdict: 'not shown', why: `a spring row: ${(out as any).why}`, spring: true, seconds };
  const { account, back, atRest } = out as { account: any; back: number; atRest: boolean };
  const said: string[] = [];
  if (!account || account.rounds < 1) said.push(`the row did not go round once in ${SPRING_ROUND_MS / 1000} s`);
  shocks.forEach((sh, k) => {
    const most = account?.shocks?.[k]?.most ?? 0;
    const want = Math.min(0.5, (g?.springs?.[sh.ref] ?? 0.5) - SPRING_SLACK);
    if (most < want - 1e-6) said.push(`${sh.ref} was pushed ${Math.round(most * 100)}% of its travel, where the check pushed it ${Math.round((g?.springs?.[sh.ref] ?? 0) * 100)}%`);
  });
  if (!atRest) said.push('not every spring was at rest');
  if (back > SPRING_BACK) said.push(`a part was left ${Math.round(back * 100) / 100} LDU from where it stood`);
  return { verdict: said.length ? 'not shown' : 'shown', ...(said.length ? { why: `a spring row: ${said.join('; ')}` } : {}), spring: { shocks: (account?.shocks ?? []).map((x: any) => Math.round(x.most * 100) / 100), back: Math.round(back * 100) / 100, rounds: account?.rounds ?? 0, settled: account?.settled ?? 0 }, seconds };
}

// A hangs row (the list's `hangs`; decision 755, stage 2): the viewer with its Weight option on, its
// control kept turning as Play does, one way until what carries the hanging parts has turned
// HANGS_CARRIED degrees and as long again, or the time is up, then the other way as long. Ten times a
// second, each hanging part's tilt from where it hung as loaded (the settled place). Shown where
// what carries them turned HANGS_CARRIED, no part tilted over HANGS_TILT, and they came to rest once
// the control stopped; else not shown, with why.
async function sweepHangs(file: string, fn: any, fnKey: string): Promise<Record<string, any>> {
  progress(`${fnKey} hangs`);
  const v = own(await open(file, `option=weight&rpm=${HANGS_RPM}${listed && fn.lifted ? '&lifted=1' : ''}`));
  await collisionsReady(v);
  const control = refOf([fn.control].flat()[0]).part;
  const hanging = (fn.hangs as string[]).map((ref) => refOf(ref).part);
  const t0 = Date.now();
  // As a string: the page lacks esbuild's __name.
  const out = await v.page.evaluate(`(async () => {
    const control = ${control}, hanging = ${JSON.stringify(hanging)}, wayMs = ${HANGS_WAY_MS}, enough = ${HANGS_CARRIED};
    const k = window.kinebrick;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const rest = async () => { const until = performance.now() + 10000; while (!k.interaction.hanging() && performance.now() < until) await wait(50); return k.interaction.hanging(); };
    if (!k.kin.weights.size) return { why: 'nothing weighs in the page' };
    await rest();
    const body = (p) => k.mech.bodyOf[p];
    const up = (b) => { const e = k.kin.poses[b].elements; return [e[1], e[5], e[9]]; };
    const between = (a, b) => (Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180) / Math.PI;
    const group = k.kin.weightBodies();
    const carriers = [...new Set([...group].map((b) => k.kin.parentLink(b)?.parent).filter((b) => b !== undefined && !group.has(b)))];
    const hung = new Map(hanging.map((p) => [body(p), up(body(p))]));
    const stood = carriers.map((b) => k.kin.poses[b].clone());
    const turnOf = (b, was) => { const e = was.clone().invert().premultiply(k.kin.poses[b]).elements; return (Math.acos(Math.max(-1, Math.min(1, (e[0] + e[5] + e[10] - 1) / 2))) * 180) / Math.PI; };
    let tilt = 0, carried = 0;
    const look = () => { for (const [b, was] of hung) tilt = Math.max(tilt, between(was, up(b))); carriers.forEach((b, i) => (carried = Math.max(carried, turnOf(b, stood[i])))); };
    const from = k.interaction.weighStats();
    const why = k.interaction.startMotor(control, k.setup.camera.position, false);
    if (why && !k.interaction.motorRunning()) return { why };
    const ways = [];
    for (let way = 0; way < 2; way++) {
      const begun = performance.now();
      let reached = 0;
      const most = way === 0 ? wayMs : ways[0];
      while (performance.now() - begun < most && k.interaction.motorRunning()) {
        await wait(100);
        look();
        if (way === 0 && !reached && carried >= enough) reached = performance.now() - begun;
        if (reached && performance.now() - begun > 2 * reached) break;
      }
      ways.push(performance.now() - begun);
      if (way === 0 && k.interaction.motorRunning()) k.interaction.reverseMotor();
    }
    k.interaction.stopMotor();
    const atRest = await rest();
    look();
    const to = k.interaction.weighStats();
    return { tilt, carried, atRest, steps: to.steps - from.steps, frames: to.frames - from.frames, most: to.most };
  })()`);
  await v.close();
  const seconds = Math.round((Date.now() - t0) / 1000);
  if ((out as any).why) return { verdict: 'not shown', why: `a hangs row: ${(out as any).why}`, hangs: true, seconds };
  const { tilt, carried, atRest, steps, frames, most } = out as { tilt: number; carried: number; atRest: boolean; steps: number; frames: number; most: number };
  const round = (x: number) => Math.round(x * 100) / 100;
  const said: string[] = [];
  if (carried < HANGS_CARRIED) said.push(`what carries the hanging parts turned only ${round(carried)} degrees`);
  if (tilt > HANGS_TILT) said.push(`a hanging part tilted ${round(tilt)} degrees`);
  if (!atRest) said.push('the hanging parts did not come to rest');
  return { verdict: said.length ? 'not shown' : 'shown', ...(said.length ? { why: `a hangs row: ${said.join('; ')}` } : {}), hangs: { tilt: round(tilt), carried: round(carried), steps, frames, mostMs: round(most) }, seconds };
}

async function sweepRigid(file: string, fn: any, fnKey: string): Promise<Record<string, any>> {
  const time: Record<string, number> = { open: 0, collisions: 0, reach: 0, B: 0 };
  const timed = async <T>(key: string, job: Promise<T>): Promise<T> => {
    const t0 = Date.now();
    try { return await job; } finally { time[key] += (Date.now() - t0) / 1000; }
  };
  const v = own(await timed('open', open(file, listed && fn.lifted ? 'lifted=1' : '')));
  await timed('collisions', collisionsReady(v));
  v.moveSettle = settleMoves ? MOVE_SETTLE_MS : null;
  const B: { part: string; seen: boolean; closeView?: CloseView; strokes: { dx: number; dy: number; ldu: number; onPlay?: number }[] }[] = [];
  const said: string[] = [];
  const played: string[] = [];
  const onPlayNow = () => v.page.evaluate(() => ((window as any).kinebrick.kin.onPlay as number) ?? 0);
  for (const s of (fn.stays as string[]).map(refOf)) {
    progress(`${fnKey} rigid ${s.ref}`);
    const parts = [s.part, ...(s.against >= 0 ? [s.against] : [])];
    const seen = (await timed('reach', v.reach(s.part, true))) >= 0;
    const strokes: { dx: number; dy: number; ldu: number; onPlay?: number }[] = [];
    if (seen) {
      const tB = Date.now();
      for (const [dx, dy] of [[RIGID_STROKE, 0], [-RIGID_STROKE, 0], [0, RIGID_STROKE], [0, -RIGID_STROKE]]) {
        if (!(await v.aim(s.part))) continue;
        const before = await v.where(parts);
        const play = await onPlayNow();
        await v.press();
        await v.push(dx, dy);
        const [r] = await v.moved(parts, before, s.against);
        const onPlay = (await onPlayNow()) - play;
        strokes.push({ dx, dy, ldu: round(r.ldu), ...(onPlay > 1e-9 ? { onPlay: Math.round(onPlay * 10000) / 10000 } : {}) });
      }
      time.B += (Date.now() - tB) / 1000;
    }
    B.push({ part: s.ref, seen, ...(v.closeView ? { closeView: v.closeView } : {}), ...(!seen && v.closeRanOut ? { closeRanOut: v.closeRanOut } : {}), strokes });
    // A stroke that went on play (the hand's last resort, Kinematics.loopPlay: a loop's clearance)
    // is not counted, as the check's push takes exact motion only: the 852's skids, locked by braces
    // pinned 1.1 LDU off as built, went 0.7 to 1.2 LDU so and no further. Play is a clearance,
    // not a way to move: PLAY_CAP LDU or more on play counts as a motion by hand (decision 732).
    const most = Math.max(0, ...strokes.filter((x) => !x.onPlay).map((x) => x.ldu));
    const onPlayMost = Math.max(0, ...strokes.filter((x) => x.onPlay).map((x) => x.ldu));
    if (!seen || !strokes.length) said.push(`${s.ref} could not be seen`);
    else if (most >= MOVED) said.push(`${s.ref} moved ${most} LDU by hand`);
    else if (onPlayMost >= PLAY_CAP) said.push(`${s.ref} moved ${onPlayMost} LDU by hand on play`);
    if (onPlayMost >= MOVED && onPlayMost < PLAY_CAP) played.push(`${s.ref} ${onPlayMost} LDU`);
  }
  await v.close();
  for (const k of Object.keys(time)) time[k] = Math.round(time[k]);
  const notes = [...(said.length ? [`a rigid row: ${said.join('; ')}`] : []), ...(played.length ? [`moved on play only, not counted: ${played.join('; ')}`] : [])];
  return { verdict: said.length ? 'not shown' : 'shown', ...(notes.length ? { why: notes.join('; ') } : {}), rigid: true, B, time };
}

async function sweepFunction(file: string, fn: any, g: any, viewerFor: ((file: string) => Promise<Viewer>) | null = null, fnKey = ''): Promise<Record<string, any>> {
  const controls: string[] = [fn.control].flat();
  const moves = (fn.moves ?? []).map(refOf);
  const stays = (fn.stays ?? []).map(refOf);
  const limits: string[] = [];
  const noNumber = new Set<string>(); // the parts whose place was no number in any reading, of A or of B
  // Whether a first step went under 0.9 of its figure in the set's list, and no catch's ring shifted: the model is
  // then not set up as the function asks, whatever its parts do after (the check's rule, decision 264).
  let firstShort = false;
  // Where the function's time goes, in seconds: opening the model, the wait for the collision test,
  // the list's first steps, the camera's reach, A's turns, B's presses and pushes, and its pulls home (`back`, with the
  // pages opened again for them, whose opening is in the first four too).
  const time: Record<string, number> = { open: 0, collisions: 0, first: 0, reach: 0, A: 0, B: 0, back: 0 };
  const timed = async <T>(key: string, job: Promise<T>): Promise<T> => {
    const t0 = Date.now();
    try { return await job; } finally { time[key] += (Date.now() - t0) / 1000; }
  };

  // A, the turn.
  const A: unknown[] = [];
  const movedByA = new Set<string>();
  const staysMovedByA = new Set<string>();
  const decidedBy: string[] = [];
  const stopsA = new Set<string>();
  const msA: number[] = [];
  const oneCalls: number[] = [];
  const nextCalls: number[] = [];
  // How far A asked each control to turn, by the joint's way ([its + way, its - way], as the check's
  // record turned): the most B's strokes in that way go (see keepTurning).
  const askedA = new Map<string, number[]>();
  const settings = listed && fn.lifted ? 'lifted=1' : '';
  // The model opened, the list's first steps done, and (--listed) what it says is held frozen.
  const prepare = async (ref: string, noteLimits: boolean) => {
    const v = viewerFor ? await timed('open', viewerFor(file)) : own(await timed('open', open(file, settings)));
    if (!viewerFor) await timed('collisions', collisionsReady(v));
    const { notDone, failed } = await timed('first', firstSteps(v, fn.first ?? [], [fn.control ?? []].flat()));
    // KB_FREE_PINS (decision 304): {"set fn": [pins]}, the pins the viewer's Shift frees on a listed
    // part (setup.pinsToShift on it), freed before the turn, as a user's Shift press on that part.
    const freeAsked = process.env.KB_FREE_PINS ? (JSON.parse(process.env.KB_FREE_PINS) as Record<string, number[]>)[fnKey] : undefined;
    if (freeAsked?.length) await v.page.evaluate((pins) => (window as any).kinebrick.setup.freePins(pins), freeAsked);
    if (noteLimits) limits.push(...notDone);
    if (failed) firstShort = true;
    if (listed) await hold(v, Array.isArray(fn.held) ? fn.held : (fn.held?.[ref] ?? []));
    return v;
  };
  // The frame measure again (--frames-again): part B alone, for its frames; A is not made.
  if (!framesAgain) {
    let v = await prepare(controls[0], true);
    const tA = Date.now();
    // Controls worked together (`together`, a vehicle pushed along by its wheels): the first is
    // worked and the others turn with it (Kinematics.turnTogether), as the check works them.
    const withIt = fn.together ? controls.slice(1).map((r) => refOf(r).part) : [];
    // Whether the last way worked the mechanism out afresh (a ring shifted): the next control is then
    // given a viewer opened afresh, as the next way is, not the model left where that way left it
    // (decision 449: the 42083's second paddle met the pin wheel the first had stepped).
    let rebuiltLast = false;
    for (const [ci, ref] of (fn.together ? controls.slice(0, 1) : controls).entries()) {
      progress(`${fnKey} A ${ref}`);
      const control = refOf(ref).part;
      if (ci > 0 && ((listed && fn.held && !Array.isArray(fn.held)) || rebuiltLast)) {
        if (!viewerFor) await v.close();
        v = await prepare(ref, false);
      }
      // As a user does where the check freed pins: Shift pressed on the control.
      // The camera turned till the control is in view, the pointer on it, and Shift pressed and let
      // go (no drag): what the viewer said, and the pins freed.
      let shifted: { seen: boolean; said?: string[]; freed?: number[] } | null = null;
      const others = shiftFirst && g.freed ? freedForOthers(g, control) : [];
      const shiftedOthers = others.length ? await shiftOthers(v, others) : [];
      // Shift is pressed where the check pressed it (shiftPressed), even on a control that turns
      // plainly: the 42082's cab door, welded to the cab by its two friction pins, "turned" by
      // slewing the whole superstructure, and its door never moved against the cab.
      const heldByPins = shiftFirst && !!g.freed && (!!g.shiftPressed?.length || !(await turnsPlain(v, control)));
      // Not where Shift would free no pins: a press that finds none asks the part to slide on its axle, and
      // turnPart then turned the 42053's, 42078's and 8835's knobs and the 42131's axle not at all (see pins-press.ts).
      const shiftFinds = heldByPins ? await pinsShiftFrees(v, control) : [];
      if (shiftFinds.length) {
        const seen = (await v.reach(control)) >= 0 && (await v.aim(control));
        shifted = seen ? { seen, ...(await v.press({ shift: true, release: true })) } : { seen };
      }
      // Where the check freed pins for this control (freedFor), or for its function while the control does not
      // turn as it stands, and Shift freed none, the pins a drag
      // asks for when it can't move (setup.pinsToFree, the same search as the check's), freed:
      // turnPart doesn't ask for them as a drag does, and Shift's own search (pinsForShift) finds
      // none on a control with joints. The 8835's mast wheel and the 42053's cab knob stood still
      // so, on play; with the check's pins freed they turn their full way.
      let askedPins: number[] = [];
      const forControl = (g.freedFor ?? []).some((f: { for: string }) => f.for.startsWith(`p${control} `));
      if (shiftFirst && (forControl || (heldByPins && !shiftFinds.length)) && !shifted?.freed?.length) {
        askedPins = await v.page.evaluate(async (control) => {
          const k = (window as any).kinebrick;
          const pins: number[] = await k.setup.pinsToFree(control);
          if (pins.length) await k.setup.freePins(pins);
          return pins;
        }, control);
      }
      // Which way of the joint each of A's ways is. turnPart turns a knob counter-clockwise as seen
      // from the camera, so its way 1 is the joint's + way only where turnSense says 1; the check's
      // record (turned) is by the joint's way. Read by A's own way, a canopy was asked to open only
      // as far as the check found it could close (0.07 rad), and stopped closed at 0.035 the other
      // way: 17 of the 23 "not decided" of 2026-11-25 (42033 fn4, 42083 fn7, 8001 fn1 ...).
      const sense = withIt.length ? 1 : ((await v.page.evaluate((control) => (window as any).kinebrick.interaction.turnSense(control, (window as any).kinebrick.setup.camera.position), control)) ?? 1);
      for (const way of [1, -1]) {
        const wi = way * sense > 0 ? 0 : 1;
        // As far as the check turned it, but a part that turns without end (endlessPart) the full
        // turn each way, whatever the check's record turned (ordered after decision 284): where the check stopped
        // at a collision, asking only that far never shows whether the viewer stops there too.
        // (At least the full turn: never less than the check turned it, as a slow gearing needs
        // more, the 856's handwheel 8.3 rad.)
        const checkTurned = Math.abs(g.turned?.[ci]?.[wi] ?? 1.5) || 1.5;
        // KB_SWEEP_FULL=1: every control the full turn at least, to find where the viewer itself
        // stops whatever the check turned (decision 297: the booklet's functions swept again).
        // A way whose pull ended on a stop that stepped a wheel (a pawl's strike, a stepper's end) is
        // asked what the check asked, and the viewer's own collision test ends it (decision 449):
        // asked only as far as the check reached, it stops just short of the strike.
        const stepAsked = g.stepAsked?.[ci]?.[wi] ?? 0;
        const asked = stepAsked > 0 ? stepAsked : process.env.KB_SWEEP_FULL === '1' || endlessPart(ref.split(' ').slice(1).join(' ')) ? Math.max(1.5, checkTurned) : checkTurned;
        if (!askedA.has(ref)) askedA.set(ref, [NaN, NaN]);
        askedA.get(ref)![wi] = asked;
        // A step past the check's stop (the orchestrator's order of 2026-12-10, decision 723 (6b)):
        // where a collision ended this way in the check (its record's collisionStops, by control and
        // way), a turn that goes the whole of the check's travel is followed by one more call of one
        // step, so that the viewer shows whether it stops there too. Asked only the check's travel,
        // rounded to 0.01 rad, the turn met a short travel's stop only where the rounding went up
        // (the 42077's doors, asked 0.08, went 0.077: stop seen; the 42108's function 7, asked 0.05:
        // none). A second call, not a longer first one: a first step longer than the free travel is
        // refused whole and the turn stops at 0 (ruling (A) of 2026-12-09), where the check's own
        // travel goes. Not where the check's step is asked (stepAsked), which the strike ends.
        const stopWay = wi === 0 ? 1 : -1;
        const beyond = stepAsked <= 0 && ((g.collisionStops ?? []) as number[][]).some((c) => c[0] === ci && c[1] === stopWay) ? MAX_STEP : 0;
        const r = (await v.page.evaluate(
          ({ control, asked, beyond, way, step, parts, dragEnd, withIt }) => {
            const k = (window as any).kinebrick;
            const airLever = !!k.airPlay?.levers.some((v: any) => k.mech.bodyOf[v.lever] === k.mech.bodyOf[control]);
            const snap = k.kin.snapshot();
            const mechBefore = k.mech;
            const frame = k.mech.bodyOf.indexOf(0);
            const before = k.matrices().map((m: any) => m.clone());
            let went = 0;
            let past: number | null = null; // the step past the check's stop, where made (see beyond)
            let how = 'turned';
            // One call of one step from the start pose, as a drag makes them (decision 258): what
            // the user waits for on the first pointer move. The measured turn's own first step, from
            // the built state (its start to the end of its first collision test), so that no call
            // before it warms the solver. nextCall: one more call of one step, timed after the measured
            // turn and its restore, on the solver that turn warmed (what each later move waits for);
            // none where the turn rebuilt the mechanism (orders of 2026-12-03).
            let oneCall: number | null = null;
            let nextCall: number | null = null;
            // Controls worked together are turned as the check turns them (its turn in
            // check-functions.ts): the others set to turn with this one, the drag's holds, its joint
            // turned. Not turnPart, which turns only a part that turns like a knob: a car's wheel on
            // its hub, in the loop of its suspension, is pushed by a drag (the 42077's).
            const turnTogether = (amount: number) => {
              const body = k.mech.bodyOf[control];
              const link = k.kin.parentLink(body);
              if (!link) return 0;
              k.kin.turnTogether(body, withIt.map((p: number) => k.mech.bodyOf[p]));
              k.kin.holdWhatTheDragDoesntNeed(body, () => k.kin.jointMotion(link.joint) !== null, link.joint);
              const turned = k.kin.turnJoint(link.joint, amount, () => k.setup.blockedBy() === null);
              k.kin.letGoAfterDrag();
              k.setup.onMoved?.();
              return turned;
            };
            const turn = (amount: number) => (withIt.length ? turnTogether(amount) : k.interaction.turnPart(control, amount, k.setup.camera.position));
            // Each part's motion added up over the turn, piece by piece (decision 291): sampled at
            // each of the solver's steps, which ask the collision test (blockedBy) whether they may
            // stand, as the check's turnMeasuring adds them up. Measured from start to end alone, a
            // part that turns nearly a whole turn read as hardly moved (the 42075's crankshaft at
            // rate 3.89 turns 5.83 rad for 1.5 in, and read 25.8 degrees).
            const relOf = (now: any[], [a, b]: number[]) => now[b >= 0 ? b : frame].clone().invert().multiply(now[a]);
            // Only the steps that stand count (decision 498). The solver asks blockedBy before a step
            // stands: a step it then undoes (halved, wild ahead), a probe step it puts back, and a drag
            // the free-parts rule takes again from where it began are put back where the model was
            // (Kinematics.onRestore). So each sample is kept with the pose it was taken at, and a step
            // taken from a pose put back is added from that pose's sample, the samples after it
            // dropped. Summed over every step asked about, the 956 Auto Chassis's first turn of a rear
            // wheel counted the run the rule took again and the one before it (its pistons twice as
            // far), and a part held, carried a step and let go (p559, 12 degrees), though the turn
            // left every part where it is with the rule off.
            const summed = parts.map(() => [0, 0]);
            const poseKey = () => k.kin.jointAngles.join(',') + '|' + [...k.kin.rootPoses.values()].map((m: any) => m.elements.join(',')).join('|');
            const kept: { key: string; was: any[]; summed: number[][] }[] = [{ key: poseKey(), was: parts.map((p: number[]) => relOf(before, p)), summed: parts.map(() => [0, 0]) }];
            let putBack: string | null = null;
            let dropped = 0;
            const sample = () => {
              if (putBack !== null) {
                const at = kept.map((x) => x.key).lastIndexOf(putBack);
                if (at >= 0) {
                  dropped += kept.length - 1 - at;
                  kept.length = at + 1;
                }
                putBack = null;
              }
              const last = kept[kept.length - 1];
              const now = k.matrices();
              const is = parts.map((p: number[]) => relOf(now, p));
              const sums = last.summed.map((x: number[]) => [...x]);
              parts.forEach((_: number[], i: number) => {
                const e = last.was[i].clone().invert().multiply(is[i]).elements;
                sums[i][0] += Math.hypot(is[i].elements[12] - last.was[i].elements[12], is[i].elements[13] - last.was[i].elements[13], is[i].elements[14] - last.was[i].elements[14]);
                sums[i][1] += (Math.acos(Math.max(-1, Math.min(1, (e[0] + e[5] + e[10] - 1) / 2))) * 180) / Math.PI;
              });
              kept.push({ key: poseKey(), was: is, summed: sums });
              sums.forEach((x: number[], i: number) => (summed[i] = x));
            };
            k.kin.onRestore = () => {
              putBack = poseKey();
            };
            const [gaveWay, retakes] = [k.kin.stopsGivenWay ?? 0, k.kin.retakes ?? 0];
            const blockedBy = k.setup.blockedBy;
            let t0 = 0;
            k.setup.blockedBy = () => {
              const hit = blockedBy();
              if (oneCall === null) oneCall = performance.now() - t0;
              if (!hit) sample();
              return hit;
            };
            t0 = performance.now();
            if (k.mech.roles[control] === 'motor') how = 'motor';
            else {
              try {
                went = turn(way * asked);
                if (beyond && Math.abs(went) >= asked - 1e-3) {
                  const more: number = turn(way * beyond);
                  past = more;
                  went += more;
                }
                // A valve's lever (decision 574): the air's drive its place sets, run as the page's
                // frames run it (AirPlay), half a second a frame, till every driven cylinder stops.
                // The pins that hold a driven cylinder freed first, as the page's frame frees them
                // before it drives (see freeDrivePins in main.ts).
                if (airLever) {
                  k.freeDrivePins();
                  k.airPlay.runToStop(k.kin, () => k.setup.blockedBy() === null);
                }
              } finally {
                k.setup.blockedBy = blockedBy;
                k.kin.onRestore = null;
              }
            }
            k.setup.blockedBy = blockedBy;
            sample();
            const ms = performance.now() - t0;
            // A turn that never asked the collision test made no step: its whole time is the one call.
            if (how !== 'motor' && oneCall === null) oneCall = ms;
            // The drag let go: a catch past its shift angle shifts its ring (see shiftDue).
            let shiftedRing = false;
            if (dragEnd && k.setup.shiftDue?.()) {
              k.setup.onDragEnded();
              shiftedRing = true;
            }
            const now = k.matrices();
            const moveOf = ([a, b]: number[]) => {
              const ref = b >= 0 ? b : frame;
              const x = before[ref].clone().invert().multiply(before[a]);
              const y = now[ref].clone().invert().multiply(now[a]);
              const e = x.clone().invert().multiply(y).elements;
              const ldu = Math.hypot(y.elements[12] - x.elements[12], y.elements[13] - x.elements[13], y.elements[14] - x.elements[14]);
              const deg = (Math.acos(Math.max(-1, Math.min(1, (e[0] + e[5] + e[10] - 1) / 2))) * 180) / Math.PI;
              return [Math.round(ldu * 100) / 100, Math.round(deg * 100) / 100];
            };
            // The summed motion where the turn was sampled; else (a motor, measured apart) from start
            // to end. A ring shifted at the drag's end moved after the turn: its shift is added.
            const shiftMoves = parts.map(moveOf);
            const moved = parts.map((p: number[], i: number) => (summed[i][0] || summed[i][1] ? [Math.round(Math.max(summed[i][0], shiftMoves[i][0]) * 100) / 100, Math.round(Math.max(summed[i][1], shiftMoves[i][1]) * 100) / 100] : shiftMoves[i]));
            // A sum that had a step without a number is none itself: the place at the end may have one again.
            const noNumber = summed.map((x) => !x.every(Number.isFinite));
            const rebuilt = k.mech !== mechBefore;
            if (!rebuilt) k.kin.restore(snap);
            // A valve's lever restored to where it began: its drive taken afresh from there.
            if (airLever) k.airPlay.again();
            if (!rebuilt && k.mech.roles[control] !== 'motor') {
              const t1 = performance.now();
              turn(way * step);
              nextCall = performance.now() - t1;
              k.kin.restore(snap);
            }
            return { went, past, ms, how, moved, noNumber, oneCall, nextCall, shiftedRing, rebuilt, gaveWay: (k.kin.stopsGivenWay ?? 0) - gaveWay, retakes: (k.kin.retakes ?? 0) - retakes, dropped };
          },
          { control, asked, beyond, way, step: MAX_STEP, parts: [...moves, ...stays].map((m: Ref) => [m.part, m.against]), dragEnd: listed, withIt },
        )) as { went: number; past: number | null; ms: number; how: string; moved: [number, number][]; noNumber: boolean[]; oneCall: number | null; nextCall: number | null; shiftedRing: boolean; rebuilt: boolean; gaveWay: number; retakes: number; dropped: number };
        // The ways where the free-parts rule's holds gave way or it took the drag again (counts the
        // rule keeps; 0 without it), and how many samples of steps put back were dropped (decision
        // 498), on the error output.
        if (r.gaveWay || r.retakes || r.dropped) console.error(`put back: ${fnKey} ${ref} way ${way > 0 ? '+' : '-'}: ${r.gaveWay} gave way, ${r.retakes} taken again, ${r.dropped} samples dropped, ${Math.round(r.ms)} ms`);
        if (r.oneCall !== null) oneCalls.push(r.oneCall);
        if (r.nextCall !== null) nextCalls.push(r.nextCall);
        let { went, ms } = r;
        let moved = r.moved;
        if (r.how === 'motor') ({ went, ms, moved } = await runMotor(v, control, way, asked, [...moves, ...stays]));
        noNumberIn([...moves, ...stays].map((m: Ref) => m.ref), moved, r.noNumber).forEach((ref) => noNumber.add(ref));
        // The time a step over the measured turn's steps after the first (the first is the one call).
        const steps = Math.max(1, Math.abs(went) / MAX_STEP);
        if (Math.abs(went) > 1e-6) msA.push(r.how === 'motor' || r.oneCall === null || steps <= 1 ? ms / steps : (ms - r.oneCall) / (steps - 1));
        // A collision counts as a stop only where the turn fell short of what it asked: the solver
        // meets one on a long step and gets past it in shorter ones (the 8063's power take-off
        // went its full 1.5 rad, and its 60/106 was judged a stop of a part that turns without end).
        const seen = await v.stops();
        // Against the step past the check's stop too, where it was made (see beyond): went the whole
        // of the check's travel and stopped in that step, the turn fell short of what it was asked.
        const askedAll = asked + (r.past !== null ? beyond : 0);
        // But not where the check went the whole way and the turn ended within a hair of its travel (see
        // fellShort in drag.ts).
        const fellShort = turnFellShort(went, askedAll, checkTurned, g.stop?.[ci]?.[wi] ?? null, asked);
        const stops = fellShort ? seen : [];
        const passed = fellShort ? [] : seen;
        stops.forEach((s) => stopsA.add(s));
        moves.forEach((m: Ref, k: number) => {
          if (moved[k][0] >= MOVED || moved[k][1] >= MOVED) return void movedByA.add(m.ref);
          // RATE_RULE: a slow part, judged against what the check's rate predicts for this turn.
          const slow = slowlyMoved(m.ref, g.rates?.[ci]?.[m.ref], (went * 180) / Math.PI, moved[k][1]);
          if (slow) {
            movedByA.add(m.ref);
            decidedBy.push(slow);
          }
        });
        stays.forEach((m: Ref, k: number) => { const x = moved[moves.length + k]; if (x[0] >= MOVED || x[1] >= MOVED) staysMovedByA.add(m.ref); });
        rebuiltLast = r.rebuilt;
        if (r.rebuilt && way === 1) {
          // Worked out afresh (a ring shifted): opened afresh for the other way, Shift pressed again.
          if (!viewerFor) await v.close();
          v = await prepare(ref, false);
          if (others.length) await shiftOthers(v, others);
          if (shifted?.seen && (await v.reach(control)) >= 0 && (await v.aim(control))) await v.press({ shift: true, release: true });
          if (askedPins.length) await v.page.evaluate((pins) => (window as any).kinebrick.setup.freePins(pins), askedPins);
        }
        A.push({ control: ref, way, ...(shiftedOthers.length ? { shiftOthers: shiftedOthers } : {}), ...(shifted ? { shift: shifted } : {}), ...(askedPins.length ? { pinsAsked: askedPins } : {}), ...(r.shiftedRing ? { ringShifted: true } : {}), asked: round(askedAll), ...(r.past !== null ? { past: { asked: beyond, went: round(Math.abs(r.past)) } } : {}), went: round(went), ms: Math.round(ms), msOneCall: r.oneCall === null ? null : Math.round(r.oneCall), ...(r.nextCall !== null ? { msNextCall: Math.round(r.nextCall) } : {}), stops, ...(passed.length ? { passed } : {}), moved: Object.fromEntries([...moves, ...stays].map((m: Ref, k: number) => [m.ref, moved[k]])) });
      }
    }
    time.A += (Date.now() - tA) / 1000;
    if (!viewerFor) await v.close();
  }

  // B, the hand.
  const B: unknown[] = [];
  const movedByB = new Set<string>();
  const controlsMovedByB = new Set<string>();
  // Controls worked together: no one drag of the pointer turns them all, so B is left out and A,
  // which turns them as the check does, decides; the record says so.
  if (fn.together && !viewerFor) B.push({ control: controls, together: true, left: 'worked together: no one drag turns them all; A turns them as the check does' });
  // The page on which the hand works a control: the model opened, its first steps done, and the camera turned until
  // the control is seen.
  const handPage = async (ref: string) => {
    const control = refOf(ref).part;
    const v = own(await timed('open', open(file, settings)));
    v.moveSettle = settleMoves ? MOVE_SETTLE_MS : null;
    await timed('collisions', collisionsReady(v));
    await timed('first', firstSteps(v, fn.first ?? [], [fn.control ?? []].flat()));
    const freeAskedB = process.env.KB_FREE_PINS ? (JSON.parse(process.env.KB_FREE_PINS) as Record<string, number[]>)[fnKey] : undefined;
    if (freeAskedB?.length) await v.page.evaluate((pins) => (window as any).kinebrick.setup.freePins(pins), freeAskedB);
    if (listed) await hold(v, Array.isArray(fn.held) ? fn.held : (fn.held?.[ref] ?? []));
    const shiftedOthersB = g.freed ? await shiftOthers(v, freedForOthers(g, control)) : [];
    const turns = await timed('reach', v.reach(control, true));
    // A valve's lever: its place's drive runs on in the page's frames after the drag; each stroke waits
    // for it until every driven cylinder stops (AIR_WAIT_MS at most), its frames counted (see endStroke).
    v.airWait = (await v.page.evaluate((p) => { const k = (window as any).kinebrick; return !!k.airPlay?.levers.some((x: any) => k.mech.bodyOf[x.lever] === k.mech.bodyOf[p]); }, control)) ? AIR_WAIT_MS : 0;
    return { v, turns, shiftedOthersB };
  };
  // The press for the pins that hold the control, before its first way: with Shift only where it frees a pin, else
  // plainly (see pins-press.ts).
  const pressPins = async (v: Viewer, control: number) => (g.freed && (g.shiftPressed?.length || !(await turnsPlain(v, control))) ? await pressForPins(v, control) : { said: [], asked: [] });
  for (const ref of viewerFor || fn.together ? [] : controls) {
    progress(`${fnKey} B ${ref}`);
    const control = refOf(ref).part;
    let { v, turns, shiftedOthersB } = await handPage(ref);
    progress(`${fnKey} B ${ref}: ${turns < 0 ? `not seen${v.closeRanOut ? ` (time for the close views ran out at ${v.closeRanOut} LDU)` : ''}` : `seen ${v.closeView ? `from close by (${v.closeView.from} LDU)` : `after ${turns} camera steps`}`}`);
    const tB = Date.now();
    if (turns < 0) {
      // (Where the time for the close views ran out, at which distance: see closeRanOut in drag.ts.)
      B.push({ control: ref, seen: false, ...(v.closeRanOut ? { closeRanOut: v.closeRanOut } : {}) });
      time.B += (Date.now() - tB) / 1000;
      await v.close();
      continue;
    }
    // Seen only from close by, within the model it may be: the record says from where (see CLOSE_VIEWS in drag.ts).
    const { closeView } = v;
    const parts = [...moves, ...stays].flatMap((m: Ref) => [m.part, m.against].filter((p) => p >= 0));
    // The frame measure counts this control's strokes only (not the first steps' or the Shift presses').
    await v.takeFrames();
    // And its chains, tracks and belts, all the while that the hand works it (scripts/loop-joints.ts).
    await v.loopsOpen();
    const loopsB: LoopMoved[] = []; // of pages closed before its last way (see nextPage)
    const isMotor = await v.page.evaluate((p) => (window as any).kinebrick.mech.roles[p] === 'motor', control);
    let shift: string[] = [];
    let pinsAskedB: number[] = [];
    // How far the control and each listed part went in B: the most over B's drags, each measured
    // from where the drag began (decision 329), as A's are. A control on the frame of a model that
    // stands on a ground body (decision 717) is measured against a part of that body: against the
    // frame it is part of, it reads 0, however far the hand slews it (the 8270's fn1, p0).
    const standingPart: number = await v.page.evaluate((p) => {
      const k = (window as any).kinebrick;
      const ground = k.mech.bodyOf[p] === 0 && k.kin.groundBody ? k.kin.groundBody() : 0;
      return ground > 0 ? k.mech.bodies[ground].parts[0] : -1;
    }, control);
    const watch = [control, ...parts, ...(standingPart >= 0 ? [standingPart] : [])];
    const furthest = new Furthest();
    const most = furthest.most;
    const note = (ref: string, ldu: number, degrees: number) => furthest.note(ref, ldu, degrees);
    // `notMade`: the way could not be made, and what lay over the control then; `cut`: the same of a stroke after its
    // first. Neither is a short way. `home`: the pulls back (see pull-home.ts).
    const drags: { kind: string; amount: number; strokes?: number; fromLast?: boolean; movesLimited?: number; wayOff?: number | null; follows?: Follows; turned?: number | null; notMade?: string; cut?: string; sameWay?: true; home?: PullsHome }[] = [];
    const roundWent: number[] = []; // how far each way round turned it, by its joint
    let pulling = 0; // seconds
    const stopsB: string[] = [];
    const windowsB: FrameWindow[] = [];
    const againAt: number[] = []; // the ways after which the natural pull failed, by their place in `drags`
    // One drag's measure: the control against the frame, each listed part against what the list
    // measures it against.
    const measure = async (before: number[][], at: false | HandReading = false) => {
      const [c] = standingPart >= 0 ? await v.moved([control, standingPart], await pick(v, before, watch, [control, standingPart]), standingPart, at) : await v.moved([control], [before[0], before[before.length - 1]], -1, at);
      note(ref, c.ldu, c.degrees);
      for (const m of [...moves, ...stays]) {
        const [r] = await v.moved([m.part, ...(m.against >= 0 ? [m.against] : [])], await pick(v, before, watch, [m.part, ...(m.against >= 0 ? [m.against] : [])]), m.against, at);
        note(m.ref, r.ldu, r.degrees);
      }
    };
    let motorGuard: string | null = null;
    if (isMotor) {
      const before = await v.where(watch);
      // Left running until its output has turned as far as the check turned this control (as part A's runMotor runs it),
      // or has been at both its ends, or stopped, or came no further. The clock is a last guard only,
      // and the record says where it ended the run (motorGuard). It decided the run before, after 10 s: the 42113's motor
      // came 265 degrees on the main machine then, and 191 on a runner, where a part of its function 5 had not moved yet.
      const askedB = Math.max(...(g.turned?.[controls.indexOf(ref)] ?? [1.5]).map((x: number) => Math.abs(x))) || 1.5;
      const listedParts = [...moves, ...stays];
      await v.page.evaluate(turnsFromHere);
      await v.page.evaluate(watchMotor, { asked: askedB, ends: 2, stands: MOTOR_STANDS });
      // How far each listed part goes at the most, in any frame: one that swings may be back by the end of the run.
      await v.page.evaluate(EACH_FRAME);
      await v.page.evaluate(`window.kbEach.watch(${JSON.stringify(listedParts.map((m) => [m.part, m.against]))}); window.kbEach.begin()`);
      await v.page.keyboard.down('Control');
      // The motor's run is the frame window, from the Ctrl-click to the pause.
      await v.framesOpen();
      await v.page.mouse.down();
      await v.page.mouse.up();
      await v.page.keyboard.up('Control');
      // Till it runs, what the page says meanwhile is kept: why it does not start, if it never does.
      const over = `(() => {
        const label = document.getElementById('label');
        if (!window.sweepRan && label?.textContent && label.style.display !== 'none' && !label.querySelector('.name')) window.sweepSaid = label.textContent;
        return window.sweepEnded || window.kinebrick.interaction.motorPaused();
      })()`;
      const ended = await v.page.waitForFunction(over, null, { timeout: MOTOR_MOST_MS }).then(() => true, (e) => {
        if (e.name === 'TimeoutError') return false;
        throw e;
      });
      // The motor's output, as part A's runMotor measures it: its body never moves, but the part
      // it drives turns on its joint (the 42113's motor, which read 0 so).
      const { output, ran, lost, said } = await v.page.evaluate(() => {
        const w = window as any;
        const said = (w.sweepSaid ?? '') as string;
        w.kinebrick.interaction.pauseMotor(true);
        w.sweepUnwatch();
        return { output: w.sweepFurthest as number, ran: w.sweepRan as boolean, lost: w.sweepNoNumber as number, said };
      });
      motorGuard = motorGuardOf({ over: ended, ran, furthest: output, asked: askedB, seconds: MOTOR_MOST_MS / 1000, said });
      await v.framesClose();
      await measure(before);
      const each = (await v.page.evaluate('window.kbEach.stop()')) as [number, number, number, number, number][] | null;
      each?.forEach(([, , ldu, degrees, frames], i) => note(listedParts[i].ref, frames ? NaN : ldu, degrees));
      note(ref, 0, lost ? NaN : (output * 180) / Math.PI);
    } else {
      // What a plain press freed is recorded as pinsAsked.
      ({ said: shift, asked: pinsAskedB } = await pressPins(v, control));
      // As a person drags (decision 329): round the control's middle where it turns like a knob,
      // and straight along the way its fastest point goes as its joint turns (as the check aims a
      // push, wayOnJoint), each way; the four fixed pushes only where neither applies.
      // A slow knob is turned on, as a person does (ordered on 2026-12-01): where a stroke moved the control
      // and no listed part has yet moved MOVED, the stroke is made again in the same way, every
      // reading from before the first. It stops at the first of: a listed part moved MOVED; the
      // control turned as far as A asked it in that way of its joint (askedA); a stroke that moved
      // the control less than MOVED. With no turn of A's to go by, one stroke, as before. The
      // 42100's boom (function 5): one stroke turned its motor's axle 1.3 to 2.4 rad, where the
      // check turns it 6.1 rad for 1 LDU of the boom, and the boom moved 0.39 LDU.
      // Read by the joint that tells the control's motion (whichTells): its own, or where that one hardly turned,
      // as a loose pin's that turns with the part (the 42065's body), one further up. By a joint that stands
      // still the second of those stops never came.
      // `released`: as they stood just before the last stroke's pointer let go (see endStroke), where the mechanism
      // has not been read afresh since.
      const jointsNow = (released = false) => v.page.evaluate(([control, released]) => {
        const { kin, mech } = (window as any).kinebrick;
        const kept = (window as any).atRelease;
        const angles: number[] = released && kept?.mech === mech ? kept.jointAngles : kin.jointAngles;
        const up: [number, number][] = [];
        for (let link = kin.parentLink(mech.bodyOf[control]); link; link = kin.parentLink(link.parent)) up.push([link.joint, angles[link.joint]]);
        // Hinges only, and where its own joint is a slide that one alone: a slide's angle is always 0, and a
        // hinge further up says nothing of how far the control slid (as in src/heldBack.ts).
        const isHinge = ([joint]: [number, number]) => mech.joints[joint].kind === 'revolute';
        return up.length && isHinge(up[0]) ? up.filter(isHinge) : up.slice(0, 1);
      }, [control, released] as const);
      // How far the control has turned by that joint since `start` was read; null where it turns on none.
      const turnedSince = async (start: [number, number][]) => {
        const now = new Map(await jointsNow(true));
        const by = new Map(start.map(([joint, angle]) => [joint, (now.get(joint) ?? NaN) - angle]));
        const tells = whichTells([...by.keys()], (joint) => Math.abs(by.get(joint)!));
        return tells < 0 ? null : by.get(tells)!;
      };
      const reached = (x: [number, number] | undefined) => !!x && (x[0] >= MOVED || x[1] >= MOVED);
      const ways = await handWays(v, control);
      const knob = ways.some((w) => w.kind === 'round'); // the page turns it like a knob (see handWays)
      // Every way begins from where B began (decision 493), as part A restores before each
      // function: a way tests what a hand can do from the built pose, and its verdict doesn't
      // depend on the order of the ways, which a joint's sense sets and which renumbered bodies
      // flip (the 42106's function 4 on the clips branch: its second way began where the first left
      // the legs, and rolled the trailer 4.2 LDU). Snapshot before the first way, restored before each later one,
      // and two frames drawn before the next aim: the hover test reads the meshes' world matrices, which
      // a frame updates, and without one it saw the control where the stroke back left it (the 8272's
      // function 2: its second way could not be aimed, in 232 controls of 109 sets).
      const keepB = () => v.page.evaluate(() => { const k = (window as any).kinebrick; (window as any).sweepB = { snap: k.kin.snapshot(), mech: k.mech }; });
      await keepB();
      let firstWay = true;
      // Whether it is to be pulled home (see pull-home.ts): it has an end, and is no part of a stepper, whose pawl lets
      // it go one way only.
      const ratchets = await v.page.evaluate((p) => { const { mech } = (window as any).kinebrick; return (mech.steppers ?? []).some((x: any) => x.wheel === mech.bodyOf[p] || x.carriers.includes(mech.bodyOf[p])); }, control);
      const pullsBack = pulled && !ratchets && hasEnd(g, controls.indexOf(ref));
      const stood: number[][][] = [];
      for (const w of ways) {
        // Where a way worked the mechanism out afresh (a ring shifted at its drag's end), the snapshot
        // fits it no more (the 42037's function 4: 181 joint angles put on 214, its poses not numbers,
        // and the aim's pointer not a number): the way begins where the last ended, as before
        // decision 493, and its drag says so (fromLast).
        const fromLast = !firstWay && !(await v.page.evaluate(() => {
          const k = (window as any).kinebrick;
          const b = (window as any).sweepB;
          if (k.mech !== b.mech) return false;
          k.kin.restore(b.snap);
          k.setup.onMoved();
          return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))));
        }));
        firstWay = false;
        const amount = w.kind === 'round' ? w.amount : Math.sign(w.amount);
        if (!(await v.aim(control))) {
          drags.push({ kind: w.kind, amount, ...('n' in w ? { n: w.n } : {}), ...(fromLast ? { fromLast } : {}), notMade: await under(v, control) });
          continue;
        }
        const before = await v.where(watch);
        const start = await jointsNow();
        const from: Began | null = pullsBack && !fromLast ? await began(v, control) : null;
        let strokes = 0;
        let [dx, dy] = [0, 0];
        let wayOff: number | null | undefined; // the first stroke's
        let follows: Follows | undefined; // the first stroke's: whether the control goes with the hand (see hand-way.ts)
        let turned: number | null = null; // and how far it turned the control's joint, with its sign
        let cut: string | null = null;
        v.movesLimited = 0;
        for (;;) {
          const strokeFrom = await v.where([control]);
          if (!strokes) await watchHand(v, knob, EDGE_ON);
          const stroked = await handStroke(v, control, w);
          if (!strokes) follows = await handSaid(v);
          [dx, dy] = [stroked.dx, stroked.dy];
          if (!strokes++) wayOff = stroked.off;
          await measureStroke((at) => measure(before, at));
          const [stroke] = await v.moved([control], strokeFrom, -1, 'release');
          const went = await turnedSince(start);
          if (strokes === 1 && went !== null) turned = Math.round(went * 1000) / 1000;
          const limit = went === null ? NaN : (askedA.get(ref)?.[went >= 0 ? 0 : 1] ?? NaN);
          const keepTurning = moves.length > 0 && !moves.some((m: Ref) => reached(most.get(m.ref))) && reached([stroke.ldu, stroke.degrees]) && Math.abs(went!) < limit;
          if (!keepTurning) break;
          if (!(await v.aim(control))) {
            cut = await under(v, control);
            break;
          }
        }
        drags.push({ kind: w.kind, amount, ...('n' in w ? { n: w.n } : {}), ...(strokes > 1 ? { strokes } : {}), ...(fromLast ? { fromLast } : {}), ...(v.movesLimited ? { movesLimited: v.movesLimited } : {}), ...(wayOff !== undefined ? { wayOff } : {}), ...(follows ? { follows, turned } : {}), ...(cut ? { cut } : {}) });
        // Both ways round turned it the same way: they test one way only. Only a mark, which nothing reads.
        if (w.kind === 'round') roundWent.push((await turnedSince(start)) ?? 0);
        if (w.kind === 'round' && roundWent.length === 2 && Math.min(...roundWent.map(Math.abs)) >= 0.01 && roundWent[0] * roundWent[1] > 0) drags[drags.length - 1].sameWay = true;
        // The control's turn over all the strokes, by its joint: read from its matrix alone, a
        // turn of more than half a turn reads as less.
        if (strokes > 1) note(ref, 0, (Math.abs((await turnedSince(start)) ?? 0) * 180) / Math.PI);
        if (!from) continue;
        // Whether a hand brings it back (see pull-home.ts), after all that is measured of the way out.
        const tPull = Date.now();
        stopsB.push(...(await v.stops()));
        const { home, changed } = await pullHome(v, control, from, w.kind === 'round' ? { round: w.amount } : { dx, dy }, HAND_PUSH, stood, knob);
        drags[drags.length - 1].home = home;
        if (stayed(home.pulls)) againAt.push(drags.length - 1);
        if (changed && w !== ways[ways.length - 1]) {
          // A pull that had the mechanism read afresh: the next way is to begin where it would have without it.
          await v.letGoDone();
          windowsB.push(...(await v.takeFrames()));
          const next = await nextPage(v, fnKey.split(' ')[0], () => handPage(ref));
          v = next.v;
          loopsB.push(...next.loops);
          await v.takeFrames();
          await pressPins(v, control);
          await v.stops();
          await keepB();
        }
        pulling += (Date.now() - tPull) / 1000;
      }
    }
    const moved = moves.filter((m: Ref) => { const x = most.get(m.ref); return !!x && (x[0] >= MOVED || x[1] >= MOVED); }).map((m: Ref) => m.ref);
    // The parts listed to stay, measured by hand too, for a function judged by hand (see judgedByHand).
    const staysMoved = stays.filter((m: Ref) => { const x = most.get(m.ref); return !!x && (x[0] >= MOVED || x[1] >= MOVED); }).map((m: Ref) => m.ref);
    const c = most.get(ref) ?? [0, 0];
    const controlMoved = c[0] >= MOVED || c[1] >= MOVED;
    // What a motor moved till the last guard cut it off shows nothing (see motorGuardOf).
    const shows = shownByHand({ guard: motorGuard, moved, controlMoved });
    shows.moved.forEach((m: string) => movedByB.add(m));
    if (shows.controlMoved) controlsMovedByB.add(ref);
    if (motorGuard) limits.push(`the motor ${ref}: ${motorGuard}`);
    furthest.noNumber.forEach((m) => noNumber.add(m));
    const stops = [...new Set([...stopsB, ...(await v.stops())])];
    await v.letGoDone(); // the last stroke's, after all that is measured of it (see Viewer)
    const windows = [...windowsB, ...(await v.takeFrames())];
    const loops = [...loopsB, ...(await v.takeLoops(fnKey.split(' ')[0]))];
    const measured = frameFigures(windows, v.calibMs);
    // Drawn from close by, where few people look from: the figures say so, here and as the function's.
    const fps = measured && closeView ? { ...measured, closeFrom: closeView.from } : measured;
    const letGo = letGoFigures(windows);
    const kept: Record<string, unknown> = { control: ref, seen: true, cameraTurns: turns, ...(closeView ? { closeView } : {}), motor: isMotor, ...(motorGuard ? { motorGuard } : {}), ...(loops.length ? { loops } : {}), ...(fps ? { fps } : {}), ...(letGo ? { letGo } : {}), ...(pinsAskedB.length ? { pinsAsked: pinsAskedB } : {}), ...(shiftedOthersB.length ? { shiftOthers: shiftedOthersB } : {}), shift, drags, controlWent: c, moved, went: Object.fromEntries(moves.map((m: Ref) => [m.ref, most.get(m.ref) ?? [0, 0]])), staysWent: Object.fromEntries(stays.map((m: Ref) => [m.ref, most.get(m.ref) ?? [0, 0]])), staysMoved, stops };
    B.push(kept);
    time.B += (Date.now() - tB) / 1000 - pulling;
    await v.close();
    // Where the natural pull failed, the same way and its pulls once more on a page opened afresh: only what fails there too
    // counts, and the first failure stays in the record (the orchestrator, 30 December 2026).
    const tAgain = Date.now();
    const loopsAgain: LoopMoved[] = [];
    for (const at of againAt) {
      progress(`${fnKey} B ${ref} back again`);
      const drag = drags[at];
      const { v, turns } = await handPage(ref);
      await v.loopsOpen();
      await pressPins(v, control);
      const ways = turns < 0 ? [] : await handWays(v, control);
      const way = ways[at];
      drag.home!.again = null;
      if (way && (await v.aim(control))) {
        const from = await began(v, control);
        let went = await handStroke(v, control, way);
        for (let i = 1; i < (drag.strokes ?? 1) && (await v.aim(control)); i++) went = await handStroke(v, control, way);
        drag.home!.again = (await pullHome(v, control, from, way.kind === 'round' ? { round: way.amount } : went, HAND_PUSH, [], ways.some((w) => w.kind === 'round'))).home;
      }
      loopsAgain.push(...(await v.takeLoops(fnKey.split(' ')[0])));
      await v.close();
    }
    if (loopsAgain.length) kept.loopsAgain = loopsAgain;
    time.back += pulling + (Date.now() - tAgain) / 1000;
  }

  // Every control turned (or ran, a motor) in some way: a turn of 0 never shows a function, even one
  // that lists no part to move (the 8840's function 5, whose wheels all turned 0, was shown).
  // A turn of 0 by turnPart on a part the hand moves is no verdict (decision 329): a control
  // counts as worked if A turned it or B moved it.
  // Controls worked together are worked by the first, the others turning with it.
  const turnedEach = (fn.together ? controls.slice(0, 1) : controls).every((ref) => (A as any[]).some((a) => a.control === ref && Math.abs(a.went) >= 0.01) || controlsMovedByB.has(ref));
  const aShows = moves.every((m: Ref) => movedByA.has(m.ref)) && staysMovedByA.size === 0 && turnedEach;
  // Where the function lists no part to move, B shows it if it moved every control (decision 329).
  const bShows = !!viewerFor || !!fn.together || (moves.length === 0 ? controls.every((ref) => controlsMovedByB.has(ref)) : movedByB.size > 0);
  const why = [
    ...(aShows ? [] : [`A: ${moves.filter((m: Ref) => !movedByA.has(m.ref)).map((m: Ref) => m.ref).join(', ') || 'none'} not moved${staysMovedByA.size ? `; ${[...staysMovedByA].join(', ')} listed to stay moved` : ''}`]),
    ...(bShows ? [] : [`B: ${B.some((b: any) => !b.seen) ? 'the control could not be seen' : moves.length === 0 ? 'the control not moved by hand' : 'no listed part moved by hand'}`]),
    ...limits,
    ...noNumberWords([...noNumber]),
  ].join('; ');
  // The farthest the control turned in a way that a collision stopped, and the pair that stopped it.
  const stopped = (A as any[]).filter((a) => a.stops.length).sort((a, b) => Math.abs(b.went) - Math.abs(a.went))[0];
  const stop = stopped ? { control: stopped.control, way: stopped.way, went: stopped.went, asked: stopped.asked, by: stopped.stops } : null;
  // The function's frames: its slowest control's, by the worst second (see FrameFigures).
  const fps = slowestFigures((B as any[]).map((b) => b.fps));
  // And its let-go's: the control's whose longest gap as it let go was the longest (see letGoFigures).
  const letGo = (B as any[]).map((b) => b.letGo as LetGoFigures | undefined).reduce((a, b) => (!b || (a && a.longestMs >= b.longestMs) ? a : b), undefined);
  return { verdict: sweptVerdict({ noNumber: noNumber.size, a: aShows, b: bShows, firstShort: !!firstShort }), ...(fps ? { fps } : {}), ...(letGo ? { letGo } : {}), ...(why ? { why } : {}), ...(firstShort ? { firstShort } : {}), ...(decidedBy.length ? { decidedBy } : {}), msOneCall: oneCalls.length ? Math.round(Math.max(...oneCalls)) : null, ...(nextCalls.length ? { msNextCall: Math.round(Math.max(...nextCalls)) } : {}), msPerStep: msA.length ? Math.round(Math.max(...msA)) : null, time: Object.fromEntries(Object.entries(time).map(([k, s]) => [k, Math.round(s)])), stop, stops: [...stopsA], A, B };
}

// The parts the list says are held, frozen, as Alt-click freezes their bodies.
async function hold(v: Viewer, refs: string[]) {
  if (!refs.length) return;
  await v.page.evaluate((parts) => {
    const k = (window as any).kinebrick;
    for (const p of parts) {
      const body = k.mech.bodyOf[p];
      if (!k.kin.isFrozen(body)) k.kin.toggleFreeze(body);
    }
  }, refs.map((r) => refOf(r).part));
}

// Whether a control moves by a plain drag (a turn of 0.01 rad, put back): where it does, a user
// presses no Shift on it. Shift on a part no friction pins hold asks for it to slide on its axle
// (slidesOnAxle in interaction.ts), and a wheel asked so turns no more: the 8840's p210, which the
// sweep pressed because the check's record had freed pins elsewhere, then turned 0 both ways.
// The parts the check freed pins for other than the control (its record's freedFor, decision
// 304): the 8272's skis, freed for a wishbone arm the control p9 does not hold. A user who sees
// such a part stuck presses Shift on it, so the sweep does, before it works the control.
function freedForOthers(g: { freedFor?: { for: string }[] }, control: number): number[] {
  return [...new Set((g.freedFor ?? []).map((f) => refOf(f.for).part))].filter((p) => p !== control);
}
async function shiftOthers(v: Viewer, parts: number[]): Promise<{ part: number; seen: boolean; said?: string[]; freed?: number[] }[]> {
  const out: { part: number; seen: boolean; said?: string[]; freed?: number[] }[] = [];
  for (const part of parts) {
    const seen = (await v.reach(part)) >= 0 && (await v.aim(part));
    out.push(seen ? { part, seen, ...(await v.press({ shift: true, release: true })) } : { part, seen });
  }
  return out;
}

async function turnsPlain(v: Viewer, control: number): Promise<boolean> {
  return v.page.evaluate((control) => {
    const k = (window as any).kinebrick;
    if (k.mech.roles[control] === 'motor') return true;
    const snap = k.kin.snapshot();
    const went = k.interaction.turnPart(control, 0.01, k.setup.camera.position);
    // A turn on play is no plain turn (decision 331): a jam play only puts off.
    const played = k.kin.lastTurnPlayed;
    k.kin.restore(snap);
    return Math.abs(went) > 1e-4 && !played;
  }, control);
}

// A motor run by the viewer's own motor until its output has turned `asked` radians or a minute has
// gone; then paused, and the parts measured, and everything put back.
async function runMotor(v: Viewer, control: number, way: number, asked: number, parts: Ref[]) {
  const t0 = Date.now();
  await v.page.evaluate(() => {
    const k = (window as any).kinebrick;
    (window as any).sweepSnap = k.kin.snapshot();
    (window as any).sweepBefore = k.matrices().map((m: any) => m.clone());
  });
  // Stopped in the page as it comes that far, not only when a poll finds it there (see watchMotor).
  await v.page.evaluate(turnsFromHere);
  await v.page.evaluate(watchMotor, { asked });
  await v.page.evaluate(({ control, way }) => {
    const k = (window as any).kinebrick;
    k.interaction.startMotor(control, k.setup.camera.position, way < 0);
  }, { control, way });
  let went = 0;
  let ended = false; // at an end of its travel (see watchMotor): what it went there is what it goes
  while (Date.now() - t0 < MOTOR_MOST_MS && Math.abs(went) < asked && !ended) {
    await v.page.waitForTimeout(SETTLE_POLL);
    ({ went, ended } = await v.page.evaluate(() => {
      const w = window as any;
      return { went: w.sweepTurned(w.sweepOutput ?? -1) ?? 0, ended: !!w.sweepEnded };
    }));
  }
  const ms = Date.now() - t0;
  const moved = (await v.page.evaluate((pairs) => {
    const k = (window as any).kinebrick;
    k.interaction.pauseMotor(true);
    (window as any).sweepUnwatch();
    const before = (window as any).sweepBefore;
    const now = k.matrices();
    const frame = k.mech.bodyOf.indexOf(0);
    const out = pairs.map(([a, b]: number[]) => {
      const ref = b >= 0 ? b : frame;
      const x = before[ref].clone().invert().multiply(before[a]);
      const y = now[ref].clone().invert().multiply(now[a]);
      const e = x.clone().invert().multiply(y).elements;
      const ldu = Math.hypot(y.elements[12] - x.elements[12], y.elements[13] - x.elements[13], y.elements[14] - x.elements[14]);
      const deg = (Math.acos(Math.max(-1, Math.min(1, (e[0] + e[5] + e[10] - 1) / 2))) * 180) / Math.PI;
      return [Math.round(ldu * 100) / 100, Math.round(deg * 100) / 100];
    });
    k.kin.restore((window as any).sweepSnap);
    return out;
  }, parts.map((m) => [m.part, m.against]))) as [number, number][];
  return { went, ms, moved };
}

// The rows of `before` (from where(parts)) for the parts `want`, then the frame's, as moved() takes them.
// The way an "along" stroke goes (decision 509): the travel on the screen, as the control's own joint
// turns, of the point the pointer grabs (interaction.hitAt where aim() put it), as a unit vector in
// pixels; null where the pointer finds no part of the control's body there or the point doesn't move
// on the screen. For a part that turns, the way differs from point to point: handWays takes it at the
// part's fastest point, and the 8862's function 9 grabbed near its axle went 79 degrees off its travel.
async function wayAtGrab(v: Viewer, control: number): Promise<[number, number] | null> {
  const [x, y] = v.pointer();
  return v.page.evaluate(({ control, x, y }) => {
    const k = (window as any).kinebrick;
    const kin = k.kin;
    const body = k.mech.bodyOf[control];
    const hit = k.interaction.hitAt(x, y);
    if (!hit || k.mech.bodyOf[hit.part] !== body) return null;
    const link = kin.parentLink(body);
    const motion = link ? kin.jointMotion(link.joint, false) : null;
    if (!motion) return null;
    const vel = kin.pointVelocity(motion, body, hit.point).sub(kin.pointVelocity(motion, 0, hit.point));
    if (vel.length() < 1e-6) return null;
    const world = (p: any) => p.clone().applyMatrix4(k.setup.ldrawSpace.matrixWorld);
    const r = k.setup.renderer.domElement.getBoundingClientRect();
    const px = (p: any) => { const q = world(p).project(k.setup.camera); return [r.left + ((q.x + 1) / 2) * r.width, r.top + ((1 - q.y) / 2) * r.height]; };
    const a = px(hit.point), b = px(hit.point.clone().addScaledVector(vel.normalize(), 30));
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return len > 1 ? ([(b[0] - a[0]) / len, (b[1] - a[1]) / len] as [number, number]) : null;
  }, { control, x, y });
}

// One stroke of a way (see handWays), the pointer on the control. The way of an "along" stroke is taken afresh at each stroke,
// where the hand grabs (decision 509); `off` is its angle from the way that handWays took at the part's fastest point.
async function handStroke(v: Viewer, control: number, w: HandWay): Promise<{ dx: number; dy: number; off?: number | null }> {
  if (w.kind === 'round') {
    await v.press();
    await v.turn(control, w.amount);
    return { dx: 0, dy: 0 };
  }
  let [dx, dy] = [w.dx, w.dy];
  let off: number | null | undefined;
  if (w.kind === 'along') {
    const at = await wayAtGrab(v, control);
    if (at) [dx, dy] = [Math.sign(w.amount) * HAND_PUSH * at[0], Math.sign(w.amount) * HAND_PUSH * at[1]];
    off = at ? round((Math.acos(Math.max(-1, Math.min(1, (at[0] * w.dx + at[1] * w.dy) * Math.sign(w.amount) / HAND_PUSH))) * 180) / Math.PI) : null;
  }
  await v.press();
  await v.push(dx, dy);
  return { dx, dy, off };
}

// The drags a person makes on a control (decision 329): round its middle on the screen, each way,
// where it turns like a knob (Kinematics.turnsLikeAKnob); straight along the way its fastest point
// goes as its own joint turns, each way, where it has one (the screen direction of that point's
// velocity, as wayOnJoint in push.ts gives it); the four fixed pushes where neither applies.
// `n`: which of the four fixed pushes, which have one kind and one amount.
type HandWay = { kind: 'round'; amount: number } | { kind: 'along' | 'push'; amount: number; dx: number; dy: number; n?: number };
async function handWays(v: Viewer, control: number): Promise<HandWay[]> {
  const found = await v.page.evaluate((control) => {
    const k = (window as any).kinebrick;
    const kin = k.kin;
    const body = k.mech.bodyOf[control];
    const link = kin.parentLink(body);
    const knob = link !== null && kin.turnsLikeAKnob(body);
    const motion = link ? kin.jointMotion(link.joint, false) : null;
    let along: [number, number] | null = null;
    if (motion) {
      const M = k.matrices()[control];
      const V = k.setup.camera.position.constructor;
      const mid = new V().setFromMatrixPosition(M);
      let best: any = null;
      for (const c of [-1, 0, 1, 2]) for (const s of [1, -1]) {
        const g = c < 0 ? mid.clone() : mid.clone().addScaledVector(new V().setFromMatrixColumn(M, c).normalize(), 20 * s);
        const vel = kin.pointVelocity(motion, body, g).sub(kin.pointVelocity(motion, 0, g));
        if (!best || vel.length() > best.vel.length()) best = { g, vel };
      }
      if (best && best.vel.length() > 1e-6) {
        const world = (p: any) => p.clone().applyMatrix4(k.setup.ldrawSpace.matrixWorld);
        const r = k.setup.renderer.domElement.getBoundingClientRect();
        const px = (p: any) => { const q = world(p).project(k.setup.camera); return [r.left + ((q.x + 1) / 2) * r.width, r.top + ((1 - q.y) / 2) * r.height]; };
        const a = px(best.g), b = px(best.g.clone().addScaledVector(best.vel.normalize(), 30));
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len > 1) along = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      }
    }
    // A control that slides (as the check's slideOf has it: no parent link, one slide and only
    // hinges besides): along its slide's way on the screen, as the check pushes it along the slide
    // (decision 365). Pushed only the four fixed ways, the 8838's fork rod steered the fork.
    if (!along && !link && !kin.frames.includes(body)) {
      const own = k.mech.joints.filter((j: any) => j.bodyA === body || j.bodyB === body);
      const slides = own.filter((j: any) => j.kind === 'slide');
      if (slides.length === 1 && own.every((j: any) => j === slides[0] || j.kind === 'revolute')) {
        const j = slides[0];
        const other = j.bodyA === body ? j.bodyB : j.bodyA;
        const dir = j.to.clone().sub(j.from).normalize().transformDirection(kin.poses[other]);
        const V = k.setup.camera.position.constructor;
        const mid = new V().setFromMatrixPosition(k.matrices()[control]);
        const world = (p: any) => p.clone().applyMatrix4(k.setup.ldrawSpace.matrixWorld);
        const r = k.setup.renderer.domElement.getBoundingClientRect();
        const px = (p: any) => { const q = world(p).project(k.setup.camera); return [r.left + ((q.x + 1) / 2) * r.width, r.top + ((1 - q.y) / 2) * r.height]; };
        const a = px(mid), b = px(mid.clone().addScaledVector(dir, 30));
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len > 1) along = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      }
    }
    return { knob, along };
  }, control);
  const ways: HandWay[] = [];
  if (found.knob) ways.push({ kind: 'round', amount: HAND_TURN }, { kind: 'round', amount: -HAND_TURN });
  if (found.along) for (const s of [1, -1]) ways.push({ kind: 'along', amount: s, dx: s * HAND_PUSH * found.along[0], dy: s * HAND_PUSH * found.along[1] });
  if (!ways.length) for (const [i, [dx, dy]] of PUSHES.entries()) ways.push({ kind: 'push', amount: 1, n: i + 1, dx, dy });
  return ways;
}

async function pick(_v: Viewer, before: number[][], parts: number[], want: number[]): Promise<number[][]> {
  return [...want.map((p) => before[parts.indexOf(p)]), before[before.length - 1]];
}

function round(x: number) {
  return Math.round(x * 1000) / 1000;
}

// Whether the viewer opens the model: null if it does, else what the page said (an error thrown
// while loading, or that it never got ready).
async function opens(file: string): Promise<string | null> {
  const browser = await chromium.launch(LAUNCH);
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
    let error: string | null = null;
    page.on('pageerror', (e) => { error ??= e.message; });
    await page.goto(`${base}/?file=${encodeURIComponent(file)}&option=debug,plain${LIBRARY}${VIEWER_SETTINGS}`);
    for (let t = 0; t < 300; t++) {
      if (error) return `does not open in the viewer: ${String(error).slice(0, 200)}`;
      if (await page.evaluate(() => { const k = (window as any).kinebrick; return !!(k && k.kin && k.kin.poses.length > 0); })) return null;
      await page.waitForTimeout(1000);
    }
    return 'does not open in the viewer: not ready after 300 s';
  } finally {
    await browser.close();
  }
}

// The collision stops judged (decision 252): for each control a collision stopped, whether the real
// part turns without end (then the function is not shown, however far its parts moved first), or
// has an end with a travel of SHORT or less both ways, or by hand a slide of a stud or less (then the
// booklet decides, by hand, in judged.json), or neither (the stop stands).
// The check's collision stops for a function (its record's collisionStops: control by place, way,
// the two parts, how far), read from the set's file; [] where it has none.
function checkStopsOf(key: string): number[][] {
  if (!checkStopsRead.has(key)) {
    const [set, n] = key.split(' ');
    const file = `data/sets/${set}.json`;
    const stored = existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')).generated?.functions?.[Number(n) - 1] : undefined;
    checkStopsRead.set(key, (stored ? foundOf(stored)?.collisionStops : undefined) ?? []);
  }
  return checkStopsRead.get(key)!;
}

function judge(key: string, fn: any, line: Record<string, any>): Record<string, any> {
  const A = line.A as any[];
  const stoppedA = [...new Set(A.filter((a) => a.stops.length).map((a) => a.control as string))];
  // A control that A's turn does not turn (0 each way: a part the viewer's turnPart can't take, which
  // a hand pushes along), whose way a collision ends in the check: the hand's stops judge it (the
  // orchestrator's order of 2026-12-10, decision 723 (6b)), as the step past the check's stop does
  // for a control A turns. Its travel is the most the hand turned it (controlWent, degrees). The
  // 8002's functions 1 and 6 and the 8285's function 5, judged not shown by hand, were recorded as
  // shown, since A, turning nothing, met no stop. A control that slides is judged by its slide (see handTravel).
  const controls: string[] = [fn.control ?? []].flat();
  const checkStops = checkStopsOf(key);
  const byHandStops = ((line.B ?? []) as any[]).filter((b) => typeof b.control === 'string' && b.seen && b.stops?.length && !stoppedA.includes(b.control) && A.some((a) => a.control === b.control) && A.filter((a) => a.control === b.control).every((a) => Math.abs(a.went) < 0.01) && checkStops.some((c) => controls[c[0]] === b.control));
  const stopped = [...stoppedA, ...byHandStops.map((b) => b.control as string)];
  if (!stopped.length) return line;
  const kinds: string[] = fn.mechanisms ?? [];
  const { kinds: endlessOnes, endless } = endlessKinds(kinds, fn.moves);
  const words = [...new Set(((fn.does as string).match(ENDLESS_WORDS) ?? []).map((w) => w.toLowerCase()))];
  const stopsJudged = stopped.map((control) => {
    const hand = byHandStops.find((b) => b.control === control);
    const travel = hand ? handTravel(hand.controlWent) : null;
    const ways = hand ? [] : A.filter((a) => a.control === control);
    const at = travel ? `${travel.went} by hand (${hand.stops.join(', ')})` : ways.filter((a) => a.stops.length).map((a) => `${a.way > 0 ? '+' : '-'}${Math.abs(a.went)} rad (${a.stops.join(', ')})`).join('; ');
    const short = travel ? travel.short : ways.every((a) => Math.abs(a.went) <= SHORT);
    // Judged so only where the stopped control is itself a part that turns without end
    // (endlessPart, decision 282): a lever at the end of its travel stands.
    // A ground stop (a part would go below the ground) is named as one, not as two parts that met.
    const ground = hand ? hand.stops.some((x: string) => x.startsWith('ground')) : ways.some((a) => a.stops.some((x: string) => x.startsWith('ground')));
    if (endless && endlessPart(control.split(' ').slice(1).join(' '))) return { control, judged: 'not shown', ...(hand ? { byHand: true } : {}), ...(ground ? { ground: true } : {}), why: `turns without end (kinds ${endlessOnes.join(', ') || kinds.join(', ')}; the text says: ${words.join(', ') || 'nothing more'}), but ${ground ? 'the ground' : 'a collision'} stops it at ${at}` };
    if (short) return { control, judged: 'to compare with the booklet', ...(hand ? { byHand: true } : {}), why: `a travel of ${travel ? travel.limit : `${SHORT} rad`} or less each way, stopped at ${at}` };
    return { control, judged: 'stands', ...(hand ? { byHand: true } : {}), why: `stopped at ${at}; kinds ${kinds.join(', ') || 'none'}` };
  });
  const byHand = judged[key];
  let stopVerdict = stopsJudged.some((s) => s.judged === 'not shown') ? 'not shown' : stopsJudged.some((s) => s.judged === 'to compare with the booklet') ? 'not decided' : 'shown';
  if (byHand && stopVerdict === 'not decided') stopVerdict = byHand.stop;
  const out: Record<string, any> = { ...line, stopsJudged, stopVerdict, ...(byHand ? { byHand } : {}), moved: { verdict: line.verdict, ...(line.why ? { why: line.why } : {}) } };
  if (stopVerdict === 'not shown' && line.verdict === 'shown') {
    out.verdict = 'not shown';
    out.why = [line.why, `a collision stops a control: ${stopsJudged.filter((s) => s.judged !== 'stands').map((s) => `${s.control}: ${s.why}`).join('; ')}${byHand ? ` (${byHand.why}${byHand.page ? `, ${byHand.page}` : ''})` : ''}`].filter(Boolean).join('; ');
  }
  if (stopVerdict === 'not decided' && line.verdict === 'shown') out.verdict = 'not decided';
  if (stopVerdict === 'not decided') out.why = [out.why, `not decided: ${stopsJudged.filter((s) => s.judged === 'to compare with the booklet').map((s) => `${s.control}: ${s.why}`).join('; ')}`].filter(Boolean).join('; ');
  return out;
}
