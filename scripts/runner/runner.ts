// The test runner's own script (docs/test-runners.md): it runs on another machine of the local network
// and does one job at a time for the dispatcher (dispatch.ts) on the main machine. A job is a commit and
// a kind of run: the function check of named sets, or the tests.
//
// It lies beside the runner's clone, not in it (<folder>/runner.ts and <folder>/kinebrick), as a job
// moves the clone to its own commit, which may be older than this file. So it imports nothing of the
// project, and Node runs it as it is: node runner.ts <request>, with one of three requests:
//
//   status        says who it is, and whether it is busy, in one line of JSON
//   receive-pack  takes in a commit that the dispatcher pushes (git's own command, for this clone only)
//   job           reads a job, one line of JSON (see Job), from its input, does it, and prints what
//                 comes of it as lines of JSON (see Message)
//
// With no request it takes the one that the SSH client asked for (SSH_ORIGINAL_COMMAND): so the runner's
// key can be limited to this script (a forced command). Any other command is refused.
//
// The job ends with its connection: when its input closes, the runner stops what it started. It never
// commits and never pushes. Nothing here may need a Mac.

import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism, hostname, loadavg, tmpdir } from 'node:os';
import { delimiter, dirname, isAbsolute, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

// Raised when the requests or the messages change, so that a runner with an older copy of this file is
// seen and left out.
export const PROTOCOL = 1;
// How often a runner says that it is still there (ms).
const ALIVE = 30_000;
// How long a stopped command has to end by itself (ms).
const GRACE = 10_000;
// How often a watched job's processes are looked at (ms).
const LOOK = 1000;
// Written by the runner after `npm ci`: the lock file that node_modules was made from.
const INSTALLED = 'node_modules/.installed-from';

export interface Job {
  commit: string;
  kind: 'functions' | 'tests'; // viewer sweeps can be a third kind
  sets?: string[]; // functions: the sets to check
  skip?: boolean; // functions: leave out the sets whose check can't have changed (the check's --skip)
  limit?: number; // functions: the check's --limit, in minutes
  shard?: string; // tests: a share of them, "1/3"; all without it
  files?: string[]; // tests: only these files
  processes: number; // how many at once
  measured?: string; // where that figure comes from, if it was measured on this machine
  memoryMb?: number; // how much memory the runner's own pool (check-pool.ts) may give out
  watch?: boolean; // say what the command took (see Took)
  minutes: number; // the whole job is stopped after this long
  poolMb?: number; // tests: take this much room in the machine's pool (check-pool.ts) first
}

// What a job's command took, without what came before it. The memory is that of all its processes together,
// and `most` the function check's processes seen at once.
export interface Took {
  seconds: number;
  peakMb: number;
  most: number;
}

export interface Status {
  type: 'status';
  protocol: number;
  machine: string;
  chip: string; // process.arch: arm64, x64
  node: string;
  threads: number;
  load: number; // its load now, over the last minute
  busy: string | null; // why it can't take a job now
  libraries: string; // digest of the names and sizes of the parts library's and the models' files
}

export type Message =
  | Status
  | { type: 'log'; text: string }
  | { type: 'alive' }
  // A result: records/<set>.json, readings/<digest>.json.gz or tests.json, in base64.
  | { type: 'file'; name: string; data: string }
  // The set's check can't have changed (--skip): its stored record stands.
  | { type: 'skipped'; set: string }
  | { type: 'end'; code: number; seconds: number; problem?: string; took?: Took };

export type Emit = (message: Message) => void;

// What is wrong with a job, or null. Its words become arguments of a command, so none may pass for an option.
export function wrongWith(job: Job): string | null {
  const whole = (n: unknown) => Number.isInteger(n) && (n as number) > 0;
  if (!/^[0-9a-f]{40}$/.test(job.commit)) return 'its commit is not a full commit id';
  if (job.kind !== 'functions' && job.kind !== 'tests') return `its kind "${job.kind}" is not known`;
  // Never with no set named: the check would take them all.
  if (job.kind === 'functions' && !(job.sets?.length && job.sets.every((s) => /^\w+-\w+$/.test(s)))) return 'it names no sets, or not by their whole names';
  if (job.shard !== undefined && !/^\d+\/\d+$/.test(job.shard)) return `its share "${job.shard}" is not like 1/3`;
  if (job.files?.some((f) => !/^tests\/[\w/.-]+$/.test(f) || f.includes('..'))) return 'it names a test file outside tests/';
  if (!whole(job.processes) || !whole(job.minutes) || (job.limit !== undefined && !whole(job.limit)) || (job.poolMb !== undefined && !whole(job.poolMb)) || (job.memoryMb !== undefined && !whole(job.memoryMb))) return 'one of its numbers is not a whole number above 0';
  return null;
}

// The names and sizes of all files of ldraw/ and omr/ in a checkout, as one digest: the check reads them,
// and they are not in the repository, so two machines may have other ones. Booklets aren't read, and links
// in them are left out, as they may lead nowhere on the other machine.
export function librariesOf(checkout: string): string {
  const hash = createHash('sha256');
  const walk = (folder: string, name: string) => {
    for (const entry of readdirSync(folder, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (entry.name.startsWith('.') || entry.isSymbolicLink() || (name === 'omr' && entry.name === 'instructions')) continue;
      const path = join(folder, entry.name);
      if (entry.isDirectory()) walk(path, `${name}/${entry.name}`);
      else hash.update(`${name}/${entry.name} ${statSync(path).size}\n`);
    }
  };
  for (const name of ['ldraw', 'omr']) if (existsSync(join(checkout, name))) walk(join(checkout, name), name);
  return hash.digest('hex').slice(0, 16);
}

interface Running {
  pid: number;
  done: Promise<number>; // the exit code
  stop: () => void;
}

// Starts a command and gives each line it prints. stop() ends it with all processes it made.
function start(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv, onLine: (line: string) => void): Running {
  const windows = process.platform === 'win32';
  // In a process group of its own, so that a signal reaches the processes it makes. Windows has no such
  // groups, and starts npm (a script there) only through a shell.
  const child: ChildProcess = spawn(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], detached: !windows, shell: windows && command === 'npm' });
  for (const stream of [child.stdout!, child.stderr!]) createInterface({ input: stream }).on('line', onLine);
  const done = new Promise<number>((resolve) => {
    child.on('error', (err) => {
      onLine(`${command}: ${err.message}`);
      resolve(127);
    });
    child.on('close', (code) => resolve(code ?? 1));
  });
  const signal = (name: NodeJS.Signals) => {
    if (!child.pid) return;
    if (windows) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F']);
    else {
      try {
        process.kill(-child.pid, name);
      } catch {
        // Gone already.
      }
    }
  };
  const stop = () => {
    signal('SIGTERM');
    const timer = setTimeout(() => signal('SIGKILL'), GRACE);
    done.then(() => clearTimeout(timer));
  };
  return { pid: child.pid ?? 0, done, stop };
}

