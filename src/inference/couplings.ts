// Couplings: joins that pass turning from one shaft to another, not hinges. Universal joints,
// grooved and nudged balls in wheel hubs, crank webs, and a planetary wheel hub's reduction.

import { Vector3 } from 'three';
import type { ConnectionTable } from '../connections.ts';
import { PlacedPart, type PlacedPath } from '../ldr.ts';
import type { Cable, Connection, Coupling, Joint } from '../mechanism.ts';
import { BALL_TOLERANCE } from './fits.ts';
import { guidesOf } from './ropes.ts';
import { BALL_LINE, rigidGroups, type WorldCylinder } from './shared.ts';

// A nudged ball (see groovedBalls) keeps its ball joint only where it's needed: where its shaft,
// or the part it sits in, has nothing else to hold it (a half shaft, a universal joint at its
// other end). Where both turn in bearings of their own, on axes through the ball (a drive shaft
// joined at an angle to another, as an official bucket wheel excavator's are), the joint would
// tie them a second way, which shafts built a hair out of line can't keep: they locked.
// But one ball stays for a part such a shaft turns in, where that part hangs on a single hinge and
// has nothing else but the shafts: it is then the balls that keep it from swinging. That excavator's
// three upright shafts turn, at the top, in one row of connectors on the axle at the boom's pivot;
// with every ball gone, its motor swung that row round and turned neither the slewing ring nor
// the tracks. One ball holds it; a second would lock it again.
export function dropBallsInBearings(joints: Joint[], joined: { partA: number; partB: number; center: Vector3 }[], roles: string[], bodyOf: number[]) {
  const turnsThrough = (body: number, center: Vector3) =>
    joints.some((j) => {
      if (j.kind !== 'revolute' || (j.bodyA !== body && j.bodyB !== body)) return false;
      const dir = new Vector3().subVectors(j.to, j.from).normalize();
      const rel = new Vector3().subVectors(center, j.from);
      return rel.addScaledVector(dir, -rel.dot(dir)).length() < BALL_LINE;
    });
  const shafts = new Set(joined.flatMap(({ partA, partB }) => [bodyOf[partA], bodyOf[partB]]));
  const otherEnd = (j: Joint, body: number) => (j.bodyA === body ? j.bodyB : j.bodyA);
  const jointsOf = (body: number) => joints.filter((j) => j.bodyA === body || j.bodyB === body);
  const hangsOnOneHinge = (body: number) => {
    const own = jointsOf(body).filter((j) => !shafts.has(otherEnd(j, body)));
    return own.length === 1 && own[0].kind === 'revolute';
  };
  const held = new Set<number>(); // the parts so hung that a ball kept holds already
  for (const { partA, partB, center } of joined) {
    if (roles[partA] !== 'nudged ball') continue;
    const [a, b] = [bodyOf[partA], bodyOf[partB]];
    if (!turnsThrough(a, center) || !turnsThrough(b, center)) continue;
    const k = joints.findIndex((j) => j.kind === 'ball' && [j.bodyA, j.bodyB].includes(a) && [j.bodyA, j.bodyB].includes(b) && j.from.distanceTo(center) < BALL_LINE);
    if (k < 0) continue;
    const housings = [a, b].flatMap((shaft) => jointsOf(shaft).filter((j) => j.kind === 'revolute').map((j) => otherEnd(j, shaft)));
    const hung = housings.filter((h) => !shafts.has(h) && !held.has(h) && hangsOnOneHinge(h));
    if (hung.length) for (const h of hung) held.add(h);
    else joints.splice(k, 1);
  }
}

// The end that goes with each universal joint's cross, and where its fork's centre is in the end's own
// coordinates: the cross's centre lies there however the joint is bent.
const OLD_END = { end: '3712.dat', centre: new Vector3(0, 0, -30) };
const FORKS: Record<string, { end: string; centre: Vector3 }> = {
  '62519.dat': { end: '62520.dat', centre: new Vector3() },
  '3326.dat': OLD_END,
  '3326a.dat': OLD_END,
  '3326b.dat': OLD_END,
};

