// The card's switching test (Erik's reports of 2026-12-12 on the 42029: Play on one row while another
// played, or was paused, left the first moving and the second not): each packed model opened as the
// model menu opens it (?model=<name>, as menu.ts), and on its card, where it lists two rows or more,
// two switches, each from Reset:
//   1. playing: row A plays for PLAY_MS, then Play on row B;
//   2. paused: B plays for PLAY_MS and is paused, then Play on row C (a row with first steps or a
//      shift where the card has one, else the next row).
// A switch passes where, from the click on the new row for WATCH_MS: the earlier row's control does
// not move against the frame by MOVED more than the new row moves it when played alone from Reset
// (measured first), each control that the new row alone moves in that time goes the least share of that way or more
// (see leastWays in places.ts; within WAIT_MS of the end of its first
// steps, shift or pin search, and from there; for a motor, the part it keeps turning; for a control on the frame,
// against the part it moves against, see measuredAgainst), and the card marks the new row as the one playing from the
// click on. Not covered: an earlier row whose control is itself on the frame. It is measured against the
// frame, where it cannot move, so if such a row goes on after the switch, this test does not see it. Pairs where the earlier row's control is one the new row lists to move (or the other way)
// are passed over: there it moves by right. A switch that fails is played once more, after the model's
// others, and counts where it fails twice. Prints a line a switch, with how far each control of the new row went of how
// far it goes alone and the middle length of a frame in both, and a sum; with --pairs it also writes
// each set's record, which the green rule reads (see below).
// And, since Play on another row puts back only what the earlier row set (src/row-settings.ts; Erik's
// report of 18 December 2026 on the 8258, whose turntable went back as loaded when the boom was
// played): the parts the earlier row lists to move, other than its first-step controls and what the
// new row lists, must stand where the earlier row left them (as its control must), each against the part
// the list measures it against, after an air row from when its lever is home (see leftStanding in places.ts); and each control
// the earlier row's first steps set, which the new row does not set or list, must be back at its
// place as loaded: on the frame, or on the part that carries it, where the earlier row moved that (see carrierOf
// and offPlace in places.ts), or on the part that carries it of those the new row moves. Three things may go home as the
// new row plays, to their places as loaded and nowhere else: what the earlier row left pressed on a spring, where the
// new row works a spring (see springsOut), what a part that its first steps slid out goes through (see lockedBy), and its
// own control, with what that carries, where the page says that it turned it home (see wentHome).
// A verdict of its own, neither passed nor failed: "blocked by what the earlier row left", where each control that
// comes short met, at an end of its way, something that it does not meet when the row is played alone, where it goes
// further that way, and at the other end met something too, or went as far as alone (see notePlayed and leftInWay in
// places.ts). What a motor moved stays where it is, so that is the model's own
// way: the 8245's row 2 rolls the buggy 106 LDU, to where its p38 stands in the way of row 8's arm p242, and the 8063,
// steered hard over, runs into its trailer (30 December 2026). A fault may look the same (a part put back inside
// another), so scripts/gate-close.ts lists every such pair, to be read at each gate.
// The page must show the model asked for, and its card the rows expected: else the
// model fails.
//
//   npx tsx scripts/drags/switch.ts <viewer> [<set>... | <file>...] [--settings | --pairs] [--jobs <n>]
//
// <file>: a model file as its set's record names it ("omr/42082-1 Rough Terrain Crane.mpd"), opened by
// ?file= with the parts in ldraw/: for a model that is not packed.
// --settings: in place of the two switches, every row that sets something before its motor (first
// steps, a lift, held parts) played for PLAY_MS, then Play on another row apart from it.
// --pairs: every ordered pair of rows where the earlier one leaves something standing: it sets something
// before its motor (as --settings, or pins its Shift press frees), or it is an air row, whose lever stands
// worked, or it steers, and is then left as far over as it goes (STEER_MS at most), so that the next row
// starts on a car in a corner (see pair-rule.ts). A steering that a motor works is also left at its other end,
// where it leaves a spring squeezed if it ever does (see playFar). Two switches a model missed the 8258's engine row after its steering row, which did not start (the third worker's report of 22 December 2026).
// The pairs the rule above passes over (one row's control moved by the other by right) are played too, and
// only asked whether the new row starts and is marked.
// 568 pairs over the 76 packed models take 16 to 18 minutes with --jobs 5 (22 December 2026).
// The record of a set, once every packed model of it was tested, goes to KB_PAIRS_OUT (a folder) or
// data/pairs (never written by hand): the rows its card listed, how many pairs were played, and those
// that failed twice (see pairFaults in scripts/green.ts), or at first only (see failedOnce there). None with KB_SWITCH_PAIRS, which plays some only.
// Rows that turn one control in one way are left out (PanelRow.group): one motor plays them all, and Play on
// another of them pauses it.
// --jobs: how many models at once (1 unless given), each in its own browser.
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { chromium, type Page } from 'playwright';
import { panelsOf, type PanelRow } from '../../src/panel-rows.ts';
import { motorWorks, pairsOf, steers as steersBy } from './pair-rule.ts';
import { LAUNCH } from './drag.ts';
import { listenTo, thrownIn } from './page-errors.ts';
import { type Blocked, blockedWords, modelName, type Pairs } from '../green.ts';
import { openModel, viewerAt } from './open-page.ts';
import { carrierOf, Followed, leastWays, leftInWay, leftStanding, lists, lockedBy, madeRoom, middleFrame, moved, MOVED, offPlace, notePlayed, placesOf, type Played, type Seen, SPRING_PRESSED, springsOut, turnedHome, wentHome } from './places.ts';
import { ROOM_TURN } from '../../src/first-steps.ts';

