import { existsSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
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

// Nor is one taken where more than one part turns wildly (see spinsAlone). The 42042 Crawler Crane with its
// boom rope tied to the drum's parts, as it was read until December 2026 (it is wound on the drum now): the
// rope comes taut 0.3 radians on from lever A's gear p539 as built, and the boom and its pulley block turn
// wildly there, together. Taken, the gear went on and the parts came back 4.29 LDU off (GitHub's run of 22
// December 2026).
const crane = 'omr/42042-1 Crawler Crane.mpd';
it.skipIf(!existsSync(crane) || !existsSync('ldraw/parts'))('a crane whose boom rope, tied and not wound, comes taut stops there', async () => {
  const model = await loadModel(crane, true);
  // Lever A's driving ring p575 slid 10 LDU, as the function's first control slides it.
  const { mech } = model.read(model.parts.map((p, i) => (i === 575 ? { ...p, matrix: p.matrix.clone().multiply(new Matrix4().makeTranslation(0, 0, -10)) } : p)));
  const body = (part: number) => mech.bodyOf[part];
  const turning = (a: number, b: number) => mech.joints.findIndex((j) => j.kind === 'revolute' && [j.bodyA, j.bodyB].includes(a) && [j.bodyA, j.bodyB].includes(b));
  const run = (part: number, mount: number, point: number) => ({ body: body(part), mount: body(mount), joint: part === mount ? -1 : turning(body(part), body(mount)), point });
  const at = (circle: boolean, center: [number, number, number], axis: [number, number, number], radius: number, turn: number) => ({ circle, center: new Vector3(...center), axis: new Vector3(...axis), radius, turn });
  const [start, end] = [new Vector3(-43.237, -490.63, 128), new Vector3(31, -347.662, 174.668)];
  mech.strings[0] = {
    path: {
      looped: false,
      skin: 'ldclqropeseg.dat',
      points: [
        at(false, [-43.237, -490.63, 128], [0.981, 0.185, 0.057], 25, 1),
        at(true, [-19.583, -586.965, 199.583], [-1, 0, 0], 11.5, 1),
        at(true, [-0.335, -639.064, 10.858], [0.99, -0.138, 0.019], 11.5, -1),
        at(true, [0.417, -586.965, 199.583], [-1, 0, 0], 11.5, 1),
        at(true, [14.665, -639.064, 10.858], [0.99, -0.138, 0.019], 11.5, -1),
        at(true, [20.417, -586.965, 199.583], [-1, 0, 0], 11.5, 1),
        at(false, [31, -347.662, 174.668], [0, 0.139, 0.99], 25, 1),
      ],
    },
    drum: null,
    start: { body: body(295), at: start },
    pulleys: [run(900, 900, 1), run(1300, 1303, 2), run(295, 295, 3), run(1303, 1300, 4), run(898, 898, 5)],
    end: { body: body(746), at: end },
    hook: null,
  };
  const kin = new Kinematics(mech, { lifted: false });
  const gear = body(539);
  const joint = kin.parentLink(gear)!.joint;
  kin.drag.turning = { grabbed: gear, joint };
  kin.holdWhatTheDragDoesntNeed(gear, () => kin.jointMotion(joint) !== null, joint);
  let turned = 0;
  for (let i = 0; i < 30; i++) turned += kin.turnJoint(joint, 0.05, () => true);
  expect(turned).toBeCloseTo(0.3, 1);
  expect(kin.atDeadPoint(joint)).toBe(true);
}, 120_000);
