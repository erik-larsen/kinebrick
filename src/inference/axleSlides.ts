// A part turning on an axle that a linkage slides along it.

import { Vector3 } from 'three';
import type { Connection } from '../mechanism.ts';
import type { PlacedPart } from '../ldr.ts';
import { findGears, rackMesh } from './gears.ts';
import { axialOverlap, AXIS_TOLERANCE, axleStops, rigidGroups, type WorldCylinder } from './shared.ts';
import { across, betweenBodies, closesTriangle, oneLine, oneWay, otherBody, wayOf } from './triangles.ts';

// A part turning on an axle may slide along it too, as far as the parts either side of it on
// the axle let it, if a linkage works it that way: its body turns on another body about an
// axis across the axle, in a closed loop of joints back to the axle, so swinging there moves
// it along the axle (an old helicopter's
// swashplate, raised and lowered on its rotor shaft by the pilot's levers, so tilting the
// blades through their pitch links). A connecting rod on a crank, whose other end turns on a
// parallel pin, swings across its axle, and stays where it is along it. Parts stacked against it on the axle that turn
// there too ride along with it, turning against it (the swashplate's other half, which turns
// with the rotor while this one doesn't). Other parts stay where they're built along their
// axles: most are held there by their neighbours, or by friction.
// Turns the parts' turning connections with the axle into slides that turn (with their travel
// as extents, see slideRange), and returns the connections between the parts of a stack.
export function slidingOnAxles(parts: PlacedPart[], roles: string[], cyls: WorldCylinder[], connections: Connection[], bodyOf: number[]): Connection[] {
  const TOUCH = 0.5; // LDU: parts along an axle this close touch
  const CLEARANCE = 2; // LDU, 0.6 mm: what a link clamped on a steering hub's stub still gives along it
  const result: Connection[] = [];
  // Indexes, made once: on a big model every axle against every cylinder and every connection,
  // and a search through all the connections for each body, took a minute a reading (the 42082:
  // 421 axles, 8,481 connections). Each part's and each body's connections, in their order; the
  // bodies joined by a turning or sliding connection (those the search follows: the slides this
  // makes below were turning connections, so they stay in it); and the cylinders by where they
  // lie (see near).
  const byPart = new Map<number, Connection[]>();
  const byBody = new Map<number, Connection[]>();
  const neighbours = new Map<number, Set<number>>();
  const add = <K>(map: Map<K, Connection[]>, key: K, c: Connection) => (map.get(key) ?? map.set(key, []).get(key)!).push(c);
  for (const c of connections) {
    add(byPart, c.male, c);
    if (c.female !== c.male) add(byPart, c.female, c);
    const [a, b] = [bodyOf[c.male], bodyOf[c.female]];
    add(byBody, a, c);
    if (b !== a) add(byBody, b, c);
    if (a !== b && (c.kind === 'revolute' || c.kind === 'ball' || c.kind === 'slide')) {
      (neighbours.get(a) ?? neighbours.set(a, new Set()).get(a)!).add(b);
      (neighbours.get(b) ?? neighbours.set(b, new Set()).get(b)!).add(a);
    }
  }
  const near = cylindersNear(cyls);
  // The hinges made slides below. Each still turns its part across another axle, so it still counts as
  // the hinge a linkage swings that part on (see linked), whichever axle comes first in the model: the
  // 8855 Prop Plane's elevator rod, whose hinge had become a slide on an axle before it, was held fast.
  const made = new Set<Connection>();
  // Also a crank's stub: the axle end of a connector whose body turns in the frame, and only there, on one line that the
  // stub stands out from (a steering crank, its stub out to the link's hub). A universal joint may drive it on that line,
  // and then it may turn in a body that itself turns on the frame (a rocking front axle, the 42122); without one, such a
  // body is a piece of a hinge (the 42123's doors), and no crank. As the crank swings, what the link holds at one height
  // must slide along the stub. And the stub of a hub that itself rides on such a stub, in the link it carries.
  const stubs = cyls.filter((c) => c.gender === 'M' && roles[c.part] !== 'axle' && roles[c.part] !== 'motor' && c.secs.every((s) => s.shape === 'A'));
  const onStub = new Set<number>(); // the bodies made to slide on a stub
  const turnsOnFrame = (body: number) => (byBody.get(body) ?? []).some((c) => c.kind === 'revolute' && (bodyOf[c.male] === 0 || bodyOf[c.female] === 0));
  const standsOut = (stub: WorldCylinder) => {
    const own = bodyOf[stub.part];
    const beside = (c: Connection) => Math.max(...[c.from, c.to].map((p) => new Vector3().subVectors(p, stub.start).cross(stub.dir).length())) >= AXIS_TOLERANCE;
    const hinges = (byBody.get(own) ?? []).filter((c) => bodyOf[c.male] !== bodyOf[c.female] && (beside(c) || (c.male !== stub.part && c.female !== stub.part)));
    const turning = hinges.filter((c) => c.kind === 'revolute');
    const driven = hinges.some((c) => c.kind === 'coupling');
    if (!turning.some((c) => { const other = otherBody(c, own, bodyOf); return other === 0 || (driven && turnsOnFrame(other)); }) || !hinges.every((c) => c.kind === 'revolute' || c.kind === 'coupling')) return false;
    const { from, to } = turning[0];
    const dir = new Vector3().subVectors(to, from).normalize();
    const offLine = (p: Vector3) => new Vector3().subVectors(p, from).cross(dir).length();
    return Math.abs(dir.dot(stub.dir)) < 1e-3 && hinges.every((c) => offLine(c.from) < AXIS_TOLERANCE && offLine(c.to) < AXIS_TOLERANCE) && offLine(stub.start.clone().addScaledVector(stub.dir, new Vector3().subVectors(from, stub.start).dot(stub.dir))) < AXIS_TOLERANCE;
  };
  const isStub = new Set(stubs);
  const stub = (c: WorldCylinder) => isStub.has(c);
  for (const axle of [...cyls.filter((c) => c.gender === 'M' && roles[c.part] === 'axle'), ...stubs.filter(standsOut), ...stubs.filter((c) => !standsOut(c))]) {
    if (stub(axle) && !standsOut(axle) && !onStub.has(bodyOf[axle.part])) continue;
    const length = axle.secs.reduce((sum, sec) => sum + sec.length, 0);
    const at = (p: Vector3) => new Vector3().subVectors(p, axle.start).dot(axle.dir);
    // The parts on the axle, each with where it lies along it.
    const spans = new Map<number, [number, number]>();
    for (const c of near(axle)) {
      if (c.part === axle.part) continue;
      const overlap = axialOverlap(axle, c);
      if (!overlap) continue;
      const [lo, hi] = [at(overlap.from), at(overlap.to)].sort((x, y) => x - y);
      const span = spans.get(c.part);
      spans.set(c.part, span ? [Math.min(span[0], lo), Math.max(span[1], hi)] : [lo, hi]);
    }
    const shaft = bodyOf[axle.part];
    const onAxle = (c: Connection) => Math.max(...[c.from, c.to].map((p) => new Vector3().subVectors(p, axle.start).cross(axle.dir).length())) < AXIS_TOLERANCE;
    // Parts that turn on it, and of those, the ones a linkage works.
    const turning = (part: number) => bodyOf[part] !== shaft && (byPart.get(part) ?? []).some((c) => c.kind === 'revolute' && c.male === axle.part && c.female === part);
    // Whether a body joins back up with the shaft's through joints, other than through `not`.
    const joinsShaft = (start: number, not: number) => {
      const seen = new Set([start, not]);
      const queue = [start];
      while (queue.length) {
        const body = queue.shift()!;
        if (body === shaft) return true;
        for (const next of neighbours.get(body) ?? []) {
          if (!seen.has(next)) {
            seen.add(next);
            queue.push(next);
          }
        }
      }
      return false;
    };
    const linked = (part: number) =>
      (byBody.get(bodyOf[part]) ?? []).some((c) => {
        if (c.kind !== 'revolute' && !made.has(c)) return false;
        const [a, b] = [bodyOf[c.male], bodyOf[c.female]];
        const other = a === bodyOf[part] ? b : b === bodyOf[part] ? a : -1;
        const across = new Vector3().subVectors(c.to, c.from).normalize().cross(axle.dir).length() > 0.5;
        if (!across && other >= 0 && carried(c, other, bodyOf[part])) return true;
        return other >= 0 && other !== bodyOf[part] && other !== shaft && across && joinsShaft(other, bodyOf[part]) && canSwing(c, other);
      });
    // On a stub, a part also slides where a link carries it: the hinge c to the link lies beside the stub,
    // along it, and the link swings on a third body about an axis across the stub (a steering link's beam,
    // which the steering arms carry back a little as they swing).
    const carried = (c: Connection, link: number, own: number) =>
      stub(axle) && c.kind === 'revolute' && link !== own && link !== shaft && !onAxle(c) &&
      (byBody.get(link) ?? []).some((h) => {
        const third = bodyOf[h.male] === link ? bodyOf[h.female] : bodyOf[h.male];
        return h.kind === 'revolute' && ![own, link, shaft].includes(third) && new Vector3().subVectors(h.to, h.from).normalize().cross(axle.dir).length() > 0.5 && joinsShaft(third, link);
      });
    // Whether the part's body can really swing about the hinge c on `other`, as it rides the
    // axle. If `other` turns on the shaft itself (by a joint straight between their bodies),
    // `other` can only turn about that joint's axis against the shaft; the swing on top of
    // that must leave the part turning about the axle and sliding along it, and nothing else.
    // Where it can't (a beam hinged on the frame that the shaft turns in, with the shaft
    // through it), the shaft holds the part where it is: the part only turns on the axle.
    // Where `other` is joined to the shaft only through other bodies, it may move as the
    // linkage lets it, and the part is taken to swing.
    const canSwing = (hinge: Connection, other: number) => {
      const bearings = (byBody.get(shaft) ?? []).filter((k) => (k.kind === 'revolute' || k.kind === 'rigid') && [bodyOf[k.male], bodyOf[k.female]].sort().join() === [shaft, other].sort().join());
      if (!bearings.length) return true;
      // Each joint as a turn about a line, written as how a body turning about it at 1 radian
      // per second moves: its turn, and the speed of the point at the axle's start.
      const twist = (k: Connection) => {
        const dir = new Vector3().subVectors(k.to, k.from).normalize();
        return [...dir.toArray(), ...new Vector3().subVectors(k.from, axle.start).cross(dir).toArray()];
      };
      // How the part may move on the axle (turning about it, sliding along it), and how
      // `other` may move on the shaft: one bearing's turn, if all its bearings turn about the
      // one line, and none if not (or if one is rigid).
      const allowed = [[...axle.dir.toArray(), 0, 0, 0], [0, 0, 0, ...axle.dir.toArray()]];
      const turn = twist(bearings[0]);
      const same = (t: number[], sign: number) => t.every((x, i) => Math.abs(x - sign * turn[i]) < (i < 3 ? 0.01 : 1));
      const oneLine = bearings.every((k) => k.kind === 'revolute' && (same(twist(k), 1) || same(twist(k), -1)));
      if (oneLine) allowed.push(turn);
      // The swing can happen if it's made of those: take each away from it in turn (as
      // they're made at right angles to each other), and see that nothing is left.
      const swing = twist(hinge);
      const basis: number[][] = [];
      for (const v of allowed) {
        const w = basis.reduce((acc, b) => { const dot = acc.reduce((sum, x, i) => sum + x * b[i], 0); return acc.map((x, i) => x - dot * b[i]); }, v.slice());
        const size = Math.hypot(...w);
        if (size > 1e-6) basis.push(w.map((x) => x / size));
      }
      const left = basis.reduce((acc, b) => { const dot = acc.reduce((sum, x, i) => sum + x * b[i], 0); return acc.map((x, i) => x - dot * b[i]); }, swing);
      return Math.hypot(...left) < 1e-3 * Math.hypot(...swing);
    };
    const done = new Set<number>();
    for (const [part] of spans) {
      if (done.has(part) || !turning(part) || !linked(part)) continue;
      // The stack of turning parts touching it, and the room either side of the stack.
      const stack = [part];
      let [lo, hi] = spans.get(part)!;
      let grew = true;
      while (grew) {
        grew = false;
        for (const [other, [a, b]] of spans) {
          if (stack.includes(other) || a > hi + TOUCH || b < lo - TOUCH || !turning(other)) continue;
          stack.push(other);
          [lo, hi] = [Math.min(lo, a), Math.max(hi, b)];
          grew = true;
        }
      }
      for (const p of stack) done.add(p);
      // Not the frame, nor a body held on the axle elsewhere too (the frame, or a tail boom, with
      // a shaft turning in a row of its holes): those hold the axle, rather than ride on it.
      const bodies = new Set(stack.map((p) => bodyOf[p]));
      if (bodies.has(0) || [...spans.keys()].some((p) => bodies.has(bodyOf[p]) && !stack.includes(p))) continue;
      // On a stub the part may reach past the free end by half its length; the stub's other end is its connector.
      const past = stub(axle) ? (hi - lo) / 2 : 0;
      const free = past && at(new Vector3().setFromMatrixPosition(parts[axle.part].matrix)) > length / 2 ? 0 : 1;
      let [below, above] = [lo + (free === 0 ? past : 0), length - hi + (free === 1 ? past : 0)];
      for (const [other, [a, b]] of spans) {
        if (stack.includes(other)) continue;
        if (b <= lo + TOUCH) below = Math.min(below, Math.max(0, lo - b));
        else if (a >= hi - TOUCH) above = Math.min(above, Math.max(0, a - hi));
        else [below, above] = [0, 0]; // something else round the axle in the stack's way
      }
      // Nor past a stop on the axle itself (an axle with a stop's flange).
      for (const [a, b] of axleStops(axle)) {
        if (b <= lo + TOUCH) below = Math.min(below, Math.max(0, lo - b));
        else if (a >= hi - TOUCH) above = Math.min(above, Math.max(0, a - hi));
        else [below, above] = [0, 0];
      }
      // The link that a hub on a crank's stub carries on its own stub, clamped there by a bush with no room drawn: the
      // steering arms still carry it back as they swing (the 42122's by 1.3 LDU at its stop), and only the parts'
      // clearance lets them. Held there, the steering fits exactly only as built, and the axle rocks in its place.
      if (below + above < TOUCH && stub(axle) && onStub.has(shaft)) [below, above] = [CLEARANCE, CLEARANCE];
      if (below + above < TOUCH) continue;
      for (const c of byBody.get(shaft) ?? []) {
        if (c.kind !== 'revolute' || !onAxle(c)) continue;
        const [a, b] = [bodyOf[c.male], bodyOf[c.female]];
        if (!((a === shaft && bodies.has(b)) || (b === shaft && bodies.has(a)))) continue;
        // How far the axle may slide against the part, along from -> to.
        const way = new Vector3().subVectors(c.to, c.from).dot(axle.dir) >= 0 ? 1 : -1;
        const room: [number, number] = a === shaft ? [-above, below] : [-below, above];
        made.add(c);
        if (stub(axle)) onStub.add(a === shaft ? b : a);
        c.kind = 'slide';
        c.turns = true;
        // Held where it is built, as a shock absorber's spring holds its slide (see
        // Joint.springHeld): a part turning on an axle stays put along it by friction, and slides
        // only when a drag can't go otherwise (the 8002's tail on its 10L axle, which a drag of
        // the shell slid 33 LDU and left there).
        c.springHeld = !stub(axle);
        c.extents = { male: [0, 0], female: way > 0 ? room : [-room[1], -room[0]], overlap: 0 };
      }
      // The stack's parts, each turning against the next.
      const ordered = stack.slice().sort((x, y) => spans.get(x)![0] - spans.get(y)![0]);
      for (let k = 1; k < ordered.length; k++) {
        const [x, y] = [ordered[k - 1], ordered[k]];
        if (bodyOf[x] === bodyOf[y]) continue;
        const point = (t: number) => axle.start.clone().addScaledVector(axle.dir, t);
        result.push({ male: x, female: y, kind: 'revolute', from: point(spans.get(x)![0]), to: point(spans.get(y)![1]) });
      }
    }
  }
  return result;
}

