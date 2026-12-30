// A loose group that clasps a beam on all four sides slides along it, and a beam that hangs on ball
// joints, and on hinges that stand upright on it, slides along the track it lies in.

import { Vector3 } from 'three';
import type { Connection } from '../mechanism.ts';
import { groupIntoBodies } from './bodies.ts';
import { ANGLE_TOLERANCE, findLooseParts, type WorldCylinder } from './shared.ts';
import { anchorsOf } from './trains.ts';

// Beams are 20 LDU square, and their middle lines 20 apart where they lie face to face.
const BESIDE = 20;
const BESIDE_TOLERANCE = 1.5;

interface Rail {
  part: number;
  start: Vector3;
  dir: Vector3;
  length: number;
}

// A group of parts joined to nothing, whose beams lie face to face against straight beams of one
// other body on all four sides, can only slide along them: the 42076 Hovercraft's crane carriage on
// its gantry, a forklift's fork carriage on its mast (the 42079 and the 8416), and the 42068 Airport
// Rescue Vehicle's tool tray, pushed into its body from the side: the only four in the 187 set
// models. Held on three sides, a group may be lifted out, and stays loose (the 42069's tray).
// A straight beam's body is the square section along its length that its data gives it; bent and
// other beams have none, but every beam has a block of 20 LDU round each of its holes.
// The slide ends where a side has no block of the group left on it: past there nothing holds it.
// Friction holds it where it is till something slides it (see Joint.springHeld), unless a string
// tied at both ends says where it stands (see letGoOnStrings): the 8416's fork carriage.
// `bodies` gives each part's body by the connections so far; asked only if something may clasp.
export function onBeams(roles: string[], cyls: WorldCylinder[], connections: Connection[], bodies: () => number[]): Connection[] {
  const count = roles.length;
  const loose = new Set(findLooseParts(count, connections, anchorsOf(roles)));
  if (!loose.size) return [];
  const length = (c: WorldCylinder) => c.secs.reduce((sum, s) => sum + s.length, 0);
  const rails: Rail[] = cyls
    .filter((c) => c.gender === 'M' && !loose.has(c.part) && c.secs.length === 1 && c.secs[0].shape === 'S' && Math.abs(c.secs[0].radius - BESIDE / 2) < 0.1)
    .map((c) => ({ part: c.part, start: c.start, dir: c.dir, length: length(c) }));
  if (!rails.length) return [];

  // The loose groups, and the blocks of each.
  const leader = Array.from({ length: count }, (_, i) => i);
  const find = (i: number): number => {
    while (leader[i] !== i) i = leader[i];
    return i;
  };
  for (const c of connections) leader[find(c.male)] = find(c.female);
  const groups = new Map<number, { part: number; at: Vector3 }[]>();
  for (const c of cyls) {
    if (c.gender !== 'F' || !loose.has(c.part) || Math.abs(length(c) - BESIDE) > BESIDE_TOLERANCE) continue;
    const group = find(c.part);
    groups.set(group, [...(groups.get(group) ?? []), { part: c.part, at: c.start.clone().addScaledVector(c.dir, length(c) / 2) }]);
  }

  let bodyOf: number[] | null = null;
  const found: Connection[] = [];
  for (const blocks of groups.values()) {
    if (blocks.length < 4) continue;
    // The rails a block of the group lies against, by their body and the way they run.
    const tracks: { body: number; rails: Rail[] }[] = [];
    for (const rail of rails) {
      if (!blocks.some((b) => sideOf(b.at, rail) !== null)) continue;
      bodyOf ??= bodies();
      const track = tracks.find((t) => t.body === bodyOf![rail.part] && t.rails[0].dir.clone().cross(rail.dir).length() < ANGLE_TOLERANCE);
      if (track) track.rails.push(rail);
      else tracks.push({ body: bodyOf[rail.part], rails: [rail] });
    }
    for (const { rails: track } of tracks) {
      const { start, dir } = track[0];
      // For each side of the rails the group's blocks lie on: how far each may go along the rail it
      // is on, or comes to, from where it is.
      const sides: { way: Vector3; reach: [number, number][] }[] = [];
      for (const rail of track) {
        for (const b of blocks) {
          const way = across(b.at, rail);
          if (way === null) continue;
          const side = sides.find((s) => s.way.dot(way) > 0.99) ?? sides[sides.push({ way, reach: [] }) - 1];
          const at = b.at.clone().sub(start).dot(dir);
          const ends = [rail.start, rail.start.clone().addScaledVector(rail.dir, rail.length)].map((e) => e.clone().sub(start).dot(dir) - at);
          side.reach.push([Math.min(...ends), Math.max(...ends)]);
        }
      }
      // Four sides: two ways, and the opposite of each.
      const held = sides.map((s) => ({ way: s.way, travel: travelOf(s.reach) })).filter((s) => s.travel !== null);
      const opposite = (a: { way: Vector3 }) => held.some((b) => b.way.dot(a.way) < -0.99);
      if (held.length !== 4 || !held.every(opposite)) continue;
      const least = Math.max(...held.map((s) => s.travel![0]));
      const most = Math.min(...held.map((s) => s.travel![1]));
      const block = blocks.find((b) => sideOf(b.at, track[0]) !== null)!;
      found.push({ male: block.part, female: track[0].part, kind: 'slide', springHeld: true, from: start.clone(), to: start.clone().add(dir), extents: { male: [0, 0], female: [least, most], overlap: 0 } });
      break;
    }
  }
  return found;
}

