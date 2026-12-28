// A look past a contact lets by the others it meets there too, no deeper than the first may be, and all must be clear
// together (see Kinematics.brushesPast): the 42077 Rally Car's function 7 meets the next pair of the same two gears
// before the first is clear, and ended at 1.34 radian or went on by where its steps fell.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { libraryConnections } from '../src/connections.ts';
import { Kinematics } from '../src/kinematics.ts';
import { parseLdr } from '../src/ldr.ts';
import { inferMechanism } from '../src/mechanism.ts';

const table = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
// An arm that turns on a beam, on a pin without friction.
const lines = ['1 71 0 0 0 0 0 1 0 1 0 -1 0 0 32278.dat', '1 71 0 -20 40 1 0 0 0 1 0 0 0 1 32316.dat', '1 7 0 -10 0 0 -1 0 1 0 0 0 0 1 3673.dat'];
const mech = inferMechanism(parseLdr(lines.join('\n')), table, roles);

// The arm meets each pair between two angles, and may stand there where the pair is let by and is `light`.
interface Met { pair: [number, number]; from: number; to: number; light: boolean }
const setUp = (contacts: Met[]) => {
  const kin = new Kinematics(mech);
  const joint = kin.parentLink(mech.bodyOf[1])!.joint;
  const letBy = new Set<string>();
  const name = (a: number, b: number) => [Math.min(a, b), Math.max(a, b)].join();
  const inside = (c: Met) => kin.jointAngles[joint] > c.from && kin.jointAngles[joint] < c.to;
  const of = (a: number, b: number) => contacts.find((c) => name(...c.pair) === name(a, b))!;
  const allowed = () => {
    const met = contacts.find((c) => inside(c) && !(c.light && letBy.has(name(...c.pair)))) ?? null;
    kin.met = () => met && met.pair;
    return !met;
  };
  kin.grazes = {
    let: (a, b) => void letBy.add(name(a, b)),
    hold: (a, b) => void letBy.delete(name(a, b)),
    isLet: (a, b) => letBy.has(name(a, b)),
    overlap: (a, b) => inside(of(a, b)),
    deeper: (_by, a, b) => inside(of(a, b)) && !of(a, b).light,
    forgetClear: () => contacts.forEach((c) => void (inside(c) || letBy.delete(name(...c.pair)))),
    stands: allowed,
  };
  const turn = (far: number, step: number) => {
    let turned = 0;
    for (let went = step; went > step - 1e-9 && turned < far - 1e-9; turned += went) went = kin.turnJoint(joint, step, allowed, step);
    return turned;
  };
  return { turn, letBy };
};

describe('a look past a contact that meets another', () => {
  const first: Met = { pair: [0, 1], from: 0.1, to: 0.135, light: true };
  it('goes on where both are light and both come clear', () => {
    for (const step of [0.035, 0.0175, 0.01]) {
      const { turn, letBy } = setUp([first, { pair: [0, 2], from: 0.12, to: 0.142, light: true }]);
      expect(turn(0.35, step)).toBeCloseTo(0.35, 6);
      expect(letBy.size).toBe(0);
    }
  });

  it('ends at the first where the other is a stop', () => {
    for (const step of [0.035, 0.0175, 0.01]) {
      const { turn } = setUp([first, { pair: [0, 2], from: 0.12, to: 0.142, light: false }]);
      const turned = turn(0.35, step);
      expect(turned).toBeLessThanOrEqual(0.1);
      expect(turned).toBeGreaterThan(0.1 - 0.0044);
    }
  });

  it('ends there where the two are not clear together within the reach of a look', () => {
    const { turn } = setUp([first, { pair: [0, 2], from: 0.12, to: 0.2, light: true }]);
    expect(turn(0.35, 0.01)).toBeLessThanOrEqual(0.1);
  });
});

describe('while a turn asks whether the parts may stand', () => {
  it('says where the step began', () => {
    const kin = new Kinematics(mech);
    const joint = kin.parentLink(mech.bodyOf[1])!.joint;
    const began: number[] = [];
    kin.turnJoint(joint, 0.06, () => {
      const from = kin.stepFrom!;
      expect(from.joint).toBe(joint);
      expect(kin.posesIn(from.state)).toHaveLength(kin.poses.length);
      began.push(from.angle, kin.jointAngles[joint]);
      return true;
    }, 0.02);
    expect(began.map((a) => Number(a.toFixed(9)))).toEqual([0, 0.02, 0.02, 0.04, 0.04, 0.06]);
  });

  it('names no step once the turn is over, however it ended', () => {
    for (const stop of [Infinity, 0.02]) {
      const kin = new Kinematics(mech);
      const joint = kin.parentLink(mech.bodyOf[1])!.joint;
      const during: boolean[] = [];
      kin.turnJoint(joint, 0.1, () => {
        during.push(kin.stepFrom !== null);
        return Math.abs(kin.jointAngles[joint]) <= stop;
      });
      expect(during).toContain(true);
      expect(kin.stepFrom).toBeNull();
    }
  });
});
