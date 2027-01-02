// The report for a gate's close: what the stored records of this tree say against those of a commit,
// in ten sections, each with its counts first. It reads records only, opens no model and no
// viewer, and changes nothing.
//
//   npx --no-install tsx scripts/gate-close.ts origin/preview
//   npx --no-install tsx scripts/gate-close.ts origin/preview --pairs <log> [--pairs-before <log>]
//
// The records: the function check's (data/sets), the sweep's (data/viewer, and data/viewer-floor on the floor), the Play test's
// (data/panel), the menu test's (data/menu), the locomotion gate's (data/locomotion), those of the
// chains, tracks and belts (data/loops, scripts/loops.ts), those of
// the pairs of rows (data/pairs, scripts/drags/switch.ts --pairs) and the holds (data/holds.json). The
// printed log of the pairs is read too, where --pairs names it.

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Beside } from './beside.ts';
import { type Kind, panelsOf } from '../src/panel-rows.ts';
import { byItsMotor, shownBy } from '../src/shown-by.ts';
import { noLines, PULL_TITLES, pullLines, type PullLines } from './drags/pull-home.ts';
import { BAR, type Blocked, blockedBy, countedFirstPlay, type Explained, explainedAt, failedOnce, fits, IN_FIRST_PLAY, isIn, isSigned, LONG_WAIT, longWaits, markMisjudged, type Misjudged, misjudgedAt, MOST_LOAD, menuFaults, noProof, type Pairs, pairWords, rowsNotPlaying, SILENCE_COUNTS_AGAINST_GREEN, standingFaults, type StandingKind, statusOf } from './green.ts';
import { foundOf, type Hold } from './holds.ts';
import { type LoopMoved, loopWords } from './loop-joints.ts';
import { type LoopRecord, type LoopsRecord, recordFaults } from './loops-record.ts';
import { errorWords, type Heard } from './drags/page-errors.ts';
import { eachOnce, type PageRecord, readSeen, type Seen, type SeenByRun, seenOf, type Silent, silentIn } from './seen-on-runners.ts';
import { littleLines } from './moved-little.ts';

// The records of one tree, by set ("42043-1").
export interface Records {
  sets: Map<string, any>;
  viewer: Map<string, any>;
  floor: Map<string, any>; // the lifted functions, played on the floor (sweep.ts --floor): a report only
  panel: Map<string, any>;
  menu: Map<string, any>;
  locomotion: Map<string, any>;
  pairs: Map<string, any>;
  loops: Map<string, any>;
  holds: Hold[];
  // The rows the Play test misjudges (data/play-misjudged.json) that still stand, and those that have lapsed.
  misjudged?: Misjudged[];
  lapsed?: Misjudged[];
  // The explanations of what stands by a set as a whole (data/faults-explained.json) that still stand, and those that have lapsed.
  explained?: Explained[];
  explainedLapsed?: Explained[];
  // Which sets the runners held against which commit, by stage (data/viewer-runs.json): their records may be older than that.
  runs?: Record<string, Record<string, string>>;
  // What the runners' pages showed of each set, by stage (data/viewer-seen.json).
  seen?: SeenByRun;
}
const KINDS = ['sets', 'viewer', 'viewer-floor', 'panel', 'menu', 'locomotion', 'pairs', 'loops'] as const;

// The records in a folder that has data/ in it, as they stand at the commit `at`.
export function readRecords(folder: string, at = 'HEAD'): Records {
  const read = (path: string) => JSON.parse(readFileSync(path, 'utf-8'));
  const of = (kind: string) => {
    const dir = join(folder, 'data', kind);
    const files = existsSync(dir) ? readdirSync(dir).filter((f) => /^\d+-\d+\.json$/.test(f)) : [];
    files.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
    return new Map<string, any>(files.map((f) => [f.replace('.json', ''), read(join(dir, f))]));
  };
  const holds = join(folder, 'data', 'holds.json');
  const file = join(folder, 'data', 'play-misjudged.json');
  const all: Misjudged[] = existsSync(file) ? read(file) : [];
  const misjudged = misjudgedAt(all, at);
  const reasons = join(folder, 'data', 'faults-explained.json');
  const given: Explained[] = existsSync(reasons) ? read(reasons) : [];
  const explained = explainedAt(given, at);
  const runs = join(folder, 'data', 'viewer-runs.json');
  return { sets: of('sets'), viewer: of('viewer'), floor: of('viewer-floor'), panel: of('panel'), menu: of('menu'), locomotion: of('locomotion'), pairs: of('pairs'), loops: of('loops'), holds: existsSync(holds) ? read(holds) : [], misjudged, lapsed: all.filter((m) => !misjudged.includes(m)), explained, explainedLapsed: given.filter((e) => !explained.includes(e)), runs: existsSync(runs) ? read(runs) : {}, seen: readSeen(join(folder, 'data', 'viewer-seen.json')) };
}

// The records at a commit, by way of a folder that is gone again afterwards.
function recordsAt(ref: string): Records {
  const folder = mkdtempSync(join(tmpdir(), 'gate-close-'));
  try {
    const wanted = [...KINDS.map((k) => `data/${k}`), 'data/holds.json', 'data/play-misjudged.json', 'data/faults-explained.json', 'data/viewer-runs.json', 'data/viewer-seen.json'];
    const there = execFileSync('git', ['ls-tree', '--name-only', ref, ...wanted], { encoding: 'utf-8' }).split('\n').filter(Boolean);
    const tar = join(folder, 'records.tar');
    execFileSync('git', ['archive', '-o', tar, ref, ...there]);
    execFileSync('tar', ['-xf', tar, '-C', folder]);
    return readRecords(folder, ref);
  } finally {
    rmSync(folder, { recursive: true });
  }
}

const some = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const short = (text: unknown, most = 160) => {
  const line = String(text ?? '').replace(/\s+/g, ' ').trim();
  return line.length > most ? `${line.slice(0, most)}…` : line;
};
// A list under its count, or the count alone where there is nothing to list.
const listed = (title: string, lines: string[]) => [`${title}: ${lines.length}`, ...lines.map((l) => `  ${l}`)];

const resultsOf = (r: Records, set: string): any[] => r.sets.get(set)?.generated?.functions ?? [];
const listOf = (r: Records, set: string): any[] => r.sets.get(set)?.curated?.functions ?? [];
// The Play record as the rule for green reads it (see markMisjudged in green.ts).
const playedOf = (r: Records, set: string) => markMisjudged(set, r.panel.get(set) ?? null, r.misjudged ?? []);
const doesOf = (r: Records, set: string, n: number) => short(listOf(r, set)[n - 1]?.does, 70);
const isSpring = (r: Records, set: string, n: number) => listOf(r, set)[n - 1]?.springBack === true;
const holdOf = (r: Records, set: string, n: number) => r.holds.find((h) => h.set === set && h.function === n);
// What the sweep says of a function: its verdict, and why where it isn't shown.
const sweptOf = (r: Records, set: string, n: number) => (r.viewer.get(set)?.functions ?? []).find((f: any) => f.function === n);
const verdictOf = (r: Records, set: string, n: number): string => sweptOf(r, set, n)?.verdict ?? 'not swept';
// Whether it is shown the way a person works it: by hand, or a motor's by Play (see src/shown-by.ts).
const isShown = (r: Records, set: string, n: number) => shownBy(listOf(r, set)[n - 1], verdictOf(r, set, n), playedOf(r, set)?.functions.find((f) => f.function === n)?.verdict) !== null;

// The functions that kept their shorter turn by a signed mark (see moved-little.ts).
const shortByMark = (r: Records) => [...r.sets].flatMap(([set, record]) => littleLines(set, record.curated?.functions ?? [], resultsOf(r, set)).short);

// What fails the gate by itself, whatever else the records say: each a line, none where it may close.
export function gateFails(now: Records, then: Records, unseen = new Set(silentOn(now, then).flatMap(({ sets }) => sets)).size): string[] {
  const short = shortByMark(now).length;
  return [
    ...(unseen ? [`THE GATE FAILS: ${some(unseen, 'set')} with no record yet that could show a fault of the set as a whole (section 7).`] : []),
    ...(short ? [`THE GATE FAILS: ${some(short, 'function')} kept the shorter turn by a signed mark (section 1). A gate's check runs with --whole-way: check these sets again with it.`] : []),
  ];
}

