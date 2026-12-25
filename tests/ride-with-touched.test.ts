// A loose part rides with a part it touches as built (decision 259 of 2026-11-20): not with
// whatever connection point starts nearest its origin. The 9397 Logging Truck's battery box has a
// case (919, p1284) with connection points, and two lids (918, p1285 and p1286) and a switch (920,
// p1287) that connect to nothing; the lid p1286 rode on the steering shaft (p1001, whose axle
// starts 23 LDU from the lid's origin, the case's nearest point 80), and swung as the wheels
// were steered.
import { existsSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { rideAlong } from '../src/inference/rideAlong.ts';
import type { WorldCylinder } from '../src/inference/shared.ts';
import type { PlacedPart } from '../src/ldr.ts';

const truck = 'omr/9397-1 Logging Truck.mpd';

describe('a loose part rides with what it touches as built', () => {
  it.skipIf(!existsSync(truck))("the 9397's battery box lids and switch ride with the box's case, not the steering shaft", async () => {
    const { mech } = await loadModel(truck, true);
    const caseBody = mech.bodyOf[1284];
    expect([1285, 1286, 1287].map((p) => mech.bodyOf[p])).toEqual([caseBody, caseBody, caseBody]);
    expect(mech.bodyOf[1001]).not.toBe(caseBody);
  });

  // Three parts on a line: a loose part at x 0, a part with a connection point at x 5 that it
  // doesn't touch, and one at x 50 that it touches.
  const placed = (x: number): PlacedPart => ({ name: '3001.dat', color: 16, matrix: new Matrix4().makeTranslation(x, 0, 0) });
  const parts = [placed(0), placed(5), placed(50)];
  const point = (part: number, x: number) => ({ part, start: new Vector3(x, 0, 0) }) as unknown as WorldCylinder;
  const cyls = [point(1, 5), point(2, 50)];
  const anchorOf = (touches: Map<number, number[]> | null) => rideAlong(parts, cyls, [], [0], undefined, [], touches)[0].female;
  it('with what it touches, however far that connection point is', () => {
    expect(anchorOf(new Map([[0, [2]]]))).toBe(2);
  });
  it('touching nothing, with the nearest connection point, as before', () => {
    expect(anchorOf(new Map([[0, []]]))).toBe(1);
    expect(anchorOf(null)).toBe(1);
  });
  // Narrowed (decision 259, second form): only where all it touches is of one body. A fourth part
  // at x 60, with a connection point, touched too.
  const four = [...parts, placed(60)];
  const fourCyls = [...cyls, point(3, 60)];
  const anchorAmong = (bodyOf: number[]) => rideAlong(four, fourCyls, [], [0], undefined, [], new Map([[0, [2, 3]]]), bodyOf)[0].female;
  it('touching parts of one body, with the nearest of them', () => {
    expect(anchorAmong([0, 1, 2, 2])).toBe(2);
  });
  it('touching parts of two bodies, as before: the nearest connection point over all parts', () => {
    expect(anchorAmong([0, 1, 2, 3])).toBe(1);
  });
  it('touching only a part with no connection point, with that part', () => {
    expect(rideAlong([...parts, placed(80)], cyls, [], [0], undefined, [], new Map([[0, [3]]]))[0].female).toBe(3);
  });
  // Two loose parts that touch each other (24 December 2026): at x 0 and x 48, each nearest another
  // connection point (x 5, x 50). One thing where one submodel holds both, else each by itself.
  const pair = (a?: string, b?: string, name = '3001.dat') => {
    const two = [{ ...placed(0), submodel: a, name }, placed(5), placed(50), { ...placed(48), submodel: b, name }];
    return rideAlong(two, cyls, [], [0, 3], undefined, [], new Map([[0, [3]], [3, [0]]])).map((c) => [c.male, c.female]);
  };
  it('two loose parts of one submodel that touch, as one', () => {
    expect(pair('drone.ldr', 'drone.ldr')).toEqual([[0, 3], [3, 2]]);
  });
  it('two loose parts that touch, of two submodels or of none, each by itself', () => {
    expect(pair('drone.ldr', 'crate.ldr')).toEqual([[0, 1], [3, 2]]);
    expect(pair()).toEqual([[0, 1], [3, 2]]);
  });
  it("a hose's segments, which bend between what holds them, each by itself", () => {
    expect(pair('m-1.ldr', 'm-1.ldr', '9394 - ls51.dat')).toEqual([[0, 1], [3, 2]]);
  });
  // The 42081's loose drone: three white pieces (28220) beside its body rode on a propeller (p1160).
  const loader = 'omr/42081-1 Volvo Concept Wheel Loader ZEUX.mpd';
  it.skipIf(!existsSync(loader))("the 42081's drone keeps its own pieces, whichever propeller turns", async () => {
    const { mech } = await loadModel(loader, true);
    expect([1054, 1055, 1056].map((p) => mech.bodyOf[p])).toEqual([1051, 1051, 1051].map((p) => mech.bodyOf[p]));
    expect(mech.bodyOf[1160]).not.toBe(mech.bodyOf[1051]);
  });
});
