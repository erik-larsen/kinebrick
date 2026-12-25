// More than one model in a file: a set's second vehicle (the 42055's mine truck beside its
// excavator), or a user's file with several models in it. Each stands on its own, with a frame
// of its own, rather than riding along with the first.

import { Vector3 } from 'three';
import { PlacedPart } from '../ldr.ts';
import type { Connection } from '../mechanism.ts';
import { groupIntoBodies } from './bodies.ts';
import { rigidGroups, type WorldCylinder } from './shared.ts';

// How many parts a second model has at least, and how much of it lies under one submodel of its
// own, in a file that has submodels.
const MODEL_PARTS = 20;
const UNDER_ONE = 0.9;
// How near a part of one group comes to a part of another, origin to origin, for the two to
// touch: a stud's width and a little.
const TOUCHING = 30;
// How far above the main model's lowest part a second model's lowest part may be and still stand
// on the ground beside it, in LDU: two bricks, since part origins sit at different heights in a
// part (the 42055's mine truck's lowest origin, a wheel's axle, is 27 above the excavator's; the
// 42076's truck on the hovercraft's deck is 115 above).
const ON_THE_GROUND = 48;
// A near miss between two connection points, a male and a female: how far off each other's axis
// (2 LDU, as far as a loose part may be from its pin and still fit: the 42024's skip, whose rim's
// pins lie 3.76 off two holes it only rests beside, isn't one) and how far apart along it (a stud) a joint the reading didn't make can lie.
const MISS_OFF_AXIS = 2;
const MISS_ALONG = 20;

// What the groups of parts not attached to the largest group are:
// - `models`: second models, each standing on its own. A group is one if it has
//   1. in a file with submodels, 90% or more of its parts under one submodel of its own: the
//      outermost submodel each part is in that isn't the main model's (the 42055's
//      minetruck.ldr); a flat file has no such test,
//   2. 20 parts or more,
//   3. a joint (a held one too, see apartWhenFreed) or a tyre of its own: something of its own that moves, so a heap of loose bricks
//      (the 42055's randombricks.ldr) or a load with no joints stays loose,
//   4. no part touching the main model: it stands apart,
//   5. its feet on the ground: its lowest part no more than two bricks above the main model's, and
//   6. a wheel of its own (a rim or a tyre): a vehicle.
// - `accessories`: groups that meet 1 to 5 but have no tyre: a thing that stands apart, not a
//   vehicle (the 42082's house, a building of panel walls). They ride along, loose, as today.
// - `carried`: groups that meet 1 to 3, whose submodel the main file places itself (so a flat file
//   has none), but touch the main model, or stand off the ground: a model
//   carried on it (the 42060's excavator on its trailer, the 42076's truck on its deck), or hitched
//   to it by a connection the reading misses (the 42078's semitrailer). Each stays welded to the
//   main model where it rests, as loose parts are, but isn't loose: its own functions are judged on
//   what they do.
// What meets none of these (under 20 parts, or nothing of its own that moves: a container, a heap
// of bricks) is a load, loose, riding along.
// A group with a figure's parts in it is a figure's, never a model or a load (see figureSubmodels).
// `tyres`: the parts of a wheel, by their data: a rim's or a tyre's half of a tyre's seat.
export function secondModels(parts: PlacedPart[], roles: string[], connections: Connection[], loose: number[], figures: Set<string>, tyres: Set<number>, cyls: WorldCylinder[] = []): { models: number[][]; carried: number[][]; accessories: number[][]; missedJoints: { parts: number[]; pair: [number, number] }[] } {
  const isLoose = new Set(loose);
  const leader = Array.from({ length: parts.length }, (_, i) => i);
  const find = (i: number): number => (leader[i] === i ? i : (leader[i] = find(leader[i])));
  for (const c of connections) if (isLoose.has(c.male) && isLoose.has(c.female)) leader[find(c.male)] = find(c.female);
  const groups = new Map<number, number[]>();
  for (const i of loose) groups.set(find(i), [...(groups.get(find(i)) ?? []), i]);
  const rigid = rigidGroups(parts.length, connections);
  // A fit held as built (a friction pin, a bar in a clip) is still a joint, which a hand frees
  // (decision 491: the 42106's fire circle, its flames held in their clips, is a thing of its own
  // that moves, not a load): where its two parts would be two bodies with every held fit turning.
  // Not where a second fit on another axis locks them (the 42076's container, beams on two 3L
  // friction pins each). Worked out only where a group has a held fit.
  let freedBodies: number[] | null = null;
  const apartWhenFreed = (c: Connection) => {
    freedBodies ??= groupIntoBodies(parts.length, roles, connections.map((k) => (k.held ? { ...k, kind: 'revolute' as const } : k)));
    return freedBodies[c.male] !== freedBodies[c.female];
  };
  const hasSubmodels = parts.some((p) => p.within !== undefined);
  const main = parts.flatMap((_, i) => (isLoose.has(i) ? [] : [i]));
  // The submodels that are the main model's: those with at least half their parts (with their
  // submodels') in the main group. Not every one with a part of it: a second model's tracks lying
  // on a trailer's bed (the 42060's excavator) join a few of its links to it.
  const inSubmodel = new Map<string, number>();
  const ofMain = new Map<string, number>();
  parts.forEach((p, i) => {
    for (const s of p.within ?? []) {
      inSubmodel.set(s, (inSubmodel.get(s) ?? 0) + 1);
      if (!isLoose.has(i)) ofMain.set(s, (ofMain.get(s) ?? 0) + 1);
    }
  });
  const mainSubmodels = new Set([...inSubmodel].filter(([s, n]) => 2 * (ofMain.get(s) ?? 0) >= n).map(([s]) => s));
  // The outermost submodel a part is in that isn't the main model's, or '' if none.
  const ownSubmodel = (i: number) => (parts[i].within ?? []).find((s) => !mainSubmodels.has(s)) ?? '';
  const at = (i: number) => new Vector3().setFromMatrixPosition(parts[i].matrix);
  const mainAt = main.map(at);
  const isMain = new Set(main);
  const known = new Set(cyls.map((c) => c.part));
  // LDraw's y points down: the lowest part has the greatest y.
  const mainLowest = Math.max(...mainAt.map((p) => p.y));
  const models: number[][] = [];
  const carried: number[][] = [];
  const missedJoints: { parts: number[]; pair: [number, number] }[] = [];
  const accessories: number[][] = [];
  for (const group of groups.values()) {
    if (group.length < MODEL_PARTS) continue;
    if (group.some((i) => figures.has(parts[i].submodel ?? ''))) continue;
    const inGroup = new Set(group);
    const tyre = group.some((i) => tyres.has(i));
    const within = (c: Connection) => inGroup.has(c.male) && inGroup.has(c.female);
    const moves = tyre || connections.some((c) => (c.kind === 'revolute' || c.kind === 'slide' || c.kind === 'ball') && within(c) && rigid[c.male] !== rigid[c.female]) || connections.some((c) => c.held && within(c) && apartWhenFreed(c));
    if (!moves) continue;
    // Whether its own submodel is one the main file places itself: a model of its own (the 42060's
    // excavator.ldr), not a part of the main model's that is loose for some other reason (the
    // 42079's fork carriage, inside the forklift's submodels).
    let placedByMain = false;
    if (hasSubmodels) {
      const bySubmodel = new Map<string, number>();
      for (const i of group) bySubmodel.set(ownSubmodel(i), (bySubmodel.get(ownSubmodel(i)) ?? 0) + 1);
      const [own, n] = [...bySubmodel].reduce((a, b) => (b[1] > a[1] ? b : a));
      if (own === '' || n < UNDER_ONE * group.length) continue;
      placedByMain = group.some((i) => parts[i].within?.[0] === own);
    }
    const touches = group.some((i) => {
      const p = at(i);
      return mainAt.some((q) => q.distanceTo(p) <= TOUCHING);
    });
    const onTheGround = Math.max(...group.map((i) => at(i).y)) >= mainLowest - ON_THE_GROUND;
    if (touches || !onTheGround) {
      if (!placedByMain) continue;
      // Carried only if it rests on the main model: no joint the reading missed between them (a
      // limb that lost its joint is not a carried model), and no part touching the main model that
      // the data knows nothing of (where a missed joint couldn't be seen).
      const missed = nearMiss(group, isMain, cyls);
      if (missed) {
        missedJoints.push({ parts: group, pair: missed });
        continue;
      }
      // (A path's links, a track's or a hose's, are read with their path, not by connection points.)
      if (group.some((i) => !known.has(i) && !parts[i].path && mainAt.some((q) => q.distanceTo(at(i)) <= TOUCHING))) continue;
      carried.push(group);
    }
    else if (tyre) models.push(group);
    else accessories.push(group);
  }
  return { models, carried, accessories, missedJoints };
}