// 1. The function check.
export function checkSection(now: Records, then: Records): string[] {
  const count = (r: Records) => {
    const all = [...r.sets.keys()].flatMap((set) => resultsOf(r, set).map((f) => String(f.result)));
    return ['works', 'partly', 'no', 'error', 'skipped', 'not checked'].filter((k) => all.includes(k)).map((k) => `${all.filter((x) => x === k).length} ${k}`).join(', ');
  };
  const results: string[] = [];
  const causes: string[] = [];
  const lists: string[] = [];
  const [little, needless, under]: string[][] = [[], [], []];
  for (const set of new Set([...now.sets.keys(), ...then.sets.keys()])) {
    const [is, was] = [resultsOf(now, set), resultsOf(then, set)];
    if (is.length !== was.length) lists.push(`${set}: ${is.length}, had ${was.length}`);
    const found = littleLines(set, now.sets.get(set)?.curated?.functions ?? [], is);
    little.push(...found.little);
    needless.push(...found.needless);
    under.push(...found.under);
    for (let i = 0; i < Math.max(is.length, was.length); i++) {
      const [a, b] = [was[i], is[i]];
      const cause = (a?.cause ?? '') === (b?.cause ?? '') ? '' : ` (cause: ${a?.cause ?? 'none'} -> ${b?.cause ?? 'none'})`;
      const held = b?.hold ? ` (held; the check finds ${b.found?.result})` : a?.hold ? ' (was held)' : '';
      const line = `${set} fn ${i + 1}: ${a?.result ?? 'not there'} -> ${b?.result ?? 'not there'}${cause}${held}: ${doesOf(b ? now : then, set, i + 1)}`;
      if (a?.result !== b?.result) results.push(line);
      else if (cause) causes.push(line);
    }
  }
  return [
    `Now: ${count(now)}.`, `At the ref: ${count(then)}.`, ...listed('Functions with another result', results), ...listed('The same result by another cause', causes), ...listed('Sets with another number of functions (what is said of them by number, here and below, may be of two different functions)', lists),
    ...listed('Moved little: works, but no listed part went 5 LDU or 5 degrees (each needs a mark in its list, or it is a lead)', little),
    ...listed('Marked in the list as moving little, and does not', needless),
    ...listed("Kept the shorter turn by a signed mark (THE GATE FAILS until there are none: a gate's check runs with --whole-way)", shortByMark(now)),
    ...listed('Listed parts that stayed under 5 LDU and 5 degrees where another went further (a list to read, no verdict)', under),
  ];
}

// Whether a hand brings each control back (see pull-home.ts). `ends`: what each line of a set's record ends with.
function pullsHome(now: Map<string, any>, then: Map<string, any>, ends = (_: any) => ''): string[] {
  const pulls = noLines();
  for (const [set, record] of now) {
    const lines = pullLines(set, record, then.get(set));
    for (const kind of Object.keys(pulls) as (keyof PullLines)[]) pulls[kind].push(...lines[kind].map((l) => l + ends(record)));
  }
  return (Object.keys(PULL_TITLES) as (keyof PullLines)[]).flatMap((kind) => listed(PULL_TITLES[kind], pulls[kind]));
}

// The functions that the sweep plays lifted, played on the floor as well (sweep.ts --floor). A report only. These records may be
// a runner's, which no other in data/ is (the orchestrator, 30 December 2026), so each finding names its machine: `madeOn`,
// which the dispatcher writes. A finding is a lead, played on the main machine's page before anyone acts on it. Most gates play
// the steerings alone, so a record that is still the one of the gate before was not made at this gate, and is not told again.
function floorLines(now: Records, then: Records): string[] {
  const made = ([set, r]: [string, any]) => { const was = then.floor.get(set); return was?.commit !== r.commit || was?.date !== r.date; };
  const played = new Map([...now.floor].filter(made));
  const older = now.floor.size - played.size;
  const rows = [...played].flatMap(([set, record]) => record.functions.map((f: any) => ({ set, f })));
  const left = older ? [`Not played on the floor again since the ref: ${some(older, 'set')}.`] : [];
  if (!rows.length) return ['ON THE FLOOR: not played.', ...left];
  const commits = [...new Set([...played.values()].map((r) => r.commit))].join(', ');
  const on = (record: any) => ` (on ${record.madeOn ? String(record.madeOn).split(':')[0] : 'the main machine'})`;
  const fails = rows.filter(({ set, f }) => f.verdict !== 'shown' && verdictOf(now, set, f.function) === 'shown');
  return [
    `ON THE FLOOR (a report only): ${some(rows.length, 'function')} that the sweep plays lifted, played at ${commits}. A finding from a runner is a lead: play it on the main machine first.`,
    ...listed('Shown lifted, not on the floor', fails.map(({ set, f }) => `${set} fn ${f.function}: ${f.verdict}${f.why ? `: ${short(String(f.why))}` : ''}${on(now.floor.get(set))}`)),
    ...pullsHome(played, then.floor, on),
    ...left,
  ];
}

// 2. The sweep.
export function sweepSection(now: Records, then: Records): string[] {
  const count = (r: Records) => {
    const all = [...r.viewer.values()].flatMap((v) => v.functions.map((f: any) => String(f.verdict)));
    return [...new Set(all)].map((k) => `${all.filter((x) => x === k).length} ${k}`).join(', ') || 'none';
  };
  const why = (set: string, n: number) => {
    const text = String(sweptOf(now, set, n)?.why ?? '').replace(/^not decided: /, '');
    return text ? `: ${short(text)}` : '';
  };
  const differ: string[] = [];
  const unheld: string[] = [];
  for (const [set, record] of now.viewer) {
    for (const f of record.functions) {
      const was = verdictOf(then, set, f.function);
      if (was !== 'not swept' && was !== f.verdict) differ.push(`${set} fn ${f.function}: ${was} -> ${f.verdict}${why(set, f.function)}`);
    }
  }
  for (const set of now.sets.keys()) {
    resultsOf(now, set).forEach((f, i) => {
      const verdict = verdictOf(now, set, i + 1);
      if (f.result === 'works' && !isShown(now, set, i + 1) && !holdOf(now, set, i + 1)) unheld.push(`${set} fn ${i + 1}: ${verdict}${isSpring(now, set, i + 1) ? ' (a spring function)' : ''}${why(set, i + 1)}`);
    });
  }
  // The functions marked as worked by their motor: shown by Play alone (whose hand is a fault with an owner), or marked wrongly.
  const byPlay: string[] = [];
  const wrongMarks: string[] = [];
  const unsigned: string[] = [];
  for (const set of now.sets.keys()) {
    listOf(now, set).forEach((fn, i) => {
      if (!fn.byMotor) return;
      if (!byItsMotor(fn)) unsigned.push(`${set} fn ${i + 1}: ${fn.byMotor.proposed.words} (${fn.byMotor.proposed.by}, ${fn.byMotor.proposed.date})`);
      const wrong = foundOf(resultsOf(now, set)[i])?.wrongMark;
      if (wrong) wrongMarks.push(`${set} fn ${i + 1}: ${wrong}`);
      if (verdictOf(now, set, i + 1) === 'shown') wrongMarks.push(`${set} fn ${i + 1}: the hand shows it too, so the mark is not needed`);
      else if (isShown(now, set, i + 1)) byPlay.push(`${set} fn ${i + 1}: ${verdictOf(now, set, i + 1)} by hand${why(set, i + 1)}`);
    });
  }
  // What the check itself finds of a held function: where that is not "works", the hold does nothing more.
  const found = (h: Hold) => {
    const f = resultsOf(now, h.set)[h.function - 1];
    return `the check finds ${f?.found?.result ?? f?.result ?? 'nothing'}`;
  };
  const lift = now.holds.filter((h) => isShown(now, h.set, h.function)).map((h) => `${h.set} fn ${h.function}: held at ${h.result}, ${found(h)}`);
  const removed = then.holds
    .filter((h) => !holdOf(now, h.set, h.function) && !isShown(now, h.set, h.function))
    .map((h) => `${h.set} fn ${h.function}: ${verdictOf(now, h.set, h.function)}, ${found(h)}${why(h.set, h.function)}`);
  // The sweep's motors whose run the last guard ended, or that did not start: what they moved counts for nothing.
  const cutOff = [now.viewer, now.floor].flatMap((records, floor) => [...records].flatMap(([set, record]) => record.functions.flatMap((f: any) =>
    (Array.isArray(f.B) ? f.B : []).flatMap((b: any) => (b.motorGuard ? [`${set} fn ${f.function}, the motor ${b.control}${floor ? ' on the floor' : ''}: ${b.motorGuard}`] : [])))));
  return [
    `Now: ${count(now)}.`,
    `At the ref: ${count(then)}.`,
    ...listed('Verdicts that differ', differ),
    ...listed('Motors that the sweep cut off or could not start, which show nothing', cutOff),
    ...listed('Works by the check, not shown, no hold (each needs a hold or a mend)', unheld),
    ...listed(`Holds whose function is now shown (to lift; ${some(now.holds.length, 'hold')} in all)`, lift),
    ...listed('Holds of the ref that are gone here, their function still not shown', removed),
    ...listed('Shown by Play, not by hand (worked by their motor)', byPlay),
    ...listed('Marks "worked by its motor" that are wrong or not needed', wrongMarks),
    ...listed('Marks "worked by its motor" that are proposed and not signed, and count for nothing yet', unsigned),
    ...pullsHome(now.viewer, then.viewer),
    ...floorLines(now, then),
  ];
}

