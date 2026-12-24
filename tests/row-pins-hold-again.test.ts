// Friction pins that a Mechanisms card row freed hold again when another row is played, where their
// parts then stand (the orchestrator's ruling of 2026-12-22; see holdAgain in src/mechanism.ts): the
// three pairs of rows that failed while they stayed free until Reset. Each earlier row's pins freed
// and its control turned, then its pins held again: the model has as many free motions as loaded, the
// next row's control turns, and what the pins hold moves as one and stays where the earlier row left it.
import { existsSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { holdAgain, type Mechanism } from '../src/mechanism.ts';

const PAIRS = [
  { model: 'omr/42039-1 24 Hours Race Car.mpd', earlier: 6, pins: [46, 47, 58, 59, 77, 78], turned: 61, way: -1, next: 2, nextPins: [], control: 1298, lifted: true },
  { model: 'omr/42004-1 Mini Backhoe.mpd', earlier: 4, pins: [153], turned: 147, way: 1, next: 5, nextPins: [173, 175], control: 171 },
  { model: 'omr/42004-1 Mini Backhoe.mpd', earlier: 9, pins: [153, 180], turned: 159, way: 1, next: 5, nextPins: [173, 175], control: 171 },
];

const turn = (kin: Kinematics, mech: Mechanism, part: number, by: number) => {
  const body = kin.whole(mech.bodyOf[part]);
  const joint = kin.parentLink(body)!.joint;
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  const went = kin.turnJoint(joint, by);
  kin.letGoAfterDrag();
  return went;
};

describe('pins a row freed hold again', () => {
  for (const { model, earlier, pins, turned, way, next, nextPins, control, lifted } of PAIRS) {
    it.skipIf(!existsSync(model))(`${model.slice(4)}: function ${earlier}, then ${next}`, async () => {
      const loaded = await loadModel(model, true);
      const freed = loaded.read(loaded.parts, new Set(pins));
      expect(freed.kin.freeMotions().length).toBeGreaterThan(loaded.kin.freeMotions().length);
      expect(Math.abs(turn(freed.kin, freed.mech, turned, way * 0.2))).toBeGreaterThan(0.01);

      // The next row's pins freed, and the earlier row's holding, each part where it was left (as
      // the viewer's poseAsBefore poses the mechanism it reads).
      const both = loaded.read(loaded.parts, new Set([...pins, ...nextPins]));
      const mech = holdAgain(both.mech, new Set(pins));
      const kin = new Kinematics(mech, { lifted: !!lifted });
      kin.scrub = loaded.kin.scrub;
      const bodyThen = mech.bodies.map((b) => freed.mech.bodyOf[b.parts[0]]);
      kin.poseAs(bodyThen.map((b) => freed.kin.poses[b]));
      const at = (k: Kinematics, b: number) => new Vector3().setFromMatrixPosition(k.poses[b]);
      mech.bodies.forEach((_, b) => expect(at(kin, b).distanceTo(at(freed.kin, bodyThen[b]))).toBeLessThan(1e-3));
      // As built, as many free motions as if the earlier row's pins had never been freed. (Moved,
      // a model can have fewer: what lay in one line as built no longer does.)
      expect(new Kinematics(mech).freeMotions().length).toBe(new Kinematics(loaded.read(loaded.parts, new Set(nextPins)).mech).freeMotions().length);

      const fast = mech.joints.filter((j) => j.fast);
      expect(fast.length).toBeGreaterThan(0);
      const between = (j: { bodyA: number; bodyB: number }) => kin.poses[j.bodyA].clone().invert().multiply(kin.poses[j.bodyB]);
      const before: Matrix4[] = fast.map(between);
      // The viewer turns it as it does in the model as loaded, and does not push it instead.
      expect(kin.turnsLikeAKnob(kin.whole(mech.bodyOf[control]))).toBe(loaded.kin.turnsLikeAKnob(loaded.mech.bodyOf[control]));
      const angle = Math.abs(turn(kin, mech, control, 0.2)) || Math.abs(turn(kin, mech, control, -0.2));
      expect(angle).toBeGreaterThan(0.05);
      fast.forEach((j, i) => between(j).elements.forEach((x, k) => expect(x).toBeCloseTo(before[i].elements[k], 6)));
    }, 300_000);
  }
});
