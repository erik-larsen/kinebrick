// Trains: a track of rails, the wheels that run on it, and the magnets that couple the cars.

import { Vector3 } from 'three';
import { PlacedPart } from '../ldr.ts';
import type { Connection, Mechanism, Rail, Rider, Tread } from '../mechanism.ts';
import { UPRIGHT_HINGE } from '../track.ts';
import { ANGLE_TOLERANCE, AXIS_TOLERANCE, type WorldCylinder } from './shared.ts';

// How close the ends of two pieces of track must come to join (LDU): half a stud, since a
// layout's pieces are laid by hand and an oval may not quite close.
const RAIL_JOIN = 10;
// A train's wheels are this far apart on their axle, between where they run on the rail heads
// (LDU): LEGO's gauge is 5 studs between the rails' centres, and a hair more.
const GAUGE = 101;
// A monorail's wheels run on its beam's top, 56.5 LDU apart.
const MONORAIL_GAUGE = 56.5;
// A group of this many parts or more, standing apart on a train layout, is scenery.
const SCENERY = 5;

// The parts whose groups stand on their own, never loose: a train track's rails, and trains'
// wheels and motors, which run on it.
export function anchorsOf(roles: string[]): Set<number> {
  const anchors = new Set<number>();
  roles.forEach((r, i) => {
    if (r === 'rail' || r === 'train wheel' || r === 'train motor') anchors.add(i);
  });
  return anchors;
}

// The track's centreline, a piece for each rail part, at the height of the rail heads (16 LDU
// above the sleepers' base). A 9V straight (74746, once 2865) is 320 LDU long along its x; a
// 9V curve (74747, once 2867) is a 22.5 degree arc, one sixteenth of a circle of 800 LDU radius
// (40 studs) whose centre is 800 LDU along the part's -z from its origin, the middle of the arc:
// that's how layouts place the pieces end to end, though the part draws its rails 3 LDU further
// towards the centre.
export function findRails(parts: PlacedPart[], roles: string[]): Rail[] {
  const rails: (Rail & { mid: Vector3 })[] = [];
  const HEAD = -16;
  parts.forEach((p, i) => {
    if (roles[i] !== 'rail') return;
    const name = p.name.replace(/\.dat$/, '');
    const at = (x: number, z: number) => new Vector3(x, HEAD, z).applyMatrix4(p.matrix);
    if (name === '74746' || name === '2865') rails.push({ part: i, from: at(-160, 0), to: at(160, 0), mid: at(0, 0) });
    else if (name === '74747' || name === '2867') {
      const R = 800;
      const half = Math.PI / 16;
      rails.push({ part: i, from: at(-R * Math.sin(half), R * Math.cos(half) - R), to: at(R * Math.sin(half), R * Math.cos(half) - R), mid: at(0, 0), center: new Vector3(), radius: R });
    }
  });
  // Pieces laid by hand don't quite meet: their ends are moved to meet halfway, so that the
  // centreline runs on without a step (a bogie's two axles, one each side of a step, couldn't
  // both keep to it). Then each curve is the circle through its ends and middle as placed: a
  // layout often places a curve with its rotation rounded (a cosine of 1), which stretches the
  // part a little, so the arc's centre and radius come from the three points rather than from
  // the part.
  for (let a = 0; a < rails.length; a++) {
    for (let b = a + 1; b < rails.length; b++) {
      for (const pa of [rails[a].from, rails[a].to]) {
        for (const pb of [rails[b].from, rails[b].to]) {
          if (pa.distanceTo(pb) >= RAIL_JOIN) continue;
          const meet = pa.clone().lerp(pb, 0.5);
          pa.copy(meet);
          pb.copy(meet);
        }
      }
    }
  }
  for (const rail of rails) {
    if (rail.center === undefined) continue;
    const circle = circleThrough(rail.from, rail.mid, rail.to);
    rail.center = circle.center;
    rail.radius = circle.radius;
  }
  return rails.map(({ mid: _, ...rail }) => rail);
}

