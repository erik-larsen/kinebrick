// Tubes (decision 476): under a plate, a tile or a brick two or more studs wide, a round tube
// stands in the middle of each four anti-studs, and a stud (or a half pin's end) set there, half a
// stud off the grid, holds in it. The shadow library gives the parts their anti-studs but not their
// tubes, so a part on a stud in a tube was read loose (the 42094's tile 26603, the 42056's 87079).
//
// So each part gets a tube point at the middle of every square of four of its own anti-studs,
// a stud apart, in the anti-stud's own shape, wherever it has no female point there already (the
// 2 x 2 plate's middle hole, say). By the anti-studs' own square, at any depth: plates, tiles and
// bricks alike. A tube point is a pivot (section V, as a door's is, decision 446): a stud or a pin's
// end alone in one turns, stiffly (see fits.ts); two of one part's studs in
// another's tubes, on two axes, hold it.

import type { Cylinder, Vec3 } from '../connections.ts';

// A stud's pitch, in LDU: how far apart two anti-studs of a square are.
const PITCH = 20;

// By the list of the part's own points, not its name: another model's table may have other points under that name.
const known = new WeakMap<Cylinder[], Cylinder[]>();

// A part's own connection points with its tube points added (see the file's head).
export function withTubes(own: Cylinder[]): Cylinder[] {
  const kept = known.get(own);
  if (kept) return kept;
  // Its anti-studs: female, closed at one end, one round section of a stud's radius, along an axis
  // of the part (as every anti-stud of the library is).
  const anti = own.filter((c) => c.gender === 'F' && c.caps === 'one' && c.secs.length === 1 && c.secs[0].shape === 'R' && Math.abs(c.secs[0].radius - 6) < 0.01 && c.dir.filter((x) => Math.abs(x) > 0.99).length === 1);
  const key = (p: number[]) => p.map((x) => Math.round(x * 10)).join(',');
  const female = new Set(own.filter((c) => c.gender === 'F').map((c) => key(c.start)));
  const added: Cylinder[] = [];
  const seen = new Set<string>();
  // The anti-studs of one direction and one depth, in the plane across that direction.
  const sets = new Map<string, Cylinder[]>();
  for (const c of anti) {
    const group = `${key(c.dir)}/${c.secs[0].length}`;
    sets.set(group, [...(sets.get(group) ?? []), c]);
  }
  for (const group of sets.values()) {
    const axis = group[0].dir.findIndex((x) => Math.abs(x) > 0.99);
    const [u, v] = [0, 1, 2].filter((k) => k !== axis);
    const at = new Set(group.map((c) => key(c.start)));
    const step = (p: Vec3, du: number, dv: number): Vec3 => [0, 1, 2].map((k) => p[k] + (k === u ? du : k === v ? dv : 0)) as Vec3;
    for (const c of group) {
      if (![step(c.start, PITCH, 0), step(c.start, 0, PITCH), step(c.start, PITCH, PITCH)].every((p) => at.has(key(p)))) continue;
      const middle = step(c.start, PITCH / 2, PITCH / 2);
      if (female.has(key(middle)) || seen.has(key(middle))) continue;
      seen.add(key(middle));
      added.push({ ...c, start: middle, secs: [{ ...c.secs[0], shape: 'V', tube: true }] });
    }
  }
  const all = added.length ? [...own, ...added] : own;
  known.set(own, all);
  return all;
}
