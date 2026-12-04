import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { airCylinders, springPumps } from '../src/inference/airCylinders.ts';
import type { Connection } from '../src/mechanism.ts';
import type { PlacedPart } from '../src/ldr.ts';

// A part of `name` at (x, y, 0), turned by `m` (none: as the library draws it).
const part = (name: string, x: number, y: number, m = new Matrix4()): PlacedPart => ({ name, color: 0, matrix: new Matrix4().makeTranslation(x, y, 0).multiply(m) });

describe('a pneumatic piston slides in its cylinder (decision 512)', () => {
  it('reads a 2793c03 and the 2796c01 on its axis as a slide as far as the stroke, from where it is built', () => {
    // The library's shortcuts place the piston at y -120 retracted and -188 extended: built at -150,
    // it may go 30 in and 38 out, out being the cylinder's -y.
    const parts = [part('2793c03.dat', 0, 0), part('2796c01.dat', 0, -150)];
    const connections: Connection[] = [{ male: 1, female: 0, kind: 'revolute', from: new Vector3(), to: new Vector3(0, 1, 0) }];
    const pairs = airCylinders(parts, connections);
    expect(pairs).toHaveLength(1);
    expect(pairs[0]).toMatchObject({ cylinder: 0, piston: 1, stroke: [-30, 38] });
    expect(pairs[0].axis.y).toBeCloseTo(-1);
    // Whatever their shapes joined them by gives way to the slide.
    expect(connections).toHaveLength(1);
    expect(connections[0]).toMatchObject({ male: 1, female: 0, kind: 'slide', extents: { male: [0, 0], female: [-30, 38] } });
  });

  it('keeps the stroke where the cylinder is turned, and lets a piston built at an end go only the other way', () => {
    // Turned a quarter about x: its -y is +z or -z in the model; the piston built fully extended.
    const turn = new Matrix4().makeRotationX(Math.PI / 2);
    const out = new Vector3(0, -1, 0).applyMatrix4(turn);
    const parts = [part('47224.dat', 0, 0, turn), { ...part('2796.dat', 0, 0), matrix: new Matrix4().makeTranslation(out.x * 188, out.y * 188, out.z * 188).multiply(turn) }];
    const pairs = airCylinders(parts, []);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].stroke[0]).toBeCloseTo(-68);
    expect(pairs[0].stroke[1]).toBeCloseTo(0);
    expect(pairs[0].axis.distanceTo(out)).toBeLessThan(1e-9);
  });

  it('takes the built place as the end for a piston built past its stroke, and says how far past it is', () => {
    // Built 2 LDU past the extended end (y -190 where the stroke ends at -188): it may go 70 in, and
    // out no further than where it is built (decision 514, as a linear actuator's piston).
    const pairs = airCylinders([part('2793c03.dat', 0, 0), part('2796c01.dat', 0, -190)], []);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].stroke[0]).toBeCloseTo(-70);
    expect(pairs[0].stroke[1]).toBeCloseTo(0);
    expect(pairs[0].past).toBeCloseTo(2);
  });

  it('takes no piston off the axis or beyond the stroke by more than the reach, nor one of another kind', () => {
    const parts = [part('2793c03.dat', 0, 0), part('2796c01.dat', 5, -150), part('2796c01.dat', 0, -200), part('2944c01.dat', 0, -150)];
    expect(airCylinders(parts, [])).toHaveLength(0);
  });

  it('gives each piston to one cylinder, the nearest, and each cylinder one piston', () => {
    // Two cylinders side by side in line, the second's piston also within reach of the first's axis
    // end: each takes its own.
    const parts = [part('2947a.dat', 0, 0), part('2944c01.dat', 0, -90), part('2947a.dat', 0, -230), part('2944c01.dat', 0, -320)];
    const pairs = airCylinders(parts, []);
    expect(pairs.map((p) => [p.cylinder, p.piston]).sort()).toEqual([[0, 1], [2, 3]]);
  });

  it("fixes a cylinder's cap (2795) built at its place to the cylinder, in place of its fits with the cylinder and the piston", () => {
    // 47224c01-f1 read as its pieces (the 8285's p51): 47224, its cap at y -106, the piston at -120.
    const parts = [part('47224.dat', 0, 0), part('2795.dat', 0, -106), part('2796c01.dat', 0, -120)];
    const connections: Connection[] = [
      { male: 2, female: 1, kind: 'revolute', from: new Vector3(0, -106, 0), to: new Vector3(0, -107, 0) },
      { male: 1, female: 0, kind: 'stud', from: new Vector3(0, -106, 0), to: new Vector3(0, -106, 0) },
    ];
    expect(airCylinders(parts, connections).map((p) => [p.cylinder, p.piston, p.past ?? 0])).toEqual([[0, 2, 0]]);
    expect(connections.map((c) => [c.male, c.female, c.kind]).sort()).toEqual([[1, 0, 'rigid'], [2, 0, 'slide']]);
  });

  it('leaves a cap that is not at its place on a cylinder as it is', () => {
    const parts = [part('47224.dat', 0, 0), part('2795.dat', 0, -130)];
    const connections: Connection[] = [];
    airCylinders(parts, connections);
    expect(connections).toEqual([]);
  });

  it("reads a one-port cylinder's pieces with a spring on the rod as a pump (the 8851's p583), and without one as a cylinder", () => {
    // The 8851's stacks: 4701 at 0, 127 at -82, 128 at -91, 337 at -188; the pump's 108 spring at -173.
    const stack = (x: number, spring: boolean) => [part('4701.dat', x, 0), part('127.dat', x, -82), part('128.dat', x, -91), part('337.dat', x, -150), ...(spring ? [part('108.dat', x, -173)] : [])];
    const parts = [...stack(0, true), ...stack(100, false)];
    expect([...springPumps(parts)]).toEqual([0]);
    // A spring off the axis, or a shock absorber's spring with no 4701 under it, makes no pump.
    expect([...springPumps([part('4701.dat', 0, 0), part('108.dat', 10, -173)])]).toEqual([]);
  });
});
