// The joins made by hand (see joins.ts), as connections and as gear meshes.
import { Vector3 } from 'three';
import type { PlacedPart } from '../ldr.ts';
import type { Connection, Gear, Mesh } from '../mechanism.ts';

// The slides and fixed joins, for parts the reading has not joined to each other itself.
export function joinedByHand(parts: PlacedPart[], connections: Connection[]): Connection[] {
  const made: Connection[] = [];
  parts.forEach((part, male) => {
    for (const join of part.joins ?? []) {
      if (join.kind === 'mesh') continue;
      const female = join.to;
      if (connections.some((c) => (c.male === male && c.female === female) || (c.male === female && c.female === male))) continue;
      const from = new Vector3().setFromMatrixPosition(part.matrix);
      const along = new Vector3(...(join.along ?? [0, 1, 0]));
      made.push({ male, female, kind: join.kind === 'slide' ? 'slide' : 'rigid', from, to: from.clone().add(along) });
    }
  });
  return made;
}

// Marks each gear with the gear it is said to mesh with (Gear.meets), where both have the teeth the
// join says. findMeshes makes the mesh, wherever the gears then are.
export function markMeshes(parts: PlacedPart[], gears: Gear[]): void {
  parts.forEach((part, a) => {
    for (const join of part.joins ?? []) {
      if (join.kind !== 'mesh') continue;
      const first = gears.find((g) => g.part === a && g.teeth === join.teeth![0]);
      const second = gears.findIndex((g) => g.part === join.to && g.teeth === join.teeth![1]);
      if (first && second >= 0) first.meets = { gear: second, kind: join.as! };
    }
  });
}

// The meshes so marked that `found` doesn't have.
export function meshesByHand(gears: Gear[], found: Mesh[]): Mesh[] {
  return gears.flatMap((g, a) => {
    const b = g.meets?.gear;
    if (b === undefined || g.body === gears[b].body || found.some((m) => (m.gearA === a && m.gearB === b) || (m.gearA === b && m.gearB === a))) return [];
    return [{ gearA: a, gearB: b, kind: g.meets!.kind }];
  });
}