// The command of a job, as arguments for Node. `summary` is the file the tests write their results to.
export function commandOf(job: Job, summary: string): string[] {
  const tsx = 'node_modules/tsx/dist/cli.mjs';
  if (job.kind === 'functions') {
    return [tsx, 'scripts/check-functions.ts', ...job.sets!, '--jobs', String(job.processes), ...(job.limit ? ['--limit', String(job.limit)] : []), ...(job.skip ? ['--skip'] : [])];
  }
  const tests = ['node_modules/vitest/vitest.mjs', 'run', ...(job.files ?? []), ...(job.shard ? [`--shard=${job.shard}`] : []), `--maxWorkers=${job.processes}`, '--reporter=default', '--reporter=json', `--outputFile.json=${summary}`];
  if (!job.poolMb) return tests;
  return [tsx, 'scripts/check-pool.ts', 'run', '--mb', String(job.poolMb), '--what', `the tests${job.shard ? `, share ${job.shard}` : ''}`, '--', process.execPath, ...tests];
}

// The memory of a command's processes together (MB), and how many of them check a set. They are one process
// group (see start). Not on Windows, which has none.
function lookAt(group: number): { mb: number; checks: number } {
  if (process.platform === 'win32') return { mb: 0, checks: 0 };
  const rows = execFileSync('ps', ['-axo', 'pgid=,rss=,command='], { encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 }).split('\n').map((line) => line.trim().split(/\s+/)).filter(([pgid]) => Number(pgid) === group);
  return { mb: Math.round(rows.reduce((sum, [, rss]) => sum + Number(rss), 0) / 1024), checks: rows.filter((words) => words.includes('--one')).length };
}

