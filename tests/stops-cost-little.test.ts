// What a stop costs (step 2 of the stepping join, decision 772): the step that runs into something is not taken again and
// again to find where. Each rule here saves work and changes no answer, but the third, which says where a turn ends.
import { BoxGeometry, BufferGeometry, Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Collisions, INSET, type PartMesh } from '../src/collisions.ts';
import { Kinematics, LEAST_TURN_STEP } from '../src/kinematics.ts';
import { Joint, Mechanism } from '../src/mechanism.ts';

describe('how deep two parts are in each other', () => {
  const box = new BoxGeometry(20, 20, 20);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', box.getAttribute('position').clone());
  geometry.setIndex(box.getIndex()!.clone());
  const cube: PartMesh[] = [{ geometry, matrix: new Matrix4() }];
  const at = (x: number, y = 0, turn = 0) => new Matrix4().makeRotationZ(turn).setPosition(x, y, 0);
  const touching = 20 - 2 * INSET;
  interface Inside {
    overlap(a: number, b: number, at: Matrix4[]): boolean;
    deeperThan(by: number, a: number, b: number, at: Matrix4[]): boolean;
  }
  const made = (): Inside => new Collisions([cube, cube], [0, 1], new Set(), [at(0), at(50)]) as unknown as Inside;
  // As it was asked before: every one of the twelve moves searched.
  const searched = (c: Inside, by: number, places: Matrix4[]) => {
    for (const m of places) {
      for (let k = 0; k < 3; k++) {
        for (const way of [1, -1]) {
          const d = new Vector3().setFromMatrixColumn(m, k).setLength(by * way);
          if (!c.overlap(0, 1, [places[0], new Matrix4().makeTranslation(d).multiply(places[1])])) return false;
        }
      }
    }
    return true;
  };

  it('is answered as a search of every move answers it', () => {
    let deeper = 0;
    let asked = 0;
    for (const turn of [0, 0.1, 0.5]) {
      for (const depth of [0.0005, 0.002, 0.05, 0.099, 0.101, 0.3, 2]) {
        for (const aside of [0, 3, 19]) {
          const places = [at(0), at(touching - depth, aside, turn)];
          const c = made();
          if (!c.overlap(0, 1, places)) continue;
          for (const by of [0.001, 0.1, 0.4]) {
            c.overlap(0, 1, places);
            const answer = c.deeperThan(by, 0, 1, places);
            expect(answer).toBe(searched(made(), by, places));
            asked++;
            if (answer) deeper++;
          }
        }
      }
    }
    expect(asked).toBeGreaterThan(50);
    expect(deeper).toBeGreaterThan(10);
    expect(deeper).toBeLessThan(asked);
  });

  it('is told by the triangles that cross, without a search, where they go on crossing', () => {
    const c = made();
    const places = [at(0), at(touching - 2, 3, 0.1)];
    expect(c.overlap(0, 1, places)).toBe(true);
    let searches = 0;
    const was = c.overlap.bind(c);
    c.overlap = (...args) => {
      searches++;
      return was(...args);
    };
    expect(c.deeperThan(0.001, 0, 1, places)).toBe(true);
    expect(searches).toBeLessThanOrEqual(2);
  });
});

// A lever (1) on a pin through the frame (0), along z, that may turn so far each way.
const lever = (stops: [number, number] | null): Mechanism => {
  const pin: Joint = { kind: 'revolute', bodyA: 0, bodyB: 1, from: new Vector3(0, 0, 3), to: new Vector3(0, 0, -3), stiff: false };
  if (stops) Object.assign(pin, { turnStops: stops, stopParts: [0, 1] });
  return {
    roles: ['structure', 'structure'],
    bodyOf: [0, 1],
    bodies: [0, 1].map((i) => ({ name: `body ${i}`, parts: [i] })),
    joints: [pin],
    connections: [],
    treads: [],
    gears: [],
    meshes: [],
    loose: [],
    couplings: [],
    loops: [],
    strings: [],
    screws: [],
    rests: [],
  };
};

describe('a turn that comes to an end of travel', () => {
  // The places asked about, one for each step solved.
  const turn = (stop: number, first = 0) => {
    const kin = new Kinematics(lever([-stop, stop]));
    if (first) expect(kin.turnJoint(0, first, () => kin.atLimit() === null)).toBeCloseTo(first, 9);
    const asked: number[] = [];
    const turned = kin.turnJoint(0, 0.1, () => {
      asked.push(kin.jointAngles[0]);
      return kin.atLimit() === null;
    });
    return { at: kin.jointAngles[0], turned, asked };
  };

  it('is told by the step refused where that end is, and goes there in one more', () => {
    for (const stop of [0.004, 0.012, 0.021, 0.03]) {
      const { at, asked } = turn(stop);
      expect(at).toBeLessThanOrEqual(stop + 1e-4);
      expect(at).toBeGreaterThan(stop - LEAST_TURN_STEP - 1e-9);
      expect(asked).toHaveLength(2);
    }
  });

  it('also once it is under way', () => {
    const { at, asked } = turn(0.25, 0.2);
    expect(at).toBeLessThanOrEqual(0.25 + 1e-4);
    expect(at).toBeGreaterThan(0.25 - LEAST_TURN_STEP - 1e-9);
    // Two steps on the working set, the second refused, the same two in full, and the one to the end.
    expect(asked).toHaveLength(5);
  });

  // The slide or lever stands right at its end: a turn begun there could hold it and find another way on (the 42115's
  // function 7, 5.7 degrees on by play).
  it('stands there when asked again, and turns back', () => {
    const kin = new Kinematics(lever([-0.012, 0.012]));
    const allowed = () => kin.atLimit() === null;
    const first = kin.turnJoint(0, 0.1, allowed);
    expect(first).toBeGreaterThan(0);
    let asked = 0;
    expect(kin.turnJoint(0, 0.1, () => (asked++, allowed()))).toBe(0);
    expect(asked).toBe(0);
    expect(kin.endReached).toBe(true);
    expect(kin.turnJoint(0, -first, allowed)).toBeCloseTo(-first, 9);
    expect(kin.turnJoint(0, 0.1, allowed)).toBeCloseTo(first, 9);
  });
});

describe("a turn's first step met by something", () => {
  it('is not taken again to be refused again', () => {
    const kin = new Kinematics(lever(null));
    const asked: number[] = [];
    kin.turnJoint(0, 0.1, () => {
      asked.push(Math.abs(kin.jointAngles[0]));
      return Math.abs(kin.jointAngles[0]) <= 0.012;
    });
    expect(asked.filter((a) => a > 0.03)).toHaveLength(1);
  });
});
