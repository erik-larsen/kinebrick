// Plunging drive shafts: a shaft between two joints that slides along itself at one of them.

import { Vector3 } from 'three';
import type { Connection, Coupling, Joint } from '../mechanism.ts';
import { BALL_LINE, type WorldCylinder } from './shared.ts';

// A drive shaft between two joints (universal joints, or balls in cups), each held by its own
// holder: where the holders move against each other (a wheel's hub on its suspension arms, against
// the differential in the frame), the distance between the joints' middles changes, by some LDU or
// by the hair the parts are placed out of true. Held at both middles, the shaft locks them (the
// 42115's four corners). A real one slides: its axle in the axle hole of a joint's end, or its ball
// in the cup. So at one of its ends the shaft's line passes the joint's middle and the shaft is free
// along it (see Coupling.plunges and constraints/couplings.ts); its turning is passed on as before.
//
// Only a floating shaft: one that turns in a bearing keeps its place by that, and its neighbours
// slide against it. And one end for each run of floating shafts joined end to end between two bodies
// that stand by joints of their own: with two let go, the shafts between them would slide out of
// place by themselves (the 42069's front shaft, with an end of its neighbour's let go as well). For
// the same reason every other joint of the run must be held today: a grooved ball that ties turning
// alone holds no middle. The two bodies must be different ones. That they move against each other in
// an exact motion isn't asked: the 42069's rear axle does so only within its joints' play.
//
// Which end: first one whose end part sits on an axle and on nothing else, then a ball in its cup;
// where several are alike, the one at the body farthest from the frame (the sprung side); where none
// is either, none. It says where the shaft is drawn, not what can move.
//
// A plunging end at a ball joint gives that ball joint up (it is taken out of `joints`): its coupling
// holds the ball on the shaft's line instead, so there is one form of plunging end.
export function plungingShafts(couplings: Coupling[], joined: { partA: number; partB: number }[], joints: Joint[], connections: Connection[], cyls: WorldCylinder[], roles: string[], bodyOf: number[], frames: number[]) {
  const ballOf = (c: Coupling) => joints.findIndex((j) => j.kind === 'ball' && ((j.bodyA === c.bodyA && j.bodyB === c.bodyB) || (j.bodyA === c.bodyB && j.bodyB === c.bodyA)) && j.from.distanceTo(c.center) < BALL_LINE);
  const ends = new Map<number, number[]>(); // for each body, the couplings that are its ends
  joined.forEach((_, k) => {
    const { bodyA, bodyB } = couplings[k];
    if (bodyA !== bodyB) for (const body of [bodyA, bodyB]) ends.set(body, [...(ends.get(body) ?? []), k]);
  });
  const balls = new Set(joined.map((_, k) => ballOf(couplings[k])));
  // How many joints each body is from a frame, by joints that keep it in place: not a ball that is an
  // end of a shaft, nor what slides along a shaft.
  const hops = new Map<number, number>(frames.map((f) => [f, 0]));
  const holding = joints.filter((j, i) => !balls.has(i) && !(j.kind === 'slide' && (ends.has(j.bodyA) || ends.has(j.bodyB))));
  for (let front = [...hops.keys()]; front.length; ) {
    const next: number[] = [];
    for (const j of holding) for (const [a, b] of [[j.bodyA, j.bodyB], [j.bodyB, j.bodyA]]) if (front.includes(a) && !hops.has(b)) hops.set(b, hops.get(a)! + 1), next.push(b);
    front = next;
  }
  const held = (k: number) => !couplings[k].turningOnly || ballOf(couplings[k]) >= 0;
  const floats = (body: number) => !hops.has(body) && ends.get(body)?.length === 2 && ends.get(body)!.every(held);
  const across = (k: number, body: number) => (couplings[k].bodyA === body ? couplings[k].bodyB : couplings[k].bodyA);
  const taken: number[] = [];
  const seen = new Set<number>();
  for (const start of ends.keys()) {
    if (seen.has(start) || !floats(start)) continue;
    // The run of floating shafts this one is in, and the bodies at its two ends.
    const run = [start];
    const outer: number[] = [];
    seen.add(start);
    for (const body of run) for (const k of ends.get(body)!) {
      const next = across(k, body);
      if (!floats(next)) outer.push(next);
      else if (!seen.has(next)) seen.add(next), run.push(next);
    }
    if (outer.length !== 2 || outer[0] === outer[1] || !outer.every((b) => hops.has(b))) continue;
    const sides = run.flatMap((body) => {
      const own = ends.get(body)!;
      const line = new Vector3().subVectors(couplings[own[1]].center, couplings[own[0]].center);
      if (line.length() < SHORTEST) return [];
      line.normalize();
      const seated = own.map((k, side) => {
        const part = couplings[k].bodyA === body ? joined[k].partA : joined[k].partB;
        return { part, seat: axleSeat(part, couplings[k].center, line.clone().multiplyScalar(side === 0 ? 1 : -1), connections, cyls, roles, bodyOf) };
      });
      // How much shorter the shaft gets before its axles meet the floors of their holes, and how much
      // longer before one is out of its hole, both ends taken together.
      const room = (of: (s: Seat) => number) => seated.reduce((sum, { seat }) => sum + (seat ? of(seat) : 0), 0);
      return own.map((k, side) => {
        const { part, seat } = seated[side];
        const ball = roles[part] === 'nudged ball' || roles[part] === 'grooved ball';
        return { k, rank: seat ? 2 : ball ? 1 : 0, hops: hops.get(across(k, body)) ?? -1, plunges: { body, part, shorter: room((s) => s.floor), longer: room((s) => s.mouth) } };
      });
    });
    const best = sides.filter((s) => s.rank > 0).sort((a, b) => b.rank - a.rank || b.hops - a.hops || a.k - b.k)[0];
    if (!best) continue;
    const coupling = couplings[best.k];
    coupling.plunges = { ...best.plunges };
    if (coupling.turningOnly) {
      coupling.plunges.ball = true;
      taken.push(ballOf(coupling));
      coupling.turningOnly = false;
    }
  }
  for (const k of taken.sort((a, b) => b - a)) joints.splice(k, 1);
}

