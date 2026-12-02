// Steppers: a wheel stepped round one lobe at a time by a pawl that a lever pushes past it (a
// sequential gearbox's paddles, decisions 423 b and 445). The 42056 Porsche 911 GT3 RS's: each
// paddle swings a parallelogram that carries a knob wheel on a free axle (the pawl) past a knob
// wheel on the selector's shaft (the stepped wheel). Read as gears, the two mesh; but the pawl
// turns freely on its axle, so a pull rolls it round the wheel and turns nothing. In the real
// set the pawl's knob catches the wheel's knob and pushes it round; going back, it ratchets.
//
// So a stepper is found where the reading already meshes a stepped wheel side by side (a spur
// mesh, the axes parallel) with a gear (the pawl) whose body turns only about its own axis, on bodies that carry it (its carriers), none of them
// the wheel's body, what the wheel turns on, or a frame: a gear on a free axle that a lever moves.
// Side by side only: two knob wheels at right angles (a bevel mesh) are a drive, the knob wheel's
// usual use, and a shaft that turns in a body that tilts carries its drive through the tilt
// (decision 445's digest: eight such drives in the 186 sets, the 42055, 8110, 8273, 8274, 9393,
// 9394, 9395 and 9397, were read as steppers without this). No tolerance of its own: the pawl reaches the wheel by the mesh test (see findMeshes), and its
// axle is its own if its joint lies on the gear's axis as a connection's must (ALIGN_TOLERANCE,
// ANGLE_TOLERANCE). Its step is one turn divided by the wheel's lobes (its teeth, as its gear
// data gives them).
//
// While a control that moves a pawl's carrier is worked, that pawl's own joint is held (see
// Kinematics.stepHeld), so the pawl pushes the wheel round as a rack turns a pinion; when the
// work ends, the wheel goes to its nearest step and the control back to where it started, the
// wheel held (see src/steps.ts).

import { Vector3 } from 'three';
import type { Gear, Joint, Mesh } from '../mechanism.ts';
import { ALIGN_TOLERANCE, ANGLE_TOLERANCE } from './shared.ts';

// The wheels a pawl steps, by part: their teeth are their lobes. The knob wheel (32072), its four
// knobs.
const STEPPED_WHEELS = new Set(['32072.dat']);

export interface Stepper {
  wheel: number; // the stepped wheel's body
  wheelPart: number;
  pawl: number; // the pawl's body
  pawlPart: number;
  carriers: number[]; // the bodies the pawl turns on
  lobes: number; // the wheel's lobes: a step is a turn divided by these
}

export function findSteppers(gears: Gear[], meshes: Mesh[], joints: Joint[], frames: number[], partName: (part: number) => string): Stepper[] {
  const steppers: Stepper[] = [];
  const jointsOf = (body: number) => joints.filter((j) => j.bodyA === body || j.bodyB === body);
  const other = (j: Joint, body: number) => (j.bodyA === body ? j.bodyB : j.bodyA);
  // Whether a joint is a turn about the gear's own axis.
  const onAxis = (j: Joint, g: Gear) => {
    if (j.kind !== 'revolute') return false;
    const d = new Vector3().subVectors(j.to, j.from);
    if (d.length() === 0 || d.normalize().clone().cross(g.axis).length() > ANGLE_TOLERANCE) return false;
    const off = new Vector3().subVectors(g.center, j.from);
    return off.addScaledVector(d, -off.dot(d)).length() <= ALIGN_TOLERANCE;
  };
  for (const m of meshes) {
    if (m.kind !== 'spur') continue;
    for (const [w, p] of [[gears[m.gearA], gears[m.gearB]], [gears[m.gearB], gears[m.gearA]]]) {
      if (!STEPPED_WHEELS.has(partName(w.part)) || w.body === p.body || frames.includes(p.body)) continue;
      const own = jointsOf(p.body);
      if (!own.length || !own.every((j) => onAxis(j, p))) continue;
      const carriers = [...new Set(own.map((j) => other(j, p.body)))];
      const wheelOn = jointsOf(w.body).map((j) => other(j, w.body));
      if (carriers.some((c) => c === w.body || frames.includes(c) || wheelOn.includes(c))) continue;
      steppers.push({ wheel: w.body, wheelPart: w.part, pawl: p.body, pawlPart: p.part, carriers, lobes: w.teeth });
    }
  }
  return steppers;
}

// A pin wheel: a gear whose body carries pins on axes parallel to its own and off it, each pin a
// body of its own turning in the gear's holes (with a roller on it, a 1L beam), and nothing else
// on those bodies: the 42083 Bugatti Chiron's and the 42115 Lamborghini Sián's 24 tooth gear
// (24505) with four pins. Its lobes are the pins placed on it. A paddle's pawl steps it when a pull
// ends with the pawl struck against a lobe (decision 448; see src/steps.ts): the pawl is named then,
// by the collision test that stops the pull, not here, as only the parts' shapes show that it
// reaches a roller (the connection points miss by the roller's size).
export interface PinWheel {
  wheel: number; // the wheel's body
  wheelPart: number; // its gear
  lobes: number; // the pins on it: a step is a turn divided by these
  lobeBodies: number[];
}

