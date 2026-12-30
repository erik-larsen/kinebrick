// A contact a turn only brushes doesn't stop it (see Kinematics.brushesPast and Collisions.grazes): one no
// deeper than 0.1 LDU that is clear again within 0.05 radians of the control. Before, whether it stopped the
// turn hung on where the steps fell: the check passed one in the 8081's doors that a slower turn stopped at.
import { existsSync } from 'node:fs';
import { BoxGeometry, BufferGeometry, Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions, connectedPairs, INSET, type PartMesh } from '../src/collisions.ts';
import type { Kinematics } from '../src/kinematics.ts';
import { neverStops } from '../src/mechanism.ts';

describe('two cubes let by', () => {
  const box = new BoxGeometry(20, 20, 20);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', box.getAttribute('position').clone());
  geometry.setIndex(box.getIndex()!.clone());
  const cube: PartMesh[] = [{ geometry, matrix: new Matrix4() }];
  const at = (x: number) => new Matrix4().makeTranslation(x, 0, 0);
  const touching = 20 - 2 * INSET;

  it('stand up to 0.1 LDU into each other, no deeper, and are held again once clear', () => {
    const c = new Collisions([cube, cube], [0, 1], new Set(), [at(0), at(50)]);
    let now = [at(0), at(touching - 0.05)];
    const grazes = c.grazes(() => now, () => null);
    expect(c.check(now)).toEqual([0, 1]);
    expect(grazes.overlap(0, 1)).toBe(true);
    grazes.let(1, 0);
    expect(c.check(now)).toBeNull();
    // Where nothing moved since, it is still asked: held again, they stop.
    grazes.hold(0, 1);
    expect(c.check(now)).toEqual([0, 1]);
    grazes.let(0, 1);
    now = [at(0), at(touching - 0.3)];
    expect(c.check(now)).toEqual([0, 1]);
    grazes.forgetClear();
    expect(grazes.isLet(0, 1)).toBe(true);
    now = [at(0), at(touching + 0.05)];
    expect(c.check(now)).toBeNull();
    grazes.forgetClear();
    expect(grazes.isLet(0, 1)).toBe(false);
  });

  // Whether two faces in one plane cross is told by the last digits of where they stand (the 8859's p116 and p149).
  it('are not in contact where they only lie flush', () => {
    for (const by of [0, 1e-9, 1e-5, 9e-4]) {
      const now = [at(0), at(touching - by)];
      const c = new Collisions([cube, cube], [0, 1], new Set(), [at(0), at(50)]);
      expect(c.check(now)).toBeNull();
      expect(c.grazes(() => now, () => null).overlap(0, 1)).toBe(false);
      // Asked again from there, further in: they have not been taken for clear of each other.
      expect(c.check([at(0), at(touching - 0.002)])).toEqual([0, 1]);
    }
  });
});

