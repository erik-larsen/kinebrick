// Mechanisms kept from the readings made after a catch shifts or a row's first step (decision 739's
// order of 2026-12-11): a shift reads the model afresh (main.ts's readAsBuilt, which calls infer),
// 0.5 to 0.9 s in one frame on the 42029's and 42094's gearboxes and the 8258's first steps, and
// a gearbox played turns its catches through the same few positions over and over. A reading made
// before is used again where everything it was read from is the same: each part's place, each
// chain's or rope's path, the friction pins freed, the parts asked to slide and the kept pins it is
// given (the connection table, the parts' roles and what they touch as built are the model's own
// while it is loaded). Through a Reset too: see scripts/kept-through-reset.ts.

import { Vector3 } from 'three';
import type { Touching } from './collisions.ts';
import type { ConnectionTable } from './connections.ts';
import { inferMechanism, type Mechanism, type Pivots } from './mechanism.ts';
import type { PathPoint, PlacedPart, PlacedPath } from './ldr.ts';

// How many readings are kept, the newest: each a whole mechanism, a few megabytes on a big model. Room for those
// made ahead (ROWS_AHEAD and RINGS_AHEAD in main.ts) and as many of a play's own as before these were.
export const KEPT_READINGS = 24;

// Places and paths are compared to this many decimals (LDU, and the matrices' turning parts): a
// ring shifted out and back is a hair off where it was (each shift moves the place it was read at
// last), never as much as this.
const DECIMALS = 4;

const SCALE = 10 ** DECIMALS;
const n = (x: number) => (Math.round(x * SCALE) || 0).toString(36);

// What a reading is made from, as a string that two readings share only if they are made from the
// same (see DECIMALS).
export function readingKey(placed: PlacedPart[], paths: PlacedPath[], freed: Set<number>, slid: Set<number>, given: number[] | Pivots | null = null): string {
  const out: string[] = [];
  for (const p of placed) out.push(p.matrix.elements.map(n).join(','));
  for (const path of paths) for (const q of path.points) out.push(`${q.circle ? 'c' : 'p'}${[...q.center.toArray(), ...q.axis.toArray(), q.radius, q.turn, ...(q.along?.toArray() ?? [])].map(n).join(',')}`);
  out.push(`f${[...freed].sort((a, b) => a - b).join(',')}`, `s${[...slid].sort((a, b) => a - b).join(',')}`);
  if (given) out.push(`k${JSON.stringify(given)}`);
  return out.join(';');
}

// The readings kept, newest last, at most `limit`.
export class KeptReadings {
  private kept = new Map<string, Mechanism>();
  private first: { key: string; mech: Mechanism } | null = null;
  constructor(readonly limit = KEPT_READINGS) {}
  get size() {
    return this.kept.size;
  }
  // The model's first reading, made as it opened: the first Reset made it a second time, in the click's own frame, and the
  // page stood still for it (3.3 s on a slow machine, the 42083). Kept beside the others: none pushes it out, and clear()
  // leaves it. So it is never one with an asked slide (a model opened with one in its address): that is the one thing of a
  // mechanism that a push changes while it lasts (letGoOwnSlides in slide.ts), the reason why clear() is called at all.
  keepFirst(key: string, mech: Mechanism) {
    this.first = mech.joints.some((j) => j.asked) ? null : { key, mech };
  }
  // The mechanism read from what `key` names: the one kept, or `read()`'s, then kept.
  mechanism(key: string, read: () => Mechanism): Mechanism {
    const had = this.kept.get(key);
    if (had) {
      this.kept.delete(key);
      this.kept.set(key, had);
      return had;
    }
    if (this.first?.key === key) return this.first.mech;
    const mech = read();
    this.kept.set(key, mech);
    while (this.kept.size > this.limit) this.kept.delete(this.kept.keys().next().value!);
    return mech;
  }
  has(key: string) {
    return this.kept.has(key) || this.first?.key === key;
  }
  // A mechanism read elsewhere (see readAside), kept as if read here.
  keep(key: string, mech: Mechanism) {
    this.mechanism(key, () => mech);
  }
  clear() {
    this.kept.clear();
  }
}

// The friction pins that Play on each of the card's rows would free now, besides those free already
// (`free`), each lot once, in the rows' order: what to read ahead (see readRowsAhead in main.ts). Those
// that rows played before freed are in `free`: they hold again when another row plays, but the parts are
// read with them free all the same (see read in main.ts), so a row's reading differs with what was played.
// Not a row whose first steps slide or shift a part: the parts stand elsewhere by the time it frees its pins.
export function rowsToRead(rows: { shift?: number[]; first?: { place?: number; slide?: boolean }[] }[], free: ReadonlySet<number>): number[][] {
  const lots = new Map<string, number[]>();
  for (const row of rows) {
    if (row.first?.some((f) => f.slide || f.place !== undefined)) continue;
    const pins = (row.shift ?? []).filter((pin) => !free.has(pin)).sort((a, b) => a - b);
    if (pins.length) lots.set(pins.join(), pins);
  }
  return [...lots.values()];
}

