// A question to the solver is worked out with the model moved near the origin, and the model then moved back (nearOrigin in
// src/kinematics.ts). What the question didn't move is put back to the very numbers it had: moved back by the sum, (x - d) + d, a loose
// root was 2e-15 LDU off at one place in five, and a part let go there coasted as one that turns something else does.
import { existsSync } from 'node:fs';
import { Matrix4 } from 'three';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

const ROWS = [
  { name: "the 42022 Hot Rod's knob", file: 'omr/42022-1 Hot Rod.mpd', part: 177 },
  { name: "the 42055 Bucket Wheel Excavator's p156", file: 'omr/42055-1 Bucket Wheel Excavator.mpd', part: 156 },
];
it.skipIf(!existsSync('ldraw/parts') || !ROWS.every(({ file }) => existsSync(file))).each(ROWS)('a hundred questions wherever the model stands leave every number as it was: $name', async ({ file, part }) => {
  const { mech, kin: read } = await loadModel(file, true);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const kin = new Kinematics(mech, {});
  kin.scrub = read.scrub;
  const body = mech.bodyOf[part];
  const { joint } = kin.parentLink(body)!;
  const loose = kin.poses.flatMap((_, b) => (b > 0 && !kin.parentLink(b) ? [b] : []));
  expect(loose.length).toBeGreaterThan(0);
  const changed: number[] = [];
  for (let place = 0; place < 100; place++) {
    // The car somewhere on the ground, and each loose part somewhere near. (Not told from the car's place: made by adding to that, its
    // own is one the sum brings back.)
    const somewhere = () => new Matrix4().makeTranslation(60 * (random() - 0.5), 0, 60 * (random() - 0.5));
    const at = somewhere();
    kin.poseAs(kin.poses.map((_, b) => (loose.includes(b) ? somewhere() : at.clone())));
    const numbers = () => [...kin.poses.flatMap((p) => p.elements), ...kin.jointAngles];
    const were = numbers();
    if (place % 10 === 0) {
      kin.drag.turning = { joint, grabbed: body };
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      kin.letGoAfterDrag();
    } else kin.jointMotion(joint);
    if (numbers().some((x, k) => x !== were[k])) changed.push(place);
  }
  expect(changed).toEqual([]);
}, 120_000);
