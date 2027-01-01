// The train benchmark, and the panel's test for trains: opens each train set in the viewer, as the
// Train status page links it (?train=…), starts its train with the Mechanisms card's Run row (its
// Play button, which turns the control of its "run" function in data/trains the way forward, at the
// train's default speed), and counts the frames drawn in each second for 18 seconds from the press on. It keeps
// the average and the lowest of those 18 figures in data/train-fps.json, which the Train status
// page shows (scripts/status-page.ts --trains). The page is opened afresh for each set, so this is the row's first play,
// what a visitor meets, and its first seconds count, the press's freeze with them (decision 788; the orchestrator, 1 January
// 2027; before, the count began 3 seconds after the press: a record without `fromPress`). As in the Play test: a wait for a
// reading of the mechanism, in which the page stays live, is left out and recorded (`waited`); and where the lowest second
// has under 12 frames the set is opened and played three times, and the middle one counts (openedPlays in
// scripts/drags/row-figure.ts), all three kept in `each`. And it writes the Run row's verdict to
// data/panel/trains/<set>.json, in the panel test's form (see PanelRecord in src/panel-rows.ts):
// "plays" where the turned wheel went at least once its own round (2π times its tread's radius) in
// those seconds. The card lists a train's Run row only where that record says it plays. The browser has no window and draws with the
// graphics card, as the drag scripts' browsers do; on a busy machine the figures are lower.
//
//   npx tsx scripts/train-fps.ts http://localhost:5183            every train set, one at a time
//   npx tsx scripts/train-fps.ts http://localhost:5183 7740-1     only the sets named
//
// Before each set it waits until the machine is quiet: the pool holds no job and the load over the
// last minute is under IDLE_LOAD. With --load <n> (the orchestrator's word, when it gives this
// benchmark its turn beside another single page) it waits only for a load under n, whatever else
// is in the pool (the pool still gives each browser its room), and a set whose load passed n while
// it was measured is measured again once at the end. With --wait <minutes> it waits at most that long in all (180 at
// most, decision 402), and stops with the sets not yet measured left as they were. Each set's
// figures keep the load they were measured at, and as `beside` what else ran on the machine while the frames
// were counted (scripts/beside.ts): up to about 0.6 cores is the empty Mac mini. Nothing is judged by it yet.
// And the stalls from the press of Play to the last counted second (see stallFigures in scripts/drags/drag.ts):
// the press's own freeze, the longest gap between frames after it and when it began, and the gaps over 200 ms.
// Those are a report only.
//
// The viewer must be running (port 5183 is preview-train's). Each set's browser runs in the
// machine's pool (scripts/check-pool.ts), one set at a time, so no two browsers share the graphics
// card while they count. With --one <set> it measures that set only and prints one line of JSON
// (what each pooled child does).

import { spawn } from 'node:child_process';
import { loadavg } from 'node:os';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { calibrate, FRAME_HOOK, frameFigures, LAUNCH, LIBRARY, STALLS_NOT_JUDGED, withoutWaits, type FrameFigures, type FrameWindow } from './drags/drag.ts';
import { OPENED_MOST, openedPlays } from './drags/row-figure.ts';
import { poolDir } from './check-pool.ts';
import { besideEnd, besideStart } from './beside.ts';

const SECONDS = 18; // from the press on
const OUT = join('data', 'train-fps.json');
const PANELS = join('data', 'panel', 'trains');
// The machine is quiet when the load over the last minute is under this (it has 12 cores).
const IDLE_LOAD = 2;
const args = process.argv.slice(2);
const base = args[0];
if (!base?.startsWith('http')) throw new Error("give the viewer's address first, e.g. http://localhost:5183");

// A train set's record, and the part its run turns: "p305 996" is part 305.
// (And its place in the set's list of functions, from 1, as the panel's record names it.)
// (And whether the check found it works: one that doesn't has no Run row to play, see trainPanel.)
function runPart(set: string): { model: string; part: number; n: number; works: boolean } | null {
  const data = JSON.parse(readFileSync(join('data', 'trains', `${set}.json`), 'utf-8'));
  const functions: { kind?: string; control?: string }[] = data.curated?.functions ?? [];
  const i = functions.findIndex((fn) => fn.kind === 'run' && fn.control);
  return i >= 0 ? { model: data.curated.model, part: Number(functions[i].control!.split(' ')[0].slice(1)), n: i + 1, works: data.generated?.functions?.[i]?.result === 'works' } : null;
}

// What one play of a set gives (see --one).
type Played = FrameFigures & { part: number; n: number; model: string; pressed: boolean; running: boolean; turning: boolean; moved: number; round: number; waited: number[]; perSecond: number[] };

