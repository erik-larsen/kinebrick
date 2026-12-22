// Two cars coupled where their magnets meet (gap 9 of decision 451, its third step; see meet in
// scripts/train-checks.ts): not only the pair that was opened.

import { existsSync, readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { checkTrainSet } from '../scripts/train-checks.ts';
import type { Mechanism } from '../src/mechanism.ts';
import { coupled, couplingNear, magnetsNear } from '../src/track.ts';

describe('two magnets that meet', () => {
  // Two cars (bodies 1 and 3), each with a holder on an upright pin (bodies 2 and 4), built 1,000
  // LDU apart: the holders' faces are 10 LDU out from their pins, the second's 1 LDU lower.
  const at = (x: number, y = 0, z = 0) => new Vector3(x, y, z);
  const joints = [
    { kind: 'revolute', bodyA: 1, bodyB: 2, from: at(0), to: at(0, 10) },
    { kind: 'revolute', bodyA: 3, bodyB: 4, from: at(1000), to: at(1000, 10) },
  ];
  const mech = { joints } as unknown as Mechanism;
  const faces: Parameters<typeof coupled>[1] = [{ body: 2, point: at(10) }, { body: 4, point: at(990, 1) }];
  // The second car run up to the first: its pin 20 LDU from the first's, and each holder turned aside.
  const aside = (x: number, angle: number) => new Matrix4().makeTranslation(x, 0, 0).multiply(new Matrix4().makeRotationY(angle)).multiply(new Matrix4().makeTranslation(-x, 0, 0));
  const near = new Matrix4().makeTranslation(-980, 0, 0);
  const poses = [new Matrix4(), new Matrix4(), aside(0, 0.6), near, near.clone().multiply(aside(1000, 0.4))];

  it('are measured with both holders swung to face each other', () => {
    const meeting = magnetsNear(mech, faces, poses);
    expect(meeting.swings.map((s) => s.body)).toEqual([2, 4]);
    expect(meeting.apart).toBeCloseTo(1, 6); // only their heights
    expect(meeting.swings[0].by).toBeCloseTo(20 * Math.sin(0.3), 6);
  });

  it('are held together midway between their heights, by a joint that leaves the others alone', () => {
    const one = coupled(mech, faces, poses);
    expect(one.joints.slice(0, 2)).toEqual(joints);
    const { from, onB } = one.joints[2];
    expect(from.distanceTo(at(10, 0.5))).toBeCloseTo(0, 6);
    expect(onB!.distanceTo(at(990, 0.5))).toBeCloseTo(0, 6);
    // The joint made is a coupling like any other: opened, it's measured by its own two points.
    expect(couplingNear(one, 2, poses).apart).toBeCloseTo(0, 6);
  });

  const record = 'data/trains/10205-1.json';
  const set = existsSync(record) ? JSON.parse(readFileSync(record, 'utf-8')) : null;
  // It reads the LDraw parts library, which GitHub's checkout doesn't have: skipped there.
  it.skipIf(!set || !existsSync('ldraw/LDConfig.ldr'))('the 10205: its locomotive goes round to the far end of the cars it left, couples and pushes them', async () => {
    const far = set.curated.functions.find((f: { kind?: string }) => f.kind === 'meet');
    const found = (await checkTrainSet({ ...set, curated: { ...set.curated, functions: [far] } })).functions[0];
    expect(found.result).toBe('works');
    expect(found.stood).toBeLessThan(1);
    expect(found.met).toBeLessThanOrEqual(4);
    expect(found.apart).toBeLessThanOrEqual(4);
    expect(found.travelled).toBeGreaterThanOrEqual(640);
  }, 300_000);
});
