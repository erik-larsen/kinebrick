// Writes the status page: every OMR set as a box, sized by its number of pieces and coloured by
// the share of its checked functions that work, and why the functions that don't work don't, by
// cause (see docs/plan.md, "What Erik sees"). It reads each
// set's results from data/sets/ (written by npm run functions) and its name, year and piece count
// from models/technic-sets.csv, and puts them into the page in scripts/status-page.html. The page's
// graph of the sets in each colour over time comes from git (see status-history.ts). Its table of
// times comes from the viewer sweep's records in data/viewer/ (scripts/drags/sweep.ts), for the
// sets swept so far: what one small turn of each working function's control takes in the viewer.
//
//   npm run status                 writes dist/status.html
//   npm run status -- some/file    writes it there instead

import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Joins } from '../src/joins.ts';
import { shownBy } from '../src/shown-by.ts';
import { CAUSES } from './causes.ts';
import { blockedPairs, bucketOf, explainedNow, framesOf, localDay, type Locomotion, longWaits, markMisjudged, type Menu, misjudgedNow, noProof, type Pairs, type Played, seenNow, SPRINGS_COUNT_TOWARDS_GREEN, statusOf, type Swept, takenAt, workingSets } from './green.ts';
import type { LoopsRecord } from './loops-record.ts';
import { homeByKeptPoses } from './ratchet.ts';
import { history, setState } from './status-history.ts';

const SETS_DIR = join('data', 'sets');
const VIEWER_DIR = join('data', 'viewer');
// The viewer sweep's record of a set, if it has been swept (decisions 257 and 258), and the
// Mechanisms card's test's (scripts/drags/panel.ts), for its Play rows' frames. A set's colour, the
// frame bar included, is worked out by scripts/green.ts, as for the viewer's Working sets menu.
const PANEL_DIR = join('data', 'panel');
const played = (set: string): Played | null => markMisjudged(set, existsSync(join(PANEL_DIR, `${set}.json`)) ? JSON.parse(readFileSync(join(PANEL_DIR, `${set}.json`), 'utf-8')) : null, misjudgedNow());
const menuTested = (set: string): Menu | null => (existsSync(join('data', 'menu', `${set}.json`)) ? JSON.parse(readFileSync(join('data', 'menu', `${set}.json`), 'utf-8')) : null);
// The record of the pairs of rows (scripts/drags/switch.ts), or null where the set has none.
const paired = (set: string): Pairs | null => (existsSync(join('data', 'pairs', `${set}.json`)) ? JSON.parse(readFileSync(join('data', 'pairs', `${set}.json`), 'utf-8')) : null);
// The locomotion gate's record (scripts/drags/locomote.ts), or null where the set has none.
const locomoted = (set: string): Locomotion | null => (existsSync(join('data', 'locomotion', `${set}.json`)) ? JSON.parse(readFileSync(join('data', 'locomotion', `${set}.json`), 'utf-8')) : null);
// The record of its chains, tracks and belts (scripts/loops.ts), or null where the set has none.
const looped = (set: string): LoopsRecord | null => (existsSync(join('data', 'loops', `${set}.json`)) ? JSON.parse(readFileSync(join('data', 'loops', `${set}.json`), 'utf-8')) : null);
const swept = (set: string): Swept | null => (existsSync(join(VIEWER_DIR, `${set}.json`)) ? JSON.parse(readFileSync(join(VIEWER_DIR, `${set}.json`), 'utf-8')) : null);
const out = process.argv[2] ?? join('dist', 'status.html');

// A set's joins made by hand that are signed off (src/joins.ts).
const joinsOf = (set: string) => {
  const file = join('data', 'joins', `${set}.json`);
  const all: Joins | null = existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : null;
  return (all?.entries ?? []).filter((e) => e.signedOff).map((e) => ({ part: e.part, on: e.on, kind: e.kind, reason: e.reason, page: e.page, functions: e.functions }));
};