// Runs a job's command in a checkout that is at its commit already, and gives each result as soon as it
// is there: a set's record once the check has written it, the tests' summary at the end.
export function runCommand(checkout: string, job: Job, env: NodeJS.ProcessEnv, emit: Emit): Running & { took: () => Took | undefined } {
  const began = Date.now();
  const folder = mkdtempSync(join(tmpdir(), 'kinebrick-job-'));
  const summary = join(folder, 'tests.json');
  const send = (name: string, file: string) => emit({ type: 'file', name, data: readFileSync(file).toString('base64') });
  // The check writes a set's file once, when the set is done: so one that was written since is a result.
  const fileOf = (set: string) => join(checkout, 'data/sets', `${set}.json`);
  const written = (set: string) => (existsSync(fileOf(set)) ? statSync(fileOf(set)).mtimeMs : 0);
  const waiting = new Map((job.sets ?? []).map((set) => [set, written(set)]));
  const sendRecords = () => {
    for (const [set, before] of waiting) {
      if (written(set) === before) continue;
      let readings: string | undefined;
      try {
        readings = JSON.parse(readFileSync(fileOf(set), 'utf-8')).generated?.replay?.readings;
      } catch {
        continue; // being written
      }
      waiting.delete(set);
      // What the model was read as, which the record names (see Kept in check-functions.ts).
      const kept = join(checkout, env.KINEBRICK_READINGS ?? '', `${readings}.json.gz`);
      if (env.KINEBRICK_READINGS && readings && existsSync(kept)) send(`readings/${readings}.json.gz`, kept);
      send(`records/${set}.json`, fileOf(set));
    }
  };
  const running = start(process.execPath, commandOf(job, summary), checkout, env, (text) => {
    emit({ type: 'log', text });
    const skipped = /^(\S+): skipped, /.exec(text);
    if (skipped) emit({ type: 'skipped', set: skipped[1] });
    if (waiting.size) sendRecords();
  });
  const took: Took = { seconds: 0, peakMb: 0, most: 0 };
  const look = () => {
    const { mb, checks } = lookAt(running.pid);
    took.peakMb = Math.max(took.peakMb, mb);
    took.most = Math.max(took.most, checks);
  };
  const timer = job.watch ? setInterval(look, LOOK) : undefined;
  const done = running.done.then((code) => {
    clearInterval(timer);
    took.seconds = Math.round((Date.now() - began) / 100) / 10;
    sendRecords();
    if (existsSync(summary)) send('tests.json', summary);
    rmSync(folder, { recursive: true, force: true });
    return code;
  });
  return { ...running, done, took: () => (job.watch ? took : undefined) };
}

// ---------------------------------------------------------------------------
// What follows is the runner itself.

const HERE = dirname(fileURLToPath(import.meta.url));
const CLONE = join(HERE, 'kinebrick');
const LOCK = join(HERE, 'job.json');