// The frame figures of a set, by function ("roll" for the model rolled along the ground): the
// sweep's, and the Play test's for a row that plays (as statusOf in green.ts counts them).
interface Figure {
  what: string;
  by: 'the sweep' | 'the Play test';
  worst: number;
  median: number;
  load: number;
  after?: number; // played after another row, this function's (see AfterAnother in green.ts), "fn 5 after fn 2"
  twice?: true;
  beside?: Beside; // what else ran meanwhile, where the record says it (scripts/beside.ts)
}
function figuresOf(r: Records, set: string): Figure[] {
  const out: Figure[] = [];
  const add = (what: string, by: Figure['by'], fps: any) => {
    if (typeof fps?.worst === 'number') out.push({ what, by, worst: fps.worst, median: fps.median, load: fps.load ?? 0, beside: fps.beside, after: fps.after, twice: fps.twice });
  };
  for (const f of r.viewer.get(set)?.functions ?? []) add(`fn ${f.function}`, 'the sweep', f.fps);
  add('roll', 'the sweep', r.viewer.get(set)?.roll);
  for (const f of r.panel.get(set)?.functions ?? []) if (f.verdict?.startsWith('plays')) {
    add(`fn ${f.function}`, 'the Play test', f.fps);
    if (f.afterAnother) add(`fn ${f.function} after fn ${f.afterAnother.after}`, 'the Play test', f.afterAnother);
  }
  return out;
}

// 3. The frame figures. One of BAR or more is proof at any load; one under it counts at a load of
// MOST_LOAD or less, and is measured again otherwise (noProof in green.ts).
export function framesSection(now: Records, then: Records): string[] {
  const under = (r: Records) => {
    const names = new Set<string>();
    for (const set of new Set([...r.viewer.keys(), ...r.panel.keys()])) for (const f of figuresOf(r, set)) if (f.worst < BAR) names.add(`${set} ${f.what}`);
    return names;
  };
  // The rows under BAR in their first play, with how long that play waited for a reading; and how many rows have no
  // measured one (FIRST_PLAY_COUNTS in green.ts).
  const playing = [...now.panel].flatMap(([set, p]) => p.functions.filter((f: any) => f.verdict?.startsWith('plays')).map((f: any) => ({ set, f })));
  const waited = (f: any) => f.firstPlay?.opened ? (f.firstPlay.waited ?? []).join(' and ') : (f.waits ?? []).filter((w: any) => w.play === 'first').flatMap((w: any) => w.s).join(' and ');
  const slowFirst = (opened: boolean) => playing.filter(({ f }) => f.firstPlay?.worst < BAR && !!f.firstPlay.opened === opened).map(({ set, f }) => `${set} fn ${f.function}: ${f.firstPlay.worst}, longest frame ${f.firstPlay.longestMs} ms; ${waited(f) ? `waited ${waited(f)} s` : 'no wait'}; its figure ${f.fps?.worst ?? 'none'}${noProof(f.firstPlay) ? `; at load ${f.firstPlay.load}, no proof` : ''}`);
  // And those whose opened first plays lie on both sides of it.
  const mixedFirst = playing.filter(({ f }) => f.firstPlay?.opened && f.firstPlay.plays?.under > 0 && f.firstPlay.plays.under < f.firstPlay.plays.of).map(({ set, f }) => `${set} fn ${f.function}: ${(f.firstPlay.opened.each ?? []).map((x: any) => `${x.worst} at load ${x.load}`).join(', ')}; it counts as ${f.firstPlay.worst}`);
  const unmeasured = playing.filter(({ f }) => !countedFirstPlay(f));
  // And the rows with plays on both sides of it (row-figure.ts).
  const mixed = [...now.panel].flatMap(([set, p]) => p.functions.filter((f: any) => f.verdict?.startsWith('plays') && f.fps?.plays?.under > 0 && f.fps.plays.under < f.fps.plays.of).map((f: any) => `${set} fn ${f.function}: ${f.fps.plays.under} of ${f.fps.plays.of} plays under ${BAR}; its figure ${f.fps.worst}`));
  const fell: string[] = [];
  const slow: string[] = [];
  const doubtful: string[] = [];
  const again = new Set<string>();
  for (const set of new Set([...now.viewer.keys(), ...now.panel.keys()])) {
    const still: string[] = [];
    for (const f of figuresOf(now, set)) {
      if (f.worst >= BAR) continue;
      if (noProof(f) && f.by === 'the sweep') again.add(set);
      const was = figuresOf(then, set).find((x) => x.what === f.what && x.by === f.by);
      const line = `${set} ${f.what}: ${f.worst} (middle second ${f.median}), by ${f.by} at load ${f.load}${f.beside ? `, ${f.beside.othersCores} cores busy with other work` : ''}; at the ref ${was ? was.worst : 'no figure'}`;
      if (noProof(f)) doubtful.push(line);
      else if (!was || was.worst >= BAR) fell.push(line);
      else still.push(`${f.what} at ${f.worst}${f.by === 'the Play test' ? ' by Play' : ''}`);
    }
    if (still.length) slow.push(`${set}: ${still.join(', ')}`);
  }
  return [
    `Functions and rolls under ${BAR} frames a second in the worst second: ${under(now).size} now, ${under(then).size} at the ref.`,
    ...listed(`Under ${BAR} at a load of ${MOST_LOAD} or less, and not so at the ref`, fell),
    ...listed(`Sets with figures under ${BAR} at a load of ${MOST_LOAD} or less, as at the ref`, slow),
    ...listed(`Under ${BAR} at a load over ${MOST_LOAD}, or after another row and not yet played twice, which is no proof`, doubtful),
    ...listed(`Rows under ${BAR} in their first play, the model opened afresh for it (counted against their set, but where it is no proof)`, slowFirst(true)),
    ...listed('Rows with first plays on both sides of the bar, the model opened afresh for each', mixedFirst),
    ...listed(`Rows under ${BAR} in the first of a Play test's plays, after other rows in the same page (a report, counted against no set)`, slowFirst(false)),
    `Rows whose first play is not yet measured (counted against no set): ${unmeasured.length} of ${playing.length}, in ${new Set(unmeasured.map(({ set }) => set)).size} sets.`,
    ...listed('Rows with plays on both sides of the bar', mixed),
    `Sets to sweep again on a quiet machine for these (${again.size}): ${[...again].join(' ')}`,
    ...listed(`Plays that stood still for ${LONG_WAIT} s or more, their page live, while the mechanism was read afresh (held against no set)`, [...now.panel].flatMap(([set, panel]) => longWaits(panel).map((w) => `${set} fn ${w.function}, ${w.play} play: ${w.s.join(' and ')} s`))),
  ];
}

// The ways a set's locomotion record tried to move the model, by name; a row that was not played, or
// that drives nothing on the ground, is not one.
interface Way {
  passes: boolean | null;
  travel?: number;
  behind: number;
  why: string;
}
function waysOf(record: any): Map<string, Way> {
  const ways = new Map<string, Way>();
  const add = (name: string, w: any) => {
    if (w) ways.set(name, { passes: w.passes ?? null, travel: w.travel, behind: w.behindCount ?? 0, why: w.why ?? w.error ?? w.said ?? '' });
  };
  add('push', record?.push);
  add('push back', record?.push?.back);
  add('wheel', record?.wheel);
  add('motor', record?.motor);
  for (const row of record?.rows ?? []) if ('passes' in row) add(`row "${row.name}"`, row);
  return ways;
}