// The pins must be alike (the same parts on each, by name) and stand evenly round the gear's axis,
// at one distance from it (ALIGN_TOLERANCE) and a turn over their count apart (ANGLE_TOLERANCE): a
// turntable or a gear carrying unlike things in its holes (a 99010's or a 94925's, in the digest
// of decision 448) is no pin wheel. And each is held by its own pin in the gear's hole (`pinIn`:
// a connection whose male part is the lobe's), not by a pin of the gear's (the 8844's rotor blades).
// And its drive reaches a selector (decision 448): through the meshes and the shaft couplings
// (universal joints) the reading has, the wheel's
// body turns a body that carries a changeover catch (`selects`); a gear with pins in it whose drive
// reaches none is a crank, whose pin struck stops the turn. `crank`, if given, is told each such
// gear that passes every test but this one.
export function findPinWheels(gears: Gear[], meshes: Mesh[], couplings: { bodyA: number; bodyB: number }[], joints: Joint[], frames: number[], bodyParts: (body: number) => string[], pinIn: (lobe: number, wheel: number) => boolean, selects: (body: number) => boolean, crank?: (gear: Gear) => void): PinWheel[] {
  // The bodies a body's gears turn, through every mesh and coupling on from them.
  const reaches = (from: number) => {
    const seen = new Set([from]);
    for (let front = [from]; front.length; ) {
      const next: number[] = [];
      for (const m of meshes) {
        const [a, b] = [gears[m.gearA].body, gears[m.gearB].body];
        for (const [x, y] of [[a, b], [b, a]]) if (front.includes(x) && !seen.has(y)) seen.add(y), next.push(y);
      }
      for (const c of couplings) for (const [x, y] of [[c.bodyA, c.bodyB], [c.bodyB, c.bodyA]]) if (front.includes(x) && !seen.has(y)) seen.add(y), next.push(y);
      front = next;
    }
    return seen;
  };
  const wheels: PinWheel[] = [];
  const jointsOf = (body: number) => joints.filter((j) => j.bodyA === body || j.bodyB === body);
  const other = (j: Joint, body: number) => (j.bodyA === body ? j.bodyB : j.bodyA);
  const geared = new Set(gears.map((g) => g.body));
  const seen = new Set<number>();
  for (const g of gears) {
    if (seen.has(g.body) || frames.includes(g.body)) continue;
    const lobes = jointsOf(g.body).filter((j) => {
      const pin = other(j, g.body);
      if (j.kind !== 'revolute' || geared.has(pin) || frames.includes(pin) || jointsOf(pin).length !== 1 || !pinIn(pin, g.body)) return false;
      const d = new Vector3().subVectors(j.to, j.from);
      if (d.length() === 0 || d.normalize().clone().cross(g.axis).length() > ANGLE_TOLERANCE) return false;
      const off = new Vector3().subVectors(j.from, g.center);
      return off.addScaledVector(g.axis, -off.dot(g.axis)).length() > ALIGN_TOLERANCE;
    });
    if (lobes.length < 2) continue;
    const kind = (j: Joint) => bodyParts(other(j, g.body)).sort().join(' ');
    if (!lobes.every((j) => kind(j) === kind(lobes[0]))) continue;
    const flat = lobes.map((j) => {
      const d = j.from.clone().add(j.to).multiplyScalar(0.5).sub(g.center);
      return d.addScaledVector(g.axis, -d.dot(g.axis));
    });
    if (flat.some((d) => Math.abs(d.length() - flat[0].length()) > ALIGN_TOLERANCE)) continue;
    const across = new Vector3().crossVectors(g.axis, flat[0]);
    const angles = flat.map((d) => Math.atan2(d.dot(across) / flat[0].length(), d.dot(flat[0]) / flat[0].length())).sort((a, b) => a - b);
    const even = (2 * Math.PI) / lobes.length;
    if (angles.some((a, k) => Math.abs((k + 1 < angles.length ? angles[k + 1] : angles[0] + 2 * Math.PI) - a - even) > ANGLE_TOLERANCE)) continue;
    if (![...reaches(g.body)].some(selects)) {
      crank?.(g);
      continue;
    }
    seen.add(g.body);
    // Named by the gear on the body that the pins stand in: the nearest to them along its axis.
    const mid = lobes[0].from.clone().add(lobes[0].to).multiplyScalar(0.5);
    const gear = gears.filter((x) => x.body === g.body).reduce((a, b) => (Math.abs(mid.clone().sub(b.center).dot(b.axis)) < Math.abs(mid.clone().sub(a.center).dot(a.axis)) ? b : a));
    wheels.push({ wheel: g.body, wheelPart: gear.part, lobes: lobes.length, lobeBodies: lobes.map((j) => other(j, g.body)) });
  }
  return wheels;
}