// A universal joint's centre is a cross whose two arms turn in the ends of two shafts. As two
// hinges, the cross would lock the joint solid if the model's shafts miss its middle by a
// fraction of an LDU, as built models do. What the joint does is pass turning from one shaft
// to the other, so that's what Kinebrick models: the cross is fixed to the first end, its
// other arm lets go of the second end, and the two shafts turn together (see Coupling).
// Replaces those connections in `connections` with a coupling (which only says the two ends
// are attached); returns the pairs of ends it couples.
export function universalJoints(parts: PlacedPart[], roles: string[], cyls: WorldCylinder[], connections: Connection[]) {
  const joined: { partA: number; partB: number; center: Vector3; axisA: Vector3; axisB: Vector3 }[] = [];
  const axisOfEnd = (end: number) => cyls.find((c) => c.part === end && c.secs.some((s) => s.shape === 'A'))?.dir.clone() ?? new Vector3(0, 0, 1);
  const base = (name: string) => name.replace(/^.* - /, '');
  const centreOf = (i: number) => new Vector3().setFromMatrixPosition(parts[i].matrix);
  // The ends a cross's arms turn in. Where they aren't two: a 62519 cross between two 62520 ends is a
  // universal joint when each end's fork centre lies at the cross's centre, within BALL_TOLERANCE as a
  // ball in its socket: three such parts can be nothing else, so it doesn't matter how far an arm is
  // drawn off its end's pin hole (a joint a file bends by eye: the 42131's blade tilt 3.9 degrees, the
  // 9397's crane 28). In all 286 such ends in the sets the origin is within 0.75 LDU of the centre.
  // So too the older joint, a 3326a or 3326b between two 3712 ends. Read afresh once it had bent, its
  // cross, which moves with its first end, no longer lay in the other end's pin hole, and the joint was
  // lost: the 8275's ripper stood still while its motor turned (its function 8), and the steering columns
  // of the 854, 952, 8448 and 8849, once turned, were cut in two.
  const endsOf = (cross: number, arms: Connection[], endOf: (arm: Connection) => number) => {
    const ends = [...new Set(arms.map(endOf))];
    const fork = FORKS[base(parts[cross].name)];
    if (!fork || ends.length === 2) return ends;
    const atCentre = parts.flatMap((p, i) => (base(p.name) === fork.end && fork.centre.clone().applyMatrix4(p.matrix).distanceTo(centreOf(cross)) <= BALL_TOLERANCE ? [i] : []));
    return atCentre.length === 2 ? atCentre.sort((a, b) => Number(!ends.includes(a)) - Number(!ends.includes(b)) || a - b) : ends;
  };
  // A cross drawn more than once at one centre (decision 538): a file may draw a bent joint's
  // cross once for each end, each copy turned so that its arm reaches its own end (the 8448's
  // steering column, two 3326b at each of its two joints). Each copy then has an arm in one end
  // only, and alone would be left a hinge. Copies whose centres lie within BALL_TOLERANCE of
  // each other are one cross: their arms' ends are joined, and where that gives two ends every
  // copy is fixed to the first end and the two ends are coupled. Of the 11 sets with a 3326b,
  // only the 8448 draws its crosses so.
  const crosses = roles.flatMap((role, i) => (role === 'universal joint' ? [i] : []));
  const doubled = new Set<number>();
  for (const cross of crosses) {
    if (doubled.has(cross)) continue;
    const copies = crosses.filter((other) => centreOf(other).distanceTo(centreOf(cross)) <= BALL_TOLERANCE);
    if (copies.length < 2) continue;
    const arms = connections.filter((c) => c.kind === 'revolute' && (copies.includes(c.male) || copies.includes(c.female)) && !(copies.includes(c.male) && copies.includes(c.female)));
    const ends = endsOf(cross, arms, (c) => (copies.includes(c.male) ? c.female : c.male));
    if (ends.length !== 2) continue;
    for (const copy of copies) doubled.add(copy);
    const center = centreOf(cross);
    for (const c of arms) {
      const end = copies.includes(c.male) ? c.female : c.male;
      if (end === ends[0]) c.kind = 'rigid';
      else connections.splice(connections.indexOf(c), 1);
    }
    for (const copy of copies) if (!connections.some((c) => c.kind === 'rigid' && ((c.male === copy && c.female === ends[0]) || (c.female === copy && c.male === ends[0])))) connections.push({ male: copy, female: ends[0], kind: 'rigid', from: center.clone(), to: center.clone() });
    connections.push({ male: ends[0], female: ends[1], kind: 'coupling', from: center, to: center.clone() });
    joined.push({ partA: ends[0], partB: ends[1], center, axisA: axisOfEnd(ends[0]), axisB: axisOfEnd(ends[1]) });
  }
  roles.forEach((role, cross) => {
    if (role !== 'universal joint' || doubled.has(cross)) return;
    const center = new Vector3().setFromMatrixPosition(parts[cross].matrix);
    const arms = connections.filter((c) => c.kind === 'revolute' && (c.male === cross || c.female === cross));
    const ends = endsOf(cross, arms, (c) => (c.male === cross ? c.female : c.male));
    if (ends.length !== 2) return;
    for (const c of arms) {
      const end = c.male === cross ? c.female : c.male;
      if (end === ends[0]) c.kind = 'rigid';
      else connections.splice(connections.indexOf(c), 1);
    }
    // The cross fixed to its first end, if no arm of it was read in that end's pin hole.
    if (!connections.some((c) => c.kind === 'rigid' && ((c.male === cross && c.female === ends[0]) || (c.female === cross && c.male === ends[0])))) connections.push({ male: cross, female: ends[0], kind: 'rigid', from: center.clone(), to: center.clone() });
    connections.push({ male: ends[0], female: ends[1], kind: 'coupling', from: center, to: center.clone() });
    joined.push({ partA: ends[0], partB: ends[1], center, axisA: axisOfEnd(ends[0]), axisB: axisOfEnd(ends[1]) });
  });
  return joined;
}

