// The test runner's own script (docs/test-runners.md): it runs on another machine of the local network
// and does one job at a time for the dispatcher (dispatch.ts) on the main machine. A job is a commit and
// a kind of run: the function check of named sets, the tests, single functions timed one by one, a script
// of the commit's that is run once for each set, or one of the viewer's runs in a test browser. And one that
// installs something: the test browser for those.
//
// It lies beside the runner's clone, not in it (<folder>/runner.ts and <folder>/kinebrick), as a job
// moves the clone to its own commit, which may be older than this file. So it imports nothing of the
// project, and Node runs it as it is: node runner.ts <request>, with one of these requests:
//
//   status        says who it is, and whether it is busy, in one line of JSON
//   receive-pack  takes in a commit that the dispatcher pushes (git's own command, for this clone only)
//   job           reads a job, one line of JSON (see Job), from its input, does it, and prints what
//                 comes of it as lines of JSON (see Message)
//   renew         takes this file's own newer version out of a commit that was pushed here
//   files         takes in files of the parts library and of the models (ldraw/ and omr/), which are not in
//                 the repository, so that no commit brings them
//
// With no request it takes the one that the SSH client asked for (SSH_ORIGINAL_COMMAND): so the runner's
// key can be limited to this script (a forced command). Any other command is refused.
//
// The job ends with its connection: when its input closes, the runner stops what it started. It never
// commits and never pushes. Nothing here may need a Mac.

import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { availableParallelism, hostname, loadavg, tmpdir, uptime } from 'node:os';
import { type AddressInfo, createServer } from 'node:net';
import { delimiter, dirname, isAbsolute, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Raised when the requests or the messages change, so that a runner with an older copy of this file is
// seen and left out.
export const PROTOCOL = 3;
// How often a runner says that it is still there (ms).
const ALIVE = 30_000;
// How long a stopped command has to end by itself (ms).
const GRACE = 10_000;
// How often a watched job's processes are looked at (ms).
const LOOK = 1000;
// How long the viewer's server may take to answer (ms), and a set in one of the viewer's runs (minutes).
const SERVED = 60_000;
const SET_LIMIT = 60;
// Functions are timed once the machine's load is below this.
const QUIET = 1;
// Written by the runner after `npm ci`: the lock file that node_modules was made from.
const INSTALLED = 'node_modules/.installed-from';

export interface Job {
  commit: string;
  // bare-tests: the tests in a checkout with no parts library and no models (see bareCheckout). A kind of its own, so
  // that a runner with an older copy of this file refuses it, and does not run them with the models.
  kind: 'functions' | 'tests' | 'bare-tests' | 'times' | 'script' | 'viewer' | 'browser';
  sets?: string[]; // functions: the sets to check
  skip?: boolean; // functions: leave out the sets whose check can't have changed (the check's --skip)
  limit?: number; // functions: the check's --limit, in minutes; viewer: a set is stopped after so many
  shard?: string; // tests: a share of them, "1/3"; all without it
  files?: string[]; // tests: only these files
  timed?: { set: string; number: number }[]; // times: these functions, by their number in the set's list, from 1
  ways?: Record<string, string>[]; // times: each function once with each of these settings (KINEBRICK_…), taking turns; functions and script: the first only
  script?: string; // script: this file of the commit's scripts/, started once for each of the sets with its name
  stage?: string; // viewer: which of the viewer's runs (see STAGES)
  angle?: string; // viewer: what the browser draws with, a value of Chromium's --use-angle
  rounds?: number; // times: all of it so many times
  wait?: number; // times: at most so many minutes for the machine to be quiet
  processes: number; // how many at once
  measured?: string; // where that figure comes from, if it was measured on this machine
  memoryMb?: number; // how much memory the runner's own pool (check-pool.ts) may give out
  watch?: boolean; // say what the command took (see Took)
  minutes: number; // the whole job is stopped after this long
  poolMb?: number; // tests: take this much room in the machine's pool (check-pool.ts) first
}

// The viewer's runs that a runner can do, each a script in scripts/drags/ that is started once for each set. `args`
// is what it gets after the viewer's address, as the gate gives it; `records` is the folder in data/ that holds its
// records, and `out` the variable that sends them to another folder.
export const STAGES: Record<string, { script: string; args: (set: string) => string[]; records: string; out: string; env?: Record<string, string> }> = {
  sweep: { script: 'sweep', args: (set) => ['--one', set, '--shift', '--listed', '--force'], records: 'viewer', out: 'KB_SWEEP_OUT' },
  // The lifted steerings with the model on the floor (sweep.ts --floor), and all the lifted functions: a report only.
  floor: { script: 'sweep', args: (set) => ['--one', set, '--shift', '--listed', '--floor', '--force'], records: 'viewer-floor', out: 'KB_SWEEP_OUT' },
  'floor-all': { script: 'sweep', args: (set) => ['--one', set, '--shift', '--listed', '--floor', '--all-lifted', '--force'], records: 'viewer-floor', out: 'KB_SWEEP_OUT' },
  play: { script: 'panel', args: (set) => [set], records: 'panel', out: 'KB_PANEL_OUT' },
  menu: { script: 'menu', args: (set) => [set], records: 'menu', out: 'KB_MENU_OUT' },
  pairs: { script: 'switch', args: (set) => [set, '--pairs'], records: 'pairs', out: 'KB_PAIRS_OUT' },
  locomotion: { script: 'locomote', args: (set) => [set], records: 'locomotion', out: 'KB_LOCOMOTE_OUT', env: { KB_LOCOMOTE_ALLROWS: '1' } },
};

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
  up?: number; // minutes since the machine was started; a runner with an older copy of this file does not say
  busy: string | null; // why it can't take a job now
  libraries: Libraries; // what is in its parts library and its models
}