const file = 'omr/8081-1 Extreme Cruiser.mpd';
describe.skipIf(!existsSync(file) || !existsSync('ldraw/parts'))("the 8081's left door, on its hinge pin", async () => {
  const door = async (withGrazes: boolean) => {
    const loaded = await loadModel(file, true);
    const { parts, mech, kin } = loaded.read(loaded.parts, new Set([473])); // the friction pin that would hold it
    const read = await partShapes(file);
    const shapes = parts.map((p, i) => (p.path || p.flexible || mech.roles[i] === 'air hose' ? [] : read[i].shape));
    const built = parts.map((p) => p.matrix);
    const connected = connectedPairs(mech);
    const collisions = new Collisions(shapes, mech.bodyOf, connected, built);
    for (const k of collisions.faceToFace(mech, built).keys()) connected.add(k);
    collisions.watch(mech.bodyOf, connected, built);
    collisions.ignored = neverStops(mech);
    const now = () => parts.map((p, i) => kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix));
    const allowed = () => {
      const met = collisions.check(now(), kin.movedBy);
      kin.met = () => met;
      return !met && !kin.atLimit();
    };
    if (withGrazes) kin.grazes = { ...collisions.grazes(now, () => kin.movedBy), stands: allowed };
    const body = mech.bodyOf[475];
    const joint = kin.parentLink(body)!.joint;
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    const turn = (far: number, step: number) => {
      let turned = 0;
      while (Math.abs(turned) < Math.abs(far) - 1e-9) {
        const went = kin.turnJoint(joint, Math.sign(far) * Math.min(step, Math.abs(far) - Math.abs(turned)), allowed, step);
        turned += went;
        if (Math.abs(went) < step - 1e-9 && Math.abs(turned) < Math.abs(far) - 1e-9) break;
      }
      return turned;
    };
    return { kin, joint, turn };
  };

  it('opens past a corner it brushes, however long its steps', async () => {
    expect((await door(false)).turn(-0.5, 0.1)).toBeCloseTo(-0.5, 9);
    expect((await door(false)).turn(-0.5, 0.01)).toBeGreaterThan(-0.09); // stopped at the corner
    for (const step of [0.1, 0.05, 0.02, 0.01]) {
      const { kin, turn } = await door(true);
      expect(turn(-0.5, step)).toBeCloseTo(-0.5, 9);
      expect(kin.grazesPast).toBeLessThanOrEqual(1);
    }
  }, 60_000);

  // Two parts let by, and deeper into each other before they were seen clear: the 8275 Motorized Bulldozer's blade,
  // at the end of its travel, was refused every step from there, the way back too.
  it('turns back from an end the two came to while they were let by', async () => {
    const { kin, joint } = await door(false);
    const into = () => Math.max(0, -kin.jointAngles[joint]);
    const deep = () => (into() > 0.05 ? (into() < 0.2 ? 0.05 : 0.5) : 0); // LDU
    let letBy = false;
    const stands = () => deep() <= (letBy ? 0.1 : 0);
    kin.met = () => (stands() ? null : [475, 0]);
    kin.grazes = {
      let: () => (letBy = true),
      hold: () => (letBy = false),
      isLet: () => letBy,
      overlap: () => deep() > 0,
      deeper: (by) => deep() > by,
      forgetClear: () => (letBy &&= deep() > 0),
      stands,
    };
    expect(kin.turnJoint(joint, -0.04, stands, 0.01)).toBeCloseTo(-0.04, 9);
    letBy = true;
    expect(kin.turnJoint(joint, -0.05, stands, 0.05)).toBeCloseTo(-0.05, 9); // 0.09, among them
    expect(kin.turnJoint(joint, -0.3, stands, 0.01)).toBeCloseTo(-0.11, 2);
    expect(letBy).toBe(true);
    expect(kin.turnJoint(joint, 0.2, stands, 0.01)).toBeCloseTo(0.2, 9);
    expect(letBy).toBe(false);
  }, 60_000);

  it('still stops where it shuts on the body, where it did, and looks past that once', async () => {
    const plain = await door(false);
    const stop = plain.turn(0.5, 0.02);
    expect(stop).toBeLessThan(0.1);
    const { kin, joint, turn } = await door(true);
    let steps = 0;
    const solver = kin as unknown as { advance: (...args: unknown[]) => number };
    const advance = solver.advance;
    solver.advance = function (this: Kinematics, ...args) {
      steps++;
      return advance.apply(this, args);
    };
    expect(turn(0.5, 0.02)).toBe(stop);
    expect(kin.jointAngles[joint]).toBe(plain.kin.jointAngles[plain.joint]);
    expect(kin.grazesPast).toBe(0);
    // Pressed on against the same stop, it isn't looked past again: no more steps than without the rule.
    let without = 0;
    const other = plain.kin as unknown as { advance: (...args: unknown[]) => number };
    const was = other.advance;
    other.advance = function (this: Kinematics, ...args) {
      without++;
      return was.apply(this, args);
    };
    steps = 0;
    turn(0.5, 0.02);
    plain.turn(0.5, 0.02);
    expect(steps).toBe(without);
  }, 60_000);

  // The look past a contact goes in steps of 0.01 radians, and the turn may have stopped further off than that: found
  // clear of each other before they had touched, the two were let by, into the end of the travel (the 8275's blade).
  it('takes a stop it has not come to yet for no contact it brushes', async () => {
    const { kin, turn } = await door(true);
    turn(0.5, 0.1);
    expect(kin.grazesPast).toBe(0);
  }, 60_000);
});
