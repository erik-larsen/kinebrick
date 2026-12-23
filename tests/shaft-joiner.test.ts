import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Kinematics } from '../src/kinematics.ts';
import type { Connection, Mechanism } from '../src/mechanism.ts';
import { shaftJoiners } from '../src/inference/pins.ts';
import { slipClutchParts } from '../src/slip.ts';

// A shaft joined in line by a round pin joiner with a friction axle pin in each end (the 42113's wing
// shafts) turns as one, by the friction of the two pin ends. A joiner whose ends run in no bearing is
// the hinge itself (the 42031's work basket, the 42088's bucket).
describe('a shaft joined by a round joiner', () => {
  // Along x: a bearing (7), an axle (5), pin, joiner (1), pin, an axle (6), a bearing (8).
  const names = ['43093.dat', '62462.dat', '43093.dat', '32523.dat', '3749.dat', '3705.dat', '3705.dat', '3700.dat', '3700.dat'];
  const join = (kind: Connection['kind'], male: number, female: number, x = 0, y = 0): Connection => ({ male, female, kind, from: new Vector3(x, y, 0), to: new Vector3(x + 10, y, 0) });
  const fit = (male: number, female = 1) => join('revolute', male, female, male === 0 ? -10 : 0);
  // What holds the shaft's two ends, `off` the joiner's line.
  const ends = (off = 0) => [join('rigid', 5, 0, -20), join('rigid', 6, 2, 10), join('revolute', 5, 7, -40, off), join('revolute', 6, 8, 30, off)];
  const kinds = (c: Connection[]) => c.map((x) => (x.held ? 'held' : x.stiff ? 'stiff' : x.kind));

  it('is held at both ends', () => {
    const c = [fit(0), fit(2), ...ends()];
    shaftJoiners(c, names, true, new Set());
    expect(kinds(c)).toEqual(['held', 'held', 'rigid', 'rigid', 'revolute', 'revolute']);
    expect(c.slice(0, 2).map((x) => x.kind)).toEqual(['rigid', 'rigid']);
  });
  it('turns stiffly at a freed pin, and at both with friction free', () => {
    const one = [fit(0), fit(2), ...ends()];
    shaftJoiners(one, names, true, new Set([0]));
    expect(kinds(one).slice(0, 2)).toEqual(['stiff', 'held']);
    const both = [fit(0), fit(2), ...ends()];
    shaftJoiners(both, names, false, new Set());
    expect(kinds(both).slice(0, 2)).toEqual(['stiff', 'stiff']);
  });
  it('is no shaft with anything else on the joiner, one pin, a frictionless pin, or in a beam', () => {
    for (const fits of [[fit(0), fit(2), fit(1, 3)], [fit(0)], [fit(0), fit(4)], [fit(0, 3), fit(2, 3)]]) {
      const c = [...fits, ...ends()];
      const before = kinds(c);
      shaftJoiners(c, names, true, new Set());
      expect(kinds(c)).toEqual(before);
    }
  });
  it('is a hinge, turning freely, where an end runs in no bearing on its line', () => {
    const [axleA, axleB, bearingA] = ends();
    for (const c of [[fit(0), fit(2)], [fit(0), fit(2), axleA, axleB, bearingA], [fit(0), fit(2), ...ends(20)]]) {
      shaftJoiners(c, names, true, new Set());
      expect(kinds(c).slice(0, 2)).toEqual(['revolute', 'revolute']);
    }
  });
  it('slips at one of its pins, where a drive reaches it', () => {
    const c = [fit(0), fit(2), ...ends()];
    shaftJoiners(c, names, true, new Set());
    const mech = { connections: c, bodyOf: [1, 1, 1, 2, 2, 1, 1, 2, 2], roles: names.map(() => 'structure') } as unknown as Mechanism;
    const reaching = (body: number) => ({ gearedTo: () => new Set([body]) }) as unknown as Kinematics;
    expect(slipClutchParts(reaching(1), mech, names, 1)).toEqual([0]);
    expect(slipClutchParts(reaching(2), mech, names, 2)).toEqual([]);
  });
  it('slips again at the pin that slipped before, never at both', () => {
    for (const pin of [0, 2]) {
      const c = [fit(0), fit(2), ...ends()];
      shaftJoiners(c, names, true, new Set([pin]));
      const mech = { connections: c, bodyOf: [1, 1, 1, 2, 2, 1, 1, 2, 2], roles: names.map(() => 'structure') } as unknown as Mechanism;
      const kin = { gearedTo: () => new Set([1]) } as unknown as Kinematics;
      expect(slipClutchParts(kin, mech, names, 1)).toEqual([pin]);
    }
  });
});
