// An arm's end caught between two walls, which it pushes one way or the other.

import { Vector3 } from 'three';
import { Kinematics, nullSpace } from '../kinematics.ts';
import type { PlacedPart } from '../ldr.ts';
import type { Caught, Joint, Mechanism } from '../mechanism.ts';
import { ANGLE_TOLERANCE, AXIS_TOLERANCE, type WorldCylinder } from './shared.ts';

// How far the middle of a wall's round hole is from the arm's end, across the wall: a stud (a
// beam reaches half a stud round its holes, and so does the arm's end), with the play such a gap has.
const NEAREST = 16;
const FURTHEST = 24;
// How far a beam reaches round its holes.
const HALF_BEAM = 10;
// How far along a wall the arm's end must have come as built: a beam in the next layer, face to face with
// it, is no wall.
const LEAST_BESIDE = 4;
// Two walls stand opposite each other within this (the cosine of the angle between the ways to them).
const OPPOSITE = -0.97;

// How far from square to the way across the walls an arm's end may lie (the cosine of the angle), so that
// it stands beside the walls and does not point at one.
const ASKEW = 0.35;

const lengthOf = (c: WorldCylinder) => c.secs.reduce((sum, s) => sum + s.length, 0);

// The places where an arm's end may be caught: the end of a beam, a pin or an axle, with a beam's
// round hole of one other body beside it on two opposite sides. The steering arm of the 8256
// Go-Kart's column, whose end stands between two ends of the tie rod: no pin joins them, and the arm
// pushes the rod by one wall or the other.
//
// The two walls are two parts, of one submodel: a part's own two sides are a hole or a fork, which
// the connections read, and a wall that came with another submodel is a load, not the mechanism (the
// 42062's container, in a grab whose claw stands beside it). The arm turns on a joint of its own (a
// drive shaft that passes between a wheel's two suspension arms, as in the 8466, has only its
// couplings). Neither body is the frame or loose, no joint joins the two, and they don't turn on one
// line of the same body (two parts of the 42113's nose, on one axle). Whether a place is needed is
// for caughtArms, which asks the solver.
//
// Or the walls are of two bodies that both have a joint with one and the same other, not the frame: the
// 42062's truck, whose steering arm lies between two levers of the tie rod. caughtArms asks whether the
// two go alike. There the arm may be a beam that lies between them all along, so its hole need not be the
// last.
export function mayBeCaught(parts: PlacedPart[], cyls: WorldCylinder[], bodyOf: number[], joints: Joint[], loose: number[]): Caught[] {
  const isLoose = new Set(loose);
  const ends = cyls.filter((c) => bodyOf[c.part] !== 0 && !isLoose.has(c.part) && lengthOf(c) >= 5 && c.secs.every((s) => s.radius >= 5 && s.radius <= 9));
  const holes = ends.filter((c) => c.gender === 'F' && lengthOf(c) >= 8);
  // A hole with others of its part's either side of it is not a beam's end.
  const ofPart = new Map<number, WorldCylinder[]>();
  for (const h of holes) ofPart.set(h.part, [...(ofPart.get(h.part) ?? []), h]);
  const inARow = (end: WorldCylinder) => {
    const beside = (ofPart.get(end.part) ?? []).map((h) => middleOf(h).sub(middleOf(end))).filter((to) => to.length() > 1 && to.length() < FURTHEST);
    return end.gender === 'F' && beside.some((a) => beside.some((b) => a.dot(b) < OPPOSITE * a.length() * b.length()));
  };
  // The holes by the cell of a grid they stand in, so that each end looks only at those near it.
  const CELL = 40;
  const cellOf = (v: Vector3) => [v.x, v.y, v.z].map((x) => Math.floor(x / CELL));
  const grid = new Map<string, WorldCylinder[]>();
  for (const h of holes) {
    const key = cellOf(middleOf(h)).join();
    grid.set(key, [...(grid.get(key) ?? []), h]);
  }
  const jointsAt = new Map<number, Joint[]>();
  for (const j of joints) for (const b of new Set([j.bodyA, j.bodyB])) jointsAt.set(b, [...(jointsAt.get(b) ?? []), j]);
  const jointsOf = (body: number) => jointsAt.get(body) ?? [];
  const joinedTo = (body: number) => jointsOf(body).map((j) => (j.bodyA === body ? j.bodyB : j.bodyA));
  const onOneRod = (a: number, b: number) => joinedTo(a).some((c) => c !== 0 && c !== b && joinedTo(b).includes(c));
  // The body a wall is of. One that does nothing but turn on its own hole's line, a bush on a pin, pushes
  // the same however it is turned: it is a wall of what it turns in.
  const wallOf = new Map(holes.map((h) => {
    const body = bodyOf[h.part];
    const [only, ...more] = jointsOf(body);
    if (!only || more.length || only.kind !== 'revolute') return [h, body];
    const off = middleOf(h).sub(only.from);
    const line = only.to.clone().sub(only.from).normalize();
    const turns = line.clone().cross(h.dir).length() < ANGLE_TOLERANCE && off.addScaledVector(line, -off.dot(line)).length() < AXIS_TOLERANCE;
    return [h, turns ? joinedTo(body)[0] : body];
  }));
  // The submodel each hole's part came with, as text.
  const cameWith = new Map(holes.map((h) => [h, String(parts[h.part].within ?? '')]));
  const found: Caught[] = [];
  for (const end of ends) {
    const last = !inARow(end);
    const arm = bodyOf[end.part];
    const near = new Set<WorldCylinder>();
    for (let t = 0; t <= lengthOf(end) + CELL; t += CELL) {
      const [x, y, z] = cellOf(end.start.clone().addScaledVector(end.dir, Math.min(t, lengthOf(end))));
      for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) for (const k of [-1, 0, 1]) for (const h of grid.get([x + i, y + j, z + k].join()) ?? []) near.add(h);
    }
    const others = [...near].flatMap((h) => {
      const body = wallOf.get(h)!;
      return bodyOf[h.part] !== arm && body !== arm && body !== 0 && inReach(end, h) ? [{ h, body, within: cameWith.get(h) }] : [];
    });
    // The pair of walls the end stands most squarely between, for each body or two.
    const best = new Map<string, { place: Caught; off: number }>();
    for (const { h: one, body, within } of others) {
      for (const { h: other, body: second, within: withOther } of others) {
        if (one.part >= other.part || (body === second && !last) || within !== withOther) continue;
        const rods: Caught['rods'] = [body, second];
        const at = between(end, one, other);
        // The way from the arm's point to each hole's line, square to the hole.
        const [toOne, toOther] = [one, other].map((h) => {
          const to = middleOf(h).sub(at);
          return to.addScaledVector(h.dir, -to.dot(h.dir));
        });
        if ([toOne, toOther].some((to) => to.length() < NEAREST || to.length() > FURTHEST || Math.abs(to.dot(end.dir)) > ASKEW * to.length())) continue;
        if (toOne.dot(toOther) > OPPOSITE * toOne.length() * toOther.length()) continue;
        const across = toOne.clone().sub(toOther).normalize();
        const ends = wallEnds(at, across, [one, other], ofPart, end);
        if (roomOf(ends) < LEAST_BESIDE || (rods[0] !== rods[1] && !onOneRod(...rods))) continue;
        const off = Math.abs(middleOf(one).add(middleOf(other)).multiplyScalar(0.5).sub(at).dot(one.dir));
        if (off < (best.get(String(rods))?.off ?? Infinity)) best.set(String(rods), { off, place: { arm, rods, parts: [end.part], walls: [one.part, other.part], at, across, ends } });
      }
    }
    for (const { place } of best.values()) {
      const ofArm = jointsOf(arm);
      if (!ofArm.some((j) => j.kind === 'revolute')) continue;
      if (place.rods.some((rod) => joinedTo(arm).includes(rod) || onOneLine(arm, rod, ofArm, jointsOf(rod)))) continue;
      // One tie for an arm and a rod, where the arm has the most room along the walls: two would keep the
      // arm from turning against the rod. A sleeve that turns on the arm's pin, between the same walls, goes
      // with the body that has the pin (the 42064's round beam ends on the pins of its steering arms).
      const same = found.find((f) => String(f.rods) === String(place.rods) && (f.arm === arm || (f.at.distanceTo(place.at) < HALF_BEAM && ofArm.some((j) => j.bodyA === f.arm || j.bodyB === f.arm))));
      if (!same) {
        found.push(place);
        continue;
      }
      const both = String(same.walls) === String(place.walls) ? [...new Set([...same.parts, end.part])] : null;
      const better = same.arm === arm ? roomOf(place.ends) > roomOf(same.ends) + 1e-6 : jointsOf(same.arm).length === 1;
      if (better) Object.assign(same, place);
      if (both) same.parts = both;
    }
  }
  return found;
}

