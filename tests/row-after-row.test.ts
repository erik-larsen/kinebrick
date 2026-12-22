import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { driveOf } from '../src/row-settings.ts';

// A row of the Mechanisms card played after another: the 8258 Crane Truck's V8 row (its four rear
// wheels turned together) and its Free wheels row (one wheel) after the steering row, which leaves
// the front wheels steered. The V8 row did not start, saying that a worm gear held it, and past 65
// degrees at the steering knob no wheel rolled the truck at all (the orchestrator's order of 22
// December 2026). Needs the OMR files and the library in ldraw/.
const file = 'omr/8258-1 Crane Truck.mpd';
const ready = existsSync(file) && existsSync('ldraw/parts');
const deg = Math.PI / 180;
const REAR = [4027, 4028, 4029, 4030];
const KNOB = 1450;
const CRANK = 6;

describe("the 8258's rows after its steering row", () => {
  // The truck on the ground, its steering knob turned.
  async function steered(degrees: number) {
    const { mech } = await loadModel(file, true);
    const kin = new Kinematics(mech, { lifted: false });
    const knob = mech.bodyOf[KNOB];
    const joint = kin.parentLink(knob)!.joint;
    turn(kin, knob, degrees * deg);
    return { mech, kin, knobAngle: () => kin.jointAngles[joint] };
  }
  // A body turned on its joint as a motor turns it, 5 degrees at a time. How far it went.
  function turn(kin: Kinematics, body: number, angle: number): number {
    const joint = kin.parentLink(body)!.joint;
    kin.drag.turning = { grabbed: body, joint };
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    let went = 0;
    while (Math.abs(angle - went) > 1e-9) {
      const step = Math.sign(angle) * Math.min(5 * deg, Math.abs(angle - went));
      const done = kin.turnJoint(joint, step, () => true);
      went += done;
      if (Math.abs(done - step) > 1e-9) break;
    }
    kin.letGoAfterDrag();
    return went;
  }

  it.skipIf(!ready).each([65, 100])('a wheel rolls the truck with its knob turned %s degrees: its hook hangs straight again once it is set down on its steered wheels', async (degrees) => {
    const { mech, kin } = await steered(degrees);
    expect(turn(kin, mech.bodyOf[REAR[0]], 60 * deg)).toBeCloseTo(60 * deg, 6);
  }, 120_000);

  it.skipIf(!ready).each([1, -1])("the four rear wheels are turned by their differential's drive, which turns the V8 and keeps the steering (way %s)", async (way) => {
    const { mech, kin, knobAngle } = await steered(100);
    const wheels = REAR.map((p) => mech.bodyOf[p]);
    // Turned all four at one rate, they can't turn here.
    const first = kin.parentLink(wheels[0])!.joint;
    kin.turnTogether(wheels[0], wheels.slice(1));
    expect(kin.jointMotion(first)).toBeNull();
    kin.letGoAfterDrag();
    const drive = driveOf(kin, wheels)!;
    expect(Math.abs(drive.rate)).toBeCloseTo(1.4, 6);
    const set = knobAngle();
    const crank = kin.parentLink(mech.bodyOf[CRANK])!.joint;
    const before = kin.jointAngles[crank];
    expect(turn(kin, drive.body, way * 120 * deg)).toBeCloseTo(way * 120 * deg, 6);
    expect(Math.abs(kin.jointAngles[crank] - before)).toBeCloseTo(120 * deg, 3);
    expect(Math.abs(knobAngle() - set)).toBeLessThan(0.01);
  }, 120_000);

  it.skipIf(!ready)('no drive stands in for the wheels of a lifted truck: the second axle would stand still', async () => {
    const { mech } = await loadModel(file, true);
    expect(driveOf(new Kinematics(mech, { lifted: true }), REAR.map((p) => mech.bodyOf[p]))).toBeNull();
  }, 120_000);
});