// A beam joined to the model by ball joints, that lies in a straight track of blocks: on two or
// more, and between two or more on one side of it and two or more on the other. It can only slide along
// the track, which its ball joints don't say: they let it tip and swing. The 42105 Catamaran's steering
// crossbar hangs on its two link rods, lies on two blocks of the deck, and runs between two round
// collars in front of it and two behind. A block is 20 LDU of a part round a hole, as for a beam
// clasped (see onBeams). One that turns on its own hole's line alone (a collar loose on its pin)
// belongs to the track of what it turns on. Nothing holds the beam down but its weight, so the side it
// lies on must be the one below it. Two blocks on a side keep it straight where they are a stud or
// more apart (BESIDE); then one block between them on the other side is enough.
// Hinges that stand upright on it say no more than ball joints do: they let it swing. The 8272
// Snowmobile's steering arm, a bent beam, hangs on its two link rods and is hinged to the link that
// draws it, and runs between two plates in front of it and the end of a beam behind.
// A hinge can also do the work of the side below: it keeps the beam from leaving the track along its own
// line. So where every hinge stands square to the track, blocks on the two opposite sides square to the
// hinge are enough. The 42124 Off-Road Buggy's steering beam runs between a fixed beam over it and one
// under it, and hangs on its two link rods and on the pin of the motor's arm, which runs front to back.
// A beam read as guided goes straight; the real one may also rise in the gap drawn over it, which the rule
// does not read (the 42124's has 2 LDU).
export function beamsInTracks(count: number, roles: string[], cyls: WorldCylinder[], connections: Connection[]): Connection[] {
  const body = groupIntoBodies(count, roles, connections);
  // What joins each body to the others.
  const joins = new Map<number, Connection[]>();
  for (const c of connections) {
    if (body[c.male] === body[c.female]) continue;
    for (const b of [body[c.male], body[c.female]]) joins.set(b, [...(joins.get(b) ?? []), c]);
  }
  const hung = new Set([...joins].filter(([, own]) => own.some((c) => c.kind === 'ball') && own.every((c) => c.kind === 'ball' || c.kind === 'revolute')).map(([b]) => b));
  if (!hung.size) return [];
  const length = (c: WorldCylinder) => c.secs.reduce((sum, s) => sum + s.length, 0);
  // The body whose track a block belongs to.
  const trackOf = (c: WorldCylinder): number => {
    const own = joins.get(body[c.part]) ?? [];
    const others = new Set(own.map((j) => (body[j.male] === body[c.part] ? body[j.female] : body[j.male])));
    const onItsLine = (p: Vector3) => p.clone().sub(c.start).cross(c.dir).length() < BESIDE_TOLERANCE;
    if (others.size !== 1 || !own.every((j) => j.kind === 'revolute' && onItsLine(j.from) && onItsLine(j.to))) return body[c.part];
    return [...others][0];
  };
  // The beams of those bodies: straight ones by their section, a bent one's legs by their holes.
  const rails: Rail[] = [];
  for (const c of cyls) {
    if (!hung.has(body[c.part])) continue;
    if (c.gender === 'M' && c.secs.length === 1 && c.secs[0].shape === 'S' && Math.abs(c.secs[0].radius - BESIDE / 2) < 0.1) rails.push({ part: c.part, start: c.start, dir: c.dir, length: length(c) });
  }
  const straight = new Set(rails.map((r) => r.part));
  for (const part of new Set(cyls.filter((c) => hung.has(body[c.part]) && !straight.has(c.part)).map((c) => c.part))) rails.push(...legsOf(part, cyls.filter((c) => c.part === part && c.gender === 'F' && Math.abs(length(c) - BESIDE) <= BESIDE_TOLERANCE), length));
  const found: Connection[] = [];
  for (const rail of rails) {
    const mine = body[rail.part];
    if (found.some((c) => body[c.male] === mine)) continue;
    // For each body with a block against the beam: the sides its blocks lie on, and where along the beam.
    const tracks = new Map<number, { part: number; sides: { way: Vector3; at: number[] }[] }>();
    for (const c of cyls) {
      if (c.gender !== 'F' || body[c.part] === mine) continue;
      // A thin beam lies against it with its flat side: its hole is half as long, and starts at the face.
      const thin = Math.abs(length(c) - BESIDE / 2) <= BESIDE_TOLERANCE;
      if (!thin && Math.abs(length(c) - BESIDE) > BESIDE_TOLERANCE) continue;
      const middle = c.start.clone().addScaledVector(c.dir, length(c) / 2);
      const way = thin ? sideOf(middle, rail, (BESIDE * 3) / 4) : sideOf(middle, rail);
      if (thin && way !== null && way.clone().cross(c.dir).length() > ANGLE_TOLERANCE) continue;
      if (way === null) continue;
      const on = trackOf(c);
      const track = tracks.get(on) ?? { part: c.part, sides: [] };
      tracks.set(on, track);
      if (body[c.part] === on) track.part = c.part;
      const side = track.sides.find((s) => s.way.dot(way) > 0.99) ?? track.sides[track.sides.push({ way, at: [] }) - 1];
      side.at.push(middle.sub(rail.start).dot(rail.dir));
    }
    for (const [on, { part, sides }] of tracks) {
      if (body[part] !== on) continue;
      const keepsStraight = (s: { at: number[] }) => Math.max(...s.at) - Math.min(...s.at) >= BESIDE - BESIDE_TOLERANCE;
      // One side with two blocks, and the opposite one with a block between them.
      const between = (at: number, s: { at: number[] }) => at > Math.min(...s.at) - BESIDE_TOLERANCE && at < Math.max(...s.at) + BESIDE_TOLERANCE;
      const straightened = (pair: typeof sides) => pair.length === 2 && pair[0].way.dot(pair[1].way) < -0.99 && pair.some((s) => keepsStraight(s) && pair.some((o) => o !== s && o.at.some((at) => between(at, s))));
      const hinges = joins.get(mine)!.filter((j) => j.kind !== 'ball').map((j) => new Vector3().subVectors(j.to, j.from).normalize());
      // Between two opposite sides the beam can still leave them the third way (`up`), unless it lies on
      // blocks that way (`bottom`) or a hinge stands that way. No hinge may stand another way.
      const heldBy = (up: Vector3, bottom: typeof sides): typeof sides | null => {
        const pair = sides.filter((s) => Math.abs(s.way.dot(up)) < ANGLE_TOLERANCE);
        return straightened(pair) && hinges.every((h) => Math.abs(h.dot(up)) > 1 - ANGLE_TOLERANCE) ? [...bottom, ...pair] : null;
      };
      const below = sides.find((s) => s.way.y > 0.9 && keepsStraight(s)); // LDraw's y points down
      const held = (below && heldBy(below.way, [below])) ?? (hinges.length && Math.abs(hinges[0].dot(rail.dir)) < ANGLE_TOLERANCE ? heldBy(hinges[0], []) : null);
      if (!held) continue;
      const travel = held.map((s) => travelOf(s.at.map((at): [number, number] => [at - rail.length, at])));
      const least = Math.max(...travel.map((r) => r![0]));
      const most = Math.min(...travel.map((r) => r![1]));
      found.push({ male: rail.part, female: part, kind: 'slide', from: rail.start.clone(), to: rail.start.clone().add(rail.dir), extents: { male: [0, 0], female: [least, most], overlap: 0 } });
      break;
    }
  }
  return found;
}