export type Message =
  | Status
  | { type: 'log'; text: string }
  | { type: 'alive' }
  // A result: records/<set>.json, readings/<digest>.json.gz, printed/<set>.txt, viewer/<set>.json or tests.json, in base64.
  | { type: 'file'; name: string; data: string }
  // The set's check can't have changed (--skip): its stored record stands. Or the viewer's run has nothing to do for it.
  | { type: 'skipped'; set: string }
  // One function, timed: the seconds the check says it took, and those of the whole process with its loading.
  | { type: 'time'; set: string; number: number; way: number; round: number; seconds: number | null; whole: number; result: string }
  | { type: 'end'; code: number; seconds: number; problem?: string; took?: Took };

export type Emit = (message: Message) => void;

// What is wrong with a job, or null. Its words become arguments of a command, so none may pass for an option.
export function wrongWith(job: Job): string | null {
  const whole = (n: unknown) => Number.isInteger(n) && (n as number) > 0;
  if (!/^[0-9a-f]{40}$/.test(job.commit)) return 'its commit is not a full commit id';
  if (job.kind !== 'functions' && job.kind !== 'tests' && job.kind !== 'bare-tests' && job.kind !== 'times' && job.kind !== 'script' && job.kind !== 'viewer' && job.kind !== 'browser') return `its kind "${job.kind}" is not known`;
  // Never with no set named: the check would take them all.
  if ((job.kind === 'functions' || job.kind === 'script' || job.kind === 'viewer') && !(job.sets?.length && job.sets.every((s) => /^\w+-\w+$/.test(s)))) return 'it names no sets, or not by their whole names';
  if (job.kind === 'times' && !(job.timed?.length && job.timed.every((t) => /^\w+-\w+$/.test(t.set) && whole(t.number)))) return 'it names no functions, or not as a set and a number from 1';
  if (job.kind === 'script' && (!/^scripts\/[\w/.-]+\.m?ts$/.test(job.script ?? '') || job.script!.includes('..'))) return 'it names no script in scripts/';
  if (job.kind === 'viewer' && !Object.hasOwn(STAGES, job.stage ?? '')) return `it names none of the viewer's runs (${Object.keys(STAGES).join(', ')})`;
  if (job.angle !== undefined && !/^[a-z][a-z-]*$/.test(job.angle)) return 'what its browser is to draw with is not a plain word';
  if (job.ways !== undefined && !(job.ways.length && job.ways.every((way) => Object.entries(way).every(([name, value]) => /^KINEBRICK_[A-Z_]+$/.test(name) && /^[\w.,-]*$/.test(value))))) return 'one of its settings is not a KINEBRICK_ variable with a plain value';
  if (job.rounds !== undefined && !whole(job.rounds)) return 'its number of rounds is not a whole number above 0';
  if (job.wait !== undefined && job.wait !== 0 && !whole(job.wait)) return 'its wait is not a whole number of minutes';
  if (job.shard !== undefined && !/^\d+\/\d+$/.test(job.shard)) return `its share "${job.shard}" is not like 1/3`;
  if (job.files?.some((f) => !/^tests\/[\w/.-]+$/.test(f) || f.includes('..'))) return 'it names a test file outside tests/';
  if (!whole(job.processes) || !whole(job.minutes) || (job.limit !== undefined && !whole(job.limit)) || (job.poolMb !== undefined && !whole(job.poolMb)) || (job.memoryMb !== undefined && !whole(job.memoryMb))) return 'one of its numbers is not a whole number above 0';
  return null;
}

