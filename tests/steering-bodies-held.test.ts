import { existsSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// A roll that keeps the steering holds the steering bodies themselves (Kinematics.steeringHeldInRoll,
// the orchestrator's ruling of 2026-12-19): the 9392 Quad Bike's handlebar and fork have no gears, so
// holding the steering's input held nothing, and least scrub turned the steering back as the quad
// rolled. As the worker saw it in the viewer: steered with the model lifted, set down, rolled. Needs
// the library in ldraw/ and the models in omr/.
const quad = 'omr/9392-1 Quad Bike.mpd';
const ready = existsSync('ldraw/parts') && existsSync(quad);
const deg = Math.PI / 180;

// Steers the quad lifted by `by`, sets it down so, and rolls its rear wheels together 40 steps of
// 0.105 rad, the holds chosen again where a step falls short, as the viewer does. The steering's angle
// after the roll and the roll's length.
const steerThenRoll = async (by: number, scrub?: number) => {
  const { mech } = await loadModel(quad, true);
  const up = new Kinematics(mech, { lifted: true });
  const handlebar = mech.bodyOf[194];
  const steer = up.parentLink(handlebar)!.joint;
  up.drag.turning = { grabbed: handlebar, joint: steer };
  up.holdWhatTheDragDoesntNeed(handlebar, () => up.jointMotion(steer) !== null, steer);
  for (let i = 0; i < 6; i++) up.turnJoint(steer, (by * deg) / 6, () => up.atLimit() === null);
  up.letGoAfterDrag();
  const kin = new Kinematics(mech, { lifted: false });
  kin.poseAs(up.poses, up.jointAngles);
  if (scrub !== undefined) kin.scrub = scrub;
  const set = kin.jointAngles[steer];
  const wheel = mech.bodyOf[182];
  const other = mech.bodyOf[183];
  const joint = kin.parentLink(wheel)!.joint;
  const hold = () => {
    kin.turnTogether(wheel, [wheel, other]);
    kin.holdWhatTheDragDoesntNeed(wheel, () => kin.jointMotion(joint) !== null, joint);
  };
  hold();
  let rolled = 0;
  for (let i = 0; i < 40; i++) {
    let went = kin.turnJoint(joint, 0.105);
    if (Math.abs(went) < 0.105 - 1e-9) {
      hold();
      went += kin.turnJoint(joint, 0.105 - went);
    }
    rolled += went;
  }
  const needed = kin.scrubNeeded;
  kin.letGoAfterDrag();
  return { set, after: kin.jointAngles[steer], rolled, needed };
};

describe('a roll holds the steering bodies', () => {
  afterEach(() => {
    Kinematics.steeringBodiesHeld = 'noInput';
  });
  for (const by of [6, -6, 9, -9]) {
    it.skipIf(!ready)(`the 9392 Quad Bike, steered ${by} degrees lifted and rolled on the ground, keeps its steering`, async () => {
      const { set, after, rolled } = await steerThenRoll(by);
      expect(Math.abs(set)).toBeGreaterThan(Math.abs(by * deg) * 0.9);
      expect(rolled).toBeCloseTo(4.2, 6);
      expect(Math.abs(after - set)).toBeLessThan(1e-3);
    });
  }
  // Steered 12 degrees, the quad's tyres scrub 0.138 of their roll with the steering held, more than the
  // 0.1 allowed (DEFAULT_SCRUB): it doesn't roll, on play or with its steering let go, and says what it
  // needs; allowed that (as the page and the check then do), it rolls with the steering held.
  it.skipIf(!ready).each([12, -12])('the 9392 Quad Bike, steered %i degrees, asks for more scrub, and keeps its steering with it', async (by) => {
    const asks = await steerThenRoll(by);
    expect(asks.rolled).toBe(0);
    expect(asks.after).toBeCloseTo(asks.set, 9);
    expect(asks.needed).toBeGreaterThan(0.1);
    expect(asks.needed).toBeLessThan(0.15);
    const { set, after, rolled } = await steerThenRoll(by, asks.needed! + 0.02);
    expect(rolled).toBeCloseTo(4.2, 6);
    expect(Math.abs(after - set)).toBeLessThan(1e-3);
  });
  it.skipIf(!ready)('without the hold the 9392 turns its steering back as it rolls (the gap)', async () => {
    Kinematics.steeringBodiesHeld = 'off';
    const { set, after } = await steerThenRoll(6);
    expect(Math.abs(after - set)).toBeGreaterThan(1 * deg);
  });
});
