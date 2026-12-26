import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

const file = 'omr/8204-1 Sky Flyer 1.mpd';
const [WHEELS_AXLE, UPPER_AXLE, PROPELLER] = [12, 8, 35];
const TYRES = [16, 32]; // each on a half bush on the wheels' axle

// The band from the wheels' axle to the axle above is drawn 1 LDU off the wheels' axle.
describe.skipIf(!existsSync(file))("the 8204's rubber band", () => {
  it('runs round both its axles, so the wheels turn the propeller', async () => {
    const { mech, kin } = await loadModel(file, true);
    const [wheels, upper, propeller] = [WHEELS_AXLE, UPPER_AXLE, PROPELLER].map((p) => mech.bodyOf[p]);
    expect(mech.loops.map((l) => l.wheels.map((w) => w.body))).toEqual([[upper, wheels]]);
    for (const tyre of TYRES) expect(mech.loose).not.toContain(tyre);
    const start = kin.poses.map((p) => p.clone());
    kin.turnJoint(kin.parentLink(wheels)!.joint, 0.5);
    const turned = (b: number, across: Vector3) => across.clone().transformDirection(start[b]).angleTo(across.clone().transformDirection(kin.poses[b]));
    expect(turned(wheels, new Vector3(0, 1, 0))).toBeCloseTo(0.5, 3);
    expect(turned(upper, new Vector3(0, 1, 0))).toBeCloseTo(0.5, 1);
    expect(turned(propeller, new Vector3(0, 1, 0))).toBeCloseTo(0.5, 1);
  });
});
