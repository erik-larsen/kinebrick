// Where bodies meet, measured with the file's rounded turns made exact.

import { type Matrix4, Vector3 } from 'three';
import type { ConnectionTable } from '../connections.ts';
import type { PlacedPart } from '../ldr.ts';
import type { Connection } from '../mechanism.ts';
import { worldCylinders, type WorldCylinder } from './shared.ts';

// A file's turns are rounded to three decimals, and stretch what they place by a hair (see exactTurn
// in ldr.ts). What is joined to what is read from the numbers as the file has them, and is settled
// before this. Then each connection between two bodies has its points put where they are with the
// turns exact: a point lies on the male part's cylinder, a true distance along its axis, so it goes as
// far along the same cylinder, placed exactly. A point on none of its cylinders (a rack's, a tile's)
// goes with the part. The universal joints' and grooved balls' middles and axes (`joined`) go too: a
// ball's middle where its connection's is, any other with its part.
//
// Only the points move, by at most some tenths of an LDU: no body, joint or mesh changes.
export function measureExactly(parts: PlacedPart[], table: ConnectionTable, cyls: WorldCylinder[], connections: Connection[], joined: { partA: number; partB: number; center: Vector3; axisA: Vector3; axisB: Vector3 }[], bodyOf: number[]) {
  if (!parts.some((p) => p.hair)) return;
  const places = parts.map((p) => (p.hair ? p.matrix.clone().multiply(p.hair) : p.matrix));
  const shifts = parts.map((p, i) => (p.hair ? places[i].clone().multiply(p.matrix.clone().invert()) : null));
  // Each part's cylinders as they are, beside themselves placed exactly.
  const own = new Set(cyls.map((c) => c.part));
  const exact = new Map<number, WorldCylinder[]>();
  for (const c of worldCylinders(parts.map((p, i) => ({ ...p, matrix: places[i] })), table)) if (own.has(c.part)) exact.set(c.part, [...(exact.get(c.part) ?? []), c]);
  const pairs = new Map<number, { was: WorldCylinder; is: WorldCylinder }[]>();
  for (const was of cyls) {
    const of = pairs.get(was.part) ?? pairs.set(was.part, []).get(was.part)!;
    of.push({ was, is: exact.get(was.part)![of.length] });
  }
  const withPart = (part: number, at: Vector3) => (shifts[part] ? at.clone().applyMatrix4(shifts[part]) : at.clone());
  const lengthOf = (c: WorldCylinder) => c.secs.reduce((sum, s) => sum + s.length, 0);
  const moved = (part: number, at: Vector3, dir: Vector3 | null): Vector3 => {
    if (!shifts[part]) return at.clone();
    // The cylinder the point lies in; of several on one line (a ball, and the axle hole behind it), the
    // one it is nearest to the inside of, then the shortest.
    let best: { was: WorldCylinder; is: WorldCylinder } | null = null;
    let [outside, length] = [Infinity, Infinity];
    for (const pair of pairs.get(part) ?? []) {
      const { was } = pair;
      if (dir && new Vector3().crossVectors(was.dir, dir).length() > 1e-6) continue;
      const from = new Vector3().subVectors(at, was.start);
      const along = from.dot(was.dir);
      if (from.addScaledVector(was.dir, -along).length() > 0.01) continue;
      const [out, long] = [Math.max(0, -along, along - lengthOf(was)), lengthOf(was)];
      if (out < outside - 1e-9 || (out < outside + 1e-9 && long < length)) [best, outside, length] = [pair, out, long];
    }
    if (!best) return withPart(part, at);
    const along = new Vector3().subVectors(at, best.was.start).dot(best.was.dir);
    return best.is.start.clone().addScaledVector(best.is.dir, along);
  };
  for (const c of connections) {
    if (bodyOf[c.male] === bodyOf[c.female]) continue;
    const line = new Vector3().subVectors(c.to, c.from);
    const dir = line.length() < 1e-9 ? null : line.normalize();
    const from = moved(c.male, c.from, dir);
    c.to = dir ? moved(c.male, c.to, dir) : from.clone();
    c.from = from;
  }
  for (const j of joined) {
    const ball = connections.find((c) => c.kind === 'ball' && ((c.male === j.partA && c.female === j.partB) || (c.male === j.partB && c.female === j.partA)));
    j.center = ball ? ball.from.clone() : withPart(j.partA, j.center);
    if (shifts[j.partA]) j.axisA = j.axisA.clone().transformDirection(shifts[j.partA]!);
    if (shifts[j.partB]) j.axisB = j.axisB.clone().transformDirection(shifts[j.partB]!);
  }
}

// The small turn from where the file has a part to where it is with its rounded turn made exact, or null.
function exactShift(p: PlacedPart | undefined): Matrix4 | null {
  return p?.hair ? p.matrix.clone().multiply(p.hair).multiply(p.matrix.clone().invert()) : null;
}

// A point that goes with a part to where the part is exactly.
export function movedWith(p: PlacedPart | undefined, at: Vector3): Vector3 {
  const shift = exactShift(p);
  return shift ? at.clone().applyMatrix4(shift) : at.clone();
}

// Gears and tyres found where the file has their parts, put where their axles now are (see
// measureExactly): left behind, a wheel up to 0.13 LDU beside its axle rolls off its centre, and the 42077
// Rally Car's crankshaft came back 0.8 LDU round from a roll there and back. Which gears mesh, and
// everything else read from them, is settled before this. (A track's wheels: see trackTreads.)
export function moveExactly(parts: PlacedPart[], round: { part: number; center: Vector3; axis: Vector3 }[]) {
  for (const r of round) {
    const shift = exactShift(parts[r.part]);
    if (!shift) continue;
    r.center = r.center.clone().applyMatrix4(shift);
    r.axis = r.axis.clone().transformDirection(shift);
  }
}