// Sockets a grooved ball turns freely in: the Helicopter Rotor Holder (2908), which stays with the
// rods that tilt it while the ball in it turns the rotor above (2906, whose nubs stand in the grooves).
const SMOOTH_SOCKETS = new Set(['2908.dat']);

// A grooved ball (2907) on the end of a driveshaft, in a wheel hub's socket (2999's): ridges
// in the socket fit its grooves, so the hub turns with the shaft, at any angle the ball sits
// at (a constant velocity joint: steered wheels are driven through it). Like a universal
// joint, the ball's connection is replaced with a coupling at the ball's middle, between the
// shaft (the ball's axle hole's axis) and the hub (the axis of its holes through the socket: a
// socket, a sphere, has none of its own), tying only their turning (see Coupling): shaft and
// hub each turn in holes of their own.
//
// A nudged ball (32494) does the same in a portal axle's steering hub (92909), nudges on it
// fitting slots in the socket; but its shaft often hangs on nothing else (a half shaft, a
// universal joint at its other end), so its ball joint is kept as well, where it's needed
// (see dropBallsInBearings).
//
// A socket with no hole of its own through the ball's middle has no axis to turn on, and so
// nothing to couple: the ball turns in it freely, a plain ball joint. The 8mm constant velocity
// joint's ball (52731) is coupled in its own female (52730), whose axle runs through the
// ball's middle, but is plain in the planetary wheel hub's socket (46490c01), which turns with
// its steering upright: a coupling there would tie the half shaft to the upright. Nor is one whose
// socket has no ridges to fit the grooves (see SMOOTH_SOCKETS).
export function groovedBalls(parts: PlacedPart[], roles: string[], cyls: WorldCylinder[], connections: Connection[]) {
  const joined: { partA: number; partB: number; center: Vector3; axisA: Vector3; axisB: Vector3 }[] = [];
  const axisOf = (part: number, shape: string) => cyls.find((c) => c.part === part && c.secs.some((s) => s.shape === shape))?.dir.clone() ?? new Vector3(0, 0, 1);
  // The hole whose axis passes nearest the ball's middle, within BALL_LINE (a model may set
  // the ball a little off it, as lineUpBalls allows).
  const through = (part: number, center: Vector3) => {
    let best: { dir: Vector3; off: number } | null = null;
    for (const c of cyls) {
      if (c.part !== part || c.secs.some((s) => s.shape === 'O')) continue;
      const rel = new Vector3().subVectors(center, c.start);
      const off = rel.addScaledVector(c.dir, -rel.dot(c.dir)).length();
      if (off < BALL_LINE && (!best || off < best.off)) best = { dir: c.dir, off };
    }
    return best ? best.dir.clone() : null;
  };
  for (const c of connections) {
    if (c.kind !== 'ball' || (roles[c.male] !== 'grooved ball' && roles[c.male] !== 'nudged ball') || SMOOTH_SOCKETS.has(parts[c.female].name.replace(/^.* - /, ''))) continue;
    const axisB = through(c.female, c.from);
    if (!axisB) continue;
    if (roles[c.male] === 'grooved ball') c.kind = 'coupling';
    joined.push({ partA: c.male, partB: c.female, center: c.from.clone(), axisA: axisOf(c.male, 'A'), axisB });
  }
  return joined;
}

