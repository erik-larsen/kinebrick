// The 42115 Lamborghini Sián's rear arms p860 and p870, dragged with the car on the ground, stopped at an angle that depended on the
// size of the drag's steps, at 0 for some: the search and the closing of the loops rolled the car to slide its
// springs a hair less (see notRolling in src/kinematics.ts). They go as far at each size, and the car stays put.
import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

const sian = 'omr/42115-1 Lamborghini Sián (Sian) FKP 37.mpd';
const drag = async (part: number, step: number, to: number) => {
  const { mech, kin: built } = await loadModel(sian, true);
  const kin = new Kinematics(mech, {});
  kin.scrub = built.scrub;
  const body = mech.bodyOf[part];
  const { joint } = kin.parentLink(body)!;
  const at = kin.poses[0].elements.slice(12, 15);
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  let turned = 0;
  for (let i = 0; i < Math.round(to / Math.abs(step)); i++) {
    const went = kin.turnJoint(joint, step, () => kin.atLimit() === null);
    turned += went;
    // At its stop: a hand on the page isn't asked again there either, and each more step would look for a way on anew.
    if (went === 0) break;
  }
  return { turned: Math.abs(turned), rolled: Math.hypot(...kin.poses[0].elements.slice(12, 15).map((x, i) => x - at[i])) };
};

it.skipIf(!existsSync(sian) || !existsSync('ldraw/parts')).each([[860, -0.0075], [860, -0.02], [870, 0.01], [870, 0.03], [870, 0.05]])("the 42115's rear arm p%i goes 0.3 radian on the ground in steps of %d", async (part, step) => {
  const { turned, rolled } = await drag(part, step, 0.3);
  expect(turned).toBeCloseTo(0.3, 6);
  expect(rolled).toBeLessThan(5);
}, 120_000);

// The other way its spring's slide is at its end at 0.21, on the ground as lifted.
it.skipIf(!existsSync(sian) || !existsSync('ldraw/parts')).each([[860, 0.015], [870, -0.03]])("and the other way p%i goes to its spring's end in steps of %d", async (part, step) => {
  const { turned, rolled } = await drag(part, step, 0.3);
  expect(turned).toBeGreaterThan(0.21 - Math.abs(step) - 1e-6);
  expect(turned).toBeLessThan(0.216);
  expect(rolled).toBeLessThan(5);
}, 120_000);
