// A step that goes on play can leave a joint open; the model is then read afresh (jointLeftOpen in
// src/inference/joints.ts), in the check and after a first step in the viewer.
import { existsSync, readdirSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { jointLeftOpen, type Mechanism } from '../src/mechanism.ts';

describe('jointLeftOpen', () => {
  const hinge = { kind: 'revolute', bodyA: 0, bodyB: 1, from: new Vector3(0, 0, 0), to: new Vector3(0, 0, 20), stiff: false };
  const open = (kind: string, x: number, z = 0) => jointLeftOpen({ joints: [{ ...hinge, kind }] } as unknown as Mechanism, [new Matrix4(), new Matrix4().makeTranslation(x, 0, z)]);
  it('is so where the two bodies stand a little apart at a hinge or a ball', () => {
    expect(open('revolute', 0.33)).toBe(true);
    expect(open('ball', 0.33)).toBe(true);
  });
  it('is not so within rounding, along a hinge, on a slide, or where a fresh reading would lose the joint', () => {
    expect(open('revolute', 0.005)).toBe(false);
    expect(open('revolute', 0, 3)).toBe(false);
    expect(open('slide', 0.33)).toBe(false);
    expect(open('revolute', 0.7)).toBe(false);
  });
  // The 42024's gearbox handle: its link's pin was left 2.1 degrees askew by row 3's first step.
  it('is not so where a hinge stands more askew than one is read', () => {
    const askew = (degrees: number) => jointLeftOpen({ joints: [hinge] } as unknown as Mechanism, [new Matrix4(), new Matrix4().makeRotationX((degrees * Math.PI) / 180)]);
    expect(askew(1.5)).toBe(true);
    expect(askew(2.1)).toBe(false);
  });
});

const file = existsSync('omr') ? readdirSync('omr').find((f) => f.startsWith('9395-1')) : undefined;
describe.skipIf(!file)("the 9395's selector p612, worked before its winch", () => {
  it('leaves a joint open, and read afresh there the model has the same joints, closed', async () => {
    const { parts, mech, kin, read } = await loadModel(`omr/${file}`, true);
    expect(jointLeftOpen(mech, kin.poses)).toBe(false);
    const body = mech.bodyOf[612];
    const joint = kin.parentLink(body)!.joint;
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    kin.turnJoint(joint, 0.3);
    kin.letGoAfterDrag();
    expect(jointLeftOpen(mech, kin.poses)).toBe(true);
    const after = read(parts.map((p, i) => ({ ...p, matrix: kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix) }))).mech;
    expect(after.joints).toHaveLength(mech.joints.length);
    expect(jointLeftOpen(after, after.bodies.map(() => new Matrix4()))).toBe(false);
  });
});