const PLAY_MS = 1500;
const AIR_MS = 10_000;
const WATCH_MS = 2500;
const WAIT_MS = 10_000;
const STEPS_MS = 180_000; // the most a row's first steps may take, which count towards none of the times above (the 42082's take 45 s)
const BACK = 0.05; // how far from its place as loaded a first-step control may stand once put back (LDU for a ring, radians for a turned control)
const LOAD_MS = 600_000;
const STEER_MS = 8000; // how long a steering row may take to its furthest
const ROUNDS = 10; // how many rounds at most a steering that a motor works plays before a pair leaves it at its other end
const SPRING_LEFT = 0.2; // how far off its rest a spring then stands, in LDU, to count as squeezed by the steering
const buttons = 'ul.mechanisms li:not(.cannot) button.play';

const base = viewerAt(process.argv[2] ?? 'http://localhost:5174');
const jobs = process.argv.includes('--jobs') ? Number(process.argv[process.argv.indexOf('--jobs') + 1]) : 1;
const asked = process.argv.slice(3).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--jobs');
const files = asked.filter((a) => a.includes('/'));
const named = asked.filter((a) => !a.includes('/'));
const allPairs = process.argv.includes('--pairs');
const withSettings = process.argv.includes('--settings');
const read = (p: string) => JSON.parse(readFileSync(p, 'utf-8'));
const packed = new Set(Object.keys(read(join('packed', 'models.json'))));
const holds = read('data/holds.json');
const kinds = read('data/mechanisms.json').kinds;
const roles = read('data/roles.json');

// Each packed model with the rows its card lists, as the site lists them.
const models: { set: string; name: string; address: string; rows: PanelRow[]; steers: Set<number>; motored: Set<number> }[] = [];
// What --pairs found of each model, by set; a card of one row or none has no pair to play.
const found = new Map<string, Pairs['models']>();
for (const f of readdirSync('data/sets').filter((x) => /^\d.*\.json$/.test(x))) {
  const set = f.replace(/\.json$/, '');
  if (named.length && !named.includes(set) && !files.length) continue;
  const record = read(join('data/sets', f));
  if (!(record.generated?.functions ?? []).length) continue;
  const viewer = existsSync(`data/viewer/${f}`) ? read(`data/viewer/${f}`) : null;
  const played = existsSync(`data/panel/${f}`) ? read(`data/panel/${f}`) : null;
  for (const [file, panel] of panelsOf(set, record, viewer, holds, kinds, played)) {
    const byFile = files.includes(file);
    if (asked.length && !byFile && !named.includes(set)) continue;
    const name = byFile ? file : modelName(file);
    const address = byFile ? `file=${encodeURIComponent(file)}&library=/ldraw/` : `model=${encodeURIComponent(name)}`;
    // Which of its rows steer, by what the set's list says of them, and which a motor works.
    const steers = new Set(panel.rows.map((row) => row.n).filter((n) => steersBy(record, n)));
    const motored = new Set(panel.rows.map((row) => row.n).filter((n) => motorWorks(record, n, roles)));
    if (!byFile && !packed.has(name)) continue;
    if (panel.rows.length >= 2) models.push({ set, name, address, rows: panel.rows, steers, motored });
    else found.set(set, [...(found.get(set) ?? []), { model: modelName(file), rows: panel.rows.map((row) => row.n), pairs: 0, fails: [], blocked: [], once: [] }]);
  }
}
console.log(`${models.length} models with two rows or more`);
for (const f of files) if (!models.some((m) => m.name === f)) console.log(`${f}: no set's record names this file, or its card lists fewer than two rows`);

const poseOf = async (page: Page, part: number, against = -1) => ((await page.evaluate(placesOf([[part, against]]))) as number[][])[0];
const marked = (page: Page, i: number) => page.evaluate(([sel, k]) => (document.querySelectorAll(sel as string)[k as number] as HTMLElement).classList.contains('on'), [buttons, i] as const);
const click = (page: Page, i: number) => page.locator(buttons).nth(i).click({ timeout: LOAD_MS });

