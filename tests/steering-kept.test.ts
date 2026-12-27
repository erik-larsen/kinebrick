import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions, connectedPairs } from '../src/collisions.ts';
import { Kinematics } from '../src/kinematics.ts';
import { neverStops } from '../src/mechanism.ts';

// The steering bodies are found once, on the model as built, and kept (decision 428): a drag back
// after the steering has gone on play is still a steering drag, its tyres pivoting on the ground.
// Found afresh where the model then stood, with no exact motion left to find them by, they came
// back empty, and the 42120 Rescue Hovercraft's knob turned back by moving the whole model.
describe('the steering bodies are kept', () => {
  const file = existsSync('omr') ? readdirSync('omr').find((f) => f.startsWith('42120-1 ')) : undefined;
  it.skipIf(!file)("the 42120's knob, turned on play and back, steers both ways", async () => {
    const { mech, kin } = await loadModel(`omr/${file}`, true);
    const knob = mech.bodyOf[461];
    const joint = kin.parentLink(knob)!.joint;
    for (const way of [1, -1]) {
      kin.holdWhatTheDragDoesntNeed(knob, () => kin.jointMotion(joint) !== null, joint);
      expect(kin.dragSteers()).toBe(true);
      for (let n = 0; n < 6; n++) kin.turnJoint(joint, way * 0.05);
      kin.letGoAfterDrag();
    }
    expect(kin.onPlay).toBeGreaterThan(0.5);
    expect(kin.steeringParts().length).toBeGreaterThan(0);
  });
});

// They are the mechanism's, whichever part is dragged first: found in the middle of the first drag, from within
// its working set, they were that drag's, and kept so for every later one (see Kinematics.asBuilt).
describe('the steering bodies are found on the whole model', () => {
  const tractor = 'omr/8859-1 Tractor.mpd';
  it.skipIf(!existsSync(tractor) || !existsSync('ldraw/parts'))("the 8859's hitch lever ends at the same place after a drag of the steering wheel", async () => {
    const { mech, parts } = await loadModel(tractor, true);
    const read = await partShapes(tractor);
    const built = parts.map((p) => p.matrix);
    const connected = connectedPairs(mech);
    const shapes = parts.map((p, i) => (p.path || p.flexible || mech.roles[i] === 'air hose' ? [] : read[i].shape));
    const collisions = new Collisions(shapes, mech.bodyOf, connected, built);
    for (const k of collisions.faceToFace(mech, built).keys()) connected.add(k);
    collisions.watch(mech.bodyOf, connected, built);
    collisions.ignored = neverStops(mech);
    const hitch = (wheelFirst: boolean) => {
      const kin = new Kinematics(mech);
      const allowed = () => !collisions.check(parts.map((p, i) => kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix)), kin.movedBy) && !kin.atLimit();
      const drag = (part: number, amount: number) => {
        const body = mech.bodyOf[part];
        const { joint } = kin.parentLink(body)!;
        kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
        let turned = 0;
        for (let went = 1; Math.abs(went) > 1e-9 && Math.abs(turned) < Math.abs(amount) - 1e-9; turned += went) went = kin.turnJoint(joint, Math.sign(amount) * 0.05, allowed);
        kin.letGoAfterDrag();
        return turned;
      };
      if (wheelFirst) {
        drag(467, 0.1);
        kin.reset();
      }
      return { ends: drag(503, -1.5), steering: kin.steeringParts() };
    };
    const [alone, after] = [hitch(false), hitch(true)];
    expect(after.steering).toEqual(alone.steering);
    expect(after.steering.length).toBeGreaterThan(0);
    expect(after.ends).toBeCloseTo(alone.ends, 6);
    expect(alone.ends).toBeGreaterThan(-0.7);
  }, 60_000);

  // Their knuckles hang on loose pins, which every drag holds; free, the pins' spin hid them.
  const unimog = 'omr/8110-1 Mercedes-Benz Unimog U 400.mpd';
  it.skipIf(!existsSync(unimog) || !existsSync('ldraw/parts'))("the 8110's steering has the two knuckles that carry its front wheels", async () => {
    const { mech, kin } = await loadModel(unimog, true);
    const steering = kin.steeringBodies();
    for (const part of [1004, 1027]) expect(steering.has(mech.bodyOf[part])).toBe(true);
  }, 60_000);
});
