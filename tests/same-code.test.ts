// When the locomotion test may leave a row unplayed (same-code.ts), in a small copy of its own.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { rowsTold, rowStands, unchangedSince } from '../scripts/drags/same-code.ts';

// A copy with two commits: `older`, then a change in src, `last`.
function copy() {
  const folder = mkdtempSync(join(tmpdir(), 'same-code-'));
  const git = (...args: string[]) => {
    const run = spawnSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@localhost', '-c', 'commit.gpgsign=false', ...args], { cwd: folder, encoding: 'utf-8' });
    if (run.status !== 0) throw new Error(run.stderr);
    return run.stdout.trim();
  };
  const write = (file: string, text: string) => {
    mkdirSync(join(folder, file, '..'), { recursive: true });
    writeFileSync(join(folder, file), text);
  };
  const commit = () => {
    git('add', '-A');
    git('commit', '-q', '-m', 'x');
    return git('rev-parse', '--short', 'HEAD');
  };
  git('init', '-q');
  write('src/solver.ts', 'one');
  write('data/sets/1.json', '{}');
  write('data/locomotion/1.json', '{}');
  const older = commit();
  write('src/solver.ts', 'two');
  const last = commit();
  // Whether a row played at `at` that turned no ground wheel is left unplayed now.
  const skipped = (at?: string) => rowStands({ name: 'Winch', drives: false, playedAt: at }, (c) => unchangedSince(c, folder));
  return { older, last, write, skipped };
}

describe('a row that turned no ground wheel', () => {
  it('is skipped at the same commit with a clean tree, and played again from an older one', () => {
    const { older, last, skipped } = copy();
    expect(skipped(last)).toBe(true);
    expect(skipped(older)).toBe(false);
    expect(skipped('fffffff')).toBe(false); // a commit this copy doesn't have
    expect(skipped(undefined)).toBe(false); // a record from before playedAt
  });
  it('is played again where src changed, committed or not', () => {
    const { last, write, skipped } = copy();
    write('src/solver.ts', 'three');
    expect(skipped(last)).toBe(false);
  });
  it('is played again where a data file is new, but not for the test records', () => {
    const { last, write, skipped } = copy();
    write('data/locomotion/1.json', '{"changed":true}');
    write('data/locomotion/2.json', '{}');
    expect(skipped(last)).toBe(true);
    write('data/errata/1.json', '{}');
    expect(skipped(last)).toBe(false);
  });
});

it('a row that turned a wheel, or ended in an error, is always played', () => {
  for (const was of [{ drives: true }, { turnsWheel: true }, { error: 'x' }]) expect(rowStands({ ...was, playedAt: 'a' }, () => true)).toBe(false);
  expect(rowStands(undefined, () => true)).toBe(false);
});

it('the log says how many rows were played and how many skipped', () => {
  expect(rowsTold([{}, {}, { notPlayed: 'x' }, { steering: true }])).toBe('rows: 2 played, 1 skipped (turned no ground wheel on this same code), 1 steering, never played');
  expect(rowsTold([{}, { error: 'the page closed' }])).toMatch(/^rows: 1 played, 0 skipped .*; 1 sets whose rows ended in an error/);
});