// The straight legs of a bent beam: each row of three or more of its holes side by side, a stud apart.
function legsOf(part: number, holes: WorldCylinder[], length: (c: WorldCylinder) => number): Rail[] {
  const at = holes.map((c) => c.start.clone().addScaledVector(c.dir, length(c) / 2));
  const legs: Rail[] = [];
  for (let i = 0; i < at.length; i++) {
    for (let k = 0; k < at.length; k++) {
      const dir = at[k].clone().sub(at[i]);
      if (Math.abs(dir.length() - BESIDE) > 0.1 || Math.abs(dir.dot(holes[i].dir)) > 0.1) continue;
      dir.normalize();
      const next = (from: Vector3, way: number) => at.find((p) => p.distanceTo(from.clone().addScaledVector(dir, way * BESIDE)) < 0.1);
      if (next(at[i], -1)) continue; // not the first of its row
      let last = at[k];
      let count = 2;
      for (let n = next(last, 1); n; n = next(last, 1)) [last, count] = [n, count + 1];
      if (count < 3 || legs.some((l) => l.dir.dot(dir) < -0.99 && l.start.distanceTo(last.clone().addScaledVector(dir, BESIDE / 2)) < 0.1)) continue; // or the same row from its other end
      legs.push({ part, start: at[i].clone().addScaledVector(dir, -BESIDE / 2), dir, length: count * BESIDE });
    }
  }
  return legs;
}

