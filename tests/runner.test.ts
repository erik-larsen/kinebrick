import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { hostname, tmpdir, uptime } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { askStatus, bringFiles, functionsReport, hereMachine, hereToMeasure, kneeOf, kneeReport, type Machine, measureKnee, processesOf, realFailures, renewRunner, runFunctions, runnerMachine, runTests, setsOf, setsToMeasure, settingsOf, shareAgain, splitSets, stepsFor, summaryOf, testsReport, timedOf, timeFunctions, unfit, upFor } from '../scripts/runner/dispatch.ts';
import { Pool } from '../scripts/check-pool.ts';
import { commandOf, type Job, librariesOf, libraryFiles, PROTOCOL, wrongWith } from '../scripts/runner/runner.ts';
import { computerNames, pagesIn, readList, type Runner, transportOf } from '../scripts/runner/transport.ts';
import { commandHere, compareRecords, differences, knownHere, olderRecordsAt, onlyList, plainly, take, takeReport, takeRows, speedsOf, type ViewerRecords, viewerReport } from '../scripts/runner/viewer.ts';

// The test runners (docs/test-runners.md), with the local transport: a second folder on this machine. The
// project they work on is a made-up one, in which the function check, tsx and vitest are a few lines each.

// The async tests that start runners go side by side (it.concurrent): they mostly wait for other processes.
// The others hold the whole worker until their processes end, so side by side they gain nothing. They would
// only hold up each other's afterEach (tests/setup.ts): of six such tests vitest began five, and four of those
// then waited for the sixth, 9.4 s on GitHub's machine on 31 December 2026 and 10.2 s the day after, of 10 s.
const folders: string[] = [];
// The clones share the machine's pool (see localTransport): here one of the tests' own, so that nothing
// leads to the real one.
const pool = realpathSync(mkdtempSync(join(tmpdir(), 'runners-pool-')));
folders.push(pool);
process.env.KINEBRICK_POOL_DIR = pool;
// An "ssh" that does what a runner's SSH server does with a key limited to runner.ts (a forced command): it
// starts the script with no request, and names the command that was asked for in the environment.
const ssh = mkdtempSync(join(tmpdir(), 'runners-ssh-'));
folders.push(ssh);
writeFileSync(join(ssh, 'ssh'), '#!/bin/sh\nfor asked; do :; done\nset -- $asked\nSSH_ORIGINAL_COMMAND="$asked" exec "$1" "$2"\n', { mode: 0o755 });
process.env.PATH = `${ssh}${delimiter}${process.env.PATH}`;
afterAll(() => {
  for (const f of folders) rmSync(f, { recursive: true, force: true, maxRetries: 5 });
});

// The made-up check: each set's functions work, but where the runner's folder says otherwise. A file
// "lose" there kills the runner's script once the first set is done, as a machine that goes down does; "digits"
// gives another verdict for the set it names; "fail" makes the check of the set it names fail; "alone" holds
// what the check says of the functions that it compared with themselves alone.
const CHECK = `
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const said = (name) => (existsSync('../' + name) ? readFileSync('../' + name, 'utf-8') : '');
const at = process.argv.indexOf('--only');
if (at > 0) {
  console.error('reading the model');
  const number = Number(process.argv[at + 1]) + 1;
  const functions = Array(number).fill(null);
  functions[number - 1] = { result: 'works', seconds: process.env.KINEBRICK_OLD === '0' ? number * 2 : number };
  console.log(JSON.stringify({ counts: {}, functions }));
  process.exit(0);
}
const sets = process.argv.slice(2).filter((a) => /^\\w+-\\w+$/.test(a));
if (process.env.KINEBRICK_OLD) console.error('a count, with ' + process.env.KINEBRICK_OLD);
if (process.env.KINEBRICK_WHOLE_WAY) console.error('the whole way: ' + process.env.KINEBRICK_WHOLE_WAY);
if (process.argv.includes('--limit')) console.error('stopped after ' + process.argv[process.argv.indexOf('--limit') + 1]);
for (const set of sets) {
  const file = 'data/sets/' + set + '.json';
  const data = JSON.parse(readFileSync(file, 'utf-8'));
  if (said('fail') === set) {
    console.log(set + ': failed: exit 1; its file is left as it was (1 s)');
    process.exitCode = 1;
    continue;
  }
  data.generated = { seconds: 1, by: process.cwd(), functions: data.curated.functions.map(() => ({ result: said('digits') === set ? 'partly' : 'works' })) };
  writeFileSync(file, JSON.stringify(data));
  console.log(set + ': done (1 s)');
  if (existsSync('../lose')) {
    // Once the runner has sent the record.
    await new Promise((r) => setTimeout(r, 500));
    process.kill(process.ppid, 'SIGKILL');
    process.exit(1);
  }
  if (existsSync('../hang')) await new Promise((r) => setTimeout(r, 60_000));
}
if (said('alone')) console.log(said('alone'));
if (said('alone').includes('NOT THE SAME')) process.exitCode = 1;
`;
// The made-up vitest: writes the summary that the project's file "summary.json" holds, or, in a folder that
// has one beside it, that one; or, where there are no models, the one "bare.json" beside it.
const VITEST = `
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const summary = readFileSync(existsSync('../bare.json') && !existsSync('omr') ? '../bare.json' : existsSync('../summary.json') ? '../summary.json' : 'summary.json', 'utf-8');
writeFileSync(process.argv.find((a) => a.startsWith('--outputFile.json=')).split('=')[1], summary);
process.exitCode = summary.includes('"failed"') ? 1 : 0;
`;
const TSX = `
import { pathToFileURL } from 'node:url';
process.argv.splice(1, 1);
await import(pathToFileURL(process.argv[1]).href);
`;
const summary = (status: string) => JSON.stringify({ testResults: [{ name: '/somewhere/tests/turns.test.ts', status, assertionResults: [{ fullName: 'turns far enough', status }, { fullName: 'stands', status: 'passed' }, { fullName: 'reads omr', status: 'skipped' }] }] });

const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf-8' }).trim();
const fill = (folder: string) => {
  const files: Record<string, string> = { 'node_modules/tsx/dist/cli.mjs': TSX, 'node_modules/vitest/vitest.mjs': VITEST, 'node_modules/.installed-from': '{}' };
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(folder, name, '..'), { recursive: true });
    writeFileSync(join(folder, name), text);
  }
};

interface World {
  checkout: string;
  commit: string;
  runner: Runner;
  say: string[];
  run: (machines: Machine[], here: Machine) => ReturnType<typeof runFunctions>;
}

// The project, a runner's folder whose clone is one commit behind, and a place for the results.
function world(): World {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'runners-')));
  folders.push(top);
  const checkout = join(top, 'main', 'project');
  mkdirSync(join(checkout, 'data/sets'), { recursive: true });
  mkdirSync(join(checkout, 'scripts'));
  writeFileSync(join(checkout, '.gitignore'), 'node_modules/\n');
  writeFileSync(join(checkout, 'package.json'), '{"type":"module"}');
  writeFileSync(join(checkout, 'package-lock.json'), '{}');
  git(checkout, 'init', '-q');
  git(checkout, 'add', '.');
  git(checkout, 'commit', '-qm', 'first');
  const folder = join(top, 'runner');
  mkdirSync(folder);
  git(top, 'clone', '-q', checkout, join(folder, 'kinebrick'));
  copyFileSync('scripts/runner/runner.ts', join(folder, 'runner.ts'));

  for (const [set, seconds] of Object.entries({ '1-1': 30, '2-1': 20, '3-1': 10 })) {
    writeFileSync(join(checkout, 'data/sets', `${set}.json`), JSON.stringify({ set, curated: { functions: [{ mechanisms: ['lever'] }, { mechanisms: ['lever'] }] }, generated: { seconds, functions: [{ result: 'works' }, { result: 'works' }] } }));
  }
  writeFileSync(join(checkout, 'scripts/check-functions.ts'), CHECK);
  writeFileSync(join(checkout, 'scripts/mechanisms.ts'), "import { writeFileSync } from 'node:fs'; writeFileSync('pages.txt', 'written');");
  writeFileSync(join(checkout, 'summary.json'), summary('passed'));
  git(checkout, 'add', '.');
  git(checkout, 'commit', '-qm', 'the commit to check');
  fill(checkout);
  fill(join(folder, 'kinebrick'));
  const commit = git(checkout, 'rev-parse', 'HEAD');
  const runner: Runner = { name: 'second', transport: 'local', folder, chip: process.arch, uses: ['functions', 'tests'] };
  const say: string[] = [];
  const run: World['run'] = (machines, here) => runFunctions({ checkout, commit, sets: setsOf(checkout, []), here, machines, out: join(top, 'out'), readings: join(top, 'readings'), minutes: 5, say: (line) => say.push(line) });
  return { checkout, commit, runner, say, run };
}
// The command itself, started in the made-up project.
const start = (w: World, ...args: string[]) => startIn(process.env, w, ...args);
const startIn = (env: NodeJS.ProcessEnv, w: World, ...args: string[]) => {
  const list = join(w.runner.folder, '..', 'runners.json');
  writeFileSync(list, JSON.stringify({ runners: [w.runner] }));
  return spawnSync(process.execPath, [resolve('node_modules/tsx/dist/cli.mjs'), resolve('scripts/runner/dispatch.ts'), ...args, '--on', 'second', '--list', list, '--kept', join(w.runner.folder, '..', 'kept'), '--out', join(w.runner.folder, '..', 'out')], { cwd: w.checkout, encoding: 'utf-8', env });
};
const recordOf = (checkout: string, set: string) => JSON.parse(readFileSync(join(checkout, 'data/sets', `${set}.json`), 'utf-8')).generated;

describe('the split of the sets over the machines', () => {
  const sets = [
    { name: 'a', seconds: 100 },
    { name: 'b', seconds: 60 },
    { name: 'c', seconds: 50 },
    { name: 'd', seconds: 10 },
  ];
  it('gives equal machines about the same work', () => {
    expect(splitSets(sets, [{ processes: 4, speed: 1 }, { processes: 4, speed: 1 }])).toEqual([['a', 'd'], ['b', 'c']]);
  });

  it('gives a machine with more processes, or faster ones, more', () => {
    expect(splitSets(sets, [{ processes: 10, speed: 1 }, { processes: 1, speed: 1 }])).toEqual([['a', 'b', 'c'], ['d']]);
    expect(splitSets(sets, [{ processes: 2, speed: 1 }, { processes: 4, speed: 0.25 }])).toEqual([['a', 'c'], ['b', 'd']]);
  });

  it('leaves no set out', () => {
    const many = Array.from({ length: 186 }, (_, i) => ({ name: `${i}-1`, seconds: (i * 37) % 300 }));
    const split = splitSets(many, [{ processes: 6, speed: 1 }, { processes: 10, speed: 0.4 }, { processes: 3, speed: 1 }]);
    expect(split.flat().sort()).toEqual(many.map((s) => s.name).sort());
  });
});

describe('a job', () => {
  const job: Job = { commit: 'a'.repeat(40), kind: 'functions', sets: ['8022-1'], processes: 2, minutes: 5 };
  it('is refused if its words could pass for options, or name no sets', () => {
    expect(wrongWith(job)).toBeNull();
    expect(wrongWith({ ...job, sets: [] })).toMatch(/names no sets/);
    expect(wrongWith({ ...job, sets: ['--slow'] })).toMatch(/names no sets/);
    expect(wrongWith({ ...job, commit: '--help' })).toMatch(/commit/);
    expect(wrongWith({ ...job, kind: 'tests', files: ['tests/../../x'] })).toMatch(/outside tests/);
    expect(wrongWith({ ...job, processes: 0 })).toMatch(/number/);
  });

  it('is the check of its sets, or the tests, in the pool where that is asked', () => {
    expect(commandOf(job, 's').slice(1)).toEqual(['scripts/check-functions.ts', '8022-1', '--jobs', '2']);
    const tests: Job = { commit: job.commit, kind: 'tests', shard: '1/3', processes: 6, minutes: 5 };
    expect(commandOf(tests, 's')).toEqual(['node_modules/vitest/vitest.mjs', 'run', '--shard=1/3', '--maxWorkers=6', '--reporter=default', '--reporter=json', '--outputFile.json=s']);
    expect(commandOf({ ...tests, poolMb: 11000 }, 's').slice(1, 5)).toEqual(['scripts/check-pool.ts', 'run', '--mb', '11000']);
  });
});

describe('the function check over two machines', () => {
  it.concurrent("brings the runner to the commit, and stores the records of a runner with this machine's chip", async () => {
    const w = world();
    const here = hereMachine(w.checkout, 1, 1000);
    writeFileSync(join(w.runner.folder, 'alone'), "1-1 function 2: NOT THE SAME in a process of its own as after its set's other functions");
    const o = await w.run([runnerMachine(w.runner, 1, w.checkout), here], here);
    expect(functionsReport(o, here)).toMatch(/^- 1-1 function 2: NOT THE SAME/m);
    expect(o.shares.map((s) => [s.machine.name, s.sets, s.records.size, s.problem])).toEqual([['second', ['1-1'], 1, undefined], ['here', ['2-1', '3-1'], 2, undefined]]);
    expect(git(join(w.runner.folder, 'kinebrick'), 'rev-parse', 'HEAD')).toBe(w.commit);
    // It shares this machine's pool, and so has no limit of its own.
    expect(existsSync(join(w.runner.folder, 'kinebrick/.git/check-pool-limits.json'))).toBe(false);
    expect(recordOf(w.checkout, '1-1').by).toBe(join(w.runner.folder, 'kinebrick'));
    expect(recordOf(w.checkout, '2-1').by).toBe(w.checkout);
    expect(existsSync(join(w.checkout, 'pages.txt'))).toBe(true);
    expect([o.takenBack, o.missing, o.again]).toEqual([[], [], null]);
  });

  it.concurrent('turns the functions signed as moving little the whole way too, where --whole-way asks it', () => {
    const w = world();
    const log = () => readFileSync(join(w.runner.folder, '..', 'out/second/log.txt'), 'utf-8');
    // The command takes no KINEBRICK_ variable from here (the made-up check asks the pool for nothing).
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('KINEBRICK_')));
    expect(startIn(env, w, 'functions', '1-1').status).toBe(0);
    expect(log()).not.toContain('the whole way');
    git(w.checkout, 'add', '.');
    git(w.checkout, 'commit', '-qm', 'its record');
    expect(startIn(env, w, 'functions', '1-1', '--whole-way').status).toBe(0);
    expect(log()).toContain('the whole way: 1');
  });

  it.concurrent('takes back what a runner lost in the middle had not finished, and keeps what it had', async () => {
    const w = world();
    writeFileSync(join(w.runner.folder, 'lose'), '');
    const here = hereMachine(w.checkout, 1, 1000);
    const o = await w.run([runnerMachine(w.runner, 1, w.checkout)], here);
    expect(o.takenBack.map((t) => [t.machine, t.sets])).toEqual([['second', ['2-1', '3-1']]]);
    expect(o.takenBack[0].why).toMatch(/connection ended in the middle/);
    expect(recordOf(w.checkout, '1-1').by).toBe(join(w.runner.folder, 'kinebrick'));
    expect(recordOf(w.checkout, '2-1').by).toBe(w.checkout);
    expect(o.missing).toEqual([]);
    expect(functionsReport(o, here)).toMatch(/Taken back from second and run here:\*\* 2-1, 3-1/);
  });

  it.concurrent('takes back a set whose check failed there, and all the sets of a runner that does not answer', async () => {
    const w = world();
    writeFileSync(join(w.runner.folder, 'fail'), '2-1');
    const here = hereMachine(w.checkout, 1, 1000);
    const o = await w.run([runnerMachine(w.runner, 1, w.checkout)], here);
    expect(o.takenBack.map((t) => t.sets)).toEqual([['2-1']]);
    rmSync(join(w.runner.folder, 'runner.ts'));
    const gone = await w.run([runnerMachine(w.runner, 1, w.checkout)], here);
    expect(gone.takenBack.map((t) => t.sets)).toEqual([['1-1', '2-1', '3-1']]);
    expect([o.missing, gone.missing]).toEqual([[], []]);
  });

  it.concurrent('gives a runner up that falls silent, and the runner stops the job then', async () => {
    const w = world();
    writeFileSync(join(w.runner.folder, 'hang'), '');
    const here = hereMachine(w.checkout, 1, 1000);
    const o = await w.run([runnerMachine(w.runner, 1, w.checkout, 1500)], here);
    expect(o.takenBack[0].why).toMatch(/nothing was heard/);
    expect(o.missing).toEqual([]);
  });

  it.concurrent('says so where a set has no record at the end', async () => {
    const w = world();
    writeFileSync(join(w.runner.folder, 'fail'), '2-1');
    writeFileSync(join(w.checkout, '..', 'fail'), '2-1');
    const here = hereMachine(w.checkout, 1, 1000);
    const o = await w.run([runnerMachine(w.runner, 1, w.checkout)], here);
    expect(o.missing).toEqual(['2-1']);
  });
});

