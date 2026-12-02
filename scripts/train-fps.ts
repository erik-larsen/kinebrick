// The train benchmark: opens each train set in the viewer, as the Train status page links it
// (?train=…), sets the wheel that runs its train turning with Auto spin (the control of its "run"
// function in data/trains), and counts the frames drawn in each second for 15 seconds. It keeps
// the average and the lowest of those 15 figures in data/train-fps.json, which the Train status
// page shows (scripts/status-page.ts --trains). The browser has no window and draws with the
// graphics card, as the drag scripts' browsers do; on a busy machine the figures are lower.
//
//   npx tsx scripts/train-fps.ts http://localhost:5183            every train set, one at a time
//   npx tsx scripts/train-fps.ts http://localhost:5183 7740-1     only the sets named
//
// Before each set it waits until the machine is quiet: the pool holds no job and the load over the
// last minute is under IDLE_LOAD. With --wait <minutes> it waits at most that long in all (180 at
// most, decision 402), and stops with the sets not yet measured left as they were. Each set's
// figures keep the load they were measured at.
//
// The viewer must be running (port 5183 is preview-train's). Each set's browser runs in the
// machine's pool (scripts/check-pool.ts), one set at a time, so no two browsers share the graphics
// card while they count. With --one <set> it measures that set only and prints one line of JSON
// (what each pooled child does).

import { spawn } from 'node:child_process';
import { loadavg } from 'node:os';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { LAUNCH, LIBRARY } from './drags/drag.ts';
import { poolDir } from './check-pool.ts';

const SECONDS = 15;
const OUT = join('data', 'train-fps.json');
// The machine is quiet when the load over the last minute is under this (it has 12 cores).
const IDLE_LOAD = 2;
const args = process.argv.slice(2);
const base = args[0];
if (!base?.startsWith('http')) throw new Error("give the viewer's address first, e.g. http://localhost:5183");

// A train set's record, and the part its run turns: "p305 996" is part 305.
function runPart(set: string): { model: string; part: number } | null {
  const data = JSON.parse(readFileSync(join('data', 'trains', `${set}.json`), 'utf-8'));
  const run = (data.curated?.functions ?? []).find((fn: { kind?: string; control?: string }) => fn.kind === 'run' && fn.control);
  return run ? { model: data.curated.model, part: Number(run.control.split(' ')[0].slice(1)) } : null;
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
    const name = run.model.replace(/^.*\//, '');
    await page.goto(`${base}/?train=${encodeURIComponent(name)}&option=debug${LIBRARY}&autospin=${run.part}`);
    await page.waitForFunction(() => (window as any).kinebrick?.mech || /^Error/.test(document.getElementById('summary')?.textContent ?? ''), null, { timeout: 600_000 });
    // Let the train get going, then count the frames each second.
    await page.waitForTimeout(3000);
    const result = await page.evaluate(async (seconds) => {
      const k = (window as any).kinebrick;
      if (!k?.mech) return { error: document.getElementById('summary')?.textContent ?? 'not loaded' };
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
      return { perSecond, running: k.interaction.motorRunning(), moved };
    }, SECONDS);
    console.log(JSON.stringify({ set, part: run.part, ...result }));
  } finally {
    await browser.close();
  }
} else {
  // Every train set the page shows, or those named; one at a time, each in the pool.
  const named = args.slice(1).filter((a, i) => !a.startsWith('--') && args[i] !== '--wait');
  const sets = readdirSync(join('data', 'trains'))
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.replace(/\.json$/, ''))
    .filter((s) => runPart(s) && (!named.length || named.includes(s)))
    .sort();
  const kept: Record<string, unknown> = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf-8')) : {};
  const commit = execSync('git rev-parse --short HEAD', { encoding: 'utf-8' }).trim();
  const date = new Date().toISOString().slice(0, 10);
  let failed = 0;
  const waitAt = args.indexOf('--wait');
  const until = Date.now() + Math.min(180, waitAt >= 0 ? Number(args[waitAt + 1]) : 0) * 60_000;
  // Whether the machine is quiet: no job in the pool, and a low load.
  const quiet = () => loadavg()[0] < IDLE_LOAD && !readdirSync(poolDir()).some((f) => f.endsWith('.json'));
  for (const set of sets) {
    while (!quiet() && Date.now() < until) await new Promise((r) => setTimeout(r, 30_000));
    if (!quiet() && waitAt >= 0) {
      console.log(`The machine was not quiet within the wait; ${set} and the sets after it are not measured`);
      failed += sets.length - sets.indexOf(set);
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
    // Not kept if the train didn't run: the figures would be of a still model.
    if (!found.running || found.moved < 1) {
      failed++;
      console.log(`${set}: the train did not run (part ${found.part}, moved ${Math.round(found.moved)} LDU); not kept`);
      continue;
    }
    kept[set] = { average, lowest, part: found.part, perSecond: perSecond.map((x) => Math.round(x)), load, date, commit };
    console.log(`${set}: ${average} fps on average, ${lowest} at the lowest (part ${found.part}, moved ${Math.round(found.moved)} LDU, load ${load})`);
  }
  const sorted = Object.fromEntries(Object.keys(kept).sort().map((k) => [k, kept[k]]));
  writeFileSync(OUT, JSON.stringify(sorted, null, 2) + '\n');
  console.log(`${sets.length - failed} of ${sets.length} sets measured, written to ${OUT}`);
  if (failed) process.exitCode = 1;
}