// The circle through three points, seen from above (in x and z), at the first point's height.
function circleThrough(a: Vector3, b: Vector3, c: Vector3): { center: Vector3; radius: number } {
  const d = 2 * (a.x * (b.z - c.z) + b.x * (c.z - a.z) + c.x * (a.z - b.z));
  const [a2, b2, c2] = [a.x * a.x + a.z * a.z, b.x * b.x + b.z * b.z, c.x * c.x + c.z * c.z];
  const x = (a2 * (b.z - c.z) + b2 * (c.z - a.z) + c2 * (a.z - b.z)) / d;
  const z = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
  const center = new Vector3(x, a.y, z);
  return { center, radius: Math.hypot(a.x - x, a.z - z) };
}

// Pieces of track whose ends meet (findRails has moved them together) are joined, rigidly: the
// track is one assembly.
export function railJoins(rails: Rail[]): Connection[] {
  const joins: Connection[] = [];
  for (let a = 0; a < rails.length; a++) {
    for (let b = a + 1; b < rails.length; b++) {
      for (const pa of [rails[a].from, rails[a].to]) {
        for (const pb of [rails[b].from, rails[b].to]) {
          if (pa.distanceTo(pb) < 1e-6) joins.push({ male: rails[a].part, female: rails[b].part, kind: 'rigid', from: pa.clone(), to: pb.clone() });
        }
      }
    }
  }
  return joins;
}

// Pairs of train wheels on one axle: two treads on one body, on one axis, a gauge apart.
export function findRiders(treads: Tread[], roles: string[]): Rider[] {
  const riders: Rider[] = [];
  const used = new Set<number>();
  treads.forEach((a, i) => {
    if (used.has(i)) return;
    treads.forEach((b, j) => {
      if (j <= i || used.has(j) || a.body !== b.body) return;
      if (new Vector3().crossVectors(a.axis, b.axis).length() > ANGLE_TOLERANCE) return;
      const offset = new Vector3().subVectors(b.center, a.center);
      const along = offset.dot(a.axis);
      // (A monorail's gauge only for train wheels: a lorry's wheels may stand as far apart.)
      const gauges = roles[a.part] === 'train wheel' ? [GAUGE, MONORAIL_GAUGE] : [GAUGE];
      if (Math.min(...gauges.map((g) => Math.abs(Math.abs(along) - g))) > 4 || offset.clone().addScaledVector(a.axis, -along).length() > AXIS_TOLERANCE) return;
      used.add(i).add(j);
      riders.push({ body: a.body, center: a.center.clone().lerp(b.center, 0.5), axis: a.axis.clone(), rolls: !a.fixed && !b.fixed });
    });
  });
  return riders;
}