// A runner is of another chip where its entry on the list says another than this machine's.
describe('a runner with another chip', () => {
  const otherChip = (w: World): Machine => ({ ...runnerMachine(w.runner, 1, w.checkout), chip: 'another' });

  it.concurrent('counts for its verdicts only: its records are not stored', async () => {
    const w = world();
    const before = readFileSync(join(w.checkout, 'data/sets/1-1.json'), 'utf-8');
    const here = hereMachine(w.checkout, 1, 1000);
    const o = await w.run([otherChip(w)], here);
    expect([o.otherChip, o.confirmed, o.differences, o.again]).toEqual([6, 6, [], null]);
    expect(readFileSync(join(w.checkout, 'data/sets/1-1.json'), 'utf-8')).toBe(before);
    expect(git(w.checkout, 'status', '--porcelain')).toBe('');
    expect(functionsReport(o, here)).toMatch(/another \(verdicts only\)/);
  });

  it.concurrent('has a set with another verdict run again here, and both are reported', async () => {
    const w = world();
    writeFileSync(join(w.runner.folder, 'digits'), '2-1');
    const here = hereMachine(w.checkout, 1, 1000);
    const o = await w.run([otherChip(w)], here);
    expect(o.again?.sets).toEqual(['2-1']);
    expect(o.differences).toEqual([1, 2].map((number) => ({ set: '2-1', number, stored: 'works', there: 'partly', machine: 'second', here: 'works' })));
    expect(recordOf(w.checkout, '2-1').by).toBe(w.checkout);
    expect(functionsReport(o, here)).toMatch(/\| 2-1 \| 1 \| works \| partly \(second\) \| works \| only the other chip's digits \|/);
  });

  it.concurrent('has a test file that fails there run again here, and it counts only if it fails here too', async () => {
    const w = world();
    writeFileSync(join(w.runner.folder, 'summary.json'), summary('failed'));
    const machine = { ...hereMachine(w.checkout, 1, 1000) };
    // Without the pool, which the made-up project hasn't got.
    const here: Machine = { ...machine, run: (job, onMessage) => runnerMachine({ ...w.runner, folder: other }, 1, w.checkout).run(job, onMessage) };
    const other = join(w.runner.folder, '..', 'here');
    mkdirSync(other);
    git(w.checkout, 'clone', '-q', w.checkout, join(other, 'kinebrick'));
    fill(join(other, 'kinebrick'));
    copyFileSync('scripts/runner/runner.ts', join(other, 'runner.ts'));
    const run = () => runTests({ commit: w.commit, shard: '1/3', here, machines: [otherChip(w)], out: join(w.runner.folder, '..', 'out'), minutes: 5, say: () => {} });
    const o = await run();
    expect(o.shares[0].share.tests).toMatchObject({ passed: 1, failed: 1, skipped: 1 });
    expect(o.again?.tests).toMatchObject({ passed: 2, failed: 0, skipped: 1 });
    expect(realFailures(o, here)).toEqual([]);
    expect(testsReport(o, here)).toMatch(/turns far enough\. Here, run again: passes/);
    writeFileSync(join(other, 'summary.json'), summary('failed'));
    expect(realFailures(await run(), here)).toEqual(['tests/turns.test.ts: turns far enough']);
  });
});

describe('the proof of a branch', () => {
  // The records of two sets as the commit stores them and as a runner makes them: one verdict, one count and one
  // worse line differ, and a third set has another last digit.
  const stored = {
    '1-1': [{ result: 'no' }, { result: 'works' }],
    '2-1': [{ result: 'works', strayed: ['p1 a'] }, { result: 'works', turned: [[1, -1]] }],
    '3-1': [{ result: 'works', turned: [[1.5, -1.5]] }, { result: 'works' }],
  };
  const made = {
    '1-1': [{ result: 'works' }, { result: 'works' }],
    '2-1': [{ result: 'works', strayed: ['p1 a', 'p2 b'] }, { result: 'works', turned: [[0.2, -1]] }],
    '3-1': [{ result: 'works', turned: [[1.501, -1.5]] }, { result: 'works' }],
  };
  type Sets = Record<string, object[]>;
  const write = (folder: string, sets: Sets) => {
    mkdirSync(folder, { recursive: true });
    for (const [set, functions] of Object.entries(sets)) writeFileSync(join(folder, `${set}.json`), JSON.stringify({ set, curated: { functions: [{ does: 'lifts' }, { does: 'turns' }] }, generated: { seconds: 1, functions } }));
  };
  it('names each verdict, count and worse line that differs, and a figure only against the same chip', () => {
    const w = world();
    write(join(w.checkout, 'data/sets'), stored);
    git(w.checkout, 'commit', '-qam', 'other records');
    const commit = git(w.checkout, 'rev-parse', 'HEAD');
    const kept = join(w.runner.folder, '..', 'kept', 'second');
    write(join(kept, commit), stored);
    const same = start(w, 'compare', commit);
    expect(same.stdout).toMatch(/6 functions in 3 sets: every verdict as the commit stores it; no count differs; 0 worse/);
    expect(same.stdout).toMatch(/Of no earlier commit/);
    expect(same.status).toBe(0);

    write(join(kept, commit), made);
    write(join(kept, w.commit), stored);
    const { stdout, status } = start(w, 'compare', commit);
    const [againstStored, againstOwn] = stdout.split("#### Against second's own records");
    for (const part of [againstStored, againstOwn]) {
      expect(part).toMatch(/1 verdict differs; 1 count differs; 1 worse/);
      expect(part).toMatch(/\| 1-1 \| 1 \| no \| works \|/);
      expect(part).toMatch(/\| 2-1 \| 1 \| strayed parts \| 1 \| 2 \|/);
      expect(part.match(/^- Worse: .*$/gm)).toEqual(['- Worse: 2-1 function 2 (turns): the control goes 0.2 one way, went 1']);
    }
    expect(againstStored).not.toMatch(/3-1/);
    expect(againstOwn).toMatch(/figures moved in 3 of 3 sets/);
    expect(againstOwn).toMatch(/\| 3-1 \| 1 \|/);
    expect(readFileSync(join(w.runner.folder, '..', 'out', 'figures.txt'), 'utf-8')).toMatch(/3-1\t1\t0.001\tturned.0.0 1.5 -> 1.501/);
    expect(status).toBe(1);
  });

  it('checks a commit on the runner alone, keeps its records, and stores nothing here', () => {
    const w = world();
    writeFileSync(join(w.runner.folder, 'digits'), '2-1');
    const { stdout, status } = start(w, 'check', w.commit);
    expect(stdout).toMatch(/3 of 3 sets/);
    const { ldraw, omr } = librariesOf(w.checkout);
    expect(stdout).toContain(`Made on second with parts library ${ldraw}, model files ${omr}.`);
    expect(stdout).toMatch(/2 verdicts differ; no count differs; 2 worse/);
    expect(status).toBe(1);
    expect(git(w.checkout, 'status', '--porcelain')).toBe('');
    expect(readdirSync(join(w.runner.folder, '..', 'kept', 'second', w.commit)).sort()).toEqual(['1-1.json', '2-1.json', '3-1.json', 'libraries.txt']);
    // With a setting: the check has it, what the check says on the side is in the log, and the report names it.
    const log = () => readFileSync(join(w.runner.folder, '..', 'out', 'second/log.txt'), 'utf-8');
    expect(log()).not.toMatch(/a count/);
    const kept = () => readFileSync(join(w.runner.folder, '..', 'kept', 'second', w.commit, 'libraries.txt'), 'utf-8');
    // It does not take the place of kept records unasked.
    const unasked = start(w, 'check', w.commit, '--with', 'KINEBRICK_OLD=1');
    expect(unasked.stderr).toMatch(/are kept already.*--replace/);
    expect(unasked.status).not.toBe(0);
    expect(kept()).not.toMatch(/settings/);
    expect(start(w, 'check', w.commit, '--with', 'KINEBRICK_OLD=1', '--replace').stdout).toContain(`model files ${omr}, settings KINEBRICK_OLD=1.`);
    expect(log()).toMatch(/^a count, with 1$/m);
    // A set whose check fails has no record, and the report says so.
    writeFileSync(join(w.runner.folder, 'fail'), '3-1');
    rmSync(join(w.runner.folder, '..', 'kept'), { recursive: true });
    expect(start(w, 'check', w.commit, '3-1', '1-1').stdout).toMatch(/No whole record of 1 sets: 3-1/);
    // A part's file with other text of the same length: proven against another library, it would prove nothing.
    for (const [top, text] of [[w.checkout, 'one'], [join(w.runner.folder, 'kinebrick'), 'two']]) {
      mkdirSync(join(top, 'ldraw'));
      writeFileSync(join(top, 'ldraw/1.dat'), text);
    }
    const refused = start(w, 'check', w.commit);
    expect(refused.stdout).toMatch(/left out: its ldraw\/ has other files/);
    expect(refused.stderr).toMatch(/no runner can take it now/);
    expect(refused.status).not.toBe(0);
  });

  it('hands on how long a process of the check may take', () => {
    const w = world();
    expect(start(w, 'check', w.commit, '--limit', '240').status).toBe(0);
    expect(readFileSync(join(w.runner.folder, '..', 'out/second/log.txt'), 'utf-8')).toMatch(/stopped after 240/);
  });

  it('says whether functions came out the same alone in a process, and tells that from none compared', () => {
    const w = world();
    const alone = join(w.runner.folder, 'alone');
    const none = start(w, 'check', w.commit);
    expect(none.stdout).toMatch(/No function was compared with itself alone/);
    expect(none.stdout).not.toMatch(/all the same/);
    expect(none.status).toBe(0);
    writeFileSync(alone, '2 functions that shared a process checked in one of their own too: all the same');
    const same = start(w, 'check', w.commit);
    expect(same.stdout).toMatch(/^2 functions that shared a process checked .*: all the same\.$/m);
    expect(same.status).toBe(0);
    // One that differs: all the records are there, so the run did finish, but the command fails.
    writeFileSync(alone, "2-1 function 2: NOT THE SAME in a process of its own as after its set's other functions, first at \"turned\"\n2 functions that shared a process checked in one of their own too: 1 NOT THE SAME: 2-1 function 2");
    const other = start(w, 'check', w.commit);
    expect(other.stdout).toMatch(/3 of 3 sets/);
    expect(other.stdout).toMatch(/\*\*A function comes out otherwise[^]*^- 2-1 function 2: NOT THE SAME/m);
    expect(other.stdout).not.toMatch(/did not finish|No function was compared/);
    expect(other.status).toBe(1);
    // The report made again from the kept records says it too, until the next check of the commit.
    const again = start(w, 'compare', w.commit);
    expect(again.stdout).toMatch(/- 2-1 function 2: NOT THE SAME/);
    expect(again.status).toBe(1);
    rmSync(alone);
    expect(start(w, 'check', w.commit).stdout).toMatch(/No function was compared with itself alone/);
  });

  it('runs the tests of a commit there, and names those that fail without running them here', () => {
    const w = world();
    writeFileSync(join(w.runner.folder, 'summary.json'), summary('failed'));
    const { stdout, status } = start(w, 'tests', w.commit);
    expect(stdout).toMatch(/1 tests passed, 1 failed, 1 skipped/);
    expect(stdout).toMatch(/- tests\/turns.test.ts: turns far enough/);
    expect(status).toBe(1);
  });

  it('runs them without the models too, and compares that with the run that had them', () => {
    const w = world();
    const clone = join(w.runner.folder, 'kinebrick');
    for (const at of [w.checkout, clone]) {
      mkdirSync(join(at, 'omr'));
      writeFileSync(join(at, 'omr/1-1.mpd'), '0 a model');
    }
    const results = (rolls: string, drives: string) => JSON.stringify({ testResults: [{ name: '/x/tests/a.test.ts', status: 'passed', assertionResults: [{ fullName: 'rolls', status: rolls }, { fullName: 'drives', status: drives }, { fullName: 'waits', status: 'skipped' }] }] });
    writeFileSync(join(w.runner.folder, 'summary.json'), results('passed', 'passed'));
    writeFileSync(join(w.runner.folder, 'bare.json'), results('failed', 'skipped'));
    // Before there is a run to compare with, it says so.
    expect(start(w, 'tests', w.commit, '--without-models').stdout).toMatch(/Without the parts library and the models: 0 tests passed, 1 failed, 2 skipped[^]*Not compared/);
    expect(start(w, 'tests', w.commit).stdout).toMatch(/2 tests passed, 0 failed, 1 skipped/);
    const { stdout, status } = start(w, 'tests', w.commit, '--without-models');
    expect(stdout).toMatch(/- tests\/a.test.ts: rolls/);
    expect(stdout).toMatch(/With the models, at the same commit: 2 passed, 0 failed, 1 skipped\. 1 of those that ran there, in 1 file, did not/);
    expect(stdout).toMatch(/Skipped with the models too:\n\n- tests\/a.test.ts: waits/);
    expect(status).toBe(1);
    expect(readFileSync(join(w.runner.folder, '..', 'out/skipped.txt'), 'utf-8')).toBe('tests/a.test.ts: drives\n');
    // The clone keeps its models, and the other checkout is gone.
    expect(existsSync(join(clone, 'omr/1-1.mpd'))).toBe(true);
    expect(existsSync(join(clone, 'node_modules/vitest/vitest.mjs'))).toBe(true);
    expect(existsSync(join(w.runner.folder, 'bare'))).toBe(false);
    // It is for all the tests of a named commit.
    expect(start(w, 'check', w.commit, '--without-models').stderr).toMatch(/--without-models goes with/);
  });
});

describe('single functions, timed', () => {
  it.concurrent('run one by one, with a setting and without it, and store nothing', async () => {
    const w = world();
    const o = { commit: w.commit, machine: runnerMachine(w.runner, 4, w.checkout), out: join(w.runner.folder, '..', 'out'), minutes: 5, wait: 0, say: (line: string) => w.say.push(line) };
    const proof = await timeFunctions({ ...o, timed: timedOf(['1-1:2', '3-1:1']), ways: [settingsOf('KINEBRICK_OLD=0'), {}], rounds: 2 });
    expect(proof.toLookAt).toBe(false);
    expect(proof.text).toMatch(/\| Set \| Function \| KINEBRICK_OLD=0 \| As it is \| Result \|/);
    expect(proof.text).toMatch(/\| 1-1 \| 2 \| 4 s, 4 s \| 2 s, 2 s \| works \|/);
    expect(proof.text).toMatch(/\| All together \| \| 12 s \| 6 s \| \|/);
    // The settings take turns, so that a machine that gets busier or warmer meanwhile slows both.
    expect(w.say.filter((line) => /setting/.test(line)).map((line) => /(\S+) function (\d), setting (\d), round (\d)/.exec(line)!.slice(1).join(' ')).slice(0, 5)).toEqual(['1-1 2 1 1', '1-1 2 2 1', '3-1 1 1 1', '3-1 1 2 1', '1-1 2 1 2']);
    expect(git(join(w.runner.folder, 'kinebrick'), 'status', '--porcelain')).toBe('');
  });

  it('are named by set and number, and a setting is one of the project\'s own', () => {
    expect(() => timedOf(['1-1'])).toThrow(/no function/);
    expect(() => timedOf(['1-1:0'])).toThrow(/no function/);
    expect(() => settingsOf('PATH=/x')).toThrow(/no setting/);
    const job: Job = { commit: 'a'.repeat(40), kind: 'times', timed: [{ set: '1-1', number: 1 }], processes: 1, minutes: 5 };
    expect(wrongWith(job)).toBeNull();
    expect(wrongWith({ ...job, timed: [] })).toMatch(/no functions/);
    expect(wrongWith({ ...job, ways: [{ NODE_OPTIONS: '--require x' }] })).toMatch(/settings/);
  });
});

describe('a script for each set', () => {
  it('is run at the commit, brings what it prints, and names the set for which it fails', () => {
    const w = world();
    // As a count is: it reads a set's record, and says something on the side.
    writeFileSync(join(w.checkout, 'scripts/count.ts'), `import { readFileSync } from 'node:fs';
const set = process.argv[2];
console.error('reading');
if (set === '2-1') throw new Error('no such part');
console.log(set, JSON.parse(readFileSync('data/sets/' + set + '.json', 'utf-8')).curated.functions.length, process.env.KINEBRICK_OLD ?? '-');
`);
    git(w.checkout, 'add', '.');
    git(w.checkout, 'commit', '-qm', 'a count');
    const { stdout, status } = start(w, 'script', git(w.checkout, 'rev-parse', 'HEAD'), 'scripts/count.ts', '--with', 'KINEBRICK_OLD=1', '--processes', '2');
    const out = join(w.runner.folder, '..', 'out');
    expect(stdout).toMatch(/2 at a time on second: 2 of 3 sets/);
    expect(stdout).toMatch(/did not end well for 1 sets: 2-1/);
    expect(status).toBe(1);
    expect(readFileSync(join(out, 'printed.txt'), 'utf-8')).toBe('1-1 2 1\n3-1 2 1\n');
    expect(readFileSync(join(out, 'second/log.txt'), 'utf-8')).toMatch(/2-1: .*no such part/);
    expect(existsSync(join(w.runner.folder, 'job.json'))).toBe(false);
  });

  it.concurrent('is stopped for all sets when the dispatcher goes', async () => {
    const w = world();
    // Each says who it is and stays.
    writeFileSync(join(w.checkout, 'scripts/stay.ts'), "console.error('pid', process.pid); setTimeout(() => {}, 60_000);");
    git(w.checkout, 'add', '.');
    git(w.checkout, 'commit', '-qm', 'a script that stays');
    const commit = git(w.checkout, 'rev-parse', 'HEAD');
    const pids: number[] = [];
    const transport = transportOf(w.runner);
    await transport.push(w.checkout, commit);
    const runner = transport.start('job');
    runner.stdin!.write(`${JSON.stringify({ commit, kind: 'script', script: 'scripts/stay.ts', sets: ['1-1', '2-1', '3-1'], processes: 2, minutes: 5 })}\n`);
    let said = '';
    await new Promise<void>((resolve) => {
      runner.stdout!.on('data', (d) => {
        said += d;
        const found = [...said.matchAll(/pid (\d+)/g)].map((m) => Number(m[1]));
        if (found.length === 2 && !pids.length) {
          pids.push(...found);
          runner.stdin!.end(); // the dispatcher goes
        }
      });
      runner.on('close', () => resolve());
    });
    // The third one was never started.
    expect(said).toMatch(/the job was stopped: its connection closed/);
    expect([...said.matchAll(/pid (\d+)/g)]).toHaveLength(2);
    for (const pid of pids) expect(() => process.kill(pid, 0)).toThrow();
    expect(existsSync(join(w.runner.folder, 'job.json'))).toBe(false);
  });

  it('is one of the repository\'s own scripts', () => {
    const job: Job = { commit: 'a'.repeat(40), kind: 'script', script: 'scripts/count.ts', sets: ['1-1'], processes: 1, minutes: 5 };
    expect(wrongWith(job)).toBeNull();
    expect(wrongWith({ ...job, sets: [] })).toMatch(/no sets/);
    for (const script of ['../count.ts', 'scripts/../../count.ts', '/tmp/count.ts', '--eval', 'scripts/a b.ts', undefined]) expect(wrongWith({ ...job, script })).toMatch(/no script/);
  });
});

describe("the viewer's runs", () => {
  // The project with a made-up viewer, a server that answers with the page's address, and made-up runs: Play fails a row of
  // the 2-1, has nothing to do for the 3-1, and one set more fails where the runner's folder names it in "breaks".
  const viewerWorld = () => {
    const w = world();
    w.runner.uses.push('viewer');
    w.runner.angle = 'vulkan';
    mkdirSync(join(w.checkout, 'scripts/drags'));
    mkdirSync(join(w.checkout, 'data/panel'));
    const played = (verdict: string) => JSON.stringify({ commit: 'before', functions: [{ function: 1, verdict, fps: { worst: 60 } }, { function: 2, verdict: 'plays', fps: { worst: 60 } }] });
    for (const set of ['1-1', '2-1']) writeFileSync(join(w.checkout, 'data/panel', `${set}.json`), played('plays'));
    writeFileSync(join(w.checkout, 'scripts/drags/drawn-by.ts'), `import { existsSync } from 'node:fs';
const said = await (await fetch(process.argv[2])).text();
if (said !== 'the viewer') throw new Error('no viewer there');
console.log(existsSync('../software') ? 'it draws in software (SwiftShader)' : 'drawn by a card, with ' + process.env.KINEBRICK_ANGLE);
process.exitCode = existsSync('../software') ? 1 : 0;
`);
    writeFileSync(join(w.checkout, 'scripts/drags/panel.ts'), `import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const [, , viewer, set] = process.argv;
// A browser, as Playwright starts one: in a process group of its own, its profile in the temporary folder. This one is
// left behind, and takes no notice of a polite signal.
const browser = spawn(process.execPath, ['-e', "process.on('SIGTERM', () => {}); console.log('ready'); setTimeout(() => {}, 60_000)", '--', '--user-data-dir=' + process.env.TMPDIR + '/profile'], { detached: true, stdio: ['ignore', 'pipe', 'ignore'] });
await new Promise((r) => browser.stdout.once('data', r));
browser.stdout.destroy();
browser.unref();
console.log('pid', browser.pid);
if (existsSync('../stay')) { console.log('pid', process.pid); await new Promise((r) => setTimeout(r, 60_000)); }
if ((await (await fetch(viewer)).text()) !== 'the viewer') throw new Error('no viewer there');
if (existsSync('../breaks') && readFileSync('../breaks', 'utf-8') === set) throw new Error('the page went');
if (set === '3-1') process.exit(0);
const file = process.env.KB_PANEL_OUT + '/' + set + '.json';
const record = JSON.parse(readFileSync(file, 'utf-8')); // the record before is there
record.functions[0] = { function: 1, verdict: set === '2-1' ? 'does not play' : 'plays', reason: set === '2-1' ? 'it stopped' : undefined, fps: { worst: 12 } };
writeFileSync(file, JSON.stringify(record));
console.log(set, 'played');
`);
    git(w.checkout, 'add', '.');
    git(w.checkout, 'commit', '-qm', 'a viewer');
    const vite = join(w.runner.folder, 'kinebrick/node_modules/vite/bin/vite.js');
    mkdirSync(join(vite, '..'), { recursive: true });
    writeFileSync(vite, `import { createServer } from 'node:http';
console.log('pid', process.pid);
createServer((_, answer) => answer.end('the viewer')).listen(Number(process.argv[process.argv.indexOf('--port') + 1]), '127.0.0.1');
`);
    return { ...w, commit: git(w.checkout, 'rev-parse', 'HEAD'), out: join(w.runner.folder, '..', 'out') };
  };

  it('are played at the commit, and each verdict that is not the stored one is named', () => {
    const w = viewerWorld();
    const { stdout, status } = start(w, 'viewer', w.commit, 'play', '--processes', '2');
    expect(stdout).toMatch(/play: 3 verdicts as the commit stores them, 1 differ\./);
    expect(stdout).toContain('| 2-1 | function 1 | plays | does not play (it stopped) | second |');
    expect(stdout).toContain('| second | 2 | 2 | 1 |');
    expect(stdout).toContain('Rows that had under 20 frames a second there and are not stored so: 2. They are not played here for it.');
    expect(status).toBe(1);
    // The row that differs is to be played here, and one of the three others as an audit.
    const { first, then } = JSON.parse(readFileSync(join(w.out, 'here.json'), 'utf-8'));
    expect(first).toEqual([]);
    expect(then).toMatchObject([{ set: '2-1', row: 'function 1', why: 'its verdict differs' }, { audit: true, there: 'plays' }]);
    expect(JSON.parse(readFileSync(join(w.out, 'here-then.json'), 'utf-8'))[0]).toBe('2-1 1');
    expect(stdout).toContain(`KB_PANEL_ONLY="${join(w.out, 'here-then.json')}" KB_PANEL_OUT="${join(w.out, 'here-then')}" npx tsx scripts/drags/panel.ts http://localhost:5174 --all`);
    // No viewer and no browser is left.
    const pids = [...readFileSync(join(w.out, 'second/log.txt'), 'utf-8').matchAll(/pid (\d+)/g)].map((m) => Number(m[1]));
    expect(pids).toHaveLength(4); // the server, and a browser for each set
    for (const pid of pids) expect(() => process.kill(pid, 0)).toThrow();
    // The browser was asked to draw as the runner's entry says.
    expect(readFileSync(join(w.out, 'second/log.txt'), 'utf-8')).toMatch(/drawn by a card, with vulkan/);
    // The records say where they were made, and nothing was written into either checkout.
    const kept = join(w.runner.folder, '..', 'viewer/second', w.commit, 'play');
    expect(readdirSync(kept)).toEqual(['1-1.json', '2-1.json', 'nothing.txt']);
    expect(readFileSync(join(kept, 'nothing.txt'), 'utf-8')).toBe('3-1\n');
    expect(JSON.parse(readFileSync(join(kept, '1-1.json'), 'utf-8'))).toMatchObject({ madeOn: expect.stringMatching(/^second: /), functions: [{ fps: { worst: 12 } }, {}] });
    for (const checkout of [w.checkout, join(w.runner.folder, 'kinebrick')]) expect(git(checkout, 'status', '--porcelain')).toBe('');
    expect(existsSync(join(w.runner.folder, 'job.json'))).toBe(false);
  });

  it("are held against the same runner's frames at the gate before, from the records kept", () => {
    const w = viewerWorld();
    const before = join(w.runner.folder, '..', 'viewer/second', git(w.checkout, 'rev-parse', 'HEAD~1'), 'play');
    mkdirSync(before, { recursive: true });
    writeFileSync(join(before, '1-1.json'), JSON.stringify({ functions: [{ function: 1, verdict: 'plays', fps: { worst: 18 } }] }));
    start(w, 'viewer', w.commit, 'play', '1-1');
    const { stdout, stderr, status } = start(w, 'share', w.commit, 'play', '1-1', '--base', git(w.checkout, 'rev-parse', 'HEAD~1'), '--audit', '0');
    expect(stderr).toBe('');
    expect(stdout).toMatch(/This machine plays 1 rows itself:\*\* 1 its frames on a runner fell by a third or more\./);
    expect(status).toBe(0);
  });

  it('are read only for the sets asked for, though the folder of records kept holds others', () => {
    const w = viewerWorld();
    start(w, 'viewer', w.commit, 'play');
    const { stdout } = start(w, 'share', w.commit, 'play', '1-1', '--audit', '0');
    expect(stdout).toMatch(/play: 2 verdicts as the commit stores them, 0 differ\./);
    expect(stdout).not.toContain('2-1');
    expect(Object.keys(JSON.parse(readFileSync(join(w.out, 'here.json'), 'utf-8')).machines)).toEqual(['1-1']);
  });

  it('are noted from the machine that made the record the run was held against, not from another that keeps one of the same commit', () => {
    const w = viewerWorld();
    start(w, 'viewer', w.commit, 'play');
    const stays = join(w.runner.folder, '..', 'viewer/another', w.commit, 'play');
    mkdirSync(stays, { recursive: true });
    const loops = [{ loop: 'the loop of 40 links from p1', standing: 0, widest: 1, travel: 9, readings: 5 }];
    for (const set of ['1-1', '2-1']) writeFileSync(join(stays, `${set}.json`), JSON.stringify({ functions: [{ function: 1, verdict: 'plays', fps: { worst: 60 }, runs: [{ loops }] }] }));
    // This machine plays its rows, as stored.
    const { then } = JSON.parse(readFileSync(join(w.out, 'here.json'), 'utf-8'));
    mkdirSync(join(w.out, 'here-then'));
    for (const { set } of then) writeFileSync(join(w.out, 'here-then', `${set}.json`), readFileSync(join(w.checkout, 'data/panel', `${set}.json`)));
    start(w, 'take', w.out);
    const { play } = JSON.parse(readFileSync(join(w.checkout, 'data/viewer-seen.json'), 'utf-8'));
    for (const set of ['1-1', '2-1']) expect(play[set]).toMatchObject({ commit: w.commit, machine: 'second' });
    expect(play['1-1'].loops).toBeUndefined();
  });

  it('are reported again from the records kept: of the sets asked for alone, of every runner that has one, and with the sets that had nothing to do', () => {
    const w = viewerWorld();
    // Played before by the run of all functions, so a record of it is stored.
    mkdirSync(join(w.checkout, 'data/viewer-floor'));
    for (const set of ['1-1', '2-1', '3-1']) writeFileSync(join(w.checkout, 'data/viewer-floor', `${set}.json`), JSON.stringify({ commit: 'before', functions: [{ function: 1, verdict: 'shown', B: [] }, { function: 2, verdict: 'shown', B: [] }] }));
    git(w.checkout, 'add', '.');
    git(w.checkout, 'commit', '-qm', 'a floor');
    const commit = git(w.checkout, 'rev-parse', 'HEAD');
    const kept = join(w.runner.folder, '..', 'viewer');
    const loops = (p: string) => [{ loop: `the loop of 40 links from ${p}`, standing: 0, widest: 1, travel: 9, readings: 5 }];
    for (const [machine, p] of [['one', 'p1'], ['two', 'p2']]) {
      mkdirSync(join(kept, machine, commit, 'floor'), { recursive: true });
      for (const set of ['1-1', '2-1']) writeFileSync(join(kept, machine, commit, 'floor', `${set}.json`), JSON.stringify({ madeOn: `${machine}: x`, commit, functions: [{ function: 1, verdict: 'shown', B: [{ loops: loops(p) }] }] }));
      writeFileSync(join(kept, machine, commit, 'floor/nothing.txt'), '3-1\n');
    }
    mkdirSync(w.out, { recursive: true });
    const { text, toLookAt } = shareAgain({ checkout: w.checkout, commit, stage: 'floor', sets: ['1-1', '3-1'], kept, audit: 0, slow: 'all', out: w.out }, ['one', 'two']);
    expect(text).toMatch(/floor: 2 verdicts as the commit stores them, 0 differ/); // a function of the 1-1, on each
    expect(text).not.toContain('2-1');
    expect(text).not.toContain('No record came back');
    expect(toLookAt).toBe(false);
    start(w, 'take', w.out);
    const { floor } = JSON.parse(readFileSync(join(w.checkout, 'data/viewer-seen.json'), 'utf-8'));
    expect(Object.keys(floor)).toEqual(['1-1']);
    expect(floor['1-1']).toMatchObject({ machine: 'one and two', loops: [{ loop: loops('p1')[0].loop }, { loop: loops('p2')[0].loop }] });
  });

  it('name a set that got lost when they are reported again, and one of which an older run does not tell', () => {
    const w = viewerWorld();
    const folder = join(w.runner.folder, '..', 'viewer/one', w.commit, 'play');
    mkdirSync(folder, { recursive: true });
    mkdirSync(w.out, { recursive: true });
    writeFileSync(join(folder, '1-1.json'), JSON.stringify({ madeOn: 'one: x', commit: w.commit, functions: [1, 2].map((n) => ({ function: n, verdict: 'plays', fps: { worst: 60 } })) }));
    const again = () => shareAgain({ checkout: w.checkout, commit: w.commit, stage: 'play', sets: ['1-1', '3-1'], kept: join(folder, '../../..'), audit: 0, slow: 'all', out: w.out }, ['one']);
    const here = () => JSON.parse(readFileSync(join(w.out, 'here.json'), 'utf-8'));
    // The 3-1 has no record here either, and the run's list does not name it.
    writeFileSync(join(folder, 'nothing.txt'), '');
    expect(again()).toMatchObject({ toLookAt: true, text: expect.stringContaining('No record came back for 1 sets:** 3-1') });
    expect(here()).toMatchObject({ missing: ['3-1'], then: [{ set: '3-1', row: null }] });
    writeFileSync(join(folder, 'nothing.txt'), '3-1\n');
    expect(again().toLookAt).toBe(false);
    // Without a list nobody knows. It is none of the run's sets then, or take would hold it against the commit.
    rmSync(join(folder, 'nothing.txt'));
    expect(again()).toMatchObject({ toLookAt: true, text: expect.stringContaining('No record there and none stored, for 1 sets:** 3-1') });
    expect(here()).toMatchObject({ sets: ['1-1'], missing: [], then: [] });
    // A record that is no longer kept when its run is taken.
    rmSync(join(folder, '1-1.json'));
    const { stdout, status } = start(w, 'take', w.out);
    expect(stdout).toMatch(/No longer among the runners' records in .*:\*\* 1-1 on one\./);
    expect(status).toBe(1);
  });

  it('are refused with a base of which no runner has a record, before anything is played', () => {
    const w = viewerWorld();
    const before = git(w.checkout, 'rev-parse', 'HEAD~1');
    const { stderr, status } = start(w, 'viewer', w.commit, 'play', '1-1', '--base', before);
    expect(stderr).toMatch(new RegExp(`--base ${before.slice(0, 9)}: no runner keeps a record of its play.* Kept of the play: none`));
    expect(status).not.toBe(0);
    expect(existsSync(join(w.out, 'here.json'))).toBe(false);
    // Another runner's will do: this one is new then.
    const kept = join(w.runner.folder, '..', 'viewer/another', before, 'play');
    mkdirSync(kept, { recursive: true });
    writeFileSync(join(kept, '1-1.json'), JSON.stringify({ functions: [] }));
    const { stdout } = start(w, 'viewer', w.commit, 'play', '1-1', '--base', before);
    expect(stdout).toContain(`The frames are held against each runner's own at ${before.slice(0, 9)}.`);
    // The run had something to play in every set, and its list says so.
    expect(readFileSync(join(w.runner.folder, '..', 'viewer/second', w.commit, 'play/nothing.txt'), 'utf-8')).toBe('');
    // The report that is made again refuses it too.
    const head = git(w.checkout, 'rev-parse', 'HEAD~1');
    rmSync(join(w.runner.folder, '..', 'viewer/another'), { recursive: true });
    expect(start(w, 'share', w.commit, 'play', '1-1', '--base', head).stderr).toContain(`Kept of the play: ${w.commit.slice(0, 9)}`);
  });

  it('say so where a row was not measured there, and where what was seen cannot be noted', () => {
    const w = viewerWorld();
    const kept = join(w.runner.folder, '..', 'viewer');
    mkdirSync(w.out, { recursive: true });
    const again = (functions: object[], base?: object[]) => {
      for (const [commit, those] of [[w.commit, functions], ['b'.repeat(40), base ?? functions]] as const) {
        mkdirSync(join(kept, 'one', commit, 'play'), { recursive: true });
        writeFileSync(join(kept, 'one', commit, 'play/1-1.json'), JSON.stringify({ madeOn: 'one: x', commit, functions: those }));
      }
      return shareAgain({ checkout: w.checkout, commit: w.commit, stage: 'play', sets: ['1-1'], kept, audit: 0, slow: 'all', out: w.out, base: 'b'.repeat(40) }, ['one']);
    };
    const good = [1, 2].map((n) => ({ function: n, verdict: 'plays', fps: { worst: 60 } }));
    expect(again(good).toLookAt).toBe(false);
    // A first figure under twice the bar, and a row whose page died, each alone.
    expect(again([good[0], { ...good[1], afterAnother: { worst: 5 } }], good).toLookAt).toBe(true);
    const died = again([good[0], { function: 2, verdict: 'plays', reason: 'the page closed' }]);
    expect(died).toMatchObject({ toLookAt: true, text: expect.stringMatching(/Not measured there[^]*- 1-1 fn 2, on one: the page closed/) });
    // A run from before here.json named the machines.
    const { machines, ...here } = JSON.parse(readFileSync(join(w.out, 'here.json'), 'utf-8'));
    expect(machines).toEqual({ '1-1': ['one'] });
    writeFileSync(join(w.out, 'here.json'), JSON.stringify({ ...here, then: [] }));
    const { stdout, status } = start(w, 'take', w.out);
    expect(stdout).toMatch(/What the runners' pages showed is not noted in data\/viewer-seen\.json/);
    expect(status).toBe(1);
  });

  it('give the main machine its list of the rows known beforehand when they start, not only when they are done', () => {
    const w = viewerWorld();
    const file = join(w.checkout, 'data/panel/1-1.json');
    writeFileSync(file, readFileSync(file, 'utf-8').replace('"worst":60', '"worst":12'));
    git(w.checkout, 'commit', '-qam', 'a slow row');
    const { stdout } = start(w, 'viewer', git(w.checkout, 'rev-parse', 'HEAD'), 'play', '1-1');
    expect(stdout.split('second: done in')[0]).toContain('here-first.json');
    expect(stdout).toMatch(/this machine can play 1 rows meanwhile/);
    expect(JSON.parse(readFileSync(join(w.out, 'here-first.json'), 'utf-8'))).toEqual(['1-1 1']);
  });

  it('name a set whose run broke off, and one with no stored record', () => {
    const w = viewerWorld();
    writeFileSync(join(w.runner.folder, 'breaks'), '1-1');
    const { stdout, status } = start(w, 'viewer', w.commit, 'play', '1-1', '3-1');
    expect(stdout).toMatch(/No record came back for 1 sets:\*\* 1-1/);
    expect(stdout).not.toMatch(/2-1/);
    expect(status).toBe(1);
    expect(readFileSync(join(w.out, 'second/log.txt'), 'utf-8')).toMatch(/1-1: .*the page went/);
  });

  it('say first, and at the top of the report, that the step before was not taken', () => {
    const w = viewerWorld();
    const functions = [{ does: 'lifts the bed', mechanisms: ['lever'], control: 'p1', moves: ['p2'] }];
    writeFileSync(join(w.checkout, 'data/sets/1-1.json'), JSON.stringify({ set: '1-1', curated: { model: '1-1 Car.mpd', functions }, generated: { seconds: 1, functions: [{ result: 'works', turned: [[1, 1]] }] } }));
    git(w.checkout, 'commit', '-qam', 'a set with a row, and no sweep of it');
    const { stdout, status } = start(w, 'viewer', git(w.checkout, 'rev-parse', 'HEAD'), 'play', '1-1');
    const words = 'the sweep records of 1 of 1 sets (none there) were made at a commit with other code. They leave out 1 rows';
    expect(stdout.split(words)).toHaveLength(3);
    expect(stdout.indexOf(words)).toBeLessThan(stdout.indexOf('second: play of 1 sets'));
    expect(stdout.lastIndexOf(words)).toBeLessThan(stdout.indexOf('| Machine | Pages at once |'));
    expect(status).toBe(1);
  });

  it('are not played where the browser draws in software, or by a runner that may not', () => {
    const w = viewerWorld();
    writeFileSync(join(w.runner.folder, 'software'), '');
    const { stdout, status } = start(w, 'viewer', w.commit, 'play');
    expect(stdout).toMatch(/its browser can't play the viewer: it draws in software \(SwiftShader\)/);
    expect(stdout).toMatch(/No record came back for 3 sets/);
    expect(status).toBe(1);
    w.runner.uses.pop();
    expect(start(w, 'viewer', w.commit, 'play').stdout).toMatch(/left out: it may not be used for the viewer/);
  });

  it.concurrent('are stopped with their server when the dispatcher goes', async () => {
    const w = viewerWorld();
    writeFileSync(join(w.runner.folder, 'stay'), '');
    const transport = transportOf(w.runner);
    await transport.push(w.checkout, w.commit);
    const runner = transport.start('job');
    runner.stdin!.write(`${JSON.stringify({ commit: w.commit, kind: 'viewer', stage: 'play', sets: ['1-1', '2-1', '3-1'], processes: 2, minutes: 5 })}\n`);
    let said = '';
    const pids = () => [...said.matchAll(/pid (\d+)/g)].map((m) => Number(m[1]));
    await new Promise<void>((resolve) => {
      runner.stdout!.on('data', (d) => {
        said += d;
        if (pids().length === 5) runner.stdin!.end(); // the server's, and two sets' with their browsers
      });
      runner.on('close', () => resolve());
    });
    expect(said).toMatch(/the job was stopped: its connection closed/);
    expect(pids()).toHaveLength(5);
    expect(said).toMatch(/2 processes of its browsers were still there/);
    for (const pid of pids()) expect(() => process.kill(pid, 0)).toThrow();
  });

  it.concurrent('are ended by the next job where the runner itself was killed', async () => {
    const w = viewerWorld();
    writeFileSync(join(w.runner.folder, 'stay'), '');
    const transport = transportOf(w.runner);
    await transport.push(w.checkout, w.commit);
    const runner = transport.start('job');
    runner.stdin!.write(`${JSON.stringify({ commit: w.commit, kind: 'viewer', stage: 'play', sets: ['1-1'], processes: 1, minutes: 5 })}\n`);
    let said = '';
    const pids = () => [...said.matchAll(/pid (\d+)/g)].map((m) => Number(m[1]));
    await new Promise<void>((resolve) => {
      runner.stdout!.on('data', (d) => {
        said += d;
        if (pids().length === 3) runner.kill('SIGKILL');
      });
      runner.on('exit', () => resolve());
    });
    for (const pid of pids()) expect(process.kill(pid, 0)).toBe(true);
    // Any job, not one in the viewer only.
    expect(start(w, 'tests', w.commit).stdout).toMatch(/tests passed/);
    expect(readFileSync(join(w.out, 'second/log.txt'), 'utf-8')).toMatch(/processes of a viewer's run that was killed were still there/);
    for (const pid of pids()) expect(() => process.kill(pid, 0)).toThrow();
  });

  it('are jobs of a kind of their own, with a run that is known', () => {
    const job: Job = { commit: 'a'.repeat(40), kind: 'viewer', stage: 'sweep', sets: ['1-1'], processes: 1, minutes: 5 };
    expect(wrongWith(job)).toBeNull();
    expect(wrongWith({ ...job, sets: [] })).toMatch(/no sets/);
    for (const stage of [undefined, 'all', 'toString', '../sweep']) expect(wrongWith({ ...job, stage })).toMatch(/none of the viewer's runs/);
    expect(wrongWith({ ...job, angle: 'metal --no-sandbox' })).toMatch(/plain word/);
  });

  it('are compared by their verdicts alone, whatever the run', () => {
    const differ = (stage: string, stored: object, there: object) => differences(stage, '1-1', stored, there, 'm').differ.map((d) => [d.what, d.stored, d.there]);
    // Another reason or another frame figure is no difference.
    expect(differ('sweep', { functions: [{ function: 1, verdict: 'shown', fps: { worst: 60 } }] }, { functions: [{ function: 1, verdict: 'shown', fps: { worst: 2 } }] })).toEqual([]);
    expect(differ('play', { functions: [{ function: 1, verdict: 'does not play', reason: 'a' }] }, { functions: [{ function: 1, verdict: 'does not play', reason: 'b' }] })).toEqual([]);
    expect(differ('sweep', { functions: [{ function: 1, verdict: 'shown' }] }, { functions: [] })).toEqual([['function 1', 'shown', 'not there']]);
    const menu = (...passes: boolean[]) => ({ models: [{ model: 'M', rows: passes.map((p) => ({ name: 'Free wheels', passes: p, why: p ? null : 'nothing moved' })) }] });
    expect(differ('menu', menu(true, true), menu(true, false))).toEqual([['M: Free wheels (2)', 'passes', 'fails (nothing moved)']]);
    const pairs = (n: number, ...fails: { from: number; to: number; why: string }[]) => ({ models: [{ model: 'M', rows: [1, 2], pairs: n, fails }] });
    expect(differ('pairs', pairs(2), pairs(2, { from: 1, to: 2, why: 'it did not start' }))).toEqual([['M: function 1, then 2', 'passes', 'fails (it did not start)']]);
    expect(differ('pairs', pairs(2), pairs(1))).toEqual([['M: pairs played', '2', '1']]);
    // A pair that its record calls blocked has a verdict of its own; what blocks it counts, how far the control went does not.
    const stop = (went: number, piece: string) => ({ from: 1, to: 2, controls: [{ control: 'p5 3700', went, alone: 213, stops: [{ met: ['p38 3004', 'p5 3700'], of: [piece, 'p5'], why: 'left' as const }] }] });
    const words = (went: string) => `blocked (p5 3700 goes ${went} of 213.0 LDU: p38 3004 meets p5 3700)`;
    const listed = (blocked: ReturnType<typeof stop>[]) => ({ models: [{ model: 'M', rows: [1, 2], pairs: 2, fails: [], blocked, once: [] }] });
    expect(differ('pairs', listed([stop(1.3, 'p36')]), listed([stop(2, 'p36')]))).toEqual([]);
    expect(differ('pairs', listed([]), listed([stop(1.3, 'p36')]))).toEqual([['M: function 1, then 2', 'passes', words('1.3')]]);
    expect(differ('pairs', listed([stop(1.3, 'p36')]), listed([]))).toEqual([['M: function 1, then 2', words('1.3'), 'passes']]);
    expect(differ('pairs', listed([stop(1.3, 'p36')]), listed([stop(1.3, 'p7')]))).toEqual([['M: function 1, then 2', words('1.3'), words('1.3')]]);
    expect(differ('pairs', pairs(2, { from: 1, to: 2, why: 'it did not start' }), listed([stop(1.3, 'p36')]))).toEqual([['M: function 1, then 2', 'fails (it did not start)', words('1.3')]]);
    // A record from before such pairs were listed could not tell: that is no difference.
    expect(differences('pairs', '1-1', pairs(2), listed([stop(1.3, 'p36')]), 'm')).toEqual({ differ: [], same: 1, untold: [{ set: '1-1', what: 'M: function 1, then 2', stored: 'it could not tell', there: words('1.3'), machine: 'm' }] });
    expect(differ('locomotion', { passes: true, fails: [] }, { passes: false, fails: ['push'] })).toEqual([['the set', 'passes', 'fails: push']]);
    expect(differ('locomotion', { passes: null, fails: [] }, { passes: null, fails: [] })).toEqual([]);
  });

  it('tells in the report which pairs of rows are blocked, and which failed once and passed when played again', () => {
    const blocked = [{ from: 1, to: 2, controls: [{ control: 'p5 3700', went: 1.3, alone: 213, stops: [{ met: ['p38 3004', 'p5 3700'], of: ['p36', 'p5'], why: 'left' }] }] }];
    const once = [{ from: 2, to: 1, why: 'it did not start', load: 3, tries: 2 }];
    const record = (lists: object) => ({ models: [{ model: 'M', rows: [1, 2], pairs: 2, fails: [], ...lists }] });
    const compared = (was: object, now: object) =>
      compareRecords({ stage: 'pairs', sets: ['1-1'], stored: new Map([['1-1', record(was)]]) as ViewerRecords, found: [{ machine: 'm', records: new Map([['1-1', record(now)]]) as ViewerRecords, before: new Map() }], nothing: [], first: [], audit: 0 });
    const report = (c: ReturnType<typeof compared>) => viewerReport('pairs', c, [], { first: '', then: '', take: '' });
    // Against an older record, which could tell neither: no verdict differs, and the set is played here, so that its record says it.
    const old = compared({}, { blocked, once });
    expect([old.differ, old.same]).toEqual([[], 1]);
    expect(old.then).toEqual([{ set: '1-1', row: null, why: 'a pair is blocked, and the stored record could not tell' }]);
    expect(report(old)).toContain('| 1-1 | M: function 1, then 2 | it could not tell | blocked (p5 3700 goes 1.3 of 213.0 LDU: p38 3004 meets p5 3700) | m |');
    expect(report(old)).toContain('| 1-1 | M: function 2, then 1 | passes, or failed once: it could not tell | failed 1 of 2 tries: it did not start | m |');
    // Failing once is a report only: no difference, and nothing to play here.
    const flaky = compared({ blocked, once: [] }, { blocked, once });
    expect([flaky.differ, flaky.untold, flaky.then]).toEqual([[], [], []]);
    expect(report(flaky)).toContain('| 1-1 | M: function 2, then 1 | passes | failed 1 of 2 tries: it did not start | m |');
    expect(report(compared({ blocked: [], once }, { blocked: [], once: [] }))).toContain('| 1-1 | M: function 2, then 1 | failed 1 of 2 tries: it did not start | passes | m |');
    expect(report(compared({ blocked, once: [] }, { blocked, once: [] }))).not.toMatch(/Blocked|Failed once/);
  });
});

describe("what this machine plays after the runners", () => {
  const row = (n: number, verdict = 'plays', worst = 60) => ({ function: n, verdict, fps: { worst } });
  const records = (sets: Record<string, object[]>): ViewerRecords => new Map(Object.entries(sets).map(([set, functions]) => [set, { commit: 'old', date: 'then', mode: 'm', functions }])) as ViewerRecords;

  it('begins with the rows of few frames and those that differ by chip', () => {
    const stored = records({ '854-1': [row(1), row(2)], '9-1': [row(1, 'plays', 19), row(2, 'plays', 20), { ...row(3), afterAnother: { worst: 12 } }] });
    expect(knownHere('play', ['854-1', '9-1', '7-1'], stored).map((h) => [h.set, h.row])).toEqual([['854-1', 'function 1'], ['9-1', 'function 1'], ['9-1', 'function 3']]);
    // A run without rows plays the set.
    expect(knownHere('locomotion', ['854-1'], new Map([['854-1', { passes: true }]]))).toMatchObject([{ set: '854-1', row: null }]);
  });

  it('compares only the frames that both records measured', () => {
    const stored = records({ '1-1': [row(1), row(2), row(3)] });
    const before = records({ '1-1': [row(1), { ...row(2), afterAnother: { worst: 50 } }, row(3)] });
    // Row 1 has a figure after another row for the first time, a good one; row 2 fell there; row 3 has a new one and fell in the other.
    const there = records({ '1-1': [{ ...row(1), afterAnother: { worst: 20 } }, { ...row(2), afterAnother: { worst: 30 } }, { ...row(3, 'plays', 35), afterAnother: { worst: 25 } }] });
    const o = { stage: 'play', sets: ['1-1'], stored, nothing: [], first: [], audit: 0 };
    const c = compareRecords({ ...o, found: [{ machine: 'm', records: there, before }], random: () => 0.99 });
    expect(c.then.map((h) => [h.row, h.why])).toEqual([
      ['function 2', 'its frames on m fell from 50 to 30'],
      ['function 3', 'its frames on m fell from 60 to 35'],
    ]);
  });

  it('plays and names a row that has a figure under twice the bar for the first time', () => {
    const stored = records({ '1-1': [row(1), row(2), row(3)], '2-1': [row(1)] });
    const before = records({ '1-1': [row(1), { function: 2, verdict: 'plays' }, row(3)] });
    const there = records({ '1-1': [{ ...row(1), afterAnother: { worst: 5 } }, row(2, 'plays', 19), row(3)], '2-1': [row(1, 'plays', 12)] });
    const o = { stage: 'play', sets: ['1-1', '2-1'], stored, nothing: [], first: [], audit: 0 };
    const c = compareRecords({ ...o, found: [{ machine: 'm', records: there, before }] });
    expect(c.then.map((h) => [h.set, h.row, h.why])).toEqual([
      ['1-1', 'function 1', 'its first figure on m is 5 frames in its worst second after another row'],
      ['1-1', 'function 2', 'its first figure on m is 19 frames in its worst second'],
      ['2-1', 'function 1', 'its first figure on m is 12 frames in its worst second'],
    ]);
    const report = viewerReport('play', c, [], { first: '', then: '', take: '' });
    expect(report).toContain('- 1-1 function 1 on m: 5 frames in its worst second after another row');
    expect(report).toContain('3 a first figure on a runner under 20 frames a second');
  });

  it('holds a machine without a gate before against the stored figures: each row that is slow there and not as stored is played and named', () => {
    const stored = records({ '1-1': [{ ...row(1), afterAnother: { worst: 30 } }, row(2, 'plays', 20), row(3, 'plays', 19), row(4), { function: 5, verdict: 'plays' }] });
    const there = records({ '1-1': [{ ...row(1), afterAnother: { worst: 5 } }, { ...row(2, 'plays', 19), afterAnother: { worst: 18 } }, row(3, 'plays', 3), row(4, 'plays', 20), row(5, 'plays', 12)] });
    const o = { stage: 'play', sets: ['1-1'], stored, nothing: [], first: [], audit: 0 };
    const c = compareRecords({ ...o, found: [{ machine: 'new', records: there, before: new Map() }] });
    // Function 3 is stored slow: this machine plays it anyhow.
    expect(c.then.map((h) => [h.row, h.why])).toEqual([
      ['function 1', 'its first figure on new is 5 frames in its worst second after another row, stored 30'],
      ['function 2', 'its first figure on new is 19 frames in its worst second, stored 20'],
      ['function 5', 'its first figure on new is 12 frames in its worst second'],
    ]);
    expect(c.slowFirst).toContain('1-1 function 2 on new: 19 frames in its worst second, stored 20');
    // Where no gate before is named, no frames are compared. Such rows are counted, and that is all.
    expect(compareRecords({ ...o, found: [{ machine: 'new', records: there, before: null }] })).toMatchObject({ slowFirst: [], then: [], slowUncompared: 3 });
  });

  it('plays a row that no page measured there, though its verdict is the stored one', () => {
    const stored = records({ '1-1': [row(1, 'not shown'), row(2, 'not shown')] });
    const there = records({ '1-1': [{ function: 1, verdict: 'not shown', why: 'the sweep failed: the page closed' }, row(2, 'not shown')] });
    const c = compareRecords({ stage: 'sweep', sets: ['1-1'], stored, nothing: [], first: [], audit: 0, found: [{ machine: 'm', records: there, before: new Map() }] });
    expect(c).toMatchObject({ differ: [], then: [{ set: '1-1', row: 'function 1', why: 'no page measured it there, though its verdict is the stored one' }] });
    expect(c.then).toHaveLength(1);
  });

  it('plays a row of Play again that was not finished there in its time, whatever is stored of it', () => {
    const late = (n: number) => ({ function: n, verdict: 'not finished', reason: 'p9 came to 5 ends of 6 within 120 s, and it was still going', fps: { worst: 12 } });
    const c = compareRecords({ stage: 'play', sets: ['1-1'], stored: records({ '1-1': [row(1), late(2), row(3)] }), nothing: [], first: [], audit: 0, found: [{ machine: 'm', records: records({ '1-1': [late(1), late(2), row(3)] }), before: new Map() }] });
    expect(c.then.map((h) => [h.row, h.why])).toEqual([['function 1', 'its verdict differs'], ['function 2', 'no page measured it there, though its verdict is the stored one']]);
  });

  it("names the rows of Play that are slower than in the machine's last round, and how far each push went", () => {
    const fps = (n: number, median: number, worst: number, gaps200: number, more = {}) => ({ function: n, verdict: 'plays', fps: { median, worst, gaps200 }, ...more });
    const before = records({ '1-1': [fps(1, 40, 20, 0), fps(2, 40, 20, 0), fps(3, 40, 20, 1), fps(4, 40, 10, 0), { ...fps(5, 12, 8, 0), afterAnother: { median: 30, worst: 20, gaps200: 0 } }] });
    const now = records({ '1-1': [fps(1, 31, 10, 2), fps(2, 30, 20, 0), fps(3, 40, 20, 4), fps(4, 40, 9, 0), { ...fps(5, 12, 7, 0), afterAnother: { median: 30, worst: 9, gaps200: 0 } }, fps(6, 5, 1, 9, { runs: [{ reached: 1 }, { reached: 0.8 }] })] });
    const { lines, table } = speedsOf([{ machine: 'm', records: now, before }]);
    expect(lines).toEqual([
      '**Speed against the last round on the same machine:** 6 figures compared, 4 slower; 1 have none of that machine to be compared with. Every one is in speeds.md.',
      '',
      '- 1-1 function 2 (m): middle value from 40 to 30',
      '- 1-1 function 3 (m): gaps from 1 to 4',
      '- 1-1 function 4 (m): worst second from 10 to 9',
      '- 1-1 function 5 after another row (m): worst second from 20 to 9',
      '',
      "**How far each pushed row's push went, by run (1: as far as asked), 1 rows:**",
      '',
      '- 1-1 function 6: 1, 0.8',
    ]);
    expect(table.trim().split('\n')).toHaveLength(2 + 7);
    // A machine that was busier in one round than in the other tells nothing of the code.
    const at = (load: number) => records({ '1-1': [{ function: 1, verdict: 'plays', fps: { median: 40, worst: 20, gaps200: 0, load } }] });
    expect(speedsOf([{ machine: 'm', records: at(8.7), before: at(2.9) }]).lines[2]).toBe('- m: load 2.9 then, 8.7 now. **Not alike: these rows say nothing about the code**');
    expect(speedsOf([{ machine: 'm', records: at(3.2), before: at(2.9) }]).lines[2]).toBe('- m: load 2.9 then, 3.2 now');
  });

  it('goes on with what differs, what lost a third of its frames, what is missing, and an audit', () => {
    const stored = records({ '1-1': [row(1), row(2, 'does not play'), row(3), row(4)], '2-1': [row(1)], '3-1': Array.from({ length: 20 }, (_, i) => row(i + 1)) });
    const there = records({ '1-1': [row(1), row(2), row(3, 'plays', 40), row(4, 'plays', 41)], '3-1': Array.from({ length: 20 }, (_, i) => row(i + 1)), '4-1': [row(1)] });
    const before = records({ '1-1': [row(1), row(2), row(3), row(4)] });
    const o = { stage: 'play', sets: ['1-1', '2-1', '3-1', '4-1', '5-1'], stored, nothing: ['5-1'], first: [{ set: '1-1', row: 'function 1', why: 'known' }], audit: 0.1 };
    const c = compareRecords({ ...o, found: [{ machine: 'm', records: there, before }], random: () => 0 });
    expect(c.then.map((h) => [h.set, h.row, h.why])).toEqual([
      ['1-1', 'function 2', 'its verdict differs'], // a gain too
      ['1-1', 'function 3', 'its frames on m fell from 60 to 40'],
      ['4-1', null, 'no stored record'],
      ['2-1', null, 'no record came back'],
      ['1-1', 'function 4', 'audit'],
      ['3-1', 'function 1', 'audit'],
      ['3-1', 'function 2', 'audit'],
    ]);
    // By chance: another draw takes others.
    expect(compareRecords({ ...o, found: [{ machine: 'm', records: there, before }], random: () => 0.99 }).then.at(-1)).toMatchObject({ set: '3-1', row: 'function 18' });
    // A row that stood at no frames both times has not fallen.
    const still = records({ '1-1': [row(5, 'plays', 0)] });
    expect(compareRecords({ ...o, sets: ['1-1'], stored: still, first: [], found: [{ machine: 'm', records: still, before: still }], audit: 0 }).then).toEqual([]);
    // Without a gate before, no frames are judged.
    expect(compareRecords({ ...o, found: [{ machine: 'm', records: there, before: new Map() }], audit: 0 }).then.some((h) => h.why.startsWith('its frames'))).toBe(false);
  });

  it('takes fewer of the slow rows once a runner has frames of its own to compare with', () => {
    const slow = (worst: number[]) => records({ '1-1': worst.map((w, i) => row(i + 1, 'plays', w)) });
    //                       at the bar  not moved  up     down   fast   no frames before
    const stored = slow([12, /*       */ 13, /*  */ 4, /**/ 15, /**/ 30, /**/ 5]);
    const before = slow([20, 21, 10, 20, 30]);
    const there = slow([20, 20, 11, 18, 25, 9]);
    const first = knownHere('play', ['1-1'], stored, 'moved');
    expect(first.map((h) => h.row)).toEqual(['function 1']);
    const c = compareRecords({ stage: 'play', sets: ['1-1'], stored, nothing: [], first, audit: 0, slow: 'moved', found: [{ machine: 'm', records: there, before }] });
    expect(c.then.map((h) => [h.row, h.why])).toEqual([
      ['function 3', 'stored slow, and its frames on m moved from 10 to 11'],
      ['function 4', 'stored slow, and its frames on m moved from 20 to 18'],
      ['function 6', 'stored slow, and the runner has no frames of its own to compare with'],
    ]);
  });

  it('is told to the scripts as rows, or as whole sets', () => {
    const rows = [{ set: '1-1', row: 'function 3', why: '' }, { set: '1-1', row: 'roll', why: '' }, { set: '2-1', row: null, why: '' }];
    expect(onlyList(rows, new Map([['2-1', 2]]))).toEqual(['1-1 3', '1-1 roll', '2-1 1', '2-1 2', '2-1 roll']);
    expect(commandHere('sweep', rows, '/o/x.json', '/o/x')).toBe('KB_SWEEP_ONLY="/o/x.json" KB_SWEEP_OUT="/o/x" npx tsx scripts/drags/sweep.ts http://localhost:5174 --jobs 2 --shift --listed --force');
    expect(commandHere('locomotion', rows, '/o/x.json', '/o/x')).toBe('KB_LOCOMOTE_ALLROWS=1 npx tsx scripts/drags/locomote.ts http://localhost:5174 1-1 2-1');
    expect(commandHere('pairs', rows, '/o/x.json', '/o/x')).toBe('npx tsx scripts/drags/switch.ts http://localhost:5174 1-1 2-1 --pairs');
  });

  it('is put into a record row by row, and each row says where its figures are from', () => {
    const stored = { commit: 'old', date: 'then', functions: [row(1), row(3)], roll: { worst: 15 } };
    const now = takeRows(stored, { commit: 'new', date: 'now', functions: [row(1, 'plays', 9), row(2), row(3, 'does not play')], roll: { worst: 5 } }, ['function 1', 'function 2'], 'a mac');
    const [old, fresh] = [{ commit: 'old', date: 'then', machine: 'a mac' }, { commit: 'new', date: 'now', machine: 'a mac' }];
    expect(now).toEqual({ commit: 'old', date: 'then', functions: [{ ...row(1, 'plays', 9), from: fresh }, { ...row(2), from: fresh }, { ...row(3), from: old }], roll: { worst: 15, from: old } });
    // A row keeps where it is from at the next gate.
    expect(takeRows(now, { commit: 'newer', date: 'later', functions: [row(3)] }, ['function 3'], 'a mac').functions!.map((f) => f.from!.commit)).toEqual(['new', 'new', 'newer']);
  });

  it('has the whole set played here where something came between two rows there, and keeps it where single rows are played', () => {
    const aside = (when: string) => ({ when, errors: [{ kind: 'thrown', words: 'x is null', times: 1 }] });
    const plain = { commit: 'old', date: 'then', functions: [row(1), row(2)] };
    const then = (was: object, is: object) => compareRecords({ stage: 'play', sets: ['1-1'], stored: new Map([['1-1', was]]) as ViewerRecords, nothing: [], first: [], audit: 0, found: [{ machine: 'm', records: new Map([['1-1', is]]) as ViewerRecords, before: new Map() }] });
    const c = then(plain, { ...plain, asides: [aside('before fn 2')] });
    expect(c.then.map((h) => [h.set, h.row])).toEqual([['1-1', null]]);
    expect(c.differ).toMatchObject([{ set: '1-1', stored: 'nothing', there: 'between two rows: the page threw "x is null"' }]);
    expect(then({ ...plain, asides: [aside('before fn 1')] }, { ...plain, asides: [aside('before fn 2')] }).then).toEqual([]);
    const now = takeRows({ ...plain, asides: [aside('before fn 1')] }, { commit: 'new', date: 'now', functions: [row(2)], asides: [aside('before fn 1'), aside('before fn 2')] }, ['function 2'], 'a mac');
    expect(now.asides!.map((a) => a.when)).toEqual(['before fn 1', 'before fn 2']);
    const loop = (from: string) => ({ model: 'x', loop: `the loop from ${from}`, faults: ['it has no path'] });
    expect(takeRows({ ...plain, openedLoops: [loop('p1')] }, { commit: 'new', date: 'now', functions: [row(2)], openedLoops: [loop('p2')] }, ['function 2'], 'a mac').openedLoops).toEqual([loop('p1'), loop('p2')]);
  });

  it('puts a roll played anew in with both of its own measures', () => {
    const roll = (worst: number) => ({ worst });
    const slow = { commit: 'old', date: 'then', functions: [row(1)], roll: roll(8), rollFirst: roll(7), rollAgain: roll(8) };
    const played = { commit: 'new', date: 'now', functions: [row(1)], roll: roll(6), rollFirst: roll(5), rollAgain: roll(6) };
    expect(takeRows(slow, played, ['roll'], 'a mac')).toMatchObject({ roll: { worst: 6 }, rollFirst: { worst: 5 }, rollAgain: { worst: 6 } });
    const { rollFirst: _, rollAgain: __, ...once } = played;
    const now = takeRows(slow, once, ['roll'], 'a mac');
    expect(['rollFirst' in now, 'rollAgain' in now]).toEqual([false, false]);
    expect(takeRows(slow, played, ['function 1'], 'a mac')).toMatchObject({ roll: { worst: 8 }, rollFirst: { worst: 7 }, rollAgain: { worst: 8 } });
  });

  it('is compared with what the runners found where it is an audit', () => {
    const top = mkdtempSync(join(tmpdir(), 'runners-take-'));
    folders.push(top);
    for (const folder of ['data/panel', 'here']) mkdirSync(join(top, folder), { recursive: true });
    const stored = records({ '1-1': [row(1), row(2), row(3)], '2-1': [row(1)] });
    for (const [set, record] of stored) writeFileSync(join(top, 'data/panel', `${set}.json`), JSON.stringify(record));
    writeFileSync(join(top, 'here/1-1.json'), JSON.stringify({ commit: 'new', date: 'now', mode: 'm', functions: [row(1), row(2, 'does not play')], asides: [{ when: 'before fn 2', errors: [{ kind: 'thrown', words: 'x is null', times: 1 }] }] }));
    writeFileSync(join(top, 'here/2-1.json'), JSON.stringify({ commit: 'new', date: 'now', mode: 'another', functions: [row(1)] }));
    const audit = (set: string, n: number) => ({ set, row: `function ${n}`, why: 'audit', audit: true as const, there: 'plays' });
    const { text, toLookAt } = take({ checkout: top, stage: 'play', stored, lists: [{ rows: [audit('1-1', 1), audit('1-1', 2), audit('1-1', 3), audit('2-1', 1)], folder: join(top, 'here') }] });
    expect(text).toMatch(/play: 2 rows played here, 1 verdicts not as the commit stores them/);
    expect(text).toMatch(/- 1-1: nothing, now between two rows: the page threw "x is null"/);
    expect(text).toMatch(/Audit: 2 played, 1 not as on the runner/);
    expect(text).toMatch(/- 1-1 function 2: plays on the runner, does not play here/);
    expect(text).toMatch(/- 1-1 function 3: not played here/);
    expect(text).toMatch(/- 2-1: its stored record was made in another way/);
    expect(text).toMatch(/\| 2 \| new \|\n\| 2 \| old \|/);
    expect(toLookAt).toBe(true);
    expect(JSON.parse(readFileSync(join(top, 'data/panel/1-1.json'), 'utf-8')).functions.map((f: { verdict: string }) => f.verdict)).toEqual(['plays', 'does not play', 'plays']);
    expect(JSON.parse(readFileSync(join(top, 'data/panel/2-1.json'), 'utf-8'))).toEqual(stored.get('2-1'));
  });
});

describe('a run that is a report only', () => {
  const row = (n: number, verdict = 'shown') => ({ function: n, verdict, fps: { worst: 5 } });
  const madeOn = "a runner: its verdicts count, its frame figures are that machine's";

  it('gives the main machine nothing to play, and compares the functions it played alone', () => {
    const stored = new Map([['1-1', { functions: [row(1), row(2), row(3)] }]]) as ViewerRecords; // played by floor-all
    // Slow rows, a chip row and another verdict: any other run has this machine play them.
    expect(knownHere('floor', ['1-1', '8859-1'], new Map([...stored, ['8859-1', { functions: [row(4)] }]]) as ViewerRecords)).toEqual([]);
    const there = new Map([['1-1', { functions: [row(1), row(3, 'not shown')] }], ['2-1', { functions: [row(1)] }]]) as ViewerRecords;
    const c = compareRecords({ stage: 'floor', sets: ['1-1', '2-1', '3-1'], stored, found: [{ machine: 'a runner', records: there, before: new Map() }], nothing: ['3-1'], first: [], audit: 1 });
    expect(c.then).toEqual([]);
    expect(c).toMatchObject({ same: 1, fresh: ['2-1'], missing: [], differ: [{ set: '1-1', what: 'function 3', stored: 'shown', there: 'not shown', machine: 'a runner' }] });
    // The run of the named functions has nothing to play in a set of which the run of all of them left a record. That is no record lost.
    const none = (stage: string) => compareRecords({ stage, sets: ['1-1'], stored, found: [], nothing: ['1-1'], first: [], audit: 0 }).missing;
    expect(none('floor')).toEqual([]);
    expect(none('floor-all')).toEqual(['1-1']);
    const report = viewerReport('floor', c, [], { first: '', then: '', take: 'the command that takes them' });
    expect(report).toMatch(/A report only:\*\* this machine plays none of it/);
    expect(report).toContain('```bash\nthe command that takes them\n```');
    expect(report).not.toMatch(/This machine plays \d/);
  });

  it('puts the records of the runners into data/, each with its machine, and says which functions it takes away', () => {
    const top = mkdtempSync(join(tmpdir(), 'runners-report-'));
    folders.push(top);
    const write = (path: string, what: object) => {
      mkdirSync(join(top, path, '..'), { recursive: true });
      writeFileSync(join(top, path), JSON.stringify(what));
      return join(top, path);
    };
    const loop = { loop: 'the loop of 40 links from p1', standing: 0, widest: 1, travel: 9, readings: 5 };
    const now = { madeOn, commit: 'new', functions: [{ ...row(1), B: [{ loops: [loop] }], errors: [{ kind: 'not drawn', words: 'a', times: 1 }] }] };
    write('data/viewer-floor/1-1.json', { madeOn, commit: 'old', functions: [row(1), row(2), row(3)] });
    const files = { '1-1': write('kept/1-1.json', now), '2-1': write('kept/2-1.json', now), '3-1': write('kept/3-1.json', { functions: [row(1)] }), '4-1': join(top, 'kept/4-1.json') };
    const { text, toLookAt } = takeReport({ checkout: top, commit: 'new', stage: 'floor', sets: Object.keys(files), missing: [], files });
    expect(text).toMatch(/floor: 2 records put into .*data\/viewer-floor, made on a runner\./);
    expect(text).toContain('- 1-1: function 2, 3');
    expect(text).toContain('- 3-1: it does not say which machine made it');
    expect(text).toMatch(/- 4-1: there is no /);
    expect(toLookAt).toBe(true);
    expect(readdirSync(join(top, 'data/viewer-floor')).sort()).toEqual(['1-1.json', '2-1.json']);
    for (const set of ['1-1', '2-1']) expect(JSON.parse(readFileSync(join(top, 'data/viewer-floor', `${set}.json`), 'utf-8'))).toEqual(now);
    // What its page showed is noted, and the other run on the floor leaves it there, though it writes over the record. A row that no
    // page measured is named.
    const seen = { commit: 'new', machine: 'a runner', loops: [{ loop: loop.loop, standing: 0, widest: 1, readings: 5, by: ['fn 1'] }], silent: [{ words: 'not drawn "a"' }] };
    takeReport({ checkout: top, commit: 'newer', stage: 'floor-all', sets: ['1-1'], missing: [], files: { '1-1': write('kept/all.json', { madeOn, functions: [{ ...row(2), B: [] }] }) } });
    expect(JSON.parse(readFileSync(join(top, 'data/viewer-seen.json'), 'utf-8'))).toEqual({ floor: { '1-1': seen, '2-1': seen }, 'floor-all': { '1-1': { commit: 'newer', machine: 'a runner' } } });
    const died = takeReport({ checkout: top, commit: 'newest', stage: 'floor-all', sets: ['1-1'], missing: [], files: { '1-1': write('kept/all.json', { madeOn, functions: [{ ...row(2), B: [] }, { function: 3, verdict: 'not shown', why: 'the sweep failed: x' }, { ...row(4), B: [{}, { motorGuard: 'the motor did not start' }] }] }) } });
    expect(died).toMatchObject({ toLookAt: true, text: expect.stringMatching(/Not measured [^]*- 1-1 fn 3 \(on a runner: the sweep failed: x\)/) });
    expect(JSON.parse(readFileSync(join(top, 'data/viewer-seen.json'), 'utf-8'))['floor-all']).toEqual({ '1-1': { commit: 'newest', machine: 'a runner', notSeen: ['fn 3 (on a runner: the sweep failed: x)', 'fn 4 (on a runner: the motor did not start)'] } });
  });

  it('takes of two records of a set the one in which more was measured, and names what the other did not measure', () => {
    const top = mkdtempSync(join(tmpdir(), 'runners-report-'));
    folders.push(top);
    const write = (path: string, what: object) => {
      mkdirSync(join(top, path, '..'), { recursive: true });
      writeFileSync(join(top, path), JSON.stringify(what));
      return join(top, path);
    };
    const good = (n: number) => ({ function: n, verdict: 'shown', B: [] });
    const died = (n: number) => ({ function: n, verdict: 'not shown', why: 'the sweep failed: page.goto: net::ERR at http://10.0.0.7:5174/?m=x\nCall log: /Users/someone/x' });
    const one = write('one.json', { madeOn: 'one: x', commit: 'now', functions: [good(1), good(2)] });
    const two = write('two.json', { madeOn: 'two: x', commit: 'now', functions: [died(1), good(2), died(3)] });
    for (const files of [[one, two], [two, one]]) {
      const { text, toLookAt } = takeReport({ checkout: top, commit: 'now', stage: 'floor-all', sets: ['1-1'], missing: [], files: { '1-1': files } });
      expect(JSON.parse(readFileSync(join(top, 'data/viewer-floor/1-1.json'), 'utf-8')).madeOn).toBe('one: x');
      expect(text).toMatch(/Not measured by one of two runners[^]*- 1-1 fn 1, on two: the sweep failed/);
      expect(toLookAt).toBe(true);
      // Function 3 is in no record that was measured, and its error is kept without the address and the path.
      expect(JSON.parse(readFileSync(join(top, 'data/viewer-seen.json'), 'utf-8'))['floor-all']['1-1'].notSeen).toEqual(['fn 3 (on two: the sweep failed: page.goto: net::ERR at (an address))']);
    }
    // What the record that is taken did not measure is not measured, though the other runner did.
    const three = write('three.json', { madeOn: 'three: x', commit: 'now', functions: [died(1), good(2), good(3)] });
    takeReport({ checkout: top, commit: 'now', stage: 'floor', sets: ['1-1'], missing: [], files: { '1-1': [three, write('four.json', { madeOn: 'four: x', commit: 'now', functions: [good(1)] })] } });
    expect(JSON.parse(readFileSync(join(top, 'data/viewer-seen.json'), 'utf-8')).floor['1-1'].notSeen).toEqual(['fn 1 (on three: the sweep failed: page.goto: net::ERR at (an address))']);
  });

  it('knows the names of this machine and of the hosts in the list, whole and without their domain', () => {
    const top = mkdtempSync(join(tmpdir(), 'runners-names-'));
    folders.push(top);
    const list = join(top, 'runners.json');
    expect(computerNames(list)).toContain(hostname());
    writeFileSync(list, JSON.stringify({ runners: [{ name: 'one', host: 'big-pc.example.com' }, { name: 'two', host: '192.168.1.20' }, { name: 'three' }] }));
    expect(computerNames(list)).toEqual(expect.arrayContaining([hostname(), 'big-pc.example.com', 'big-pc', '192.168.1.20']));
    expect(computerNames(list)).not.toContain('192');
  });

  it('keeps of an error what tells nothing of a computer', () => {
    expect(plainly("\u001b[31mcannot read '/Users/some one/My Files/a.ts' or /home/x/b.ts:3:4, C:\\Users\\x\\c.ts, ~/d.ts\nsecond line")).toBe('cannot read (a path) or (a path) (a path) (a path)');
    expect(plainly('no answer from localhost:5174, 192.168.1.20:22, big-mac.local or file:///tmp/x')).toBe('no answer from (an address), (an address), (an address) or (an address)');
    expect(plainly('at /Users/x/Library/Application Support/Claude/y.ts')).not.toMatch(/Users|Claude/);
    // A path with spaces in no quotes, to its end and no further.
    expect(plainly('at /Users/x/Library/Application Support/Claude/y.ts')).toBe('at (a path)');
    expect(plainly('no such file /Users/some one/My Big Files/a file.ts:3, and/or the page closed')).toBe('no such file (a path) and/or the page closed');
    expect(plainly('from /home/x/a.ts to /home/some one/b.ts was too slow')).toBe('from (a path) to (a path) was too slow');
    // The names of computers, without a domain too.
    expect(plainly('getaddrinfo ENOTFOUND my-mac')).toBe('getaddrinfo ENOTFOUND (an address)');
    expect(plainly("Could not resolve host 'my-mac'")).toBe("Could not resolve host '(an address)'");
    expect(plainly('no answer from Big-Mac:5174, big-mac.example.com. or pc', ['big-mac', 'big-mac.example.com', 'pc'])).toBe('no answer from (an address):5174, (an address) or (an address)');
    expect(plainly('the big-macs of a pcb', ['big-mac', 'pc'])).toBe('the big-macs of a pcb');
    expect(plainly(`${hostname()} closed`)).toBe('(an address) closed');
    for (const words of ['the motor was cut off after 60 s', 'p12 came to 5 ends of 6 within 120 s', 'not every row and/or roll, at 3 LDU/s', 'it played 5 / 6 rounds', 'the page closed']) expect(plainly(words)).toBe(words);
  });

  it('keeps the fuller record of the same code, and names it, the sets that did not come back and those not asked for', () => {
    const top = mkdtempSync(join(tmpdir(), 'runners-report-'));
    folders.push(top);
    const write = (path: string, what: object) => {
      mkdirSync(join(top, path, '..'), { recursive: true });
      writeFileSync(join(top, path), JSON.stringify(what));
      return join(top, path);
    };
    // floor-all played both functions at this commit; floor now brings one of them.
    const fuller = { madeOn, commit: 'now', functions: [row(1), row(2)] };
    for (const set of ['1-1', '2-1']) write(`data/viewer-floor/${set}.json`, fuller);
    const loops = [{ loop: 'the loop of 40 links from p1', standing: 0, widest: 1, travel: 9, readings: 5 }];
    const small = { madeOn, commit: 'now', functions: [{ ...row(1, 'not shown'), B: [{ loops }] }] };
    const take = (sets: string[], missing: string[], names: string[]) => takeReport({ checkout: top, commit: 'now', stage: 'floor', sets, missing, files: Object.fromEntries(names.map((set) => [set, write(`kept/${set}.json`, small)])) });
    const first = take(['1-1'], [], ['1-1']);
    expect(first.text).toContain('- 1-1: function 2');
    expect(first.toLookAt).toBe(true);
    expect(JSON.parse(readFileSync(join(top, 'data/viewer-floor/1-1.json'), 'utf-8'))).toEqual(fuller);
    // What its page showed is noted all the same, also where its verdict is another, as nobody plays the row here.
    expect(JSON.parse(readFileSync(join(top, 'data/viewer-seen.json'), 'utf-8')).floor['1-1']).toMatchObject({ commit: 'now', loops: [{ loop: loops[0].loop }] });
    const second = take(['2-1'], ['2-1'], []);
    expect(second.text).toMatch(/No record came back.*\n\n- 2-1/);
    expect(second.toLookAt).toBe(true);
    const third = take(['3-1'], [], ['3-1', '4-1']);
    expect(third.text).toContain('- 4-1: it was not asked for');
    expect(third.toLookAt).toBe(true);
    expect(readdirSync(join(top, 'data/viewer-floor')).sort()).toEqual(['1-1.json', '2-1.json', '3-1.json']);
    // One from an earlier gate is written over, and named too.
    write('data/viewer-floor/1-1.json', { ...fuller, commit: 'old' });
    const last = take(['1-1'], [], ['1-1']);
    expect(last.text).toContain('- 1-1: function 2');
    expect(last.toLookAt).toBe(true);
    expect(JSON.parse(readFileSync(join(top, 'data/viewer-floor/1-1.json'), 'utf-8'))).toEqual(small);
  });

  it.concurrent('is played, reported and taken by the commands', () => {
    const w = world();
    const out = join(w.runner.folder, '..', 'out');
    w.runner.uses.push('viewer');
    mkdirSync(join(w.checkout, 'scripts/drags'));
    writeFileSync(join(w.checkout, 'scripts/drags/drawn-by.ts'), '');
    // It plays a function of the 2-1 alone, where it is asked for the floor.
    writeFileSync(join(w.checkout, 'scripts/drags/sweep.ts'), `import { writeFileSync } from 'node:fs';
const set = process.argv[process.argv.indexOf('--one') + 1];
if (set === '2-1') writeFileSync(process.env.KB_SWEEP_OUT + '/2-1.json', JSON.stringify({ commit: 'now', mode: { floor: process.argv.includes('--floor') }, functions: [{ function: 1, verdict: 'not shown' }] }));
`);
    const vite = join(w.runner.folder, 'kinebrick/node_modules/vite/bin/vite.js');
    mkdirSync(join(vite, '..'), { recursive: true });
    writeFileSync(vite, "import { createServer } from 'node:http';\ncreateServer((_, answer) => answer.end('the viewer')).listen(Number(process.argv[process.argv.indexOf('--port') + 1]), '127.0.0.1');\n");
    git(w.checkout, 'add', '.');
    git(w.checkout, 'commit', '-qm', 'a sweep on the floor');
    const { stdout } = start(w, 'viewer', git(w.checkout, 'rev-parse', 'HEAD'), 'floor');
    expect(stdout).toMatch(/A report only/);
    expect(stdout).toContain(`npx tsx scripts/runner/dispatch.ts take "${out}"`);
    expect(readdirSync(out).filter((name) => name.startsWith('here-'))).toEqual([]);
    expect(start(w, 'take', out).stdout).toMatch(/floor: 1 records put into .*, made on second\./);
    expect(JSON.parse(readFileSync(join(w.checkout, 'data/viewer-floor/2-1.json'), 'utf-8'))).toMatchObject({ madeOn: expect.stringMatching(/^second: /), mode: { floor: true } });
  });
});

describe('the order of the viewer\'s runs in a gate', () => {
  // A project of one set with three functions that work: a steering, a lever and a second lever.
  const gate = () => {
    const top = mkdtempSync(join(tmpdir(), 'gate-order-'));
    const write = (path: string, what: unknown) => {
      mkdirSync(join(top, path, '..'), { recursive: true });
      writeFileSync(join(top, path), typeof what === 'string' ? what : JSON.stringify(what));
    };
    const commit = (words: string) => {
      git(top, 'add', '.');
      git(top, 'commit', '-qm', words);
      return git(top, 'rev-parse', 'HEAD');
    };
    const record = (at: string, verdicts: string[]) => ({ commit: at, functions: verdicts.map((verdict, i) => ({ function: i + 1, model: '1-1 Car.mpd', verdict, B: [] })) });
    git(top, 'init', '-q');
    git(top, 'config', 'user.name', 'a test');
    git(top, 'config', 'user.email', 'test@example.com');
    const functions = ['steers the wheels', 'lifts the bed', 'opens the door'].map((does, i) => ({ does, mechanisms: ['lever'], control: `p${i + 1}`, moves: [`p${i + 11}`] }));
    write('data/sets/1-1.json', { curated: { model: '1-1 Car.mpd', functions }, generated: { functions: functions.map(() => ({ result: 'works', turned: [[1, 1]] })) } });
    write('data/holds.json', []);
    write('data/mechanisms.json', { kinds: [{ kind: 'lever', name: 'Lever' }] });
    write('packed/models.json', { '1-1 Car': {} });
    for (const file of ['src/solver.ts', 'scripts/drags/each.ts', 'scripts/drags/other.ts', 'scripts/drags/panel.ts']) write(file, 'one');
    write('scripts/drags/sweep.ts', "import { pull } from './drag.ts';");
    write('scripts/drags/drag.ts', "import { eachFrame } from './each.ts';\nimport { judge } from '../judge.ts';\nimport { progress } from '../progress.ts';");
    for (const file of ['scripts/judge.ts', 'scripts/progress.ts']) write(file, 'one');
    return { top, write, commit, record, said: (at: string, stage: string) => olderRecordsAt(top, at, stage, ['1-1']) };
  };

  it('is asked for where the records of the step before were made with other code, with the rows or switches they leave out', () => {
    const { top, write, commit, record, said } = gate();
    const old = commit('the gate before').slice(0, 9);
    write('data/viewer/1-1.json', record(old, ['shown', 'shown', 'not shown']));
    write('data/panel/1-1.json', record(old, ['plays', 'does not play']));
    // The code is still that of the records.
    const same = commit('its records');
    for (const stage of ['locomotion', 'sweep', 'play', 'menu', 'pairs']) expect(said(same, stage)).toBeNull();
    // What the sweep's script reads counts as its code, also what is read by way of another file; the other scripts do not.
    write('scripts/drags/other.ts', 'two');
    expect(said(commit('a script that the sweep does not read'), 'play')).toBeNull();
    write('scripts/drags/each.ts', 'two');
    expect(said(commit('a file that the sweep reads'), 'play')).toMatch(/the sweep records of 1 of 1 sets/);
    write('scripts/drags/each.ts', 'one');
    expect(said(commit('as it was'), 'play')).toBeNull();
    // So does what it reads elsewhere under scripts/, but not what changes no result.
    write('scripts/progress.ts', 'two');
    expect(said(commit('how far a run is'), 'play')).toBeNull();
    write('scripts/judge.ts', 'two');
    expect(said(commit('what judges a loop'), 'play')).toMatch(/the sweep records of 1 of 1 sets/);
    write('scripts/judge.ts', 'one');
    const again = commit('as it was again');
    // Where git does not find what the script imports, nothing is compared by half.
    const real = execFileSync('/bin/sh', ['-c', 'command -v git'], { encoding: 'utf-8' }).trim();
    writeFileSync(join(ssh, 'git'), `#!/bin/sh\n[ "$1" = grep ] && exit 1\nexec "${real}" "$@"\n`, { mode: 0o755 });
    try {
      expect(() => said(again, 'play')).toThrow(/what scripts\/drags\/sweep\.ts reads at .* was not found \(0 of 1 imports\)/);
    } finally {
      rmSync(join(ssh, 'git'));
    }
    write('src/solver.ts', 'two');
    const now = commit('other code');
    for (const stage of ['locomotion', 'sweep']) expect(said(now, stage)).toBeNull();
    expect(said(now, 'play')).toMatch(new RegExp(`the sweep records of 1 of 1 sets \\(${old}\\) were made at a commit with other code\\. They leave out 1 rows`));
    expect(said(now, 'menu')).toMatch(/the sweep records of 1 of 1 sets .* and the Play records of 1 of 1 sets .* They leave out 2 rows/);
    // The steering is played with each of the others after it; with the one row that plays there is no switch.
    expect(said(now, 'pairs')).toMatch(/They leave out 2 switches/);
    // The sweep taken on this code: the third function is not shown, and only Play's records are still older.
    write('data/viewer/1-1.json', record(now, ['shown', 'shown', 'not shown']));
    const swept = commit("the sweep's records");
    expect(said(swept, 'play')).toBeNull();
    expect(said(swept, 'menu')).toMatch(/code:\*\* the Play records of 1 of 1 sets .* They leave out 1 rows/);
    rmSync(top, { recursive: true, force: true });
  });

  it('is kept where a shared run left older records as they were, and where a set has nothing to play', () => {
    const { top, write, commit, record, said } = gate();
    const old = commit('the gate before').slice(0, 9);
    write('data/viewer/1-1.json', record(old, ['shown', 'shown', 'shown']));
    write('src/solver.ts', 'two');
    const now = commit('other code');
    expect(said(now, 'play')).toMatch(/They leave out 0 rows/);
    // The runners found it as stored, and one row was played here for the audit.
    write('here/1-1.json', record(now, ['shown']));
    const run = { checkout: top, commit: now, sets: ['1-1'], stage: 'sweep', stored: new Map([['1-1', record(old, ['shown', 'shown', 'shown'])]]) };
    take({ ...run, lists: [{ rows: [{ set: '1-1', row: 'function 2', why: 'an audit' }], folder: join(top, 'here') }] });
    expect(existsSync(join(top, 'data/viewer-runs.json'))).toBe(false); // that row was not played
    take({ ...run, lists: [{ rows: [{ set: '1-1', row: 'function 1', why: 'an audit' }], folder: join(top, 'here') }] });
    expect(JSON.parse(readFileSync(join(top, 'data/viewer-runs.json'), 'utf-8'))).toEqual({ sweep: { [now]: '1-1' } });
    expect(said(commit("the sweep's records"), 'play')).toBeNull();
    // The pairs are noted too, though they are played by whole sets; the menu, whose records keep no such thing, is not.
    for (const stage of ['pairs', 'menu']) {
      write(`data/${stage}/1-1.json`, { commit: now, date: 'today', models: [] });
      take({ ...run, stage, stored: new Map([['1-1', { commit: old, date: 'before', models: [] }]]), lists: [{ rows: [{ set: '1-1', row: null, why: 'an audit' }], folder: join(top, 'here') }] });
    }
    expect(JSON.parse(readFileSync(join(top, 'data/viewer-runs.json'), 'utf-8'))).toEqual({ sweep: { [now]: '1-1' }, pairs: { [now]: '1-1' } });
    // What a runner's page showed is noted beside them, but not of a row whose verdict there is not the stored one.
    expect(existsSync(join(top, 'data/viewer-seen.json'))).toBe(false);
    const loop = (p: string, widest: number) => ({ loop: `the loop of 40 links from ${p}`, standing: 0, widest, travel: 9, readings: 5 });
    const band = (words: string, opening?: true) => ({ kind: 'not drawn', words, times: 7, ...(opening ? { opening } : {}) });
    const there = { commit: now, functions: [{ function: 1, verdict: 'shown', B: [{ loops: [loop('p1', 1)], loopsAgain: [loop('p1', 2)] }], errors: [band('a'), band('a', true), { kind: 'thrown', words: 'x', times: 1 }] }, { function: 2, verdict: 'not shown', B: [{ loops: [loop('p2', 1)] }], errors: [band('b')] }], roll: { worst: 60, loops: [loop('p1', 1)] } };
    const seenBy = (records: [string, object][]) => take({ ...run, lists: [{ rows: [{ set: '1-1', row: 'function 1', why: 'an audit' }], folder: join(top, 'here') }], there: [{ machine: 'a-pc', records: new Map(records) as ViewerRecords }] });
    seenBy([['1-1', there]]);
    expect(JSON.parse(readFileSync(join(top, 'data/viewer-seen.json'), 'utf-8'))).toEqual({ sweep: { '1-1': { commit: now, machine: 'a-pc', loops: [{ loop: 'the loop of 40 links from p1', standing: 0, widest: 2, readings: 15, by: ['fn 1', 'roll'] }], silent: [{ words: 'not drawn "a"', opening: true }] } } });
    // A later run puts its own in place of it: nothing found, and no record there at all.
    const noted = () => JSON.parse(readFileSync(join(top, 'data/viewer-seen.json'), 'utf-8'));
    seenBy([['1-1', { commit: now, functions: [{ function: 3, verdict: 'shown', B: [] }] }]]);
    expect(noted()).toEqual({ sweep: { '1-1': { commit: now, machine: 'a-pc' } } });
    seenBy([]);
    expect(noted()).toEqual({ sweep: {} });
    // A record without a row tells nothing of its set.
    expect(seenBy([['1-1', { commit: now, functions: [] }]])).toMatchObject({ toLookAt: true, text: expect.stringContaining('- 1-1: its record has no row at all, on a-pc') });
    expect(noted()).toEqual({ sweep: {} });
    // A page that died leaves a verdict too. Where that is by chance the stored one the row is named as not seen, with what was met
    // before; not the one that this machine played itself.
    write('data/viewer/1-1.json', record(old, ['not shown', 'shown', 'not shown']));
    write('here/1-1.json', record(now, ['not shown']));
    const dead = (n: number, errors?: object[]) => ({ function: n, verdict: 'not shown', why: 'the sweep failed: the page is closed', ...(errors ? { errors } : {}) });
    const gone = seenBy([['1-1', { commit: now, functions: [dead(1), dead(3, [band('c')])], roll: { error: 'the page is closed' } }]]);
    expect(noted()).toEqual({ sweep: { '1-1': { commit: now, machine: 'a-pc', silent: [{ words: 'not drawn "c"' }], notSeen: ['fn 3 (on a-pc: the sweep failed: the page is closed)', 'roll (on a-pc: the page is closed)'] } } });
    expect(gone).toMatchObject({ toLookAt: true, text: expect.stringMatching(/Not measured [^]*- 1-1 fn 3 \(on a-pc: [^]*\n- 1-1 roll \(on a-pc: /) });
    // A row that died there and here too is not measured, in single rows as in a set played whole; nor is one that died here alone,
    // as what is stored now is what that left.
    write('here/1-1.json', { commit: now, functions: [dead(1), { ...dead(2), why: 'not played for this' }, dead(3)] });
    const both = '(on a-pc: the sweep failed: the page is closed; on the main machine: the sweep failed: the page is closed)';
    const diedThere = new Map([['1-1', { commit: now, functions: [dead(1)] }]]) as ViewerRecords;
    for (const row of ['function 1', null]) {
      write('data/viewer/1-1.json', record(old, ['not shown', 'shown', 'shown']));
      const died = take({ ...run, lists: [{ rows: [{ set: '1-1', row, why: 'no page measured it there' }], folder: join(top, 'here') }], there: [{ machine: 'a-pc', records: diedThere }] });
      expect(noted().sweep['1-1'].notSeen[0]).toBe(`fn 1 ${both}`);
      expect(noted().sweep['1-1'].notSeen).toHaveLength(row ? 1 : 3);
      expect(died).toMatchObject({ toLookAt: true, text: expect.stringMatching(/Played here and not measured here either[^]*- 1-1 fn 1: the sweep failed: the page is closed/) });
    }
    seenBy([['1-1', { commit: now, functions: [{ function: 1, verdict: 'not shown', B: [] }] }]]);
    expect(noted().sweep['1-1'].notSeen).toEqual(['fn 1 (on the main machine: the sweep failed: the page is closed)']);
    // Also where nothing is noted of the runners' pages, as in a run from before its here.json named them.
    expect(take({ ...run, lists: [{ rows: [{ set: '1-1', row: 'function 1', why: 'an audit' }], folder: join(top, 'here') }] }).toLookAt).toBe(true);
    // Two runners that both have a record of the set: what either saw is noted, and a row that one of them measured is measured.
    write('data/viewer/1-1.json', record(old, ['shown', 'not shown', 'shown']));
    write('here/1-1.json', record(now, ['shown']));
    const moved = (p: string) => ({ function: 1, verdict: 'shown', B: [{ loops: [loop(p, 1)] }] });
    const two = [['a-pc', { functions: [moved('p1'), dead(2)] }], ['a-mac', { functions: [moved('p2'), { function: 2, verdict: 'not shown', B: [] }] }]].map(([machine, r]) => ({ machine, records: new Map([['1-1', r]]) })) as { machine: string; records: ViewerRecords }[];
    take({ ...run, lists: [], there: two });
    expect(noted().sweep['1-1']).toMatchObject({ machine: 'a-pc and a-mac', loops: [{ loop: 'the loop of 40 links from p1' }, { loop: 'the loop of 40 links from p2' }] });
    expect(noted().sweep['1-1'].notSeen).toBeUndefined();
    // A set of which no record came back, played whole here, is noted from that.
    write('here/1-1.json', { commit: now, functions: [{ function: 1, verdict: 'shown', B: [{ loops: [loop('p1', 1)] }] }] });
    take({ ...run, lists: [{ rows: [{ set: '1-1', row: null, why: 'no record came back' }], folder: join(top, 'here') }], there: [] });
    expect(noted().sweep['1-1']).toMatchObject({ commit: now, machine: `${process.platform} ${process.arch}`, loops: [{ loop: 'the loop of 40 links from p1' }] });
    // No record at all: told of only where the set could have a row.
    rmSync(join(top, 'data/viewer'), { recursive: true });
    rmSync(join(top, 'data/viewer-runs.json'));
    expect(said(commit('no records'), 'play')).toMatch(/\(none there\).* They leave out 3 rows/);
    write('data/sets/1-1.json', { curated: { model: '1-1 Car.mpd', functions: [] } });
    expect(said(commit('nothing to play'), 'play')).toBeNull();
    rmSync(top, { recursive: true, force: true });
  });
});

describe('the test browser', () => {
  it("is installed by the commit's own Playwright, and a failure is told", () => {
    const w = world();
    w.runner.uses.push('viewer');
    const cli = join(w.runner.folder, 'kinebrick/node_modules/playwright/cli.js');
    mkdirSync(join(cli, '..'), { recursive: true });
    writeFileSync(cli, "console.log('asked:', process.argv.slice(2).join(' '));");
    const good = start(w, 'browser', w.commit);
    expect(good.stdout).toMatch(/Installed\.\n\nasked: install --only-shell --no-progress chromium\n/);
    expect(good.status).toBe(0);
    writeFileSync(cli, "console.error('no way there'); process.exitCode = 1;");
    const bad = start(w, 'browser', w.commit);
    expect(bad.stdout).toMatch(/could not be installed[\s\S]*no way there/);
    expect(bad.status).toBe(1);
  });
});

// Both with a key that may start the runner's script only, as they are to work under it.
describe('a runner brought up to date', () => {
  const overSsh = (w: World): Runner => ({ ...w.runner, transport: 'ssh', host: 'nowhere', account: 'nobody', key: '~/.ssh/none', node: process.execPath, memoryMb: 5000 });

  it.concurrent('takes its runner.ts out of a commit, and keeps the old one if the new one does not start', async () => {
    const w = world();
    const file = join(w.runner.folder, 'runner.ts');
    const old = readFileSync(file, 'utf-8');
    const commitWith = (text: string) => {
      mkdirSync(join(w.checkout, 'scripts/runner'), { recursive: true });
      writeFileSync(join(w.checkout, 'scripts/runner/runner.ts'), text);
      git(w.checkout, 'add', '.');
      git(w.checkout, 'commit', '-qm', 'another runner.ts');
      return git(w.checkout, 'rev-parse', 'HEAD');
    };
    expect(await renewRunner(overSsh(w), w.checkout, commitWith('this is no script'))).toMatch(/can't be used/);
    expect(await renewRunner(overSsh(w), w.checkout, w.commit)).toMatch(/can't be used/); // it has none
    expect(readFileSync(file, 'utf-8')).toBe(old);
    expect(await renewRunner(overSsh(w), w.checkout, commitWith(`${old}\n// newer\n`))).toBeNull();
    expect(readFileSync(file, 'utf-8')).toMatch(/\/\/ newer/);
    expect(readdirSync(w.runner.folder).sort()).toEqual(['kinebrick', 'runner.ts']);
    expect((await askStatus(overSsh(w))).busy).toBeNull();
  });

  it.concurrent('gets the library files that it lacks or has otherwise, and loses those that are not here', async () => {
    const w = world();
    const clone = join(w.runner.folder, 'kinebrick');
    const put = (top: string, files: Record<string, string>) => {
      for (const [name, text] of Object.entries(files)) {
        mkdirSync(join(top, name, '..'), { recursive: true });
        writeFileSync(join(top, name), text);
      }
    };
    put(clone, { 'ldraw/parts/1.dat': 'same', 'ldraw/parts/2.dat': 'old!', 'ldraw/parts/s/gone.dat': 'gone', 'omr/instructions/book.pdf': 'kept' });
    put(w.checkout, { 'ldraw/parts/1.dat': 'same' });
    await expect(bringFiles(overSsh(w), w.checkout)).rejects.toThrow(/no files in omr/);
    // Of the same size as the runner's: told apart by what is in them.
    put(w.checkout, { 'ldraw/parts/2.dat': 'new!', 'omr/1-1 A Car.mpd': 'x'.repeat(300_000), 'omr/instructions/book.pdf': 'other' });
    expect(await bringFiles(overSsh(w), w.checkout)).toEqual({ sent: 2, dropped: 1, libraries: librariesOf(w.checkout), problem: null });
    expect(libraryFiles(clone)).toEqual(['ldraw/parts/1.dat', 'ldraw/parts/2.dat', 'omr/1-1 A Car.mpd']);
    expect(readFileSync(join(clone, 'ldraw/parts/2.dat'), 'utf-8')).toBe('new!');
    expect(readFileSync(join(clone, 'omr/instructions/book.pdf'), 'utf-8')).toBe('kept');
    expect((await askStatus(overSsh(w))).libraries).toEqual(librariesOf(w.checkout));
    expect(await bringFiles(overSsh(w), w.checkout)).toMatchObject({ sent: 0, dropped: 0, problem: null });
  });

  it('writes nowhere but in those two folders, and follows no link', () => {
    const w = world();
    const clone = join(w.runner.folder, 'kinebrick');
    mkdirSync(join(clone, 'ldraw'));
    symlinkSync(w.checkout, join(clone, 'ldraw/out'));
    for (const name of ['ldraw/../x', '../x', '/etc/x', 'ldraw', 'src/main.ts', 'ldraw/.git/x', 'omr/instructions/x.pdf', 'ldraw//x', 'ldraw/a\\..\\x', 'ldraw/out/x', 'ldraw/out']) {
      const { stdout } = spawnSync(process.execPath, [join(w.runner.folder, 'runner.ts'), 'files'], { encoding: 'utf-8', input: `${JSON.stringify({ put: name, data: 'eA==' })}\n{"done":true}\n` });
      expect(JSON.parse(stdout.trim().split('\n').at(-1)!), name).toMatchObject({ type: 'end', code: 1, problem: expect.stringMatching(/^refused/) });
    }
    expect(git(w.checkout, 'status', '--porcelain')).toBe('');
    expect(readdirSync(join(clone, 'ldraw'))).toEqual(['out']);
  });
});

describe('the runner itself', () => {
  it.concurrent('says who it is, and is left out where it differs from its entry or from this machine', async () => {
    const w = world();
    const status = await askStatus(w.runner);
    expect(status).toMatchObject({ protocol: PROTOCOL, chip: process.arch, node: process.version, busy: null });
    expect(unfit(w.runner, status, status.libraries)).toBeNull();
    // This machine's own, as the runner is a folder on it.
    expect(Math.abs(status.up! - uptime() / 60)).toBeLessThan(2);
    // Its measured figure, or its threads minus 2 until it has one.
    expect([undefined, 10, 19].map((processes) => processesOf({ ...w.runner, processes }, { ...status, threads: 20 }))).toEqual([18, 10, 19]);
    expect(unfit({ ...w.runner, chip: 'another' }, status, status.libraries)).toMatch(/its chip is/);
    expect(unfit(w.runner, { ...status, node: 'v1.0.0' }, status.libraries)).toMatch(/its Node is/);
    expect(unfit(w.runner, status, { ...status.libraries, omr: 'others' })).toMatch(/^its omr\/ has other files/);
    expect(unfit(w.runner, status, { ...status.libraries, ldraw: 'others' })).toMatch(/^its ldraw\/ has other files/);
    writeFileSync(join(w.runner.folder, 'job.json'), JSON.stringify({ pids: [process.pid], what: 'the tests' }));
    expect(unfit(w.runner, await askStatus(w.runner), status.libraries)).toMatch(/the tests/);
  });

  it('says in plain words how long it has been up', () => {
    expect([0, 5, 60, 185, 1440, 10_360].map(upFor)).toEqual(['0 min', '5 min', '1 h 0 min', '3 h 5 min', '1 day 0 h', '7 days 4 h']);
  });

  it.concurrent('does a whole job over SSH with a key that may start this script only', async () => {
    const w = world();
    const runner: Runner = { ...w.runner, transport: 'ssh', host: 'nowhere', account: 'nobody', key: '~/.ssh/none', node: process.execPath, memoryMb: 5000 };
    expect((await askStatus(runner)).busy).toBeNull();
    const o = await w.run([runnerMachine(runner, 1, w.checkout)], hereMachine(w.checkout, 1, 1000));
    expect([o.shares[0].problem, o.shares[0].records.size, o.takenBack]).toEqual([undefined, 3, []]);
    expect(readFileSync(join(w.runner.folder, 'kinebrick/.git/check-pool-limits.json'), 'utf-8')).toBe('{"mb":5000}');
    await w.run([runnerMachine({ ...runner, measured: 'when' }, 1, w.checkout)], hereMachine(w.checkout, 1, 1000));
    expect(readFileSync(join(w.runner.folder, 'kinebrick/.git/check-pool-limits.json'), 'utf-8')).toBe('{"processes":1,"measured":"when","mb":5000}');
  });

  it('takes its request from the SSH command where the key may start nothing else, and refuses any other', () => {
    const w = world();
    const asked = (command: string) => spawnSync(process.execPath, [join(w.runner.folder, 'runner.ts')], { encoding: 'utf-8', env: { ...process.env, SSH_ORIGINAL_COMMAND: command } });
    expect(asked('/usr/local/bin/node /home/x/runner/runner.ts status').stdout).toMatch(/"type":"status"/);
    for (const other of ['ls', 'status; ls', 'node runner.ts renewed', '', 'git-receive-pack /etc', 'node runner.ts jobs']) expect(asked(other)).toMatchObject({ status: 2, stdout: '' });
  });

  it('refuses a job that is none', () => {
    const w = world();
    const out = spawnSync(process.execPath, [join(w.runner.folder, 'runner.ts'), 'job'], { encoding: 'utf-8', input: '{"commit":"main","kind":"functions"}\n' });
    expect(JSON.parse(out.stdout.trim())).toMatchObject({ type: 'end', code: 2, problem: expect.stringMatching(/refused/) });
  });
});

describe('the list of runners', () => {
  it('is refused with an entry that lacks something, or whose words a shell would read otherwise', () => {
    const w = world();
    const file = join(w.runner.folder, 'runners.json');
    const read = (change: object) => {
      writeFileSync(file, JSON.stringify({ runners: [{ ...w.runner, ...change }] }));
      return () => readList(file);
    };
    expect(read({})().runners).toHaveLength(1);
    expect(read({ processes: 0 })).toThrow(/"processes"/);
    expect(read({ processes: 10 })).toThrow(/"measured"/);
    expect(read({ chip: undefined })).toThrow(/"chip"/);
    expect(read({ pages: 0 })).toThrow(/"pages"/);
    expect(read({ stages: { play: { pages: 0 } } })).toThrow(/"pages"/);
    expect(read({ stages: { play: { pageSpeed: 0 } } })).toThrow(/"pageSpeed"/);
    expect(read({ stages: { plays: { pages: 4 } } })).toThrow(/"stages"/);
    expect(read({ angle: 'gl --x' })).toThrow(/"angle"/);
    expect(read({ transport: 'ssh' })).toThrow(/"host"/);
    expect(read({ transport: 'ssh', host: 'h', account: 'a', key: 'k' })).toThrow(/"memoryMb"/);
    expect(read({ folder: '/x; rm -r y' })).toThrow(/"folder"/);
  });
});

describe('the pages of the viewer at once', () => {
  it('are the ones for the run where the entry names any, else those for all runs', () => {
    const runner: Runner = { name: 'a', transport: 'local', folder: '/a', chip: 'x64', uses: ['viewer'], speed: 2, pages: 8, stages: { play: { pages: 4, pageSpeed: 1.3 }, menu: { pages: 6 } } };
    expect(pagesIn(runner, 'play')).toEqual({ pages: 4, speed: 1.3 });
    expect(pagesIn(runner, 'menu')).toEqual({ pages: 6, speed: 2 });
    expect(pagesIn({ ...runner, pageSpeed: 0.7 }, 'sweep')).toEqual({ pages: 8, speed: 0.7 });
  });
});

describe('the knee: how many processes a machine should run', () => {
  const runs = (times: [number, number][]) => times.map(([processes, seconds]) => ({ processes, seconds, peakMb: 1000 * processes, most: processes }));

  it('is the smallest number beyond which the same sets get no faster', () => {
    // The iMac's, 26 December 2026.
    expect(kneeOf(runs([[8, 90], [10, 88], [14, 88], [18, 88]]))).toBe(10);
    expect(kneeOf(runs([[4, 100], [6, 70], [8, 60], [10, 60.5], [12, 64]]))).toBe(8);
    expect(kneeOf(runs([[2, 50], [4, 30]]))).toBe(4);
  });

  it('is proposed with the figures it comes from, and with a word where more should be tried or memory held it back', () => {
    const text = kneeReport(runs([[8, 90], [10, 88], [14, 88]]), 36, '2026-12-26');
    expect(text).toContain('"processes": 10, "measured": "2026-12-26, 36 sets: 8: 90 s, 8000 MB; 10: 88 s, 10000 MB; 14: 88 s, 14000 MB"');
    expect(text).not.toMatch(/largest one tried|Never as many/);
    expect(kneeReport(runs([[2, 50], [4, 30]]), 36, 'd')).toMatch(/largest one tried/);
    expect(kneeReport([{ processes: 14, seconds: 9, peakMb: 1, most: 9 }], 36, 'd')).toMatch(/Never as many at once as asked with 14/);
    // Too fast to tell apart: no number, rather than whichever run the clock gave the least.
    for (const short of [0, 9.9]) {
      const none = kneeReport(runs([[2, 12], [4, short]]), 1, 'd');
      expect(none).toMatch(/No number is proposed/);
      expect(none).not.toMatch(/"processes"/);
    }
  });

  it('is looked for from a quarter of the threads to all, with middling sets', () => {
    expect([stepsFor(20), stepsFor(12), stepsFor(2)]).toEqual([[5, 7, 10, 13, 17, 20], [3, 4, 6, 8, 10, 12], [1, 2]]);
    expect(setsToMeasure([{ name: 'a', seconds: 1 }, { name: 'b', seconds: 9 }, { name: 'c', seconds: 20 }, { name: 'd', seconds: 300 }])).toEqual(['c', 'b']);
  });

  it.concurrent('is measured on a runner, each number once after a first run that does not count', async () => {
    const w = world();
    const log: string[] = [];
    const found = await measureKnee({ machine: runnerMachine(w.runner, 0, w.checkout), commit: w.commit, sets: ['1-1', '2-1'], at: [4, 2], out: join(w.runner.folder, '..', 'out'), minutes: 5, say: (line) => log.push(line) });
    expect(found.map((r) => r.processes)).toEqual([2, 4]);
    // A fast machine does these made-up sets in less than the tenth of a second that times are given in.
    expect(found.every((r) => r.seconds >= 0)).toBe(true);
    expect(log[0]).toMatch(/4 processes \(not counted\)/);
    expect(git(w.checkout, 'status', '--porcelain')).toBe('');
  });

  it('is measured on this machine only when nothing else runs, holds others off, and puts the records back', async () => {
    const w = world();
    const shared = new Pool(pool);
    const other = shared.tryReserve(10, 'another session')!;
    expect(() => hereToMeasure(w.checkout, ['1-1'])).toThrow(/in use/);
    expect([...shared.entries().keys()]).toEqual([other]);
    shared.release(other);
    const { machine, close } = hereToMeasure(w.checkout, ['1-1']);
    expect(shared.tryReserve(10, 'another session')).toBeNull();
    const found = await measureKnee({ machine, commit: w.commit, sets: ['1-1'], at: [1], out: join(w.runner.folder, '..', 'out'), minutes: 5, say: () => {} });
    expect(found).toHaveLength(1);
    expect(git(w.checkout, 'status', '--porcelain', '--', 'data')).toMatch(/1-1/);
    close();
    expect(git(w.checkout, 'status', '--porcelain')).toBe('');
    expect(shared.entries().size).toBe(0);
  });
});

describe("the tests' summary", () => {
  it('counts the tests, and names a file that fails as a whole', () => {
    expect(summaryOf(summary('failed'))).toEqual({ passed: 1, failed: 1, skipped: 1, failures: [{ file: 'tests/turns.test.ts', tests: ['turns far enough'] }] });
    expect(summaryOf(JSON.stringify({ testResults: [{ name: 'C:\\x\\tests\\a.test.ts', status: 'failed', assertionResults: [] }] })).failures).toEqual([{ file: 'tests/a.test.ts', tests: [] }]);
  });
});
