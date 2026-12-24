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

// The 42063 BMW R 1200 GS's fork hangs on ball joints alone, on no joint of its own (see
// Kinematics.steeringRoots): steered with the bike lifted, set down and rolled by its rear wheel, it went
// back to 5.8 degrees in five frames (gate 757's switching test: its steering row, then its engine row).
const bike = 'omr/42063-1 BMW R 1200 GS Adventure.mpd';
describe('a roll holds a fork that hangs on ball joints', () => {
  it.skipIf(!existsSync('ldraw/parts') || !existsSync(bike))('the 42063 BMW, steered 17 degrees, keeps its steering and rolls round the curve, its engine working', async () => {
    const { mech } = await loadModel(bike, true);
    const kin = new Kinematics(mech, { lifted: true });
    const [bars, piston] = [mech.bodyOf[418], mech.bodyOf[67]];
    expect(kin.steeringRoots().sort()).toEqual([mech.bodyOf[345], bars].sort());
    const against = (k: Kinematics, b: number) => k.poses[0].clone().invert().multiply(k.poses[b]);
    const apart = (a: number[], b: number[]) => Math.max(...a.map((x, i) => Math.abs(x - b[i]) * (i >= 12 ? 1 : 20)));
    const degrees = (k: Kinematics) => {
      const e = against(k, bars).elements;
      return Math.acos(Math.min(1, (e[0] + e[5] + e[10] - 1) / 2)) / deg;
    };
    // Steered: of the free motions, on the springs, the one that turns the bars.
    kin.drag.springs = true;
    for (let i = 0; i < 100 && degrees(kin) < 17; i++) {
      const motions = kin.freeMotions();
      const speed = (m: number[]) => Math.hypot(m[6 * bars] - m[0], m[6 * bars + 1] - m[1], m[6 * bars + 2] - m[2]);
      const m = motions.reduce((a, b) => (speed(b) > speed(a) ? b : a));
      const about = m[6 * bars + 1] < 0 ? -1 : 1;
      kin.advance(m, (about * deg) / 2 / speed(m));
    }
    const down = new Kinematics(mech, { lifted: false });
    down.poseAs(kin.poses, kin.jointAngles);
    expect(degrees(down)).toBeGreaterThan(17);
    const set = against(down, bars).elements.slice();
    const wheel = mech.bodyOf[334];
    const joint = down.parentLink(wheel)!.joint;
    down.holdWhatTheDragDoesntNeed(wheel, () => down.jointMotion(joint) !== null, joint);
    const built = against(down, piston).elements.slice();
    let rolled = 0;
    let pumped = 0;
    for (let i = 0; i < 40; i++) {
      rolled += down.turnJoint(joint, 0.105);
      pumped = Math.max(pumped, apart(built, against(down, piston).elements));
    }
    expect(rolled).toBeCloseTo(4.2, 6);
    expect(apart(set, against(down, bars).elements)).toBeLessThan(0.01);
    expect(pumped).toBeGreaterThan(5);
    const e = down.poses[0].elements;
    expect(Math.abs(Math.atan2(e[8], e[10])) / deg).toBeGreaterThan(10);
  }, 60_000);
});
