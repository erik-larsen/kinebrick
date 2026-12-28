// The machine's check pool (decision 229 of 2026-11-19): every child process of every function
// check on this machine, from any working folder, is entered here with the memory it is expected
// to take, and a check starts a child only while all the live entries and this one stay within the
// budget, half the machine's memory. The other half is for the system, the app, the sessions, the
// viewers and a drag's browser. Two checks side by side, five children each at 5.5 to 8.1 GB, took
// 82 GB of a 32 GB machine, and it stopped answering and restarted.
//
// The pool is a folder in the repository's common git folder (`git rev-parse --git-common-dir`), so
// every worktree shares it: one file for each entry, and a lock folder taken while entries are
// counted and one is added. An entry belongs to a child process once it has started, and before
// that to the check that reserved it; an entry whose process is gone is dropped.
//
// The oldest waiter that fits goes first. A request that must wait writes a waiting entry
// (wait-….json) with its time and size; a waiter whose process is gone is dropped. A younger request
// that fits may pass an older one that doesn't (the orchestrator's order of 2026-12-24): twice in two
// days one booked at 8,000 MB or more held back everything behind it, once a gate's sweep for half an
// hour on a Mac with nothing to do. But only while the older one has waited less than PATIENCE: from
// then on nothing younger starts before it, so the room it needs comes free as the live ones end. Without
// that end a large request never finds room: a check starts its next child the moment one ends, and a
// gate's tests (4,600 MB) once waited until the whole check had ended. And where there is room for an
// older request, no younger one takes it first.
//
// Any other heavy command (reading all the models, `npm run collisions`, `npm run pivots`, a probe
// that loads a large model) goes through the pool too, by this file's wrapper (decision 231):
//
//   npx tsx scripts/check-pool.ts run --mb <expected MB> [--meant] --what <words> -- <command …>
//
// It waits for room as a check's child does, runs the command, passes on its exit code, drops its
// entry when the command ends (also when it fails or is stopped), and prints the most memory the
// command and every process it made took. That peak is kept (see Peaks), by the words of the command,
// and the next time the same command is booked both figures are printed. A booking of more than twice
// that peak is taken for a stale figure: the peak and a quarter are booked instead, unless the caller
// says --meant (before the --), as one that wants the pool to itself does. Those
// processes are found by parent process, whatever their group, so a browser counts (decision 255);
// they are stopped with the command, and any left when it ends are stopped then.
//
// A command run by the wrapper that asks the pool for room itself gives the wrapper's entry back
// at its first request (decision 346 of 2026-11-24): a function check enters each of its children,
// so the wrapper's entry counted the same memory twice. Worse, the two could wait for each other
// for ever: on 23 November a check wrapped at 8,000 MB had its children waiting behind an older
// request of 8,500 MB, which had no room while the wrapper's 8,000 were held, and the wrapper held
// them until the check ended. Every session's jobs stood still for 20 hours. So a check needs no
// wrapper, and one that is wrapped all the same no longer blocks the pool.
//
// A quiet, for a measure that no other job may disturb, such as frames a second (the orchestrator's
// order of 27 December 2026, after three measures in a night were broken by a job that a message had
// not stopped in time):
//
//   npx tsx scripts/check-pool.ts quiet [--start <HH:MM>] --end <HH:MM> --what <words> [-- <measure …>]
//
// From the moment it is set until it ends, nothing starts in the pool, a check's next child neither.
// What runs already runs on: no job is stopped or frozen, and the quiet says which it waits for. It
// begins once its start has come (now, where none is given) and the pool is empty. Then it runs the
// measure, and is over when that ends; without a measure it stands until its end. The end is required,
// and at most QUIET_MOST minutes away, so that no forgotten quiet holds the machine: where the pool is
// not empty by then, the measure is not run, and the exit code is 1. A measure still going at the end
// goes on, as an ordinary job, and other jobs may start beside it.
// The measure is given an empty pool of its own, which lets one process run at a time: a sweep that asks
// the pool for each of its sets starts them there, and the quiet keeps its room until the measure ends (a
// booking by `run` is given back at the first such request, see above). That holds for a measure from an
// older branch too. A measure that another session runs joins the quiet, and gets such a pool, by
// `run --quiet …`. So does each run of a measure that is given run by run: the quiet is then set without
// a measure, stands between the runs too, and is stopped (Ctrl-C) after the last.
// The quiet is a request, and then an entry, for the whole budget, as if it had waited past PATIENCE
// already. So a worktree whose copy of this file is older obeys it too. A job started outside the pool
// does not.

import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir, totalmem } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stopIfNotAsAsked } from './installed.ts';

// Here, as every job goes through this file, the function check and the sweep too; and what the check's
// code digest leaves out (see codeDigest in check-functions.ts) stays out of it.
stopIfNotAsAsked();

