// Things that stand in the model's way (Erik, 25 December 2026: "name the wall"). A detached assembly
// that stands on the ground stays where it was built, and nothing tests it against the model (his word
// of 12 December, see stays-put.ts): the truck passes through its ramp. A set's list may name one that
// does stop the model, in its `obstacles`: today only the 42082 Rough Terrain Crane's wall frames. What
// that does is in collisions.ts (Collisions.obstacles).

import type { Matrix4 } from 'three';
import type { PlacedPart } from './ldr.ts';

// One such thing, as a set's list has it: its parts, each by its number and name as everywhere in the
// lists ("p3910 64782"), and a note that says where the booklet shows it.
export type Obstacle = { parts: string[]; note: string };

// The parts of a model that stand in its way, each with where it was built. `parts` are the model's as
// loaded. Null if a part named isn't the model's (another file of the same name, opened by hand).
export function obstacleParts(obstacles: Obstacle[], parts: Pick<PlacedPart, 'name' | 'matrix'>[]): Map<number, Matrix4> | null {
  const out = new Map<number, Matrix4>();
  for (const ref of obstacles.flatMap((o) => o.parts)) {
    const [, number, name] = /^p(\d+) (\S+)$/.exec(ref) ?? [];
    const part = parts[Number(number)];
    if (!part || part.name.replace(/\.dat$/i, '') !== name) return null;
    out.set(Number(number), part.matrix.clone());
  }
  return out;
}
