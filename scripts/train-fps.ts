// The train benchmark, and the panel's test for trains: opens each train set in the viewer, as the
// Train status page links it (?train=…), starts its train with the Mechanisms card's Run row (its
// Play button, which turns the control of its "run" function in data/trains the way forward, at the
// train's default speed), and counts the frames drawn in each second for 15 seconds. It keeps
// the average and the lowest of those 15 figures in data/train-fps.json, which the Train status
// page shows (scripts/status-page.ts --trains). And it writes the Run row's verdict to
// data/panel/trains/<set>.json, in the panel test's form (see PanelRecord in src/panel-rows.ts):
// "plays" where the turned wheel went at least once its own round (2π times its tread's radius) in
// the 15 seconds. The card lists a train's Run row only where that record says it plays. The browser has no window and draws with the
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
import { FRAME_HOOK, LAUNCH, LIBRARY, STALLS_NOT_JUDGED, stallFigures, type FrameWindow } from './drags/drag.ts';
import { poolDir } from './check-pool.ts';
import { besideEnd, besideStart } from './beside.ts';

const SECONDS = 15;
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
    // Started by the card's Play button, as a visitor starts it (clicked in the page: the card may
    // be closed). Let the train get going, then count the frames each second.
    // (The window for the stalls opens just before the press, and closes after the counted seconds.)
    await page.evaluate('window.kbFrames.openWindow(true)');
    const pressed = await page.evaluate((play) => {
      const button = document.querySelector(play) as HTMLButtonElement | null;
      button?.click();
      return !!button;
    }, play);
    await page.waitForTimeout(3000);
    // What else runs on the machine while the frames are counted: looked at just before and just after, with the browser open.
    const start = besideStart();
    const result = await page.evaluate(async ([seconds, part]) => {
      const k = (window as any).kinebrick;
      if (!k?.mech) return { error: document.getElementById('summary')?.textContent ?? 'not loaded' };
      // Once round its tread: how far the wheel's rim goes in one turn.
      const tread = k.mech.treads.find((t: { body: number }) => t.body === k.mech.bodyOf[part]);
      const round = 2 * Math.PI * (tread?.radius ?? 0);
      const turning = k.interaction.motorRunning() && k.interaction.motorPart() === part;
      const at = (m: any) => [m.elements[12], m.elements[13], m.elements[14]];
      // How far the turned part went, summed second by second (a train on a loop may end near its start).
      const where = () => at(k.matrices()[k.interaction.motorPart()]);
      let was = where();
      let moved = 0;
      let frames = 0;
      let counting = true;
      const tick = () => {
        frames++;
        if (counting) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      const perSecond: number[] = [];
      let last = performance.now();
      for (let i = 0; i < seconds; i++) {
        await new Promise((r) => setTimeout(r, 1000));
        const now = performance.now();
        perSecond.push((frames * 1000) / (now - last));
        frames = 0;
        last = now;
        const is = where();
        moved += Math.hypot(is[0] - was[0], is[1] - was[1], is[2] - was[2]);
        was = is;
      }
      counting = false;
      return { perSecond, running: k.interaction.motorRunning(), moved, round, turning };
    }, [SECONDS, run.part] as [number, number]);
    const beside = besideEnd(start);
    await page.evaluate('window.kbFrames.closeWindow(false)');
    const stalls = stallFigures((await page.evaluate('window.kbFrames.take()')) as FrameWindow[]);
    console.log(JSON.stringify({ set, part: run.part, n: run.n, model: run.model, pressed, ...result, ...stalls, beside }));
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
    const load = Math.round(loadavg()[0] * 10) / 10;
    const out = await new Promise<{ code: number | null; text: string }>((resolve) => {
      const child = spawn('npx', ['tsx', 'scripts/check-pool.ts', 'run', '--mb', '3000', '--what', `train fps ${set}`, '--', 'npx', 'tsx', 'scripts/train-fps.ts', base, '--one', set], { stdio: ['ignore', 'pipe', 'pipe'] });
      let text = '';
      child.stdout.on('data', (d) => (text += d));
      child.stderr.on('data', (d) => (text += d));
      child.on('close', (code) => resolve({ code, text }));
    });
    // A set whose load passed --load while it was measured goes again at the end, once.
    const loadAfter = Math.round(loadavg()[0] * 10) / 10;
    if (most !== null && Math.max(load, loadAfter) >= most && !again.has(set)) {
      again.add(set);
      queue.push(set);
      console.log(`${set}: the load reached ${Math.max(load, loadAfter)}, over ${most}: measured again at the end`);
      continue;
    }
    const line = out.text.split('\n').find((l) => l.startsWith('{'));
    const found = line ? JSON.parse(line) : null;
    if (out.code !== 0 || !found?.perSecond) {
      failed++;
      console.log(`${set}: failed: ${found?.error ?? out.text.trim().split('\n').slice(-2).join(' ')}`);
      continue;
    }
    const perSecond: number[] = found.perSecond;
    const average = Math.round(perSecond.reduce((a, b) => a + b, 0) / perSecond.length);
    const lowest = Math.round(Math.min(...perSecond));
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
    kept[set] = { average, lowest, part: found.part, perSecond: perSecond.map((x) => Math.round(x)), load, pressMs: found.pressMs, stallMs: found.stallMs, stallAt: found.stallAt, gaps200: found.gaps200, stalls: STALLS_NOT_JUDGED, ...(found.beside ? { beside: found.beside } : {}), date, commit };
    console.log(`${set}: ${average} fps on average, ${lowest} at the lowest (part ${found.part}, moved ${Math.round(found.moved)} LDU, load ${load}${found.beside ? `, ${found.beside.othersCores} cores busy with other work` : ''})`);
  }
  const sorted = Object.fromEntries(Object.keys(kept).sort().map((k) => [k, kept[k]]));
  writeFileSync(OUT, JSON.stringify(sorted, null, 2) + '\n');
  console.log(`${sets.length - failed} of ${sets.length} sets measured, written to ${OUT}; the Run row plays in ${rows}, written to ${PANELS}`);
  if (failed) process.exitCode = 1;
}