// Half the machine's memory, in MB.
export const BUDGET_MB = Math.floor(totalmem() / 2 ** 20 / 2);
// How many live entries at most on the whole machine, whatever memory is left. Erik's rule of 26 December 2026:
// "appropriate number of threads: the found knee on local machines; the limit on github machines". It
// replaces his 10 of 19 November (decision 232). The knee is the smallest number of processes beyond which the
// same sets get no faster; `dispatch.ts knee` finds it (docs/test-runners.md). A machine of ours that was not
// measured yet starts with its threads minus 2, 10 on this Mac, and the pool says so. The memory limit is the
// second bound on every machine, and the one that guards against the lock-ups of 19 November.
export function startProcesses(threads = availableParallelism()): number {
  return Math.max(1, threads - 2);
}
// A machine's own figures are in a file beside its pool's folder:
// {"processes": 10, "measured": "<when, and what each number of processes took>", "mb": 32000}.
// On a test runner the runner's script writes them there from its entry on the list of runners. The memory is
// a chosen figure, not one worked out from the machine's; without it, it is BUDGET_MB, as on this Mac. A
// second folder on this Mac that stands in for a runner reaches this Mac's pool through a link, so the file
// is looked for beside the folder that the link leads to: a stand-in can't have figures of its own.
export function limitsFile(dir: string): string {
  return `${existsSync(dir) ? realpathSync(dir) : resolve(dir)}-limits.json`;
}
export interface Limits {
  processes: number;
  mb: number;
  from: 'measured' | 'start' | 'github'; // where the number of processes comes from
}
export function limitsOf(dir: string, threads = availableParallelism(), env = process.env): Limits {
  let own: { processes?: unknown; mb?: unknown } = {};
  try {
    own = JSON.parse(readFileSync(limitsFile(dir), 'utf-8')) ?? {};
  } catch {
    // None.
  }
  const figure = (n: unknown) => (Number.isInteger(n) && (n as number) > 0 ? (n as number) : null);
  const mb = figure(own.mb) ?? BUDGET_MB;
  // A machine that GitHub rents out does one job and is thrown away: all its threads.
  if (env.GITHUB_ACTIONS === 'true') return { processes: threads, mb, from: 'github' };
  const processes = figure(own.processes);
  return processes ? { processes, mb, from: 'measured' } : { processes: startProcesses(threads), mb, from: 'start' };
}
let saidStart = false; // once in a process

// How long to wait between tries for room in the pool, and for its lock (ms).
const WAIT = 2000;
const LOCK_WAIT = 20;
// A lock folder older than this with no owner written in it was left by a process that died
// between taking it and writing its owner (ms).
const LOCK_STALE = 10_000;

export function poolDir(): string {
  // A pool of its own, for tests.
  if (process.env.KINEBRICK_POOL_DIR) return process.env.KINEBRICK_POOL_DIR;
  // Found from this file's own folder, so that a command run from anywhere (a scratch folder)
  // uses the same pool.
  const here = dirname(fileURLToPath(import.meta.url));
  const common = execFileSync('git', ['-C', here, 'rev-parse', '--git-common-dir'], { encoding: 'utf-8' }).trim();
  return join(resolve(here, common), 'check-pool');
}

// Whether a process is running (one of another user's counts too).
export function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

interface Entry {
  owner: number; // the check that reserved it
  child: number | null; // the child process, once started
  mb: number; // the memory it is expected to take
  what: string; // the set (and function), for anyone reading the folder
  quiet?: true; // a quiet that has begun (see the top of this file)
}

// A request waiting for room (see the top of this file).
interface Waiter {
  owner: number; // the process waiting
  mb: number;
  what: string;
  since: number; // when it began to wait (ms)
  quiet?: true; // a quiet that is set and has not begun
}
const WAITING = 'wait-';
// Set by the wrapper for its command: the file of the wrapper's entry (see the top of this file).
const WRAPPER_ENTRY = 'KINEBRICK_POOL_ENTRY';
// Set for a measure and all it starts, to the folder of the pool that keeps the quiet (see the top of this
// file; beside.ts looks there for other jobs). The wrapper of one that joins a quiet has it too.
export const IN_QUIET = 'KINEBRICK_QUIET';
// How far away a quiet's end may be when it is set, in minutes.
export const QUIET_MOST = 60;

// When the last quiet was set and when it ended, or is to end (ms), in a file beside the pool's folder,
// for the hung-task check: a request that waited through it was not forgotten.
export interface Quiet {
  what: string;
  set: number;
  end: number;
}
const quietFile = (dir: string) => `${resolve(dir)}-quiet.json`;
export function lastQuiet(dir: string): Quiet | null {
  try {
    return JSON.parse(readFileSync(quietFile(dir), 'utf-8'));
  } catch {
    return null; // none yet
  }
}