// The commands a job needs (npm, npx, node) lie beside Node, which a plain SSH command has no path to.
function environment(): NodeJS.ProcessEnv {
  const beside = [process.argv0, process.execPath].filter((path) => isAbsolute(path)).map(dirname);
  return { ...process.env, PATH: [...beside, process.env.PATH ?? ''].join(delimiter) };
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

// Why the runner can't take a job, or null. The lock names the job's two processes: this script's, and
// the command's, which may outlive the script if that is killed.
function busy(): string | null {
  let lock: { pids: number[]; what: string };
  try {
    lock = JSON.parse(readFileSync(LOCK, 'utf-8'));
  } catch {
    return null;
  }
  const live = lock.pids.filter(alive);
  return live.length ? `it does ${lock.what} (process ${live.join(', ')})` : null;
}

function status(): Status {
  return { type: 'status', protocol: PROTOCOL, machine: hostname(), chip: process.arch, node: process.version, threads: availableParallelism(), load: Math.round(loadavg()[0] * 10) / 10, busy: busy(), libraries: librariesOf(CLONE) };
}

async function doJob(job: Job, emit: Emit, onStart: (running: Running) => void): Promise<{ code: number; problem?: string; took?: Took }> {
  // The function check compares with the readings in the repository, as GitHub's branch check does.
  const env = { ...environment(), ...(job.kind === 'functions' ? { KINEBRICK_READINGS: 'data/readings' } : {}) };
  const log = (text: string) => emit({ type: 'log', text });
  const step = (command: string, args: string[], onLine = log) => {
    const running = start(command, args, CLONE, env, onLine);
    onStart(running);
    return running.done;
  };
  // Line ends as they are in the repository: the check's digests are made of the files' bytes.
  const git = (...args: string[]) => step('git', ['-c', 'core.autocrlf=false', '-c', 'advice.detachedHead=false', ...args]);
  if (await git('checkout', '--quiet', '--force', '--detach', job.commit)) return { code: 1, problem: 'its clone could not be brought to the commit' };
  // What the last job left. The folders that aren't in the repository stay, also where they are links.
  if (await git('clean', '-fdq', '-e', 'ldraw', '-e', 'omr', '-e', 'node_modules')) return { code: 1, problem: 'its clone could not be cleaned' };
  // The refs that earlier commits were pushed under.
  const refs: string[] = [];
  await step('git', ['for-each-ref', '--format=%(refname)', 'refs/runner'], (line) => refs.push(line));
  for (const ref of refs) if (ref !== `refs/runner/${job.commit}`) await git('update-ref', '-d', ref);
  const lockFile = readFileSync(join(CLONE, 'package-lock.json'), 'utf-8');
  const installed = join(CLONE, INSTALLED);
  if (!existsSync(installed) || readFileSync(installed, 'utf-8') !== lockFile) {
    // npm ci empties the folder first, and through a link it would empty another checkout's.
    if (lstatSync(join(CLONE, 'node_modules'), { throwIfNoEntry: false })?.isSymbolicLink()) return { code: 1, problem: 'its node_modules is a link, and npm ci would empty the folder it leads to' };
    if (await step('npm', ['ci', '--no-audit', '--no-fund'])) return { code: 1, problem: 'npm ci failed' };
    writeFileSync(installed, lockFile);
  }
  // The check keeps to the limits of the machine's pool (check-pool.ts), which this runner's entry sets. Not
  // in a stand-in on the main machine: its pool is a link to that machine's, which has its own limits.
  const pool = join(CLONE, '.git', 'check-pool');
  if (!lstatSync(pool, { throwIfNoEntry: false })?.isSymbolicLink()) writeFileSync(`${pool}-limits.json`, JSON.stringify({ ...(job.measured ? { processes: job.processes, measured: job.measured } : {}), mb: job.memoryMb }));
  const running = runCommand(CLONE, job, env, emit);
  onStart(running);
  return { code: await running.done, took: running.took() };
}

async function takeJob() {
  const emit: Emit = (message) => process.stdout.write(JSON.stringify(message) + '\n');
  const began = Date.now();
  const end = (code: number, problem?: string, took?: Took) => {
    const message: Message = { type: 'end', code, seconds: Math.round((Date.now() - began) / 1000), ...(problem ? { problem } : {}), ...(took ? { took } : {}) };
    process.stdout.write(JSON.stringify(message) + '\n', () => process.exit(code));
  };
  const input = createInterface({ input: process.stdin });
  const line = await new Promise<string>((resolve) => {
    input.once('line', resolve);
    input.once('close', () => resolve(''));
  });
  let job: Job;
  try {
    job = JSON.parse(line);
  } catch {
    return end(2, 'its request is not a job');
  }
  const wrong = wrongWith(job);
  if (wrong) return end(2, `the job is refused: ${wrong}`);
  const already = busy();
  if (already) return end(3, `it is busy: ${already}`);
  rmSync(LOCK, { force: true });
  const what = job.kind === 'tests' ? 'the tests' : `the check of ${job.sets!.length} sets`;
  try {
    writeFileSync(LOCK, JSON.stringify({ pids: [process.pid], what }), { flag: 'wx' });
  } catch {
    return end(3, 'it is busy: another job began at the same moment');
  }
  let current: Running | null = null;
  let stopped: string | null = null;
  const stop = (why: string) => {
    if (stopped) return;
    stopped = why;
    current?.stop();
  };
  // The dispatcher has gone: nobody waits for the result.
  input.once('close', () => stop('its connection closed'));
  process.stdout.on('error', () => stop('its connection closed'));
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, () => stop(`it was stopped (${signal})`));
  const limit = setTimeout(() => stop(`it took more than ${job.minutes} minutes`), job.minutes * 60_000);
  const pulse = setInterval(() => emit({ type: 'alive' }), ALIVE);
  const result = await doJob(job, emit, (running) => {
    current = running;
    writeFileSync(LOCK, JSON.stringify({ pids: [process.pid, running.pid], what }));
    if (stopped) running.stop();
  });
  clearTimeout(limit);
  clearInterval(pulse);
  rmSync(LOCK, { force: true });
  if (stopped) end(1, `the job was stopped: ${stopped}`);
  else end(result.code, result.problem, result.took);
}

// The request: named after the script, or, where the key may start this script only, in the command that
// the SSH client asked for: "<node> <folder>/runner.ts job".
function requested(): string {
  if (process.argv[2]) return process.argv[2];
  return /^\S+ \S*runner\.ts (status|job|receive-pack)( |$)/.exec(process.env.SSH_ORIGINAL_COMMAND ?? '')?.[1] ?? '';
}

async function main() {
  const request = requested();
  if (request === 'status') console.log(JSON.stringify(status()));
  else if (request === 'job') await takeJob();
  else if (request === 'receive-pack') {
    // Into this clone, whatever folder was asked for.
    spawn('git', ['receive-pack', CLONE], { stdio: 'inherit', env: environment() }).on('close', (code) => process.exit(code ?? 1));
  } else {
    console.error('This is a KineBrick test runner. It takes: status, job, receive-pack (see docs/test-runners.md).');
    process.exit(2);
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
