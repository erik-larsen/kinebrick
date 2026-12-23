import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// A string tied at both ends to two bodies, over pulleys on a third (tiedRope in
// src/inference/strings.ts), read from the ropes a file draws.
const tied = (mech: Awaited<ReturnType<typeof loadModel>>['mech']) => mech.strings.filter((s) => s.start && s.pieces);

describe('a string tied at both ends, over pulleys', () => {
  const forklift = 'omr/8416-1 Forklift.mpd';
  it.skipIf(!existsSync(forklift) || !existsSync('ldraw/parts'))("raises the 8416's fork carriage in its inner mast as the crank raises that in the outer", async () => {
    const { mech, parts } = await loadModel(forklift, true);
    const [outer, inner, carriage, crank] = [49, 214, 156, 401].map((p) => mech.bodyOf[p]);
    // Two strings, each from the outer mast to the carriage, over two wheels that turn on the inner.
    const strings = tied(mech);
    expect(strings).toHaveLength(2);
    for (const s of strings) {
      expect(s.end.body).toBe(carriage);
      expect(s.pulleys.map((w) => w.mount)).toEqual([inner, inner]);
      expect(s.pulleys.every((w) => w.joint >= 0)).toBe(true);
    }
    expect(strings.map((s) => s.start!.body)).toContain(outer);
    // The carriage's slide is no longer held by friction: the strings say where it stands.
    expect(mech.joints.some((j) => j.kind === 'slide' && j.springHeld && [j.bodyA, j.bodyB].includes(carriage))).toBe(false);

    const kin = new Kinematics(mech);
    const joint = kin.parentLink(crank)!.joint;
    const at = (p: number) => new Vector3().setFromMatrixPosition(parts[p].matrix);
    // How far part p has moved, seen from part q's body.
    const moved = (p: number, q: number) => at(p).applyMatrix4(kin.poses[mech.bodyOf[p]]).applyMatrix4(kin.poses[mech.bodyOf[q]].clone().invert()).distanceTo(at(p));
    const turn = (angle: number) => {
      kin.holdWhatTheDragDoesntNeed(crank, () => kin.jointMotion(joint) !== null, joint);
      let turned = 0;
      for (let k = 0; k < 15; k++) turned += kin.turnJoint(joint, angle / 15);
      kin.letGoAfterDrag();
      return turned;
    };
    expect(turn(1.5)).toBeCloseTo(1.5, 3);
    expect(moved(214, 49)).toBeGreaterThan(2);
    // As far again in the inner mast (not quite: the strings run a little off plumb).
    expect(moved(156, 214) / moved(214, 49)).toBeCloseTo(1, 1);
    expect(turn(-1.5)).toBeCloseTo(-1.5, 3);
    expect(moved(156, 49)).toBeLessThan(0.001);
  }, 120_000);

  // Ropes the rule must leave alone: the 42064's, with both ends on one body; the 42081's,
  // between two loose parts; and the 42082's, wound on its winch at one end.
  for (const file of ['omr/42064-1 Ocean Explorer.mpd', 'omr/42081-1 Volvo Concept Wheel Loader ZEUX.mpd', 'omr/42082-1 Rough Terrain Crane.mpd']) {
    it.skipIf(!existsSync(file) || !existsSync('ldraw/parts'))(`leaves the ropes of the ${file.slice(4, 9)} alone`, async () => {
      expect(tied((await loadModel(file, true)).mech)).toEqual([]);
    }, 120_000);
  }
});
