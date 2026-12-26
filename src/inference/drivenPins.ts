// Parts that a driven shaft carries round on a pin with friction.

import { Vector3 } from 'three';
import type { Connection, Gear, Joint, Mesh } from '../mechanism.ts';
import { coaxial } from './bodies.ts';
import { turnsStiffly } from './fits.ts';
import { findGears, findMeshes } from './gears.ts';
import { UNREAD_FRICTION } from './pins.ts';
import type { WorldCylinder } from './shared.ts';

// Some pins with friction are read as turning freely (see UNREAD_FRICTION). A part that only such a pin
// holds, by its round hole, then turns alone, even where the pin sits on a shaft that gears drive: the
// 42057's rear propeller (15790), on the 32054 at the end of its shaft, turned on the pin and the
// engine stood still. There the pin holds it, as a friction pin holds what it joins, and it can be
// freed likewise. No part's role changes: the pins of UNREAD_FRICTION are read as turning freely on
// purpose, as giving them the friction role lost functions (docs/plan.md, decisions 112 to 155 and 430
// to 441). Only where all three are so:
// - the pin is all that joins the part, with what is fixed to it, to anything else;
// - the pin's own body is not the frame, and turns on the pin's line against something other than what
//   the pin carries. On a pin that stands still a part is there to be turned: the 42092's side panels;
// - a gear of the pin's body, on the pin's line too, meshes, so that something drives it. Not a gear
//   anywhere on the body: a body of 424 parts of the 42114 has one, and is no shaft.
// `names`: the parts' names; `bodyOf`: the parts' bodies by the connections so far. Marks the
// connections it holds, and returns the pins.
export function heldOnShafts(names: string[], cyls: WorldCylinder[], connections: Connection[], bodyOf: (connections: Connection[]) => number[], frictionRigid: boolean, freed: Set<number>): number[] {
  const unread = names.map((name) => UNREAD_FRICTION.includes(name.replace(/^.* - /, '').replace(/\.dat$/, '')));
  const onPin = (c: Connection) => c.kind === 'revolute' && !c.stiff && unread[c.male];
  if (!connections.some(onPin)) return [];
  const body = bodyOf(connections);
  // What joins each body to the others.
  const joins = new Map<number, Connection[]>();
  for (const c of connections) {
    const [a, b] = [body[c.male], body[c.female]];
    if (a === b) continue;
    for (const x of [a, b]) (joins.get(x) ?? joins.set(x, []).get(x)!).push(c);
  }
  // The bodies one such pin alone carries, by the pin.
  const carried = new Map<number, number>();
  for (const [b, own] of joins) if (b !== 0 && own.every((c) => onPin(c) && c.male === own[0].male && body[c.female] === b)) carried.set(b, own[0].male);
  if (!carried.size) return [];
  const gears = findGears(cyls, body);
  const meshing = [...new Set(findMeshes(gears).flatMap((m) => [gears[m.gearA], gears[m.gearB]]))];
  const pins = new Set<number>();
  for (const [b, pin] of carried) {
    const shaft = body[pin];
    if (shaft === 0) continue;
    const [fit] = joins.get(b)!;
    if (!meshing.some((g) => g.body === shaft && coaxial(fit, { from: g.center, to: g.center.clone().add(g.axis) }))) continue;
    const along = (c: Connection) => new Vector3().subVectors(c.to, c.from).lengthSq() > 0;
    const turns = joins.get(shaft)!.some((c) => c.kind === 'revolute' && along(c) && carried.get(body[c.male] === shaft ? body[c.female] : body[c.male]) !== pin && coaxial(fit, c));
    if (!turns) continue;
    for (const c of joins.get(b)!) turnsStiffly(c, frictionRigid, freed.has(pin));
    pins.add(pin);
  }
  return [...pins];
}

// The same pins, holding a bearing a shaft with a bevel gear runs in. Where the bearing swings on them
// about a line that runs as the other gear's axle does, the gear could roll round the other instead of
// turning it, and nothing in the reading would say which. On the real set the pins' friction holds the
// bearing, and the other gear turns: the 42078's two crane arms, each with such a gear to its actuator,
// in a connector (32034) on two 43093s. (Not where it swings about that very axle, as a steered hub does
// about the gears in its middle: there it is meant to roll.) So the bearing turns stiffly on them: it gives only where
// nothing else can, as it must when the arm rises. Marks the joints, and returns them.
export function stiffBearings(names: string[], connections: Connection[], joints: Joint[], gears: Gear[], meshes: Mesh[], bodyOf: number[]): Joint[] {
  const unread = (part: number) => UNREAD_FRICTION.includes(names[part].replace(/^.* - /, '').replace(/\.dat$/, ''));
  const along = (dir: Vector3, j: Joint) => Math.abs(new Vector3().subVectors(j.to, j.from).normalize().dot(dir)) > 0.999;
  const other = (j: Joint, body: number) => (j.bodyA === body ? j.bodyB : j.bodyA);
  const of = (body: number) => joints.filter((j) => j.bodyA === body || j.bodyB === body);
  const found: Joint[] = [];
  for (const m of meshes) {
    if (m.kind !== 'bevel') continue;
    for (const [gear, turned] of [[gears[m.gearA], gears[m.gearB]], [gears[m.gearB], gears[m.gearA]]]) {
      const line = { from: gear.center, to: gear.center.clone().add(gear.axis) };
      for (const bearing of of(gear.body).filter((j) => j.kind === 'revolute' && coaxial(j, line)).map((j) => other(j, gear.body))) {
        const pivots = of(bearing).filter((j) => other(j, bearing) !== gear.body);
        const axle = { from: turned.center, to: turned.center.clone().add(turned.axis) };
        if (bearing === 0 || !pivots.length || !pivots.every((j) => j.kind === 'revolute' && along(turned.axis, j) && !coaxial(j, axle))) continue;
        // Only a bearing that does nothing else: on one part, for one shaft.
        if (new Set(pivots.map((j) => other(j, bearing))).size > 1 || of(bearing).length !== pivots.length + 1) continue;
        for (const j of pivots) {
          const [a, b] = [j.bodyA, j.bodyB];
          const fits = connections.filter((c) => (bodyOf[c.male] === a && bodyOf[c.female] === b) || (bodyOf[c.male] === b && bodyOf[c.female] === a));
          if (j.stiff || !fits.length || !fits.every((c) => unread(c.male))) continue;
          j.stiff = true;
          found.push(j);
        }
      }
    }
  }
  return found;
}
