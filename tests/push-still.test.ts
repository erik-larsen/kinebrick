import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { freePushStep, stillCandidates } from '../src/interaction.ts';
import { Kinematics } from '../src/kinematics.ts';
import { pointDirections } from '../src/push.ts';

// The push-still rule (decision 505; see PUSH_STILL in interaction.ts). The 42004 Mini Backhoe's
// bucket gear (p227) hangs on its own joint, on an arm carried by the turntable between the loader's
// rear and front. Pushed by hand along the bucket's travel, the free push took a share of the
// pointer's path from the turntable, which turned the steering and the front wheels with it, and the
// arm listed to stay moved 2.8 LDU. With the rule, every pivot the arm hangs from stays where it is.
// Pushed sideways, across the bucket's travel, the bucket's own motion can't go the pointer's way, so
// the push moves the pivots as before: a crane's boom pushed sideways still slews. The model is lifted:
// on the ground the turntable swings the loader's front unit, whose two tyres trail it by 80 LDU, so
// the far tyre rule (see Slip.far in tyres.ts) keeps it still under any push that doesn't work it,
// and the rule tested here would have no pivot to hold.
describe('the push-still rule', () => {
  const backhoe = 'omr/42004-1 Mini Backhoe.mpd';
  const part = 227;
  // Pushes the part 20 steps (of at most 1 LDU) towards a point 20 LDU from where it starts, the way
  // `way` gives from the joint's own travel, as one drag (the rule decided at its first step), the screen taken as the model's own space. Returns
  // how far each joint on the part's path to the root turned, the part's own joint first.
  const pushed = async (still: boolean, way: (along: Vector3, across: Vector3) => Vector3) => {
    const loaded = await loadModel(backhoe, true);
    const kin = new Kinematics(loaded.mech, { lifted: true });
    kin.scrub = loaded.kin.scrub;
    const body = loaded.mech.bodyOf[part];
    const path: number[] = [];
    for (let b = body, link = kin.parentLink(b); link; b = link.parent, link = kin.parentLink(b)) path.push(link.joint);
    // The point grabbed: 20 LDU from the part's origin along one of its own axes, where its own joint
    // moves it fastest, as the sweep's hand test finds it (its origin is on its axle).
    const own = kin.jointMotion(path[0], false)!;
    const m = loaded.parts[part].matrix;
    const origin = new Vector3().setFromMatrixPosition(m);
    const local = [0, 1, 2].flatMap((c) => [1, -1].map((s) => origin.clone().addScaledVector(new Vector3().setFromMatrixColumn(m, c).normalize(), 20 * s)))
      .reduce((a, b) => (kin.pointVelocity(own, body, b).length() > kin.pointVelocity(own, body, a).length() ? b : a));
    const grab = () => local.clone().applyMatrix4(kin.poses[body]);
    // The push's own holds, as the viewer makes them.
    const directions = pointDirections(kin, body, grab());
    kin.holdWhatTheDragDoesntNeed(body, () => pointDirections(kin, body, grab()) === directions);
    // The point's way along its own joint's travel, and the way across it that its first pivot gives.
    const along = kin.pointVelocity(own, body, grab()).normalize();
    const pivot = path.slice(1).map((j) => kin.jointMotion(j, false)).find((m) => m && kin.pointVelocity(m, body, grab()).length() > 1e-6)!;
    const sideways = kin.pointVelocity(pivot, body, grab());
    const across = sideways.addScaledVector(along, -sideways.dot(along)).normalize();
    const target = grab().addScaledVector(way(along, across), 20);
    const start = [...kin.jointAngles];
    const held = still ? stillCandidates(kin, body) : [];
    let mode: 'try' | 'still' | 'all' = 'try';
    for (let i = 0; i < 20; i++) {
      const g = grab();
      const free = kin.freeMotions();
      const ownMotions = kin.ownMotions(free, body, g);
      const step = freePushStep(kin, body, g, ownMotions.length ? ownMotions : free, target.clone().sub(g), (v) => v, held, mode);
      if (!step) break;
      if (mode === 'try') mode = step.still ? 'still' : 'all';
      kin.advance(step.motion, 1);
    }
    return path.map((j) => Math.abs(kin.jointAngles[j] - start[j]));
  };
  it.skipIf(!existsSync(backhoe))("the 42004's bucket gear, pushed along its travel: the pivots it hangs from stay still", async () => {
    const [turned, ...pivots] = await pushed(true, (along) => along);
    expect(turned).toBeGreaterThan(0.1);
    expect(Math.max(...pivots)).toBeLessThan(1e-6);
    // Without the rule, the free push turns some pivot (the turntable).
    const [, ...without] = await pushed(false, (along) => along);
    expect(Math.max(...without)).toBeGreaterThan(1e-3);
  });
  it.skipIf(!existsSync(backhoe))("the 42004's bucket gear, pushed sideways: the pivots turn, as without the rule", async () => {
    const [, ...pivots] = await pushed(true, (_, across) => across);
    expect(Math.max(...pivots)).toBeGreaterThan(1e-3);
  });
});
