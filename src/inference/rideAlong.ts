// Parts that move with what's nearest them: decorations, and loose parts riding along.

import { Vector3 } from 'three';
import { PlacedPart } from '../ldr.ts';
import type { Connection, ConnectionKind } from '../mechanism.ts';
import type { WorldCylinder } from './shared.ts';
import { LOAD_REACH } from './trains.ts';

// On a train layout (decision 555), what rides along rides with a train before the track: the
// rails' connection points count only where no other body's lies within LOAD_REACH of it (the gap a
// load may stand above a train, see loads). Out of that reach the nearest of all, as before, a rail
// among them. Before it, whatever stood nearer a rail than a train rode on the rail, and was held on
// the track as the train ran (the 10233's loco front, which fits nothing, lies 42 LDU from a rail;
// its loco's nearest point is 71 away, out of this reach, so it still does). Not a part of the
// track's own submodel (see trackSubmodels): a loose sleeper rides with its rails, not the train
// above it (the 7715's, 7730's, 7740's and 7745's).
export const RIDE_REACH = LOAD_REACH;

// How far a figure's part with no connection point under it stands below its origin: a case, placed by its handle.
const STANDS: Record<string, number> = { '4449-f1.dat': 29 };

// The submodels that hold a layout's rails ('' for the file's top level): the track's own.
export function trackSubmodels(parts: PlacedPart[], rails: (i: number) => boolean): Set<string> {
  return new Set(parts.flatMap((p, i) => (rails(i) ? [p.submodel ?? ''] : [])));
}

// The segments LSynth draws a hose or a string with, one by one.
const LSYNTH = /(^|[ /])ls\d+[a-z]?\.dat$/;

