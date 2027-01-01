// Where the viewer draws the links of a chain or track (see Loop in mechanism.ts). A file of its own, as the reading of the
// mechanism uses paths.ts.

import type { Matrix4 } from 'three';
import type { ConnectionTable } from './connections.ts';
import { findConnections } from './inference/fits.ts';
import { stepsFromFrame } from './inference/loops.ts';
import { worldCylinders } from './inference/shared.ts';
import type { PlacedPart } from './ldr.ts';
import { libraryName, type Mechanism } from './mechanism.ts';
import { loopLinks } from './paths.ts';

// Where a loop's links are drawn: `body` carries them, each at its place in `at(travel)`. `starts`: where each part was as the
// mechanism was read. Where they can't run round (no wheel was found for the loop, or its circles make no path), they stand
// still together, and `why` says so. Left each on the body it was read with, those on a wheel turned with it and the
// rest stood still: the 42055's belt of 66 links came up to 134 LDU apart (found 31 December 2026).
export function linksOf(mech: Mechanism, loop: number, starts: Matrix4[]): { body: number; at: (travel: number) => Matrix4[]; why: string | null } {
  const { path, wheels, links, hooks } = mech.loops[loop];
  const built = links.map((i) => starts[i].clone());
  let why = 'no wheel was found for it';
  if (wheels.length) {
    try {
      return { body: wheels[0].mount, at: loopLinks(path, built, !!hooks?.length), why: null };
    } catch (err) {
      why = (err as Error).message;
    }
  }
  // With no wheel known, on the body nearest the frame of those its links were read with.
  const steps = stepsFromFrame(mech.joints);
  const far = (b: number) => steps[b] ?? Infinity;
  const body = wheels[0]?.mount ?? links.map((i) => mech.bodyOf[i]).reduce((best, b) => (far(b) < far(best) ? b : best));
  return { body, at: () => built, why };
}

// How far beside its link's holes (LDU) a part may stand and still ride on it. Of the 42055's 11 beams on its belt, three stand
// 1.6, 2.4 and 3.2 beside them in the model file, where a pin in its hole stands within 1. The next link's holes are 16 or more away.
const BESIDE = 4;

// The parts that ride on each link, by link: what is joined to that link and to nothing else (the 42055's belt carries a beam
// on two pins on every sixth link, the 42069's four tracks a rubber pad on every second). The reading of the mechanism leaves the links' own holes and pins out, so to it
// such a part is loose, and it was drawn on whatever was nearest: the belt ran on and left its beams behind (found 1 January 2027).
// `loose`: the parts joined to nothing else, by that reading.
export function ridersOf(parts: PlacedPart[], loops: { links: number[] }[], loose: number[], table: ConnectionTable): Map<number, number[]> {
  const links = new Set(loops.flatMap((loop) => loop.links));
  const riders = new Map<number, number[]>();
  const free = new Set(loose.filter((i) => !links.has(i) && !parts[i].removed));
  if (!links.size || !free.size) return riders;
  // By the library's names, as the reading has them: the 42069's file brings its links and pads under names of its own.
  const named = parts.map((p) => ({ ...p, name: libraryName(p.name, table) }));
  const cyls = worldCylinders(named, table).filter((c) => links.has(c.part) || free.has(c.part));
  const joined = findConnections(cyls, true, new Set());
  // The loose parts joined to each other, each under one of them.
  const leader = new Map([...free].map((i) => [i, i]));
  const find = (i: number): number => {
    while (leader.get(i) !== i) i = leader.get(i)!;
    return i;
  };
  for (const c of joined) if (free.has(c.male) && free.has(c.female)) leader.set(find(c.male), find(c.female));
  // The links each such group is joined to.
  const on = new Map<number, Set<number>>([...free].filter((i) => find(i) === i).map((i) => [i, new Set()]));
  const note = (connections: typeof joined, groups: (group: number) => boolean) => {
    for (const c of connections) {
      const [link, part] = links.has(c.male) ? [c.male, c.female] : [c.female, c.male];
      if (links.has(link) && free.has(part) && groups(find(part))) on.get(find(part))!.add(link);
    }
  };
  note(joined, () => true);
  // One joined to no link may stand just beside its holes.
  const none = new Set([...on].flatMap(([group, its]) => (its.size ? [] : [group])));
  if (none.size) note(findConnections(cyls.filter((c) => links.has(c.part) || none.has(find(c.part))), true, new Set(), BESIDE), (group) => none.has(group));
  for (const i of free) {
    const [link, other] = on.get(find(i))!;
    if (link !== undefined && other === undefined) riders.set(link, [...(riders.get(link) ?? []), i]);
  }
  return riders;
}