const oneAt = args.indexOf('--one');
if (oneAt >= 0) {
  const set = args[oneAt + 1];
  const run = runPart(set);
  if (!run) throw new Error(`${set}: no run function with a control`);
  const browser = await chromium.launch(LAUNCH);
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    // tsx names functions with a helper the page does not have.
    await page.addInitScript('window.__name = (f) => f');
    await page.addInitScript(FRAME_HOOK);
    const name = run.model.replace(/^.*\//, '');
    // (option=paneltest: the card lists the Run row before its record says it plays, for this test.)
    await page.goto(`${base}/?train=${encodeURIComponent(name)}&option=debug,paneltest${LIBRARY}`);
    const play = 'button.play[aria-label="Play: Run"]';
    await page.waitForFunction((play) => document.querySelector(play) || /^Error/.test(document.getElementById('summary')?.textContent ?? ''), play, { timeout: 600_000 });
    // As the Play test does, once the page has read what may run into what.
    await page.waitForFunction(`(document.getElementById('collision-note')?.textContent ?? '') === '' && !!window.kinebrick?.collisions() && !window.kinebrick.collisions().waiting`, null, { timeout: 600_000 });
    const calibMs = await calibrate(page);
    // What else runs on the machine while the frames are counted: looked at just before and just after, with the browser open.
    const start = besideStart();
    // Started by the card's Play button, as a visitor starts it (clicked in the page: the card may
    // be closed). The window for the frames opens just before the press.
    await page.evaluate('window.kbFrames.openWindow(true)');
    const result = await page.evaluate(async ([seconds, part, play]) => {
      const k = (window as any).kinebrick;
      if (!k?.mech) return { error: document.getElementById('summary')?.textContent ?? 'not loaded' };
      // Once round its tread: how far the wheel's rim goes in one turn.
      const tread = k.mech.treads.find((t: { body: number }) => t.body === k.mech.bodyOf[part]);
      const round = 2 * Math.PI * (tread?.radius ?? 0);
      // How far the turned part went, summed second by second (a train on a loop may end near its start).
      const where = () => k.matrices()[part].elements.slice(12, 15) as number[];
      let was = where();
      let moved = 0;
      let turning = false;
      const button = document.querySelector(play) as HTMLButtonElement | null;
      const from = performance.now();
      button?.click();
      // (Its waits for a reading come on top: see shiftWaits in src/main.ts.)
      const waits = () => { const { waited, waiting } = k.shiftWaits() as { waited: number[]; waiting: number }; return [...waited, ...(waiting ? [waiting] : [])]; };
      while (performance.now() - from - waits().reduce((a, b) => a + b, 0) < seconds * 1000) {
        await new Promise((r) => setTimeout(r, 1000));
        const is = where();
        moved += Math.hypot(is[0] - was[0], is[1] - was[1], is[2] - was[2]);
        was = is;
        turning ||= k.interaction.motorRunning() && k.interaction.motorPart() === part;
      }
      return { pressed: !!button, running: k.interaction.motorRunning(), moved, round, turning, waited: waits().map((ms) => Math.round(ms / 100) / 10) };
    }, [SECONDS, run.part, play] as [number, number, string]);
    await page.evaluate('window.kbFrames.closeWindow(false)');
    const beside = besideEnd(start);
    const windows = ((await page.evaluate('window.kbFrames.take()')) as FrameWindow[]).map(withoutWaits);
    // The frames of each whole second from the press on, as frameFigures counts them.
    const [w] = windows;
    const perSecond = Array.from({ length: Math.floor((w.end - w.at) / 1000) }, (_, i) => w.t.filter((t) => t >= w.at + i * 1000 && t < w.at + (i + 1) * 1000).length);
    console.log(JSON.stringify({ set, part: run.part, n: run.n, model: run.model, ...result, ...frameFigures(windows, calibMs, 1), perSecond, beside }));
  } finally {
    await browser.close();
  }
} else {
  // Every train set the page shows, or those named; one at a time, each in the pool.
  const named = args.slice(1).filter((a, i) => !a.startsWith('--') && args[i] !== '--wait' && args[i] !== '--load');
  const sets = readdirSync(join('data', 'trains'))
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.replace(/\.json$/, ''))
    .filter((s) => runPart(s) && (!named.length || named.includes(s)))
    .sort();
  // A run the check doesn't find working has no Run row on the card: nothing to press.
  for (const s of sets.filter((s) => !runPart(s)!.works)) console.log(`${s}: its run doesn't work in the check, so the card has no Run row: not measured`);
  sets.splice(0, sets.length, ...sets.filter((s) => runPart(s)!.works));
  const kept: Record<string, unknown> = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf-8')) : {};
  const commit = execSync('git rev-parse --short HEAD', { encoding: 'utf-8' }).trim();
  const date = new Date().toISOString().slice(0, 10);
  let failed = 0;
  let rows = 0;
  const waitAt = args.indexOf('--wait');
  const until = Date.now() + Math.min(180, waitAt >= 0 ? Number(args[waitAt + 1]) : 0) * 60_000;
  // Whether the machine is quiet: no job in the pool, and a low load.
  const loadAt = args.indexOf('--load');
  const most = loadAt >= 0 ? Number(args[loadAt + 1]) : null;
  const quiet = () => (most !== null ? loadavg()[0] < most : loadavg()[0] < IDLE_LOAD && !readdirSync(poolDir()).some((f) => f.endsWith('.json')));
  // The sets to measure, and those measured again at the end (see --load).
  const queue = [...sets];
  const again = new Set<string>();
  for (let q = 0; q < queue.length; q++) {
    const set = queue[q];
    while (!quiet() && Date.now() < until) await new Promise((r) => setTimeout(r, 30_000));
    if (!quiet() && waitAt >= 0) {
      console.log(`The machine was not quiet within the wait; ${set} and the sets after it are not measured`);
      failed += queue.length - q;
      break;
    }
    // Each play is in a browser and a page of its own.
    const play = async (): Promise<Played> => {
      const out = await new Promise<{ code: number | null; text: string }>((resolve) => {
        const child = spawn('npx', ['tsx', 'scripts/check-pool.ts', 'run', '--mb', '3000', '--what', `train fps ${set}`, '--', 'npx', 'tsx', 'scripts/train-fps.ts', base, '--one', set], { stdio: ['ignore', 'pipe', 'pipe'] });
        let text = '';
        child.stdout.on('data', (d) => (text += d));
        child.stderr.on('data', (d) => (text += d));
        child.on('close', (code) => resolve({ code, text }));
      });
      const line = out.text.split('\n').find((l) => l.startsWith('{'));
      const found = line ? JSON.parse(line) : null;
      if (out.code !== 0 || !found?.perSecond) throw new Error(found?.error ?? out.text.trim().split('\n').slice(-2).join(' '));
      return found;
    };
    const all: Played[] = [];
    let counted: Played[] | null = null;
    let why = `the machine was too busy in its plays`;
    try {
      while (!counted && all.length < OPENED_MOST) {
        all.push(await play());
        counted = openedPlays(all);
      }
    } catch (e) {
      why = (e as Error).message;
    }
    if (!counted) {
      failed++;
      console.log(`${set}: failed: ${why}`);
      continue;
    }
    // A set whose load passed --load while it was measured goes again at the end, once.
    const highest = Math.max(...counted.map((f) => f.load));
    if (most !== null && highest >= most && !again.has(set)) {
      again.add(set);
      queue.push(set);
      console.log(`${set}: the load reached ${highest}, over ${most}: measured again at the end`);
      continue;
    }
    // The middle one of three, or the one.
    const found = [...counted].sort((a, b) => a.worst - b.worst)[Math.floor(counted.length / 2)];
    const { perSecond, load } = found;
    const average = Math.round(perSecond.reduce((a, b) => a + b, 0) / perSecond.length);
    const lowest = found.worst;
    // The Run row's verdict, in the panel test's form (see PanelRecord in src/panel-rows.ts).
    const plays = found.pressed && found.turning && found.running && found.round > 0 && found.moved >= found.round;
    const reason = !found.pressed ? 'the card has no Run row' : !found.turning ? 'Play did not turn its wheel' : `the train went ${Math.round(found.moved)} LDU, less than once round its wheel (${Math.round(found.round)} LDU)`;
    mkdirSync(PANELS, { recursive: true });
    writeFileSync(join(PANELS, `${set}.json`), JSON.stringify({ set, commit, date, mode: 'train-fps', functions: [{ function: found.n, model: found.model, verdict: plays ? 'plays' : 'does not play', ...(plays ? {} : { reason }), load, runs: [{ moved: Math.round(found.moved), round: Math.round(found.round) }] }] }, null, 2) + '\n');
    console.log(`${set}: Run ${plays ? 'plays' : `does not play: ${reason}`}`);
    if (plays) rows++;
    // Not kept if the train didn't run: the figures would be of a still model.
    if (!found.running || found.moved < 1) {
      failed++;
      console.log(`${set}: the train did not run (part ${found.part}, moved ${Math.round(found.moved)} LDU); not kept`);
      continue;
    }
    kept[set] = { average, lowest, part: found.part, perSecond, load, fromPress: true, ...(found.waited.length ? { waited: found.waited } : {}), ...(counted.length > 1 ? { each: counted.map((f) => ({ lowest: f.worst, longestMs: f.longestMs, pressMs: f.pressMs, load: f.load })) } : {}), longestMs: found.longestMs, pressMs: found.pressMs, stallMs: found.stallMs, stallAt: found.stallAt, gaps200: found.gaps200, stalls: STALLS_NOT_JUDGED, ...(found.beside ? { beside: found.beside } : {}), date, commit };
    console.log(`${set}: ${average} fps on average, ${lowest} at the lowest${counted.length > 1 ? `, the middle one of ${counted.map((f) => f.worst).join(', ')}` : ''}, press ${found.pressMs} ms, longest gap ${found.longestMs} ms${found.waited.length ? `, waited ${found.waited.join(' and ')} s` : ''} (part ${found.part}, moved ${Math.round(found.moved)} LDU, load ${load}${found.beside ? `, ${found.beside.othersCores} cores busy with other work` : ''})`);
  }
  const sorted = Object.fromEntries(Object.keys(kept).sort().map((k) => [k, kept[k]]));
  writeFileSync(OUT, JSON.stringify(sorted, null, 2) + '\n');
  console.log(`${sets.length - failed} of ${sets.length} sets measured, written to ${OUT}; the Run row plays in ${rows}, written to ${PANELS}`);
  if (failed) process.exitCode = 1;
}
