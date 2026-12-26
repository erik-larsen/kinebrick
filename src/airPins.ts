// The friction pins to free so that a cylinder a valve's lever drives can slide (decision 595): as
// the check frees them for a lever function (see checkByLever), the viewer frees them when that
// drive starts. The 8464's boom cylinders are fused to the frame by their pins as read (p131 and
// p143); with those free, the lever down drives the boom up.

import { airDrive, type AirDrive } from './airDrive.ts';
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

// The pins the viewer frees as the levers' drive starts, once for each cylinder. `kept`: the pins the
// check freed for a cylinder's drive, by cylinder (see Panel.drivePins). They are taken as they are:
// the search (see pinsForDrive) builds the model again for each try, all in one frame, and a hand on
// the 42053's middle lever saw nothing move for 2 seconds (gate 760). It is made only for a cylinder
// with none kept, or one its kept pins leave stuck.
// Freed for a row of the Mechanisms card, pins hold again when another row plays (`holding`): the
// cylinder's are freed again, the same ones, once the levers drive it another way than they did when
// it was held.
export class DrivePins {
  private readonly tried = new Set<number>();
  private readonly found = new Map<number, { pins: number[]; way: number }>();
  private readonly taken = new Set<number>(); // those whose kept pins were freed, not looked at since

  constructor(private readonly kept: Record<number, number[]> = {}) {}

  // The pins to free now, for the drives still going. `wayOf`: the way the levers drive a cylinder;
  // `stuck`: whether a drive's cylinder can't slide as the mechanism is read now.
  toFree(drives: AirDrive[], wayOf: (cylinder: number) => number, stuck: (drive: AirDrive) => boolean, freed: Set<number>, holding: Set<number>, search: (cylinder: number) => number[]): number[] {
    for (const [cylinder, was] of this.found) {
      const way = wayOf(cylinder);
      if (way !== was.way && was.pins.some((pin) => holding.has(pin))) this.tried.delete(cylinder);
      was.way = way;
    }
    const now = drives.filter((d) => (!this.tried.has(d.cylinder) || this.taken.has(d.cylinder)) && stuck(d));
    for (const d of drives) this.taken.delete(d.cylinder);
    const pins = new Set<number>();
    const take = (cylinder: number, some: number[]) => {
      this.tried.add(cylinder);
      // With those freed for it before: its kept pins, where they were not enough.
      const already = this.found.get(cylinder)?.pins.filter((pin) => freed.has(pin)) ?? [];
      if (some.length) this.found.set(cylinder, { pins: [...already, ...some], way: wayOf(cylinder) });
      for (const pin of some) pins.add(pin);
    };
    const unknown: number[] = [];
    for (const { cylinder } of now) {
      const before = this.found.get(cylinder)?.pins.filter((pin) => holding.has(pin)) ?? [];
      const known = before.length ? before : (this.kept[cylinder] ?? []).filter((pin) => !freed.has(pin));
      if (!known.length) {
        unknown.push(cylinder);
        continue;
      }
      take(cylinder, known);
      if (!before.length) this.taken.add(cylinder);
    }
    // Those with none known wait till others' pins are freed (toFree is asked again then): these may
    // free them too (the 8464's two boom cylinders are held by the same two pins, kept for one of them).
    if (!pins.size) for (const cylinder of unknown) take(cylinder, search(cylinder));
    return [...pins];
  }

  // The model back as loaded, with no pin freed.
  clear() {
    this.tried.clear();
    this.found.clear();
    this.taken.clear();
  }
}
