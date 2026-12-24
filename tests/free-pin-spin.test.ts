import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// The 42004 Mini Backhoe's boom (function 4), its knob turned to where the boom meets its bucket's
// link, 151 degrees round. Its long pin p165 is free to spin in its three holes, and past 137 degrees
// the solver spun it wildly and took the place for a dead point, so that the row, once it had met the
// link, sometimes could not turn back (6 of 40 plays on the page, 22 December 2026). Needs the OMR
// files and the library in ldraw/.
const file = 'omr/42004-1 Mini Backhoe.mpd';
const ready = existsSync(file) && existsSync('ldraw/parts');
const deg = Math.PI / 180;

it.skipIf(!ready).each([1.5, 1.6])("the 42004's boom goes to where it meets its link and back with no dead point, %s degrees a step", async (degrees) => {
  const model = await loadModel(file, true);
  // Its friction pin p153 freed, as the row's press frees it.
  const { mech } = model.read(model.parts, new Set([153]));
  const kin = new Kinematics(mech, { lifted: false });
  const knob = mech.bodyOf[147];
  const joint = kin.parentLink(knob)!.joint;
  kin.drag.turning = { grabbed: knob, joint };
  kin.holdWhatTheDragDoesntNeed(knob, () => kin.jointMotion(joint) !== null, joint);
  const steps = Math.floor(151 / degrees);
  for (const way of [-1, 1]) {
    for (let i = 0; i < steps; i++) {
      expect(kin.turnJoint(joint, way * degrees * deg, () => true), `way ${way}, step ${i}`).toBeCloseTo(way * degrees * deg, 9);
    }
  }
}, 120_000);

// The other side of it: where the mechanism itself is near singular, a calmer motion is not looked for
// (more than one part turns wildly, or none does) or not found, and the turn stops as before. The 8840 Rally Shock n' Roll Racer's steering p86 stops so each way, by the joints
// that turn wild, and the 42022 Hot Rod's p177 one way, by its rate growing from step to step.
// Within so many degrees: where in its last step the Hot Rod's turn stops goes by the step's size (117.25 to
// 120 degrees for steps of 1 to 5).
const deadPoints: [string, number, number, number, number][] = [
  ["omr/8840-1 Rally Shock n' Roll Racer.mpd", 86, 1, 13.9, 0.5],
  ["omr/8840-1 Rally Shock n' Roll Racer.mpd", 86, -1, 20.1, 0.5],
  ['omr/42022-1 Hot Rod.mpd', 177, -1, 118.5, 2],
];
it.skipIf(!ready || deadPoints.some(([name]) => !existsSync(name))).each(deadPoints)('%s: p%i turned the way %i still stops as at a dead point, %s degrees on', async (name, part, way, at, within) => {
  const { mech } = await loadModel(name, true);
  const kin = new Kinematics(mech, { lifted: true });
  const body = mech.bodyOf[part];
  const joint = kin.parentLink(body)!.joint;
  kin.drag.turning = { grabbed: body, joint };
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  const calm = vi.spyOn(kin as any, 'calmMotion');
  let turned = 0;
  for (let i = 0; i < 60; i++) turned += kin.turnJoint(joint, way * 3 * deg, () => true);
  expect(Math.abs((way * turned) / deg - at)).toBeLessThan(within);
  expect(kin.atDeadPoint(joint)).toBe(true);
  expect(calm.mock.results.every((r) => r.value === null)).toBe(true);
}, 120_000);

// Nor is one taken where the 42042 Crawler Crane's boom cables come taut, 0.3 radians on from lever A's
// gear p539 as built: its boom and pulley block turn wildly there, together. Taken, the gear went 0.03
// further and the parts came back 4.29 LDU off (GitHub's run of 22 December 2026).
const crane = JSON.parse(readFileSync('data/sets/42042-1.json', 'utf-8')).curated.model;
it.skipIf(!existsSync(crane) || !existsSync('ldraw/parts'))("the 42042's lever A stops where its boom's cables come taut", () => {
  const r = spawnSync(process.execPath, ['--max-old-space-size=8000', '--import', 'tsx', 'scripts/check-functions.ts', '--one', 'data/sets/42042-1.json', '--only', '3'], { encoding: 'utf-8', maxBuffer: 1 << 28 });
  const f = JSON.parse(r.stdout).functions[3];
  expect(f.turned).toEqual([[1.5, -0.3]]);
  expect(Math.max(...f.back[0].map((b: [number, number]) => b[1]))).toBeLessThan(0.5);
}, 120_000);