// 4. The locomotion gate.
export function locomotionSection(now: Records, then: Records): string[] {
  const count = (r: Records) => {
    const all = [...r.locomotion.values()];
    return `${all.filter((x) => x.passes === true).length} sets pass, ${all.filter((x) => x.passes === false).length} fail`;
  };
  const told = (w: Way | undefined) => (!w ? 'not tested' : `${w.passes === true ? 'passes' : w.passes === false ? 'fails' : 'no answer'}${w.travel === undefined ? '' : `, travel ${w.travel}`}${w.behind ? `, ${some(w.behind, 'part')} left behind` : ''}${w.why ? ` (${short(w.why, 80)})` : ''}`);
  const [setsLost, setsGained, lost, gained, behind, rowsGone, rowsNew]: string[][] = [[], [], [], [], [], [], []];
  for (const set of new Set([...now.locomotion.keys(), ...then.locomotion.keys()])) {
    const [is, was] = [now.locomotion.get(set), then.locomotion.get(set)];
    const exception = is?.exception ? ` (an exception: ${short(is.exception, 80)})` : '';
    if (was?.passes === true && is?.passes !== true) setsLost.push(`${set}: ${is ? `now fails: ${(is.fails ?? []).join(', ') || 'no way was tested'}` : 'no record now'}${exception}`);
    if (is?.passes === true && was?.passes !== true) setsGained.push(`${set}${was ? '' : ' (no record at the ref)'}`);
    const [a, b] = [waysOf(was), waysOf(is)];
    for (const name of new Set([...a.keys(), ...b.keys()])) {
      const [x, y] = [a.get(name), b.get(name)];
      const line = `${set} ${name}: ${told(x)} -> ${told(y)}`;
      if (name.startsWith('row ') && x && !y) {
        const row = (is?.rows ?? []).find((r: any) => `row "${r.name}"` === name);
        rowsGone.push(`${set} ${name}: was: ${told(x)}; now ${!row ? 'not on the card' : row.notPlayed ?? row.note ?? (row.lifted ? 'played with the model lifted' : row.drives === false ? `turns no ground wheel${row.said ? ` (${short(row.said, 80)})` : ''}` : 'not tested')}`);
      } else if (name.startsWith('row ') && y && !x) rowsNew.push(`${set} ${name}: ${told(y)}`);
      else if (x?.passes === true && y?.passes !== true) lost.push(line);
      else if (y?.passes === true && x?.passes !== true) gained.push(line);
      else if ((x?.behind ?? 0) !== (y?.behind ?? 0)) behind.push(line);
    }
  }
  return [
    `Now: ${count(now)}.`,
    `At the ref: ${count(then)}.`,
    ...listed('Sets lost', setsLost),
    ...listed('Sets gained', setsGained),
    ...listed('Single ways lost', lost),
    ...listed('Single ways gained', gained),
    ...listed('The same answer, another number of parts left behind', behind),
    ...listed('Rows no longer tested as ground rows', rowsGone),
    ...listed('Rows now tested as ground rows', rowsNew),
  ];
}

// The rows of a set's cards that have a Play button, and why each other function has none, by number.
function cardOf(r: Records, set: string, kinds: Kind[]): { plays: Map<number, string>; cannot: Map<number, string> } {
  const plays = new Map<number, string>();
  const cannot = new Map<number, string>();
  if (resultsOf(r, set).length) {
    for (const panel of panelsOf(set, r.sets.get(set), r.viewer.get(set) ?? null, r.holds, kinds, r.panel.get(set) ?? null).values()) {
      for (const row of panel.rows) plays.set(row.n, row.name);
      for (const row of panel.cannot) cannot.set(row.n, row.why);
    }
  }
  return { plays, cannot };
}

// The rows that work by the check but did not play in the Play test, so that the card has no Play button for
// them: why, and whether the card said anything as it stopped. The 8270's function 1 did not move in six
// gates running, without a word, and stood in no list. They count against green (NO_PLAY).
function notPlaying(r: Records, set: string): string[] {
  return (r.panel.get(set)?.functions ?? []).flatMap((f: any) => {
    if (f.verdict?.startsWith('plays') || resultsOf(r, set)[f.function - 1]?.result !== 'works') return [];
    const said = (f.runs ?? []).flatMap((run: { notes?: string[] }) => run.notes ?? []).find((note: string) => note.startsWith('Stopped'));
    return [`fn ${f.function} ${f.verdict === 'not finished' ? 'was not finished by the Play test' : 'does not play'}: ${short(f.reason ?? '')}; ${said ? `the card said "${said}"` : 'the card gave no reason'}`];
  });
}

// Rows that work by the check, where a part listed to stay turns along with a control: how far that takes it
// as far as Play turns the control, by the rate the check records. The check itself turns a control 1.5
// radians at most and sees such a part hardly move: the 855's shaft p483 goes 0.4 degrees there, and 7.7
// where Play turns the crank 26 radians. A report only; no verdict reads it. A Play record made before the
// test kept that turn (`turned`) has the most it can be: what the check came to where the control stopped
// both ways, else PLAY_MOST, so that figure may be too high, or too low for a row that plays faster.
const PLAY_MOST = 31; // radians: 5 s at 60 turns a minute
const TURNS_ALONG = 0.5; // degrees
export function turnAlong(r: Records, set: string): string[] {
  return resultsOf(r, set).flatMap((f, i) => {
    const fn = listOf(r, set)[i];
    if (f.result !== 'works' || !fn?.stays?.length) return [];
    const played = r.panel.get(set)?.functions?.find((x: any) => x.function === i + 1);
    const runs = played?.runs ?? [];
    return [fn.control].flat().flatMap((control: string, k: number) => {
      const part = Number(/^p(\d+)/.exec(control)?.[1]);
      const kept = runs.flatMap((run: any) => run.turned ?? []).filter(([p]: [number, number]) => p === part).map(([, most]: [number, number]) => most);
      const ended = f.stop?.[k]?.length === 2 && f.stop[k].every((halt: string | null) => halt);
      const turned = kept.length ? Math.max(...kept) : ended ? Math.max(...(f.turned?.[k] ?? [0]).map(Math.abs)) : PLAY_MOST;
      return fn.stays.flatMap((ref: string) => {
        const rate = f.rates?.[k]?.[ref]?.[0] ?? 0;
        const degrees = (rate * turned * 180) / Math.PI;
        if (!(degrees > TURNS_ALONG)) return [];
        const seen = runs.flatMap((run: any) => run.stays ?? []).filter(([p]: [number, number]) => p === Number(/^p(\d+)/.exec(ref)?.[1])).map(([, most]: [number, number]) => most);
        return [`fn ${i + 1}: ${ref} would turn ${degrees.toFixed(1)} degrees, ${rate} a radian of ${control}, which turns ${kept.length ? '' : 'at most '}${turned} radians; ${seen.length ? `it went ${Math.max(...seen)} in Play, and the row ${played.verdict}` : 'no Play record'}`];
      });
    });
  });
}