// How long a waiting request lets younger ones that fit go before it (ms): see the top of this file.
export const PATIENCE = 15 * 60_000;

const sleep = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

export class Pool {
  private n = 0;
  readonly budget: number;
  readonly most: number;
  private readonly unmeasured: boolean;
  constructor(
    readonly dir: string,
    budget?: number,
    most?: number,
    readonly patience = PATIENCE,
  ) {
    mkdirSync(dir, { recursive: true });
    const limits = limitsOf(dir);
    this.budget = budget ?? limits.mb;
    this.most = most ?? limits.processes;
    this.unmeasured = most === undefined && limits.from === 'start';
  }

  // Says that the most processes at once is only a start value here.
  sayStart() {
    if (!this.unmeasured || saidStart) return;
    saidStart = true;
    console.error(`check-pool: at most ${this.most} processes at once, this machine's threads minus 2: a start value, as its own figure was not measured yet (npx tsx scripts/runner/dispatch.ts knee)`);
  }

  // Runs `f` with the pool's lock held, so that no other check counts or adds at the same time.
  locked<T>(f: () => T): T {
    const lock = join(this.dir, 'lock');
    for (;;) {
      try {
        mkdirSync(lock);
        break;
      } catch {
        let owner = 0;
        try {
          owner = Number(readFileSync(join(lock, 'owner'), 'utf-8'));
        } catch {
          // Not written yet, or left so by a process that died.
          try {
            if (Date.now() - statSync(lock).mtimeMs > LOCK_STALE) rmSync(lock, { recursive: true, force: true });
          } catch {
            // Gone meanwhile.
          }
        }
        if (owner && !alive(owner)) rmSync(lock, { recursive: true, force: true });
        sleep(LOCK_WAIT);
      }
    }
    try {
      writeFileSync(join(lock, 'owner'), String(process.pid));
      return f();
    } finally {
      rmSync(lock, { recursive: true, force: true });
    }
  }

  // The live entries, by file name; the files of dead ones are removed.
  entries(): Map<string, Entry> {
    const out = new Map<string, Entry>();
    for (const name of readdirSync(this.dir)) {
      if (!name.endsWith('.json') || name.startsWith(WAITING)) continue;
      let e: Entry;
      try {
        e = JSON.parse(readFileSync(join(this.dir, name), 'utf-8'));
      } catch {
        continue; // being written
      }
      if (alive(e.child ?? e.owner)) out.set(name, e);
      else rmSync(join(this.dir, name), { force: true });
    }
    return out;
  }

  // The live waiters, oldest first (by when they began to wait, then by name); the files of dead
  // ones are removed.
  waiters(): [string, Waiter][] {
    const out: [string, Waiter][] = [];
    for (const name of readdirSync(this.dir)) {
      if (!name.startsWith(WAITING) || !name.endsWith('.json')) continue;
      let w: Waiter;
      try {
        w = JSON.parse(readFileSync(join(this.dir, name), 'utf-8'));
      } catch {
        continue; // being written
      }
      if (alive(w.owner)) out.push([name, w]);
      else rmSync(join(this.dir, name), { force: true });
    }
    return out.sort(([a, x], [b, y]) => x.since - y.since || (a < b ? -1 : a > b ? 1 : 0));
  }

  // Enters this process as waiting for `mb` (see tryReserve's `ticket`): the waiting entry's name.
  enqueue(mb: number, what: string): string {
    return this.locked(() => {
      const name = `${WAITING}${process.pid}-${this.n++}.json`;
      this.writeFile(name, { owner: process.pid, mb, what, since: Date.now() });
      return name;
    });
  }

  // Sets a quiet: its waiting entry's name, or null where one is set already. It goes before every
  // request that waits, and none may pass it, as if it had waited longer than any may be made to.
  setQuiet(what: string, end: number): string | null {
    return this.locked(() => {
      const waiters = this.waiters();
      if (waiters.some(([, w]) => w.quiet) || [...this.entries().values()].some((e) => e.quiet)) return null;
      const now = Date.now();
      const since = Math.min(now - Math.max(this.patience, PATIENCE), ...waiters.map(([, w]) => w.since)) - 1;
      const name = `${WAITING}${process.pid}-${this.n++}.json`;
      this.writeFile(name, { owner: process.pid, mb: this.budget, what, since, quiet: true });
      this.waiting.add(name);
      this.keepQuiet({ what, set: now, end });
      return name;
    });
  }