// A crankshaft built of webs on crank pins (the 8865 Test Car's: 24 tooth gears, joined by axles
// in their round holes), whose middle web is held only by two pins on opposite sides of the main
// axis, is at dead centre always: as the webs either side of it turn on the main axis, the pins
// don't tie their turning together, as in the real crankshaft they do. So those two turn together
// (a coupling, of their turning only). Only so: the middle web has no other joint, and the webs
// either side of it turn on the main axis in one body.
export function crankWebs(joints: Joint[]): Coupling[] {
  const LINE = 1; // LDU
  const dirOf = (j: Joint) => new Vector3().subVectors(j.to, j.from).normalize();
  const parallel = (a: Joint, b: Joint) => Math.abs(dirOf(a).dot(dirOf(b))) > 0.999;
  // How far a point is from a joint's axis.
  const offAxis = (j: Joint, p: Vector3) => {
    const off = new Vector3().subVectors(p, j.from);
    return off.addScaledVector(dirOf(j), -off.dot(dirOf(j))).length();
  };
  const middleOf = (j: Joint) => j.from.clone().add(j.to).multiplyScalar(0.5);
  const jointsOf = (body: number) => joints.filter((j) => j.bodyA === body || j.bodyB === body);
  const other = (j: Joint, body: number) => (j.bodyA === body ? j.bodyB : j.bodyA);
  const found: Coupling[] = [];
  const bodies = new Set(joints.flatMap((j) => [j.bodyA, j.bodyB]));
  for (const middle of bodies) {
    const pins = jointsOf(middle);
    if (middle === 0 || pins.length !== 2 || pins.some((j) => j.kind !== 'revolute') || !parallel(pins[0], pins[1])) continue;
    if (other(pins[0], middle) === other(pins[1], middle) || offAxis(pins[0], pins[1].from) < LINE) continue;
    // The main axis: midway between the two pins.
    const center = middleOf(pins[0]).add(middleOf(pins[1])).multiplyScalar(0.5);
    const d = dirOf(pins[0]);
    const off = new Vector3().subVectors(middleOf(pins[1]), middleOf(pins[0]));
    center.addScaledVector(d, -off.dot(d) / 2);
    // Each pin's web beside the middle one: on the pin, and turning on the main axis.
    const webs = pins.map((pin) => {
      const p = other(pin, middle);
      for (const onPin of jointsOf(p)) {
        const web = other(onPin, p);
        if (web === middle || onPin.kind !== 'revolute' || !parallel(onPin, pin) || offAxis(pin, onPin.from) > LINE) continue;
        const main = jointsOf(web).find((j) => j.kind === 'revolute' && parallel(j, pin) && offAxis(j, center) < LINE);
        if (main) return { web, main };
      }
      return null;
    });
    const [a, b] = webs;
    if (!a || !b || a.web === b.web || other(a.main, a.web) !== other(b.main, b.web)) continue;
    found.push({ bodyA: a.web, bodyB: b.web, center, axisA: dirOf(a.main), axisB: dirOf(b.main), atA: middleOf(a.main), atB: middleOf(b.main), turningOnly: true });
  }
  return found;
}