// Whether a row is still at what it does before its motor (its first steps, a search for pins), and a
// wait until it is done: its note ends in "…" meanwhile.
const waitingRow = (i: number) => `(() => { const n = document.querySelectorAll('${buttons}')[${i}].closest('li').querySelector('.note'); return !n.hidden && n.textContent.endsWith('…'); })()`;
// The same as long as none of its controls has started: a row of several looks for pins between two of them too, and
// what the first has done by then counts (the page's cardTurn is null until the first starts, and for a row of one).
const beforeControls = (i: number) => `(${waitingRow(i)} && !window.kinebrick.cardTurn())`;
const ready = async (page: Page, i: number) => void (await page.waitForFunction(`!${waitingRow(i)}`, null, { timeout: STEPS_MS }));

const stillWaits = async (page: Page, i: number) => (await page.evaluate(waitingRow(i))) as boolean;
const asPlayed = async (page: Page) => (await page.evaluate('window.asPlayed')) as Played;
const frameLength = async (page: Page) => middleFrame((await page.evaluate('window.frameTimes')) as number[]);

// How far row `to`, played alone from Reset, moves each part that a row of the card names, by "part,against", and
// each control it works (`controls`, measured as `seen`, see controlsOf), from when its first steps are done; and what
// those met on their way (`played`, see notePlayed). A row of several controls may work one after the other: it is
// watched until each has moved, and as long again as a row of one, for on a slow page the second had not begun by
// then, and what rides on it seemed to stray once it moved after another row (the front wheels p438 of the 8880 and
// p1296 of the 42039, 30 December 2026). The parts too are measured at every frame. How far the `controls` went is as of
// WATCH_MS all the same: that is what the row is asked for after another, and one that comes later may not come in time then.
type Alone = { parts: Map<string, number>; controls: number[]; seen: Seen[]; played: Played; frame: number };
async function movesAlone(page: Page, rows: PanelRow[], to: number): Promise<Alone> {
  stage(`fn${rows[to].n} alone`);
  const parts = rows.flatMap((r): Seen[] => [[r.control, -1], ...r.moves]);
  const poses = () => page.evaluate(placesOf(parts)) as Promise<number[][]>;
  const controls = await controlsOf(page, rows[to]);
  const before = await poses();
  const most = parts.map(() => 0);
  await page.evaluate(notePlayed(controls, beforeControls(to), parts));
  await click(page, to);
  const asked = Date.now();
  let t0 = asked;
  let begun = controls.length > 1 ? Infinity : 0; // when the last of several controls was seen to have moved
  let inTime: number[] | null = null;
  for (;;) {
    (await poses()).forEach((q, k) => (most[k] = Math.max(most[k], moved(before[k], q))));
    await page.waitForTimeout(200);
    const waits = await stillWaits(page, to);
    const went = (await asPlayed(page)).went.slice(0, controls.length);
    if (begun === Infinity && went.every((by) => by >= MOVED)) begun = Date.now();
    if (waits && Date.now() - asked < STEPS_MS) {
      t0 = Date.now();
      continue;
    }
    if (Date.now() - t0 >= WATCH_MS) inTime ??= went;
    if (Date.now() - Math.max(t0, begun) >= WATCH_MS || Date.now() - t0 >= WAIT_MS) break;
  }
  const [played, frame] = [await asPlayed(page), await frameLength(page)];
  const byFrame = played.went.slice(controls.length);
  return { parts: new Map(parts.map((p, k) => [String(p), Math.max(most[k], byFrame[k])])), controls: inTime ?? played.went.slice(0, controls.length), seen: controls, played, frame };
}

// The part that a row's motor turns, where its control is one: the housing itself stands still. Else the control.
async function turnedPart(page: Page, control: number): Promise<number> {
  const turned = (await page.evaluate(`(() => { const k = window.kinebrick; return k.mech.roles[${control}] === 'motor' ? k.mech.bodies[k.firstSteps.stepBody(k, ${control})].parts[0] : -1; })()`)) as number;
  return turned >= 0 ? turned : control;
}

// How far each spring stands off its rest, in LDU.
const SPRINGS_OFF = `(() => { const { kin, mech } = window.kinebrick; return mech.joints.flatMap((j, i) => (j.spring && j.kind === 'slide' ? [Math.abs(kin.slideOffset(i) - j.spring.rest)] : [])); })()`;

// The row playing left as far over as it goes: until its control, having turned, turns back. A motor's by what it
// turns: by its housing, which has no joint, the 42124's steering played its whole STEER_MS and was left anywhere, so
// that its pairs failed at one run and passed at the next (31 December 2026).
// `back`: left at its other end instead, at the first round that leaves a spring there further from its rest than it
// was before the row, or else after ROUNDS. Which rounds do so hangs on the frames' lengths: the 42124's steering
// squeezed its front springs in about every other one, and in some runs not before the sixth.
// Tells where it had to leave the row elsewhere, as no turn back came within STEER_MS, or null.
async function playFar(page: Page, row: PanelRow, back: boolean): Promise<string | null> {
  const control = await turnedPart(page, row.control);
  const angle = () => page.evaluate(`(() => { const k = window.kinebrick; const l = k.kin.parentLink(k.mech.bodyOf[${control}]); return l ? k.kin.jointAngles[l.joint] : 0; })()`) as Promise<number>;
  const springs = () => page.evaluate(SPRINGS_OFF) as Promise<number[]>;
  const springsAt = back ? await springs() : [];
  let furthest = await angle(); // the way it goes now
  let way = 0;
  let ends = 0;
  for (let t0 = Date.now(); Date.now() - t0 < STEER_MS; await page.waitForTimeout(50)) {
    const now = await angle();
    if ((now - furthest) * way > 0) furthest = now;
    if (Math.abs(now - furthest) <= 0.02) continue;
    if (way) {
      ends++;
      if (!back || ends === 2 * ROUNDS) return null;
      if (ends % 2 === 0 && (await springs()).some((off, i) => off - springsAt[i] > SPRING_LEFT)) return null;
      t0 = Date.now();
    }
    way = Math.sign(now - furthest);
    furthest = now;
  }
  return `the steering was left where it stood after ${STEER_MS / 1000} s without a turn back (${ends} before)`;
}