  keepQuiet(quiet: Quiet) {
    writeFileSync(`${quietFile(this.dir)}.tmp`, JSON.stringify(quiet) + '\n');
    renameSync(`${quietFile(this.dir)}.tmp`, quietFile(this.dir));
  }

  // The memory the live entries are expected to take, in MB.
  used(): number {
    let sum = 0;
    for (const e of this.entries().values()) sum += e.mb;
    return sum;
  }

  // Enters `mb` for this check if it fits in the budget with everything live, or if nothing is
  // live (a child expected to take more than the whole budget runs alone), and fewer than `most`
  // entries are live, and it may go before every older request that waits (none of them fits, and none
  // has waited longer than `patience`): the entry's name, or null if there is no room yet. With
  // `ticket` (its waiting entry, from enqueue), only the waiters older than it count, and the waiting
  // entry is dropped once there is room; without, it is younger than every waiter. A measure that joins
  // a quiet starts when nothing but the quiet is live, whatever waits.
  tryReserve(mb: number, what: string, ticket?: string): string | null {
    this.giveBackWrapper();
    return this.locked(() => {
      const waiters = this.waiters();
      const mine = ticket === undefined ? -1 : waiters.findIndex(([name]) => name === ticket);
      const live = [...this.entries().values()];
      if (process.env[IN_QUIET] === this.dir && live.some((e) => e.quiet)) {
        if (live.length > 1) return null;
        return this.enter(mb, what, ticket);
      }
      const used = live.reduce((sum, e) => sum + e.mb, 0);
      const fits = (size: number) => live.length < this.most && (used === 0 || used + size <= this.budget);
      if (!fits(mb)) return null;
      const older = (mine < 0 ? waiters : waiters.slice(0, mine)).map(([, w]) => w);
      if (older.some((w) => fits(w.mb) || Date.now() - w.since >= this.patience)) return null;
      return this.enter(mb, what, ticket, waiters[mine]?.[1].quiet);
    });
  }

  // Writes the entry, and drops the waiting one.
  private enter(mb: number, what: string, ticket?: string, quiet?: true): string {
    const name = `${process.pid}-${this.n++}.json`;
    this.write(name, { owner: process.pid, child: null, mb, what, ...(quiet ? { quiet } : {}) });
    if (ticket !== undefined) rmSync(join(this.dir, ticket), { force: true });
    return name;
  }

  // This process runs inside a wrapper's entry of this pool and now asks for room itself: the
  // wrapper's entry is dropped, since this process's own requests count its memory (see the top
  // of this file).
  private giveBackWrapper() {
    const file = process.env[WRAPPER_ENTRY];
    if (file && resolve(dirname(file)) === resolve(this.dir)) rmSync(file, { force: true });
  }

  // As tryReserve, waiting until there is room, in turn (see the top of this file).
  async reserve(mb: number, what: string): Promise<string> {
    this.sayStart();
    const name = this.tryReserve(mb, what);
    if (name) return name;
    const ticket = this.enqueue(mb, what);
    this.waiting.add(ticket);
    try {
      for (;;) {
        const got = this.tryReserve(mb, what, ticket);
        if (got) return got;
        await new Promise((r) => setTimeout(r, WAIT));
      }
    } finally {
      this.waiting.delete(ticket);
    }
  }

  // This process's waiting entries, for stop() to drop.
  private waiting = new Set<string>();
  // Drops this process's waiting entries (a wrapper stopped while it waits).
  stop() {
    for (const ticket of this.waiting) rmSync(join(this.dir, ticket), { force: true });
    this.waiting.clear();
  }

  // The entry `name` belongs to the child `pid` from now on.
  started(name: string, pid: number) {
    const file = join(this.dir, name);
    try {
      const e: Entry = JSON.parse(readFileSync(file, 'utf-8'));
      this.write(name, { ...e, child: pid });
    } catch {
      // Dropped meanwhile: nothing to keep.
    }
  }

  // The quiet `name` is over while its measure, the process `pid`, runs on: an ordinary job from now on.
  quietOver(name: string, pid: number, mb: number, what: string) {
    this.write(name, { owner: process.pid, child: pid, mb, what });
  }

  release(name: string) {
    rmSync(join(this.dir, name), { force: true });
  }

  // Written whole, so that no one reads half an entry.
  private write(name: string, e: Entry) {
    this.writeFile(name, e);
  }
  private writeFile(name: string, e: Entry | Waiter) {
    const tmp = join(this.dir, `${name}.tmp`);
    writeFileSync(tmp, JSON.stringify(e));
    renameSync(tmp, join(this.dir, name));
  }
}