// Decoration: parts that are there for looks and connect to nothing in a way that matters,
// such as stickers and the old pneumatic hoses models use for exhausts and cables. Each moves
// with the part whose connection point (stud, hole, axle) is nearest to it. A hose of a model with a
// valve rides as `rides` says instead (see findAirLines): with its port's part, or, at -1, with the
// frame (see buildMechanism), not here.
export function decorations(parts: PlacedPart[], roles: string[], cyls: WorldCylinder[], connections: Connection[], rides: Map<number, number> = new Map(), rails: { part: number; from: Vector3 }[] = []): Connection[] {
  const isDecoration = (i: number) => roles[i] === 'decoration' || roles[i] === 'air hose' || roles[i] === 'path' || roles[i] === 'figure';
  // Not a train's wheels, which turn: a figure standing by the track beside them stays put.
  const anchors = cyls.filter((c) => !isDecoration(c.part) && roles[c.part] !== 'train wheel');
  const rail = (part: number) => roles[part] === 'rail';
  const ofTrack = trackSubmodels(parts, rail);
  const nearestTo = (at: Vector3, own: boolean) => {
    let nearest: WorldCylinder | null = null;
    let off: WorldCylinder | null = null;
    for (const c of anchors) {
      if (!nearest || c.start.distanceTo(at) < nearest.start.distanceTo(at)) nearest = c;
      if (!rail(c.part) && (!off || c.start.distanceTo(at) < off.start.distanceTo(at))) off = c;
    }
    // (A rail only where no other body is in reach: see RIDE_REACH.)
    return !own && nearest && rail(nearest.part) && off && off.start.distanceTo(at) <= RIDE_REACH ? off : nearest;
  };
  // On a train layout, a figure is fixed as one, to what its lowest piece (its feet) is nearest:
  // a figure standing on the track beside a train joins neither to the other. Its pieces are
  // those joined to each other, or in one submodel and within 40 LDU of each other (arms and
  // hands, posed by hand, may not sit in their sockets).
  const layout = roles.includes('rail');
  const lead = parts.map((_, i) => i);
  const find = (i: number): number => (lead[i] === i ? i : (lead[i] = find(lead[i])));
  if (layout) {
    for (const c of connections) if (roles[c.male] === 'figure' && roles[c.female] === 'figure') lead[find(c.male)] = find(c.female);
    const figures = parts.flatMap((p, i) => (roles[i] === 'figure' ? [i] : []));
    const at = (i: number) => new Vector3().setFromMatrixPosition(parts[i].matrix);
    for (const a of figures) for (const b of figures) if (a < b && parts[a].submodel === parts[b].submodel && at(a).distanceTo(at(b)) < 40) lead[find(a)] = find(b);
  }
  const lowest = new Map<number, number>();
  parts.forEach((p, i) => {
    if (!layout || roles[i] !== 'figure') return;
    const was = lowest.get(find(i));
    if (was === undefined || p.matrix.elements[13] > parts[was].matrix.elements[13]) lowest.set(find(i), i);
  });
  // A figure already joined to something (its feet on a cab floor's studs) is held by that, all
  // of it: its other pieces are fixed to the piece that is (legs on a seat take the hips on pins,
  // which join nothing, and the rest would stand as a loose group of its own).
  const held = new Map<number, number>();
  if (layout) for (const c of connections) if ((roles[c.male] === 'figure') !== (roles[c.female] === 'figure')) held.set(find(roles[c.male] === 'figure' ? c.male : c.female), roles[c.male] === 'figure' ? c.male : c.female);
  // A figure that nothing joins, its feet no higher than the rail heads, stands on the ground beside the
  // train: no floor of a train lies so low. It is fixed to the track, by the rail nearest it, not to
  // what is nearest its feet: the 10194's driver, 54 LDU from a pin of the locomotive's side rods, went
  // round with them, and the 4549's two were fixed to a wheel of its tractor. Its feet are its lowest connection point (the anti-studs under its legs).
  const onGround = new Map<number, number>();
  if (layout && rails.length) {
    const heads = Math.max(...rails.map((r) => r.from.y));
    const feet = new Map<number, number>();
    const stand = (i: number, y: number) => feet.set(find(i), Math.max(feet.get(find(i)) ?? -Infinity, y));
    parts.forEach((p, i) => roles[i] === 'figure' && stand(i, p.matrix.elements[13] + (STANDS[p.name.replace(/^.* - /, '')] ?? 0)));
    for (const c of cyls) if (roles[c.part] === 'figure') stand(c.part, c.start.y);
    for (const [group, y] of feet) {
      if (y < heads || held.has(group)) continue;
      const at = new Vector3().setFromMatrixPosition(parts[group].matrix);
      onGround.set(group, rails.reduce((a, b) => (b.from.distanceTo(at) < a.from.distanceTo(at) ? b : a)).part);
    }
  }
  const result: Connection[] = [];
  parts.forEach((p, i) => {
    const holder = roles[i] === 'figure' ? held.get(find(i)) : undefined;
    if (holder !== undefined && holder !== i) {
      const at = new Vector3().setFromMatrixPosition(p.matrix);
      result.push({ male: i, female: holder, kind: 'rigid', from: at, to: at.clone() });
    }
    if (!isDecoration(i) || holder !== undefined) return;
    const at = new Vector3().setFromMatrixPosition(p.matrix);
    const on = rides.get(i);
    if (on !== undefined) {
      if (on >= 0) result.push({ male: i, female: on, kind: 'rigid', from: at, to: at.clone() });
      return;
    }
    const ground = onGround.get(find(i));
    if (roles[i] === 'figure' && ground !== undefined) {
      result.push({ male: i, female: ground, kind: 'rigid', from: at, to: at.clone() });
      return;
    }
    const feet = lowest.get(find(i));
    const nearest = nearestTo(feet === undefined ? at : new Vector3().setFromMatrixPosition(parts[feet].matrix), ofTrack.has(p.submodel ?? ''));
    if (nearest) result.push({ male: i, female: nearest.part, kind: 'rigid', from: at, to: at.clone() });
  });
  return result;
}

