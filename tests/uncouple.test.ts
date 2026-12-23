// The uncoupling (gap 9 of decision 451, its first step; see uncouple in scripts/train-checks.ts):
// a coupling opened, and the train run away from the cars beyond it, which stand.

import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { checkTrainSet, rodsOf } from '../scripts/train-checks.ts';
import { carBodies } from '../src/track.ts';

describe('a train uncoupled', () => {
  const record = 'data/trains/4563-1.json';
  const set = existsSync(record) ? JSON.parse(readFileSync(record, 'utf-8')) : null;
  // It reads the LDraw parts library, which GitHub's checkout doesn't have: skipped there.
  it.skipIf(!set || !existsSync('ldraw/LDConfig.ldr'))('the 4563: its locomotive runs 640 LDU away from its wagons, which stand still', async () => {
    const opened = set.curated.functions.find((f: { kind?: string }) => f.kind === 'uncouple');
    expect(opened.coupling).toBe('p167 2959c01 to p273 2959c01');
    // (And a magnet and a wheel, which no coupling joins: no uncoupling there.)
    const none = { ...opened, coupling: 'p167 2959c01 to p74 57877c01' };
    const found = await checkTrainSet({ ...set, curated: { ...set.curated, functions: [opened, none] } });
    const [run, wrong] = found.functions;
    expect(run.result).toBe('works');
    expect(run.travelled).toBeGreaterThanOrEqual(640);
    expect(run.stood).toBeLessThan(1);
    expect(run.placeOff).toBeLessThan(2);
    expect(wrong.result).toBe('no');
  }, 120_000);
});

// The rods a train's wheels move are no parts an uncoupling keeps in place (see rodsOf): the 10194's
// side rods, connecting rods and pistons, and not its frame, its drive line or its truck.
it.skipIf(!existsSync('ldraw/LDConfig.ldr'))("the 10194's side rods, connecting rods and pistons are the rods its wheels move", async () => {
  const { parts, mech } = await loadModel('models/trains/10194-Emerald Night.mpd', true);
  const rods = rodsOf(mech, new Set(carBodies(mech).values()));
  const names = [...rods].map((b) => mech.bodies[b].parts.map((p) => parts[p].name.replace('.dat', '')).sort().join(' ')).sort();
  const [side, connecting, piston] = [/40490/, /^32017$/, /^32002 32013 3706$/].map((re) => names.filter((n) => re.test(n)).length);
  expect([side, connecting, piston, names.length]).toEqual([2, 2, 2, 6]);
});
