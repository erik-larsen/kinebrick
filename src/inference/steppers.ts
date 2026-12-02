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
