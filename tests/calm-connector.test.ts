import { existsSync } from 'node:fs';
import { Matrix4, Quaternion } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// A part that spins wildly in a motion chosen, alone, is held still in what carries it and the motion
// chosen again (see calmMotion). The 42113 Bell-Boeing V-22 Osprey, its gear ring p930 slid to the
// nacelles' drive and its friction pin p1135 freed: a small connector (p1559), whose two hinges are a
// hair out of line, was spun 3,664 times as fast as the motor so that a friction pin could stand still,
// and the nacelles stopped after 2 radians of the motor, 1.3 degrees up.
const osprey = 'omr/42113-1 Bell-Boeing V-22 Osprey.mpd';
describe.skipIf(!existsSync(osprey))("the 42113's nacelles", () => {
  it('tilt together past the point where the connector spun, and come back', async () => {
    const model = await loadModel(osprey, true);
    const parts = model.parts.map((p, i) => (i === 930 ? { ...p, matrix: p.matrix.clone().premultiply(new Matrix4().makeTranslation(0, 0, 10)) } : p));
    const { mech } = model.read(parts, new Set([1135]));
    const kin = new Kinematics(mech, { lifted: true });
    const body = mech.bodyOf[868];
    const joint = kin.parentLink(body)!.joint;
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    const tilts = () => [1335, 1469].map((p) => (new Quaternion().setFromRotationMatrix(kin.poses[mech.bodyOf[p]]).angleTo(new Quaternion()) * 180) / Math.PI);
    let went = 0;
    for (let i = 0; i < 60; i++) went += kin.turnJoint(joint, 0.05);
    expect(went).toBeCloseTo(3, 9);
    const [left, right] = tilts();
    expect(left).toBeGreaterThan(1.7);
    expect(Math.abs(left - right)).toBeLessThan(0.1);
    for (let i = 0; i < 60; i++) went += kin.turnJoint(joint, -0.05);
    expect(went).toBeCloseTo(0, 9);
    for (const t of tilts()) expect(t).toBeLessThan(0.01);
  }, 120_000);
});
