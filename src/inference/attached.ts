// What a build of the mechanism (see buildMechanism in mechanism.ts) works out before the parts are
// grouped into bodies, kept so that a build of the same model with more racks guided (see racksToGuide)
// starts from it: the two differ, up to there, by the guides alone.

import { Vector3 } from 'three';
import type { Connection } from '../mechanism.ts';
import { hungOnSliders } from './guides.ts';
import { guidedRacks } from './racks.ts';
import { findLooseParts, type WorldCylinder } from './shared.ts';

// The connections as they were at two places of a build (see buildMechanism), for one that may come after.
export interface BeforeGuides {
  before: Connection[]; // found before the racks were guided
  guides: Connection[]; // the racks' guides
  after: Connection[]; // found from there on, before hungOnSliders was asked
  hung: Connection[]; // what hungOnSliders found
}

// A copy of `value` and of all it holds, but for what `shared` holds, which stays the same object. What
// is held twice is copied once, as rules look a connection up by the object. Only what is written out
// plainly (lists, maps, sets, records, points) is copied; anything else is shared.
export function copyOf<T>(value: T, shared: Iterable<object> = []): T {
  const made = new Map<object, unknown>([...shared].map((x) => [x, x]));
  const copy = (x: unknown): unknown => {
    if (typeof x !== 'object' || x === null) return x;
    const had = made.get(x);
    if (had !== undefined) return had;
    if (x instanceof Vector3) {
      const point = x.clone();
      made.set(x, point);
      return point;
    }
    if (Array.isArray(x)) {
      const list: unknown[] = [];
      made.set(x, list);
      for (const y of x) list.push(copy(y));
      return list;
    }
    if (x instanceof Map) {
      const map = new Map<unknown, unknown>();
      made.set(x, map);
      for (const [k, y] of x) map.set(copy(k), copy(y));
      return map;
    }
    if (x instanceof Set) {
      const set = new Set<unknown>();
      made.set(x, set);
      for (const y of x) set.add(copy(y));
      return set;
    }
    if (Object.getPrototypeOf(x) !== Object.prototype) return x;
    const record: Record<string, unknown> = {};
    made.set(x, record);
    for (const [k, y] of Object.entries(x)) record[k] = copy(y);
    return record;
  };
  return copy(value) as T;
}

// The guides, in their order, of a build with the racks `guide` guided and `onGear` left on their gears,
// started from the build before it (`had`), whose own guides are among them; null where more than the guides may differ, and the build is made
// afresh:
// - a rack guided before is not now, or a part of a new guide was loose: what is loose is what the rules
//   after the guides look for, and so is what a loose part rides on;
// - a rack and the part it slides on are joined already: looseFits joins only parts that aren't;
// - a group hangs on a slider otherwise with the new guides (see hungOnSliders), the one rule there that
//   looks for slides.
export function guidesNow(had: BeforeGuides, count: number, frameRoles: string[], cyls: WorldCylinder[], guide: Set<number>, onGear: Set<number>): Connection[] | null {
  const all = guidedRacks(count, cyls, had.before, guide, onGear);
  const now = new Set(all.map((c) => c.male));
  if (had.guides.some((c) => !now.has(c.male))) return null;
  const before = new Set(had.guides.map((c) => c.male));
  const more = all.filter((c) => !before.has(c.male));
  const loose = new Set(findLooseParts(count, had.before));
  if (more.some((c) => loose.has(c.male) || loose.has(c.female))) return null;
  const joined = new Set([...had.before, ...had.after].map((c) => `${c.male},${c.female}`));
  if (more.some((c) => joined.has(`${c.male},${c.female}`))) return null;
  const hung = hungOnSliders(count, frameRoles, cyls, [...had.before, ...all, ...had.after]);
  return JSON.stringify(hung) === JSON.stringify(had.hung) ? all : null;
}