// The fields of a CSV line. Fields may be quoted, with commas inside.
function csvFields(line: string): string[] {
  return [...line.matchAll(/("([^"]*(?:""[^"]*)*)"|[^,]*)(,|$)/g)].slice(0, -1).map((m) => (m[2] !== undefined ? m[2].replaceAll('""', '"') : m[1]));
}

// A model file's name as the viewer knows it: "models/855-Mobile Crane.mpd" is "855-Mobile Crane".
const modelName = (file: string | undefined) => (file ?? '').replace(/^.*\//, '').replace(/\.(ldr|mpd)$/i, '');

const lines = readFileSync('models/technic-sets.csv', 'utf-8').trim().split('\n');
const header = csvFields(lines[0]);
const rows = lines.slice(1).map((line) => Object.fromEntries(header.map((name, i) => [name, csvFields(line)[i] ?? ''])));
const csv = new Map(rows.map((row) => [row.set_num, row]));

// The models the viewer has, so a set built in one links to it on the preview site.
const viewerModels = new Set(Object.keys(JSON.parse(readFileSync('packed/models.json', 'utf-8'))));

// One entry per set that has results: what the page shows for it.
const sets = [];
for (const file of readdirSync(SETS_DIR).filter((f) => f.endsWith('.json'))) {
  const set = JSON.parse(readFileSync(join(SETS_DIR, file), 'utf-8'));
  const results = set.generated?.functions ?? [];
  if (results.length === 0) continue;
  const row: Record<string, string> = csv.get(set.set) ?? {};
  const curated = set.curated?.functions ?? [];
  const sweep = swept(set.set);
  // Each swept function's times in the viewer, in ms: one small turn of its control as a drag makes
  // it (one call of one solver step), a step in one long turn, and whether the turn moved what the
  // list says it moves. A record made before the sweep timed one call has no first figure.
  // Last, its frames (see framesOf): Erik's bar of 10 frames a second in the worst second.
  const panel = played(set.set);
  const playRows = new Map((panel?.functions ?? []).map((f) => [f.function, f]));
  // A rigid row (a function whose mechanisms are all "rigid…", checked by pushing the parts it says
  // stay; see rigidRow in check-functions.ts) counts as any function: works, partly or no by the
  // check, shown or not by the sweep's hand. It has no control to time and no Play row, so its ms and
  // its worst second are empty ("–"), and it never puts a set below the bar of 10 frames a second.
  // After them, when and at which commit those frames were taken: a gate may leave a row's older figures standing.
  const times = new Map((sweep?.functions ?? []).map((f) => {
    const play = playRows.get(f.function);
    const frames = framesOf(f.fps, play?.fps);
    const taken = !frames ? null : f.fps?.worst === frames[0] ? takenAt(sweep!, f) : takenAt(panel!, play!);
    return [f.function, [f.msOneCall ?? null, f.msPerStep ?? null, shownBy(curated[f.function - 1], f.verdict, play?.verdict) === 'by Play' ? 'by Play, not by hand' : (f.verdict ?? ''), frames, taken]];
  }));
  const roll = sweep?.roll && 'worst' in sweep.roll ? [sweep.roll.worst, sweep.roll.median, sweep.roll.pressMs, noProof(sweep.roll), sweep.roll.part, sweep.roll.moved] : null;
  // Its colour bucket and its frames against the bar (see green.ts).
  const status = statusOf(set, sweep, panel, menuTested(set.set), locomoted(set.set), paired(set.set), undefined, undefined, explainedNow(), looped(set.set), seenNow(set.set));
  sets.push({
    set: set.set,
    bucket: status.bucket,
    slow: status.slow,
    // Its rows that stood still while the mechanism was read afresh, each as [function, the longest wait in seconds].
    waits: [...new Set(longWaits(panel).map((w) => w.function))].map((n) => [n, Math.max(...longWaits(panel).filter((w) => w.function === n).flatMap((w) => w.s))]),
    // Its functions whose row's first play is not yet measured; one measured below the bar is in `slow` (see
    // FIRST_PLAY_COUNTS in green.ts).
    firstPlaysMissing: status.firstPlaysMissing,
    // Where its frame figures were taken, as [date, commit, how many] (see figuresFrom in green.ts).
    figures: status.figures,
    // Its spring functions, by number, while they don't count towards green (see green.ts).
    uncounted: SPRINGS_COUNT_TOWARDS_GREEN ? [] : curated.flatMap((f: { springBack?: boolean }, i: number) => (f.springBack && ['works', 'partly', 'no'].includes(results[i]?.result) ? [i + 1] : [])),
    // Why it fails the menu's test (scripts/drags/menu.ts), where that alone keeps it from green.
    menu: statusOf(set, sweep, panel, undefined, undefined, undefined, undefined, undefined, explainedNow()).bucket === 4 ? status.menu : null,
    // Its rows that do not play, where every function that counts works by the check.
    play: bucketOf(results, curated, false) === 4 ? status.play : null,
    // Why it fails the test of the pairs of rows, likewise.
    pairs: statusOf(set, sweep, panel, menuTested(set.set), undefined, undefined, undefined, undefined, explainedNow()).bucket === 4 ? status.pairs : null,
    // What went wrong that is no single function's doing and that nobody has explained, where every function that counts works by the check.
    standing: bucketOf(results, curated, false) === 4 ? status.standing : null,
    // The pairs of rows where what the earlier row left stands in the later one's way: a report, no fault.
    blocked: blockedPairs(paired(set.set)),
    name: row.name ?? '',
    year: Number(row.year) || 0,
    pieces: Number(row.parts) || Number(row.omr_parts) || 1,
    loose: (set.generated.loose ?? []).length,
    // Its functions that come home only through the poses their drag kept (see ownBack in check-functions.ts).
    kept: results.filter(homeByKeptPoses).length,
    // Its track links that are on no path, if its track isn't read as a track (see unread-tracks.ts).
    unreadTracks: set.generated.unreadTracks ?? null,
    // Its model's name in the viewer on the preview site, if that has it, and its page in the OMR.
    viewer: viewerModels.has(modelName(set.curated?.model)) ? modelName(set.curated?.model) : '',
    // Its model file, for the viewer on this computer to open where the preview site doesn't have the set.
    file: set.curated?.model ?? '',
    omr: row.omr_url ?? '',
    // Its joins made by hand, signed off (see src/joins.ts): the parts, the kind, the reason, the page, and the functions that need it.
    joins: joinsOf(set.set),
    // Each function: what it does (in full: a set's card wraps the text), its result, and if it doesn't work, why (see causes.ts) and the part that's about.
    // Last, its times in the viewer if the sweep has them (see `times`), else null.
    functions: results.map((r: { result: string; cause?: string; detail?: string }, i: number) => [String(curated[i]?.does ?? ''), r.result, r.cause ?? '', r.detail ?? '', times.get(i + 1) ?? null]),
    // The model pushed along the ground by its body (the sweep's roll), as [worst, median, press ms, no proof (see noProof in green.ts), part, LDU moved], or null.
    roll,
    // When the sweep timed it, and at which commit.
    swept: sweep ? [localDay(sweep.date), sweep.commit] : null,
  });
}

const commit = execSync('git rev-parse --short HEAD', { encoding: 'utf-8' }).trim();
// The sets in each colour after each commit that changed them, and last as the files are now, if a
// check has changed them since the last commit: [seconds, commit, the six buckets' counts].
const points = history().map((p) => [p.time, p.commit, ...p.buckets]);
const now = [0, 0, 0, 0, 0, 0];
for (const file of readdirSync(SETS_DIR).filter((f) => f.endsWith('.json'))) {
  const state = setState(readFileSync(join(SETS_DIR, file), 'utf-8'));
  if (state) now[state.bucket]++;
}
if (points[points.length - 1].slice(2).join() !== now.join()) points.push([Math.floor(Date.now() / 1000), 'not committed', ...now]);
const data = { commit, date: localDay(new Date().toISOString()), causes: CAUSES, sets, history: points };
const page = readFileSync(join('scripts', 'status-page.html'), 'utf-8').replace('/*DATA*/null', () => JSON.stringify(data).replaceAll('</', '<\\/'));
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, page);
console.log(`${sets.length} sets written to ${out}`);
// Beside the page, the viewer's Working sets menu: the packed models of the green sets (see green.ts).
const working = workingSets();
writeFileSync(join('data', 'working-sets.json'), JSON.stringify(working, null, 2) + '\n');
console.log(`${working.length} models written to data/working-sets.json`);