// 5. The Play rows: those the cards show with a Play button, by all their records together. A row that
// plays under load plays; one that fails at a load over MOST_LOAD is played again.
export function playSection(now: Records, then: Records, kinds: Kind[]): string[] {
  const totals = { now: 0, then: 0 };
  const lost: string[] = [];
  const gained: string[] = [];
  for (const set of new Set([...now.sets.keys(), ...then.sets.keys()])) {
    const [is, was] = [cardOf(now, set, kinds), cardOf(then, set, kinds)];
    totals.now += is.plays.size;
    totals.then += was.plays.size;
    for (const [n, name] of was.plays) if (!is.plays.has(n)) lost.push(`${set} fn ${n} ${name}: ${is.cannot.get(n) ?? 'no longer listed'}`);
    for (const [n, name] of is.plays) if (!was.plays.has(n)) gained.push(`${set} fn ${n} ${name}`);
  }
  const tested = (r: Records) => {
    const all = [...r.panel.values()].flatMap((p) => p.functions);
    return `${all.filter((f) => f.verdict === 'plays').length} of ${all.length}`;
  };
  const failed: string[] = [];
  // Rows played after another row and under BAR, not yet twice (noProof in green.ts). They are played again only
  // where that decides green, in a set that has nothing else against it (the orchestrator, 27 December 2026).
  // That a set was not tested from the menu, or its pairs of rows not, is nothing against it: only sets packed
  // for the site are.
  const third: string[] = [];
  const left: string[] = [];
  const again = new Set<string>();
  for (const [set, record] of now.panel) {
    for (const f of record.functions) {
      if (f.verdict?.startsWith('plays') || !(f.load > MOST_LOAD)) continue;
      failed.push(`${set} fn ${f.function}, at load ${f.load}: ${short(f.reason ?? '')}`);
      again.add(set);
    }
    const doubtful = figuresOf(now, set).filter((f) => f.by === 'the Play test' && noProof(f));
    const lacks = lacksOf(now, set);
    const decides = !!lacks && lacks.functions.size === 0 && lacks.set.every((x) => x === NO_MENU || x === NO_PAIRS);
    if (doubtful.some((f) => f.after === undefined || decides)) again.add(set);
    (decides ? third : left).push(...doubtful.filter((f) => f.after !== undefined).map((f) => `${set} ${f.what}: ${f.worst} frames in the worst second at load ${f.load}`));
  }
  return [
    `Rows with a Play button on the cards: ${totals.now} now, ${totals.then} at the ref.`,
    `Rows that play in the test's own records: ${tested(now)} now, ${tested(then)} at the ref.`,
    ...listed('Rows lost', lost),
    ...listed('Rows gained', gained),
    ...listed('Rows that work by the check and do not play (no Play button on the card; they count against green)', [...now.sets.keys()].flatMap((set) => notPlaying(now, set).map((row) => `${set} ${row}`))),
    ...listed(`Rows that work by the check, where a part listed to stay turns along, over ${TURNS_ALONG} degrees by its rate over the whole of Play (a report only; a part that starts to move only later in the turn is not seen)`, [...now.sets.keys()].flatMap((set) => turnAlong(now, set).map((row) => `${set} ${row}`))),
    ...listed(`Rows that failed at a load over ${MOST_LOAD}, which is no proof`, failed),
    ...listed(`Rows under ${BAR} after another row, to be played twice more after it (KB_PANEL_REPLAY=1)`, third),
    ...listed(`Rows under ${BAR} after another row, not replayed: the set is not green for other reasons`, left),
    `Sets to play again on a quiet machine, with KB_PANEL_REPLAY=1, for these rows and for the Play test's figures without proof in section 3 (${again.size}): ${[...again].join(' ')}`,
  ];
}

// 6. The menu test, and the pairs of rows from the logs given (null: none).
export function menuSection(now: Records, then: Records, pairs: string | null, pairsBefore: string | null): string[] {
  const faults = (r: Records) => new Map([...r.menu].map(([set, record]) => [set, menuFaults(record) ?? []]));
  const [is, was] = [faults(now), faults(then)];
  const lines = (a: Map<string, string[]>, other: Map<string, string[]>, mark: string) => [...a].flatMap(([set, all]) => all.map((why) => `${set}: ${short(why)}${other.get(set)?.includes(why) ? '' : mark}`));
  const untested = [...was.keys()].filter((set) => !is.has(set));
  const failed = (log: string) => log.split('\n').filter((l) => /: (fails|error)\b/.test(l)).map((l) => short(l, 260));
  const sum = (log: string) => log.split('\n').find((l) => /^\d+ switches on /.test(l)) ?? 'the log has no closing line: the run did not end';
  return [
    `Sets tested: ${is.size} now, ${was.size} at the ref.`,
    ...listed('Menu rows and models that fail now', lines(is, was, ' (not at the ref)')),
    ...listed('Menu rows and models that failed at the ref', lines(was, is, ' (no longer)')),
    ...listed('Sets tested at the ref that have no record now', untested),
    ...(pairs === null ? ['Pairs of rows: name the log of scripts/drags/switch.ts with --pairs <log> to have it here too.'] : [`Pairs of rows, by the log given: ${sum(pairs)}`, ...listed('Pairs that fail now', failed(pairs))]),
    ...(pairsBefore === null ? [] : [`Pairs of rows, by the earlier log: ${sum(pairsBefore)}`, ...listed('Pairs that failed then', failed(pairsBefore))]),
    ...listed('Pairs that failed once and not when played again, by the records (a report only: no failure)', [...now.pairs].flatMap(([set, record]) => failedOnce(record).map((l) => `${set}: ${short(l, 260)}`))),
  ];
}

const NO_MENU = 'menu: not tested from the menu';
const NO_PAIRS = 'pairs: pairs of rows not tested';
const NO_PLAY = 'its row does not play: ';
const NOT_FINISHED = 'its row was not finished by the Play test: ';

// What keeps a set from green, by function number, and for the set as a whole; `again` its figures under
// BAR that are no proof, to be measured again on a quiet machine. By every rule: each checked function
// works and is shown, its row on the card plays, nothing of it is under BAR, its tracks are read, and it passes the menu's test and the locomotion gate. A spring function's result and verdict
// don't count (Erik, 21 December 2026: not until the springs stage is finished); its frames do, as in
// green.ts. Its rows that do not play stand in the report with what the card said (see notPlaying). Null where the set has no checked function that counts.
export function lacksOf(r: Records, set: string, silence = SILENCE_COUNTS_AGAINST_GREEN): { functions: Map<number, string[]>; set: string[]; standing: string[]; again: string[] } | null {
  const record = r.sets.get(set);
  const functions = new Map<number, string[]>();
  const whole: string[] = [];
  const add = (n: number, what: string) => functions.set(n, [...(functions.get(n) ?? []), what]);
  let counted = 0;
  resultsOf(r, set).forEach((f, i) => {
    if (!['works', 'partly', 'no', 'error'].includes(f.result) || isSpring(r, set, i + 1)) return;
    counted++;
    if (f.hold) add(i + 1, `held at ${f.result} (the sweep now: ${verdictOf(r, set, i + 1)})`);
    else if (f.result !== 'works') add(i + 1, `${f.result} by the check${f.cause ? ` (${f.cause})` : ''}`);
    else if (!isShown(r, set, i + 1)) add(i + 1, `${verdictOf(r, set, i + 1)} by the sweep`);
  });
  if (!counted) return null;
  for (const f of rowsNotPlaying(record, playedOf(r, set))) add(f.function, short((f.unfinished ? NOT_FINISHED : NO_PLAY) + f.reason));
  const status = statusOf(record, r.viewer.get(set) ?? null, playedOf(r, set), r.menu.get(set) ?? null, r.locomotion.get(set) ?? null, r.pairs.size ? (r.pairs.get(set) ?? null) : undefined, undefined, undefined, r.explained, r.loops.get(set) ?? null, seenOf(r.seen, set), silence);
  const slow = (what: string, text: string) => (what === 'roll' ? whole.push(`its roll ${text}`) : add(parseInt(what.slice('fn '.length)), what.includes(' after ') ? `${text}${what.slice(what.indexOf(' after '))}` : what.endsWith(IN_FIRST_PLAY) ? `${text}${IN_FIRST_PLAY}` : text));
  // A figure in words, with the load it was measured at.
  const firstLoad = (what: string) => (what.endsWith(IN_FIRST_PLAY) ? r.panel.get(set)?.functions.find((f: any) => `fn ${f.function}${IN_FIRST_PLAY}` === what)?.firstPlay.load : undefined);
  const told = (what: string, worst: number, proof: boolean) => `${worst} frames in the worst second (at load ${firstLoad(what) ?? figuresOf(r, set).find((f) => f.what === what && f.worst === worst && noProof(f) !== proof)!.load})`;
  for (const [what, worst] of status.slow.below) slow(what, told(what, worst, true));
  const again = status.slow.loaded.map(([what, worst]) => `${what} ${told(what, worst, false)}`);
  if (record.generated.unreadTracks) whole.push('a track is not read as a track');
  if (!status.measured) whole.push('no frame figure');
  for (const why of status.menu ?? []) whole.push(short(`menu: ${why}`));
  for (const why of status.locomotion ?? []) whole.push(short(why));
  for (const why of status.pairs ?? []) whole.push(short(`pairs: ${why}`));
  const standing = (status.standing ?? []).map((why) => short(why, 300));
  whole.push(...standing);
  return { standing, functions: new Map([...functions].sort(([a], [b]) => a - b)), set: whole, again };
}