// Joints nearer each other than this (LDU) aren't the two ends of a shaft.
const SHORTEST = 5;

// Where a shaft's axle sits in the axle hole of its end part: how far its tip is from the hole's
// floor, and how far it reaches in from the hole's mouth.
interface Seat {
  floor: number;
  mouth: number;
}

// The seat of the shaft's axle in its end part `part`, whose joint's middle is `center`; `inwards`
// points along the shaft from there. Null if the part sits on no axle along the shaft, or anything
// else of the shaft holds it (the joint's cross and drawn hoses aside), so it couldn't slide on the axle.
function axleSeat(part: number, center: Vector3, inwards: Vector3, connections: Connection[], cyls: WorldCylinder[], roles: string[], bodyOf: number[]): Seat | null {
  const own = connections.filter((c) => (c.male === part || c.female === part) && bodyOf[c.male] === bodyOf[c.female]);
  // What is only drawn holds nothing: a hose's pieces and decorations ride with whatever part is
  // nearest (two pieces of the 42043 Mercedes-Benz Arocs's air hose, with its shaft's joint end p2029).
  const drawn = (i: number) => roles[i] === 'path' || roles[i] === 'air hose' || roles[i] === 'decoration';
  const others = own.filter((c) => roles[c.male] !== 'universal joint' && roles[c.female] !== 'universal joint' && !drawn(c.male) && !drawn(c.female));
  // Along the shaft, from the joint's middle: a cylinder's near and far end.
  const span = (c: WorldCylinder) => {
    const from = new Vector3().subVectors(c.start, center).dot(inwards);
    const to = from + c.dir.dot(inwards) * c.secs.reduce((sum, s) => sum + s.length, 0);
    return [Math.min(from, to), Math.max(from, to)];
  };
  const along = (c: WorldCylinder) => c.secs.some((s) => s.shape === 'A') && Math.abs(c.dir.dot(inwards)) > 0.99;
  const hole = cyls.find((c) => c.part === part && c.gender === 'F' && along(c));
  if (!hole || !others.length || others.some((c) => c.female !== part)) return null;
  const axles = others.map((c) => cyls.find((x) => x.part === c.male && x.gender === 'M' && along(x)));
  if (axles.some((x) => !x)) return null;
  const [floor, mouth] = span(hole);
  const tip = Math.min(...axles.map((x) => span(x!)[0]));
  return tip < mouth ? { floor: Math.max(0, tip - floor), mouth: mouth - Math.max(tip, floor) } : null;
}