// The part a row's control is measured against: the frame (-1), or, where the control is itself on the frame and so
// cannot move against it, what the Play test measures it against (see panel.ts): the part the list measures it
// against, or else the first part, not on the frame, that a listed part moves against (the 8419's p212: its
// switch failed at gate 762 on "the new row's control did not move").
async function measuredAgainst(page: Page, row: PanelRow, control: number): Promise<number> {
  const own = row.moves.find(([p, a]) => p === control && a >= 0);
  if (own) return own[1];
  const onFrame = (part: number) => page.evaluate(`window.kinebrick.mech.bodyOf[${part}] === 0`) as Promise<boolean>;
  if (await onFrame(control)) for (const [, a] of row.moves) if (a >= 0 && !(await onFrame(a))) return a;
  return -1;
}

// The controls a row works, the first first.
const controlParts = (row: PanelRow): number[] => [...new Set([row.control, ...(row.controls ?? []).map((c) => c.part)])];

// Each of them as it is measured. A motor's housing does not turn, so a part of
// what turns in it is measured in its place (as panel.ts measures such a row): the 42109's, 8258's and 9397's
// switches failed on "the new row's control did not move" with the motor's output turning (18 December 2026). The
// earlier row's control is still measured as listed, so a motor row played first is not seen to go on.
async function controlsOf(page: Page, row: PanelRow): Promise<Seen[]> {
  const of: Seen[] = [];
  for (const part of controlParts(row)) {
    const turned = await turnedPart(page, part);
    of.push(turned !== part ? [turned, -1] : [part, await measuredAgainst(page, row, part)]);
  }
  return of;
}

// Waits, AIR_MS at most, till the air moves one of `parts`. An air row's lever goes to and fro and waits at each end for the
// air, so that no air flows while it is between two places: 1.5 s after their start the levers of the 8851's rows 1 and 3
// and the 8049's row 4 were there, and a switch at that moment can't show a cylinder that goes on after it.
async function airWorks(page: Page, parts: Seen[]) {
  const places = () => page.evaluate(placesOf(parts)) as Promise<number[][]>;
  let was = await places();
  for (const since = Date.now(); Date.now() - since < AIR_MS; ) {
    await page.waitForTimeout(100);
    const now = await places();
    if (now.some((pose, k) => moved(was[k], pose) >= 0.1)) return;
    was = now;
  }
}

