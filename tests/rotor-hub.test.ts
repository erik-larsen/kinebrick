import { existsSync, readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions } from '../src/collisions.ts';

const file = 'omr/8856-1 Whirlwind Rescue.mpd';
const [WHEEL, ROTOR, BALL, HOLDER, ROD] = [388, 460, 461, 462, 373];

// A helicopter rotor (2906) on a grooved ball (2907) in its holder (2908): the ball's grooves turn it, and
// the holder, which the control rods tilt, carries it.
describe.skipIf(!existsSync(file))("the 8856's main rotor", () => {
  it('turns with the ball on its mast, in the holder, which stays', async () => {
    const { mech, kin } = await loadModel(file, true);
    expect(mech.loose).not.toContain(ROTOR);
    const [rotor, ball, holder] = [ROTOR, BALL, HOLDER].map((p) => mech.bodyOf[p]);
    expect(mech.joints.filter((j) => j.bodyA === rotor || j.bodyB === rotor).map((j) => [j.kind, j.bodyA === rotor ? j.bodyB : j.bodyA])).toEqual([['revolute', holder]]);
    const start = kin.poses.map((p) => p.clone());
    kin.turnJoint(kin.parentLink(mech.bodyOf[WHEEL])!.joint, 0.5);
    const turned = (b: number) => {
      const x = new Vector3(1, 0, 0);
      return x.clone().transformDirection(start[b]).angleTo(x.clone().transformDirection(kin.poses[b]));
    };
    expect(turned(ball)).toBeCloseTo(0.5, 2);
    expect(turned(rotor)).toBeCloseTo(0.5, 2);
    expect(turned(holder)).toBeLessThan(1e-3);
  });

  it("isn't stopped by the rod one of its blades stands over as built, when the next blade comes there", async () => {
    const { mech, parts } = await loadModel(file, true);
    const meshes = await partShapes(file, readFileSync(file, 'utf-8'), parts);
    const matrices = parts.map((p) => p.matrix);
    const collisions = new Collisions(parts.map((_, i) => meshes[i].shape), mech.bodyOf, new Set(), matrices, true);
    const pairs = collisions.faceToFace(mech, matrices);
    for (const blade of [501, 509, 513]) expect(pairs.has(`${ROD},${blade}`)).toBe(true);
  });
});