// What each command run by the wrapper took at most, by its words: a small file beside the pool's
// folder, so that every worktree shares it. The folder a command runs in is left out of its words, and
// so is a local server's port: the same command from another worktree is the same command. The last
// PEAKS_EACH peaks are kept and the highest of them counts, as the same words may find less to do
// another time (npm run collisions, where every kept file still stands). At most PEAKS_MOST commands,
// the longest unused dropped first.
const PEAKS_EACH = 5;
const PEAKS_MOST = 2000;
// A booking is never lowered under this, in MB: the next run of the same words may have work to do.
export const LEAST_MB = 500;

export function commandKey(command: string[], folder = process.cwd()): string {
  return command.join(' ').replaceAll(`${folder}/`, '').replaceAll(folder, '.').replace(/(localhost|127\.0\.0\.1):\d+/g, '$1');
}

export class Peaks {
  readonly file: string;
  constructor(readonly pool: Pool) {
    this.file = `${resolve(pool.dir)}-peaks.json`;
  }

  private read(): Record<string, { mb: number[]; at: number }> {
    try {
      return JSON.parse(readFileSync(this.file, 'utf-8'));
    } catch {
      return {}; // none yet
    }
  }

  // The highest of the command's last peaks, in MB; undefined where none is kept.
  of(key: string): number | undefined {
    const kept = this.read()[key]?.mb;
    return kept?.length ? Math.max(...kept) : undefined;
  }

  keep(key: string, mb: number) {
    this.pool.locked(() => {
      const all = this.read();
      all[key] = { mb: [...(all[key]?.mb ?? []), mb].slice(-PEAKS_EACH), at: Date.now() };
      const newest = Object.entries(all).sort(([, a], [, b]) => b.at - a.at);
      writeFileSync(`${this.file}.tmp`, JSON.stringify(Object.fromEntries(newest.slice(0, PEAKS_MOST)), null, 1) + '\n');
      renameSync(`${this.file}.tmp`, this.file);
    });
  }
}

// What to book for a command its caller expects to take `asked` MB and whose last runs took `peak` at
// most, and what to say of it (nothing where no peak is kept).
export function booking(asked: number, peak: number | undefined, meant: boolean): { mb: number; say: string | null } {
  if (peak === undefined) return { mb: asked, say: null };
  const both = `${asked} MB asked; the last runs of this command peaked at ${peak}`;
  const lower = Math.max(LEAST_MB, Math.ceil(peak * 1.25));
  if (asked <= 2 * peak || asked <= lower) return { mb: asked, say: both };
  if (meant) return { mb: asked, say: `${both}. More than twice that, and booked as asked (--meant)` };
  return { mb: lower, say: `${both}. More than twice that: booked at ${lower} MB instead. If the larger figure is meant, say --meant before the --` };
}

// The memory a child is expected to take where no peak of its own is stored, from the model's
// part count: 1000 MB and 0.75 MB for each part. Chosen above what was seen since the shapes are
// shared per part type (decision 235), so as to wait rather than run out: one function of the
// 42100 (4,079 parts) peaks at 1,268 MB (estimate 4,059), of the 8110 (2,048) at 1,813 MB at most
// over its 16 (estimate 2,536), of the 9397 (1,308) at 1,237 MB (estimate 1,981), a small set at
// about 300 MB. Before that decision a function of the 42100 took 5.5 to 8.1 GB and the estimate
// was 1000 + 2.5 a part; kept at that, the pool ran one such child at a time on an idle machine.
export function estimateMb(parts: number): number {
  return Math.round(1000 + 0.75 * parts);
}

// Each set's part count in its OMR model, from models/technic-sets.csv (0 where unknown).
export function partCounts(file = 'models/technic-sets.csv'): Map<string, number> {
  const out = new Map<string, number>();
  let lines: string[];
  try {
    lines = readFileSync(file, 'utf-8').trim().split('\n');
  } catch {
    return out;
  }
  // Cells split at commas outside quotes (a set's name may have a comma in it).
  const cellsOf = (line: string) => line.match(/("([^"]|"")*"|[^,]*)(,|$)/g)!.map((c) => c.replace(/,$/, ''));
  const head = cellsOf(lines[0]);
  const [setAt, partsAt, omrAt] = [head.indexOf('set_num'), head.indexOf('parts'), head.indexOf('omr_parts')];
  for (const line of lines.slice(1)) {
    const cells = cellsOf(line);
    const n = Number(cells[omrAt]) || Number(cells[partsAt]) || 0;
    if (cells[setAt]) out.set(cells[setAt], n);
  }
  return out;
}

// The most memory this process has taken so far, in MB.
export function peakMb(): number {
  return Math.round(process.resourceUsage().maxRSS / 1024);
}

// How often the wrapper looks at what its command takes (ms): one look costs about 15 ms of processor
// time. Often for the first YOUNG ms, so that a short command is measured too.
const SAMPLE = 500;
const SAMPLE_YOUNG = 50;
const YOUNG = 3000;