// One switch: from `from` (playing, or paused) to `to`. `why` it fails, null where it passes; `blocked`: what is in the new row's
// way, where that is all that is wrong; and how far each control of
// the new row went, of how far it goes when that row is played alone.
async function switchTo(page: Page, rows: PanelRow[], from: number, to: number, pause: boolean, alones: Map<number, Alone>, far: 'end' | 'back' | null = null): Promise<{ why: string | null; blocked: Blocked[]; went: string }> {
  // How far the new row alone, from Reset, moves the earlier row's control (a coupling the model has
  // by right: the 42029's steering wheel, which its list says steers nothing, turns the steering
  // gear's upright axle): the switch may move it that much, and MOVED more.
  await page.click('#reset', { timeout: LOAD_MS });
  await page.waitForTimeout(300);
  // The earlier row's first-step controls that the new row neither sets nor lists: back as loaded
  // after the switch. And up to four of the parts it lists to move, its first-step controls and what
  // the new row lists or sets left out: where the earlier row left them after the switch.
  const sets = (row: PanelRow, part: number) => (row.first ?? []).some((f) => f.control === part);
  // Nor a row's own control that a step turned: its motor turned it on, and it stays (see toPutBack).
  const own = (f: { control: number; slide?: boolean }) => !f.slide && f.control === rows[from].control;
  // One that a step slid goes back along its slide, and keeps the turn that its motor gave it: its turn is
  // asked to stay, and its place to be back (the 8837's knob, pulled up 16 LDU and then turned).
  const slidOwn = (rows[from].first ?? []).some((f) => f.slide && f.control === rows[from].control);
  const selectors = [...new Set((rows[from].first ?? []).filter((f) => !own(f)).map((f) => f.control))].filter((p) => !sets(rows[to], p) && !lists(rows[to], p));
  // Each against the part the list measures it against: the 8258's upper boom's actuator stands still
  // against its housing while the lower boom, the next row, carries both.
  const left = leftStanding(rows[from], rows[to]);
  // Not the parts that hang on one of the earlier row's first-step controls: they go back with it
  // when the switch puts it back (the 952's harrow on its hitch lever, 19 December 2026). Found by
  // doing those steps here, from the model as loaded, with the viewer's own first-step code, and
  // seeing which of the parts they move; then Reset. (A slid step, and a control that friction
  // pins hold, are not tried.)
  const turnedFirst = (rows[from].first ?? []).filter((f) => !f.slide && !sets(rows[to], f.control));
  if (left.length && turnedFirst.length) {
    const before = await Promise.all(left.map(([p, against]) => poseOf(page, p, against)));
    for (const f of turnedFirst) await page.evaluate(`window.kinebrick.firstSteps.shiftOrTurnFirst(window.kinebrick, ${f.control}, ${f.by ?? 0}, ${f.place ?? null})`);
    const hung = new Set<number>();
    for (const [k, [p, against]] of left.entries()) if (moved(before[k], await poseOf(page, p, against)) >= MOVED) hung.add(p);
    for (let k = left.length - 1; k >= 0; k--) if (hung.has(left[k][0])) left.splice(k, 1);
    await page.click('#reset', { timeout: LOAD_MS });
    await page.waitForTimeout(300);
  }
  // Measured once for each new row, for every part any row of the card names.
  if (!alones.has(to)) alones.set(to, await movesAlone(page, rows, to));
  const coupled = alones.get(to)!.parts.get(`${rows[from].control},-1`)!;
  const leftCoupled = left.map((x) => alones.get(to)!.parts.get(String(x))!);
  await page.click('#reset', { timeout: LOAD_MS });
  await page.waitForTimeout(300);
  const carriers = new Map<number, number[]>();
  const setAt = new Map<number, number[][]>(); // each against the frame, and against what carries it: of the earlier row, and of the new
  const placed = async (p: number) => (await page.evaluate(placesOf([-1, ...carriers.get(p)!].map((on): Seen => [p, on])))) as number[][];
  for (const p of selectors) {
    carriers.set(p, [(await page.evaluate(carrierOf(rows[from], p))) as number, (await page.evaluate(carrierOf(rows[to], p, true))) as number]);
    setAt.set(p, await placed(p));
  }
  // The earlier row's control and what it moves, as loaded, and which of them a part it slides out goes through.
  const watched: Seen[] = [[rows[from].control, -1], ...left];
  const loadedAt = (await page.evaluate(placesOf(watched))) as number[][];
  const locked = (await page.evaluate(lockedBy(rows[from], watched.map(([p]) => p)))) as boolean[];
  stage(`fn${rows[from].n}`);
  await click(page, from);
  await ready(page, from);
  let late: string | null = null;
  if (far) late = await playFar(page, rows[from], far === 'back');
  else await page.waitForTimeout(PLAY_MS);
  if (rows[from].air) await airWorks(page, left);
  if (pause) {
    await click(page, from);
    await page.waitForTimeout(300);
  }
  // The same parts as alone: asked again, a motor's may be another, further from its axis, as the model was read afresh.
  const { controls: alone, seen: controls, played: playedAlone, frame: frameAlone } = alones.get(to)!;
  const least = leastWays(alone);
  stage(`fn${rows[to].n} after it`);
  // The click and the two controls' poses in one task of the page, so that the earlier row's motor
  // can't move its control between the reading and the click.
  const { at: [fromAt, ...leftAt], out } = (await page.evaluate(`(() => {
    ${notePlayed(controls, beforeControls(to))};
    document.querySelectorAll('${buttons}')[${to}].click();
    return { at: ${placesOf([[rows[from].control, -1], ...left])}, out: ${springsOut} };
  })()`)) as { at: number[][]; out: number };
  const follow = { control: new Followed([fromAt]), left: new Followed(leftAt) };
  const asked = Date.now();
  let t0 = asked;
  let toMoved = controls.map(() => 0);
  const enough = () => toMoved.every((by, k) => by >= least[k]);
  let unmarked = false;
  let leverHome = false;
  let flowed = 0; // how far the air still drove them till then, told in the log
  let room: { by: number; moved: number } | null = null; // how far the page turned the earlier row's control to make room, and how far that moved it and the parts left
  for (;;) {
    const { now: [fromPose, ...now], home: shut, made } = (await page.evaluate(`({ now: ${placesOf([[rows[from].control, -1], ...left])}, home: ${turnedHome}.includes(${rows[from].control}), made: ${madeRoom} })`)) as { now: number[][]; home: boolean; made: [number, number][] };
    const fromNow = [slidOwn ? [...fromPose.slice(0, 12), ...fromAt.slice(12)] : fromPose];
    // After an air row, from where they stand once the page says that it turned the lever home: until then, a frame or
    // two after the click, the air still flows (the 8837's boom goes 1.1 LDU in that one frame).
    if (rows[from].air && shut && !leverHome) {
      leverHome = true;
      flowed = follow.left.again(now);
    }
    // And from where the page, once, turned the earlier row's control to make room for a first step (see makesRoomSteps in
    // src/first-steps.ts): a motor that goes on after that still fails.
    const by = made.find(([part]) => part === rows[from].control)?.[1];
    if (by !== undefined && !room) room = { by, moved: Math.max(follow.control.again(fromNow), follow.left.again(now)) };
    follow.control.see(fromNow);
    follow.left.see(now);
    if (!(await marked(page, to))) unmarked = true;
    await page.waitForTimeout(200);
    // Asked last: a page busy with a step answers late, and that time is the step's.
    const waits = await stillWaits(page, to);
    toMoved = (await asPlayed(page)).went;
    if (waits && Date.now() - asked < STEPS_MS) t0 = Date.now();
    else if (Date.now() - t0 >= (enough() ? WATCH_MS : WAIT_MS)) break;
  }
  // Where the new row alone moves the earlier row's control (MOVED or more), how far it goes after the
  // switch turns on the frames' timing (a car rolled by either row): that part of the switch is passed over.
  // What the earlier row left where it stood, and what it had set, once the new row plays.
  const [[fromMoved], leftMoved] = [follow.control.most, follow.left.most];
  const [played, frame] = [await asPlayed(page), await frameLength(page)];
  const settles = rows[to].spring === true && out >= SPRING_PRESSED;
  const endedAt = (await page.evaluate(placesOf(watched))) as number[][];
  const turned = (await page.evaluate(turnedHome)) as number[];
  const home = wentHome(watched.map((_, k) => settles || locked[k]), loadedAt, endedAt, turned.includes(rows[from].control));
  const strayed = left.flatMap(([p], k) => (leftCoupled[k] < MOVED && leftMoved[k] >= MOVED && !home[k + 1] ? [`p${p} by ${leftMoved[k].toFixed(1)}`] : []));
  // Back at its place as loaded: by the viewer's own measure of a first step's control (stepOffset
  // in src/first-steps.ts: a ring's place along its slide in LDU, a turned control's joint in
  // radians), not by its body's pose, which turns with the shaft a ring sits on (the 42039's ring
  // read 132 off while it stood in neutral, 19 December 2026).
  const notBack: string[] = [];
  for (const p of selectors) {
    if (slidOwn && p === rows[from].control) {
      const [was] = setAt.get(p)!;
      const by = moved(was, [...was.slice(0, 12), ...(await poseOf(page, p)).slice(12)]);
      if (by >= MOVED) notBack.push(`p${p}'s place by ${by.toFixed(1)}`);
      continue;
    }
    // One that a step slid is back once its place is, on the frame or on what carries it, however far it has turned
    // since: the 8270's lock pins turn with the wheels on their ends as row 6, its free wheels, plays.
    if ((rows[from].first ?? []).some((f) => f.slide && f.control === p)) {
      const was = setAt.get(p)!;
      const by = offPlace(was, (await placed(p)).map((q, k) => [...was[k].slice(0, 12), ...q.slice(12)]));
      if (by >= MOVED) notBack.push(`p${p}'s place by ${by.toFixed(1)}`);
      continue;
    }
    const off = (await page.evaluate(`Math.abs(window.kinebrick.firstSteps.stepOffset(window.kinebrick, ${p}))`)) as number;
    if (off > BACK) notBack.push(`p${p} off ${off.toFixed(2)}`);
    // And where it is, for a turned one: the viewer counts its joint from 0 again where the step brought
    // gears into mesh and the mechanism was read afresh from there, and then never puts it back (the 952's
    // hitch lever p235, found on 22 December 2026).
    else if (!((await page.evaluate(`!!window.kinebrick.setup.slideOf(${p})`)) as boolean)) {
      const by = offPlace(setAt.get(p)!, await placed(p));
      if (by >= MOVED) notBack.push(`p${p} by ${by.toFixed(1)}, counted as back`);
    }
  }
  const apart = !lists(rows[to], rows[from].control) && !lists(rows[from], rows[to].control);
  const short = controls.flatMap(([p], k) => (toMoved[k] < least[k] ? [`p${p} by ${toMoved[k].toFixed(1)}, alone by ${alone[k].toFixed(1)}`] : []));
  const note = short.length || unmarked ? ((await page.evaluate(`document.querySelectorAll('${buttons}')[${to}].closest('li').innerText`)) as string).replace(/\s+/g, ' ').slice(-140) : '';
  // What stopped the controls that come short.
  const inWay: Blocked[] = [];
  if (short.length) {
    if (process.env.KB_SWITCH_STOPS) console.log(`  after: ${JSON.stringify(played)}\n  alone: ${JSON.stringify(playedAlone)}`);
    for (const [k, [p]] of controls.entries()) {
      const stops = toMoved[k] < least[k] ? leftInWay(played, playedAlone, k) : null;
      if (!stops) continue;
      const names = (await page.evaluate(`${JSON.stringify([[p], ...stops.map((s) => s.met ?? [])])}.map((all) => [...new Set(all)].map((i) => 'p' + i + ' ' + window.kinebrick.parts[i].name.replace(/\\.dat$/i, '')))`)) as string[][];
      const of = (await page.evaluate(`${JSON.stringify(stops.map((s) => s.met ?? []))}.map((met) => [...new Set(met.map((i) => 'p' + Math.min(...window.kinebrick.mech.bodies[window.kinebrick.mech.bodyOf[i]].parts)))])`)) as string[][];
      const tenth = (x: number) => Math.round(x * 10) / 10;
      inWay.push({ control: names[0][0], went: tenth(toMoved[k]), alone: tenth(alone[k]), stops: stops.map(({ why }, way) => ({ met: names[way + 1], of: of[way], why })) });
    }
  }
  // (A row whose every control is blocked stops itself, says so and is marked no more, by right.)
  const blocked = short.length > 0 && inWay.length === short.length ? inWay : [];
  const why = [room && Math.abs(room.by) > ROOM_TURN + 0.01 ? `the page turned the earlier row's control by ${room.by.toFixed(2)} radians to make room, over half a turn` : '', apart && coupled < MOVED && fromMoved >= MOVED && !home[0] ? `the earlier row's control moved ${fromMoved.toFixed(1)}` : '', apart && strayed.length ? `a part the earlier row moved did not stay where it was left (${strayed.join(', ')})` : '', apart && notBack.length ? `a control the earlier row's first steps set is not back at its place as loaded (${notBack.join(', ')})` : '', short.length && !blocked.length ? `the new row's control did not move as it does alone (${short.join('; ')}; the row: "${note}")` : '', unmarked && !(blocked.length && note.includes('it ran into something, both ways')) ? `the card did not mark the new row throughout (the row: "${note}")` : ''].filter(Boolean);
  return { why: why.length ? why.join('; ') : null, blocked, went: controls.map(([p], k) => `p${p} ${toMoved[k].toFixed(1)}/${alone[k].toFixed(1)}`).join(' ') + (flowed >= MOVED ? `; the air went on by ${flowed.toFixed(1)} till its lever was home` : '') + (room ? `; the page turned p${rows[from].control} by ${room.by.toFixed(2)} radians to make room, which moved it or a part left by ${room.moved.toFixed(1)}` : '') + (late ? `; ${late}` : '') + `; frames ${frame.toFixed(1)} ms, alone ${frameAlone.toFixed(1)}` };
}