// Step 5: parts outside the largest group of parts that are attached to each other.
// A group with a part whose carrier is known by data (PlacedPart.carrier, see carriers.ts) rides
// on that carrier, before anything below: nearness is no safe guide for a part that only lacks
// connection data (the 42074's mainsail rode on a piece at the masthead, not on its boom).
// Loose parts ride along with the part nearest to them: each group of loose parts attached to
// each other is fixed to the part whose connection point (stud, hole, axle) is nearest one of
// them, preferring a part of the same submodel (a bucket's plates ride with the bucket, not
// with a lever arm that happens to pass close by). They're still listed as loose, but the model can move: left where they were, they'd
// stand in the way of everything moving past them (an official bulldozer's bucket plates,
// which slot into grooves no connection data describes, stopped its tracks).
//
// A second model in the file (see secondModels) may ride on another, as a container stands on a
// trailer that is itself a second model (the 42078 Mack Anthem's; it rode with the tractor,
// 290 LDU away, the trailer under it being loose too). So the second models (`carried`) are
// welded outward from the parts that aren't loose: at each turn the one whose nearest anchor is
// the nearest of all is welded to it, and its parts become anchors for those after it. Each
// rides on what it stands on once that is itself carried, and no two ride on each other.
//
// Every other loose group, and every single loose part, rides as before, on the parts that
// aren't loose only, and after the second models, so it is never an anchor for one. A second
// model is a model in its own right that the file's author placed on or beside another, so what
// it stands on is known to be a thing that carries; a loose group inside one model is most often
// a reading gap, and what it should ride on is that gap's question. (Letting loose groups of
// more than one part ride on each other changed the bodies of 19 sets, and letting single loose
// parts do so too, 33, the 9391's frame among them: see the branch's history,
// claude/ride-on-loose df978eec and adc91b2f.)
//
// A group that touches, as built, parts that aren't loose (`touches`, each loose part's, see
// touchingFrom in collisions.ts) rides on one of those, the one whose connection point is nearest,
// or, if none of them has one, whose origin is (decision 259 of 2026-11-20: the 9397's battery
// box lid touches only the box, but rode on the steering shaft, whose axle passes 23 LDU from the
// lid's origin). That holds only where the parts it touches are all of one body (`bodyOf`, the
// bodies as the connections found before the welds make them): it rides with that body. A group
// that touches parts of several bodies, or none, rides as above (the 42084's carried model touched
// a gear of its hook arm's drive as well as the bed, and rode on the gear; the 42069's hoses lie
// between door and frame).
//
// Loose parts of one submodel that touch each other as built are one group too (24 December 2026):
// each else rode on what is nearest it alone, and one thing came apart as the model moved (the 42081's
// drone from its propellers, the 8855's pilot). `touches` names the loose parts a loose part touches too.
// But not a hose's or a string's segments (LSYNTH), which bend between the parts that hold them: the
// 9394's hoses, each half on one part, stopped its landing gear.
//
// On a train layout (`rails`, the track's rail parts), a rail is an anchor only where no other
// body's point lies within RIDE_REACH of the group (decision 555).
// And there (decision 586) a loose part never rides with a train wheel (`wheels`): a wheel turns,
// and what is loose doesn't turn with it, as the figures and the touches have it (the 112-2's
// battery box, standing on nothing it fits, rode with a wheel's studs and turned into the loco).
export function rideAlong(parts: PlacedPart[], cyls: WorldCylinder[], connections: Connection[], loose: number[], among?: Set<number>, carried: number[][] = [], touches: Map<number, number[]> | null = null, bodyOf: number[] | null = null, rails?: Set<number>, wheels?: Set<number>): Connection[] {
  if (loose.length === 0) return [];
  const isLoose = new Set(loose);
  const leader = new Map(loose.map((i) => [i, i]));
  const find = (i: number): number => {
    while (leader.get(i) !== i) i = leader.get(i)!;
    return i;
  };
  for (const c of connections) if (isLoose.has(c.male) && isLoose.has(c.female)) leader.set(find(c.male), find(c.female));
  const joined: Connection[] = [];
  for (const i of loose) {
    if (LSYNTH.test(parts[i].name)) continue;
    for (const j of touches?.get(i) ?? []) {
      if (!isLoose.has(j) || LSYNTH.test(parts[j].name) || parts[i].submodel === undefined || parts[i].submodel !== parts[j].submodel || find(i) === find(j)) continue;
      leader.set(find(i), find(j));
      const from = new Vector3().setFromMatrixPosition(parts[i].matrix);
      joined.push({ male: i, female: j, kind: 'rigid', from, to: from.clone() });
    }
  }
  const groups = new Map<number, number[]>();
  for (const i of loose) groups.set(find(i), [...(groups.get(find(i)) ?? []), i]);
  const at = new Map(loose.map((i) => [i, new Vector3().setFromMatrixPosition(parts[i].matrix)]));
  // A group with a part whose carrier is known (see carriers.ts: the 42074's mainsail, by its boom)
  // rides on that carrier, wherever it is and whatever the group touches.
  const byCarrier: Connection[] = [];
  for (const [g, members] of groups) {
    const i = members.find((m) => parts[m].carrier !== undefined && !isLoose.has(parts[m].carrier!));
    if (i === undefined) continue;
    byCarrier.push({ male: i, female: parts[i].carrier!, kind: 'rigid', from: at.get(i)!.clone(), to: at.get(i)!.clone() });
    groups.delete(g);
  }
  // Each remaining group's nearest anchor so far; only the parts given (`among`), if any, are
  // anchors at first: scenery rides with a train track's rails.
  type Best = { part: number; anchor: number; distance: number; raw: number };
  const best = new Map<number, Best>();
  // The best that isn't a rail, on a layout (see rails).
  const bestOff = new Map<number, Best>();
  const ofTrack = rails ? trackSubmodels(parts, (i) => rails.has(i)) : new Set<string>();
  const chosen = (g: number) => {
    const b = best.get(g);
    const o = bestOff.get(g);
    const own = groups.get(g)?.some((i) => ofTrack.has(parts[i].submodel ?? '')) ?? false;
    return !own && b && rails?.has(b.anchor) && o && o.raw <= RIDE_REACH ? o : b;
  };
  // Each group's parts that aren't loose it touches, if any and all of one body: it rides on one of them alone.
  const touchedOf = new Map<number, Set<number>>();
  if (touches) {
    for (const [g, members] of groups) {
      const touched = new Set(members.flatMap((i) => (touches.get(i) ?? []).filter((p) => !isLoose.has(p) && (!among || among.has(p)))));
      if (touched.size && (!bodyOf || new Set([...touched].map((p) => bodyOf[p])).size === 1)) touchedOf.set(g, touched);
    }
  }
  // A point an anchor offers: a connection point's start, or (`own`) the origin of a touched part
  // that has none, offered only to the groups that touch it.
  type Point = { part: number; start: Vector3; own?: boolean };
  // `ofAnotherModel`: the anchors are another second model's parts, which count as another
  // submodel's even where they are a copy of the same one: two containers of one design are two
  // things (the 42062 Container Yard's, the one standing apart rode on the one held in the
  // spreader, as a part "of its own submodel").
  const offer = (anchorCyls: Point[], ofAnotherModel = false) => {
    for (const [g, members] of groups) {
      const touched = touchedOf.get(g);
      for (const i of members) {
        for (const c of anchorCyls) {
          if (touched ? !touched.has(c.part) : c.own) continue;
          // Another submodel's part counts as much further away.
          const raw = c.start.distanceTo(at.get(i)!);
          const distance = raw + (!ofAnotherModel && parts[c.part].submodel === parts[i].submodel ? 0 : 1e6);
          const b = best.get(g);
          if (!b || distance < b.distance) best.set(g, { part: i, anchor: c.part, distance, raw });
          const o = bestOff.get(g);
          if (rails && !rails.has(c.part) && (!o || distance < o.distance)) bestOff.set(g, { part: i, anchor: c.part, distance, raw });
        }
      }
    }
  };
  const cylsOf = new Map<number, WorldCylinder[]>();
  for (const c of cyls) if (isLoose.has(c.part)) cylsOf.set(c.part, [...(cylsOf.get(c.part) ?? []), c]);
  const withPoints = new Set(cyls.map((c) => c.part));
  const ownPoints = [...new Set([...touchedOf.values()].flatMap((t) => [...t]))].filter((p) => !withPoints.has(p)).map((p) => ({ part: p, start: new Vector3().setFromMatrixPosition(parts[p].matrix), own: true }));
  offer([...cyls.filter((c) => !isLoose.has(c.part) && (!among || among.has(c.part)) && !wheels?.has(c.part)), ...ownPoints]);
  // The other groups' nearest anchor is fixed now: they ride on the parts that aren't loose.
  const ofSecondModel = new Set(carried.flat());
  const singles = [...groups].filter(([, members]) => !members.some((i) => ofSecondModel.has(i))).map(([g]) => g);
  const fixed = new Map(singles.flatMap((g) => (best.has(g) ? [[g, chosen(g)!] as const] : [])));
  for (const g of singles) groups.delete(g);
  const welds: Connection[] = [];
  const weld = ({ part, anchor }: Best) => welds.push({ male: part, female: anchor, kind: 'rigid' as ConnectionKind, from: at.get(part)!.clone(), to: at.get(part)!.clone() });
  while (groups.size) {
    let next: number | null = null;
    for (const g of best.keys()) if (groups.has(g) && (next === null || chosen(g)!.distance < chosen(next)!.distance)) next = g;
    if (next === null) break; // no anchor at all
    const members = groups.get(next)!;
    weld(chosen(next)!);
    groups.delete(next);
    best.delete(next);
    bestOff.delete(next);
    // Its parts are anchors now for the groups still loose.
    offer(members.flatMap((i) => cylsOf.get(i) ?? []), true);
  }
  for (const b of fixed.values()) weld(b);
  if (bodyOf) for (const w of welds) holdByItsMainBody(w, loose.filter((i) => find(i) === find(w.male)), parts, bodyOf);
  return [...joined, ...byCarrier, ...welds];
}

