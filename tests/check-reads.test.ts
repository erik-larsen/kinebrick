import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { changedBetween, checkReads, touched } from '../scripts/check-reads.ts';

// Two steps of join 764 (30 December 2026), each from the commit before it: a changeover catch that stands at no ring
// (src/shift.ts), and a second press of Play, which only the page knows.
const PRESS = ['9086bf1b1', '63d3e306b'] as const;
const CATCH = ['63d3e306b', '07e207064'] as const;
// GitHub's machines have only the newest commit of the history.
const known = [...PRESS, ...CATCH].every((commit) => spawnSync('git', ['cat-file', '-e', `${commit}^{commit}`]).status === 0);

describe('the files the function check reads', () => {
  it('are the check, what it imports, and what that imports, not the page', async () => {
    const reads = await checkReads();
    expect(reads).toEqual(expect.arrayContaining(['scripts/check-functions.ts', 'scripts/causes.ts', 'src/kinematics.ts', 'src/shift.ts']));
    expect(reads).not.toContain('src/main.ts');
    expect(reads.filter((f) => f.includes('node_modules'))).toEqual([]);
  });

  it.skipIf(!known)("are touched by join 764's step 8, in src/shift.ts, and not by its step 7", async () => {
    const reads = await checkReads();
    expect(touched(changedBetween(...CATCH), reads)).toEqual({ read: ['src/shift.ts'], byPath: [], others: ['tests/catch-ring-across.test.ts'] });
    expect(touched(changedBetween(...PRESS), reads)).toEqual({ read: [], byPath: [], others: ['scripts/drags/panel.ts', 'src/main.ts', 'src/row-settings.ts', 'tests/row-switch.test.ts'] });
  });

  it('are told from what the check opens by its path, and from the rest', () => {
    const changed = ['data/sets/42077-1.json', 'docs/plan.md', 'models/gearbox.mpd', 'package-lock.json', 'packed/titles.json', 'src/shift.ts'];
    expect(touched(changed, ['src/shift.ts'])).toEqual({ read: ['src/shift.ts'], byPath: ['data/sets/42077-1.json', 'models/gearbox.mpd', 'package-lock.json', 'packed/titles.json'], others: ['docs/plan.md'] });
  });
});
