// The friction pins to free so that a cylinder a valve's lever drives can slide (decision 595): as
// the check frees them for a lever function (see checkByLever), the viewer frees them when that
// drive starts. The 8464's boom cylinders are fused to the frame by their pins as read (p131 and
// p143); with those free, the lever down drives the boom up.

import { airDrive } from './airDrive.ts';
import { heldPins, pinsByTrial } from './inference/friction.ts';
import type { AirTrace } from './inference/air.ts';
import { Kinematics } from './kinematics.ts';
import type { PlacedPart } from './ldr.ts';
import type { Mechanism } from './mechanism.ts';
import type { Place } from './valves.ts';

// Whether the cylinder `cylinder` slides in `mech` as the levers' `places` drive it, the others
// held by their air: true too if those places don't drive it.
export function driveGoes(mech: Mechanism, parts: PlacedPart[], traces: AirTrace[], places: Map<number, Place>, cylinder: number, lifted = false): boolean {
  const r = airDrive(mech, parts, traces, places);
  const d = r.drives.find((x) => x.cylinder === cylinder);
  if (!d) return true;
  const kin = new Kinematics(mech, { lifted });
  kin.holdByAir(r.held.map((h) => h.joint));
  return kin.slideDriveMotion([{ joint: d.joint, way: d.way }]) !== null;
}

// The pins, besides `freed`, that let `cylinder` slide as `places` drive it: found by trial (see
// pinsByTrial) in the model `build` makes with a set of pins freed. None if it slides already, or
// if no pins would let it.
export function pinsForDrive(build: (freed: Set<number>) => Mechanism, parts: PlacedPart[], traces: AirTrace[], places: Map<number, Place>, cylinder: number, freed: Set<number>, lifted = false): number[] {
  const read = build(freed);
  if (driveGoes(read, parts, traces, places, cylinder, lifted)) return [];
  return pinsByTrial(heldPins(read, cylinder, freed), (more) => driveGoes(build(new Set([...freed, ...more])), parts, traces, places, cylinder, lifted));
}