// The couplings of the universal joints and balls `joined` found, as Couplings between bodies.
// A nudged ball's coupling is at its ball joint's middle, where lineUpBalls has put it.
export function findCouplings(joined: { partA: number; partB: number; center: Vector3; axisA: Vector3; axisB: Vector3 }[], joints: Joint[], parts: PlacedPart[], roles: string[], bodyOf: number[]): Coupling[] {
  const at = (part: number) => new Vector3().setFromMatrixPosition(parts[part].matrix);
  const ballAt = (partA: number, partB: number, center: Vector3) => joints.find((j) => j.kind === 'ball' && [j.bodyA, j.bodyB].includes(bodyOf[partA]) && [j.bodyA, j.bodyB].includes(bodyOf[partB]) && j.from.distanceTo(center) < BALL_LINE)?.from.clone() ?? center;
  return joined.map(({ partA, partB, center, axisA, axisB }) => ({ bodyA: bodyOf[partA], bodyB: bodyOf[partB], center: roles[partA] === 'nudged ball' ? ballAt(partA, partB, center) : center, axisA, axisB, atA: at(partA), atB: at(partB), turningOnly: roles[partA] === 'grooved ball' || roles[partA] === 'nudged ball' }));
}

// A reduction inside a part read as its pieces (see ConnectionTable.reductions): the planetary
// wheel hub 46490c01's driving shaft (u9477) turns its hub (46434) through gears the LDraw part
// doesn't draw, the hub turning `ratio` times slower and the same way round, both against the
// bearing body (46490c02) they turn in. Each driving shaft is matched with the hub and body of
// its own part: the body at the shaft's place, the hub on the body's axis nearest it. Only their
// turning is tied, each turning in the body on its own axis.
export function reductions(parts: PlacedPart[], table: ConnectionTable, bodyOf: number[], nameOf: (name: string) => string): Coupling[] {
  const found: Coupling[] = [];
  const at = (part: number) => new Vector3().setFromMatrixPosition(parts[part].matrix);
  for (const r of Object.values(table.reductions ?? {})) {
    const named = (name: string) => parts.flatMap((p, i) => (nameOf(p.name) === name ? [i] : []));
    const bodies = named(r.against);
    // `to` may name the hub under more than one number (46434, and u9475 as the 42099 embeds it).
    const hubs = r.to.split(' ').flatMap(named);
    for (const from of named(r.from)) {
      const against = bodies.find((b) => at(b).distanceTo(at(from)) < 1);
      if (against === undefined) continue;
      const axis = new Vector3().setFromMatrixColumn(parts[against].matrix, 2).normalize();
      const offAxis = (p: number) => {
        const off = at(p).sub(at(against));
        return off.addScaledVector(axis, -off.dot(axis)).length();
      };
      const to = hubs.filter((h) => offAxis(h) < 1).sort((a, b) => at(a).distanceTo(at(from)) - at(b).distanceTo(at(from)))[0];
      if (to === undefined || at(to).distanceTo(at(from)) > 60) continue;
      const center = at(from).add(at(to)).multiplyScalar(0.5);
      found.push({ bodyA: bodyOf[from], bodyB: bodyOf[to], center, axisA: axis.clone(), axisB: axis.clone(), atA: at(from), atB: at(to), turningOnly: true, ratio: r.ratio });
    }
  }
  return found;
}

