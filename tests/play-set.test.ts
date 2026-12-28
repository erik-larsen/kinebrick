import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// Steps on play go on a working set too (see Kinematics.makePlaySet), and what they leave open is closed
// (see Kinematics.closeLoopsHeld).
type Loaded = Awaited<ReturnType<typeof loadModel>>;
const STEP = Math.PI / 30;
const drag = ({ parts, mech, kin: loaded }: Pick<Loaded, 'parts' | 'mech' | 'kin'>, part: number, playSets: boolean) => {
  const kin = new Kinematics(mech);
  kin.scrub = loaded.scrub;
  kin.keepsPoses = false;
  kin.options.playSets = playSets;
  const body = mech.bodyOf[part];
  const joint = kin.parentLink(body)!.joint;
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  const places = () => parts.map((p, i) => new Vector3().setFromMatrixPosition(p.matrix).applyMatrix4(kin.poses[mech.bodyOf[i]]));
  const turn = (by: number) => {
    let went = 0;
    while (Math.abs(by - went) > 1e-9) {
      const ask = Math.sign(by - went) * Math.min(STEP, Math.abs(by - went));
      const got = kin.turnJoint(joint, ask, undefined, STEP + 1e-9);
      went += got;
      if (Math.abs(got - ask) > 1e-6) break;
    }
    return went;
  };
  return { kin, places, turn, start: places() };
};
const furthest = (a: Vector3[], b: Vector3[]) => Math.max(...a.map((x, i) => x.distanceTo(b[i])));

const harvester = 'omr/8274-1 Combine Harvester.mpd';
describe.skipIf(!existsSync(harvester))("the 8274's header, lowered on play", () => {
  let model: ReturnType<typeof loadModel> | undefined;
  // The four friction pins the check frees for this control.
  const freed = async () => {
    const whole = await (model ??= loadModel(harvester, true));
    return whole.read(whole.parts, new Set([40, 41, 112, 114]));
  };
  const header = 1054;

  it('the loops close after each step, though the first round of closing them overshoots', async () => {
    const { kin, turn } = drag({ ...(await freed()) }, 405, false);
    // They stood 0.45 LDU open here.
    expect(turn(-1.25)).toBeCloseTo(-1.25, 6);
    expect(kin.onPlay).toBeGreaterThan(1);
    expect(kin.loopOpening().most).toBeLessThan(0.001);
  }, 300_000);

  // The pulley shaft that only closing the loops turns, 1.9 LDU apart while the set left it out.
  it('the pulley shaft it carries turns on sets as on the whole model', async () => {
    const read = await freed();
    const [full, sets] = [false, true].map((on) => {
      const d = drag(read, 405, on);
      expect(d.turn(1.5)).toBeCloseTo(1.5, 6);
      return d.places();
    });
    expect(sets[1079].distanceTo(full[1079])).toBeLessThan(0.3);
  }, 300_000);

  it('it goes on sets as it goes on the whole model', async () => {
    const read = await freed();
    const [full, sets] = [false, true].map((on) => {
      const d = drag(read, 405, on);
      expect(d.turn(-1.5)).toBeCloseTo(-1.5, 6);
      return { d, at: d.places() };
    });
    expect(sets.d.kin.wsStats.small).toBeGreaterThan(5);
    expect(full.at[header].distanceTo(full.d.start[header])).toBeGreaterThan(10);
    // Both shut their loops, each at a pose of its own: 0.16 LDU apart, of the more than 10 that the header moves. It was 0.04
    // while a step on play was left up to 0.09 LDU open: evened out (see src/evenLoops.ts), it is shut from there.
    expect(sets.at[header].distanceTo(full.at[header])).toBeLessThan(0.2);
  }, 300_000);
});

const excavator = 'omr/42100-1 Liebherr R 9800.mpd';
describe.skipIf(!existsSync(excavator))("the 42100's stick, moved on play", () => {
  let model: ReturnType<typeof loadModel> | undefined;

  it('its motor turns it on sets, and home again', async () => {
    const d = drag(await (model ??= loadModel(excavator, true)), 2982, true);
    const before = d.kin.wsStats.small;
    expect(d.turn(1.9)).toBeCloseTo(1.9, 6);
    expect(furthest(d.places(), d.start)).toBeGreaterThan(2);
    expect(d.turn(-1.9)).toBeCloseTo(-1.9, 6);
    expect(d.kin.wsStats.small - before).toBeGreaterThan(20);
    // 0.19 LDU, with the loops 0.36 open, while closing them gave up at the first round.
    expect(furthest(d.places(), d.start)).toBeLessThan(0.01);
    expect(d.kin.loopOpening().most).toBeLessThan(0.001);
  }, 600_000);

  it('a pin turned by hand that opens the loops wide goes on the whole model', async () => {
    const d = drag(await (model ??= loadModel(excavator, true)), 3753, true);
    const before = d.kin.wsStats.small;
    expect(d.turn(4 * STEP)).toBeCloseTo(4 * STEP, 6);
    expect(d.kin.onPlay).toBeGreaterThan(0);
    expect(d.kin.wsStats.small).toBe(before);
  }, 600_000);
});