// On a layout: a group that would be scenery but stands on a train (a car on a car transporter,
// a pallet on a wagon) is the train's load, and rides with it. It stands on a train if the
// connection point nearest its lowest part, of those no higher than it, is a train's: of a part
// joined, other than through the rails, to a train's wheels or motor. And at most LOAD_REACH
// from it (a car's chassis stands on its wheels, 31 LDU above the wagon's deck in 167). Such
// groups are taken out of `riding`, the groups to look at. A train's wheels don't count: they
// turn, and what stands beside them (a signalman by the track) is no load.
export const LOAD_REACH = 40;
export function loads(parts: PlacedPart[], roles: string[], cyls: WorldCylinder[], connections: Connection[], riding: Set<number>): Connection[] {
  const joined = parts.map((_, i) => i);
  const top = (i: number): number => (joined[i] === i ? i : (joined[i] = top(joined[i])));
  for (const c of connections) if (roles[c.male] !== 'rail' && roles[c.female] !== 'rail') joined[top(c.male)] = top(c.female);
  const trains = new Set(parts.flatMap((_, i) => (['train wheel', 'train motor'].includes(roles[i]) ? [top(i)] : [])));
  const leader = new Map([...riding].map((i) => [i, i]));
  const find = (i: number): number => {
    while (leader.get(i) !== i) i = leader.get(i)!;
    return i;
  };
  for (const c of connections) if (riding.has(c.male) && riding.has(c.female)) leader.set(find(c.male), find(c.female));
  // Each group's lowest part (the greatest y, as y points down). Not a wheel or a tyre: it is
  // placed by its middle, down beside the deck it stands on (7839's car, on 4624 wheels).
  const wheels = new Set(cyls.filter((c) => c.secs.some((s) => s.shape === 'T' || s.shape === 'W')).map((c) => c.part));
  const lowest = new Map<number, number>();
  for (const i of riding) if (!wheels.has(i) && (!lowest.has(find(i)) || parts[i].matrix.elements[13] > parts[lowest.get(find(i))!].matrix.elements[13])) lowest.set(find(i), i);
  // (A part of the track's own submodel rides with its rails: see trackSubmodels.)
  const ofTrack = new Set(parts.flatMap((p, i) => (roles[i] === 'rail' ? [p.submodel ?? ''] : [])));
  // The train point a part stands on: the connection point nearest it, of those no higher than
  // it, if a train's and within LOAD_REACH (a rail's only where no train's is in reach).
  const standsOn = (low: number): WorldCylinder | null => {
    const at = new Vector3().setFromMatrixPosition(parts[low].matrix);
    let nearest: WorldCylinder | null = null;
    // (And the nearest of a train's, for a rail's: see RIDE_REACH in rideAlong.ts.)
    let ofTrain: WorldCylinder | null = null;
    for (const c of cyls) {
      if (riding.has(c.part) || roles[c.part] === 'train wheel' || c.start.y < at.y - 1) continue;
      if (!nearest || c.start.distanceTo(at) < nearest.start.distanceTo(at)) nearest = c;
      if (trains.has(top(c.part)) && roles[c.part] !== 'rail' && (!ofTrain || c.start.distanceTo(at) < ofTrain.start.distanceTo(at))) ofTrain = c;
    }
    if (!ofTrack.has(parts[low].submodel ?? '') && nearest && roles[nearest.part] === 'rail' && ofTrain && ofTrain.start.distanceTo(at) <= LOAD_REACH) nearest = ofTrain;
    return nearest && trains.has(top(nearest.part)) && nearest.start.distanceTo(at) <= LOAD_REACH ? nearest : null;
  };
  const weld = (low: number, on: WorldCylinder): Connection => {
    const at = new Vector3().setFromMatrixPosition(parts[low].matrix);
    return { male: low, female: on.part, kind: 'rigid', from: at, to: at.clone() };
  };
  // A load's parts that are one piece with each other (no joint between them), and its wheels.
  const piece = new Map([...riding].map((i) => [i, i]));
  const pieceOf = (i: number): number => {
    while (piece.get(i) !== i) i = piece.get(i)!;
    return i;
  };
  for (const c of connections) if (riding.has(c.male) && riding.has(c.female) && !['revolute', 'ball', 'slide'].includes(c.kind)) piece.set(pieceOf(c.male), pieceOf(c.female));
  const result: Connection[] = [];
  for (const [group, low] of lowest) {
    const on = standsOn(low);
    if (!on) continue;
    result.push(weld(low, on));
    // A body hitched to it by a joint, with wheels of its own, standing on the same train (decision
    // 561): carried with it, by the same test of its lowest part that isn't a wheel. The 4543's
    // trailer, on a ball joint behind its tractor, swung on its hitch as the flatbed ran, into the
    // flatbed's side. Not a body with no wheels (an arm on a hinge, a lifted bucket): it stands on
    // nothing, and moves as its joint lets it.
    const members = [...riding].filter((i) => find(i) === group);
    const pieceLowest = new Map<number, number>();
    for (const i of members) if (!wheels.has(i) && (!pieceLowest.has(pieceOf(i)) || parts[i].matrix.elements[13] > parts[pieceLowest.get(pieceOf(i))!].matrix.elements[13])) pieceLowest.set(pieceOf(i), i);
    const wheeled = new Set(connections.flatMap((c) => (riding.has(c.male) && riding.has(c.female) && c.kind === 'revolute' && wheels.has(c.male) !== wheels.has(c.female) ? [pieceOf(wheels.has(c.male) ? c.female : c.male)] : [])));
    for (const [p, l] of pieceLowest) {
      if (p === pieceOf(low) || !wheeled.has(p)) continue;
      const under = standsOn(l);
      if (under && trains.has(top(on.part)) && top(under.part) === top(on.part)) result.push(weld(l, under));
    }
    for (const i of members) riding.delete(i);
  }
  return result;
}