// An axle that a linkage slides in the holes it turns in (the orchestrator's ruling of 2026-12-22):
// the 42113's landing gear, whose red 6L axle, connector and 8L axle, one rod, slide in the
// fuselage's holes, as the actuator pushes, and turn the legs' crank through a link.
// Anywhere else an axle in round holes only turns, and stays where it is built along them: bushes, or
// friction, hold it, and a slide read for each would let half a model's shafts wander (which is why
// a function's first step has to name one that slides, see slidesAsked). Here the parts themselves
// say that it slides. A pin across the axle joins it to links that lead back to the body whose holes
// it lies in over two more hinge lines, all one way: the pin would swing the links out of their
// plane if the axle turned, so it can't turn; and if it can't slide either, the three hinge lines are
// a triangle and nothing of it can move. Over more lines than that the linkage moves with the axle
// still, and says nothing of a slide. And it must have ROOM on its line, or it is a brace.
// The rod may end in a ball too (the 42105's sails, whose push rod works the jib's boom through a
// ball joint at its front end): a ball lets the rod slide and turn, and says nothing against it.
// Or the pin is in a part that turns on the rod's own line, a swivel, so that the rod turns freely in
// the linkage as it is slid: the 9396 Helicopter's rotor mast, which a lever in the cockpit lifts by a
// bell crank and a link, to tilt the blades. What else the rod carries on its line (the rotor's hub,
// which stays up as the mast slides in it) says nothing against it.
// Its hinges in the holes become slides that turn, for as far as the axle stays in each hole; what
// it carries stops against the holes as any parts that meet do (see collisions.ts).
// Returns the bodies made to slide.
const ROOM = 10; // LDU, half a hole: less is only play
export function slidersOnRods(roles: string[], cyls: WorldCylinder[], connections: Connection[], bodyOf: number[]): number[] {
  const byBody = betweenBodies(connections, bodyOf);
  const found: number[] = [];
  // Whether a linkage works the rod `body` along its hinge `first`, back to the body that holds it there.
  const worked = (body: number, own: Connection[], first: Connection): boolean => {
    const line = wayOf(first);
    const holder = bodyOf[first.female];
    const onRod = (c: Connection) => oneWay(wayOf(c), line) && oneLine(c.from, first.from, line);
    const bearings = own.filter((c) => otherBody(c, body, bodyOf) === holder);
    if (!bearings.every((c) => c.kind === 'revolute' && bodyOf[c.male] === body && roles[c.male] === 'axle' && onRod(c))) return false;
    const others = own.filter((c) => !bearings.includes(c));
    // Whether the hinges `pins` of the body `at` are one across the rod, that leads back to the holder.
    const leadsBack = (at: number, pins: Connection[]) => {
      if (!pins.length || pins.some((c) => c.kind !== 'revolute')) return false;
      const way = wayOf(pins[0]);
      return across(way, line) && pins.every((c) => oneWay(wayOf(c), way) && oneLine(c.from, pins[0].from, way)) && closesTriangle(byBody, bodyOf, at, pins, holder);
    };
    if (others.every((c) => c.kind === 'revolute' || c.kind === 'ball') && leadsBack(body, others.filter((c) => c.kind === 'revolute'))) return true;
    // Or by a swivel on the line of a rod in the frame's holes, where all the rod carries is on that line, or
    // a ball, and none of it is joined to the frame itself: that would be one more bearing of a shaft, or a
    // universal joint in it.
    if (holder !== 0 || !others.every((c) => c.kind === 'ball' || ((c.kind === 'revolute' || c.kind === 'slide') && onRod(c)))) return false;
    if (others.some((c) => byBody.get(otherBody(c, body, bodyOf))!.some((k) => bodyOf[k.male] === 0 || bodyOf[k.female] === 0))) return false;
    return others.some((c) => {
      const swivel = otherBody(c, body, bodyOf);
      return c.kind === 'revolute' && leadsBack(swivel, byBody.get(swivel)!.filter((k) => otherBody(k, swivel, bodyOf) !== body));
    });
  };
  for (const [body, own] of byBody) {
    if (body === 0) continue;
    // The axle's hinge that is its bearing: the first whose holder the linkage leads back to.
    const inHoles = own.filter((c) => c.kind === 'revolute' && bodyOf[c.male] === body && roles[c.male] === 'axle');
    const first = inHoles.find((c, i) => inHoles.findIndex((k) => bodyOf[k.female] === bodyOf[c.female]) === i && worked(body, own, c));
    if (!first) continue;
    const line = wayOf(first);
    const holder = bodyOf[first.female];
    const bearings = own.filter((c) => otherBody(c, body, bodyOf) === holder);

    // Where a part's cylinders of one gender lie on the axle's line, from the first bearing's start.
    const spans = (part: number, gender: 'M' | 'F'): [number, number][] =>
      cyls.filter((k) => k.part === part && k.gender === gender && oneWay(k.dir, line) && oneLine(k.start, first.from, line)).map((k) => {
        const a = new Vector3().subVectors(k.start, first.from).dot(line);
        const b = a + Math.sign(k.dir.dot(line)) * k.secs.reduce((sum, sec) => sum + sec.length, 0);
        return [Math.min(a, b), Math.max(a, b)];
      });
    // The room between what the axle carries (a bush, a connector) and the holes it lies in.
    const carried = bodyOf.flatMap((b, i) => (b === body ? spans(i, 'F') : []));
    const holes = [...new Set(bearings.map((c) => c.female))].flatMap((p) => spans(p, 'F'));
    let [down, up] = [Infinity, Infinity];
    for (const [a, b] of carried) {
      for (const [c, d] of holes) {
        if (c >= b - 0.5) up = Math.min(up, c - b);
        else if (d <= a + 0.5) down = Math.min(down, a - d);
        else [down, up] = [0, 0];
      }
    }
    if (Math.max(down, up) < ROOM) continue;

    found.push(body);
    for (const c of bearings) {
      // The axle's own length and this hole's, along from -> to (see slideRange).
      const way = wayOf(c).dot(line) >= 0 ? 1 : -1;
      const start = new Vector3().subVectors(c.from, first.from).dot(line);
      const along = (part: number, gender: 'M' | 'F'): [number, number] => {
        const length = c.from.distanceTo(c.to);
        const own = spans(part, gender).map((ends) => ends.map((x) => way * (x - start)).sort((x, y) => x - y)).find(([lo, hi]) => lo < length && hi > 0);
        return own ? [own[0], own[1]] : [0, length];
      };
      c.kind = 'slide';
      c.turns = true;
      c.extents = { male: along(c.male, 'M'), female: along(c.female, 'F'), overlap: 0 };
    }
  }
  return found;
}