// The commit from which on the tests keep what goes wrong by no single row's doing (standingFaults in green.ts). An older record is
// silent about it, and its set may be green only for that.
const KEEPS = 'd35795cd3';
const asked = new Map<string, boolean>();
const keeps = (commit: string) => asked.get(commit) ?? asked.set(commit, isIn(KEEPS, commit)).get(commit)!;
// Whether an entry of what the runners' pages showed is of this gate: its commit is none that the ref already had a run or an entry of.
function ofThisGate(then: Records): (entry: Seen) => boolean {
  const before = new Set([...Object.values(then.runs ?? {}).flatMap((runs) => Object.keys(runs)), ...Object.values(then.seen ?? {}).flatMap((sets) => Object.values(sets).map(({ commit }) => commit))]);
  return ({ commit }) => !before.has(commit);
}
// The sets that have no record yet that could show such a fault, by the kind of fault and the test that would show it. A record
// counts by the commit it was made at, or a later one that the runners held its set against and found it the same.
export function silentOn(r: Records, then: Records, isNew = keeps, silence = SILENCE_COUNTS_AGAINST_GREEN): { kind: StandingKind; test: string; sets: string[] }[] {
  const held = (stage: string, set: string) => Object.entries(r.runs?.[stage] ?? {}).some(([commit, sets]) => sets.split(' ').includes(set) && isNew(commit));
  const tells = (stage: string, records: Map<string, any>, set: string) => records.has(set) && (isNew(records.get(set).commit ?? '') || held(stage, set));
  // What a page found in silence on a runner is in no stored record: each set needs the entry of this gate's run too, and one in which
  // every row was measured.
  const ofGate = ofThisGate(then);
  const silentToo = (stage: string, set: string) => {
    const entry = r.seen?.[stage]?.[set];
    return !!entry && !entry.notSeen?.length && ofGate(entry) && !!r.runs?.[stage]?.[entry.commit]?.split(' ').includes(set);
  };
  const all = [...r.sets.keys()];
  const listing = all.filter((set) => listOf(r, set).length); // the others have nothing to play
  const play = listing.filter((set) => !tells('play', r.panel, set));
  const sweep = listing.filter((set) => !tells('sweep', r.viewer, set));
  const pairs = [...r.pairs.keys()].filter((set) => !tells('pairs', r.pairs, set)); // only sets packed for the site have a record
  const silent: { kind: StandingKind; test: string; sets: string[] }[] = [
    { kind: 'between two rows', test: 'the Play test', sets: play },
    { kind: 'as the model opened', test: 'the Play test', sets: play },
    { kind: 'as the model opened', test: 'the sweep', sets: sweep },
    { kind: 'as the model opened', test: 'the pairs of rows', sets: pairs },
    { kind: 'in the roll', test: 'the sweep', sets: sweep },
    { kind: 'frames measured again', test: 'the sweep', sets: sweep },
    { kind: 'without a page', test: 'scripts/loops.ts', sets: all.filter((set) => !r.loops.has(set)) },
    ...(silence
      ? [
          { kind: 'in silence' as const, test: 'the Play test', sets: listing.filter((set) => !silentToo('play', set)) },
          { kind: 'in silence' as const, test: 'the sweep', sets: listing.filter((set) => !silentToo('sweep', set)) },
          { kind: 'in silence' as const, test: 'the pairs of rows', sets: [...r.pairs.keys()].filter((set) => !silentToo('pairs', set)) },
        ]
      : []),
  ];
  return silent.filter(({ sets }) => sets.length);
}

// 7. The green sets.
export function greenSection(now: Records, then: Records, isNew = keeps, silence = SILENCE_COUNTS_AGAINST_GREEN): string[] {
  const lacks = (r: Records) => new Map([...r.sets.keys()].map((set) => [set, lacksOf(r, set, silence)]));
  const [is, was] = [lacks(now), lacks(then)];
  type Lacks = ReturnType<typeof lacksOf> | undefined;
  const isRight = (l: Lacks) => !!l && l.functions.size === 0 && l.set.length === 0;
  const isGreen = (l: Lacks) => isRight(l) && l!.again.length === 0;
  const greens = (all: typeof is) => [...all.keys()].filter((set) => isGreen(all.get(set)));
  const [green, before] = [greens(is), greens(was)];
  const told = (set: string) => {
    const l = is.get(set);
    return l ? [...[...l.functions].map(([n, what]) => `fn ${n} ${what.join(' and ')}`), ...l.set, ...l.again.map((x) => `${x}, no proof`)].join('; ') : 'nothing of it is checked';
  };
  const again = [...is.keys()].filter((set) => isRight(is.get(set)) && !isGreen(is.get(set)));
  // Those that only a row that does not play keeps from green: by the rule before gate 762 they were green.
  const onlyRows = (l: Lacks) => !!l && l.functions.size > 0 && l.set.length === 0 && l.again.length === 0 && [...l.functions.values()].flat().every((what) => what.startsWith(NO_PLAY) || what.startsWith(NOT_FINISHED));
  const hidden = [...is.keys()].filter((set) => onlyRows(is.get(set)));
  const row = (m: Misjudged) => `${m.set} fn ${m.function}: ${m.why} (the test is mended by ${m.mend})`;
  // Those that only what stands by the set as a whole keeps from green (see standingFaults): what this rule of 1 January 2027 takes out.
  const onlyStanding = [...is.keys()].filter((set) => { const l = is.get(set); return !!l && l.functions.size === 0 && l.again.length === 0 && l.standing.length > 0 && l.set.length === l.standing.length; });
  // And the explanations: those that count, those that are not signed, and those that fit nothing any more.
  const stands = [...now.sets.keys()].flatMap((set) => standingFaults(playedOf(now, set), now.viewer.get(set) ?? null, now.loops.get(set), now.pairs.get(set), seenOf(now.seen, set), true).map((s) => ({ set, s })));
  const fitting = (e: Explained) => stands.some(({ set, s }) => fits(e, set, s));
  const reason = (e: Explained) => `${e.set}, ${e.kind}: ${e.words}: ${e.why}${e.decision === undefined ? '' : ` (decision ${e.decision})`}${e.proposed ? ' (proposed)' : ''}, until ${e.until}`;
  const explained = now.explained ?? [];
  const springs = [...green, ...again].flatMap((set) => listOf(now, set).flatMap((_, i) => (isSpring(now, set, i + 1) ? [`${set} fn ${i + 1}: ${resultsOf(now, set)[i]?.result} by the check, ${verdictOf(now, set, i + 1)}`] : [])));
  const near: string[] = [];
  const held: string[] = [];
  for (const [set, l] of is) {
    if (!l || isRight(l)) continue;
    if (l.functions.size === 1) {
      const [[n, what]] = [...l.functions];
      const besides = l.set.filter((x) => x !== NO_MENU);
      near.push(`${set} fn ${n}: ${what.join(' and ')}: ${doesOf(now, set, n)}${besides.length ? `; and for the set: ${besides.join('; ')}` : ''}${l.again.length ? `; and to measure again: ${l.again.join('; ')}` : ''}`);
    } else if (l.functions.size === 0) held.push(`${set}: ${told(set)}`);
  }
  // The status page and the site's menu go by green.ts alone, which does not ask whether each function is shown.
  const page = [...now.sets.keys()].filter((set) => resultsOf(now, set).length && statusOf(now.sets.get(set), now.viewer.get(set) ?? null, playedOf(now, set), now.menu.get(set) ?? null, now.locomotion.get(set) ?? null, now.pairs.get(set) ?? null, undefined, undefined, now.explained, now.loops.get(set) ?? null, seenOf(now.seen, set), silence).bucket === 4);
  const differ = [...page.filter((set) => !green.includes(set)).map((set) => `${set}: green on the status page, not here: ${told(set)}`), ...green.filter((set) => !page.includes(set)).map((set) => `${set}: green here, not on the status page`)];
  const silent = silentOn(now, then, isNew, silence);
  // While what the pages find in silence holds no set, what it would hold.
  const quiet = new Map<string, string[]>();
  for (const { set, s } of silence ? [] : stands) if (s.kind === 'in silence' && !explained.some((e) => isSigned(e) && fits(e, set, s))) quiet.set(set, [...(quiet.get(set) ?? []), s.words]);
  const unseen = new Set(silent.flatMap(({ sets }) => sets));
  return [
    `Green by every rule: ${green.length} now, ${before.length} at the ref.`,
    `Green now: ${green.join(' ')}`,
    `Sets with no record yet that could show what goes wrong there by no single function's doing: ${unseen.size}, ${green.filter((set) => unseen.has(set)).length} of them green.${unseen.size ? ' THE GATE FAILS until there are none.' : ''}`,
    ...listed('Of which kind, and by which test', silent.map(({ kind, test, sets }) => `${kind}, by ${test}: ${some(sets.length, 'set')}: ${sets.join(' ')}`)),
    ...listed('Green but for figures without proof, to be measured again on a quiet machine', again.map((set) => `${set}: ${told(set)}`)),
    ...listed('No longer green, and not only for such figures', before.filter((set) => !green.includes(set) && !again.includes(set)).map((set) => `${set}: ${told(set)}`)),
    ...listed('Not green only because a row of the card does not play (green by the rule before gate 762)', hidden.map((set) => `${set}: ${told(set)}`)),
    ...listed('Rows that the Play test misjudges, not counted (data/play-misjudged.json)', (now.misjudged ?? []).map(row)),
    ...listed('Of that file, lapsed, as the mend is in: play the set again and take the entry out', (now.lapsed ?? []).map(row)),
    ...listed('Not green only because of what went wrong there that is no single function\'s doing and is not explained', onlyStanding.map((set) => `${set}${before.includes(set) ? ' (green at the ref)' : ''}: ${told(set)}`)),
    ...(silence ? [] : listed(`Found in silence on their pages and not explained, which holds no set yet (SILENCE_COUNTS_AGAINST_GREEN in scripts/green.ts is off); of these sets ${green.filter((set) => quiet.has(set)).length} are green`, [...quiet].map(([set, words]) => `${set}${green.includes(set) ? ' (green)' : ''}: ${words.join('; ')}`))),
    ...listed('Such faults that are explained and signed, so not counted (data/faults-explained.json)', explained.filter((e) => isSigned(e) && fitting(e)).map(reason)),
    ...listed('Of that file, not signed, so it explains nothing', explained.filter((e) => !isSigned(e)).map(reason)),
    ...listed('Of that file, fitting no fault any more, or lapsed as the mend is in: take the entry out', [...explained.filter((e) => !fitting(e)), ...(now.explainedLapsed ?? [])].map(reason)),
    ...listed('Newly green, or green but for such figures', [...green, ...again].filter((set) => !before.includes(set))),
    ...listed('Spring functions of these sets (shown here, not counted)', springs),
    ...listed('One function short of green (only sets packed for the site are tested from the menu; that others are not is left out here)', near),
    ...listed('Every function is right, held back by something of the whole set', held),
    ...listed('Where the status page says otherwise', differ),
  ];
}

