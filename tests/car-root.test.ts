import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { dragJoint } from '../src/push.ts';
import { carBody } from '../src/track.ts';

// On a layout a car's tree is rooted at the car's own body (see buildTree in src/kinematics.ts), also
// where another body has more parts: the 7817's crane, most of it its rope's segments, was the root,
// so a press on it pushed the whole wagon and could not turn it on its turntable.
const record = 'data/trains/7817-1.json';
const model = existsSync(record) ? JSON.parse(readFileSync(record, 'utf-8')).curated.model : '';

describe("a train car's root", () => {
  it.skipIf(!existsSync(model) || !existsSync('ldraw/parts'))("the 7817: the wagon holds the crane, and a press on the crane turns it on its turntable", async () => {
    const { parts, mech, kin } = await loadModel(model, true);
    const [top, base] = ['3679.dat', '3680.dat'].map((name) => mech.bodyOf[parts.findIndex((p) => p.name === name)]);
    expect(mech.bodies[top].parts.length).toBeGreaterThan(mech.bodies[base].parts.length);
    expect(carBody(mech, base)).toBe(true);
    expect(kin.parentLink(base)).toBeNull();
    const link = kin.parentLink(top);
    expect(link?.parent).toBe(base);
    expect(dragJoint(kin, top)).toBe(link!.joint);
    expect(dragJoint(kin, base)).toBe(-1);
    expect(Math.abs(kin.turnJoint(link!.joint, 0.1))).toBeCloseTo(0.1, 6);
  }, 120_000);
});
