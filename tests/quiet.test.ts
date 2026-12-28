import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { clock, lastQuiet, limitsFile, PATIENCE, Pool } from '../scripts/check-pool.ts';
import { findings, look } from '../scripts/pool-watch.ts';

// A quiet in the machine's check pool (see scripts/check-pool.ts): from the moment it is set nothing
// starts but its measure, what runs runs on, and it can't outlast its end.
const MIN = 60_000;
const later = (seconds: number) => new Date(Date.now() + seconds * 1000).toTimeString().slice(0, 8);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('a quiet in the check pool', () => {
  const dirs: string[] = [];
  const fresh = () => {
    const dir = mkdtempSync(join(tmpdir(), 'quiet-'));
    dirs.push(dir);
    writeFileSync(limitsFile(dir), '{"processes":10,"mb":1000}');
    return dir;
  };
  // The pool's command, run as a session runs it: what it said, and its exit code.
  const command = (dir: string, ...args: string[]) => {
    const child = spawn(process.execPath, ['--import', 'tsx', 'scripts/check-pool.ts', ...args], { env: { ...process.env, KINEBRICK_POOL_DIR: dir } });
    const run = { child, said: '', code: null as number | null, end: Promise.resolve() };
    child.stderr.on('data', (d) => (run.said += d));
    run.end = new Promise((done) => child.on('close', (code) => ((run.code = code), done())));
    return run;
  };
  const until = async (is: () => boolean) => {
    for (const end = Date.now() + 20_000; !is(); await wait(50)) if (Date.now() > end) throw new Error('waited 20 s for nothing');
  };
  afterEach(() => {
    delete process.env.KINEBRICK_QUIET;
    for (const d of dirs.splice(0)) for (const f of [d, limitsFile(d), `${d}-quiet.json`, `${d}-peaks.json`]) rmSync(f, { recursive: true, force: true });
  });

  it('lets nothing start from the moment it is set, and begins when the last job ends', () => {
    const dir = fresh();
    const pool = new Pool(dir);
    const job = pool.tryReserve(100, 'a job')!;
    const ticket = pool.setQuiet('frames', Date.now() + 10 * MIN)!;
    expect(pool.tryReserve(100, 'younger')).toBeNull();
    expect(pool.tryReserve(1000, 'frames', ticket)).toBeNull();
    pool.release(job);
    expect(pool.tryReserve(100, 'younger')).toBeNull();
    const quiet = pool.tryReserve(1000, 'frames', ticket)!;
    expect(pool.entries().get(quiet)!.quiet).toBe(true);
    expect(pool.tryReserve(1, 'younger')).toBeNull();
    pool.release(quiet);
    expect(pool.tryReserve(100, 'younger')).not.toBeNull();
  });

  it('goes before a request that has waited longer', () => {
    const pool = new Pool(fresh());
    const job = pool.tryReserve(1000, 'a job')!;
    const old = pool.enqueue(500, 'waits');
    writeFileSync(join(pool.dir, old), JSON.stringify({ owner: process.pid, mb: 500, what: 'waits', since: Date.now() - 3 * PATIENCE }));
    const ticket = pool.setQuiet('frames', Date.now() + 10 * MIN)!;
    pool.release(job);
    expect(pool.tryReserve(500, 'waits', old)).toBeNull();
    expect(pool.tryReserve(1000, 'frames', ticket)).not.toBeNull();
  });

  it('lets a measure that joins it start, one at a time and only once it has begun', () => {
    const pool = new Pool(fresh());
    const job = pool.tryReserve(100, 'a job')!;
    const ticket = pool.setQuiet('frames', Date.now() + 10 * MIN)!;
    process.env.KINEBRICK_QUIET = pool.dir;
    expect(pool.tryReserve(100, 'its browser')).toBeNull();
    pool.release(job);
    expect(pool.tryReserve(100, 'its browser')).toBeNull();
    pool.tryReserve(1000, 'frames', ticket);
    const browser = pool.tryReserve(100, 'its browser')!;
    expect(browser).not.toBeNull();
    expect(pool.tryReserve(100, 'its next')).toBeNull();
    pool.release(browser);
    expect(pool.tryReserve(100, 'its next')).not.toBeNull();
  });

  it('is one at a time', () => {
    const pool = new Pool(fresh());
    const ticket = pool.setQuiet('first', Date.now() + 10 * MIN)!;
    expect(pool.setQuiet('second', Date.now() + 10 * MIN)).toBeNull();
    pool.tryReserve(1000, 'first', ticket);
    expect(pool.setQuiet('second', Date.now() + 10 * MIN)).toBeNull();
  });

  it('reads a time of the clock, the next that comes', () => {
    const now = new Date(2026, 11, 27, 23, 50, 30).getTime();
    expect(clock('23:55', now)).toBe(new Date(2026, 11, 27, 23, 55).getTime());
    expect(clock('0:10', now)).toBe(new Date(2026, 11, 28, 0, 10).getTime());
    expect(clock('23:50', now)).toBe(now);
    for (const text of [undefined, '', '24:00', '9:60', '10', 'soon']) expect(clock(text, now)).toBeNull();
  });

  it('is not set without an end, nor with one more than an hour away or before its start', async () => {
    const dir = fresh();
    const runs = [
      command(dir, 'quiet', '--what', 'frames'),
      command(dir, 'quiet', '--what', 'frames', '--end', later(62 * 60)),
      command(dir, 'quiet', '--what', 'frames', '--start', later(20 * 60), '--end', later(10 * 60)),
    ];
    await Promise.all(runs.map((r) => r.end));
    expect(runs.map((r) => r.code)).toEqual([2, 2, 2]);
    expect(runs[0].said).toContain('usage:');
    expect(runs[1].said).toContain('at most 60 minutes from now');
    expect(readdirSync(dir)).toEqual([]);
  }, 30_000);

  it('names the jobs it waits for, runs its measure when they have ended, and is over with it', async () => {
    const dir = fresh();
    const pool = new Pool(dir);
    const job = pool.tryReserve(100, 'the 8110')!;
    const quiet = command(dir, 'quiet', '--end', later(50), '--what', 'frames', '--', 'sh', '-c', `echo > ${dir}/measured; sleep 2; exit 3`);
    await until(() => quiet.said.includes('the 8110, running 0 min'));
    const younger = command(dir, 'run', '--mb', '100', '--what', 'a second session', '--', 'sh', '-c', `test -e ${dir}/measured`);
    await until(() => younger.said.includes('waiting for room'));
    expect(existsSync(join(dir, 'measured'))).toBe(false);
    pool.release(job);
    await quiet.end;
    expect(quiet.code).toBe(3);
    expect(younger.code).toBeNull();
    await younger.end;
    expect(younger.code).toBe(0);
    expect(lastQuiet(dir)!.end).toBeLessThanOrEqual(Date.now());
  }, 60_000);

  // As a sweep asks the pool for the browser of each of its sets: by `run` the booking is gone at the first.
  for (const [how, joined] of [['that it runs', false], ['that joins it', true]] as const) {
    it(`keeps its room while a measure ${how} asks the pool for room itself`, async () => {
      const dir = fresh();
      const log = join(dir, 'log.txt');
      const set = (name: string) => `"${process.execPath}" --import tsx scripts/check-pool.ts run --mb 100 --what "${name}" -- sh -c "echo ${name} >> ${log}; sleep 1.5"`;
      const sweep = ['sh', '-c', `${set('set1')}; ${set('set2')}; echo swept >> ${log}`];
      const quiet = command(dir, 'quiet', '--end', later(joined ? 14 : 50), '--what', 'frames', ...(joined ? [] : ['--', ...sweep]));
      await until(() => quiet.said.includes('the quiet began'));
      const measure = joined ? command(dir, 'run', '--quiet', '--mb', '300', '--what', 'a sweep', '--', ...sweep) : quiet;
      await until(() => existsSync(log));
      const younger = command(dir, 'run', '--mb', '1', '--what', 'a second session', '--', 'sh', '-c', `echo other >> ${log}`);
      await measure.end;
      expect(measure.code).toBe(0);
      await younger.end;
      expect(readFileSync(log, 'utf-8').split('\n')).toEqual(['set1', 'set2', 'swept', 'other', '']);
      await quiet.end;
    }, 60_000);
  }

  it('gives up at its end where a job still runs, and says which', async () => {
    const dir = fresh();
    const pool = new Pool(dir);
    pool.tryReserve(100, 'the 8110');
    const quiet = command(dir, 'quiet', '--start', later(3), '--end', later(6), '--what', 'frames', '--', 'sh', '-c', `echo > ${dir}/measured`);
    await quiet.end;
    expect(quiet.code).toBe(1);
    expect(quiet.said).toMatch(/its start has come, and 1 still running:\n {2}the 8110/);
    expect(quiet.said).toContain('the measure was not run');
    expect(existsSync(join(dir, 'measured'))).toBe(false);
    expect(pool.tryReserve(100, 'younger')).not.toBeNull();
  }, 30_000);

  it('lets others start from its end on beside a measure that is still going', async () => {
    const dir = fresh();
    const quiet = command(dir, 'quiet', '--end', later(5), '--what', 'frames', '--', 'sleep', '8');
    await until(() => quiet.said.includes('still going'));
    const pool = new Pool(dir);
    expect([...pool.entries().values()].map((e) => [e.what, e.quiet])).toEqual([['frames', undefined]]);
    expect(pool.tryReserve(100, 'younger')).not.toBeNull();
    await quiet.end;
    expect(quiet.code).toBe(0);
  }, 30_000);

  it('is dropped when it is stopped, with its measure', async () => {
    const dir = fresh();
    const quiet = command(dir, 'quiet', '--end', later(50), '--what', 'frames', '--', 'sleep', '40');
    await until(() => quiet.said.includes('the quiet began'));
    await wait(300);
    quiet.child.kill('SIGTERM');
    await quiet.end;
    expect(quiet.code).toBe(143);
    expect(quiet.said).toContain('the quiet was stopped at');
    expect(quiet.said).toContain('min before its time was up');
    expect(readdirSync(dir).filter((f) => f.endsWith('.json'))).toEqual([]);
  }, 30_000);

  it('keeps the hung-task check from reporting what waits through it', () => {
    const dir = fresh();
    const pool = new Pool(dir);
    const old = pool.enqueue(500, 'waits');
    writeFileSync(join(dir, old), JSON.stringify({ owner: process.pid, mb: 500, what: 'waits', since: Date.now() - 50 * MIN }));
    const told = () => {
      const { seen, waiting } = look(dir);
      return findings(seen, seen, waiting, Date.now(), 600);
    };
    expect(told().join()).toContain('waiting: waits');
    const ticket = pool.setQuiet('frames', Date.now() + 10 * MIN)!;
    expect(told()).toEqual([]);
    const quiet = pool.tryReserve(1000, 'frames', ticket)!;
    expect(told()).toEqual([]);
    // Over: its wait counts from then.
    pool.keepQuiet({ what: 'frames', set: Date.now() - 40 * MIN, end: Date.now() - 1 });
    pool.release(quiet);
    expect(told()).toEqual([]);
    pool.keepQuiet({ what: 'frames', set: Date.now() - 90 * MIN, end: Date.now() - 45 * MIN });
    expect(told().join()).toContain('waits');
  });
});