// A universal joint or a constant velocity joint whose two shafts each turn, on one and the same
// line, in one and the same part group can never bend: a 1 to 1 coupling between two shafts that
// turn on one axis in one body leaves them no motion against each other. So its two ends are one
// rigid body, as a plain axle would be (the 956's rear axle, whose two halves meet in a complete
// universal joint and both turn in the chassis: no differential, the wheels locked together).
// It tests the turning connections round the joint, not the joint's pose: a half shaft's joint,
// straight at rest, still bends, since its shafts turn in different bodies. Returns the joints it
// makes rigid; their connections (a coupling, or a nudged ball's ball) are made rigid, and they
// leave `joined`.
export function lockedJoints(count: number, connections: Connection[], joined: { partA: number; partB: number }[]): { partA: number; partB: number }[] {
  const LINE = 1; // LDU
  const group = rigidGroups(count, connections);
  const dirOf = (c: Connection) => new Vector3().subVectors(c.to, c.from).normalize();
  // Each turning connection of a group: the other group, and the line it turns on.
  const turnsIn = (g: number) => connections.flatMap((c) => {
    if (c.kind !== 'revolute' || c.from.distanceTo(c.to) < 1e-6) return [];
    const [a, b] = [group[c.male], group[c.female]];
    if (a === b || (a !== g && b !== g)) return [];
    return [{ other: a === g ? b : a, from: c.from, dir: dirOf(c) }];
  });
  const sameLine = (p: { from: Vector3; dir: Vector3 }, q: { from: Vector3; dir: Vector3 }) => {
    if (new Vector3().crossVectors(p.dir, q.dir).length() > 1e-3) return false;
    const off = new Vector3().subVectors(q.from, p.from);
    return off.addScaledVector(p.dir, -off.dot(p.dir)).length() < LINE;
  };
  const locked: { partA: number; partB: number }[] = [];
  for (const j of [...joined]) {
    const [ga, gb] = [group[j.partA], group[j.partB]];
    if (ga === gb) continue;
    const onA = turnsIn(ga), onB = turnsIn(gb);
    if (!onA.some((p) => p.other !== gb && onB.some((q) => q.other === p.other && sameLine(p, q)))) continue;
    // Made rigid whatever its kind: a universal joint's or a grooved ball's coupling, and a nudged
    // ball's ball (decision 333: the 42078's drive shaft, whose nudged ball 32494 sits in a
    // constant velocity joint's female on one line with it, was left a plain ball, which passes
    // no turning, once its coupling left `joined`).
    for (const c of connections) if ((c.kind === 'coupling' || c.kind === 'ball') && ((c.male === j.partA && c.female === j.partB) || (c.male === j.partB && c.female === j.partA))) c.kind = 'rigid';
    joined.splice(joined.indexOf(j), 1);
    locked.push(j);
  }
  return locked;
}

// A Flex-System cable (the thin cable in a hose that works a crank or a flap from afar) ends in
// two caps, each in a connector: a 2900 with a pin hole, or a 2901 with a ball's socket. The caps
// and the connectors are parts; the cable between them is only drawn, so nothing held its two ends
// together. A real cable in its hose keeps its length: it pushes as well as pulls, so, unlike a
// rope, which only pulls, there is no slack side to this rule. A cable that runs straight between
// its connectors is a rod with a ball at each end: the connectors are fixed to each other, and
// each turns on what it holds as a ball at its middle, not as a hinge, for the cable bends a
// little where a hinge would not (with hinges the 8836's two wing cranks tear by 0.6 LDU).
//
// Straight: the cable leaves both connectors within STRAIGHT_CABLE of the line from one to the
// other. In the four sets with such connectors (the 8074, 8828, 8836 and 8856) seventeen cables
// leave at 0 to 8 degrees; the eighteenth, the 8856's round its corner, at 36 and 42. That one
// passes a push round a bend, which a rod does not do: see bentCables.
//
// A cable's two caps are two one after the other from the same submodel: LDCad's path, or the
// parts it wrote out for programs that do not know paths (the 8836).
const CABLE_CAP = '342.dat';
const CABLE_CONNECTORS = new Set(['2900.dat', '2901.dat']);
const CAP_IN_CONNECTOR = 12; // LDU between the middles of a cap and the connector it sits in: 9.5 or 10 in all four sets
const STRAIGHT_CABLE = 20; // degrees

export function flexCables(parts: PlacedPart[], connections: Connection[]): Connection[] {
  const rods: Connection[] = [];
  for (const { ends: [a, b], straight } of cablesIn(parts)) {
    if (!straight) continue;
    rods.push({ male: a, female: b, kind: 'rigid', from: middleOf(parts[a]), to: middleOf(parts[b]) });
    for (const c of connections) {
      const end = [a, b].find((i) => i === c.male || i === c.female);
      if (c.kind !== 'revolute' || end === undefined) continue;
      c.kind = 'ball';
      c.from = middleOf(parts[end]);
      c.to = middleOf(parts[end]);
    }
  }
  return rods;
}

