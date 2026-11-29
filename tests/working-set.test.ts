import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Matrix4, Vector3 } from 'three';
import { Kinematics, type Options } from '../src/kinematics.ts';
import { pointDirections, pushStep, wayOnJoint } from '../src/push.ts';

// A drag's working set where the frame moves (decision 393). The 9397 Logging Truck rolled by a rear
// wheel: its set's ring goes by the tree path between each row's bodies, so the set is a small part
// of the model, where by whole chains it was 424 of 451 columns; and the turn ends where the same
// turn in full ends, within the set's second-order closing. Its front wheel, which doesn't touch the
// ground, goes on a set of its own when the frame clause is left out (wsFrame 'none'), and ends where
// it ends in full.
describe('the working set where the frame moves', () => {
  const truck = 'omr/9397-1 Logging Truck.mpd';
  const turned = async (part: number, options: Partial<Options>) => {
    const loaded = await loadModel(truck, true);
    const kin = new Kinematics(loaded.mech, options);
    kin.scrub = loaded.kin.scrub;
    const body = loaded.mech.bodyOf[part];
    const joint = kin.parentLink(body)!.joint;
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    Kinematics.wsShared.small = 0;
    const went = kin.turnJoint(joint, 0.35);
    return { went, small: Kinematics.wsShared.small, columns: kin.ws?.columns.size ?? 0, poses: kin.poses.flatMap((m) => [...m.elements]) };
  };
  const apart = (a: number[], b: number[]) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));
  it.skipIf(!existsSync(truck))("the 9397's rear wheel, rolled", async () => {
    const set = await turned(1450, {});
    const full = await turned(1450, { workingSet: false });
    expect(set.went).toBeCloseTo(full.went, 12);
    expect(set.small).toBeGreaterThan(5);
    expect(set.columns).toBeLessThan(100);
    expect(apart(set.poses, full.poses)).toBeLessThan(1e-6);
  }, 300_000);
  it.skipIf(!existsSync(truck))("the 9397's front wheel, without the frame clause", async () => {
    const set = await turned(1448, { wsFrame: 'none' });
    const full = await turned(1448, { workingSet: false });
    expect(set.went).toBeCloseTo(full.went, 12);
    expect(set.small).toBeGreaterThan(5);
    expect(apart(set.poses, full.poses)).toBeLessThan(1e-9);
  }, 300_000);
});

// A push on the working set (step 7 of decision 378): the 42056 Porsche 911 GT3 RS's front hood, kept
// moving as the viewer's motor pushes a part (runPush in interaction.ts: its holds, then steps of
// 1 LDU, each aimed the way its hinge now carries the point), goes on the set after its first two
// steps and ends where the same push in full ends.
describe('a push on the working set', () => {
  const porsche = 'omr/42056-1 Porsche 911 GT3 RS.mpd';
  const pushed = async (wsPush: boolean) => {
    const loaded = await loadModel(porsche, true);
    const kin = new Kinematics(loaded.mech, { wsPush });
    kin.scrub = loaded.kin.scrub;
    const part = 2132;
    const body = loaded.mech.bodyOf[part];
    const g = new Vector3().setFromMatrixPosition(loaded.parts[part].matrix).applyMatrix4(kin.poses[body]);
    const grab = g.clone().applyMatrix4(new Matrix4().copy(kin.poses[body]).invert());
    const now = () => grab.clone().applyMatrix4(kin.poses[body]);
    const directions = pointDirections(kin, body, now());
    kin.holdWhatTheDragDoesntNeed(body, () => pointDirections(kin, body, now()) === directions);
    const dir = wayOnJoint(kin, body, now())!;
    Kinematics.wsShared.pushSmall = 0;
    let moved = 0;
    for (let k = 0; k < 20; k++) {
      const way = wayOnJoint(kin, body, now());
      if (way) dir.copy(way.dot(dir) >= 0 ? way : way.negate());
      if (pushStep(kin, body, grab, dir, 1) !== 'moved') break;
      moved++;
    }
    return { moved, onSet: Kinematics.wsShared.pushSmall, poses: kin.poses.flatMap((m) => [...m.elements]) };
  };
  it.skipIf(!existsSync(porsche))("the 42056's front hood", async () => {
    const set = await pushed(true);
    const full = await pushed(false);
    expect(set.moved).toBe(20);
    expect(full.moved).toBe(20);
    expect(set.onSet).toBeGreaterThan(15);
    expect(Math.max(...set.poses.map((x, i) => Math.abs(x - full.poses[i])))).toBeLessThan(1e-9);
  }, 300_000);
});
