// The small rubber tyre 2815 sits in the groove of the wedge belt wheel 4185 and turns with it, and the
// ground holds it as it holds any tyre. Read as a loose ring with no tread, it left the 42120
// Hovercraft's two hidden wheels (p51 and p52) free to slide over the floor.
import { existsSync } from 'node:fs';
import { expect, test } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

const FILE = 'omr/42120-1 Rescue Hovercraft.mpd'; // not packed with the site: skipped where omr/ is not there

test.skipIf(!existsSync(FILE) || !existsSync('ldraw/parts'))("the 42120's small tyres turn with their wheels and roll on the floor", async () => {
  const { mech } = await loadModel(FILE, true);
  expect(mech.bodyOf[53]).toBe(mech.bodyOf[51]);
  expect(mech.bodyOf[54]).toBe(mech.bodyOf[52]);
  const model = new Kinematics(mech);
  const wheel = model.parentLink(mech.bodyOf[51])!;
  const before = model.poses.map((p) => p.elements[14]);
  for (let i = 0; i < 10; i++) model.turnJoint(wheel.joint, 0.02, () => true);
  const moved = Math.max(...model.poses.map((p, b) => Math.abs(p.elements[14] - before[b])));
  expect(moved).toBeGreaterThan(1);
});
