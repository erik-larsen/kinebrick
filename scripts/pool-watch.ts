// The hung-task check (decision 375 of 2026-11-25, Erik's order): looks at every job in the
// machine's check pool (scripts/check-pool.ts) and says which ones have stopped working. It only
// reports. It never stops a process: a job belongs to the session that started it.
//
// Why: on 2026-11-25 a sweep of one set had written its record and then never closed its browser.
// Its entry stayed in the pool for 2 hours 28 minutes, the session that started it waited for it
// in silence, and nobody saw it until Erik asked what was running. On 2026-11-23 the pool itself
// stood still for 20 hours (decision 346).
//
// What it reports:
// - idle: a job whose own processes (the browser left out) used less than IDLE_CPU seconds of
//   processor time for each 10 minutes between two looks. (A sweep's script mostly waits for its
//   browser and uses about 0.3 s a minute while it works; a hung one uses none.) A browser draws frames whether its sweep works or not (the
//   hung one took half a core), so its time proves nothing; the script that drives it does.
//   But for one case: a browser process that used more than BUSY of the time between the looks.
//   A page that only draws frames rests between them; one whose thread never rests is in a long
//   step of the page's own work (the sweep's search for a camera place took 646 s on the 42056's
//   function 12, with the script waiting for it), so the job is not idle. A page in a loop
//   without end looks the same, and is found only by the long rule.
//   A job that writes progress lines (scripts/progress.ts: the sweep, at each set, function and
//   control; the Mechanisms card's test, scripts/drags/panel.ts, at each row) is judged by them instead: idle when its last line is more than PROGRESS_MIN minutes
//   old, whatever its processes do. A sweep in its fixed waits (a motor left to run, the drags'
//   settling) uses almost no processor time and is at work; one stuck on a page that never
//   answers writes no line.
// - waiting: a request that has waited for room longer than WAITING_MIN minutes. While a quiet is set
//   (see check-pool.ts) nothing may start, so none is reported, and once it is over a request's wait
//   counts from its end. The quiet itself is no job, and is never reported.
// - long: a job older than LONG_HOURS hours, whatever it is doing.
//
//   npx tsx scripts/pool-watch.ts                 look twice, 60 s apart, and print what is found.
//                                                 A quick look only: in one minute a sweep can sit
//                                                 in one long step of its browser and look idle.
//   npx tsx scripts/pool-watch.ts --loop 600      look every 600 s; print and end (exit code 1) at
//                                                 the first finding. Run in the background, it
//                                                 costs nothing while all is well and wakes the
//                                                 session that started it when a job hangs.
//   … --allow <entry name>                        leave this entry out (a long job known to be well)
//
// A finding names the entry, its process number, what it is and how long it has run, so that the
// reader can tell whose it is and say so to that session.

import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lastQuiet, poolDir } from './check-pool.ts';
import { PROGRESS, PROGRESS_MIN } from './progress.ts';

export const IDLE_CPU = 1; // seconds of processor time for each 10 minutes between two looks, under which a job is idle
export const BUSY = 0.8; // the part of the time between two looks over which one browser process is at work on a long step
export const WAITING_MIN = 30; // minutes a request may wait for room
export const LONG_HOURS = 4; // hours a job may run before it is reported once

// What one look sees of one pool entry.
export interface Seen {
  name: string; // the entry's file
  pid: number; // the job's process
  what: string;
  started: number; // when the entry was written (ms)
  cpu: number; // processor seconds its own processes have used so far, the browser left out
  own?: Record<number, number>; // the same for each of those processes, by process number
  browser: number; // processor seconds of its browser's processes
  browserOwn?: Record<number, number>; // the same for each of those processes, by process number
  progress?: { at: number; line: string }; // its last progress line and when it was written (ms), if it writes them
}

// A request waiting for room.
export interface Waiting {
  name: string;
  what: string;
  since: number; // ms
}

