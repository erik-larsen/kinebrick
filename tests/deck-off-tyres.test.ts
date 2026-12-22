import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// The 8448 Super Street Sensation's rear deck (function 9, p1187) rides on a shock absorber of its
// own. Tipping it moves no tyre, so it leaves the front wheels alone, however far the car is steered
// (function 1, p436): at the steering's end the front hubs p365 and p381 turned 3.5 degrees with it
// (see freeMotionsOf in src/kinematics.ts). Needs the OMR files and the library in ldraw/.
const file = 'omr/8448-1 Super Street Sensation.mpd';
const deg = Math.PI / 180;

it.skipIf(!existsSync(file) || !existsSync('ldraw/parts')).each([0, 60, 195])("the 8448's deck tips with its front hubs still, steered %s degrees", async (steer) => {
  const { mech, kin: loaded } = await loadModel(file, true);
  const kin = new Kinematics(mech, { lifted: false });
  kin.scrub = loaded.scrub;
  const turn = (part: number, by: number) => {
    const body = mech.bodyOf[part];
    const joint = kin.parentLink(body)!.joint;
    kin.drag.turning = { grabbed: body, joint };
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    let turned = 0;
    for (let i = 0; i < 100 && Math.abs(by - turned) > 1e-9; i++) turned += kin.turnJoint(joint, Math.sign(by) * Math.min(0.05, Math.abs(by - turned)), () => true);
    kin.letGoAfterDrag();
    return turned;
  };
  // Where a hub is on the frame: how far any entry of its place is from another, its turn at 20 LDU.
  const hubs = () => [365, 381].flatMap((p) => kin.poses[0].clone().invert().multiply(kin.poses[mech.bodyOf[p]]).elements.map((x, i) => (i < 12 ? 20 * x : x)));
  expect(turn(436, steer * deg) / deg).toBeCloseTo(steer, 0);
  const before = hubs();
  expect(turn(1187, -0.6)).toBeCloseTo(-0.6, 6);
  hubs().forEach((x, i) => expect(Math.abs(x - before[i])).toBeLessThan(0.05));
}, 120_000);

// The motions that move no tyre are kept besides the rest, not taken out of it before it is judged: with
// them out, the 42063 Adventure Motorcycle's handlebars could not turn at all (GitHub's run of 22 December 2026).
const bike = JSON.parse(readFileSync('data/sets/42063-1.json', 'utf-8')).curated.model;
it.skipIf(!existsSync(bike) || !existsSync('ldraw/parts'))("the 42063's handlebars steer its front wheel, on its sprung fork", () => {
  const r = spawnSync(process.execPath, ['--max-old-space-size=4000', '--import', 'tsx', 'scripts/check-functions.ts', '--one', 'data/sets/42063-1.json', '--only', '0'], { encoding: 'utf-8', maxBuffer: 1 << 28 });
  expect(JSON.parse(r.stdout).functions[0].result).toBe('works');
}, 120_000);
