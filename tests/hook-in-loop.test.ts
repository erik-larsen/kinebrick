import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { PathPoint, PlacedPart, PlacedPath } from '../src/ldr.ts';
import type { Joint } from '../src/mechanism.ts';
import { findStrings } from '../src/inference/strings.ts';
import type { WorldCylinder } from '../src/inference/shared.ts';

// A string's circle that a body with no joint goes round hangs that body on the string there, as a
// hook block it is reeved through (decision 618; see blockAt in findStrings): a drum on the frame,
// the rope down round a block's pin hole and back up, tied to the frame.
const z = new Vector3(0, 0, 1);
const circle = (x: number, y: number, r: number): PathPoint => ({ circle: true, center: new Vector3(x, y, 0), axis: z.clone(), radius: r, turn: 1 });
const point = (x: number, y: number): PathPoint => ({ circle: false, center: new Vector3(x, y, 0), axis: z.clone(), radius: 0, turn: 1 });
const at = (x: number, y: number) => new Matrix4().makeTranslation(x, y, 0);
const parts: PlacedPart[] = [
  { name: 'frame.dat', color: 0, matrix: at(0, -40) },
  { name: 'drum.dat', color: 0, matrix: at(0, 0) },
  { name: 'block.dat', color: 0, matrix: at(40, 135) },
];
const roles = ['structure', 'structure', 'structure'];
const bodyOf = [0, 1, 2];
const drum: Joint = { kind: 'revolute', bodyA: 0, bodyB: 1, from: new Vector3(0, 0, -10), to: new Vector3(0, 0, 10), stiff: false };
// The block's pin hole along z, its axis 12 LDU off the circle's middle (radius 11).
const hole: WorldCylinder = { part: 2, gender: 'F', caps: 'none', start: new Vector3(40, 112, -10), dir: z.clone(), secs: [{ shape: 'R', radius: 6, length: 20 }] };
const path: PlacedPath = { looped: false, skin: 'ls60.dat', points: [circle(0, 0, 8), point(20, 60), circle(40, 100, 11), point(60, 60), point(80, -40)] };
const read = (joints: Joint[]) => findStrings(parts, roles, bodyOf, joints, [path], new Set(), [], [], [hole]);

describe('a hook block a string is reeved through', () => {
  it('hangs on the string at the circle round its pin, as its hook', () => {
    const [s] = read([drum]);
    expect(s.drum?.body).toBe(1);
    expect(s.pulleys.map((p) => [p.body, p.joint, p.point])).toEqual([[2, -1, 2]]);
    expect(s.hook).toEqual({ body: 2, pulley: 0 });
  });
  // The body on a joint of its own: a wheel the string goes round.
  const wheel: Joint = { kind: 'revolute', bodyA: 0, bodyB: 2, from: new Vector3(40, 112, -10), to: new Vector3(40, 112, 10), stiff: false };

  it('is not taken where the body turns on a joint (a pulley or a wheel is read so)', () => {
    // Tied to a boom, a body of its own: tied to the frame it would be no string at all (below).
    const tied = [...parts, { name: 'boom.dat', color: 0, matrix: at(80, -40) }];
    const [s] = findStrings(tied, [...roles, 'structure'], [...bodyOf, 3], [drum, wheel], [path], new Set(), [], [], [hole]);
    expect(s.end.body).toBe(3);
    expect(s.hook).toBeNull();
  });

  it('is no string where nothing hangs on it and it goes only to what its drum turns in (the 41999)', () => {
    expect(read([drum, wheel])).toEqual([]);
  });
});