// "12:34.56", "1:02:03" or "2-01:02:03" (ps's time) in seconds.
export function cpuSeconds(text: string): number {
  const [days, rest] = text.includes('-') ? text.split('-') : ['0', text];
  let seconds = 0;
  for (const part of rest.split(':')) seconds = seconds * 60 + Number(part);
  return Number(days) * 86400 + seconds;
}

const isBrowser = (command: string) => /chrome|chromium/i.test(command);

// Every pool entry and waiter, as they are now. Nothing is removed from the pool's folder.
export function look(dir = poolDir()): { seen: Seen[]; waiting: Waiting[] } {
  const rows = execFileSync('ps', ['-axo', 'pid=,ppid=,time=,comm='], { encoding: 'utf-8', maxBuffer: 1 << 26 })
    .trim()
    .split('\n')
    .map((line) => line.trim().match(/^(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/))
    .filter((m): m is RegExpMatchArray => m !== null)
    .map((m) => ({ pid: Number(m[1]), ppid: Number(m[2]), cpu: cpuSeconds(m[3]), command: m[4] }));
  const children = new Map<number, typeof rows>();
  for (const r of rows) children.set(r.ppid, [...(children.get(r.ppid) ?? []), r]);
  const byPid = new Map(rows.map((r) => [r.pid, r]));
  const seen: Seen[] = [];
  const waiting: Waiting[] = [];
  let inQuiet = false;
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    let e: { owner: number; child?: number | null; what: string; since?: number; quiet?: true };
    let started: number;
    try {
      e = JSON.parse(readFileSync(join(dir, name), 'utf-8'));
      started = statSync(join(dir, name)).birthtimeMs;
    } catch {
      continue; // being written, or just removed
    }
    if (e.quiet) {
      if (byPid.has(e.owner)) inQuiet = true;
      continue;
    }
    if (name.startsWith('wait-')) {
      if (byPid.has(e.owner)) waiting.push({ name, what: e.what, since: e.since ?? started });
      continue;
    }
    const pid = e.child ?? e.owner;
    if (!byPid.has(pid)) continue; // ended: the pool drops the entry at its next use
    let cpu = 0;
    let browser = 0;
    const own: Record<number, number> = {};
    const browserOwn: Record<number, number> = {};
    const todo = [byPid.get(pid)!];
    while (todo.length) {
      const r = todo.pop()!;
      if (isBrowser(r.command)) {
        browser += r.cpu;
        browserOwn[r.pid] = r.cpu;
      } else {
        cpu += r.cpu;
        own[r.pid] = r.cpu;
      }
      todo.push(...(children.get(r.pid) ?? []));
    }
    let progress: Seen['progress'];
    try {
      const file = join(dir, name + PROGRESS);
      const lines = readFileSync(file, 'utf-8').trim().split('\n');
      const at = statSync(file).mtimeMs;
      // (Not one a killed job left, older than this entry.)
      if (at >= started) progress = { at, line: lines[lines.length - 1] };
    } catch {
      // writes none (yet)
    }
    seen.push({ name, pid, what: e.what, started, cpu, own, browser, browserOwn, ...(progress ? { progress } : {}) });
  }
  const quiet = lastQuiet(dir);
  for (const w of waiting) if (quiet && w.since < quiet.end && quiet.end <= Date.now()) w.since = quiet.end;
  return { seen, waiting: inQuiet ? [] : waiting };
}

const minutes = (ms: number) => Math.round(ms / 60000);

// The processor seconds a job's own processes used between two looks. Process by process: a job
// whose child ended between the looks (a check starts one for each function) has a smaller sum
// than before, and was told as idle with a negative time while its next child worked. A process
// that is new counts with all its time; one that ended counts nothing.
export function usedBetween(before: Seen, now: Seen): number {
  if (!before.own || !now.own) return now.cpu - before.cpu;
  return between(before.own, now.own).used;
}

// The same for a job's browser, whose processes change too (a sweep opens a new browser for each
// function): all its processes together, and the one that used the most.
export function browserBetween(before: Seen, now: Seen): { used: number; most: number } {
  if (!before.browserOwn || !now.browserOwn) return { used: Math.max(0, now.browser - before.browser), most: 0 };
  return between(before.browserOwn, now.browserOwn);
}

