import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The check of a spring row (decision 755, the orchestrator's rule of 2026-12-21; see checkSpring in
// scripts/check-functions.ts): the model lifted, the control pushed until each shock absorber in
// `moves` has gone half its travel from rest or meets its end, then let go and settled by the
// springs alone; it works where every part comes back. On the 9392 Quad Bike, its function 6 (the
// springs) given a control and a shock absorber here, as a worker's list would.
const FILE = 'omr/9392-1 Quad Bike.mpd';
describe.skipIf(!existsSync(FILE) || !existsSync('ldraw/parts'))('a spring row, in the check', () => {
  const check = (control: string, moves: string[]) => {
    const d = JSON.parse(readFileSync('data/sets/9392-1.json', 'utf-8'));
    const { skip: _, ...fn } = d.curated.functions[5];
    d.curated.functions[5] = { ...fn, control, moves, springBack: true };
    const file = join(mkdtempSync(join(tmpdir(), 'spring-row-')), '9392-1.json');
    writeFileSync(file, JSON.stringify(d));
    const r = spawnSync(process.execPath, ['--max-old-space-size=4000', '--import', 'tsx', 'scripts/check-functions.ts', '--one', file, '--only', '5'], { encoding: 'utf-8', maxBuffer: 1e8 });
    return JSON.parse(r.stdout).functions[5];
  };
  it('works the rear swinging arm: its shock absorber pushed past half its travel, and all back once let go', () => {
    const f = check('p22 32140', ['p6 4254']);
    expect(f.result).toBe('works');
    expect(f.springs['p6 4254']).toBeGreaterThanOrEqual(0.5);
    expect(f.settled).toBeGreaterThan(0);
    expect(f.settled).toBeLessThan(60);
    expect(f.back[0][0][0]).toBeLessThan(0.5);
  }, 120_000);
  it('says no where a part in moves is on no shock absorber', () => {
    const f = check('p22 32140', ['p13 3737']);
    expect(f.result).toBe('no');
    expect(f.cause).toBe('not-sprung');
  }, 120_000);
});