// An intermittent drive: an arm that turns on an axis parallel to a knob wheel's, carrying a
// kicker (a towball, or a pin turning in the arm's end) as far from its axis as the arm's axis is
// from the wheel's less the wheel's pitch radius, so the kicker meets the wheel's knobs once a turn
// and kicks it a step, the arm and the wheel turning in one body (the 42083's arm p498 with the towball p499 against p501; the 42115's p445
// with the pin p446 against p441). Its kicker's reach is a pitch radius in the mesh test (see
// MESH_TOLERANCE). Each pass of the kicker through the line of centres steps the wheel once, in
// its joint's angle, the wheel held between passes (decision 448, K1; see src/steps.ts).
export interface Kicker {
  arm: number; // the arm's body
  kicker: Vector3; // the kicker's middle, as built
  wheel: number; // the knob wheel's body
  wheelPart: number;
  lobes: number;
}

// `pieces`: each body's connection points, as segments (a ball's across its middle, a cylinder's
// from end to end), from which a kicker's extent along the wheel's axis is read: it must reach
// into the wheel's teeth, between the two faces its gear data gives (width).
export function findKickers(gears: Gear[], meshes: Mesh[], joints: Joint[], frames: number[], balls: { body: number; at: Vector3; radius: number }[], pieces: (body: number) => [Vector3, Vector3][], partName: (part: number) => string, meshTolerance: number): Kicker[] {
  const kickers: Kicker[] = [];
  const jointsOf = (body: number) => joints.filter((j) => j.bodyA === body || j.bodyB === body);
  const other = (j: Joint, body: number) => (j.bodyA === body ? j.bodyB : j.bodyA);
  const geared = new Set(gears.map((g) => g.body));
  const across = (p: Vector3, from: Vector3, axis: Vector3) => {
    const d = new Vector3().subVectors(p, from);
    return d.addScaledVector(axis, -d.dot(axis)).length();
  };
  const parallel = (j: Joint, axis: Vector3) => {
    const d = new Vector3().subVectors(j.to, j.from);
    return d.length() > 0 && d.normalize().clone().cross(axis).length() <= ANGLE_TOLERANCE;
  };
  // Bodies geared together: an arm that meshes the wheel drives it as a gear, not by kicks.
  const meshed = new Set(meshes.map((m) => [gears[m.gearA].body, gears[m.gearB].body].sort((a, b) => a - b).join(' ')));
  const along = (p: Vector3, w: Gear) => new Vector3().subVectors(p, w.center).dot(w.axis);
  const inTeeth = (lo: number, hi: number, w: Gear) => Math.min(hi, w.width / 2) > Math.max(lo, -w.width / 2);
  for (const w of gears) {
    if (!STEPPED_WHEELS.has(partName(w.part))) continue;
    for (const j of joints) {
      if (j.kind !== 'revolute' || !parallel(j, w.axis)) continue;
      for (const arm of [j.bodyA, j.bodyB]) {
        // The arm turns in what the wheel turns in, so that the two axes keep their distance.
        const wheelIn = jointsOf(w.body).map((k) => other(k, w.body));
        if (arm === w.body || frames.includes(arm) || !wheelIn.includes(other(j, arm)) || meshed.has([arm, w.body].sort((a, b) => a - b).join(' '))) continue;
        // Its kickers: the balls on it, and the pins that turn in it off its axis and carry nothing
        // else, each with how far it reaches along the wheel's axis.
        const points = [
          ...balls.filter((b) => b.body === arm).map((b) => ({ p: b.at, lo: along(b.at, w) - b.radius, hi: along(b.at, w) + b.radius })),
          ...jointsOf(arm)
            .filter((k) => k !== j && k.kind === 'revolute' && parallel(k, w.axis) && !geared.has(other(k, arm)) && jointsOf(other(k, arm)).length === 1)
            .map((k) => {
              const ends = pieces(other(k, arm)).flat().map((q) => along(q, w));
              return { p: k.from.clone().add(k.to).multiplyScalar(0.5), lo: Math.min(...ends), hi: Math.max(...ends) };
            }),
        ].filter((x) => inTeeth(x.lo, x.hi, w));
        for (const { p } of points) {
          const reach = across(p, j.from, w.axis);
          if (reach <= ALIGN_TOLERANCE) continue;
          if (Math.abs(across(w.center, j.from, w.axis) - (reach + w.radius)) > meshTolerance + 0.01) continue;
          if (!kickers.some((k) => k.arm === arm && k.wheel === w.body)) kickers.push({ arm, kicker: p.clone(), wheel: w.body, wheelPart: w.part, lobes: w.teeth });
        }
      }
    }
  }
  return kickers;
}