const started = Date.now();
// KB_SWITCH_STOPS=1 tells what each control met, and when each step of the test began: where a page hangs.
function stage(what: string) {
  if (process.env.KB_SWITCH_STOPS) console.log(`  ${Math.round((Date.now() - started) / 1000)} s: ${what}`);
}
let pairs = 0;
let failed = 0;
let failedOnce = 0; // and not when played again
async function playModel(m: (typeof models)[number]) {
  // Both lists are written where they are empty too, so that a record says that no pair was so.
  type Found = Pairs['models'][number];
  const of: Found & Required<Pick<Found, 'blocked' | 'once'>> = { model: modelName(m.name), rows: m.rows.map((r) => r.n), pairs: 0, fails: [], blocked: [], once: [] };
  found.set(m.set, [...(found.get(m.set) ?? []), of]);
  const browser = await chromium.launch(LAUNCH);
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
    const ear = listenTo(page);
    await openModel(page, `${base}/?${m.address}&option=debug${process.env.KB_SWITCH_OPTIONS ?? ""}`, LOAD_MS);
    await page.waitForFunction(`(document.getElementById('collision-note')?.textContent ?? '') === '' && !!window.kinebrick.collisions() && !window.kinebrick.collisions().waiting`, null, { timeout: LOAD_MS });
    stage('loaded');
    const opening = await ear.take(true);
    if (opening.length) of.errors = opening;
    const rows = m.rows;
    const shown = (await page.evaluate(`({ model: document.getElementById('modelButton').textContent, rows: [...document.querySelectorAll('${buttons}')].map((b) => b.title.replace(/^Play: /, '')) })`)) as { model: string; rows: string[] };
    if (!shown.model.startsWith(m.name)) throw new Error(`the page opened ${shown.model} in its place`);
    if (shown.rows.join('|') !== rows.map((r) => r.name).join('|')) throw new Error(`the card lists ${shown.rows.length} rows (${shown.rows.join(', ')}), not the ${rows.length} expected`);
    const apart = (a: number, b: number) => !lists(rows[b], rows[a].control) && !lists(rows[a], rows[b].control);
    // A, B: the first two rows apart; C: a row with first steps or a shift apart from B, else the next.
    const a = 0;
    const b = rows.findIndex((_, k) => k > a && apart(a, k));
    if (b < 0 && !withSettings && !allPairs) return;
    const c = b < 0 ? -1 : [rows.findIndex((r, k) => k !== b && (r.first?.length || r.shift?.length) && apart(b, k)), rows.findIndex((_, k) => k !== b && k !== a && apart(b, k)), rows.findIndex((_, k) => k !== b && apart(b, k))].find((k) => k >= 0) ?? -1;
    type Pair = [from: number, to: number, pause: boolean, back?: boolean];
    // KB_SWITCH_PAIRS="2:3,8:7p,1b:7" names the switches instead, by function numbers (p: the first paused; b: turned back),
    // each repeated KB_SWITCH_TIMES times.
    const idx = (n: number) => rows.findIndex((r) => r.n === n);
    const named = process.env.KB_SWITCH_PAIRS?.split(',').map((t) => /^(\d+)(b?):(\d+)(p?)$/.exec(t)!).flatMap((m) => Array.from({ length: Number(process.env.KB_SWITCH_TIMES ?? 1) }, () => [idx(Number(m[1])), idx(Number(m[3])), m[4] === 'p', m[2] === 'b'] as Pair));
    // --settings: each row that sets something before its motor, then the first other row apart from it.
    const settings: [number, number, boolean][] = rows.flatMap((r, k) => {
      if (!(r.first?.length || r.lifted || r.held?.length)) return [];
      const other = rows.findIndex((_, j) => j !== k && apart(k, j));
      return other >= 0 ? [[k, other, false] as [number, number, boolean]] : [];
    });
    const alones = new Map<number, Alone>();
    const play = async ([from, to, pause, back]: Pair, again: boolean) => {
      const { why: fails, blocked, went } = await switchTo(page, rows, from, to, pause, alones, !allPairs || !m.steers.has(rows[from].n) ? null : back ? 'back' : 'end');
      const pair = { from: rows[from].n, to: rows[to].n, ...(back ? { back } : {}) };
      // An error thrown while the two played: the switch fails, whatever it showed.
      const errors = await ear.take();
      if (errors.length) (of.errors ??= []).push(...errors.map((e) => ({ ...pair, ...e })));
      const why = [fails, ...thrownIn(errors)].filter(Boolean).join('; ') || null;
      console.log(`${m.name}: ${again ? 'again, ' : ''}${pause ? 'paused' : 'playing'} fn${rows[from].n}${back ? ' (turned back)' : ''} then fn${rows[to].n}${rows[to].first?.length || rows[to].shift?.length ? ' (first steps or shift)' : ''}: ${why ? `fails${again ? ' twice' : ''}: ${why}` : blocked.length ? `blocked by what the earlier row left (${blocked.map(blockedWords).join('; ')})` : 'passes'}; ${went}; load ${loadavg()[0].toFixed(1)}`);
      if (!why && blocked.length) of.blocked.push({ ...pair, controls: blocked });
      if (why && again) of.fails.push({ ...pair, why, load: Math.round(loadavg()[0] * 10) / 10 });
      return why;
    };
    const once: { pair: Pair; why: string; load: number }[] = [];
    for (const pair of named ?? (allPairs ? pairsOf(rows, m.steers, m.motored).map(([k, j, back]): Pair => [k, j, false, back]) : null) ?? (withSettings ? settings : ([[a, b, false], ...(c >= 0 ? [[b, c, true]] : [])] as Pair[]))) {
      pairs++;
      of.pairs++;
      const why = await play(pair, false);
      if (why) once.push({ pair, why, load: Math.round(loadavg()[0] * 10) / 10 });
    }
    for (const { pair, why, load } of once) {
      if (await play(pair, true)) failed++;
      else {
        failedOnce++;
        of.once.push({ from: rows[pair[0]].n, to: rows[pair[1]].n, ...(pair[3] ? { back: true } : {}), why, load, tries: 2 });
      }
    }
  } catch (e) {
    failed++;
    of.error = String(e).split('\n')[0];
    console.log(`${m.name}: error: ${of.error}`);
  } finally {
    await browser.close().catch(() => {});
  }
}
const waiting = [...models];
await Promise.all(Array.from({ length: Math.max(1, jobs) }, async () => {
  for (let m = waiting.shift(); m; m = waiting.shift()) await playModel(m);
}));
if (allPairs && !process.env.KB_SWITCH_PAIRS) {
  const out = process.env.KB_PAIRS_OUT ?? join('data', 'pairs');
  const commit = execSync('git rev-parse --short HEAD', { encoding: 'utf-8' }).trim();
  mkdirSync(out, { recursive: true });
  for (const [set, all] of found) {
    const whole = [...panelsOf(set, read(join('data/sets', `${set}.json`)), existsSync(`data/viewer/${set}.json`) ? read(`data/viewer/${set}.json`) : null, holds, kinds, existsSync(`data/panel/${set}.json`) ? read(`data/panel/${set}.json`) : null).keys()].map(modelName).filter((name) => packed.has(name));
    if (!whole.every((name) => all.some((m) => m.model === name))) continue;
    writeFileSync(join(out, `${set}.json`), JSON.stringify({ set, commit, date: new Date().toISOString(), models: all.sort((a, b) => a.model.localeCompare(b.model)) }, null, 2) + '\n');
  }
}
console.log(`${pairs} switches on ${models.length} models, ${failed} failing twice, ${failedOnce} once and not again; ${Math.round((Date.now() - started) / 1000)} s`);
process.exit(failed ? 1 : 0);