// The processes a command has made, by parent process, whatever their process group: a browser
// Playwright starts makes a group of its own (decision 255 of 2026-11-20), so a measure of the
// command's group alone printed 291 MB for a sweep whose browser took 2,752. `known` keeps those
// seen before, so that one whose parent has ended (and which the system has taken as its own
// child) is still counted and still stopped. The root and the members of its group count too.
// What each now takes, by process id, in KB.
export function processTree(root: number, known: Set<number>): Map<number, number> {
  let out: string;
  try {
    out = execFileSync('ps', ['-axo', 'pid=,ppid=,pgid=,rss='], { encoding: 'utf-8' });
  } catch {
    return new Map();
  }
  const rows = out
    .trim()
    .split('\n')
    .map((line) => line.trim().split(/\s+/).map(Number));
  const live = new Map(rows.map(([pid, , , rss]) => [pid, rss]));
  for (const pid of known) if (!live.has(pid)) known.delete(pid);
  if (live.has(root)) known.add(root);
  for (const [pid, , pgid] of rows) if (pgid === root) known.add(pid);
  const children = new Map<number, number[]>();
  for (const [pid, ppid] of rows) children.set(ppid, [...(children.get(ppid) ?? []), pid]);
  const todo = [...known];
  while (todo.length) {
    for (const child of children.get(todo.pop()!) ?? []) {
      if (!known.has(child)) {
        known.add(child);
        todo.push(child);
      }
    }
  }
  return new Map([...known].map((pid) => [pid, live.get(pid)!]));
}

// Stops the processes of a command's tree (see processTree) with `signal`, and those still
// running after `grace` ms with SIGKILL. The ones that were running.
export async function stopTree(root: number, known: Set<number>, signal: NodeJS.Signals, grace = 3000): Promise<number[]> {
  const pids = [...processTree(root, known).keys()];
  const send = (pid: number, s: NodeJS.Signals) => {
    try {
      process.kill(pid, s);
    } catch {
      // Gone already.
    }
  };
  for (const pid of pids) send(pid, signal);
  for (const until = Date.now() + grace; pids.some(alive) && Date.now() < until; ) await new Promise((r) => setTimeout(r, 100));
  for (const pid of pids) if (alive(pid)) send(pid, 'SIGKILL');
  return pids;
}

