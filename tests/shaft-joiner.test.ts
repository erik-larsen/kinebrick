import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Kinematics } from '../src/kinematics.ts';
import type { Connection, Mechanism } from '../src/mechanism.ts';
import { shaftJoiners } from '../src/inference/pins.ts';
import { slipClutchParts } from '../src/slip.ts';

// A shaft joined in line by a round pin joiner with a friction axle pin in each end (the 42113's wing
// shafts) turns as one, by the friction of the two pin ends.
describe('a shaft joined by a round joiner', () => {
  const names = ['43093.dat', '62462.dat', '43093.dat', '32523.dat', '3749.dat'];
  const fit = (male: number, female = 1): Connection => ({ male, female, kind: 'revolute', from: new Vector3(), to: new Vector3() });
  const kinds = (c: Connection[]) => c.map((x) => (x.held ? 'held' : x.stiff ? 'stiff' : x.kind));

  it('is held at both ends', () => {
    const c = [fit(0), fit(2)];
    shaftJoiners(c, names, true, new Set());
    expect(kinds(c)).toEqual(['held', 'held']);
    expect(c.map((x) => x.kind)).toEqual(['rigid', 'rigid']);
  });
  it('turns stiffly at a freed pin, and at both with friction free', () => {
    const one = [fit(0), fit(2)];
    shaftJoiners(one, names, true, new Set([0]));
    expect(kinds(one)).toEqual(['stiff', 'held']);
    const both = [fit(0), fit(2)];
    shaftJoiners(both, names, false, new Set());
    expect(kinds(both)).toEqual(['stiff', 'stiff']);
  });
  it('is no shaft with anything else on the joiner, one pin, a frictionless pin, or in a beam', () => {
    for (const c of [[fit(0), fit(2), fit(1, 3)], [fit(0)], [fit(0), fit(4)], [fit(0, 3), fit(2, 3)]]) {
      shaftJoiners(c, names, true, new Set());
      expect(kinds(c)).toEqual(c.map(() => 'revolute'));
    }
  });
  it('slips at one of its pins, where a drive reaches it', () => {
    const c = [fit(0), fit(2)];
    shaftJoiners(c, names, true, new Set());
    const mech = { connections: c, bodyOf: [1, 1, 1, 2, 2], roles: names.map(() => 'structure') } as unknown as Mechanism;
    const reaching = (body: number) => ({ gearedTo: () => new Set([body]) }) as unknown as Kinematics;
    expect(slipClutchParts(reaching(1), mech, names, 1)).toEqual([0]);
    expect(slipClutchParts(reaching(2), mech, names, 2)).toEqual([]);
  });
  it('slips again at the pin that slipped before, never at both', () => {
    for (const pin of [0, 2]) {
      const c = [fit(0), fit(2)];
      shaftJoiners(c, names, true, new Set([pin]));
      const mech = { connections: c, bodyOf: [1, 1, 1, 2, 2], roles: names.map(() => 'structure') } as unknown as Mechanism;
      const kin = { gearedTo: () => new Set([1]) } as unknown as Kinematics;
      expect(slipClutchParts(kin, mech, names, 1)).toEqual([pin]);
    }
  });
});
