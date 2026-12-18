import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions, connectedPairs } from '../src/collisions.ts';
import { Kinematics } from '../src/kinematics.ts';
import { findCatches, findSliders } from '../src/shift.ts';

// Why a part kept turning takes a long frame in pieces of 6 degrees (MOTOR_PIECE in
// src/interaction.ts): a step tests for a collision only where it ends, so a step wider than a stop
// carries the part past it. The 42039's selector lever p716 meets the beam p725 between 24 and 29
// degrees from where it is built: frames of 6 degrees end there; frames of 13 degrees end beyond it.
// Each frame as the motor turns it (runMotorFrame): the joint turned with the collision test, in
// steps of up to 15 degrees, then crept up to what it met.
const car = 'omr/42039-1 24 Hours Race Car.mpd';
describe("the steps of a part kept turning, at a stop narrower than a step", () => {
  const reach = async (degreesAFrame: number) => {
    const loaded = await loadModel(car, true);
    const { parts, mech } = loaded;
    const kin = new Kinematics(mech);
    kin.scrub = loaded.kin.scrub;
    const placed = () => parts.map((p, i) => kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix));
    const shapes = await partShapes(car, loaded.text, parts);
    // As the viewer and the check: connected parts are not tested, nor a changeover catch and the
    // driving ring its fork sits in.
    const connected = connectedPairs(mech);
    for (const c of findCatches(parts, findSliders(parts, mech, loaded.table, loaded.slides ?? []), mech.roles)) {
      for (const ring of c.ring.riders ?? [c.ring.part]) connected.add(c.part < ring ? `${c.part},${ring}` : `${ring},${c.part}`);
    }
    const collisions = new Collisions(parts.map((p, i) => (p.path || p.flexible ? [] : shapes[i].shape)), mech.bodyOf, connected, placed());
    for (const key of collisions.faceToFace(mech, parts.map((p) => p.matrix)).keys()) connected.add(key);
    collisions.watch(mech.bodyOf, connected, placed());
    collisions.ignored = new Set(mech.loose);
    const body = mech.bodyOf[716];
    const joint = kin.parentLink(body)!.joint;
    const sign = mech.joints[joint].bodyB === body ? 1 : -1;
    const built = kin.jointAngles[joint];
    const degrees = () => (sign * (kin.jointAngles[joint] - built) * 180) / Math.PI;
    let met: [number, number] | null = null;
    const allowed = () => {
      const hit = collisions.check(placed());
      if (hit) met = hit;
      return !hit;
    };
    const frame = (sign * degreesAFrame * Math.PI) / 180;
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    for (let n = 0; n < 12 && !met; n++) {
      const turned = kin.turnJoint(joint, frame, allowed, ((15 * Math.PI) / 180) * (1 + 1e-9));
      if (met) kin.turnJoint(joint, frame - turned, allowed);
    }
    return { degrees: degrees(), met: met as [number, number] | null };
  };
  it.skipIf(!existsSync(car) || !existsSync('ldraw'))('frames of 6 degrees end at the stop, the lever against the beam', async () => {
    const end = await reach(6);
    expect([...end.met!].sort((a, b) => a - b)).toEqual([716, 725]);
    expect(end.degrees).toBeGreaterThan(23);
    expect(end.degrees).toBeLessThan(30);
  });
  it.skipIf(!existsSync(car) || !existsSync('ldraw'))('frames of 13 degrees carry the lever past that stop', async () => {
    const end = await reach(13);
    expect(end.degrees).toBeGreaterThan(35);
    expect([...end.met!].sort((a, b) => a - b)).not.toEqual([716, 725]);
  });
});
