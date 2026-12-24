// An actuator that locks is held where its drive ends, where its housing swings round the gear that drives
// it. The 42100's bucket actuators swing on the boom as the stick goes, each round its bevel gear: held in
// their housings, their inputs kept the stick on play, its own rods 0.4 LDU off their threads for each
// radian of its motor, till it stuck at 3.4; simply let go, the bucket's drive spun 5.5 radians for one.
import { existsSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { threadOpening } from '../src/constraints/screws.ts';

const file = existsSync('omr') ? readdirSync('omr').find((f) => f.startsWith('42100-1')) : undefined;

it.skipIf(!file || !existsSync('ldraw/parts'))("the 42100's stick goes by its own screws, the bucket's drive standing still", async () => {
  const { mech, kin } = await loadModel(`omr/${file}`, true);
  const motor = mech.bodyOf[2982];
  const { joint } = kin.parentLink(motor)!;
  kin.holdWhatTheDragDoesntNeed(motor, () => kin.jointMotion(joint) !== null, joint);
  const slideOf = (rod: number) => mech.joints.findIndex((j) => j.kind === 'slide' && [j.bodyA, j.bodyB].includes(mech.bodyOf[rod]));
  const step = Math.PI / 36;
  for (let n = 0; n < 24; n++) expect(kin.turnJoint(joint, step, undefined, step)).toBeCloseTo(step, 6);
  for (const rod of [3845, 3851]) {
    expect(Math.abs(kin.slideOffset(slideOf(rod)))).toBeGreaterThan(1.2);
    expect(Math.abs(threadOpening(kin, slideOf(rod)))).toBeLessThan(1e-3);
  }
  // The bucket's own rods and the bevel gears that drive them.
  for (const rod of [3784, 3801]) expect(Math.abs(kin.slideOffset(slideOf(rod)))).toBeLessThan(0.02);
  for (const gear of [3795, 3812]) expect(Math.abs(kin.jointAngles[kin.parentLink(mech.bodyOf[gear])!.joint])).toBeLessThan(0.02);
}, 180_000);
