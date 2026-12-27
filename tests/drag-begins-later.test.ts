import { existsSync, readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// A long drag whose held parts give way is taken again from a place on its way (see Kinematics.beginLater).
const { curated } = JSON.parse(readFileSync('data/trains/10233-1.json', 'utf8'));

it.skipIf(!existsSync(curated.model))('a train that has run far takes its last stretch again, not all of its run (10233)', async () => {
  const { mech, parts, kin: read } = await loadModel(curated.model, true);
  const part = Number([curated.functions[1].control].flat()[0].match(/^p(\d+)/)![1]);
  const body = mech.bodyOf[part];
  const run = (freeParts: 'wheels' | 'off') => {
    const kin = new Kinematics(mech, { lifted: false, freeParts });
    kin.scrub = read.scrub;
    const { joint } = kin.parentLink(body)!;
    let closings = 0;
    const close = (kin as any).closeLoops;
    (kin as any).closeLoops = (...a: unknown[]) => (closings++, close.apply(kin, a));
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    let most = 0;
    // A frame's turn at 85 turns a minute, in one step as the viewer's motor takes it.
    for (let turned = 0; turned < 45; turned += 0.15) {
      closings = 0;
      expect(kin.turnJoint(joint, -0.15, () => kin.atLimit() === null, Math.PI / 4)).toBeCloseTo(-0.15, 6);
      most = Math.max(most, closings);
    }
    const at = mech.bodies.map(({ parts: [p] }) => new Vector3().setFromMatrixPosition(parts[p].matrix).applyMatrix4(kin.poses[mech.bodyOf[p]]));
    return { most, at, retakes: kin.retakes };
  };
  const held = run('wheels');
  expect(held.retakes).toBeGreaterThan(1);
  expect(held.most).toBeLessThan(40);
  // The parts the rule held stood still until the motion needed them: the train is where it is with none held.
  const free = run('off');
  expect(Math.max(...held.at.map((p, b) => p.distanceTo(free.at[b])))).toBeLessThan(0.01);
}, 120_000);