// The wrapper (see the top of this file): the command's exit code, as the process's own.
async function run(args: string[]) {
  const dash = args.indexOf('--');
  const opt = (name: string) => {
    const i = args.indexOf(name);
    return i >= 0 && (dash < 0 || i < dash) ? args[i + 1] : undefined;
  };
  const asked = Number(opt('--mb'));
  const command = dash >= 0 ? args.slice(dash + 1) : [];
  if (!(asked > 0) || command.length === 0) {
    console.error('usage: npx tsx scripts/check-pool.ts run --mb <expected MB> [--meant] [--quiet] --what <words> -- <command …>');
    process.exit(2);
  }
  const what = opt('--what') ?? command.join(' ');
  const dir = poolDir();
  const pool = new Pool(dir);
  const peaks = new Peaks(pool);
  const key = commandKey(command);
  const { mb, say } = booking(asked, peaks.of(key), args.slice(0, dash).includes('--meant'));
  const joins = args.slice(0, dash).includes('--quiet');
  if (joins) process.env[IN_QUIET] = dir;
  if (say) console.error(`check-pool: ${what}: ${say}`);
  pool.sayStart();
  let entry: string | null = null;
  let child: ReturnType<typeof spawn> | null = null;
  // The command's processes seen so far (see processTree).
  const known = new Set<number>();
  // Stopped while it waits or runs: the command is stopped too, with every process it made,
  // whatever their group (a browser too), and the entry dropped.
  let stopping = false;
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
    process.on(signal, async () => {
      if (stopping) return;
      stopping = true;
      if (child?.pid) await stopTree(child.pid, known, signal);
      if (entry) pool.release(entry);
      pool.stop();
      process.exit(128 + ({ SIGINT: 2, SIGTERM: 15, SIGHUP: 1 } as const)[signal]);
    });
  }
  // Said only when it has to wait, with what it waits for.
  entry = pool.tryReserve(mb, what);
  if (!entry) {
    const live = pool.entries();
    const used = [...live.values()].reduce((sum, e) => sum + e.mb, 0);
    const ahead = pool.waiters().length;
    console.error(`check-pool: waiting for room: ${live.size >= pool.most ? `${live.size} of ${pool.most} processes running` : `${mb} MB asked, ${used} of ${pool.budget} MB in use`}${ahead ? `, ${ahead} waiting before it` : ''}`);
    entry = await pool.reserve(mb, what);
  }
  // In a process group of its own, so that a signal to the group reaches its own children. It is
  // measured and stopped with every process it makes, whatever their group (see processTree).
  // The command is told which entry is the wrapper's, to give it back if it asks for room itself.
  const lent = joins ? ownPool(dir) : null;
  child = spawn(command[0], command.slice(1), { stdio: 'inherit', detached: true, env: { ...process.env, ...lent?.env, [WRAPPER_ENTRY]: join(dir, entry) } });
  let peak = 0;
  if (child.pid) pool.started(entry, child.pid);
  const root = child.pid ?? 0;
  const sample = () => {
    const kb = [...processTree(root, known).values()].reduce((sum, rss) => sum + rss, 0);
    peak = Math.max(peak, Math.round(kb / 1024));
  };
  // Often while it is young: the type check is over in 0.9 s, and looked at once a second it read 0 MB.
  const from = Date.now();
  let timer: ReturnType<typeof setTimeout>;
  const watch = () => {
    sample();
    timer = setTimeout(watch, Date.now() - from < YOUNG ? SAMPLE_YOUNG : SAMPLE);
  };
  watch();
  const code = await new Promise<number>((resolve) => {
    child!.on('error', (err) => {
      console.error(`check-pool: ${err.message}`);
      resolve(127);
    });
    child!.on('exit', (c, signal) => resolve(c ?? (signal ? 128 + (({ SIGINT: 2, SIGKILL: 9, SIGTERM: 15 } as Record<string, number>)[signal] ?? 1) : 1)));
  });
  clearTimeout(timer!);
  lent?.drop();
  sample();
  // Stopped: the signal's handler stops the rest, drops the entry and ends the process.
  if (stopping) return;
  // A process the command made that outlives it (a browser not closed) holds memory the pool no
  // longer counts: it is stopped, and said.
  const left = [...processTree(root, known).keys()];
  if (left.length) {
    await stopTree(root, known, 'SIGTERM');
    console.error(`check-pool: ${what}: ${left.length} of its processes outlived it and were stopped (${left.join(', ')})`);
  }
  // A command that gave the wrapper's entry back booked its own children, so its peak says nothing of
  // what the wrapper should book. One that failed may have stopped before its peak: its peak counts only
  // where it is higher than those kept.
  const own = existsSync(join(dir, entry));
  pool.release(entry);
  if (own && peak > 0 && (code === 0 || peak > (peaks.of(key) ?? Infinity))) peaks.keep(key, peak);
  console.error(`check-pool: ${what}: exit ${code}, ${peak > 0 ? `peak ${peak} MB` : 'over before it could be measured'} (expected ${mb})`);
  process.exit(code);
}

// The next time that a clock shows `text` ("6:45", "06:45:30"), in ms; one that has gone by within the last
// minute is now. Null where it is no time.
export function clock(text: string | undefined, now = Date.now()): number | null {
  const m = text?.match(/^(\d{1,2}):(\d\d)(?::(\d\d))?$/);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59 || Number(m[3] ?? 0) > 59) return null;
  const at = new Date(now);
  at.setHours(Number(m[1]), Number(m[2]), Number(m[3] ?? 0), 0);
  if (at.getTime() < now - 60_000) at.setDate(at.getDate() + 1);
  return Math.max(now, at.getTime());
}

// An empty pool for a measure in the quiet of the pool at `dir` (see the top of this file): what to set for
// the measure, and what removes the pool once it has ended.
function ownPool(dir: string): { env: Record<string, string>; drop: () => void } {
  const own = mkdtempSync(join(tmpdir(), 'measure-pool-'));
  writeFileSync(limitsFile(own), JSON.stringify({ processes: 1, mb: limitsOf(dir).mb }));
  const drop = () => {
    for (const file of [limitsFile(own), `${own}-peaks.json`, own]) rmSync(file, { recursive: true, force: true });
  };
  return { env: { KINEBRICK_POOL_DIR: own, [IN_QUIET]: dir }, drop };
}