const middleOf = (p: PlacedPart) => new Vector3().setFromMatrixPosition(p.matrix);

// The model's Flex-System cables: the connectors at each one's two ends, its two caps, and whether it
// runs straight between them.
function cablesIn(parts: PlacedPart[]): { ends: [number, number]; caps: [number, number]; straight: boolean }[] {
  const plain = (i: number) => parts[i].name.replace(/^.* - /, '');
  const from = (i: number) => (parts[i].within ?? []).join('|');
  const connectors = parts.flatMap((p, i) => (CABLE_CONNECTORS.has(plain(i)) && !p.removed ? [i] : []));
  // The connector a cap sits in, or -1. (Its fit there is a loose one, made only later: see looseFits.)
  const connectorOf = (cap: number) => connectors.find((i) => middleOf(parts[i]).distanceTo(middleOf(parts[cap])) < CAP_IN_CONNECTOR) ?? -1;
  const caps = parts.flatMap((p, i) => (plain(i) === CABLE_CAP && !p.removed ? [i] : []));
  const found: ReturnType<typeof cablesIn> = [];
  for (let k = 0; k + 1 < caps.length; k++) {
    if (from(caps[k]) !== from(caps[k + 1])) continue;
    const [a, b] = [connectorOf(caps[k]), connectorOf(caps[k + 1])];
    k++; // these two caps are one cable's, whatever comes of it
    if (a < 0 || b < 0) continue;
    // A connector's x axis points along its cable.
    const line = middleOf(parts[b]).sub(middleOf(parts[a]));
    const leaves = (i: number, to: Vector3) => (new Vector3().setFromMatrixColumn(parts[i].matrix, 0).angleTo(to) * 180) / Math.PI;
    found.push({ ends: [a, b], caps: [caps[k - 1], caps[k]], straight: leaves(a, line) <= STRAIGHT_CABLE && leaves(b, line.clone().negate()) <= STRAIGHT_CABLE });
  }
  return found;
}

// The cables that run round a bend, each with where it comes out of its hose at either end. The file must
// show it whole: one path drawn from the one cap to the other, that runs through a hole of a part near each
// end (the half pins the 8856's hose is pushed on), both parts on one body, so that the hose lies still
// between them. Each end is tied where its connector is, and comes straight from the first such hole.
const PATH_AT_CAP = 25; // LDU from a cap's middle to its path's end: the cap is 20 long
const CABLE_THICK = 1.5; // its radius, in LDU

export function bentCables(parts: PlacedPart[], paths: PlacedPath[], cyls: WorldCylinder[], bodyOf: number[]): Cable[] {
  const found: Cable[] = [];
  for (const { ends: [a, b], caps, straight } of cablesIn(parts)) {
    if (straight || bodyOf[a] === bodyOf[b]) continue;
    const near = (p: PlacedPath, cap: number, end: number) => p.points.at(end)!.center.distanceTo(middleOf(parts[cap])) < PATH_AT_CAP;
    const path = paths.find((p) => !p.looped && p.points.length > 3 && near(p, caps[0], 0) && near(p, caps[1], -1));
    if (!path) continue;
    const own = new Set([a, b, ...caps]);
    const holes = [...(guidesOf({ path, pieces: [path], radius: CABLE_THICK, joins: [] }, cyls, (part) => own.has(part)) ?? [])].sort((x, y) => x[0] - y[0]);
    if (holes.length < 2) continue;
    const [first, last] = [holes[0], holes[holes.length - 1]];
    const mounts = [bodyOf[first[1]], bodyOf[last[1]]];
    if (first[1] === last[1] || mounts[0] !== mounts[1] || mounts[0] === bodyOf[a] || mounts[0] === bodyOf[b]) continue;
    found.push({ ends: [
      { body: bodyOf[a], at: middleOf(parts[a]), mouth: path.points[first[0]].center.clone(), mount: mounts[0] },
      { body: bodyOf[b], at: middleOf(parts[b]), mouth: path.points[last[0]].center.clone(), mount: mounts[1] },
    ] });
  }
  return found;
}
