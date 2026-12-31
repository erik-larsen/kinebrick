import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

// The joints a drag holds still, as friction does, give way where the motion comes to need them, and hold again as it comes
// back to there (Kinematics.holdAgainOnWayBack).
const BUGGY = 'omr/42124-1 Off-Road Buggy.mpd';
const OFF_ROADER = 'omr/8466-1 4 X 4 Off-Roader.mpd';
const UNIMOG = 'omr/8110-1 Mercedes-Benz Unimog U 400.mpd';

// The 42124's motor, steering to and fro within one drag: at one end two joints of the front suspension give way, and let go
// for the rest of the drag, they had the motor squeeze the front springs all the way to the other end, by up to 0.67 LDU.
it.skipIf(!existsSync(BUGGY))('steered to and fro, the 42124 squeezes no spring', async () => {
  const loaded = await loadModel(BUGGY, true);
  const { mech } = loaded.read(loaded.parts, new Set([358, 360]));
  const { Kinematics } = await import('../src/kinematics.ts');
  const kin = Object.assign(new Kinematics(mech), { scrub: loaded.kin.scrub });
  const body = mech.bodyOf[313]; // the arm on the steering motor's axle
  const { joint } = kin.parentLink(body)!;
  const springs = mech.joints.flatMap((j, i) => (j.spring ? [i] : []));
  const built = springs.map((i) => kin.slideOffset(i));
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  const [ends, inTheMiddle]: [number[], number[]] = [[], []];
  let way = 1;
  for (let i = 0; i < 400 && ends.length < 5; i++) {
    const went = kin.turnJoint(joint, way * 0.02, () => kin.atLimit() === null);
    if (Math.abs(went) < 1e-6) {
      ends.push(kin.jointAngles[joint]);
      way = -way;
    } else if (Math.abs(kin.jointAngles[joint]) < 0.15) inTheMiddle.push(...springs.map((s, k) => Math.abs(kin.slideOffset(s) - built[k])));
  }
  expect(ends.length).toBe(5);
  expect(Math.min(...ends.map(Math.abs))).toBeGreaterThan(0.25);
  expect(Math.max(...inTheMiddle)).toBeLessThan(0.01);
}, 120_000);

// The 8110's wheel, rolled to and fro by hand: what gives way as it starts was never held on the way, so it stays let go. Held
// again as the wheel came back past its start, it had the way so far taken again there, 0.7 to 1.1 seconds each time.
it.skipIf(!existsSync(UNIMOG))('what gives way as a drag starts stays let go (the 8110)', async () => {
  const { mech, kin } = await loadModel(UNIMOG, true);
  const body = mech.bodyOf[1437];
  const { joint } = kin.parentLink(body)!;
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  for (const way of [1, -1, -1, 1]) for (let i = 0; i < 10; i++) expect(kin.turnJoint(joint, way * 0.1, () => kin.atLimit() === null)).toBeCloseTo(way * 0.1, 6);
  expect(kin.retakes).toBe(1);
}, 120_000);

// The 8466's door, played on the page in frames of 17 ms: its link p275 is held for a motion on play in the last step out only, and
// gives way there. Held again for the way back, it had the loops open by 1.08 LDU and the door turn round half way home. Without the
// page's contacts the door stops just before that step, so here p275 is noted to have given way at its end.
it.skipIf(!existsSync(OFF_ROADER))('a pin that would be in the way back stays let go (the 8466)', async () => {
  const { mech, kin } = await loadModel(OFF_ROADER, true);
  const body = mech.bodyOf[134];
  const { joint } = kin.parentLink(body)!;
  const turn = (angle: number) => kin.turnJoint(joint, angle, () => kin.atLimit() === null);
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  while (kin.jointAngles[joint] > -1.72) expect(turn(-0.0267)).toBeCloseTo(-0.0267, 6);
  const { drag } = kin as any;
  drag.gaveWay.set(kin.parentLink(mech.bodyOf[275])!.joint, { way: -1, at: kin.jointAngles[joint] });
  let most = 0;
  while (kin.jointAngles[joint] < -0.03) {
    expect(turn(0.0267)).toBeCloseTo(0.0267, 6);
    most = Math.max(most, kin.loopOpening().most);
  }
  expect(drag.gaveWay.size).toBe(0);
  expect(most).toBeLessThan(0.05);
}, 120_000);