// A quiet (see the top of this file).
async function quiet(args: string[]) {
  const dash = args.indexOf('--');
  const own = dash < 0 ? args : args.slice(0, dash);
  const command = dash < 0 ? [] : args.slice(dash + 1);
  const opt = (name: string) => (own.includes(name) ? own[own.indexOf(name) + 1] : undefined);
  const now = Date.now();
  const start = own.includes('--start') ? clock(opt('--start'), now) : now;
  const end = clock(opt('--end'), now);
  const what = opt('--what');
  const say = (text: string) => console.error(`check-pool: ${text}`);
  if (start === null || end === null || !what || (dash >= 0 && !command.length)) {
    console.error('usage: npx tsx scripts/check-pool.ts quiet [--start <HH:MM>] --end <HH:MM> --what <words> [-- <measure …>]');
    process.exit(2);
  }
  const time = (ms: number) => new Date(ms).toTimeString().slice(0, 8);
  if (end <= start || end - now > QUIET_MOST * 60_000) {
    say(`no quiet is set: its end must come after its start, and at most ${QUIET_MOST} minutes from now (${time(now)})`);
    process.exit(2);
  }
  const dir = poolDir();
  const pool = new Pool(dir);
  const ticket = pool.setQuiet(what, end);
  if (!ticket) {
    const other = lastQuiet(dir);
    say(`no quiet is set: there is one already${other ? `, "${other.what}", until ${time(other.end)} at the latest` : ''}`);
    process.exit(1);
  }
  let entry: string | null = null;
  let child: ReturnType<typeof spawn> | null = null;
  const known = new Set<number>();
  let over = false;
  const endQuiet = () => {
    if (over) return;
    over = true;
    pool.keepQuiet({ what, set: now, end: Date.now() });
  };
  const early = () => `, ${Math.round((end - Date.now()) / 60_000)} min before its time was up: other jobs may start now`;
  let stopping = false;
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
    process.on(signal, async () => {
      if (stopping) return;
      stopping = true;
      if (child?.pid) await stopTree(child.pid, known, signal);
      if (!over) say(`the quiet was stopped at ${time(Date.now())} (${signal})${early()}`);
      endQuiet();
      if (entry) pool.release(entry);
      pool.stop();
      process.exit(128 + ({ SIGINT: 2, SIGTERM: 15, SIGHUP: 1 } as const)[signal]);
    });
  }
  // The jobs it waits for, by name and age.
  const running = () =>
    [...pool.entries()].map(([name, e]) => {
      let age = 0;
      try {
        age = Math.round((Date.now() - statSync(join(dir, name)).birthtimeMs) / 60_000);
      } catch {
        // Ended just now.
      }
      return `  ${e.what}, running ${age} min`;
    });
  say(`a quiet is set, ${time(start)} to ${time(end)}: ${what}. Nothing starts in the pool until it ends, but the measure`);
  const first = running();
  if (first.length) say(`it waits for ${first.length} running, and when they end is not known:\n${first.join('\n')}`);
  let told = !first.length || start <= now;
  while (Date.now() < end) {
    if (Date.now() >= start) {
      entry = pool.tryReserve(pool.budget, what, ticket);
      if (entry) break;
      const still = running();
      if (!told && still.length) say(`its start has come, and ${still.length} still running:\n${still.join('\n')}`);
      told = true;
    }
    await new Promise((r) => setTimeout(r, Math.min(WAIT, Math.max(LOCK_WAIT, end - Date.now()))));
  }
  if (!entry) {
    const still = running();
    endQuiet();
    pool.stop();
    say(`the quiet is over and never began${command.length ? ': the measure was not run' : ''}. Still running:\n${still.join('\n')}`);
    process.exit(1);
  }
  say(`the quiet began at ${time(Date.now())}`);
  if (!command.length) {
    await new Promise((r) => setTimeout(r, Math.max(0, end - Date.now())));
    endQuiet();
    pool.release(entry);
    say(`the quiet ended at ${time(Date.now())}`);
    process.exit(0);
  }
  const lent = ownPool(dir);
  child = spawn(command[0], command.slice(1), { stdio: 'inherit', detached: true, env: { ...process.env, ...lent.env, [WRAPPER_ENTRY]: join(dir, entry) } });
  const root = child.pid ?? 0;
  const sample = setInterval(() => processTree(root, known), 5000);
  const late = setTimeout(() => {
    endQuiet();
    const mb = [...processTree(root, known).values()].reduce((sum, kb) => sum + kb, 0) / 1024;
    pool.quietOver(entry!, root, Math.max(LEAST_MB, Math.round(mb)), what);
    say(`the quiet ended at ${time(Date.now())}, and the measure is still going: other jobs may start beside it`);
  }, end - Date.now());
  const code = await new Promise<number>((done) => {
    child!.on('error', (err) => {
      say(err.message);
      done(127);
    });
    child!.on('exit', (c) => done(c ?? 1));
  });
  clearTimeout(late);
  clearInterval(sample);
  lent.drop();
  if (stopping) return;
  if (processTree(root, known).size) await stopTree(root, known, 'SIGTERM');
  if (!over) say(`the quiet ended at ${time(Date.now())}, with its measure (exit ${code})${early()}`);
  endQuiet();
  pool.release(entry);
  process.exit(code);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  if (process.argv[2] === 'run') await run(process.argv.slice(3));
  if (process.argv[2] === 'quiet') await quiet(process.argv.slice(3));
}