// The way from a rail's middle line to a block, a unit vector, if the block lies against one of its
// faces, or would further along; else null. `apart` is how far apart their middles then are.
function across(at: Vector3, rail: Rail, apart = BESIDE): Vector3 | null {
  const off = at.clone().sub(rail.start);
  off.addScaledVector(rail.dir, -off.dot(rail.dir));
  return Math.abs(off.length() - apart) <= BESIDE_TOLERANCE ? off.normalize() : null;
}

// The same, only if the block lies on the rail where it is.
function sideOf(at: Vector3, rail: Rail, apart = BESIDE): Vector3 | null {
  const along = at.clone().sub(rail.start).dot(rail.dir);
  return along >= 0 && along <= rail.length ? across(at, rail, apart) : null;
}

// How far a side holds, both ways from where it is built (0): through the stretches that meet;
// null if it doesn't hold there.
function travelOf(reach: [number, number][]): [number, number] | null {
  const now = reach.filter(([lo, hi]) => lo <= 0 && hi >= 0);
  if (!now.length) return null;
  const travel: [number, number] = [Math.min(...now.map((r) => r[0])), Math.max(...now.map((r) => r[1]))];
  for (let grew = true; grew; ) {
    grew = false;
    for (const [lo, hi] of reach) {
      if (lo > travel[1] || hi < travel[0] || (lo >= travel[0] && hi <= travel[1])) continue;
      travel[0] = Math.min(travel[0], lo);
      travel[1] = Math.max(travel[1], hi);
      grew = true;
    }
  }
  return travel;
}