// Of the parts that ride along, those in groups smaller than SCENERY: the loose ones.
// A group whose every part stands higher than this above the rail heads (a locomotive's
// pantograph, on its roof) stands on no table or platform: it's loose, not scenery.
export const ABOVE_RAILS = 100;

// On a layout (`above` given): a group of a train's own submodel (`trains`: those holding train
// wheels; a car's buffer beams, the file places off it) is loose too, and rides with its car.
export function smallGroups(count: number, connections: Connection[], riding: number[], above?: number, parts?: PlacedPart[], trains?: Set<string>): number[] {
  const isRiding = new Set(riding);
  const leader = Array.from({ length: count }, (_, i) => i);
  const find = (i: number): number => {
    while (leader[i] !== i) i = leader[i];
    return i;
  };
  for (const c of connections) if (isRiding.has(c.male) && isRiding.has(c.female)) leader[find(c.male)] = find(c.female);
  const sizes = new Map<number, number>();
  for (const i of riding) sizes.set(find(i), (sizes.get(find(i)) ?? 0) + 1);
  // Each group's lowest part (the greatest y, as y points down).
  const lowest = new Map<number, number>();
  if (above !== undefined && parts) for (const i of riding) lowest.set(find(i), Math.max(lowest.get(find(i)) ?? -Infinity, parts[i].matrix.elements[13]));
  const ofTrain = new Set(riding.filter((i) => parts && trains?.has(parts[i].submodel ?? '')).map(find));
  return riding.filter((i) => sizes.get(find(i))! < SCENERY || (above !== undefined && lowest.get(find(i))! < above) || ofTrain.has(find(i)));
}

// How far apart two magnets' faces may be and still hold (LDU): they touch in the real model,
// but a layout's cars are placed by hand, a stud or so apart, and closing the loops draws them
// together as the magnets would.
export const MAGNET_REACH = 32;

// A train's magnets: each with the middles of its two end faces, as built.
export interface Magnet {
  part: number;
  ends: [Vector3, Vector3];
  dir: Vector3;
}
export function magnetsOf(roles: string[], cyls: WorldCylinder[]): Magnet[] {
  return cyls
    .filter((c) => roles[c.part] === 'magnet' && c.gender === 'M' && c.secs[0].shape === 'A' && c.secs[0].radius >= 10)
    .map((c) => ({ part: c.part, dir: c.dir, ends: [c.start.clone(), c.start.clone().addScaledVector(c.dir, c.secs.reduce((sum, s) => sum + s.length, 0))] }));
}

