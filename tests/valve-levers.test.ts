import { existsSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { builtPlace, leverAngle, placeAt, turnTo, valveLevers } from '../src/valves.ts';

// A valve's lever as a control with three places (decision 558): its places from data/valves.json,
// read from its angle on its casing; its hinge stiff, so that it stays where it is left.
describe("a valve lever's places", () => {
  const lever = { casing: 0, lever: 1, axis: new Vector3(1, 0, 0), centre: new Vector3(), places: { down: Math.PI / 6, middle: 0, up: -Math.PI / 6 }, built: 0 };
  it('reads the angle a lever is turned on its casing, as the library turns it for its Down place', () => {
    const down = new Matrix4().makeRotationX(Math.PI / 6);
    expect(leverAngle(new Matrix4(), down)).toBeCloseTo(Math.PI / 6, 6);
    // The casing turned as a whole: the same angle.
    const casing = new Matrix4().makeRotationY(1).setPosition(10, 20, 30);
    expect(leverAngle(casing, casing.clone().multiply(down))).toBeCloseTo(Math.PI / 6, 6);
  });
  it("reads a V2 valve's rotor from its own neutral turn, as 19474-f2 places it for the Down place", () => {
    const neutral = [-1, 0, 0, 0, 0, 1, 0, 1, 0];
    const f2 = new Matrix4().set(-1, 0, 0, 0, 0, -0.5, 0.86603, 0, 0, 0.86603, 0.5, 0, 0, 0, 0, 1);
    const f1 = new Matrix4().set(-1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1);
    expect(leverAngle(new Matrix4(), f2, neutral)).toBeCloseTo(Math.PI / 6, 4);
    expect(leverAngle(new Matrix4(), f1, neutral)).toBeCloseTo(0, 6);
  });
  it('gives the nearest place, and how far the lever turns to each', () => {
    expect(placeAt(lever, 0.4)).toBe('down');
    expect(placeAt(lever, 0.1)).toBe('middle');
    expect(placeAt(lever, -0.3)).toBe('up');
    expect(builtPlace(lever)).toBe('middle');
    expect(turnTo(lever, 'up')).toBeCloseTo(-Math.PI / 6, 6);
  });
});

// The 8049's two valves, read from the OMR file, which a checkout on GitHub does not have.
const FILE = 'omr/8049-1 Tractor with Log Loader.mpd';
if (existsSync(FILE) && existsSync('ldraw/parts/4694c04.dat')) {
  describe("the 8049's two valve levers", async () => {
    const { parts, mech } = await loadModel(FILE, true);
    const levers = valveLevers(parts);
    it('finds each lever on its casing, built in the middle', () => {
      expect(levers.map((v) => [v.casing, v.lever, builtPlace(v)])).toEqual([[290, 506, 'middle'], [291, 507, 'middle']]);
    });
    it('turns each on a stiff hinge of its own, so that it keeps its place', () => {
      for (const v of levers) {
        const [a, b] = [mech.bodyOf[v.lever], mech.bodyOf[v.casing]];
        expect(a).not.toBe(b);
        const joints = mech.joints.filter((j) => (j.bodyA === a && j.bodyB === b) || (j.bodyA === b && j.bodyB === a));
        expect(joints.map((j) => [j.kind, j.stiff])).toEqual([['revolute', true]]);
      }
    });
  });
} else describe.skip("the 8049's two valve levers", () => it('needs the OMR files', () => {}));