// A reading made beside the page (pinWorker.ts), so that the page stays live: what a slip clutch's
// slip will need, read while the part turned by hand is still on its way to its end (see HandSlip in
// slip.ts; the 42054 took 2.5 s in one frame). The page sends what a reading is made from that its
// helper doesn't have, the helper reads, and the page takes the copy sent back for its own.

// What the page sends: plain data only.
export interface ReadingAsked {
  matrices: number[][]; // each part's place
  points: { center: number[]; axis: number[]; along?: number[] }[][]; // each path's points, which move (see movePaths)
  freed: number[];
  slid: number[];
  kept: number[] | Pivots | null; // the kept pins the page would read with, or the pins found as loaded
  built: string[] | null; // and the meshes as built (see findMeshes)
}

export function readingAsked(parts: PlacedPart[], paths: PlacedPath[], freed: Set<number>, slid: Set<number>, kept: number[] | Pivots | null, built: Set<string> | null = null): ReadingAsked {
  return {
    matrices: parts.map((p) => p.matrix.toArray()),
    points: paths.map((path) => path.points.map((q) => ({ center: q.center.toArray(), axis: q.axis.toArray(), ...(q.along ? { along: q.along.toArray() } : {}) }))),
    freed: [...freed],
    slid: [...slid],
    kept,
    built: built && [...built],
  };
}

// The model as the helper read it from the same file: its parts and paths in the page's order.
export interface ModelAside {
  parts: PlacedPart[];
  table: ConnectionTable;
  roles: Record<string, string>;
  paths: PlacedPath[];
}

// The reading asked for, with the paths it was made with (its loops and strings hold them, which the
// page's copy is tied to its own paths by), or null if it holds something a copy would lose.
export function readAside(asked: ReadingAsked, model: ModelAside, touching: Touching | null): { mech: Mechanism; paths: PlacedPath[] } | null {
  const paths = model.paths.map((path, i) => ({
    ...path,
    points: path.points.map((q, k): PathPoint => {
      const { center, axis, along } = asked.points[i][k];
      return { ...q, center: new Vector3().fromArray(center), axis: new Vector3().fromArray(axis), ...(along ? { along: new Vector3().fromArray(along) } : {}) };
    }),
  }));
  const parts = model.parts.map((p, i) => ({ ...p, matrix: p.matrix.clone().fromArray(asked.matrices[i]), ...(p.path ? { path: paths[model.paths.indexOf(p.path)] } : {}) }));
  const mech = inferMechanism(parts, model.table, model.roles, paths, new Set(asked.freed), false, asked.kept, new Set(asked.slid), touching, asked.built && new Set(asked.built));
  return copies(mech) ? { mech, paths } : null;
}

// Whether a structured clone keeps all of `x`: it is made of plain objects, lists, maps, sets and
// Vector3s only (a clone's Vector3 is a plain { x, y, z }, which readingBack makes one again).
export function copies(x: unknown, seen = new Set<unknown>()): boolean {
  if (typeof x === 'function' || typeof x === 'symbol') return false;
  if (!x || typeof x !== 'object' || seen.has(x)) return true;
  seen.add(x);
  if (x instanceof Vector3 || ArrayBuffer.isView(x)) return true;
  if (x instanceof Map) return [...x].every(([k, v]) => copies(k, seen) && copies(v, seen));
  if (x instanceof Set) return [...x].every((v) => copies(v, seen));
  if (!Array.isArray(x) && Object.getPrototypeOf(x) !== Object.prototype) return false;
  return Object.values(x).every((v) => copies(v, seen));
}

// The page's mechanism of the helper's answer (a copy of readAside's): its points Vector3s again, one
// for each that was one, and its paths, and their points, the page's own.
export function readingBack(answer: { mech: Mechanism; paths: PlacedPath[] }, paths: PlacedPath[]): Mechanism {
  const own = new Map<unknown, unknown>();
  answer.paths.forEach((path, i) => {
    own.set(path, paths[i]);
    path.points.forEach((q, k) => {
      own.set(q, paths[i].points[k]);
      own.set(q.center, paths[i].points[k].center);
      own.set(q.axis, paths[i].points[k].axis);
      if (q.along) own.set(q.along, paths[i].points[k].along);
    });
  });
  const back = (x: any): any => {
    if (!x || typeof x !== 'object' || ArrayBuffer.isView(x)) return x;
    const had = own.get(x);
    if (had !== undefined) return had;
    if (x instanceof Map || x instanceof Set) {
      const entries: any[] = [...x];
      own.set(x, x);
      x.clear();
      for (const e of entries) x instanceof Map ? x.set(back(e[0]), back(e[1])) : x.add(back(e));
      return x;
    }
    const keys = Object.keys(x);
    if (keys.length === 3 && typeof x.x === 'number' && typeof x.y === 'number' && typeof x.z === 'number') {
      const v = new Vector3(x.x, x.y, x.z);
      own.set(x, v);
      return v;
    }
    own.set(x, x);
    for (const k of keys) x[k] = back(x[k]);
    return x;
  };
  return back(answer.mech);
}
