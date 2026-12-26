import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

describe("a bevel gear on a shaft drawn a little off its arm", () => {
  // Read from the OMR file, which a checkout on GitHub does not have.
  const file = 'omr/42078-1 Mack Anthem.mpd';
  const skip = !existsSync(file) || !existsSync('ldraw/parts');
  it.skipIf(skip)("42078: meshes with the gear of each crane arm's actuator, in a bearing its pins hold stiffly", async () => {
    const { mech } = await loadModel(file, true);
    for (const [a, b] of [[1940, 1983], [2168, 2140]]) {
      expect(mech.meshes.some((m) => m.kind === 'bevel' && [mech.gears[m.gearA].part, mech.gears[m.gearB].part].sort().join() === [a, b].sort().join())).toBe(true);
    }
    for (const connector of [1939, 2167]) {
      const body = mech.bodyOf[connector];
      const pivots = mech.joints.filter((j) => (j.bodyA === body || j.bodyB === body) && j.stiff);
      expect(pivots.length).toBe(1);
    }
  }, 120000);
});

// The pairs of bevel gears whose axes pass more than 1 LDU apart (see BEVEL_APART), in all the sets: a new name here
// is a pair joined by the wider limit alone, to be looked at before it is taken. It reads every set, over two
// minutes' work, so it runs on GitHub, and here with KINEBRICK_ALL_SETS=1.
describe('bevel gears whose axes pass more than 1 LDU apart', () => {
  const sets = readdirSync('data/sets').filter((f) => /^\d.*-\d+\.json$/.test(f));
  const models = sets.map((f) => JSON.parse(readFileSync(`data/sets/${f}`, 'utf-8')).curated.model as string | null).filter((m): m is string => !!m);
  it.skipIf(!(process.env.CI || process.env.KINEBRICK_ALL_SETS === '1') || !existsSync('ldraw/parts') || !models.every((m) => existsSync(m)))("are the 42078's two, and no other", async () => {
    const found: string[] = [];
    for (const model of models) {
      const { mech, parts } = await loadModel(model, true);
      for (const m of mech.meshes) {
        if (m.kind !== 'bevel') continue;
        const [a, b] = [mech.gears[m.gearA], mech.gears[m.gearB]];
        const across = a.axis.clone().cross(b.axis);
        if (across.length() < 0.1) continue;
        const apart = Math.abs(b.center.clone().sub(a.center).dot(across.normalize()));
        if (apart > 1) found.push(`${model.replace(/^.*\//, '').split(/[ -]/)[0]}: p${a.part} ${parts[a.part].name} and p${b.part} ${parts[b.part].name}, ${apart.toFixed(2)} LDU`);
      }
    }
    expect(found).toEqual(['42078: p1940 6589.dat and p1983 87407.dat, 2.05 LDU', '42078: p2140 87407.dat and p2168 6589.dat, 2.05 LDU']);
  }, 1_200_000);
});