// The point of an arm's end that stands between two walls: where its line crosses the plane of the two
// holes' lines, or, where it runs along that plane, nearest to the middle between them; within its length.
function between(end: WorldCylinder, one: WorldCylinder, other: WorldCylinder): Vector3 {
  const [a, b] = [middleOf(one), middleOf(other)];
  const normal = new Vector3().crossVectors(one.dir, b.clone().sub(a)).normalize();
  const slant = end.dir.dot(normal);
  const middle = a.clone().add(b).multiplyScalar(0.5);
  const t = Math.abs(slant) > ASKEW ? a.clone().sub(end.start).dot(normal) / slant : middle.sub(end.start).dot(end.dir);
  return end.start.clone().addScaledVector(end.dir, Math.min(Math.max(t, 0), lengthOf(end)));
}

// Whether any point of an arm's end is within FURTHEST of a hole's line, so that the hole may be a wall
// beside it: asked of each hole by itself, before the pairs of them, of which there are thousands.
function inReach(end: WorldCylinder, h: WorldCylinder): boolean {
  const square = (v: Vector3) => v.addScaledVector(h.dir, -v.dot(h.dir));
  const from = square(end.start.clone().sub(h.start));
  const along = square(end.dir.clone());
  const t = along.lengthSq() > 1e-12 ? Math.min(Math.max(-from.dot(along) / along.lengthSq(), 0), lengthOf(end)) : 0;
  return from.addScaledVector(along, t).length() <= FURTHEST + 1e-3;
}

