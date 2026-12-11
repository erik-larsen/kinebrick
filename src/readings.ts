// Mechanisms kept from the readings made after a catch shifts or a row's first step (decision 739's
// order of 2026-12-11): a shift reads the model afresh (main.ts's readAsBuilt, which calls infer),
// 0.5 to 0.9 s in one frame on the 42029's and 42094's gearboxes and the 8258's first steps, and
// a gearbox played turns its catches through the same few positions over and over. A reading made
// before is used again where everything it was read from is the same: each part's place, each
// chain's or rope's path, the friction pins freed and the parts asked to slide (the connection
// table, the parts' roles and what they touch as built are the model's own while it is loaded).

import type { Mechanism } from './mechanism.ts';
import type { PlacedPart, PlacedPath } from './ldr.ts';

// How many readings are kept, the newest: each a whole mechanism, a few megabytes on a big model.
export const KEPT_READINGS = 12;

// Places and paths are compared to this many decimals (LDU, and the matrices' turning parts): a
// ring shifted out and back is a hair off where it was (each shift moves the place it was read at
// last), never as much as this.
const DECIMALS = 4;

const SCALE = 10 ** DECIMALS;
const n = (x: number) => (Math.round(x * SCALE) || 0).toString(36);

// What a reading is made from, as a string that two readings share only if they are made from the
// same (see DECIMALS).
export function readingKey(placed: PlacedPart[], paths: PlacedPath[], freed: Set<number>, slid: Set<number>): string {
  const out: string[] = [];
  for (const p of placed) out.push(p.matrix.elements.map(n).join(','));
  for (const path of paths) for (const q of path.points) out.push(`${q.circle ? 'c' : 'p'}${[...q.center.toArray(), ...q.axis.toArray(), q.radius, q.turn].map(n).join(',')}`);
  out.push(`f${[...freed].sort((a, b) => a - b).join(',')}`, `s${[...slid].sort((a, b) => a - b).join(',')}`);
  return out.join(';');
}

// The readings kept, newest last, at most `limit`.
export class KeptReadings {
  private kept = new Map<string, Mechanism>();
  constructor(readonly limit = KEPT_READINGS) {}
  get size() {
    return this.kept.size;
  }
  // The mechanism read from what `key` names: the one kept, or `read()`'s, then kept.
  mechanism(key: string, read: () => Mechanism): Mechanism {
    const had = this.kept.get(key);
    if (had) {
      this.kept.delete(key);
      this.kept.set(key, had);
      return had;
    }
    const mech = read();
    this.kept.set(key, mech);
    while (this.kept.size > this.limit) this.kept.delete(this.kept.keys().next().value!);
    return mech;
  }
  has(key: string) {
    return this.kept.has(key);
  }
  clear() {
    this.kept.clear();
  }
}
