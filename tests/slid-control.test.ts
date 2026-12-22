import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { slidInstead } from '../scripts/slid-control.ts';

// A pushed control that slides without turning is worked again along its slide, and counted in LDU
// (see slidInstead).
describe('whether a pushed control is counted by its slide', () => {
  const hinge = { kind: 'revolute' as const, bodyA: 1, bodyB: 2 };
  const slide = { kind: 'slide' as const, bodyA: 3, bodyB: 2 };
  it('counts one that turned neither way along its one slide', () => {
    expect(slidInstead([hinge, slide], 2, [0, 0])).toBe(1);
    expect(slidInstead([hinge, slide], 2, [0.009, -0.009])).toBe(1);
  });
  it('counts one that turned 0.01 rad either way by its turn', () => {
    expect(slidInstead([hinge, slide], 2, [0.01, 0])).toBe(-1);
    expect(slidInstead([hinge, slide], 2, [0, -0.01])).toBe(-1);
  });
  it('leaves alone one on two slides, and one on none of its own', () => {
    expect(slidInstead([hinge, slide, { ...slide, bodyA: 4 }], 2, [0, 0])).toBe(-1);
    expect(slidInstead([hinge, slide], 1, [0, 0])).toBe(-1);
  });
});

// The 42036 Street Motorcycle's telescopic fork (function 3), worked by either of its two legs'
// rods: p228 is the root of its tree and was always counted along its slide; p237 hangs by a hinge
// from the wheel, and was counted as not moving though it slid as far.
const FILE = 'omr/42036-1 Street Motorcycle.mpd';
describe.skipIf(!existsSync(FILE) || !existsSync('ldraw/parts/2910.dat'))('the 42036 fork, in the check', () => {
  it('works by both rods, the second counted in LDU as the first', () => {
    const d = JSON.parse(readFileSync('data/sets/42036-1.json', 'utf-8'));
    d.curated.functions[2] = { ...d.curated.functions[2], control: ['p228 2910', 'p237 2910'] };
    const file = join(mkdtempSync(join(tmpdir(), 'slid-control-')), '42036-1.json');
    writeFileSync(file, JSON.stringify(d));
    const r = spawnSync(process.execPath, ['--max-old-space-size=4000', '--import', 'tsx', 'scripts/check-functions.ts', '--one', file, '--only', '2'], { encoding: 'utf-8', maxBuffer: 1 << 28 });
    const f = JSON.parse(r.stdout).functions.filter(Boolean)[0];
    expect(f.result).toBe('works');
    expect(f.turned[1]).toEqual(f.turned[0]);
    expect(Math.max(...f.turned[1].map(Math.abs))).toBeGreaterThanOrEqual(10);
  }, 120_000);
});