// Train cars couple by magnets: a magnet (see the corrections for 70023) whose face lies near
// another's, their axes within 45 degrees, holds it, turning any way about where they meet
// (midway between the faces), as a ball joint does. Each coupling has two holders (2920), each
// swivelling on its car's buffer beam. Where both swivel, they stay free, and the solver keeps the
// magnets on the straight line between the two swivels, where the pull between the cars runs (see
// drawbarsOf in track.ts): without that, the holders could fold while the cars stood, and with the
// faces held in line, the cars couldn't round a curve, their swivels' distance having to change.
// (One of the two was fixed at first, a drawbar on one swivel: on a curve it drew the cars up to
// 4 LDU closer than the real ones hang, and a handrail of the 10194's tender ran into its cab.)
// Where only one swivels, there is one drawbar on one swivel, or none, as it was built.
export function magnetCouplings(parts: PlacedPart[], roles: string[], cyls: WorldCylinder[], connections: Connection[]): Connection[] {
  const magnets = magnetsOf(roles, cyls);
  const couplings: Connection[] = [];
  const at = (part: number) => new Vector3().setFromMatrixPosition(parts[part].matrix);
  // What a magnet swings on: its holder's hinge on the beam, the holder being the coupling part nearest
  // it; or its own, for a magnet that is its own holder (the older train bases', 735).
  const swivelOf = (magnet: number): Connection[] => {
    const holder = roles.flatMap((r, p) => (r === 'coupling' ? [p] : [])).sort((p, q) => at(p).distanceTo(at(magnet)) - at(q).distanceTo(at(magnet)))[0];
    if (holder === undefined || at(holder).distanceTo(at(magnet)) >= 60) return connections.filter((c) => c.kind === 'revolute' && (c.male === magnet || c.female === magnet) && roles[c.male] !== roles[c.female]);
    return connections.filter((c) => c.kind === 'revolute' && (c.male === holder || c.female === holder) && roles[c.male] !== 'magnet' && roles[c.female] !== 'magnet');
  };
  const upright = (c: Connection) => Math.abs(c.to.clone().sub(c.from).normalize().y) > UPRIGHT_HINGE;
  for (let i = 0; i < magnets.length; i++) {
    for (let j = i + 1; j < magnets.length; j++) {
      const [a, b] = [magnets[i], magnets[j]];
      if (a.part === b.part || Math.abs(a.dir.dot(b.dir)) < 0.7) continue;
      let best: { at: Vector3; distance: number } | null = null;
      for (const pa of a.ends) for (const pb of b.ends) {
        const distance = pa.distanceTo(pb);
        if (!best || distance < best.distance) best = { at: pa.clone().lerp(pb, 0.5), distance };
      }
      if (!best || best.distance > MAGNET_REACH) continue;
      couplings.push({ male: a.part, female: b.part, kind: 'ball', from: best.at, to: best.at.clone() });
      // Where only one of the two swings, or neither: the first magnet's holder fixed on its beam.
      const swivels = [a.part, b.part].map(swivelOf);
      if (!swivels.every((s) => s.length && s.every(upright))) for (const c of swivels[0]) c.kind = 'rigid';
    }
  }
  return couplings;
}

// A train coupling's magnet casing clicks onto its holder's hinge fingers and swings on them,
// stiffly, as a friction pin turns: held, unless nothing else can move. Free, the two casings
// of a coupling would swing as the magnets met, and the cars behind them lurch.
export function stiffMagnetHinges(connections: Connection[], roles: string[], frictionRigid: boolean, freed: Set<number>) {
  for (const c of connections) {
    if (c.kind !== 'revolute' || !((roles[c.male] === 'coupling' && roles[c.female] === 'magnet') || (roles[c.male] === 'magnet' && roles[c.female] === 'coupling'))) continue;
    if (frictionRigid && !freed.has(c.male)) [c.kind, c.held] = ['rigid', true];
    else c.stiff = true;
  }
}

// Wheelsets this close together (LDU, middle to middle) are of one train: a train's cars stand
// closed up, their wheelsets less far apart across a coupling than this.
const CLOSE = 300;

// The trains: wheelsets whose bodies are joined (couplings and all, as the solver keeps them),
// and those standing close together, as scripts/train-layouts.ts sets a train's cars on the track,
// closed up, whether or not their couplings hold. Each with its wheelsets and all its bodies.
export function trainsOf(mech: Mechanism): { riders: Rider[]; bodies: number[] }[] {
  const lead = mech.bodies.map((_, i) => i);
  const find = (i: number): number => (lead[i] === i ? i : (lead[i] = find(lead[i])));
  for (const j of mech.joints) lead[find(j.bodyA)] = find(j.bodyB);
  const riders = mech.riders ?? [];
  for (const a of riders) for (const b of riders) if (a.center.distanceTo(b.center) < CLOSE) lead[find(a.body)] = find(b.body);
  const groups = new Map<number, Rider[]>();
  for (const r of riders) groups.set(find(r.body), [...(groups.get(find(r.body)) ?? []), r]);
  return [...groups].map(([root, riders]) => ({ riders, bodies: mech.bodies.flatMap((_, b) => (find(b) === root ? [b] : [])) }));
}
