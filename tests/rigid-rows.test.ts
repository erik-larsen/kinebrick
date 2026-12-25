import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import type { Mechanism } from '../src/mechanism.ts';
import { load, readShapes } from './sets/load.ts';

// A row between two bodies of one model says how they move against each other, so a motion of
// the whole model as one (turning about any axis, or moving along one) meets it, to the last bit
// but for rounding (decision 428). One that doesn't stops the model from moving as one where it
// should: the 42131 D11 Bulldozer's universal joints, their two ends built a hair apart and each
// written at its own end, kept it from turning about one stopped track. Lifted, so that no row of
// the ground is in it. Each kind of row the solver writes is in the sample: joints (turning,
// sliding, balls), universal joints (and grooved balls that hang in their sockets), links,
// spinners, gears, screws, rests, loops and strings.

// For each kind of row (the holds left out), the most any of the six motions of the whole model
// breaks one of its rows: turning about x, y, z through the origin, then moving along x, y, z.
function broken(mech: Mechanism): Map<string, number[]> {
  const kin = new Kinematics(mech, { lifted: true }) as any;
  kin.traceNames = [];
  const rows = kin.buildEquations(null, null, false);
  const names: string[] = kin.traceNames;
  const out = new Map<string, number[]>();
  for (let k = 0; k < 6; k++) {
    rows.forEach((row: any, i: number) => {
      if (names[i] === 'holds') return;
      // The motion: every body turning (or moving) alike, k picking which.
      let v = 0;
      for (const [j, x] of row.entries()) if (j % 6 === k) v += x;
      const most = out.get(names[i]) ?? [0, 0, 0, 0, 0, 0];
      most[k] = Math.max(most[k], Math.abs(v));
      out.set(names[i], most);
    });
  }
  return out;
}

// The most a kind's rows break, over the motions given (all six unless said).
const worst = (found: Map<string, number[]>, kind: string, motions = [0, 1, 2, 3, 4, 5]) => Math.max(0, ...motions.map((k) => found.get(kind)?.[k] ?? 0));

const own = ['models/8448-Super Car.mpd', 'models/8880-Super Car.mpd', 'models/856-Bulldozer.mpd', 'models/linear-actuator.ldr', 'models/858-Auto Engines-Inline Engine.mpd', 'models/855-Mobile Crane.mpd'];
for (const file of own) await readShapes(file);

describe('a motion of the whole model as one breaks none of its rows', () => {
  for (const file of own) {
    it(`${file}: no row but the strings' breaks`, () => {
      const found = broken(load(file).mech);
      for (const kind of found.keys()) if (kind !== 'strings') expect(worst(found, kind), kind).toBeLessThan(1e-9);
    });
  }

  // A hook hangs plumb, so tilting the whole model swings it off beneath its pulleys: its rows are
  // gravity's, and only turning about the upright and moving are asked of the strings' rows. Those take
  // the string's length by finite differences (see Kinematics.stringRate), each circle's against the body
  // whose axis the string's plane is square to, so they hold as the others do. With the plane held still,
  // the 855's broke by 0.066 for each radian, the 8258's by 9.8 and the 42082's by 24.5. With its turning
  // counted beside, they broke by the differences' own errors, up to 0.01, which this test let by: closing the
  // 42042 Crawler Crane's strings slid the crane along (tests/string-push.test.ts).
  it("the 855 Mobile Crane's strings: turning about the upright breaks none of their rows", () => {
    const found = broken(load('models/855-Mobile Crane.mpd').mech);
    expect(worst(found, 'strings', [1, 3, 4, 5])).toBeLessThan(1e-9);
  });

  // Sets whose models carry what the models above don't: universal joints built a hair apart (the
  // 42131 D11 Bulldozer's, before decision 428), grooved balls hanging in their sockets (the 42129
  // 4x4 Mercedes-Benz Zetros's), rests and screws on one model (the 42078 Mack Anthem's).
  const omr = (set: string) => (existsSync('omr') ? readdirSync('omr').find((f) => f.startsWith(`${set} `)) : undefined);
  for (const set of ['8258-1', '8285-1', '42042-1', '42082-1', '42108-1']) {
    const file = omr(set);
    it.skipIf(!file)(`${set}: turning about the upright breaks none of its string's rows`, async () => {
      const found = broken((await loadModel(`omr/${file}`, true)).mech);
      expect(worst(found, 'strings', [1, 3, 4, 5])).toBeLessThan(1e-9);
    });
  }
  for (const set of ['42131-1', '42129-1', '42078-1']) {
    const file = omr(set);
    it.skipIf(!file)(`${set}: no row but the strings' breaks`, async () => {
      const found = broken((await loadModel(`omr/${file}`, true)).mech);
      for (const kind of found.keys()) if (kind !== 'strings') expect(worst(found, kind), kind).toBeLessThan(1e-9);
    });
  }
});