const middleOf = (c: WorldCylinder) => c.start.clone().addScaledVector(c.dir, lengthOf(c) / 2);

// The least an arm's end may go along the walls, either way, before it leaves one.
const roomOf = (ends: Caught['ends']) => Math.min(...ends.map(({ from, to }) => Math.min(-from, to)));

// Whether two bodies turn on one line of the same third body.
function onOneLine(a: number, b: number, ofA: Joint[], ofB: Joint[]): boolean {
  const other = (j: Joint, body: number) => (j.bodyA === body ? j.bodyB : j.bodyA);
  return ofA.some((j) => ofB.some((k) => {
    if (j.kind !== 'revolute' || k.kind !== 'revolute' || other(j, a) !== other(k, b)) return false;
    const d = j.to.clone().sub(j.from).normalize();
    const off = k.from.clone().sub(j.from);
    return d.clone().cross(k.to.clone().sub(k.from).normalize()).length() < ANGLE_TOLERANCE && off.addScaledVector(d, -off.dot(d)).length() < AXIS_TOLERANCE;
  }));
}

// How far the arm's point may go along the walls, each way from where it is built, before its end has left
// one of them: along the holes' lines, and square to that. A wall is as wide as its hole is long, and
// reaches half a beam past the last of its part's holes that stand in a row along it. The arm's end reaches
// along its own line as far as it is long, and half of half a beam to its sides: that far past a wall's
// edge the gap beside a round end has opened by 1.3 LDU, no more than the play such a gap has.
// `ofPart`: each part's holes. (Gone over all the model's for each pair of walls, they were half of every
// reading of the 42043 Mercedes-Benz Arocs, 8 of which find the pins that hold a motor: 22 s.)
function wallEnds(at: Vector3, across: Vector3, walls: WorldCylinder[], ofPart: Map<number, WorldCylinder[]>, end: WorldCylinder): Caught['ends'] {
  const width = walls[0].dir.clone().addScaledVector(across, -walls[0].dir.dot(across)).normalize();
  const length = new Vector3().crossVectors(across, width);
  return [width, length].map((dir) => {
    let [from, to] = [-Infinity, Infinity];
    for (const wall of walls) {
      const depth = middleOf(wall).sub(at).dot(across);
      let [low, high] = [Infinity, -Infinity];
      for (const h of ofPart.get(wall.part) ?? []) {
        const off = middleOf(h).sub(at);
        if (Math.abs(off.dot(across) - depth) > 1) continue;
        const half = dir === width ? (lengthOf(h) / 2) * Math.abs(h.dir.dot(dir)) : HALF_BEAM;
        [low, high] = [Math.min(low, off.dot(dir) - half), Math.max(high, off.dot(dir) + half)];
      }
      [from, to] = [Math.max(from, low), Math.min(to, high)];
    }
    const tips = [end.start, end.start.clone().addScaledVector(end.dir, lengthOf(end))].map((p) => p.clone().sub(at).dot(dir));
    const side = dir === width && Math.abs(end.dir.dot(dir)) < ASKEW ? HALF_BEAM / 2 : 0;
    return { dir, from: from - Math.max(...tips, side), to: to - Math.min(...tips, -side) };
  });
}

// Of the places an arm's end may be caught (see mayBeCaught), those the mechanism needs: where the
// arm can go across the walls with the walls still, and the walls with the arm still, and where walls of
// two bodies always go alike. Where
// something drives the two together already, a second tie would only fight the first.
export function caughtArms(mech: Mechanism, places: Caught[]): Caught[] {
  if (!places.length) return [];
  const kin = new Kinematics(mech);
  const motions = kin.freeMotions();
  const six = [0, 1, 2, 3, 4, 5];
  // How a body goes in each motion, against the frame.
  const rows = (body: number) => six.map((k) => motions.map((m) => m[6 * body + k] - m[k]));
  // Whether a body can go across the walls, or go otherwise than a second, with some bodies still.
  const goes = (body: number, still: number[], { at, across }: Caught, than = 0) => {
    const second = rows(than);
    const own = rows(body).map((row, k) => row.map((x, i) => x - second[k][i]));
    // The speed across the walls of the body's point at `at` (a body's first three numbers turn it, the
    // last three move the model's origin with it).
    const speeds = nullSpace(still.flatMap(rows), motions.length).map((c) => {
      const [wx, wy, wz, vx, vy, vz] = own.map((row) => row.reduce((sum, x, i) => sum + x * c[i], 0));
      return new Vector3(wx, wy, wz).cross(at).add(new Vector3(vx, vy, vz)).dot(across);
    });
    return speeds.some((s) => Math.abs(s) > 1e-4);
  };
  return places.filter((place) => {
    const { arm, rods } = place;
    return (rods[0] === rods[1] || !goes(rods[0], [], place, rods[1])) && goes(arm, rods, place) && goes(rods[0], [arm], place);
  });
}