// A control of a blocked pair as section 8 tells it (blockedWords in green.ts is shorter, for the status page and the
// test's log): each stop with the rigid pieces that the two parts belong to, and why it stops there.
const WHY = { left: 'left', own: 'its own stop', unseen: 'alone it does not come so far that way' };
const stoppedBy = ({ control, went, alone, stops }: Blocked) =>
  `${control} goes ${went.toFixed(1)} of ${alone.toFixed(1)} LDU: ${stops.map(({ met: [a, b = 'the ground'], of, why }) => (a ? `${a} meets ${b} (rigid piece${of.length > 1 ? 's' : ''} ${of.join(' and ')}): ${WHY[why]}` : 'it goes as far as alone')).join(', and the other way ')}`;

// 8. The pairs of rows that the test calls blocked, by their records. To be read one by one, the new ones first: no fault
// where a motor left the model so, but one where the two parts should never touch (one put back inside another). New
// is one with a control that it did not have at the ref, or with another two rigid pieces that meet, or that the earlier
// row now left so (see blockedBy in green.ts).
export function blockedSection(now: Records, then: Records): string[] {
  const pairs = (r: Records) => new Map([...r.pairs].flatMap(([set, record]) => (record as Pairs).models.flatMap((m) => (m.blocked ?? []).map((b): [string, string] => {
    const same = JSON.stringify([m.model, b.from, b.to, b.back, blockedBy(b.controls)]);
    return [same, `${set}: ${pairWords(b)}: ${b.controls.map(stoppedBy).join('; ')}`];
  }))));
  const [is, was] = [pairs(now), pairs(then)];
  const only = (a: typeof is, keep: (key: string) => boolean) => [...a].filter(([key]) => keep(key)).map(([, line]) => line);
  return [
    ...listed('New since the ref', only(is, (key) => !was.has(key))),
    ...listed('As at the ref', only(is, (key) => was.has(key))),
    ...listed('Blocked at the ref, and no longer so', only(was, (key) => !is.has(key))),
  ];
}

// The sweep's records and the floor's, by the words for where each was made.
const sweeps = (r: Records): [string, Map<string, any>][] => [['by hand', r.viewer], ['by hand on the floor', r.floor]];
// All that the two saw of the loops: every control's strokes, a function's frames measured again, and the roll of the set.
const byHand = (r: Records): [string, LoopMoved[]][] => sweeps(r).flatMap(([how, records]) => [...records].flatMap(([set, swept]): [string, LoopMoved[]][] => [
  ...swept.functions.map((f: any): [string, LoopMoved[]] => [`${set} fn ${f.function} ${how}`, [...(Array.isArray(f.B) ? f.B : []).flatMap((b: any) => [...(b.loops ?? []), ...(b.loopsAgain ?? [])]), ...(f.loopsAgain ?? [])]]),
  [`${set} roll ${how}`, [swept.roll, swept.rollFirst, swept.rollAgain].flatMap((roll) => roll?.loops ?? [])],
]));

// 9. The chains, tracks and belts (scripts/loop-joints.ts): each laid for a whole round without a page (data/loops), and those
// that a row's Play or a hand's stroke moved, as the page drew them (in the Play test's and the sweep's records, the floor's among
// them: what stands there is a lead). A set that had loops and has fewer is a fault, and so is a gate at which none was measured.
export function loopsSection(now: Records, then: Records): string[] {
  // Every fault of a tree's records by where it was found, with its words.
  const faults = (r: Records) => {
    const out = new Map<string, string>();
    const add = (where: string, loops: LoopMoved[]) => loopWords(loops).forEach((words) => out.set(`${where}, ${words.split(':')[0]}`, words.slice(words.indexOf(':') + 2)));
    for (const [set, record] of r.loops as Map<string, LoopsRecord>) {
      const why = recordFaults(record);
      if (why.length) out.set(`${set}, one round without a page`, why.join('; '));
      for (const l of record.loops) if (l.faults) out.set(`${set}, one round without a page, the loop of ${l.links} links from ${l.first.split(' ')[0]}`, l.faults.join('; '));
    }
    for (const [set, panel] of r.panel) for (const f of panel.functions) add(`${set} fn ${f.function} by Play`, [...(f.runs ?? []), ...(f.further ?? [])].flatMap((x: any) => x.loops ?? []));
    for (const [set, panel] of r.panel) for (const l of panel.openedLoops ?? []) out.set(`${set}, as ${l.model} opened, ${l.loop}`, l.faults.join('; '));
    for (const [where, loops] of byHand(r)) add(where, loops);
    for (const [run, sets] of Object.entries(r.seen ?? {})) for (const [set, { machine, loops }] of Object.entries(sets)) for (const l of loops ?? []) if (l.faults) out.set(`${set} ${l.by.join(', ')} in the ${run} of ${machine}, ${l.loop}`, l.faults.join('; '));
    return out;
  };
  const [is, was] = [faults(now), faults(then)];
  // Held against the ref too, whatever the record itself says: one that is gone altogether says nothing.
  const fewer = [...then.loops].filter(([set, { loops }]) => loops.length > (now.loops.get(set)?.loops.length ?? 0));
  for (const [set, { loops }] of fewer) {
    const where = `${set}, one round without a page`;
    if (!is.has(where)) is.set(where, recordFaults({ set, loops: now.loops.get(set)?.loops ?? [], had: loops.length }).join());
    // Its old faults are not mended by that.
    for (const key of [...was.keys()]) if (key.startsWith(`${where}, the loop`) && !is.has(key)) was.delete(key);
  }
  const told = ([where, words]: [string, string]) => `${where}: ${words}`;
  const withLoops = [...now.loops.values()].filter(({ loops }) => loops.length).length;
  const all = [...now.loops].flatMap(([set, { loops }]) => (loops as LoopRecord[]).map((l) => ({ set, l })));
  // The loops that the page was seen to move, by Play or by hand, here or on a runner at this gate.
  const seen = new Set<string>();
  const moved = (set: string, loops: { loop: string }[] = []) => loops.forEach((l) => seen.add(`${set} ${l.loop.split(' ').at(-1)}`));
  for (const [set, panel] of now.panel) for (const f of panel.functions) for (const run of f.runs ?? []) moved(set, run.loops);
  for (const [where, loops] of byHand(now)) moved(where.split(' ')[0], loops);
  const here = seen.size;
  const ofGate = ofThisGate(then);
  for (const sets of Object.values(now.seen ?? {})) for (const [set, entry] of Object.entries(sets)) if (ofGate(entry)) moved(set, entry.loops);
  return [
    ...(now.loops.size ? [] : ['NO LOOP IS MEASURED: data/loops is empty or missing, scripts/loops.ts has not run on this tree. That is a fault, not a clean sheet.']),
    `${some(all.length, 'loop')} of links in ${some(withLoops, 'set')}, each laid for a whole round${then.loops.size ? '' : '; not measured at the ref'}.`,
    ...listed('Come apart, have no path, stand still or stand off their place, and not so at the ref', [...is].filter(([where]) => !was.has(where)).map(told)),
    ...listed('The same, as at the ref', [...is].filter(([where]) => was.has(where)).map(told)),
    ...listed('At the ref, and no longer so', [...was].filter(([where]) => !is.has(where)).map(told)),
    ...listed('Held at a figure of their own', all.filter(({ l }) => l.known).map(({ set, l }) => `${set}, the loop of ${l.links} links from ${l.first}: ${l.widest} LDU, ${l.standing} in the model file: ${l.known}`)),
    `Seen to move on the page: ${here} by the stored records, ${seen.size} with what the runners' pages showed at this gate.`,
    ...listed('Moved by no row and no hand, here or on a runner, so not seen on the page', all.filter(({ set, l }) => !seen.has(`${set} ${l.first.split(' ')[0]}`)).map(({ set, l }) => `${set}, the loop of ${l.links} links from ${l.first}`)),
  ];
}

