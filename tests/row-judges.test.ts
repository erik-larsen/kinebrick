import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { judgeHangs, judgeRigid, judgeSpring } from '../scripts/drags/row-judges.ts';

describe('the sweep\'s rows without a turn', () => {
  const spring = { rounds: 1, shocks: [{ ref: 'p7 731c04', most: 0.5, check: 0.5 }], atRest: true, back: 0.1, noNumber: [] as string[] };
  const hangs = { tilt: 1, carried: 30, atRest: true, noNumber: [] as string[] };
  const rigid = (ldu: number, onPlay?: number) => judgeRigid([{ part: 'p3 3001', seen: true, strokes: [{ ldu: 0 }, { ldu, ...(onPlay ? { onPlay } : {}) }] }]);

  it('are judged as before where every figure is a number', () => {
    expect(judgeSpring(spring)).toEqual({ verdict: 'shown' });
    expect(judgeSpring({ ...spring, back: 0.7, atRest: false })).toEqual({ verdict: 'not shown', why: 'a spring row: not every spring was at rest; a part was left 0.7 LDU from where it stood' });
    expect(judgeSpring({ ...spring, rounds: 0, shocks: [{ ref: 'p7 731c04', most: 0.1, check: undefined }] }).why).toBe('a spring row: the row did not go round once in 60 s; p7 731c04 was pushed 10% of its travel, where the check pushed it 0%');
    expect(judgeHangs(hangs)).toEqual({ verdict: 'shown' });
    expect(judgeHangs({ ...hangs, tilt: 6, carried: 4 })).toEqual({ verdict: 'not shown', why: 'a hangs row: what carries the hanging parts turned only 4 degrees; a hanging part tilted 6 degrees' });
    expect(rigid(0.4)).toEqual({ verdict: 'shown' });
    expect(rigid(1.5)).toEqual({ verdict: 'not shown', why: 'a rigid row: p3 3001 moved 1.5 LDU by hand' });
    expect(rigid(1.5, 0.1)).toEqual({ verdict: 'shown', why: 'moved on play only, not counted: p3 3001 1.5 LDU' });
    expect(judgeRigid([{ part: 'p3 3001', seen: false, strokes: [] }])).toEqual({ verdict: 'not shown', why: 'a rigid row: p3 3001 could not be seen' });
  });

  it('are not decided where a figure is no number, and name the part', () => {
    expect(judgeSpring({ ...spring, noNumber: ['p12'] })).toEqual({ verdict: 'not decided', why: 'not decided: the place of p12 was no number' });
    expect(judgeSpring({ ...spring, shocks: [{ ref: 'p7 731c04', most: NaN, check: 0.5 }] })).toEqual({ verdict: 'not decided', why: 'not decided: the place of p7 731c04 was no number' });
    expect(judgeSpring({ ...spring, back: NaN }).verdict).toBe('not decided');
    expect(judgeHangs({ ...hangs, noNumber: ['p5'] })).toEqual({ verdict: 'not decided', why: 'not decided: the place of p5 was no number' });
    expect(judgeHangs({ ...hangs, tilt: NaN }).verdict).toBe('not decided');
    expect(judgeHangs({ ...hangs, carried: NaN }).verdict).toBe('not decided');
    expect(rigid(NaN)).toEqual({ verdict: 'not decided', why: 'not decided: the place of p3 3001 was no number' });
    expect(rigid(NaN, 0.1).verdict).toBe('not decided');
  });
});

describe('a set whose stored record was swept in another mode', () => {
  // No row is played: KB_SWEEP_ONLY names one that the set does not have, so no page is opened.
  const sweep = (stored: object, ...more: string[]) => {
    const folder = mkdtempSync(join(tmpdir(), 'kinebrick-mode-'));
    try {
      const [out, only] = [join(folder, 'out'), join(folder, 'only.json')];
      mkdirSync(out);
      writeFileSync(only, JSON.stringify(['8032-1 99']));
      writeFileSync(join(out, '8032-1.json'), JSON.stringify({ set: '8032-1', functions: [], ...stored }));
      const run = spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/drags/sweep.ts', 'http://127.0.0.1:9', '--one', '8032-1', '--shift', '--listed', ...more], { encoding: 'utf-8', env: { ...process.env, KB_SWEEP_OUT: out, KB_SWEEP_ONLY: only } });
      return { code: run.status, said: run.stdout, written: !!JSON.parse(readFileSync(join(out, '8032-1.json'), 'utf-8')).commit };
    } finally {
      rmSync(folder, { recursive: true });
    }
  };

  it('ends with an error code, as its record is not written, so a runner does not take it for a set with nothing to play', () => {
    const other = sweep({ mode: { a: false, shift: false, listed: true, settle: true } });
    expect(other.said).toContain('its record NOT written over');
    expect([other.written, other.code]).toEqual([false, 1]);
    const same = sweep({ mode: { a: false, shift: true, listed: true, settle: true } });
    expect([same.written, same.code]).toEqual([true, 0]);
  }, 60_000);
});
