import { existsSync, readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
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

  it('is stopped by a part that none of its blades was near as built', async () => {
    const { mech, parts } = await loadModel(file, true);
    const meshes = await partShapes(file, readFileSync(file, 'utf-8'), parts);
    const matrices = parts.map((p) => p.matrix);
    const collisions = new Collisions(parts.map((_, i) => meshes[i].shape), mech.bodyOf, new Set(), matrices, false);
    const pairs = collisions.faceToFace(mech, matrices);
    collisions.watch(mech.bodyOf, new Set(pairs.keys()), matrices);
    const rotor = mech.bodyOf[ROTOR];
    const blades = [505, 501, 509, 513];
    expect(blades.map((p) => [parts[p].name, mech.bodyOf[p]])).toEqual(blades.map(() => [parts[505].name, rotor]));
    // Of the rotor only its blades are tested here.
    collisions.ignored = new Set(parts.map((_, i) => i).filter((i) => mech.bodyOf[i] === rotor && !blades.includes(i)));
    expect(collisions.check(matrices)).toBeNull();
    // The whole rotor let down on the model: a blade meets a part under it.
    const down = matrices.map((m, i) => (mech.bodyOf[i] === rotor ? new Matrix4().makeTranslation(0, 100, 0).multiply(m) : m));
    const hit = collisions.check(down)!;
    expect(hit).not.toBeNull();
    const [blade, met] = blades.includes(hit[0]) ? hit : [hit[1], hit[0]];
    expect(blades).toContain(blade);
    for (const b of blades) expect(collisions.nearNow(b, met, matrices)).toBe(false);
  });

  it('is stopped by it too where the mechanism is worked out afresh with a blade standing against it', async () => {
    const { mech, parts } = await loadModel(file, true);
    const meshes = await partShapes(file, readFileSync(file, 'utf-8'), parts);
    const matrices = parts.map((p) => p.matrix);
    const collisions = new Collisions(parts.map((_, i) => meshes[i].shape), mech.bodyOf, new Set(), matrices, true);
    const rotor = mech.bodyOf[ROTOR];
    const place = (by: Matrix4) => matrices.map((m, i) => (mech.bodyOf[i] === rotor ? by.clone().multiply(m) : m));
    const { from, to } = mech.joints.find((j) => j.bodyA === rotor || j.bodyB === rotor)!;
    const axis = to.clone().sub(from).normalize();
    // Let down along its axis until a blade (p505) stands against a part under it (p387).
    const step = axis.clone().multiplyScalar(100 / axis.y);
    const down = place(new Matrix4().makeTranslation(step));
    expect(collisions.nearNow(505, 387, down)).toBe(true);
    const afresh = collisions.faceToFace(mech, down);
    for (const blade of [501, 505, 509, 513]) expect(afresh.has(`387,${blade}`)).toBe(false);
    // And with no blade near the rod: what the blades were near as built still stands.
    const turn = new Matrix4().makeTranslation(from).multiply(new Matrix4().makeRotationAxis(axis, Math.PI / 4)).multiply(new Matrix4().makeTranslation(from.clone().negate()));
    const turned = place(turn);
    for (const blade of [501, 505, 509, 513]) expect(collisions.nearNow(blade, ROD, turned)).toBe(false);
    const again = collisions.faceToFace(mech, turned);
    for (const blade of [501, 505, 509, 513]) expect(again.has(`${ROD},${blade}`)).toBe(true);
  });
});