// 10. What cut a hand's moves short, and what went wrong on the page: the sweep's strokes whose moves met the limit of time
// (movesLimited), and the errors of every test that keeps them (scripts/drags/page-errors.ts).
export function pageSection(now: Records, then: Records): string[] {
  const ofGate = ofThisGate(then);
  const limited = (r: Records) => {
    const out = new Map<string, string>();
    for (const [how, records] of sweeps(r)) for (const [set, swept] of records) for (const f of swept.functions) for (const b of Array.isArray(f.B) ? f.B : []) {
      const moves = (b.drags ?? []).reduce((n: number, d: any) => n + (d.movesLimited ?? 0), 0);
      if (moves) out.set(`${set} fn ${f.function} p${String(b.control).replace(/^p/, '')}${how === 'by hand' ? '' : ' on the floor'}`, `${some(moves, 'move')} in ${some(b.drags.filter((d: any) => d.movesLimited).length, 'stroke')}`);
    }
    return out;
  };
  // Every error thrown, by where it came and its words, with how often.
  const errors = (r: Records) => {
    const out = new Map<string, string>();
    const add = (where: string, all: Heard[] = []) => {
      for (const e of all) if (e.kind === 'thrown') out.set(`${where}${e.opening ? ', as the model opened' : ''}: ${errorWords(e)}`, some(e.times, 'time'));
    };
    for (const [how, records] of sweeps(r)) for (const [set, swept] of records) {
      for (const f of swept.functions) add(`${set} fn ${f.function} ${how}`, [...(f.errors ?? []), ...(f.errorsAgain ?? [])]);
      add(`${set} roll ${how}`, [swept.roll, swept.rollFirst, swept.rollAgain].flatMap((roll) => roll?.errors ?? []));
    }
    for (const [set, panel] of r.panel) for (const { when, errors } of panel.asides ?? []) add(`${set} by Play, ${when}`, errors);
    for (const [set, panel] of r.panel) for (const f of panel.functions) add(`${set} fn ${f.function} by Play`, [...(f.runs ?? []), ...(f.further ?? [])].flatMap((x: any) => x.errors ?? []));
    for (const [set, { models }] of r.pairs) for (const m of models) for (const e of m.errors ?? []) add(`${set}${e.from === undefined ? '' : ` fn ${e.from}${e.back ? ' (turned back)' : ''} then fn ${e.to}`}`, [e]);
    return out;
  };
  // What the pages found in silence, each once for its set, with the tests that met it: a rubber band is told of at every row.
  const silent = (r: Records) => {
    const out = new Map<string, string>();
    const add = (set: string, by: string, all: Silent[]) => {
      for (const s of eachOnce(all)) out.set(`${set}: ${s.words}`, [...(out.get(`${set}: ${s.words}`)?.split('; ') ?? []), `${by}${s.opening ? ' as the model opened' : ''}`].join('; '));
    };
    for (const [by, records] of [...sweeps(r), ['by Play', r.panel], ['in the pairs of rows', r.pairs]] as [string, Map<string, PageRecord>][]) for (const [set, record] of records) add(set, by, silentIn(record));
    for (const set of r.sets.keys()) for (const floor of [false, true]) add(set, `on a runner${floor ? ', on the floor' : ''}`, seenOf(r.seen, set, floor).flatMap((s) => s.silent ?? []));
    return out;
  };
  const told = ([where, how]: [string, string]) => `${where}, ${how}`;
  const against = (title: string, is: Map<string, string>, was: Map<string, string>) => [
    ...listed(`${title}, and not so at the ref`, [...is].filter(([where]) => !was.has(where)).map(told)),
    ...listed(`${title}, as at the ref`, [...is].filter(([where]) => was.has(where)).map(told)),
  ];
  return [
    ...against('Errors thrown on the page (their function or pair does not pass; any other holds its set from green until it is explained)', errors(now), errors(then)),
    ...against(`What the page found wrong in silence (each to be explained before the gate closes${SILENCE_COUNTS_AGAINST_GREEN ? '; until then it holds its set from green' : ', not counted against green'})`, silent(now), silent(then)),
    ...listed('Not measured (the page died, was too slow, or its motor was cut off), though there is a verdict: each is to be played again', Object.entries(now.seen ?? {}).flatMap(([run, sets]) => Object.entries(sets).filter(([, entry]) => ofGate(entry)).flatMap(([set, { notSeen }]) => (notSeen ?? []).map((what) => `${set}, the ${run}: ${what}`)))),
    ...against("Strokes with moves cut short by the limit of a move's time", limited(now), limited(then)),
  ];
}

// The worse lines, as the ratchet prints them: it is run as it stands in this tree, so that its rule
// has one place.
function ratchet(ref: string): string[] {
  const run = spawnSync(process.execPath, [...process.execArgv, 'scripts/ratchet.ts', ref], { encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 });
  if (!run.stdout.startsWith('Against')) return [`THE RATCHET FAILED: ${short(run.stderr, 400)}`];
  return run.stdout.trimEnd().split('\n').map((l, i) => (i === 0 ? `The ratchet: ${l}` : l));
}

function main(args: string[]) {
  const option = (name: string) => (args.includes(name) ? readFileSync(args[args.indexOf(name) + 1], 'utf-8') : null);
  const ref = args[0];
  if (!ref || ref.startsWith('--')) {
    console.error('Usage: tsx scripts/gate-close.ts <git ref to compare with> [--pairs <log>] [--pairs-before <log>]');
    process.exit(2);
  }
  const [pairs, pairsBefore] = [option('--pairs'), option('--pairs-before')];
  const [now, then] = [readRecords('.'), recordsAt(ref)];
  const kinds: Kind[] = JSON.parse(readFileSync('data/mechanisms.json', 'utf-8')).kinds;
  const hash = (r: string) => execFileSync('git', ['rev-parse', '--short', r], { encoding: 'utf-8' }).trim();
  const uncommitted = execFileSync('git', ['status', '--short', '--', 'data'], { encoding: 'utf-8' }).split('\n').filter(Boolean).length;
  console.log(`The records of this tree (${hash('HEAD')}${uncommitted ? `, with ${some(uncommitted, 'file')} of data/ not committed` : ''}) against ${ref} (${hash(ref)}).`);
  const section = (title: string, lines: string[]) => console.log(`\n${title}\n${lines.join('\n')}`);
  section('1. THE FUNCTION CHECK', [...checkSection(now, then), ...ratchet(ref)]);
  section('2. THE SWEEP', sweepSection(now, then));
  section('3. FRAME FIGURES', framesSection(now, then));
  section('4. LOCOMOTION', locomotionSection(now, then));
  section('5. PLAY ROWS', playSection(now, then, kinds));
  section('6. THE MENU TEST AND THE PAIRS OF ROWS', menuSection(now, then, pairs, pairsBefore));
  section('7. GREEN SETS', greenSection(now, then));
  section('8. PAIRS OF ROWS BLOCKED BY WHAT THE EARLIER ROW LEFT', blockedSection(now, then));
  section('9. CHAINS, TRACKS AND BELTS', loopsSection(now, then));
  section('10. ERRORS ON THE PAGE, AND MOVES CUT SHORT', pageSection(now, then));
  const fails = gateFails(now, then);
  for (const line of fails) console.log(`\n${line}`);
  if (fails.length) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