// The cylinders that may overlap a given one along its axis (see axialOverlap), in their order:
// those whose boxes, grown by a hair, meet its box. Each cylinder is filed in a grid of 40 LDU
// cells by its box, once.
function cylindersNear(cyls: WorldCylinder[]): (c: WorldCylinder) => WorldCylinder[] {
  const CELL = 40;
  const GROW = 2; // LDU: more than an axis may be off another's and still be on it
  const box = (c: WorldCylinder) => {
    const end = c.start.clone().addScaledVector(c.dir, c.secs.reduce((sum, s) => sum + s.length, 0));
    return [Math.min(c.start.x, end.x) - GROW, Math.min(c.start.y, end.y) - GROW, Math.min(c.start.z, end.z) - GROW, Math.max(c.start.x, end.x) + GROW, Math.max(c.start.y, end.y) + GROW, Math.max(c.start.z, end.z) + GROW];
  };
  const cells = (b: number[]) => {
    const keys: string[] = [];
    for (let x = Math.floor(b[0] / CELL); x <= Math.floor(b[3] / CELL); x++)
      for (let y = Math.floor(b[1] / CELL); y <= Math.floor(b[4] / CELL); y++) for (let z = Math.floor(b[2] / CELL); z <= Math.floor(b[5] / CELL); z++) keys.push(`${x},${y},${z}`);
    return keys;
  };
  const grid = new Map<string, number[]>();
  cyls.forEach((c, i) => {
    for (const k of cells(box(c))) (grid.get(k) ?? grid.set(k, []).get(k)!).push(i);
  });
  return (c) => {
    const found = new Set<number>();
    for (const k of cells(box(c))) for (const i of grid.get(k) ?? []) found.add(i);
    return [...found].sort((a, b) => a - b).map((i) => cyls[i]);
  };
}