// A male and a female connection point, one of the group's and one of the main model's, that lie
// as a joint would and aren't joined: parallel, the one's line within MISS_OFF_AXIS of the other's
// start, and their extents along it no more than MISS_ALONG apart. The first found, or null.
function nearMiss(group: number[], isMain: Set<number>, cyls: WorldCylinder[]): [number, number] | null {
  const mine = new Set(group);
  const ours = cyls.filter((c) => mine.has(c.part));
  const theirs = cyls.filter((c) => isMain.has(c.part));
  const length = (c: WorldCylinder) => c.secs.reduce((sum, s) => sum + s.length, 0);
  const cross = new Vector3();
  for (const a of ours) {
    for (const b of theirs) {
      if (a.gender === b.gender || cross.crossVectors(a.dir, b.dir).length() > 0.05) continue;
      // That could fit: a section of the one of the other's radius (a pin's and its hole's), not a
      // beam's square body by a pin's end.
      if (!a.secs.some((s) => b.secs.some((r) => s.shape !== 'S' && r.shape !== 'S' && Math.abs(s.radius - r.radius) < 0.5))) continue;
      const offset = new Vector3().subVectors(b.start, a.start);
      const along = offset.dot(a.dir);
      if (offset.addScaledVector(a.dir, -along).length() > MISS_OFF_AXIS) continue;
      const [a0, a1] = [0, length(a)];
      const sign = Math.sign(b.dir.dot(a.dir));
      const [b0, b1] = [along, along + sign * length(b)].sort((x, y) => x - y);
      const gap = Math.max(b0 - a1, a0 - b1, 0);
      if (gap <= MISS_ALONG) return [a.part, b.part];
    }
  }
  return null;
}
