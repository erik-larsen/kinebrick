// Hands heavy runs to the test runners on the local network (docs/test-runners.md): splits the work over
// them and this machine, collects what comes back, and does here what a runner did not finish.
//
//   npx tsx scripts/runner/dispatch.ts status
//       Asks every runner on the list who it is, how long it has been up, and whether it can take a job.
//   npx tsx scripts/runner/dispatch.ts functions 8022-1 855-1 …    the function check of these sets
//   npx tsx scripts/runner/dispatch.ts functions --all             of every set with functions
//       --skip         leave out the sets whose check can't have changed (the check's own --skip)
//       --limit <n>    stop a process of the check after so many minutes (the check's own --limit)
//       --whole-way    the functions signed as moving little turned the whole way too (the check's own), as at a gate
//   npx tsx scripts/runner/dispatch.ts tests                       all the tests, an equal share to each machine
//       --shard 1/3    only this share of them, on one machine
//   npx tsx scripts/runner/dispatch.ts tests <branch or commit>    all the tests there, on one runner, nothing here
//       --without-models   in a checkout with no ldraw/ and no omr/, as GitHub's test of the preview branches has it,
//                      compared with the last run with the models at that commit
//   npx tsx scripts/runner/dispatch.ts check <branch or commit>    the proof of a branch: see compare.ts
//       All sets at that commit (or only the sets named after it) on one runner, compared with what the
//       commit stores and with the runner's own records of an earlier commit. Nothing is stored in the
//       checkout, and nothing runs here.
//       --base <commit> compare with the runner's records of this commit (default: the nearest earlier one)
//       --with KINEBRICK_A=1   with these settings; the report names them
//       --limit <n>     stop a process of the check after so many minutes (the check's own --limit)
//       --replace       with settings: may take the place of records that are kept of this commit already
//   npx tsx scripts/runner/dispatch.ts compare <branch or commit>  the same report again, from the records kept
//   npx tsx scripts/runner/dispatch.ts times <branch or commit> 42115-1:2 …    times single functions, one by one
//       By set and number. Nothing else may run on the runner meanwhile, and it waits for a quiet moment first.
//       --with KINEBRICK_A=0,KINEBRICK_B=0   each function with these settings and without them, taking turns
//       --rounds <n>   all of it so many times (default: 1)
//       --wait <n>     so many minutes at most for the quiet moment (default: 10)
//   npx tsx scripts/runner/dispatch.ts script <branch or commit> scripts/<name>.ts [set …]
//       runs a script of that commit's once for each set (default: all in data/sets), and brings what it prints
//       --processes <n>   so many at a time (default: the runner's own number)
//       --with KINEBRICK_A=1   with these settings
//   npx tsx scripts/runner/dispatch.ts viewer <branch or commit> sweep|floor|floor-all|play|menu|pairs|locomotion [set …]
//       one of the gate's runs in the viewer (default: all sets), shared by the runners that may do it, and every
//       verdict that is not the one the commit stores: see viewer.ts. Nothing is stored in the checkout.
//       --processes <n>   so many pages at once on each (default: the runner's own number)
//       --limit <n>       stop a set after so many minutes (default: 60)
//       --base <commit>   the gate before: a runner's frames are held against its own there
//       --audit <share>   so much of what the runners found the same is played here too (default: 0.1)
//       --slow moved      from the second shared gate on: of the rows with few frames, this machine plays only those at
//                         the bar and those whose frames moved on the runner since --base (default: all of them)
//   npx tsx scripts/runner/dispatch.ts share <branch or commit> sweep|play|… [set …]   the same report again, from the
//       records kept, with another --base, --audit or --slow
//   npx tsx scripts/runner/dispatch.ts take <folder of the run>   puts the rows that this machine then played into data/
//   npx tsx scripts/runner/dispatch.ts browser <branch or commit>   installs the test browser on the runners that may do
//       the viewer's runs: the version of the commit's lock file. A download, so only with Erik's yes.
//   npx tsx scripts/runner/dispatch.ts renew      gives the runners the runner.ts of this checkout's commit
//   npx tsx scripts/runner/dispatch.ts files      gives them this checkout's ldraw/ and omr/, what differs only
//   npx tsx scripts/runner/dispatch.ts knee --on <machine>         finds how many processes a machine should run
//       The same sets at a rising number of processes, with the time and the memory of each, and the figure
//       it proposes: the smallest beyond which they get no faster. Nothing else may run there meanwhile.
//       --at 8,10,14   these numbers of processes (default: six from a quarter of its threads to all)
//   With functions and tests:
//       --on a,here    only these machines (default: every runner on the list that may, and this one)
//       --minutes <n>  give a runner's share up after so long (default: 180)
//       --out <folder> where the logs, the results and report.md go (default: ~/.cache/kinebrick/runs/<time>)
//       --list <file>  another list of runners
//       --kept <folder> where check keeps a runner's records (default: ~/.cache/kinebrick/records)
//
// The checkout it is started in must have nothing uncommitted, as a runner sees only the commit.
//
// A chip of another kind gives other last digits (Node's Math.sin and its like differ between Intel's
// chips and Apple's). So what comes from a runner whose `chip` on the list isn't this machine's counts for
// verdicts and tests only: its records are never put into data/sets nor compared digit for digit, and a
// verdict there that isn't the stored one, or a test file that fails there, is run again here and
// reported with both results. The records of a runner with this machine's chip are stored as if made here.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { availableParallelism, homedir, hostname, loadavg, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { figureList, type Work } from '../branch-check.ts';
import { baseOf, compare, type Comparison, comparisonReport, figures, keptAt, storedAt, toLookAt } from './compare.ts';
import { limitsFile, Pool, poolDir, startProcesses } from '../check-pool.ts';
import { digestOf, type Job, type Message, PROTOCOL, type Libraries, librariesOf, libraryFiles, runCommand, STAGES, type Status, type Took } from './runner.ts';
import { LIST, pagesIn, readList, type Runner, transportOf } from './transport.ts';
import { AUDIT, BY_ROW, commandHere, compareRecords, type Here, keptRecords, knownHere, olderRecordsAt, onlyList, REPORT_ONLY, type Slow, speedsOf, storedRecords, take, takeReport, type ViewerRecords, viewerReport } from './viewer.ts';

// A runner from which nothing was heard for so long, not even that it is alive, counts as gone (ms).
const SILENCE = 3 * 60_000;
// How long a runner that is given up has to stop its job, before its connection is cut (ms).
const GRACE = 15_000;
// How long a runner may take to say who it is: it reads the sizes of all files of the parts library (ms).
const STATUS_WAIT = 60_000;
// How many pages of the viewer a runner plays at once until it was measured.
const PAGES = 4;

// A machine that does a share: a runner, or this one.
export interface Machine {
  name: string;
  chip: string;
  processes: number;
  speed: number;
  run(job: Job, onMessage: (message: Message) => void): Promise<Ended>;
}
interface Ended {
  code: number;
  seconds: number;
  problem?: string;
  took?: Took;
}

// What a share brought: the sets' record files, by set, the sets that the check left out, and the tests' summary.
export interface Share {
  machine: Machine;
  sets: string[];
  records: Map<string, string>;
  skipped: string[];
  tests: TestSummary | null;
  times: Time[];
  printed: Map<string, string>; // what a script printed for each set
  viewer: Map<string, string>; // the sets' records of one of the viewer's runs
  seconds: number;
  problem?: string;
  took?: Took;
  alone: string[]; // what the check said of functions compared with themselves alone (see aloneReport)
}

type Time = Extract<Message, { type: 'time' }>;

export interface TestSummary {
  passed: number;
  failed: number;
  skipped: number;
  failures: { file: string; tests: string[] }[]; // the files with a failure, and the names of the tests that failed
}

// ---------------------------------------------------------------------------
// The machines

// How many processes a runner runs at once: its measured figure, or its start value until it has one.
export function processesOf(r: Runner, status: Status): number {
  return r.processes ?? startProcesses(status.threads);
}

export function runnerMachine(r: Runner, processes: number, checkout: string, silence = SILENCE): Machine {
  const transport = transportOf(r);
  return {
    name: r.name,
    chip: r.chip,
    processes,
    speed: r.speed ?? 1,
    run: async (job, onMessage) => {
      const began = Date.now();
      const seconds = () => Math.round((Date.now() - began) / 1000);
      try {
        await transport.push(checkout, job.commit);
      } catch (err) {
        return { code: 1, seconds: seconds(), problem: (err as Error).message };
      }
      const child = transport.start('job');
      const goneToo = () => child.kill();
      process.once('exit', goneToo);
      let end: Ended | null = null;
      let said = '';
      let quiet: ReturnType<typeof setTimeout>;
      let gaveUp = false;
      const heard = () => {
        if (gaveUp) return;
        clearTimeout(quiet);
        quiet = setTimeout(() => {
          gaveUp = true;
          // The runner stops its command when its input closes; one that can't is cut off.
          child.stdin!.end();
          quiet = setTimeout(() => child.kill('SIGKILL'), GRACE);
        }, silence);
      };
      heard();
      createInterface({ input: child.stdout! }).on('line', (line) => {
        heard();
        let message: Message;
        try {
          message = JSON.parse(line);
        } catch {
          return; // a line cut off with the connection, or a greeting of the runner's shell
        }
        if (message.type === 'end') end = message;
        else onMessage(message);
      });
      child.stderr!.on('data', (d) => (said = (said + d).slice(-2000)));
      child.stdin!.on('error', () => {}); // it went before it read its job: 'close' says so
      // Its input stays open: the runner stops the job when it closes.
      child.stdin!.write(JSON.stringify({ measured: r.measured, ...job, ...(job.kind === 'viewer' && r.angle ? { angle: r.angle } : {}), memoryMb: r.memoryMb }) + '\n');
      const code = await new Promise<number>((resolve) => {
        child.on('error', () => resolve(127));
        child.on('close', (c) => resolve(c ?? 1));
      });
      clearTimeout(quiet!);
      process.off('exit', goneToo);
      if (end && !gaveUp) return end;
      const why = gaveUp ? `nothing was heard from it for ${Math.round(silence / 1000)} seconds` : `its connection ended in the middle of the job (exit ${code}${said.trim() ? `: ${said.trim()}` : ''})`;
      return { code: code || 1, seconds: seconds(), problem: why };
    },
  };
}