// A part riding in round holes on two or more parallel axles, all gripped by one other body,
// slides along them, if a linkage works it that way (a telescopic fork: the 42063's top piece
// rides on the two leg axles that the lower fork grips, and the fork's ball at the top and the
// suspension arm's ball at the bottom close a loop that can only move if it slides). Two hinges
// on two lines would hold it fast (see groupIntoBodies), so this comes before the bodies are
// found. The test of need is the single axle's: the rider joins back to the axles' body through
// a hinge across them (or a ball) on another body. Its travel is what every axle allows: the
// parts either side of it on each axle, and the axles' stops. Turns those hinges into slides
// along the axles, which don't turn.
// Axles that nothing grips, each turning in the rider's holes and in one other body's, are rails
// too, where the rider carries a gear on a rack of that body along them: the rack and its gear are
// the need (the 8865 Test Car's seats, each on two loose axles in the floor, moved by a knob).
export function slidingOnParallelAxles(roles: string[], frameRoles: string[], cyls: WorldCylinder[], connections: Connection[], count: number): void {
  const TOUCH = 0.5; // LDU: parts along an axle this close touch
  const CLEARANCE = 2; // LDU, 0.6 mm: what a link clamped on a steering hub's stub still gives along it
  const group = rigidGroups(count, connections);
  const axles = cyls.filter((c) => c.gender === 'M' && roles[c.part] === 'axle');
  const onLine = (axle: WorldCylinder, c: Connection) => Math.max(...[c.from, c.to].map((p) => new Vector3().subVectors(p, axle.start).cross(axle.dir).length())) < AXIS_TOLERANCE;
  // Each rider and holder (by their groups), with the axles the rider turns on.
  const rides = new Map<string, { rider: number; holder: number; axles: WorldCylinder[]; loose?: boolean }>();
  // Each part's connections, and each group's, in the connections' order, found once: the loops
  // below looked through every connection for each axle, and for each group a search reached
  // (joinsHolder, 7 s of the 42082's reading). What kind each is is read when it's used, as before:
  // the loop at the end turns hinges into slides as it goes.
  const ofPart = new Map<number, Connection[]>();
  const ofGroup = new Map<number, Connection[]>();
  const add = (index: Map<number, Connection[]>, key: number, c: Connection) => {
    if (!index.has(key)) index.set(key, []);
    index.get(key)!.push(c);
  };
  for (const c of connections) {
    add(ofPart, c.male, c);
    if (c.female !== c.male) add(ofPart, c.female, c);
    add(ofGroup, group[c.male], c);
    if (group[c.female] !== group[c.male]) add(ofGroup, group[c.female], c);
  }
  for (const axle of axles) {
    const holder = group[axle.part];
    for (const c of ofPart.get(axle.part) ?? []) {
      if (c.kind !== 'revolute' || !onLine(axle, c)) continue;
      const other = c.male === axle.part ? c.female : c.female === axle.part ? c.male : -1;
      if (other < 0 || group[other] === holder) continue;
      const key = `${group[other]} ${holder}`;
      if (!rides.has(key)) rides.set(key, { rider: group[other], holder, axles: [] });
      const ride = rides.get(key)!;
      if (!ride.axles.includes(axle)) ride.axles.push(axle);
    }
  }
  // The group the frame will be: the one with the most structure parts (see groupIntoBodies).
  const structure = new Map<number, number>();
  for (let i = 0; i < count; i++) if (frameRoles[i] === 'structure') structure.set(group[i], (structure.get(group[i]) ?? 0) + 1);
  const frame = [...structure].reduce((a, b) => (b[1] > a[1] ? b : a), [-1, 0])[0];
  // The loose rails. The other body of a connection from the body `g`, and the riders found.
  const otherOf = (c: Connection, g: number) => (group[c.male] === g ? group[c.female] : group[c.male]);
  const joined = (g: number) => (ofGroup.get(g) ?? []).filter((c) => group[c.male] !== group[c.female]);
  const gears = cyls.some((c) => c.face) ? findGears(cyls, group) : [];
  // Whether `rider` carries a gear, on a hinge of its own, that a rack of `holder` along `way` meshes.
  const driven = (rider: number, holder: number, way: Vector3) =>
    gears.some((rack) => {
      if (!rack.face || rack.body !== holder || rack.axis.clone().cross(way).length() > 0.01) return false;
      return gears.some((g) => {
        if (g.face || !rackMesh(g, rack)) return false;
        const holds = joined(g.body).filter((c) => c.kind === 'revolute').map((c) => otherOf(c, g.body));
        return holds.includes(rider) && !holds.includes(holder);
      });
    });
  if (gears.some((g) => g.face)) {
    for (const axle of axles) {
      const g = group[axle.part];
      const holes = joined(g);
      if (!holes.length || !holes.every((c) => c.kind === 'revolute' && onLine(axle, c))) continue;
      const bodies = [...new Set(holes.map((c) => otherOf(c, g)))];
      if (bodies.length !== 2) continue;
      for (const [rider, holder] of [bodies, bodies.slice().reverse()]) {
        if (rider === frame || joined(rider).some((c) => otherOf(c, rider) === holder) || !driven(rider, holder, axle.dir)) continue;
        const key = `${rider} ${holder} loose`;
        if (!rides.has(key)) rides.set(key, { rider, holder, axles: [], loose: true });
        rides.get(key)!.axles.push(axle);
      }
    }
  }
  for (const { rider, holder, axles: on, loose } of rides.values()) {
    if (on.length < 2 || (rider === frame && loose)) continue;
    // Where the frame has the holes, it is the axles that move (the 42115's rear spoiler, lifted on two
    // upright axles).
    const [moving, still] = rider === frame ? [holder, rider] : [rider, holder];
    const ref = on[0].dir;
    if (on.some((a) => new Vector3().crossVectors(a.dir, ref).length() > 1e-3)) continue;
    const lines = on.filter((a, k) => !on.slice(0, k).some((b) => new Vector3().subVectors(a.start, b.start).cross(ref).length() < AXIS_TOLERANCE));
    if (lines.length < 2) continue;
    // Every hinge between the two must be on those axles, or the rider is held some other way. (On
    // loose axles the two have none: the hinges are between the rider and the axles.)
    const holding = loose ? on.map((a) => group[a.part]) : [holder];
    const between = connections.filter((c) => c.kind === 'revolute' && ((group[c.male] === rider && holding.includes(group[c.female])) || (group[c.female] === rider && holding.includes(group[c.male]))));
    if (!between.every((c) => on.some((a) => onLine(a, c)))) continue;
    // A pin that turns on one line in both is a hinge between them too, on that line (the 42100's
    // boom turntables, on two axles and two pins across them).
    const pinned = (ofGroup.get(moving) ?? []).some((c) => {
      const pin = group[c.male] === moving ? group[c.female] : group[c.male];
      if (c.kind !== 'revolute' || pin === moving || pin === still) return false;
      const way = new Vector3().subVectors(c.to, c.from).normalize();
      return (ofGroup.get(pin) ?? []).some((d) => d.kind === 'revolute' && (group[d.male] === still || group[d.female] === still) && Math.max(...[d.from, d.to].map((p) => new Vector3().subVectors(p, c.from).cross(way).length())) < AXIS_TOLERANCE);
    });
    if (rider === frame && pinned) continue;
    // The test of need: a hinge across the axles, or a ball, from the rider to another body
    // that joins back to the holder without the rider.
    const joinsHolder = (start: number) => {
      const seen = new Set([start, moving]);
      const queue = [start];
      while (queue.length) {
        const g = queue.shift()!;
        if (g === still) return true;
        for (const c of ofGroup.get(g) ?? []) {
          if (c.kind !== 'revolute' && c.kind !== 'ball' && c.kind !== 'slide') continue;
          const [a, b] = [group[c.male], group[c.female]];
          const next = a === g ? b : b === g ? a : -1;
          if (next >= 0 && !seen.has(next)) {
            seen.add(next);
            queue.push(next);
          }
        }
      }
      return false;
    };
    const linked = (ofGroup.get(moving) ?? []).some((c) => {
      if (c.kind !== 'ball' && c.kind !== 'revolute') return false;
      const [a, b] = [group[c.male], group[c.female]];
      const other = a === moving ? b : b === moving ? a : -1;
      if (other < 0 || other === moving || other === still) return false;
      if (c.kind === 'revolute' && new Vector3().subVectors(c.to, c.from).normalize().cross(ref).length() <= 0.5) return false;
      return joinsHolder(other);
    });
    if (!linked && !loose) continue;
    // The room either side of the rider on each axle, measured along the first axle's way.
    let [below, above] = [Infinity, Infinity];
    for (const axle of on) {
      const length = axle.secs.reduce((sum, sec) => sum + sec.length, 0);
      const at = (p: Vector3) => new Vector3().subVectors(p, axle.start).dot(axle.dir);
      const spans = new Map<number, [number, number]>();
      for (const c of cyls) {
        if (c.part === axle.part) continue;
        const overlap = axialOverlap(axle, c);
        if (!overlap) continue;
        const [lo, hi] = [at(overlap.from), at(overlap.to)].sort((x, y) => x - y);
        const span = spans.get(c.part);
        spans.set(c.part, span ? [Math.min(span[0], lo), Math.max(span[1], hi)] : [lo, hi]);
      }
      const mine = [...spans].filter(([p]) => group[p] === rider).map(([, s]) => s);
      if (!mine.length) continue;
      const [lo, hi] = [Math.min(...mine.map((s) => s[0])), Math.max(...mine.map((s) => s[1]))];
      let [down, up] = [lo, length - hi];
      for (const [other, [a, b]] of spans) {
        if (group[other] === rider) continue;
        if (b <= lo + TOUCH) down = Math.min(down, Math.max(0, lo - b));
        else if (a >= hi - TOUCH) up = Math.min(up, Math.max(0, a - hi));
        else [down, up] = [0, 0];
      }
      for (const [a, b] of axleStops(axle)) {
        if (b <= lo + TOUCH) down = Math.min(down, Math.max(0, lo - b));
        else if (a >= hi - TOUCH) up = Math.min(up, Math.max(0, a - hi));
        else [down, up] = [0, 0];
      }
      if (axle.dir.dot(ref) < 0) [down, up] = [up, down];
      [below, above] = [Math.min(below, down), Math.min(above, up)];
    }
    if (!(below + above >= TOUCH)) continue;
    const measured: Connection[] = [];
    for (const c of between) {
      // One line, its travel once (see findJoints): said for each of the rider's holes on a line, it
      // came out longer by the distance between the holes (the 42000 Grand Prix Racer's 5.8 LDU
      // as 45.8).
      const dir = new Vector3().subVectors(c.to, c.from).normalize();
      if (measured.some((m) => new Vector3().subVectors(m.from, c.from).cross(dir).length() < AXIS_TOLERANCE)) {
        c.kind = 'slide';
        continue;
      }
      measured.push(c);
      // How far the axles may slide against the rider, along from -> to.
      const way = new Vector3().subVectors(c.to, c.from).dot(ref) >= 0 ? 1 : -1;
      const room: [number, number] = group[c.male] !== rider ? [-above, below] : [-below, above];
      c.kind = 'slide';
      c.extents = { male: [0, 0], female: way > 0 ? room : [-room[1], -room[0]], overlap: 0 };
    }
  }
}