// The folders of the parts library and of the models, which are not in the repository.
const LIBRARIES = ['ldraw', 'omr'];

// One digest of each folder: of the names of all its files and what is in them.
export interface Libraries {
  ldraw: string;
  omr: string;
}

// The digests of a checkout's ldraw/ and omr/. The check reads these files, and they are not in the repository,
// so two machines may have other ones. Booklets aren't read, and links in them are left out, as they may lead
// nowhere on the other machine.
export function librariesOf(checkout: string): Libraries {
  const hashes = { ldraw: createHash('sha256'), omr: createHash('sha256') };
  for (const name of libraryFiles(checkout)) hashes[name.startsWith('ldraw/') ? 'ldraw' : 'omr'].update(`${name} ${digestOf(readFileSync(join(checkout, name)))}\n`);
  return { ldraw: hashes.ldraw.digest('hex').slice(0, 16), omr: hashes.omr.digest('hex').slice(0, 16) };
}

// The names of those files, such as "ldraw/parts/3001.dat".
export function libraryFiles(checkout: string): string[] {
  const names: string[] = [];
  const walk = (name: string) => {
    for (const entry of readdirSync(join(checkout, name), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (entry.name.startsWith('.') || entry.isSymbolicLink() || (name === 'omr' && entry.name === 'instructions')) continue;
      if (entry.isDirectory()) walk(`${name}/${entry.name}`);
      else names.push(`${name}/${entry.name}`);
    }
  };
  for (const name of LIBRARIES) if (existsSync(join(checkout, name))) walk(name);
  return names;
}

export const digestOf = (data: Buffer) => createHash('sha256').update(data).digest('hex').slice(0, 16);

// Why a file may not be written or taken away under that name, or null: only what libraryFiles lists may,
// inside the two folders, and no folder on the way may be a link, as it could lead anywhere.
export function wrongName(checkout: string, name: string): string | null {
  const steps = name.split('/');
  if (steps.length < 2 || !LIBRARIES.includes(steps[0]) || steps.some((s) => !s || s.startsWith('.') || /[\\:\0]/.test(s)) || (steps[0] === 'omr' && steps[1] === 'instructions')) return `"${name}" is no file of ${LIBRARIES.join('/ or ')}/`;
  for (let i = 1; i <= steps.length; i++) {
    const found = lstatSync(join(checkout, ...steps.slice(0, i)), { throwIfNoEntry: false });
    if (found?.isSymbolicLink()) return `"${steps.slice(0, i).join('/')}" is a link`;
    if (found && found.isDirectory() !== i < steps.length) return `"${steps.slice(0, i).join('/')}" is ${found.isDirectory() ? 'a folder' : 'no folder'}`;
  }
  return null;
}

interface Running {
  pid: number;
  done: Promise<number>; // the exit code
  stop: () => void;
}

// Starts a command and gives each line it prints, those of its error output to `onError` if that is given.
// stop() ends it with all processes it made.
function start(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv, onLine: (line: string) => void, onError = onLine): Running {
  const windows = process.platform === 'win32';
  // In a process group of its own, so that a signal reaches the processes it makes. Windows has no such
  // groups, and starts npm (a script there) only through a shell.
  const child: ChildProcess = spawn(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], detached: !windows, shell: windows && command === 'npm' });
  createInterface({ input: child.stdout! }).on('line', onLine);
  createInterface({ input: child.stderr! }).on('line', onError);
  const done = new Promise<number>((resolve) => {
    child.on('error', (err) => {
      onError(`${command}: ${err.message}`);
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
  // The test browser that the lock file's Playwright names (Chrome Headless Shell, and a small video tool), fetched
  // from Playwright's own address into this account's cache folder. No system package, and no other browser.
  if (job.kind === 'browser') return ['node_modules/playwright/cli.js', 'install', '--only-shell', '--no-progress', 'chromium'];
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

// Times a job's functions, one process at a time: the check's own way to look at one function (--one, --only),
// which stores nothing. Nothing else may run on the machine meanwhile, so it first waits for a quiet one.
export async function runTimes(checkout: string, job: Job, env: NodeJS.ProcessEnv, emit: Emit, onStart: (running: Running) => void, stopped: () => boolean): Promise<number> {
  const load = () => Math.round(loadavg()[0] * 10) / 10;
  const began = Date.now();
  while (loadavg()[0] >= QUIET && Date.now() - began < (job.wait ?? 0) * 60_000 && !stopped()) await new Promise((r) => setTimeout(r, 1000));
  emit({ type: 'log', text: `load before: ${load()}` });
  let failed = 0;
  for (let round = 1; round <= (job.rounds ?? 1); round++) {
    for (const { set, number } of job.timed!) {
      for (const [way, settings] of (job.ways ?? [{}]).entries()) {
        if (stopped()) return 1;
        const from = Date.now();
        let found = '';
        // What it finds is one line of JSON; the rest is what it says meanwhile.
        const running = start(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/check-functions.ts', '--one', `data/sets/${set}.json`, '--only', String(number - 1)], checkout, { ...env, ...settings }, (line) => {
          if (line.startsWith('{"')) found = line;
          else if (round === 1 && way === 0) emit({ type: 'log', text: line });
        });
        onStart(running);
        const code = await running.done;
        const whole = Math.round((Date.now() - from) / 100) / 10;
        let made: { result: string; seconds?: number } | undefined;
        try {
          made = JSON.parse(found).functions[number - 1];
        } catch {
          // It said nothing, or not that.
        }
        if (code || !made) failed++;
        emit({ type: 'time', set, number, way, round, seconds: made?.seconds ?? null, whole, result: made?.result ?? `none (exit ${code})` });
      }
    }
  }
  emit({ type: 'log', text: `load after: ${load()}` });
  return failed ? 1 : 0;
}

// Does something for each set of a job, so many at a time: `begin` starts its command, `ended` gets its exit code.
// All of them are one to the runner: they come and go, and this process is there as long as any.
function eachSet(job: Job, onStart: (running: Running) => void, stopped: () => boolean, begin: (set: string) => Running, ended: (set: string, code: number) => void): Promise<unknown> {
  const waiting = [...job.sets!];
  const running = new Set<Running>();
  const one = async () => {
    for (let set = waiting.shift(); set && !stopped(); set = waiting.shift()) {
      const its = begin(set);
      running.add(its);
      const code = await its.done;
      running.delete(its);
      ended(set, code);
    }
  };
  const done = Promise.all(Array.from({ length: job.processes }, one));
  onStart({ pid: process.pid, done: done.then(() => 0), stop: () => running.forEach((its) => its.stop()) });
  return done;
}

// Runs a script of the commit's once for each set, several at a time, and brings what each one printed. A set
// that fails holds up no other.
export async function runScript(checkout: string, job: Job, env: NodeJS.ProcessEnv, emit: Emit, onStart: (running: Running) => void, stopped: () => boolean): Promise<number> {
  const printed = new Map<string, string[]>();
  let failed = 0;
  await eachSet(job, onStart, stopped, (set) => {
    const lines: string[] = [];
    printed.set(set, lines);
    return start(process.execPath, ['node_modules/tsx/dist/cli.mjs', job.script!, set], checkout, { ...env, ...job.ways?.[0] }, (line) => lines.push(line), (line) => emit({ type: 'log', text: `${set}: ${line}` }));
  }, (set, code) => {
    if (code) {
      failed++;
      emit({ type: 'log', text: `${set}: ended with code ${code}` });
    } else emit({ type: 'file', name: `printed/${set}.txt`, data: Buffer.from(printed.get(set)!.map((line) => `${line}\n`).join('')).toString('base64') });
  });
  return failed ? 1 : 0;
}

// Ends every process of one of the viewer's runs, and says how many there were: its server and its scripts, which are
// started by their whole path in the checkout, and its browsers, whose profiles are in the job's folder. A browser is
// in a process group of its own, which a signal to its script's group does not reach. The script ends its browser
// itself, but not where it is killed; and where this script is killed, all of them stay, until the next job.
function endViewing(checkout: string): number {
  if (process.platform === 'win32') return 0;
  const words = [join(checkout, 'scripts', 'drags') + '/', join(checkout, 'node_modules', 'vite') + '/', VIEWING + '/'];
  let ended = 0;
  // Again until none is there: a script can start another browser before its turn comes.
  for (let round = 0; round < 5; round++) {
    const rows = execFileSync('ps', ['-axww', '-o', 'pid=,command='], { encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 }).split('\n').filter((line) => words.some((word) => line.includes(word)));
    if (!rows.length) break;
    for (const row of rows) {
      try {
        process.kill(Number.parseInt(row), 'SIGKILL');
        ended++;
      } catch {
        // Gone already.
      }
    }
  }
  return ended;
}

// A port of this machine that nothing listens on.
const freePort = () => new Promise<number>((resolve) => {
  const server = createServer().listen(0, '127.0.0.1', () => {
    const { port } = server.address() as AddressInfo;
    server.close(() => resolve(port));
  });
});

// Does one of the viewer's runs (see STAGES) for each set, several at a time, and brings each set's record. The
// viewer is this checkout's own, served to this machine alone. The records are written to a folder outside the
// checkout, which begins as a copy of the stored ones, since the scripts look there for the record before and for
// the exceptions.
export async function runViewer(checkout: string, job: Job, env: NodeJS.ProcessEnv, emit: Emit, onStart: (running: Running) => void, stopped: () => boolean): Promise<{ code: number; problem?: string }> {
  const stage = STAGES[job.stage!];
  const log = (text: string) => emit({ type: 'log', text });
  const [folder, temporary] = [join(VIEWING, 'records'), join(VIEWING, 'tmp')];
  rmSync(VIEWING, { recursive: true, force: true });
  for (const f of [folder, temporary]) mkdirSync(f, { recursive: true });
  const stored = join(checkout, 'data', stage.records);
  if (existsSync(stored)) cpSync(stored, folder, { recursive: true });
  const port = await freePort();
  const address = `http://127.0.0.1:${port}`;
  const server = start(process.execPath, [join(checkout, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(port), '--strictPort'], checkout, env, (line) => log(`viewer: ${line}`));
  // Each command of this job is told to the runner together with the viewer's server, so that both are stopped, and
  // as this process: what it leaves behind if it is killed is ended by the next job, which it must not hold up.
  const both = (running: Running) => onStart({ ...running, pid: process.pid, stop: () => [running, server].forEach((its) => its.stop()) });
  onStart({ ...server, pid: process.pid });
  let gone = false;
  server.done.then(() => (gone = true));
  try {
    const until = Date.now() + SERVED;
    while (!gone && !(await fetch(address).then((answer) => answer.ok, () => false))) {
      if (Date.now() > until) return { code: 1, problem: `its viewer did not answer in ${SERVED / 1000} seconds` };
      await new Promise((r) => setTimeout(r, 250));
    }
    if (gone) return { code: 1, problem: 'its viewer did not start' };
    const settings = { ...env, ...(job.angle ? { KINEBRICK_ANGLE: job.angle } : {}), ...stage.env, [stage.out]: folder, KB_SWEEP_PAGES: String(job.processes), TMPDIR: temporary };
    const script = (name: string, args: string[], onLine: (line: string) => void) => start(process.execPath, ['node_modules/tsx/dist/cli.mjs', join(checkout, `scripts/drags/${name}.ts`), address, ...args], checkout, settings, onLine);
    // Nothing is played where the browser is not there or draws in software: that takes most of a machine, and a
    // verdict can hang on it. It opens the viewer once, so that the server has made ready what a page asks for.
    let last = '';
    const look = script('drawn-by', [], (line) => {
      if (line.trim()) last = line.trim();
      log(line);
    });
    both(look);
    if (await look.done) return { code: 1, problem: `its browser can't play the viewer: ${last}` };
    const fileOf = (set: string) => join(folder, `${set}.json`);
    const written = (set: string) => (existsSync(fileOf(set)) ? statSync(fileOf(set)).mtimeMs : 0);
    const before = new Map(job.sets!.map((set) => [set, written(set)]));
    let failed = 0;
    await eachSet(job, both, stopped, (set) => {
      const its = script(stage.script, stage.args(set), (line) => log(`${set}: ${line}`));
      const timer = setTimeout(() => {
        log(`${set}: stopped after ${job.limit ?? SET_LIMIT} minutes`);
        its.stop();
      }, (job.limit ?? SET_LIMIT) * 60_000);
      its.done.then(() => clearTimeout(timer));
      return its;
    }, (set, code) => {
      // A script may end with an error code because a row failed; its record says so.
      if (written(set) !== before.get(set)) emit({ type: 'file', name: `viewer/${set}.json`, data: readFileSync(fileOf(set)).toString('base64') });
      else if (code === 0) emit({ type: 'skipped', set });
      else {
        failed++;
        log(`${set}: no record, ended with code ${code}`);
      }
    });
    return { code: failed ? 1 : 0 };
  } finally {
    server.stop();
    await server.done;
    const left = endViewing(checkout);
    if (left) log(`${left} processes of its browsers were still there, and were ended`);
    rmSync(VIEWING, { recursive: true, force: true, maxRetries: 5 });
  }
}

// ---------------------------------------------------------------------------
// What follows is the runner itself.

const HERE = dirname(fileURLToPath(import.meta.url));
const CLONE = join(HERE, 'kinebrick');
const BARE = join(HERE, 'bare');
const LOCK = join(HERE, 'job.json');
// The folder of one of the viewer's runs, while it goes on.
const VIEWING = join(HERE, 'viewing');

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

// Takes the runner for one thing to do, or says why it can't.
function take(what: string): string | null {
  const already = busy();
  if (already) return `it is busy: ${already}`;
  rmSync(LOCK, { force: true });
  try {
    writeFileSync(LOCK, JSON.stringify({ pids: [process.pid], what }), { flag: 'wx' });
    return null;
  } catch {
    return 'it is busy: another job began at the same moment';
  }
}

function status(): Status {
  return { type: 'status', protocol: PROTOCOL, machine: hostname(), chip: process.arch, node: process.version, threads: availableParallelism(), load: Math.round(loadavg()[0] * 10) / 10, up: Math.round(uptime() / 60), busy: busy(), libraries: librariesOf(CLONE) };
}

// Makes a checkout beside the clone that holds what the repository holds and no more, as GitHub's machines have it for
// "Test the preview branches" (.github/workflows/test.yml): no ldraw/, no omr/, and only the last commit. A test that
// reads a model there without asking first fails. The clone's own folders stay where they are: moved aside, they would
// be lost to the next job if this one were cut off. It gives the exit code of the step that failed, or 0.
async function bareCheckout(commit: string, step: (command: string, args: string[]) => Promise<number>): Promise<number> {
  rmSync(BARE, { recursive: true, force: true });
  const git = (...args: string[]) => step('git', ['-C', BARE, '-c', 'core.autocrlf=false', '-c', 'advice.detachedHead=false', ...args]);
  const failed =
    (await step('git', ['init', '--quiet', BARE])) ||
    (await git('fetch', '--quiet', '--depth=1', pathToFileURL(CLONE).href, `refs/runner/${commit}`)) ||
    (await git('checkout', '--quiet', '--detach', 'FETCH_HEAD'));
  if (!failed) symlinkSync(join(CLONE, 'node_modules'), join(BARE, 'node_modules'), 'junction');
  return failed;
}

async function doJob(job: Job, emit: Emit, onStart: (running: Running) => void, stopped: () => boolean): Promise<{ code: number; problem?: string; took?: Took }> {
  // The function check compares with the readings in the repository, as GitHub's branch check does.
  const env = { ...environment(), ...(job.kind !== 'tests' && job.kind !== 'bare-tests' ? { KINEBRICK_READINGS: 'data/readings' } : {}), ...(job.kind === 'functions' ? job.ways?.[0] : {}) };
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
  if (job.kind === 'times') return { code: await runTimes(CLONE, job, env, emit, onStart, stopped) };
  if (job.kind === 'script') return { code: await runScript(CLONE, job, env, emit, onStart, stopped) };
  if (job.kind === 'viewer') return runViewer(CLONE, job, env, emit, onStart, stopped);
  if (job.kind === 'bare-tests' && (await bareCheckout(job.commit, step))) return { code: 1, problem: 'the checkout without the models could not be made' };
  const running = runCommand(job.kind === 'bare-tests' ? BARE : CLONE, job, env, emit);
  onStart(running);
  const code = await running.done;
  rmSync(BARE, { recursive: true, force: true });
  if (job.kind === 'browser' && code) return { code, problem: 'the test browser could not be installed' };
  return { code, took: running.took() };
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
  const what = job.kind === 'tests' ? 'the tests' : job.kind === 'bare-tests' ? 'the tests without the models' : job.kind === 'times' ? `the times of ${job.timed!.length} functions` : job.kind === 'script' ? `${job.script} for ${job.sets!.length} sets` : job.kind === 'viewer' ? `the viewer's ${job.stage} for ${job.sets!.length} sets` : job.kind === 'browser' ? 'the test browser' : `the check of ${job.sets!.length} sets`;
  const taken = take(what);
  if (taken) return end(3, taken);
  const left = endViewing(CLONE);
  if (left) emit({ type: 'log', text: `${left} processes of a viewer's run that was killed were still there, and were ended` });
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
  }, () => stopped !== null);
  clearTimeout(limit);
  clearInterval(pulse);
  rmSync(LOCK, { force: true });
  if (stopped) end(1, `the job was stopped: ${stopped}`);
  else end(result.code, result.problem, result.took);
}

const say = (message: object) => new Promise<void>((done) => process.stdout.write(JSON.stringify(message) + '\n', () => done()));

// Puts the runner.ts of a commit that was pushed here in this file's place, once it is seen to start.
async function renew(lines: AsyncIterator<string>): Promise<string | null> {
  const commit = (await lines.next()).value as string | undefined;
  if (!/^[0-9a-f]{40}$/.test(commit ?? '')) return 'it was given no full commit id';
  const fresh = join(HERE, 'runner.new.ts');
  try {
    // Only a commit that was pushed for the runner: not any that the clone happens to hold.
    execFileSync('git', ['rev-parse', '--verify', '--quiet', `refs/runner/${commit}`], { cwd: CLONE, stdio: 'ignore' });
    writeFileSync(fresh, execFileSync('git', ['show', `${commit}:scripts/runner/runner.ts`], { cwd: CLONE, maxBuffer: 16 * 1024 * 1024 }));
    const says = JSON.parse(execFileSync(process.execPath, [fresh, 'status'], { encoding: 'utf-8', env: environment() }));
    if (says.type !== 'status' || !Number.isInteger(says.protocol)) return 'the new runner.ts does not say who it is';
    renameSync(fresh, join(HERE, 'runner.ts'));
    return null;
  } catch (err) {
    return `the new runner.ts can't be used: ${(err as Error).message.split('\n')[0]}`;
  } finally {
    rmSync(fresh, { force: true });
  }
}

// Says which library files it has, and then takes lines that each put one in place or take one away, until "done".
async function takeFiles(lines: AsyncIterator<string>): Promise<string | null> {
  await say({ type: 'files', files: libraryFiles(CLONE).map((name) => [name, digestOf(readFileSync(join(CLONE, name)))]) });
  for (let next = await lines.next(); !next.done; next = await lines.next()) {
    const line: { put?: string; data?: string; drop?: string; done?: boolean } = JSON.parse(next.value);
    if (line.done) {
      await say({ type: 'libraries', libraries: librariesOf(CLONE) });
      return null;
    }
    const name = line.put ?? line.drop ?? '';
    const wrong = wrongName(CLONE, name);
    if (wrong) return `refused: ${wrong}`;
    const file = join(CLONE, name);
    if (line.drop !== undefined) rmSync(file, { force: true });
    else {
      mkdirSync(dirname(file), { recursive: true });
      // Beside it first, under a name that libraryFiles leaves out: a file is there whole or not at all.
      const part = join(dirname(file), '.arriving');
      writeFileSync(part, Buffer.from(line.data ?? '', 'base64'));
      renameSync(part, file);
    }
  }
  return 'its connection closed before all files had come';
}

async function change(what: string, how: (lines: AsyncIterator<string>) => Promise<string | null>) {
  const taken = take(what);
  let problem = taken;
  if (!taken) {
    try {
      problem = await how(createInterface({ input: process.stdin })[Symbol.asyncIterator]());
    } catch (err) {
      problem = (err as Error).message;
    }
    rmSync(LOCK, { force: true });
  }
  await say({ type: 'end', code: problem ? 1 : 0, seconds: 0, ...(problem ? { problem } : {}) });
  process.exit(problem ? 1 : 0);
}

// The request: named after the script, or, where the key may start this script only, in the command that
// the SSH client asked for: "<node> <folder>/runner.ts job".
function requested(): string {
  if (process.argv[2]) return process.argv[2];
  return /^\S+ \S*runner\.ts (status|job|receive-pack|renew|files)( |$)/.exec(process.env.SSH_ORIGINAL_COMMAND ?? '')?.[1] ?? '';
}

async function main() {
  const request = requested();
  if (request === 'status') console.log(JSON.stringify(status()));
  else if (request === 'job') await takeJob();
  else if (request === 'renew') await change('its own renewal', renew);
  else if (request === 'files') await change('the library files', takeFiles);
  else if (request === 'receive-pack') {
    // Into this clone, whatever folder was asked for.
    spawn('git', ['receive-pack', CLONE], { stdio: 'inherit', env: environment() }).on('close', (code) => process.exit(code ?? 1));
  } else {
    console.error('This is a KineBrick test runner. It takes: status, job, receive-pack, renew, files (see docs/test-runners.md).');
    process.exit(2);
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
