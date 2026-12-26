import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel, readParts } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions, connectedPairs } from '../src/collisions.ts';
import type { Kinematics } from '../src/kinematics.ts';
import { inferMechanism, neverStops } from '../src/mechanism.ts';

const ready = existsSync('ldraw/parts/3736.dat');

// The 856 Bulldozer's row 1 plays at 200 turns a minute, and its loader arms come to their end 51.7 radians on.
// There the whole drag was taken again from where it began, three times, without the free-parts rule's holds, to see
// whether a held part was in the way: 4,400 steps in one frame, and the page stood still for 4 seconds
// (25 December 2026). Counted in steps, not timed, so that a busy machine doesn't decide it.
describe.skipIf(!ready)("the 856's loader arms, played to their end", () => {
  it('take no more steps to stop there, however far they came', async () => {
    const file = 'models/856-Bulldozer.mpd';
    const { parts, mech, kin } = await loadModel(file, false);
    const read = await partShapes(file);
    const shapes = parts.map((_, i) => read[i].shape);
    const built = parts.map((p) => p.matrix);
    const connected = connectedPairs(mech);
    const near = new Collisions(shapes, mech.bodyOf, connected, built, true);
    for (const k of near.faceToFace(mech, built).keys()) connected.add(k);
    const collisions = new Collisions(shapes, mech.bodyOf, connected, built);
    collisions.ignored = neverStops(mech);
    const allowed = () => !collisions.check(parts.map((p, i) => kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix))) && !kin.atLimit();
    kin.toggleFreeze(mech.bodyOf[51]);
    let steps = 0;
    const solver = kin as unknown as { advance: (...args: unknown[]) => number };
    const advance = solver.advance;
    solver.advance = function (this: Kinematics, ...args) {
      steps++;
      return advance.apply(this, args);
    };
    const joint = kin.parentLink(mech.bodyOf[50])!.joint;
    kin.holdWhatTheDragDoesntNeed(mech.bodyOf[50], () => kin.jointMotion(joint) !== null, joint);
    // As the motor turns it: 6 degrees at a time, twice where a turn ends short.
    const piece = Math.PI / 30;
    const turn = () => {
      let went = 0;
      for (let k = 0; k < 2 && piece - went > 1e-9; k++) went += kin.turnJoint(joint, piece - went, allowed);
      return went;
    };
    let last = 0;
    for (let n = 0; n < 700; n++) {
      const before = steps;
      const went = turn();
      last = steps - before;
      if (piece - went > 1e-9) break;
    }
    expect(kin.jointAngles[joint]).toBeGreaterThan(50);
    expect(kin.jointAngles[joint]).toBeLessThan(53);
    expect(last).toBeLessThan(150);
    // Pressed on against the same end, it isn't asked again.
    const before = steps;
    expect(turn()).toBeLessThan(0.01);
    expect(steps - before).toBeLessThan(60);
  }, 120_000);
});

// Each lever set for a Play row has the mechanism read again. Finding what hangs on the 8258 Crane Truck's string
// took 5 of the 5.6 seconds that took: for each circle of the string, every connection point's body was asked
// whether it is a hook block by itself, through all the joints of the truck. Compared with the same reading without
// its string, on the same machine, at the same time.
const crane = 'omr/8258-1 Crane Truck.mpd';
describe.skipIf(!ready || !existsSync(crane))("the 8258's string", () => {
  it('takes less time to read than the rest of its mechanism', () => {
    const { parts, table, paths } = readParts(crane, true);
    const roles = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
    // The string is among the paths and on its own drawn parts.
    const bare = parts.map((p) => ({ ...p, path: undefined }));
    const read = (withString: boolean) => {
      const from = performance.now();
      const mech = withString ? inferMechanism(parts, table, roles, paths) : inferMechanism(bare, table, roles);
      return { ms: performance.now() - from, strings: mech.strings.length };
    };
    expect(read(true).strings).toBe(1);
    expect(read(false).strings).toBe(0);
    const [all, without] = [true, false].map((given) => Math.min(read(given).ms, read(given).ms, read(given).ms));
    expect(all).toBeLessThan(2 * without);
  }, 180_000);
});
