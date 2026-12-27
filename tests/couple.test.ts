// The coupling again (gap 9 of decision 451, its second step; see uncouple in
// scripts/train-checks.ts): a train run away from cars it left, and back to them.

import { existsSync, readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { checkTrainSet } from '../scripts/train-checks.ts';
import { Kinematics } from '../src/kinematics.ts';
import type { Mechanism } from '../src/mechanism.ts';
import { couplingNear } from '../src/track.ts';

describe('a train coupled again', () => {
  // Two cars' magnets, body 1's fixed and body 3's on a holder that turns about an upright pin at
  // x = 30 on its car (body 2), met at x = 20 as built.
  const at = (x: number, y = 0, z = 0) => new Vector3(x, y, z);
  const joints = [
    { kind: 'ball', bodyA: 1, bodyB: 3, from: at(20), to: at(20) },
    { kind: 'revolute', bodyA: 2, bodyB: 3, from: at(30), to: at(30, 10) },
  ];
  const mech = { joints } as unknown as Mechanism;
  const poses = () => [0, 1, 2, 3].map(() => new Matrix4());

  it('measures the magnets with the free one swung to face the other', () => {
    // The holder turned aside a quarter turn: 14 LDU apart as they stand, none once it swings back.
    const aside = poses();
    aside[3] = new Matrix4().makeTranslation(30, 0, 0).multiply(new Matrix4().makeRotationY(Math.PI / 2)).multiply(new Matrix4().makeTranslation(-30, 0, 0));
    const near = couplingNear(mech, 0, aside);
    expect(near.apart).toBeCloseTo(0, 6);
    expect(near.swings[0].body).toBe(3);
    expect(near.swings[0].by).toBeCloseTo(Math.SQRT2 * 10, 6);
    expect(at(20).applyMatrix4(near.swings[0].turn.clone().multiply(aside[3])).distanceTo(at(20))).toBeCloseTo(0, 6);
  });

  it('measures how far the other car is still off, which no swing closes', () => {
    const off = poses();
    off[1] = new Matrix4().makeTranslation(-50, 0, 0);
    expect(couplingNear(mech, 0, off).apart).toBeCloseTo(50, 6);
  });

  const record = 'data/trains/4563-1.json';
  const set = existsSync(record) ? JSON.parse(readFileSync(record, 'utf-8')) : null;
  // It reads the LDraw parts library, which GitHub's checkout doesn't have: skipped there.
  it.skipIf(!set || !existsSync('ldraw/LDConfig.ldr'))('the 4563: its locomotive comes back to its wagons, couples, and takes them a full lap', async () => {
    const again = set.curated.functions.find((f: { kind?: string }) => f.kind === 'couple');
    const found = (await checkTrainSet({ ...set, curated: { ...set.curated, functions: [again] } })).functions[0];
    expect(found.result).toBe('works');
    expect(found.stood).toBeLessThan(1);
    expect(found.met).toBeLessThanOrEqual(4);
    expect(found.apart).toBeLessThanOrEqual(4);
    expect(found.travelled).toBeGreaterThan(5600);
  }, 300_000);

  // The Emerald Night's end truck comes off a curve at the 104th step of the lap after it coupled, and its pivot,
  // held all along the curve, must turn there. Each step is to turn the wheel as asked, with the loops closed and
  // the track where it was, whichever cut the motion is found with: from the 48th step on it is a coarser one (see
  // motionPastLock). Only the lap's first 120 steps are run; the whole lap is the train check's own.
  const night = 'data/trains/10194-1.json';
  it.skipIf(!existsSync(night) || !existsSync('ldraw/LDConfig.ldr'))('the 10194: coupled again, it turns on where its end truck comes off a curve, its loops closed and its track still', async () => {
    const record = JSON.parse(readFileSync(night, 'utf-8'));
    const again = record.curated.functions.find((f: { kind?: string }) => f.kind === 'couple');
    const [together, turn] = [Kinematics.prototype.drawTogether, Kinematics.prototype.turnJoint];
    const steps: { asked: number; turned: number; ground: number; open: number }[] = [];
    let coupled = false;
    const spies = [
      vi.spyOn(Kinematics.prototype, 'drawTogether').mockImplementation(function (this: Kinematics) {
        coupled = true;
        return together.call(this);
      }),
      vi.spyOn(Kinematics.prototype, 'turnJoint').mockImplementation(function (this: Kinematics, joint, angle, allowed, most) {
        if (!coupled) return turn.call(this, joint, angle, allowed, most);
        if (steps.length >= 120) return 0;
        const before = this.poses[0].clone();
        const turned = turn.call(this, joint, angle, allowed, most);
        steps.push({ asked: angle, turned, ground: Math.max(...this.poses[0].elements.map((x, k) => Math.abs(x - before.elements[k]))), open: this.loopOpening().most });
        return turned;
      }),
    ];
    try {
      await checkTrainSet({ ...record, curated: { ...record.curated, functions: [again] } });
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
    expect(steps).toHaveLength(120);
    for (const s of steps) {
      expect(s.turned).toBeCloseTo(s.asked, 9);
      expect(s.ground).toBeLessThan(1e-9);
      expect(s.open).toBeLessThan(1e-6);
    }
  }, 300_000);
});
