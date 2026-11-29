// A job's progress lines (scripts/progress.ts, decision 389's step 9): written beside the job's pool
// entry when the pool's wrapper runs it, read by the hung-task check; one older than its entry
// (left by a killed job whose entry name came round again) is passed by.
import { describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Pool } from '../scripts/check-pool.ts';
import { look } from '../scripts/pool-watch.ts';
import { PROGRESS, progress } from '../scripts/progress.ts';

describe('progress lines', () => {
  it('are written beside the entry and read by the watch, but not when older than the entry', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kinebrick-progress-'));
    const was = process.env.KINEBRICK_POOL_ENTRY;
    try {
      const pool = new Pool(dir);
      const name = pool.tryReserve(100, 'sweep 9397-1')!;
      pool.started(name, process.pid);
      process.env.KINEBRICK_POOL_ENTRY = join(dir, name);
      progress('9397-1 fn6');
      progress('9397-1 6 B p1451 86652');
      const lines = readFileSync(join(dir, name + PROGRESS), 'utf-8').trim().split('\n');
      expect(lines).toHaveLength(2);
      expect(lines[1]).toMatch(/^\d{4}-\d\d-\d\dT[\d:.]+Z 9397-1 6 B p1451 86652$/);
      const seen = look(dir).seen.find((s) => s.name === name)!;
      expect(seen.progress?.line).toBe(lines[1]);
      // Left from long before the entry: not this job's.
      const old = new Date(Date.now() - 3600_000);
      utimesSync(join(dir, name + PROGRESS), old, old);
      expect(look(dir).seen.find((s) => s.name === name)!.progress).toBeUndefined();
      pool.release(name);
      rmSync(join(dir, name + PROGRESS));
      // Once the entry is gone, nothing is written.
      progress('after');
      expect(existsSync(join(dir, name + PROGRESS))).toBe(false);
      // Outside the wrapper, nothing either.
      delete process.env.KINEBRICK_POOL_ENTRY;
      writeFileSync(join(dir, 'x.json'), '{}');
      progress('outside');
      expect(existsSync(join(dir, 'x.json' + PROGRESS))).toBe(false);
    } finally {
      if (was === undefined) delete process.env.KINEBRICK_POOL_ENTRY;
      else process.env.KINEBRICK_POOL_ENTRY = was;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