// This machine, working in the checkout itself: the function check stores its records there as it always does.
export function hereMachine(checkout: string, processes: number, testsMb: number): Machine {
  return {
    name: 'here',
    chip: process.arch,
    processes,
    speed: 1,
    run: async (job, onMessage) => {
      const began = Date.now();
      // The function check takes its own room in the memory pool; the tests are booked in it.
      const running = runCommand(checkout, job.kind === 'tests' ? { ...job, poolMb: testsMb } : job, process.env, onMessage);
      const stop = () => running.stop();
      process.once('exit', stop);
      const code = await running.done;
      process.off('exit', stop);
      return { code, seconds: Math.round((Date.now() - began) / 1000) };
    },
  };
}

// How long a machine has been up, from its minutes: "5 min", "3 h 5 min", "7 days 4 h".
export function upFor(minutes: number): string {
  const [days, hours] = [Math.floor(minutes / 1440), Math.floor((minutes % 1440) / 60)];
  if (days) return `${days} ${days === 1 ? 'day' : 'days'} ${hours} h`;
  return `${hours ? `${hours} h ` : ''}${minutes % 60} min`;
}

export async function askStatus(r: Runner, wait = STATUS_WAIT): Promise<Status> {
  const child = transportOf(r).start('status');
  let out = '';
  let said = '';
  child.stdout!.on('data', (d) => (out += d));
  child.stderr!.on('data', (d) => (said += d));
  const timer = setTimeout(() => child.kill('SIGKILL'), wait);
  await new Promise<void>((resolve) => {
    child.on('error', (err) => {
      said += err.message;
      resolve();
    });
    child.on('close', () => resolve());
  });
  clearTimeout(timer);
  const line = out.split('\n').find((l) => l.startsWith('{"type":"status"'));
  if (!line) throw new Error(said.trim() || 'it did not say who it is');
  return JSON.parse(line);
}

// Why a runner can't be used now, or null.
export function unfit(r: Runner, status: Status, libraries: Libraries): string | null {
  if (status.protocol !== PROTOCOL) return `its runner.ts is of another version (${status.protocol}, not ${PROTOCOL}): renew it (dispatch.ts renew)`;
  if (status.chip !== r.chip) return `its chip is ${status.chip}, and the list says ${r.chip}`;
  if (status.node !== process.version) return `its Node is ${status.node}, and this machine's ${process.version}`;
  const other = (['ldraw', 'omr'] as const).filter((folder) => status.libraries[folder] !== libraries[folder]);
  if (other.length) return `its ${other.map((folder) => `${folder}/`).join(' and ')} has other files than this machine's: bring them there (dispatch.ts files)`;
  return status.busy;
}

// ---------------------------------------------------------------------------
// The split

// Each set to the machine that would have done it first, the slowest set first. A machine does its sets'
// seconds divided by its processes and their speed. One list for each machine, in their order.
export function splitSets(sets: Work[], machines: { processes: number; speed: number }[]): string[][] {
  const shares = machines.map((m) => ({ names: [] as string[], load: 0, rate: m.processes * m.speed }));
  const slowestFirst = [...sets].sort((a, b) => b.seconds - a.seconds || (a.name < b.name ? -1 : 1));
  for (const set of slowestFirst) {
    // A set takes some time to load, however short its check was.
    const seconds = Math.max(set.seconds, 1);
    let first = shares[0];
    for (const s of shares) if ((s.load + seconds) / s.rate < (first.load + seconds) / first.rate) first = s;
    first.names.push(set.name);
    first.load += seconds;
  }
  return shares.map((s) => s.names);
}

// ---------------------------------------------------------------------------
// The function check

interface SetRecord {
  curated: { functions?: unknown[] };
  generated?: { seconds?: number; timedOut?: number; functions?: { result: string }[] };
}
const setFile = (set: string) => join('data', 'sets', `${set}.json`);

// Each function's verdict, or null for a record that isn't whole: its check ran out of time.
function verdicts(text: string): string[] | null {
  const { generated }: SetRecord = JSON.parse(text);
  if (!generated?.functions || generated.timedOut) return null;
  return generated.functions.map((f) => f.result);
}

export interface Difference {
  set: string;
  number: number;
  stored: string;
  there: string;
  machine: string;
  here?: string; // what this machine found when it ran the set again
}

export interface FunctionsOutcome {
  shares: Share[];
  takenBack: { machine: string; sets: string[]; why: string }[];
  differences: Difference[]; // verdicts of another chip that aren't the stored ones
  again: Share | null; // this machine's second run: the sets taken back and those to confirm
  confirmed: number; // functions of another chip's records with the stored verdict
  otherChip: number; // functions in another chip's records
  missing: string[]; // sets without a record at the end
}

type Say = (line: string) => void;

// The lines in which the function check says how the functions that shared a process came out in one of their own
// (alsoAlone in check-functions.ts): one for each that differs, and one at the end that counts them.
const ALONE = /^\d+ functions that shared a process checked in one of their own too: |: NOT THE SAME in a process of its own /;
const differAlone = (lines: string[]) => lines.some((line) => line.includes('NOT THE SAME'));

// What a report says of them. No line at all is not the same as "all the same": then nothing was compared.
function aloneReport(lines: string[]): string {
  if (!lines.length) return 'No function was compared with itself alone in a process: the check said nothing of it. Either none was picked, or the branch has no such comparison.';
  if (!differAlone(lines)) return lines.map((line) => `${line}.`).join('\n\n');
  return `**A function comes out otherwise in a process of its own than after its set's other functions:**\n\n${lines.map((line) => `- ${line}`).join('\n')}`;
}

