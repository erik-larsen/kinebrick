import { existsSync } from 'node:fs';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { aimJoint, jointsToStanding, pointDirections, pushStep, wayOnJoint } from '../src/push.ts';

// The ground body (decision 717): a machine whose frame (its body with the most structure parts) is
// a superstructure slewing over an undercarriage stands on the undercarriage. The undercarriage stays
// where it is on the ground as the superstructure slews, and the superstructure, pushed, slews.
// Needs omr/ and the library in ldraw/.

const ready = (file: string) => existsSync(file) && existsSync('ldraw/parts');
// How far a body has turned about the upright (LDraw's y) since `from`, in radians.
const yaw = (from: Matrix4, to: Matrix4) => {
  const q = new Quaternion().setFromRotationMatrix(from.clone().invert().multiply(to));
  const f = new Vector3(1, 0, 0).applyQuaternion(q);
  return Math.atan2(-f.z, f.x);
};
// The upright joint between the ground body and the frame, nearest the frame: the slewing joint.
const slewOf = (kin: Kinematics) => {
  let slew = -1;
  for (let b = kin.groundBody(), link = kin.parentLink(b); link; b = link.parent, link = kin.parentLink(b)) {
    const j = kin.mech.joints[link.joint];
    if (Math.abs(j.to.clone().sub(j.from).normalize().y) > 0.9) slew = link.joint;
  }
  return slew;
};
// Turns the slewing joint by `angle` as a drag turns it: how far the frame and the ground body
// turned about the upright in the world.
const slew = (kin: Kinematics, angle: number) => {
  const joint = slewOf(kin);
  const start = kin.poses.map((p) => p.clone());
  const body = kin.parentLink(kin.mech.joints[joint].bodyA)?.joint === joint ? kin.mech.joints[joint].bodyA : kin.mech.joints[joint].bodyB;
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint, false) !== null, joint);
  let turned = 0;
  for (let i = 0; i < 40 && Math.abs(turned) < Math.abs(angle) - 1e-6; i++) {
    const step = kin.turnJoint(joint, Math.sign(angle) * Math.min(0.05, Math.abs(angle) - Math.abs(turned)));
    if (Math.abs(step) < 1e-9) break;
    turned += step;
  }
  kin.letGoAfterDrag();
  const g = kin.groundBody();
  return { turned, frame: yaw(start[0], kin.poses[0]), ground: yaw(start[g], kin.poses[g]), groundMoved: new Vector3().setFromMatrixPosition(kin.poses[g]).distanceTo(new Vector3().setFromMatrixPosition(start[g])) };
};

describe('the ground body', () => {
  for (const [file, what] of [
    ['omr/42053-1 Volvo EW160E.mpd', 'on its tyres'],
    ['omr/8837-1 Pneumatic Excavator.mpd', 'on its tyres'],
    ['omr/42006-1 Excavator.mpd', 'on free-running tracks'],
  ]) {
    it.skipIf(!ready(file))(`${file.replace(/^omr\/|\.mpd$/g, '')}: the undercarriage stays ${what} as the superstructure slews`, async () => {
      const { kin } = await loadModel(file, true);
      expect(kin.groundBody()).toBeGreaterThan(0);
      const { turned, frame, ground, groundMoved } = slew(kin, 0.5);
      expect(Math.abs(turned)).toBeCloseTo(0.5, 3);
      expect(Math.abs(frame)).toBeCloseTo(0.5, 2);
      expect(Math.abs(ground)).toBeLessThan(1e-3);
      expect(groundMoved).toBeLessThan(0.5);
    });
  }

  it.skipIf(!ready('omr/42006-1 Excavator.mpd'))("the 42006's superstructure (p316), pushed, aims at its turntable, which the push's holds leave free", async () => {
    const { kin, parts } = await loadModel('omr/42006-1 Excavator.mpd', true);
    const g = new Vector3().setFromMatrixPosition(parts[316].matrix);
    expect(kin.mech.bodyOf[316]).toBe(0);
    const path = jointsToStanding(kin, 0);
    const aim = aimJoint(kin, 0, g);
    expect(aim).toBe(slewOf(kin));
    expect(path[0]).toBe(aim);
    const directions = pointDirections(kin, 0, g);
    kin.holdWhatTheDragDoesntNeed(0, () => pointDirections(kin, 0, g) === directions);
    expect(kin.jointMotion(aim, false)).not.toBeNull();
    kin.letGoAfterDrag();
  });

  it.skipIf(!ready('omr/8270-1 Rough Terrain Crane.mpd'))("the 8270's upper works, pushed by p0, keep their slew free under the push's holds", async () => {
    const { kin, parts } = await loadModel('omr/8270-1 Rough Terrain Crane.mpd', true);
    expect(kin.groundBody()).toBeGreaterThan(0);
    const g = new Vector3().setFromMatrixPosition(parts[0].matrix);
    const aim = aimJoint(kin, 0, g);
    expect(aim).toBe(slewOf(kin));
    const directions = pointDirections(kin, 0, g);
    expect(directions).toBe(1);
    kin.holdWhatTheDragDoesntNeed(0, () => pointDirections(kin, 0, g) === directions);
    expect(kin.jointMotion(aim, false)).not.toBeNull();
    kin.letGoAfterDrag();
  });

  it.skipIf(!ready('omr/42006-1 Excavator.mpd'))("the 42006's tracks do not run under a push on its superstructure (p316), out and back", async () => {
    const { kin, parts } = await loadModel('omr/42006-1 Excavator.mpd', true);
    const at = new Vector3().setFromMatrixPosition(parts[316].matrix);
    const grab = at.clone().applyMatrix4(kin.poses[0].clone().invert());
    const now = () => grab.clone().applyMatrix4(kin.poses[0]);
    const aim = aimJoint(kin, 0, at);
    const directions = pointDirections(kin, 0, at);
    kin.holdWhatTheDragDoesntNeed(0, () => pointDirections(kin, 0, now()) === directions);
    const push = (way: number) => {
      for (let i = 0; i < 20; i++) {
        const dir = wayOnJoint(kin, 0, now(), aim)!.multiplyScalar(way);
        expect(pushStep(kin, 0, grab, dir, 2)).toBe('moved');
      }
    };
    push(1);
    expect(Math.abs(kin.jointAngles[aim])).toBeGreaterThan(0.1);
    for (const l of kin.mech.loops.keys()) expect(Math.abs(kin.loopTravel(l))).toBeLessThan(1e-3);
    push(-1);
    for (const l of kin.mech.loops.keys()) expect(Math.abs(kin.loopTravel(l))).toBeLessThan(1e-3);
    kin.letGoAfterDrag();
  });

  it.skipIf(!ready('omr/42080-1 Forest Machine.mpd'))('an articulated machine, both halves on the ground, stands on its frame: the 42080', async () => {
    const { kin } = await loadModel('omr/42080-1 Forest Machine.mpd', true);
    expect(kin.groundBody()).toBe(0);
  });

  it.skipIf(!ready('omr/8865-1 Test Car.mpd'))('a car stands on its frame, as before', async () => {
    const { kin } = await loadModel('omr/8865-1 Test Car.mpd', true);
    expect(kin.groundBody()).toBe(0);
    expect(kin.standingBody(0)).toBe(0);
  });

  it.skipIf(!existsSync('ldraw/parts'))('a model with nothing on the ground stands on its frame', async () => {
    const { kin } = await loadModel('models/852-Helicopter.mpd', true);
    expect(kin.groundBody()).toBe(0);
  });
});
