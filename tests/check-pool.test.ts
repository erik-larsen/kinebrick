import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir, totalmem } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
import { alive, booking, commandKey, estimateMb, LEAST_MB, limitsFile, limitsOf, partCounts, Peaks, Pool, poolDir, startProcesses } from '../scripts/check-pool.ts';

// The machine's check pool (see scripts/check-pool.ts): a check starts a child only while the
// live entries and this one stay within the budget, or alone; entries of processes that are gone
// don't count.
describe('the check pool', () => {
  const dirs: string[] = [];
  const fresh = (budget: number) => {
    const dir = mkdtempSync(join(tmpdir(), 'check-pool-'));
    dirs.push(dir);
    // Ten processes, whatever machine the tests run on.
    return new Pool(dir, budget, 10);
  };
  afterEach(() => {
    for (const d of dirs.splice(0)) for (const f of [d, `${d}-peaks.json`, limitsFile(d)]) rmSync(f, { recursive: true, force: true });
  });
  // A process id that has ended.
  const dead = () => spawnSync('true').pid!;

  it('counts what is live against the budget', () => {
    const pool = fresh(1000);
    const a = pool.tryReserve(600, 'a');
    expect(a).not.toBeNull();
    expect(pool.tryReserve(500, 'b')).toBeNull();
    const c = pool.tryReserve(400, 'c');
    expect(c).not.toBeNull();
    expect(pool.used()).toBe(1000);
    pool.release(a!);
    expect(pool.used()).toBe(400);
    expect(pool.tryReserve(500, 'b')).not.toBeNull();
  });

  it('lets no more than the most processes run, though memory would allow more', () => {
    const pool = fresh(100000);
    const names = Array.from({ length: 10 }, (_, i) => pool.tryReserve(10, `p${i}`));
    expect(names.every((n) => n !== null)).toBe(true);
    expect(pool.tryReserve(10, 'eleventh')).toBeNull();
    pool.release(names[0]!);
    expect(pool.tryReserve(10, 'eleventh')).not.toBeNull();
  });

  // How many processes at once, by Erik's rule: "the found knee on local machines; the limit on github
  // machines". And the memory limit, which keeps the Mac mini from running out of memory, as it twice did.
  const half = Math.floor(totalmem() / 2 ** 20 / 2);
  const ours = {}; // the environment of a machine of ours
  const github = { GITHUB_ACTIONS: 'true' };

  it('on a machine of ours without a measured figure, starts with its threads minus 2, and at least 1, in half its memory', () => {
    expect([12, 20, 4, 3, 2, 1].map((threads) => startProcesses(threads))).toEqual([10, 18, 2, 1, 1, 1]);
    const { dir } = fresh(1000);
    expect(limitsOf(dir, 12, ours)).toEqual({ processes: 10, mb: half, from: 'start' });
    for (const text of ['{"processes":"many","mb":0}', '{"processes":0}', 'cut o', 'null']) {
      writeFileSync(limitsFile(dir), text);
      expect(limitsOf(dir, 12, ours)).toEqual({ processes: 10, mb: half, from: 'start' });
    }
  });

  it("on a machine of ours that was measured, takes the figures from the file beside its pool's folder", () => {
    const { dir } = fresh(1000);
    writeFileSync(limitsFile(dir), '{"processes":10,"measured":"when","mb":32000}');
    expect(limitsOf(dir, 20, ours)).toEqual({ processes: 10, mb: 32000, from: 'measured' });
    // The knee may be above the start value.
    writeFileSync(limitsFile(dir), '{"processes":12,"measured":"when"}');
    expect(limitsOf(dir, 12, ours)).toEqual({ processes: 12, mb: half, from: 'measured' });
  });

  it("on a machine of GitHub's, runs as many as it has threads, in half its memory", () => {
    const { dir } = fresh(1000);
    expect(limitsOf(dir, 4, github)).toEqual({ processes: 4, mb: half, from: 'github' });
    expect(limitsOf(dir, 4, { GITHUB_ACTIONS: 'false' })).toEqual({ processes: 2, mb: half, from: 'start' });
  });

  it('a pool made without figures has those of its machine', () => {
    const { dir } = fresh(1000);
    const { processes, mb } = limitsOf(dir);
    expect([new Pool(dir).most, new Pool(dir).budget]).toEqual([processes, mb]);
  });

  it("this machine's own pool gives out half its memory", () => {
    // On a runner, which has a chosen figure, the tests run too.
    if (existsSync(join(import.meta.dirname, '../../runner.ts'))) return;
    const own = process.env.KINEBRICK_POOL_DIR;
    delete process.env.KINEBRICK_POOL_DIR;
    try {
      expect(new Pool(poolDir()).budget).toBe(half);
    } finally {
      if (own !== undefined) process.env.KINEBRICK_POOL_DIR = own;
    }
  });

  it('a second folder on the machine, which shares its pool by a link, has its figures and none of its own', () => {
    const { dir } = fresh(1000);
    const second = join(fresh(1000).dir, 'check-pool');
    symlinkSync(dir, second);
    writeFileSync(`${second}-limits.json`, '{"processes":18,"mb":60000}');
    expect(limitsOf(second, 12, ours)).toEqual({ processes: 10, mb: half, from: 'start' });
  });

  it('says once that its figure is only a start value, and nothing where it was measured', () => {
    const { dir } = fresh(1000);
    const run = (env: Record<string, string>) => spawnSync(process.execPath, ['--import', 'tsx', 'scripts/check-pool.ts', 'run', '--mb', '10', '--what', 'a command', '--', process.execPath, '-e', ''], { encoding: 'utf-8', env: { ...process.env, GITHUB_ACTIONS: '', KINEBRICK_POOL_DIR: dir, ...env } }).stderr;
    expect(run({}).match(/a start value/g)).toHaveLength(1);
    expect(run(github)).not.toMatch(/a start value/);
    writeFileSync(limitsFile(dir), '{"processes":3,"measured":"when"}');
    expect(run({})).not.toMatch(/a start value/);
  });

  it('drops the entries of processes that are gone', () => {
    const pool = fresh(1000);
    writeFileSync(join(pool.dir, '1-0.json'), JSON.stringify({ owner: dead(), child: null, mb: 900, what: 'gone' }));
    const kept = pool.tryReserve(700, 'kept')!;
    expect(pool.used()).toBe(700);
    expect(readdirSync(pool.dir)).not.toContain('1-0.json');
    // Once the child it was reserved for has ended, the entry goes too.
    pool.started(kept, dead());
    expect(pool.used()).toBe(0);
  });

  it('lets a child larger than the budget run, alone', () => {
    const pool = fresh(1000);
    const big = pool.tryReserve(5000, 'big');
    expect(big).not.toBeNull();
    expect(pool.tryReserve(1, 'small')).toBeNull();
    pool.release(big!);
    expect(pool.tryReserve(1, 'small')).not.toBeNull();
    expect(pool.tryReserve(5000, 'big')).toBeNull();
  });

  // A waiter's file, as if it had begun to wait `ago` ms ago.
  const waitedFor = (pool: Pool, ticket: string, ago: number) => {
    const file = join(pool.dir, ticket);
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf-8')), since: Date.now() - ago }));
  };

  it('lets a younger request that fits pass an older one that does not, which starts as soon as it fits', () => {
    const pool = fresh(1000);
    const a = pool.tryReserve(800, 'a')!;
    const big = pool.enqueue(500, 'big');
    const small = pool.enqueue(100, 'small');
    expect(pool.tryReserve(500, 'big', big)).toBeNull();
    expect(pool.tryReserve(100, 'small', small)).not.toBeNull();
    // One that has only just come passes it too.
    expect(pool.tryReserve(100, 'new')).not.toBeNull();
    expect(pool.waiters().map(([name]) => name)).toEqual([big]);
    // Room for the large one: no younger one takes it first.
    pool.release(a);
    expect(pool.tryReserve(100, 'newer')).toBeNull();
    expect(pool.tryReserve(500, 'big', big)).not.toBeNull();
    expect(pool.waiters()).toEqual([]);
    expect(pool.tryReserve(100, 'newer')).not.toBeNull();
    expect(pool.used()).toBe(800);
  });

  it('lets no younger request pass one that has waited longer than its patience', () => {
    const pool = fresh(1000);
    const a = pool.tryReserve(800, 'a')!;
    const big = pool.enqueue(500, 'big');
    const small = pool.enqueue(100, 'small');
    waitedFor(pool, big, pool.patience + 1000);
    expect(pool.tryReserve(100, 'small', small)).toBeNull();
    expect(pool.tryReserve(100, 'new')).toBeNull();
    pool.release(a);
    expect(pool.tryReserve(100, 'small', small)).toBeNull();
    expect(pool.tryReserve(500, 'big', big)).not.toBeNull();
    expect(pool.tryReserve(100, 'small', small)).not.toBeNull();
  });

  it('lets no dead waiter hold anyone back', () => {
    const pool = fresh(1000);
    writeFileSync(join(pool.dir, 'wait-1-0.json'), JSON.stringify({ owner: dead(), mb: 900, what: 'gone', since: 0 }));
    expect(pool.tryReserve(100, 'after')).not.toBeNull();
    expect(readdirSync(pool.dir)).not.toContain('wait-1-0.json');
  });

  it('waits in turn, and drops its waiting entry once it has room', async () => {
    const pool = fresh(1000);
    const a = pool.tryReserve(900, 'a')!;
    const waiting = pool.reserve(500, 'later');
    expect(pool.waiters().length).toBe(1);
    pool.release(a);
    const got = await waiting;
    expect(got).toMatch(/\.json$/);
    expect(pool.waiters()).toEqual([]);
    expect(pool.used()).toBe(500);
  });

  it('takes a lock left by a process that is gone', () => {
    const pool = fresh(1000);
    mkdirSync(join(pool.dir, 'lock'));
    writeFileSync(join(pool.dir, 'lock', 'owner'), String(dead()));
    expect(pool.tryReserve(10, 'after')).not.toBeNull();
  });

  it('tells a live process from one that is gone', () => {
    expect(alive(process.pid)).toBe(true);
    expect(alive(dead())).toBe(false);
  });

  it("runs a heavy command through the pool, entered while it runs, and drops it when the command fails", () => {
    const dir = mkdtempSync(join(tmpdir(), 'check-pool-'));
    dirs.push(dir);
    const seen = join(dir, 'seen.txt');
    // The command lists the pool while it runs, then fails.
    const wrapper = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/check-pool.ts', 'run', '--mb', '50', '--what', 'a failing command', '--', 'sh', '-c', `ls ${dir} > ${seen}; exit 3`], { env: { ...process.env, KINEBRICK_POOL_DIR: dir }, encoding: 'utf-8' });
    expect(wrapper.status).toBe(3);
    expect(readFileSync(seen, 'utf-8').split('\n').filter((f) => f.endsWith('.json'))).toHaveLength(1);
    expect(readdirSync(dir).filter((f) => f.endsWith('.json'))).toEqual([]);
    expect(wrapper.stderr).toContain('a failing command: exit 3');
  });

  it("drops the wrapper's entry when its command asks the pool for room itself, so that the two cannot wait for each other", () => {
    const dir = mkdtempSync(join(tmpdir(), 'check-pool-'));
    dirs.push(dir);
    // As on 23 November: a budget of 1000, a wrapper at 500, and an older request of 600 waiting.
    // The command asks for 300 as a function check does for a child. With the wrapper's 500 held,
    // the 600 never has room and the 300 waits behind it for ever.
    const older = new Pool(dir, 1000);
    const kid = join(dir, 'kid.mts');
    writeFileSync(
      kid,
      [
        `import { Pool } from ${JSON.stringify(resolve('scripts/check-pool.ts'))};`,
        `const pool = new Pool(${JSON.stringify(dir)}, 1000);`,
        "const got = await pool.reserve(300, 'a child');",
        'pool.release(got);',
      ].join('\n'),
    );
    const args = ['--import', 'tsx', 'scripts/check-pool.ts', 'run', '--mb', '500', '--what', 'a wrapped check', '--', process.execPath, '--import', 'tsx', kid];
    const wrapper = spawn(process.execPath, args, { env: { ...process.env, KINEBRICK_POOL_DIR: dir }, stdio: 'ignore' });
    // If the two do wait for each other, the test ends by its time limit: the wrapper is stopped then.
    onTestFinished(() => void wrapper.kill('SIGTERM'));
    let waiting: Promise<string> | null = null;
    return new Promise<void>((done, fail) => {
      const timer = setInterval(() => {
        // The older request enters once the wrapper is in: it waits, as the tests' 8,500 MB did.
        const names = readdirSync(dir).filter((f) => f.endsWith('.json'));
        if (names.length === 1 && !names[0].startsWith('wait-') && !waiting) waiting = older.reserve(600, 'older');
      }, 20);
      wrapper.on('exit', async (code) => {
        clearInterval(timer);
        try {
          expect(code).toBe(0);
          expect(waiting).not.toBeNull();
          older.release(await waiting!);
          expect(readdirSync(dir).filter((f) => f.endsWith('.json'))).toEqual([]);
          done();
        } catch (err) {
          fail(err);
        }
      });
    });
  }, 20_000);

  // A command whose child starts a grandchild in a process group of its own, as Playwright starts
  // a browser (decision 255), that takes about 100 MB; the child writes its id, waits `ms`, and ends.
  const withGrandchild = (dir: string, ms: number) => {
    const kid = join(dir, 'kid.mjs');
    writeFileSync(
      kid,
      [
        "import { spawn } from 'node:child_process';",
        "import { writeFileSync } from 'node:fs';",
        "const g = spawn(process.execPath, ['-e', 'const b = Buffer.alloc(100 * 2 ** 20, 1); setInterval(() => b[0]++, 1000)'], { detached: true, stdio: 'ignore' });",
        'g.unref();',
        `writeFileSync(${JSON.stringify(join(dir, 'grandchild'))}, String(g.pid));`,
        `setTimeout(() => {}, ${ms});`,
      ].join('\n'),
    );
    return [process.execPath, '--import', 'tsx', 'scripts/check-pool.ts', 'run', '--mb', '50', '--what', 'a browser', '--', process.execPath, kid];
  };
  const grandchild = (dir: string) => Number(readFileSync(join(dir, 'grandchild'), 'utf-8'));

  it('counts a process the command made in another process group, and stops it when the command ends', () => {
    const dir = mkdtempSync(join(tmpdir(), 'check-pool-'));
    dirs.push(dir);
    const [node, ...args] = withGrandchild(dir, 2500);
    const wrapper = spawnSync(node, args, { env: { ...process.env, KINEBRICK_POOL_DIR: dir }, encoding: 'utf-8' });
    expect(wrapper.status).toBe(0);
    expect(Number(/peak (\d+) MB/.exec(wrapper.stderr)![1])).toBeGreaterThan(100);
    expect(wrapper.stderr).toContain('1 of its processes outlived it and were stopped');
    expect(alive(grandchild(dir))).toBe(false);
  });

  it('stops a process the command made in another process group when the wrapper is stopped', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'check-pool-'));
    dirs.push(dir);
    const [node, ...args] = withGrandchild(dir, 60_000);
    const wrapper = spawn(node, args, { env: { ...process.env, KINEBRICK_POOL_DIR: dir }, stdio: 'ignore' });
    for (let i = 0; i < 100 && !existsSync(join(dir, 'grandchild')); i++) await new Promise((r) => setTimeout(r, 100));
    // Measured once at least, as a browser is long before anyone stops its sweep.
    await new Promise((r) => setTimeout(r, 1500));
    wrapper.kill('SIGTERM');
    const code = await new Promise((resolve) => wrapper.on('exit', resolve));
    expect(code).toBe(143);
    expect(alive(grandchild(dir))).toBe(false);
    expect(readdirSync(dir).filter((f) => f.endsWith('.json'))).toEqual([]);
  }, 20_000);

  it('measures a command that is over in less than a second', () => {
    const dir = mkdtempSync(join(tmpdir(), 'check-pool-'));
    dirs.push(dir);
    const quick = ['-e', 'const b = Buffer.alloc(100 * 2 ** 20, 1); setTimeout(() => b[0], 300)'];
    const wrapper = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/check-pool.ts', 'run', '--mb', '50', '--what', 'a quick command', '--', process.execPath, ...quick], { env: { ...process.env, KINEBRICK_POOL_DIR: dir }, encoding: 'utf-8' });
    expect(Number(/peak (\d+) MB/.exec(wrapper.stderr)![1])).toBeGreaterThan(100);
  });

  it('books the last peak and a quarter where more than twice that peak is asked, unless it is meant', () => {
    expect(booking(8500, undefined, false)).toEqual({ mb: 8500, say: null });
    expect(booking(1500, 1000, false).mb).toBe(1500);
    expect(booking(1500, 1000, false).say).toContain('1500 MB asked; the last runs of this command peaked at 1000');
    expect(booking(900, 1000, false).mb).toBe(900);
    expect(booking(8500, 1000, false).mb).toBe(1250);
    expect(booking(8500, 1000, false).say).toContain('booked at 1250 MB instead');
    expect(booking(8500, 1000, true).mb).toBe(8500);
    // Never lowered under the least, nor raised to it.
    expect(booking(8500, 40, false).mb).toBe(LEAST_MB);
    expect(booking(300, 40, false).mb).toBe(300);
  });

  it('knows a command again from another folder and with another port', () => {
    expect(commandKey(['npx', 'tsx', '/a/b/scripts/x.ts', 'http://localhost:5191', '--one', '8110-1'], '/a/b')).toBe(commandKey(['npx', 'tsx', 'scripts/x.ts', 'http://localhost:5173', '--one', '8110-1'], '/c'));
    expect(commandKey(['npm', 'run', 'pins'], '/a')).not.toBe(commandKey(['npm', 'run', 'pivots'], '/a'));
  });

  it('keeps the highest of the last peaks of a command, beside the folder', () => {
    const pool = fresh(1000);
    const peaks = new Peaks(pool);
    expect(peaks.of('x')).toBeUndefined();
    for (const mb of [900, 100, 200, 300, 200]) peaks.keep('x', mb);
    expect(peaks.of('x')).toBe(900);
    peaks.keep('x', 250); // the 900 is the sixth from the last now
    expect(new Peaks(pool).of('x')).toBe(300);
    expect(peaks.of('y')).toBeUndefined();
    expect(readdirSync(pool.dir)).toEqual([]);
  });

  it("books a command by its last peak at its second run, and says both figures", () => {
    const dir = mkdtempSync(join(tmpdir(), 'check-pool-'));
    dirs.push(dir);
    const seen = join(dir, 'seen.txt');
    const command = ['sh', '-c', `cat ${dir}/*-0.json > ${seen}; sleep 0.3`];
    const go = (...more: string[]) => spawnSync(process.execPath, ['--import', 'tsx', 'scripts/check-pool.ts', 'run', '--mb', '8500', ...more, '--what', 'a stale booking', '--', ...command], { env: { ...process.env, KINEBRICK_POOL_DIR: dir }, encoding: 'utf-8' }).stderr;
    expect(go()).not.toContain('MB asked');
    expect(readFileSync(seen, 'utf-8')).toContain('"mb":8500');
    expect(go()).toMatch(/a stale booking: 8500 MB asked; the last runs of this command peaked at \d+\. .*booked at 500 MB instead/);
    expect(readFileSync(seen, 'utf-8')).toContain('"mb":500');
    expect(go('--meant')).toContain('booked as asked (--meant)');
    expect(readFileSync(seen, 'utf-8')).toContain('"mb":8500');
  });

  it('estimates from the part count, and reads part counts past quoted commas', () => {
    expect(estimateMb(4079)).toBe(4059);
    const dir = mkdtempSync(join(tmpdir(), 'check-pool-'));
    dirs.push(dir);
    const csv = join(dir, 'sets.csv');
    writeFileSync(csv, 'set_num,name,parts,year,omr_parts\n1-1,"Car, Big",100,1990,90\n2-1,Crane,50,1991,\n');
    const parts = partCounts(csv);
    expect(parts.get('1-1')).toBe(90);
    expect(parts.get('2-1')).toBe(50);
  });
});