// Runs one share, and keeps what it brings under `out`/<machine>.
async function runShare(machine: Machine, job: Job, out: string, say: Say): Promise<Share> {
  const folder = join(out, machine.name);
  mkdirSync(folder, { recursive: true });
  const share: Share = { machine, sets: job.sets ?? [], records: new Map(), skipped: [], tests: null, times: [], printed: new Map(), viewer: new Map(), seconds: 0, alone: [] };
  const log: string[] = [];
  const result = await machine.run(job, (message) => {
    if (message.type === 'log') {
      log.push(message.text);
      writeFileSync(join(folder, 'log.txt'), message.text + '\n', { flag: 'a' });
      if (job.kind === 'functions' && ALONE.test(message.text)) share.alone.push(message.text);
    }
    if (message.type === 'time') {
      share.times.push(message);
      say(`${machine.name}: ${message.set} function ${message.number}, setting ${message.way + 1}, round ${message.round}: ${message.seconds ?? 'no'} s, ${message.result}`);
    }
    if (message.type === 'skipped' && share.sets.includes(message.set)) share.skipped.push(message.set);
    if (message.type !== 'file') return;
    // Only names that a job can bring, as they become paths here.
    const [, kind, name] = /^(?:(records|readings|printed|viewer)\/)?([\w-]+(?:\.json|\.json\.gz|\.txt))$/.exec(message.name) ?? [];
    if (!name) return;
    let data: Buffer = Buffer.from(message.data, 'base64');
    if (kind === 'viewer') {
      // Marked, so that it is never taken for a record of this machine.
      data = Buffer.from(`${JSON.stringify({ madeOn: `${machine.name}: its verdicts count, its frame figures are that machine's`, ...JSON.parse(data.toString('utf-8')) }, null, 2)}\n`);
      share.viewer.set(name.replace('.json', ''), data.toString('utf-8'));
      say(`${machine.name}: ${name.replace('.json', '')} is back`);
    }
    const file = join(folder, kind ?? '', name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, data);
    if (kind === 'records' && share.sets.includes(name.replace('.json', ''))) {
      const set = name.replace('.json', '');
      if (verdicts(data.toString('utf-8'))) share.records.set(set, data.toString('utf-8'));
      say(`${machine.name}: ${set} is back`);
    }
    if (kind === 'printed') share.printed.set(name.replace('.txt', ''), data.toString('utf-8'));
    if (name === 'tests.json') share.tests = summaryOf(data.toString('utf-8'));
  });
  share.seconds = result.seconds;
  share.took = result.took;
  // A check that ends with an error code only because a function differs alone has done all its sets.
  const whole = differAlone(share.alone) && share.sets.every((set) => share.records.has(set) || share.skipped.includes(set));
  if (result.problem) share.problem = result.problem;
  else if (result.code !== 0 && !whole && !share.tests?.failures.length) share.problem = `its command ended with code ${result.code}: ${log.slice(-3).join(' / ')}`;
  say(`${machine.name}: done in ${result.seconds} s${share.problem ? `; ${share.problem}` : ''}`);
  return share;
}

export async function runFunctions(o: { checkout: string; commit: string; sets: Work[]; here: Machine; machines: Machine[]; out: string; readings: string; minutes: number; skip?: boolean; limit?: number; wholeWay?: boolean; say: Say }): Promise<FunctionsOutcome> {
  const { checkout, here, out, say } = o;
  // Read before this machine's own share writes over them.
  const stored = new Map(o.sets.map(({ name }) => [name, verdicts(readFileSync(join(checkout, setFile(name)), 'utf-8')) ?? []]));
  const jobFor = (machine: Machine, sets: string[], skip?: boolean): Job => ({ commit: o.commit, kind: 'functions', sets, processes: machine.processes, minutes: o.minutes, ...(o.limit ? { limit: o.limit } : {}), ...(skip ? { skip: true } : {}), ...(o.wholeWay ? { ways: [{ KINEBRICK_WHOLE_WAY: '1' }] } : {}) });

  const split = splitSets(o.sets, o.machines);
  split.forEach((sets, i) => sets.length && say(`${o.machines[i].name}: ${sets.length} sets: ${sets.join(' ')}`));
  const shares = await Promise.all(split.flatMap((sets, i) => (sets.length ? [runShare(o.machines[i], jobFor(o.machines[i], sets, o.skip), out, say)] : [])));

  const outcome: FunctionsOutcome = { shares, takenBack: [], differences: [], again: null, confirmed: 0, otherChip: 0, missing: [] };
  const again = new Set<string>();
  let storedHere = false;
  for (const share of shares) {
    const { machine } = share;
    if (machine === here) continue;
    const back = share.sets.filter((set) => !share.records.has(set) && !share.skipped.includes(set));
    if (back.length) {
      outcome.takenBack.push({ machine: machine.name, sets: back, why: share.problem ?? 'no whole record came back' });
      for (const set of back) again.add(set);
    }
    if (machine.chip === here.chip) {
      for (const [set, text] of share.records) {
        writeFileSync(join(checkout, setFile(set)), text);
        storedHere = true;
      }
      const from = join(out, machine.name, 'readings');
      mkdirSync(from, { recursive: true });
      mkdirSync(o.readings, { recursive: true });
      for (const file of readdirSync(from)) writeFileSync(join(o.readings, file), readFileSync(join(from, file)));
      continue;
    }
    for (const [set, text] of share.records) {
      const [was, there] = [stored.get(set)!, verdicts(text)!];
      for (let i = 0; i < Math.max(was.length, there.length); i++) {
        outcome.otherChip++;
        if (was[i] === there[i]) outcome.confirmed++;
        else {
          outcome.differences.push({ set, number: i + 1, stored: was[i] ?? 'not there', there: there[i] ?? 'not there', machine: machine.name });
          again.add(set);
        }
      }
    }
  }
  if (again.size) {
    say(`here: ${again.size} sets to run again: ${[...again].join(' ')}`);
    const machine = { ...here, name: 'here-again' };
    outcome.again = await runShare(machine, jobFor(machine, [...again]), out, say);
    for (const d of outcome.differences) {
      const text = outcome.again.records.get(d.set);
      if (text) d.here = verdicts(text)![d.number - 1] ?? 'not there';
    }
  } else if (storedHere) {
    // The mechanism pages quote each function's result: the check writes them at its end, but not of the
    // records that came from a runner.
    writePages(checkout);
  }
  const all = outcome.again ? [...shares, outcome.again] : shares;
  outcome.missing = o.sets.map((s) => s.name).filter((set) => !all.some((s) => s.records.has(set) || s.skipped.includes(set)));
  return outcome;
}

const minutesOf = (seconds: number) => (seconds < 120 ? `${seconds} s` : `${Math.round(seconds / 60)} min`);

const aloneOf = (o: FunctionsOutcome) => [...o.shares, ...(o.again ? [o.again] : [])].flatMap((s) => s.alone);

export function functionsReport(o: FunctionsOutcome, here: Machine): string {
  const lines = ['| Machine | Chip | Sets | Records back | Left out by --skip | Time |', '| --- | --- | --- | --- | --- | --- |'];
  for (const s of [...o.shares, ...(o.again ? [o.again] : [])]) lines.push(`| ${s.machine.name} | ${s.machine.chip}${s.machine.chip === here.chip ? '' : ' (verdicts only)'} | ${s.sets.length} | ${s.records.size} | ${s.skipped.length} | ${minutesOf(s.seconds)} |`);
  for (const t of o.takenBack) lines.push('', `**Taken back from ${t.machine} and run here:** ${t.sets.join(', ')}. Why: ${t.why}.`);
  if (o.otherChip) {
    lines.push('', `From another chip, so for their verdicts only (their records are not stored): ${o.otherChip} functions, ${o.confirmed} with the stored verdict, ${o.differences.length} with another.`);
    if (o.differences.length) lines.push('', '| Set | Function | Stored | There | Here, run again | |', '| --- | --- | --- | --- | --- | --- |');
    for (const d of o.differences) lines.push(`| ${d.set} | ${d.number} | ${d.stored} | ${d.there} (${d.machine}) | ${d.here ?? 'no record'} | ${d.here === undefined ? '' : d.here === d.stored ? "only the other chip's digits" : 'this machine differs from the stored one too'} |`);
  }
  if (o.missing.length) lines.push('', `**No record at the end for ${o.missing.join(', ')}.**`);
  lines.push('', aloneReport(aloneOf(o)));
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// The tests

// A test file named from the checkout, whatever folder that is there.
const fileName = (path: string) => path.replaceAll('\\', '/').replace(/^.*\/(?=tests\/)/, '');

// The summary that vitest's json reporter writes.
export function summaryOf(text: string): TestSummary {
  const all: { testResults: { name: string; status: string; assertionResults: { fullName: string; status: string }[] }[] } = JSON.parse(text);
  const summary: TestSummary = { passed: 0, failed: 0, skipped: 0, failures: [] };
  for (const file of all.testResults) {
    const failed: string[] = [];
    for (const test of file.assertionResults) {
      if (test.status === 'passed') summary.passed++;
      else if (test.status === 'failed') failed.push(test.fullName);
      else summary.skipped++;
    }
    summary.failed += failed.length;
    const name = fileName(file.name);
    // A file may fail without a test of it failing: where it can't be read at all.
    if (failed.length || file.status === 'failed') summary.failures.push({ file: name, tests: failed });
  }
  return summary;
}

export interface TestsOutcome {
  shares: { shard: string | null; share: Share }[];
  takenBack: { machine: string; shard: string | null; why: string; again: Share }[];
  again: Share | null; // the files that failed on another chip, run again here
}

export async function runTests(o: { commit: string; shard: string | null; here: Machine; machines: Machine[]; out: string; minutes: number; say: Say }): Promise<TestsOutcome> {
  const { here, out, say } = o;
  const jobFor = (machine: Machine, shard: string | null, files?: string[]): Job => ({ commit: o.commit, kind: 'tests', processes: machine.processes, minutes: o.minutes, ...(shard ? { shard } : {}), ...(files ? { files } : {}) });
  const machines = o.shard ? o.machines.slice(0, 1) : o.machines;
  const shardOf = (i: number) => o.shard ?? (machines.length > 1 ? `${i + 1}/${machines.length}` : null);
  const shares = await Promise.all(machines.map(async (machine, i) => ({ shard: shardOf(i), share: await runShare(machine, jobFor(machine, shardOf(i)), out, say) })));
  const outcome: TestsOutcome = { shares, takenBack: [], again: null };
  // One after the other, as each takes much memory.
  const files: string[] = [];
  for (const { shard, share } of shares) {
    if (share.machine === here) continue;
    if (share.tests && !share.problem) {
      if (share.machine.chip !== here.chip) files.push(...share.tests.failures.map((f) => f.file));
      continue;
    }
    say(`here: the tests${shard ? `, share ${shard},` : ''} taken back from ${share.machine.name}`);
    const again = await runShare({ ...here, name: `here-for-${share.machine.name}` }, jobFor(here, shard), out, say);
    outcome.takenBack.push({ machine: share.machine.name, shard, why: share.problem ?? 'no summary came back', again });
  }
  if (files.length) {
    say(`here: ${files.length} test files that failed on another chip, run again: ${files.join(' ')}`);
    outcome.again = await runShare({ ...here, name: 'here-again' }, jobFor(here, null, files), out, say);
  }
  return outcome;
}

// The tests that fail on this machine's kind of chip, and so count as failures.
export function realFailures(o: TestsOutcome, here: Machine): string[] {
  const counted = [...o.shares.map((s) => s.share).filter((s) => s.machine.chip === here.chip && !o.takenBack.some((t) => t.machine === s.machine.name)), ...o.takenBack.map((t) => t.again), ...(o.again ? [o.again] : [])];
  return counted.flatMap((s) => (s.tests ? s.tests.failures.map((f) => `${f.file}: ${f.tests.join('; ') || 'the file as a whole'}`) : [`${s.machine.name}: ${s.problem ?? 'no summary of the tests'}`]));
}

export function testsReport(o: TestsOutcome, here: Machine): string {
  const lines = ['| Machine | Chip | Share | Passed | Failed | Skipped | Time |', '| --- | --- | --- | --- | --- | --- | --- |'];
  const row = (share: Share, what: string) => lines.push(`| ${share.machine.name} | ${share.machine.chip} | ${what} | ${share.tests ? `${share.tests.passed} | ${share.tests.failed} | ${share.tests.skipped}` : ' | | '} | ${minutesOf(share.seconds)} |`);
  for (const { shard, share } of o.shares) row(share, shard ?? 'all');
  for (const t of o.takenBack) row(t.again, t.shard ?? 'all');
  if (o.again) row(o.again, 'files that failed on another chip');
  for (const t of o.takenBack) lines.push('', `**Taken back from ${t.machine} and run here:** ${t.shard ? `share ${t.shard}` : 'all the tests'}. Why: ${t.why}.`);
  const elsewhere = o.shares.map((s) => s.share).filter((s) => s.machine.chip !== here.chip && !s.problem && s.tests?.failures.length);
  if (elsewhere.length) lines.push('', 'Failed on another chip:', '');
  for (const s of elsewhere) {
    for (const f of s.tests!.failures) {
      const here = o.again?.tests?.failures.find((g) => g.file === f.file);
      lines.push(`- ${f.file} (${s.machine.name}): ${f.tests.join('; ') || 'the file as a whole'}. Here, run again: ${!o.again?.tests ? 'no result' : here ? `fails too: ${here.tests.join('; ') || 'the file as a whole'}` : "passes, so only the other chip's digits"}.`);
    }
  }
  const failures = realFailures(o, here);
  lines.push('', failures.length ? `**Failing on this machine's kind of chip:**\n\n${failures.map((f) => `- ${f}`).join('\n')}` : "No test fails on this machine's kind of chip.");
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// The proof of a branch: all sets at its commit on one runner, and nothing here

// The commit that a branch's name, as it stands on GitHub, or a commit's id stands for.
export function commitOf(checkout: string, name: string): string {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: checkout, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  if (!/^[\w][\w./-]*$/.test(name)) throw new Error(`"${name}" is no branch or commit`);
  const id = /^[0-9a-f]{7,40}$/.test(name);
  if (!id) git('fetch', '-q', 'origin');
  for (const ref of id ? [name] : [`refs/remotes/origin/${name}`, `refs/heads/${name}`]) {
    try {
      return git('rev-parse', '--verify', '--quiet', `${ref}^{commit}`);
    } catch {
      // Not that one.
    }
  }
  throw new Error(`"${name}" is no branch on GitHub or here, and no commit`);
}

interface Proof {
  text: string;
  toLookAt: boolean; // something differs, or a set has no record
}

// Compares the records kept of a commit. `sets` are the names asked for, or none for all.
export function proofOf(o: { checkout: string; commit: string; sets: string[]; runner: string; chip: string; kept: string; out: string; base?: string }): Proof {
  const { checkout, commit } = o;
  const folder = join(o.kept, o.runner);
  const stored = storedAt(checkout, commit, o.sets);
  const made = keptAt(folder, commit, stored.keys());
  const missing = [...stored.keys()].filter((set) => !made.has(set));
  const base = o.base ?? baseOf(checkout, folder, commit, [...made.keys()]);
  const againstStored = compare(stored, made);
  let againstBase: { commit: string; comparison: Comparison; changed: ReturnType<typeof figures> } | null = null;
  if (base) {
    const before = keptAt(folder, base, made.keys());
    againstBase = { commit: base, comparison: compare(before, made), changed: figures(before, made) };
    writeFileSync(join(o.out, 'figures.txt'), figureList(againstBase.changed));
  }
  // Which files and settings the records were made with, as checkBranch wrote it beside them.
  const madeWith = (c: string) => (existsSync(join(folder, c, 'libraries.txt')) ? readFileSync(join(folder, c, 'libraries.txt'), 'utf-8').trim() : null);
  const libraries = madeWith(commit);
  let text = `Made on ${o.runner} with ${libraries ?? 'files of ldraw/ and omr/ that were not noted'}.\n\n`;
  if (base && madeWith(base) !== libraries) text += `**The records of ${base.slice(0, 9)} were made with ${madeWith(base) ?? 'files that were not noted'}: a difference from them can come from that.**\n\n`;
  text += comparisonReport({ stored: againstStored, base: againstBase, runner: o.runner, sameChip: o.chip === process.arch });
  if (base) text += `\n\nEvery figure that moved: ${join(o.out, 'figures.txt')}`;
  if (missing.length) text += `\n\n**No whole record of ${missing.length} sets: ${missing.join(', ')}.**`;
  // What the check said beside its records, as checkBranch wrote it with them.
  const said = join(folder, commit, 'alone.txt');
  const alone = existsSync(said) ? readFileSync(said, 'utf-8').trimEnd().split('\n') : [];
  text += `\n\n${aloneReport(alone)}`;
  return { text: `${text}\n\nThe records: ${join(folder, commit)}`, toLookAt: missing.length > 0 || differAlone(alone) || toLookAt(againstStored) || (!!againstBase && toLookAt(againstBase.comparison)) };
}

export async function checkBranch(o: { checkout: string; commit: string; sets: string[]; machine: Machine; libraries: Libraries; kept: string; out: string; minutes: number; limit?: number; base?: string; settings?: Record<string, string>; replace?: boolean; say: Say }): Promise<Proof> {
  const { checkout, commit, machine, out } = o;
  const folder = join(o.kept, machine.name, commit);
  // Other branches are compared with these records, and a setting can change results.
  if (o.settings && !o.replace && existsSync(folder)) throw new Error(`${machine.name}'s records of ${commit.slice(0, 9)} are kept already, and a check with a setting would take their place: say --replace if it may (${folder})`);
  const seconds = (file: { generated?: object }) => (file.generated as { seconds?: number } | undefined)?.seconds ?? 60;
  const stored = storedAt(checkout, commit, o.sets);
  // The slowest set first, so that none is left alone at the end.
  const sets = [...stored].sort((a, b) => seconds(b[1]) - seconds(a[1])).map(([set]) => set);
  o.say(`${machine.name}: ${sets.length} sets at ${commit.slice(0, 9)}`);
  const share = await runShare(machine, { commit, kind: 'functions', sets, processes: machine.processes, watch: true, minutes: o.minutes, ...(o.limit ? { limit: o.limit } : {}), ...(o.settings ? { ways: [o.settings] } : {}) }, out, o.say);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'libraries.txt'), `parts library ${o.libraries.ldraw}, model files ${o.libraries.omr}${o.settings ? `, settings ${Object.entries(o.settings).map((s) => s.join('=')).join(',')}` : ''}\n`);
  for (const [set, text] of share.records) writeFileSync(join(folder, `${set}.json`), text);
  rmSync(join(folder, 'alone.txt'), { force: true });
  if (share.alone.length) writeFileSync(join(folder, 'alone.txt'), share.alone.map((line) => `${line}\n`).join(''));
  const proof = proofOf({ ...o, runner: machine.name, chip: machine.chip });
  const head = `${share.records.size} of ${sets.length} sets in ${minutesOf(share.seconds)}${share.took ? `, ${share.took.peakMb} MB at the most` : ''}.${share.problem ? `\n\n**${machine.name} did not finish: ${share.problem}.**` : ''}`;
  return { text: `${head}\n\n${proof.text}`, toLookAt: proof.toLookAt || !!share.problem };
}

// How each test came out, by its file and name, from the summary that vitest writes.
function testsBy(text: string): Map<string, string> {
  const all: { testResults: { name: string; assertionResults: { fullName: string; status: string }[] }[] } = JSON.parse(text);
  return new Map(all.testResults.flatMap((file) => file.assertionResults.map((test) => [`${fileName(file.name)}: ${test.fullName}`, test.status === 'passed' || test.status === 'failed' ? test.status : 'skipped'] as const)));
}

// The tests without the models against those with them, at the same commit. `names` is a list of every test that ran
// with the models only.
export function againstModels(bare: string, whole: string): { text: string; names: string } {
  const [without, withThem] = [testsBy(bare), testsBy(whole)];
  const those = (of: Map<string, string>, is: string) => [...of].filter(([, how]) => how === is).map(([name]) => name);
  const ran = [...withThem].filter(([name, how]) => how !== 'skipped' && (without.get(name) ?? 'skipped') === 'skipped').map(([name]) => name);
  const files = new Set(ran.map((name) => name.slice(0, name.indexOf(': '))));
  const count = (of: Map<string, string>) => `${those(of, 'passed').length} passed, ${those(of, 'failed').length} failed, ${those(of, 'skipped').length} skipped`;
  const both = those(withThem, 'skipped');
  const failing = those(without, 'failed').filter((name) => withThem.get(name) === 'failed');
  const lines = [`With the models, at the same commit: ${count(withThem)}. ${ran.length} of those that ran there, in ${files.size} ${files.size === 1 ? 'file' : 'files'}, did not run without the models; each is named in skipped.txt.`];
  if (both.length) lines.push('', 'Skipped with the models too:', '', ...both.map((name) => `- ${name}`));
  if (failing.length) lines.push('', 'Failing with the models too:', '', ...failing.map((name) => `- ${name}`));
  return { text: lines.join('\n'), names: ran.map((name) => `${name}\n`).join('') };
}

// All the tests at a commit on one runner. A file that fails is not run again here. A whole run with the models is
// kept (`kept`/<runner>/<commit>.json), for one without them to be compared with.
export async function testBranch(o: { commit: string; machine: Machine; shard: string | null; bare?: boolean; kept: string; out: string; minutes: number; say: Say }): Promise<Proof> {
  const share = await runShare(o.machine, { commit: o.commit, kind: o.bare ? 'bare-tests' : 'tests', processes: o.machine.processes, minutes: o.minutes, ...(o.shard ? { shard: o.shard } : {}) }, o.out, o.say);
  const t = share.tests;
  if (!t) return { text: `**No summary of the tests came back: ${share.problem ?? 'the runner did not say why'}.**`, toLookAt: true };
  const lines = [`${o.bare ? 'Without the parts library and the models: ' : ''}${t.passed} tests passed, ${t.failed} failed, ${t.skipped} skipped, in ${minutesOf(share.seconds)}.`];
  if (share.problem) lines.push('', `**${share.problem}**`);
  if (t.failures.length) lines.push('', ...t.failures.map((f) => `- ${f.file}: ${f.tests.join('; ') || 'the file as a whole'}`), '', "Not run again here. On another chip than this machine's a test can fail for its digits alone.");
  const whole = join(o.kept, o.machine.name, `${o.commit}.json`);
  const found = join(o.out, o.machine.name, 'tests.json');
  if (!o.bare && !o.shard && !share.problem) {
    mkdirSync(dirname(whole), { recursive: true });
    writeFileSync(whole, readFileSync(found));
  }
  if (o.bare && existsSync(whole)) {
    const { text, names } = againstModels(readFileSync(found, 'utf-8'), readFileSync(whole, 'utf-8'));
    writeFileSync(join(o.out, 'skipped.txt'), names);
    lines.push('', text);
  } else if (o.bare) lines.push('', `Not compared with the tests with the models: ${o.machine.name} has no whole run of them at this commit. Run them first (the same command without --without-models), then this again.`);
  return { text: lines.join('\n'), toLookAt: t.failures.length > 0 || !!share.problem };
}

// ---------------------------------------------------------------------------
// Single functions, timed

// "42115-1:2" is the set's function 2.
export function timedOf(words: string[]): { set: string; number: number }[] {
  return words.map((word) => {
    const [, set, number] = /^(\w+-\w+):([1-9]\d*)$/.exec(word) ?? [];
    if (!set) throw new Error(`"${word}" is no function: name it by its set and number, such as 42115-1:2`);
    return { set, number: Number(number) };
  });
}

// "KINEBRICK_A=0,KINEBRICK_B=0"
export function settingsOf(words: string): Record<string, string> {
  return Object.fromEntries(words.split(',').map((word) => {
    const [, name, value] = /^(KINEBRICK_[A-Z_]+)=([\w.-]*)$/.exec(word) ?? [];
    if (!name) throw new Error(`"${word}" is no setting such as KINEBRICK_NEST_NULLS=0`);
    return [name, value];
  }));
}

export async function timeFunctions(o: { commit: string; machine: Machine; timed: { set: string; number: number }[]; ways: Record<string, string>[]; rounds: number; wait: number; out: string; minutes: number; say: Say }): Promise<Proof> {
  const { timed, ways, rounds } = o;
  const share = await runShare(o.machine, { commit: o.commit, kind: 'times', timed, ways, rounds, wait: o.wait, processes: 1, minutes: o.minutes }, o.out, o.say);
  const names = ways.map((way) => Object.entries(way).map(([name, value]) => `${name}=${value}`).join(' ') || 'As it is');
  const at = (set: string, number: number, way: number) => share.times.filter((t) => t.set === set && t.number === number && t.way === way);
  const lines = [`| Set | Function | ${names.join(' | ')} | Result |`, `| --- | --- |${' --- |'.repeat(ways.length + 1)}`];
  for (const { set, number } of timed) {
    const each = ways.map((_, way) => at(set, number, way));
    lines.push(`| ${set} | ${number} | ${each.map((times) => times.map((t) => (t.seconds === null ? 'none' : `${t.seconds} s`)).join(', ') || 'none').join(' | ')} | ${[...new Set(each.flat().map((t) => t.result))].join(', ')} |`);
  }
  const sum = (way: number) => Math.round(share.times.filter((t) => t.way === way).reduce((all, t) => all + (t.seconds ?? 0), 0) * 10) / 10;
  lines.push(`| All together | | ${ways.map((_, way) => `${sum(way)} s`).join(' | ')} | |`);
  const whole = share.times.length === timed.length * ways.length * rounds && share.times.every((t) => t.seconds !== null);
  lines.push('', `Seconds as the check gives them for the function alone, without loading the model${rounds > 1 ? `; ${rounds} rounds, one after the other` : ''}. One process at a time on ${o.machine.name} (${o.machine.chip}).`);
  if (share.problem || !whole) lines.push('', `**Not whole: ${share.problem ?? 'some have no time'}.**`);
  return { text: lines.join('\n'), toLookAt: !!share.problem || !whole };
}

// ---------------------------------------------------------------------------
// A script for each set

export async function runForSets(o: { commit: string; script: string; sets: string[]; settings?: Record<string, string>; machine: Machine; processes: number; out: string; minutes: number; say: Say }): Promise<Proof> {
  const { script, sets, processes, machine } = o;
  const share = await runShare(machine, { commit: o.commit, kind: 'script', script, sets, processes, minutes: o.minutes, ...(o.settings ? { ways: [o.settings] } : {}) }, o.out, o.say);
  const missing = sets.filter((set) => !share.printed.has(set));
  const file = join(o.out, 'printed.txt');
  writeFileSync(file, sets.map((set) => share.printed.get(set) ?? '').join(''));
  const text = `${script}, once for each set, ${processes} at a time on ${machine.name}: ${share.printed.size} of ${sets.length} sets in ${minutesOf(share.seconds)}.\n\nWhat it printed, set by set: ${file}`;
  if (!missing.length) return { text, toLookAt: false };
  return { text: `${text}\n\n**It did not end well for ${missing.length} sets: ${missing.join(', ')}.** What they said is in ${join(o.out, machine.name, 'log.txt')}.`, toLookAt: true };
}

// ---------------------------------------------------------------------------
// The viewer's runs

interface ViewerRun {
  checkout: string;
  commit: string;
  stage: string;
  sets: string[];
  kept: string; // the runners' records: <kept>/<machine>/<commit>/<stage>
  base?: string; // the gate before, whose frames a runner's are held against
  audit: number;
  slow: Slow; // which slow rows this machine plays (see viewer.ts)
  out: string;
}

// Writes a list of rows for the main machine into the run's folder, and gives the command that plays them.
function listFor(o: ViewerRun, name: string, rows: Here[]): string {
  const functions = new Map([...storedAt(o.checkout, o.commit, o.sets)].map(([set, file]) => [set, file.curated!.functions!.length]));
  const only = join(o.out, `here-${name}.json`);
  writeFileSync(only, JSON.stringify(onlyList(rows, functions)));
  return commandHere(o.stage, rows, only, join(o.out, `here-${name}`));
}

// A base of which no runner has a record would look like a base with new runners only, and no fall would be told.
function checkBase(o: ViewerRun) {
  if (!o.base) return;
  const has = (machine: string, commit: string) => existsSync(join(o.kept, machine, commit, o.stage)) && readdirSync(join(o.kept, machine, commit, o.stage)).some((name) => name.endsWith('.json'));
  const machines = existsSync(o.kept) ? readdirSync(o.kept, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name) : [];
  if (machines.some((machine) => has(machine, o.base!))) return;
  const those = new Set(machines.flatMap((machine) => readdirSync(join(o.kept, machine)).filter((commit) => has(machine, commit)).map((commit) => commit.slice(0, 9))));
  throw new Error(`--base ${o.base.slice(0, 9)}: no runner keeps a record of its ${o.stage}, so there is nothing to hold the frames against. Kept of the ${o.stage}: ${[...those].sort().join(', ') || 'none'}`);
}

// What the main machine is to play after a run on the runners (see viewer.ts): the report, and the lists for it.
function shareOut(o: ViewerRun, found: { machine: string; records: ViewerRecords }[], nothing: string[]): Proof {
  const { checkout, commit, stage, out } = o;
  const sets = [...storedAt(checkout, commit, o.sets).keys()];
  const stored = storedRecords(checkout, commit, STAGES[stage].records);
  const first = knownHere(stage, sets, stored, o.slow);
  const withBefore = found.map((f) => ({ ...f, before: o.base ? keptRecords(join(o.kept, f.machine, o.base, stage)) : null }));
  const compared = compareRecords({ stage, sets, stored, nothing, first, audit: o.audit, slow: o.slow, found: withBefore });
  const speeds = stage === 'play' && o.base ? speedsOf(withBefore) : null;
  if (speeds) writeFileSync(join(out, 'speeds.md'), speeds.table);
  // The machines whose records of each set these are: another may keep an older one of the same commit.
  const machines: Record<string, string[]> = {};
  for (const { machine, records } of found) for (const set of records.keys()) (machines[set] ??= []).push(machine);
  // Of a run that is a report only, the runners' own records are taken (see takeReport): where each lies.
  const files = REPORT_ONLY.includes(stage) ? Object.fromEntries(Object.entries(machines).map(([set, those]) => [set, those.map((machine) => join(o.kept, machine, commit, stage, `${set}.json`))])) : undefined;
  writeFileSync(join(out, 'here.json'), JSON.stringify({ commit, stage, sets, kept: o.kept, machines, first, then: compared.then, missing: compared.missing, files }, null, 2));
  const commands = { first: files ? '' : listFor(o, 'first', first), then: files ? '' : listFor(o, 'then', compared.then), take: `npx tsx scripts/runner/dispatch.ts take "${out}"` };
  const base = o.base ? `The frames are held against each runner's own at ${o.base.slice(0, 9)}.` : `The runners' frames are only kept: with --base <the gate before> they are held against their own there.${BY_ROW.includes(stage) ? ` Rows that had under 20 frames a second there and are not stored so: ${compared.slowUncompared}. They are not played here for it.` : ''}`;
  return { text: `${viewerReport(stage, compared, first, commands)}${files ? '' : `\n\n${base}`}${speeds ? `\n\n${speeds.lines.join('\n')}` : ''}`, toLookAt: compared.differ.length + compared.fresh.length + compared.missing.length + compared.unmeasured.length + compared.slowFirst.length > 0 };
}

// Beside a runner's kept records: the sets in which the run had nothing to play. It is there also where there are none, so that
// share can tell a set with nothing to play from one that got lost; runs from before 2 January 2027 have none.
const NOTHING = 'nothing.txt';
const nothingIn = (folder: string): string[] => (existsSync(join(folder, NOTHING)) ? readFileSync(join(folder, NOTHING), 'utf-8').split('\n').filter(Boolean) : []);

// One of the viewer's runs at a commit, its sets split over the machines. With a base, a set goes to the machine that
// played it then, so that its frames have something to be held against.
export async function runInViewer(o: ViewerRun & { machines: Machine[]; limit?: number; minutes: number; say: Say }): Promise<Proof> {
  const { checkout, commit, stage, machines, out, say } = o;
  checkBase(o);
  const all = [...storedAt(checkout, commit, o.sets).keys()];
  const older = olderRecordsAt(checkout, commit, stage, all);
  if (older) say(older); // at once: the run can still be stopped
  const stored = storedRecords(checkout, commit, STAGES[stage].records);
  // The rows known beforehand need not wait for the runners: this machine can start on them at once.
  const first = knownHere(stage, all, stored, o.slow);
  if (first.length) say(`this machine can play ${first.length} rows meanwhile, which it plays whatever the runners find:\n${listFor(o, 'first', first)}`);
  // A set takes about as long, against the others, as its last sweep did.
  const swept = stage === 'sweep' ? stored : storedRecords(checkout, commit, STAGES.sweep.records);
  const before = machines.map((m) => (o.base ? keptRecords(join(o.kept, m.name, o.base, stage)) : new Map()));
  const machineOf = new Map(all.map((set) => [set, before.findIndex((records) => records.has(set))]));
  const rest = splitSets(all.filter((set) => machineOf.get(set) === -1).map((name) => ({ name, seconds: swept.get(name)?.seconds ?? 60 })), machines);
  const split = machines.map((_, i) => [...all.filter((set) => machineOf.get(set) === i), ...rest[i]].sort((a, b) => (swept.get(b)?.seconds ?? 60) - (swept.get(a)?.seconds ?? 60)));
  split.forEach((sets, i) => sets.length && say(`${machines[i].name}: ${stage} of ${sets.length} sets, ${machines[i].processes} pages at once`));
  const shares = await Promise.all(split.flatMap((sets, i) => (sets.length ? [runShare(machines[i], { commit, kind: 'viewer', stage, sets, processes: machines[i].processes, minutes: o.minutes, ...(o.limit ? { limit: o.limit } : {}) }, out, say)] : [])));
  for (const { machine, viewer, skipped } of shares) {
    const folder = join(o.kept, machine.name, commit, stage);
    mkdirSync(folder, { recursive: true });
    for (const [set, text] of viewer) writeFileSync(join(folder, `${set}.json`), text);
    const none = nothingIn(folder).filter((set) => !viewer.has(set));
    writeFileSync(join(folder, NOTHING), [...new Set([...none, ...skipped])].sort().map((set) => `${set}\n`).join(''));
  }
  const lines = ['| Machine | Pages at once | Records back | Nothing to do | Time |', '| --- | --- | --- | --- | --- |'];
  for (const s of shares) lines.push(`| ${s.machine.name} | ${s.machine.processes} | ${s.viewer.size} | ${s.skipped.length} | ${minutesOf(s.seconds)} |`);
  for (const s of shares) if (s.problem) lines.push('', `**${s.machine.name}: ${s.problem.replace(/\.$/, '')}.**`);
  const found = shares.map((s) => ({ machine: s.machine.name, records: new Map([...s.viewer].map(([set, text]) => [set, JSON.parse(text)])) }));
  const proof = shareOut(o, found, shares.flatMap((s) => s.skipped));
  return { text: `${older ? `${older}\n\n` : ''}${lines.join('\n')}\n\n${proof.text}`, toLookAt: !!older || proof.toLookAt || shares.some((s) => !!s.problem) };
}

// The same report from the records kept, without a run: with another base, or a wider audit.
export function shareAgain(o: ViewerRun, runners: string[]): Proof {
  checkBase(o);
  const sets = [...storedAt(o.checkout, o.commit, o.sets).keys()];
  const found = runners.map((machine) => ({ machine, records: new Map([...keptRecords(join(o.kept, machine, o.commit, o.stage))].filter(([set]) => sets.includes(set))) })).filter((f) => f.records.size);
  if (!found.length) throw new Error(`no runner's ${o.stage} is kept of ${o.commit.slice(0, 9)}`);
  const stored = storedRecords(o.checkout, o.commit, STAGES[o.stage].records);
  // Which sets had nothing to do, as the runners said. Where one of them kept no such list, a set without any record may have got lost
  // or have had nothing to play: it is named, and is none of the run's sets, so that take does not hold it against this commit.
  const folders = runners.map((machine) => join(o.kept, machine, o.commit, o.stage)).filter((folder) => existsSync(folder));
  const nothing = new Set(folders.flatMap(nothingIn));
  const back = (set: string) => found.some((f) => f.records.has(set));
  const unknown = folders.every((folder) => existsSync(join(folder, NOTHING))) ? [] : sets.filter((set) => !back(set) && !nothing.has(set) && !stored.has(set));
  const older = olderRecordsAt(o.checkout, o.commit, o.stage, sets);
  const proof = shareOut({ ...o, sets: sets.filter((set) => !unknown.includes(set)) }, found, [...nothing].filter((set) => !back(set)));
  const words = unknown.length ? `\n\n**No record there and none stored, for ${unknown.length} sets:** ${unknown.join(', ')}. This run kept no list of the sets with nothing to play, so they may have got lost: play them again.` : '';
  return { text: `${older ? `${older}\n\n` : ''}${proof.text}${words}`, toLookAt: !!older || unknown.length > 0 || proof.toLookAt };
}

// Puts what this machine played of a shared run into data/ (see take in viewer.ts). `run` is the run's folder.
function takeRun(checkout: string, run: string): Proof {
  const { commit, stage, sets, kept, machines, first, then, missing, files }: { commit: string; stage: string; sets?: string[]; kept?: string; machines?: Record<string, string | string[]>; first: Here[]; then: Here[]; missing?: string[]; files?: Record<string, string | string[]> } = JSON.parse(readFileSync(join(run, 'here.json'), 'utf-8'));
  if (files) return takeReport({ checkout, commit, stage, sets: sets ?? [], missing: missing ?? [], files });
  // What the runners' pages showed, from their records as they are kept: of each set those that this run was held against.
  const there = kept && machines
    ? [...new Set(Object.values(machines).flat())].map((machine) => ({ machine, records: new Map([...keptRecords(join(kept, machine, commit, stage))].filter(([set]) => [machines[set]].flat().includes(machine))) }))
    : undefined;
  const proof = take({ checkout, commit, sets, stage, there, stored: storedRecords(checkout, commit, STAGES[stage].records), lists: [{ rows: first, folder: join(run, 'here-first') }, { rows: then, folder: join(run, 'here-then') }] });
  if (!['sweep', 'play', 'pairs'].includes(stage)) return proof;
  if (there) {
    // A record that the run was held against, and that is no longer kept.
    const gone = Object.entries(machines!).flatMap(([set, those]) => [those].flat().filter((machine) => !there.find((t) => t.machine === machine)!.records.has(set)).map((machine) => `${set} on ${machine}`));
    return gone.length ? { text: `${proof.text}\n\n**No longer among the runners' records in ${kept}, so what their pages showed is not noted:** ${gone.join(', ')}.`, toLookAt: true } : proof;
  }
  return { text: `${proof.text}\n\n**What the runners' pages showed is not noted in data/viewer-seen.json:** this run is from before its here.json named the machines. Make its report again with share, and take that one.`, toLookAt: true };
}

// ---------------------------------------------------------------------------
// Bringing a runner up to date, also with a key that may start its script only

// Starts a request that takes lines, and gives a way to send them and to hear the runner's next message.
function talk(r: Runner, request: 'renew' | 'files') {
  const child = transportOf(r).start(request);
  let said = '';
  child.stderr!.on('data', (d) => (said = (said + d).slice(-2000)));
  child.stdin!.on('error', () => {}); // it went: hear() says so
  child.on('error', (err) => (said += err.message));
  let gone = false;
  const closed = once(child, 'close').catch(() => {}).then(() => (gone = true));
  const lines = createInterface({ input: child.stdout! })[Symbol.asyncIterator]();
  return {
    send: async (line: string) => {
      if (!gone && !child.stdin!.write(`${line}\n`)) await Promise.race([once(child.stdin!, 'drain').catch(() => {}), closed]);
    },
    hear: async () => {
      for (let next = await lines.next(); !next.done; next = await lines.next()) if (next.value.startsWith('{')) return JSON.parse(next.value);
      return { type: 'end', code: 1, problem: said.trim() || 'its connection ended' };
    },
    close: () => child.stdin!.end(),
  };
}

// Has a runner take its runner.ts out of a commit. Says what went wrong, or null.
export async function renewRunner(r: Runner, checkout: string, commit: string): Promise<string | null> {
  await transportOf(r).push(checkout, commit);
  const runner = talk(r, 'renew');
  await runner.send(commit);
  const end = await runner.hear();
  runner.close();
  return end.problem ?? null;
}

// Brings a runner's library files to this checkout's: sends those it lacks or has otherwise, and has it take away
// those that are not here.
export async function bringFiles(r: Runner, checkout: string): Promise<{ sent: number; dropped: number; libraries?: Libraries; problem: string | null }> {
  const here = libraryFiles(checkout);
  // An empty folder here would have the runner take away all it has.
  for (const folder of ['ldraw/', 'omr/']) if (!here.some((name) => name.startsWith(folder))) throw new Error(`this checkout has no files in ${folder}`);
  const runner = talk(r, 'files');
  const first = await runner.hear();
  if (first.type !== 'files') return { sent: 0, dropped: 0, problem: first.problem ?? 'it did not say which files it has' };
  const there = new Map<string, string>(first.files);
  let sent = 0;
  for (const name of here) {
    const data = readFileSync(join(checkout, name));
    if (there.get(name) !== digestOf(data)) {
      await runner.send(JSON.stringify({ put: name, data: data.toString('base64') }));
      sent++;
    }
    there.delete(name);
  }
  for (const name of there.keys()) await runner.send(JSON.stringify({ drop: name }));
  await runner.send('{"done":true}');
  const last = await runner.hear();
  const end = last.type === 'libraries' ? await runner.hear() : last;
  runner.close();
  return { sent, dropped: there.size, libraries: last.libraries, problem: end.problem ?? null };
}

// ---------------------------------------------------------------------------
// The knee: how many processes a machine should run at once

export interface Measured extends Took {
  processes: number;
}

// Two times no further apart than this are the same: the same sets at the same number of processes took times
// within 1% of each other.
const SAME_TIME = 1.02;
// Times are in tenths of a second, so below this many seconds they are too coarse to tell 2% apart: a run can
// even take 0.
const SHORTEST = 10;

// The smallest number of processes beyond which the same sets get no faster.
export function kneeOf(runs: Measured[]): number {
  const best = Math.min(...runs.map((r) => r.seconds));
  return Math.min(...runs.filter((r) => r.seconds <= best * SAME_TIME).map((r) => r.processes));
}

// Six numbers of processes from a quarter of a machine's threads to all of them.
export function stepsFor(threads: number): number[] {
  return [...new Set([1 / 4, 1 / 3, 1 / 2, 2 / 3, 5 / 6, 1].map((part) => Math.max(1, Math.round(threads * part))))];
}

// The sets to measure with: middling ones, so that no single set decides the time, and work enough to keep
// 20 processes busy for most of it.
export function setsToMeasure(sets: Work[]): string[] {
  const chosen: string[] = [];
  let work = 0;
  for (const set of sets.filter((s) => s.seconds >= 8 && s.seconds <= 20).sort((a, b) => b.seconds - a.seconds || (a.name < b.name ? -1 : 1))) {
    if (work > 420) break;
    chosen.push(set.name);
    work += set.seconds;
  }
  return chosen;
}

export async function measureKnee(o: { machine: Machine; commit: string; sets: string[]; at: number[]; out: string; minutes: number; say: Say }): Promise<Measured[]> {
  const at = [...o.at].sort((a, b) => a - b);
  const runs: Measured[] = [];
  // First once at the most, uncounted: the files are read from the disk then, and from memory afterwards.
  for (const [i, processes] of [at[at.length - 1], ...at].entries()) {
    o.say(`${o.machine.name}: ${o.sets.length} sets with ${processes} processes${i ? '' : ' (not counted)'}`);
    const name = `${o.machine.name}-${i ? processes : 'first'}`;
    const share = await runShare({ ...o.machine, name }, { commit: o.commit, kind: 'functions', sets: o.sets, processes, measured: 'being measured', watch: true, minutes: o.minutes }, o.out, () => {});
    if (share.problem || !share.took || share.records.size < o.sets.length) throw new Error(`the measure stopped at ${processes} processes: ${share.problem ?? `${share.records.size} of ${o.sets.length} records came back`}`);
    if (i) runs.push({ processes, ...share.took });
    if (i) o.say(`${o.machine.name}: ${processes} processes: ${share.took.seconds} s, ${share.took.peakMb} MB`);
  }
  return runs;
}

export function kneeReport(runs: Measured[], sets: number, date: string): string {
  const lines = ['| Processes | Time | Most memory together | Most at once |', '| --- | --- | --- | --- |'];
  for (const r of runs) lines.push(`| ${r.processes} | ${r.seconds} s | ${r.peakMb} MB | ${r.most} |`);
  // Fewer than asked at once: the memory limit held them back, and the time says nothing of the processes.
  const held = runs.filter((r) => r.most > 0 && r.most < r.processes);
  if (held.length) lines.push('', `**Never as many at once as asked with ${held.map((r) => r.processes).join(', ')} processes:** the memory limit may have held them back.`);
  const shortest = Math.min(...runs.map((r) => r.seconds));
  if (shortest < SHORTEST) return [...lines, '', `**No number is proposed:** the shortest run took ${shortest} s, and under ${SHORTEST} s the times are too short to compare. Measure with more sets.`].join('\n');
  const measured = `${date}, ${sets} sets: ${runs.map((r) => `${r.processes}: ${r.seconds} s, ${r.peakMb} MB`).join('; ')}`;
  const knee = kneeOf(runs);
  lines.push('', `Proposed: ${knee}, the smallest number beyond which the same sets get no faster (by more than 2%).${knee === Math.max(...runs.map((r) => r.processes)) ? ' It is the largest one tried: try larger ones too (--at).' : ''}`, '', '```json', `"processes": ${knee}, "measured": ${JSON.stringify(measured)}`, '```');
  return lines.join('\n');
}

// This machine for the measure. It has one memory pool, shared by all sessions: the whole of it is booked for
// as long as the measure takes, so that nothing else starts, and the check runs in a pool of its own, with
// the number of processes to try. Its records are thrown away: the sets' files are put back at the end.
export function hereToMeasure(checkout: string, sets: string[]): { machine: Machine; close: () => void } {
  const shared = new Pool(poolDir());
  const booked = shared.tryReserve(shared.budget, 'measuring how many processes this machine should run');
  if (!booked || shared.entries().size > 1) {
    if (booked) shared.release(booked);
    throw new Error("this machine's memory pool is in use: measure when nothing else runs");
  }
  const files = new Map(sets.map((set) => [join(checkout, setFile(set)), readFileSync(join(checkout, setFile(set)))]));
  const folder = mkdtempSync(join(tmpdir(), 'kinebrick-knee-'));
  const own = join(folder, 'check-pool');
  const close = () => {
    process.off('exit', close);
    for (const [file, text] of files) writeFileSync(file, text);
    rmSync(folder, { recursive: true, force: true });
    shared.release(booked);
  };
  process.once('exit', close);
  const machine: Machine = {
    ...hereMachine(checkout, 0, 0),
    run: async (job, onMessage) => {
      writeFileSync(limitsFile(own), JSON.stringify({ processes: job.processes, mb: shared.budget }));
      const began = Date.now();
      const running = runCommand(checkout, job, { ...process.env, KINEBRICK_POOL_DIR: own }, onMessage);
      const stop = () => running.stop();
      process.prependOnceListener('exit', stop);
      const code = await running.done;
      process.off('exit', stop);
      return { code, seconds: Math.round((Date.now() - began) / 1000), took: running.took() };
    },
  };
  return { machine, close };
}

// The mechanism pages quote the records, and each check writes them.
function writePages(checkout: string) {
  execFileSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/mechanisms.ts'], { cwd: checkout, stdio: 'inherit' });
}

// ---------------------------------------------------------------------------

// Every set with functions, with the seconds its last check took.
export function setsOf(checkout: string, named: string[]): Work[] {
  const work: Work[] = [];
  for (const file of readdirSync(join(checkout, 'data/sets')).filter((f) => f.endsWith('.json')).sort()) {
    const name = file.replace('.json', '');
    if (named.length && !named.includes(name)) continue;
    const { curated, generated }: SetRecord = JSON.parse(readFileSync(join(checkout, setFile(name)), 'utf-8'));
    if (curated.functions?.length) work.push({ name, seconds: generated?.seconds ?? 60 });
  }
  const unknown = named.filter((n) => !work.some((w) => w.name === n));
  if (unknown.length) throw new Error(`no set with functions is named ${unknown.join(', ')} (whole names, such as 855-1)`);
  return work;
}

async function main() {
  const [what, ...args] = process.argv.slice(2);
  const valued = ['--on', '--minutes', '--out', '--list', '--limit', '--shard', '--at', '--base', '--kept', '--with', '--rounds', '--wait', '--processes', '--audit', '--slow'];
  const value = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const named = args.filter((a, i) => !a.startsWith('--') && !valued.includes(args[i - 1]));
  const known = [...valued, '--all', '--skip', '--replace', '--without-models', '--whole-way'];
  const strange = args.find((a) => a.startsWith('--') && !known.includes(a));
  if (strange || !['status', 'functions', 'tests', 'check', 'compare', 'times', 'script', 'viewer', 'share', 'take', 'browser', 'renew', 'files', 'knee'].includes(what) || (['check', 'compare', 'take', 'browser'].includes(what) && !named.length) || (['times', 'script'].includes(what) && named.length < 2) || (['viewer', 'share'].includes(what) && !Object.hasOwn(STAGES, named[1] ?? '')) || (what === 'knee' && !/^[\w.-]+$/.test(value('--on') ?? '')) || (what === 'functions' && !named.length && !args.includes('--all'))) {
    console.error(`${strange ? `${strange} is not known. ` : ''}Usage: npx tsx scripts/runner/dispatch.ts status | functions <set …>|--all [--skip] [--limit n] [--whole-way] | tests [branch or commit [--without-models]] [--shard 1/3] | check <branch or commit> [set …] [--base commit] [--limit n] [--with KINEBRICK_A=1,… [--replace]] | compare <branch or commit> [set …] [--base commit] | times <branch or commit> <set:number …> [--with KINEBRICK_A=0,…] [--rounds n] [--wait minutes] | script <branch or commit> scripts/<name>.ts [set …] [--processes n] [--with KINEBRICK_A=1,…] | viewer <branch or commit> ${Object.keys(STAGES).join('|')} [set …] [--processes n] [--limit n] [--base commit] [--audit share] [--slow moved] | share <branch or commit> <run> [set …] [--base commit] [--audit share] [--slow moved] | take <folder of a run> | browser <branch or commit> | renew | files | knee --on <one machine> [--at 8,10,14], with [--on a,here] [--minutes n] [--out folder] [--list file]`);
    process.exit(2);
  }
  const bare = args.includes('--without-models');
  if (bare && (what !== 'tests' || !named.length || value('--shard'))) throw new Error('--without-models goes with all the tests of a named branch or commit: tests <branch or commit> --without-models');
  const say: Say = (line) => console.log(`${new Date().toTimeString().slice(0, 8)} ${line}`);
  const checkout = process.cwd();
  if (what === 'take') {
    const { text, toLookAt } = takeRun(checkout, named[0]);
    console.log(text);
    process.exitCode = toLookAt ? 1 : 0;
    return;
  }
  const list = readList(value('--list') ?? LIST);
  const on = value('--on')?.split(',');
  const unlisted = (on ?? []).filter((n) => n !== 'here' && !list.runners.some((r) => r.name === n));
  if (unlisted.length) throw new Error(`not on the list of runners: ${unlisted.join(', ')}`);
  const wanted = list.runners.filter((r) => (on ? on.includes(r.name) : true));

  // The kind of job that the request is: what a runner's entry must allow.
  const use = what === 'tests' ? 'tests' : what === 'viewer' || what === 'browser' ? 'viewer' : 'functions';
  // A branch or commit to prove, on one runner (the viewer's runs: on all of them) and with nothing run here. The records kept need no runner at all.
  const proven = ['check', 'compare', 'times', 'script', 'viewer', 'share', 'browser'].includes(what) || (what === 'tests' && named.length > 0) ? commitOf(checkout, named[0]) : null;
  const kept = value('--kept') ?? join(homedir(), '.cache', 'kinebrick', 'records');
  const base = value('--base') ? commitOf(checkout, value('--base')!) : undefined;
  const out = value('--out') ?? join(homedir(), '.cache', 'kinebrick', 'runs', new Date().toISOString().slice(0, 19).replaceAll(':', '-'));
  const finish = (proof: Proof) => {
    const text = `${named[0]} at ${proven}\n\n${proof.text}\n`;
    writeFileSync(join(out, 'report.md'), text);
    console.log(`\n${text}\nLogs and results: ${out}`);
    process.exitCode = proof.toLookAt ? 1 : 0;
  };
  if (what === 'compare') {
    const r = wanted[0];
    if (wanted.length !== 1) throw new Error('compare takes the records of one runner: name it with --on');
    mkdirSync(out, { recursive: true });
    return finish(proofOf({ checkout, commit: proven!, sets: named.slice(1), runner: r.name, chip: r.chip, kept, out, base }));
  }

  const slow = value('--slow') ?? 'all';
  if (slow !== 'all' && slow !== 'moved') throw new Error('--slow is all or moved');
  if (slow === 'moved' && !base) throw new Error('--slow moved goes with --base: the gate before, which the runners played too');
  const inViewer: ViewerRun = { checkout, commit: proven!, stage: named[1], sets: named.slice(2), kept: join(dirname(kept), 'viewer'), base, audit: Number(value('--audit') ?? AUDIT), slow, out };
  if (what === 'share') {
    mkdirSync(out, { recursive: true });
    return finish(shareAgain(inViewer, wanted.map((r) => r.name)));
  }

  if (what === 'renew' || what === 'files') {
    const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf-8' }).trim();
    if (what === 'renew' && execFileSync('git', ['status', '--porcelain', '--', 'scripts/runner/runner.ts'], { encoding: 'utf-8' })) throw new Error('commit first: a runner takes its runner.ts out of a commit');
    for (const r of wanted) {
      const { problem, ...did } = what === 'renew' ? { problem: await renewRunner(r, checkout, commit) } : await bringFiles(r, checkout);
      say(`${r.name}: ${problem ? `not done: ${problem}` : 'sent' in did ? `${did.sent} files sent, ${did.dropped} taken away; its parts library is now ${did.libraries?.ldraw}, its model files ${did.libraries?.omr}` : `runner.ts is that of ${commit.slice(0, 9)}`}`);
      if (problem) process.exitCode = 1;
    }
    return;
  }

  const libraries = librariesOf(checkout);
  const asked = await Promise.all(
    wanted.map(async (r) => {
      if (what !== 'status' && !r.uses.includes(use)) return { r, why: `it may not be used for the ${use}` };
      try {
        const status = await askStatus(r);
        return { r, status, why: unfit(r, status, libraries) };
      } catch (err) {
        return { r, why: `it does not answer: ${(err as Error).message}` };
      }
    }),
  );
  for (const { r, status, why } of asked) say(`${r.name}: ${status ? `${status.machine}, ${status.chip}${status.chip === process.arch ? '' : ' (another chip: verdicts and tests only)'}, Node ${status.node}, ${processesOf(r, status)} processes${r.processes ? '' : ' (a start value: not measured yet)'}, load ${status.load}${status.up === undefined ? '' : `, up for ${upFor(status.up)}`}; ` : ''}${why ? `left out: ${why}` : 'ready'}`);
  if (what === 'status') return;
  const minutes = Number(value('--minutes') ?? 180);
  const ready = asked.flatMap((a) => (a.status && !a.why ? [runnerMachine(a.r, processesOf(a.r, a.status), checkout)] : []));
  // Stopped: each machine's own exit handler stops its share.
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, () => process.exit(1));
  if (proven) {
    if (!ready.length) throw new Error('no runner can take it now');
    mkdirSync(out, { recursive: true });
    if (what === 'viewer') {
      const machines = ready.map((m) => {
        const { pages, speed } = pagesIn(wanted.find((r) => r.name === m.name)!, inViewer.stage);
        return { ...m, processes: Number(value('--processes') ?? pages ?? PAGES), speed: speed ?? m.speed };
      });
      return finish(await runInViewer({ ...inViewer, machines, ...(value('--limit') ? { limit: Number(value('--limit')) } : {}), minutes, say }));
    }
    if (what === 'browser') {
      const shares = await Promise.all(ready.map((m) => runShare(m, { commit: proven, kind: 'browser', processes: 1, minutes }, out, say)));
      const said = shares.map((s) => `## ${s.machine.name}\n\n${s.problem ?? 'Installed.'}\n\n${readFileSync(join(out, s.machine.name, 'log.txt'), 'utf-8').trim()}`);
      return finish({ text: said.join('\n\n'), toLookAt: shares.some((s) => !!s.problem) });
    }
    const one = { commit: proven, machine: ready[0], out, minutes, say };
    const settings = value('--with');
    if (what === 'script') {
      const all = execFileSync('git', ['ls-tree', '--name-only', proven, 'data/sets/'], { cwd: checkout, encoding: 'utf-8' }).split('\n').flatMap((name) => /([\w-]+)\.json$/.exec(name)?.[1] ?? []);
      const processes = Number(value('--processes') ?? ready[0].processes);
      return finish(await runForSets({ ...one, script: named[1], sets: named.length > 2 ? named.slice(2) : all, processes, ...(settings ? { settings: settingsOf(settings) } : {}) }));
    }
    if (what === 'times') {
      return finish(await timeFunctions({ ...one, timed: timedOf(named.slice(1)), ways: settings ? [settingsOf(settings), {}] : [{}], rounds: Number(value('--rounds') ?? 1), wait: Number(value('--wait') ?? 10) }));
    }
    return finish(await (what === 'tests' ? testBranch({ ...one, shard: value('--shard') ?? null, bare, kept: join(dirname(kept), 'tests') }) : checkBranch({ ...one, checkout, libraries, sets: named.slice(1), kept, base, ...(value('--limit') ? { limit: Number(value('--limit')) } : {}), ...(settings ? { settings: settingsOf(settings) } : {}), replace: args.includes('--replace') })));
  }

  const git = (...a: string[]) => execFileSync('git', a, { encoding: 'utf-8' }).trim();
  const changed = git('status', '--porcelain', '--untracked-files=no');
  if (changed) throw new Error(`commit first: a runner sees only the commit, and here is changed:\n${changed}`);
  const own = Object.keys(process.env).filter((k) => k.startsWith('KINEBRICK_'));
  if (own.length) throw new Error(`${own.join(', ')} would count here and not on a runner: take it out of the environment`);
  const commit = git('rev-parse', 'HEAD');
  mkdirSync(out, { recursive: true });
  const here = hereMachine(checkout, list.here?.processes ?? 6, list.here?.testsMb ?? 11000);
  const machines = [...ready];
  if (!on || on.includes('here') || !machines.length) machines.push(here);

  if (what === 'knee') {
    const sets = setsToMeasure(setsOf(checkout, []));
    const status = asked[0]?.status;
    if (asked[0]?.why) throw new Error(`${asked[0].r.name} can't be measured: ${asked[0].why}`);
    const load = status?.load ?? Math.round(loadavg()[0] * 10) / 10;
    if (load > 2) say(`its load is ${load} already: something else runs there, and the figures will show it`);
    const at = value('--at')?.split(',').map(Number) ?? stepsFor(status?.threads ?? availableParallelism());
    if (!at.every((n) => Number.isInteger(n) && n > 0)) throw new Error('--at takes whole numbers with commas between, such as 8,10,14');
    const own = status ? null : hereToMeasure(checkout, sets);
    let runs: Measured[];
    try {
      runs = await measureKnee({ machine: own?.machine ?? runnerMachine(asked[0].r, 0, checkout), commit, sets, at, out, minutes, say });
    } finally {
      own?.close();
      if (own) writePages(checkout);
    }
    const text = `${kneeReport(runs, sets.length, new Date().toISOString().slice(0, 10))}\n\nIts load before: ${load}. The figure belongs in ${own ? `${limitsFile(poolDir())}, between { and }` : `${asked[0].r.name}'s entry in ${value('--list') ?? LIST}`}.`;
    writeFileSync(join(out, 'report.md'), `${text}\n`);
    console.log(`\n${text}\n\nLogs: ${out}`);
    return;
  }
  let report: string;
  let failed: boolean;
  if (what === 'functions') {
    const limit = value('--limit');
    const outcome = await runFunctions({ checkout, commit, sets: setsOf(checkout, args.includes('--all') ? [] : named), here, machines, out, readings: join(homedir(), '.cache', 'kinebrick', 'readings'), minutes, skip: args.includes('--skip'), wholeWay: args.includes('--whole-way'), ...(limit ? { limit: Number(limit) } : {}), say });
    report = functionsReport(outcome, here);
    failed = outcome.missing.length > 0 || differAlone(aloneOf(outcome));
  } else {
    const outcome = await runTests({ commit, shard: value('--shard') ?? null, here, machines, out, minutes, say });
    report = testsReport(outcome, here);
    failed = realFailures(outcome, here).length > 0;
  }
  for (const { r, why } of asked) if (why) report += `\n\n**Not used: ${r.name}**, as ${why}.`;
  writeFileSync(join(out, 'report.md'), `Commit ${commit}, dispatched from ${hostname()}\n\n${report}\n`);
  console.log(`\n${report}\n\nLogs and results: ${out}`);
  process.exitCode = failed ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch((err) => {
    console.error((err as Error).message);
    process.exit(1);
  });
}