// A group that nothing joins to the main model is held to what it stands on by its largest body, not
// by whichever part lies nearest: that part may be a wheel, a gear or a track's link of the group,
// which then stood fast while the group itself hung on it (the 42060's excavator, held to its trailer
// by a link of its track). A part that is a body by itself keeps the hold: the group turns on it, as
// the 42084's container does on the roller pin in its hook, and the 42078's trailer on its coupling's
// beam. `group` is found by the connections alone, whatever submodels the file has.
function holdByItsMainBody(weld: Connection, group: number[], parts: PlacedPart[], bodyOf: number[]): void {
  const size = new Map<number, number>();
  for (const i of group) size.set(bodyOf[i], (size.get(bodyOf[i]) ?? 0) + 1);
  const own = size.get(bodyOf[weld.male])!;
  const largest = Math.max(...size.values());
  if (own === 1 || own === largest) return;
  const at = (i: number) => new Vector3().setFromMatrixPosition(parts[i].matrix);
  const anchor = at(weld.female);
  let nearest = -1;
  for (const i of group) {
    if (size.get(bodyOf[i]) !== largest) continue;
    if (nearest < 0 || at(i).distanceTo(anchor) < at(nearest).distanceTo(anchor)) nearest = i;
  }
  weld.male = nearest;
  weld.from = at(nearest);
  weld.to = at(nearest);
}

// The submodels that are a figure's own: what a figure holds or stands with (a porter's hand
// truck and suitcase, in the figure's own submodel, one that's mostly figure parts) is posed by
// hand, as the figure is, so it isn't loose.
export function figureSubmodels(parts: PlacedPart[], roles: string[]): Set<string> {
  const bySubmodel = new Map<string, { parts: number; figure: number }>();
  parts.forEach((p, i) => {
    if (!p.submodel) return;
    const n = bySubmodel.get(p.submodel) ?? { parts: 0, figure: 0 };
    n.parts++;
    if (roles[i] === 'figure') n.figure++;
    bySubmodel.set(p.submodel, n);
  });
  return new Set([...bySubmodel].filter(([, n]) => n.figure * 2 >= n.parts).map(([sub]) => sub));
}