// Whether a job started a process of its own between two looks. A script that starts a new process
// for each model (the train drag sweep of 2026-12-12: one of about 5 s for each train) has no
// process that lives from one look to the next, and the new one has used little at the look: it
// was told as idle while at work. A hung job starts nothing.
export function startedBetween(before: Seen, now: Seen): boolean {
  if (!before.own || !now.own) return false;
  return Object.keys(now.own).some((pid) => before.own![Number(pid)] === undefined);
}

function between(before: Record<number, number>, now: Record<number, number>): { used: number; most: number } {
  let used = 0;
  let most = 0;
  for (const [pid, cpu] of Object.entries(now)) {
    const was = before[Number(pid)];
    const one = was === undefined || cpu < was ? cpu : cpu - was;
    used += one;
    most = Math.max(most, one);
  }
  return { used, most };
}

// What two looks, `seconds` apart, find wrong. `said` holds the long jobs already reported.
export function findings(before: Seen[], now: Seen[], waiting: Waiting[], at: number, seconds: number, allow: string[] = [], said = new Set<string>()): string[] {
  const out: string[] = [];
  const was = new Map(before.map((s) => [`${s.name} ${s.pid}`, s]));
  for (const s of now) {
    if (allow.includes(s.name)) continue;
    const b = was.get(`${s.name} ${s.pid}`);
    const age = minutes(at - s.started);
    const used = b ? usedBetween(b, s) : 0;
    const browser = b ? browserBetween(b, s) : { used: 0, most: 0 };
    // A job that writes progress lines is judged by them; another by its processor time.
    const quiet = s.progress ? at - s.progress.at : 0;
    const idle = s.progress
      ? quiet > PROGRESS_MIN * 60_000 && `idle: ${s.what} (entry ${s.name}, process ${s.pid}) has run ${age} min and written no progress line for ${minutes(quiet)} min; its last: ${s.progress.line}`
      : b && used < (IDLE_CPU * seconds) / 600 && !startedBetween(b, s) && browser.most < BUSY * seconds && `idle: ${s.what} (entry ${s.name}, process ${s.pid}) has run ${age} min and its own processes used ${used.toFixed(2)} s of processor time in the last ${Math.round(seconds)} s` + (browser.used >= 1 ? `; its browser used ${browser.used.toFixed(0)} s, which a browser does whether the job works or not` : '');
    if (idle) out.push(idle);
    else if (at - s.started > LONG_HOURS * 3600_000 && !said.has(s.name)) {
      said.add(s.name);
      out.push(`long: ${s.what} (entry ${s.name}, process ${s.pid}) has run ${age} min, over ${LONG_HOURS} hours; it is still working`);
    }
  }
  for (const w of waiting) {
    if (allow.includes(w.name)) continue;
    if (at - w.since > WAITING_MIN * 60_000) out.push(`waiting: ${w.what} (${w.name}) has waited ${minutes(at - w.since)} min for room; the machine's load is ${loadavg()[0].toFixed(1)}`);
  }
  return out;
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function main() {
  const args = process.argv.slice(2);
  const loopAt = args.indexOf('--loop');
  const every = loopAt >= 0 ? Number(args[loopAt + 1]) : 60;
  const allow = args.flatMap((a, i) => (a === '--allow' ? [args[i + 1]] : []));
  const said = new Set<string>();
  let before = look().seen;
  for (;;) {
    await sleep(every * 1000);
    const { seen, waiting } = look();
    const found = findings(before, seen, waiting, Date.now(), every, allow, said);
    if (found.length) {
      console.log(`Hung-task check, ${new Date().toLocaleString()}: ${found.length} of ${seen.length} jobs in the pool, ${waiting.length} waiting`);
      for (const f of found) console.log(`- ${f}`);
      process.exit(1);
    }
    if (loopAt < 0) {
      console.log(`Hung-task check, ${new Date().toLocaleString()}: nothing found; ${seen.length} jobs in the pool, ${waiting.length} waiting`);
      return;
    }
    before = seen;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) void main();
