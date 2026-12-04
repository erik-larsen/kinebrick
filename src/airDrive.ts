// The air's drive as data for the solver (decision 558, B2b's third item): for the valves' lever
// places, which cylinders' slides the air drives and which way, and which it holds. Not the drive
// itself: the solver owner's driveSlides(drives, step, allowed) of decision 513 moves the driven
// slides, and the air-held set keeps the others where they stand.
//
// A valve's place sends its air to one outlet and vents the other (data/valves.json's joins, the
// "away" rule of decision 524: the air goes to the outlet the handle leans away from); in the middle
// every nozzle is closed. A cylinder port fed from the outlet under air is pressed: a base port
// extends its cylinder, a rod's-end port retracts it (AirTrace.stroke). A cylinder with a pressed
// port is driven that way; one whose ports lead only to closed valves is held by its air; one
// pressed both ways is held too, the two ways fighting. One whose ports lead to no valve's lever
// (a pump, or no trace: a file with no hoses and a set with no pairings) is left free, to be
// worked by hand as before the air was read (decision 578): no lever could move it again.

import { Vector3 } from 'three';
import type { AirTrace } from './inference/air.ts';
import type { PlacedPart } from './ldr.ts';
import type { Mechanism } from './mechanism.ts';
import { PLACES, type Place, valveData } from './valves.ts';

// A cylinder's slide driven by the air: the slide joint (an index into mech.joints), and the way
// it goes, as the joint measures its bodyB against its bodyA along from -> to (+1 or -1). What
// driveSlides takes; the rest says why, for a reader.
export interface AirDrive {
  joint: number;
  way: 1 | -1;
  cylinder: number; // the cylinder's part
  piston: number; // its piston's part
  stroke: 'extend' | 'retract';
  valve: number; // the valve's casing that feeds the pressed port
  place: Place; // that valve's lever place
  suction?: true; // retracted by suction (decision 566): a one-port cylinder joined to a distribution block's suction side, pushed in by the atmosphere as the pump draws
}

// A cylinder's slide that the air holds where it stands: the air-held set of decision 513.
export interface AirHeld {
  joint: number;
  cylinder: number;
  piston: number;
  why: 'closed' | 'both ways' | 'closed upstream'; // its valves in the middle; pressed both ways; its valve gives the air, but a valve feeding that valve does not (decision 564)
}

// A one-port cylinder's slide whose port the valve's place vents (decision 562): the air neither
// drives it nor holds it, and it goes where its load puts it (the 8851's boom, stick and bucket
// fall back under their weight, as its booklet's page 2 shows). Not in the air-held set. Or one
// fed by no valve's lever ("no lever": a pump, or nothing traced), left to the hand (decision 578).
export interface AirFree {
  joint: number;
  cylinder: number;
  piston: number;
  why: 'vented' | 'no lever';
}

export interface AirDriveResult {
  drives: AirDrive[];
  held: AirHeld[];
  free: AirFree[];
}

const base = (name: string) => name.replace(/^.* - /, '');

// The slide joint between a cylinder and its piston, and the way it goes when the cylinder
// extends: from the cylinder's middle toward its piston's, as the joint measures bodyB against
// bodyA.
function cylinderSlide(mech: Mechanism, parts: PlacedPart[], cylinder: number, piston: number): { joint: number; extend: 1 | -1 } | null {
  const [bc, bp] = [mech.bodyOf[cylinder], mech.bodyOf[piston]];
  const joint = mech.joints.findIndex((j) => j.kind === 'slide' && ((j.bodyA === bc && j.bodyB === bp) || (j.bodyA === bp && j.bodyB === bc)));
  if (joint < 0) return null;
  const j = mech.joints[joint];
  const axis = new Vector3().subVectors(j.to, j.from).normalize();
  const out = new Vector3().setFromMatrixPosition(parts[piston].matrix).sub(new Vector3().setFromMatrixPosition(parts[cylinder].matrix)).dot(axis) >= 0 ? 1 : -1;
  return { joint, extend: (j.bodyB === bp ? out : -out) as 1 | -1 };
}

// The drive for the valves' places (`places`: a valve casing's part to its lever's place; a valve
// not in it stands in the middle). `traces`: the cylinder ports' traces with the set's pairings
// applied (see pairTraces).
export function airDrive(mech: Mechanism, parts: PlacedPart[], traces: AirTrace[], places: Map<number, Place>): AirDriveResult {
  const data = valveData();
  // Whether a valve has air at its inlet: every valve feeding it (mech.airGates) gives the air to
  // the outlet it is fed from, and has air itself.
  const placeOf = (valve: number) => places.get(valve) ?? 'middle';
  const fed = (valve: number, seen = new Set<number>()): boolean =>
    (mech.airGates ?? []).filter((g) => g.valve === valve).every((g) => {
      if (seen.has(g.by)) return false;
      const v = data[base(parts[g.by].name)];
      return !!v && v.joins[placeOf(g.by)].air === g.nozzle && fed(g.by, new Set([...seen, valve]));
    });
  const drives: AirDrive[] = [];
  const held: AirHeld[] = [];
  const free: AirFree[] = [];
  for (const { cylinder, piston } of mech.airCylinders ?? []) {
    // A pump's plunger slides in it too, but no air drives it (see springPumps).
    if (mech.roles[cylinder] === 'air pump') continue;
    const slide = cylinderSlide(mech, parts, cylinder, piston);
    if (!slide) continue;
    const ports = traces.filter((t) => t.cylinder === cylinder);
    const pressed: { stroke: 'extend' | 'retract'; valve: number; place: Place; suction?: true }[] = [];
    let fedByLever = false;
    let vented = false;
    let upstream = false;
    for (const t of ports) {
      // A one-port cylinder on a valve's middle nozzle (the 8851's, decision 566): each place joins
      // it to the outlet the place gives the air to, and that outlet's line from the distribution
      // block (mech.airSources) drives it: pressure out, suction in.
      if (t.valve !== undefined && t.nozzle === 'inlet' && t.port === 'only') {
        const v = data[base(parts[t.valve].name)];
        if (!v) continue;
        fedByLever = true;
        const place = places.get(t.valve) ?? 'middle';
        const outlet = v.joins[place].air;
        const source = outlet ? (mech.airSources ?? []).find((x) => x.valve === t.valve && x.nozzle === outlet) : undefined;
        if (!source) continue;
        if (!fed(t.valve)) upstream = true;
        else pressed.push({ stroke: source.kind === 'pressure' ? 'extend' : 'retract', valve: t.valve, place, ...(source.kind === 'suction' ? { suction: true as const } : {}) });
        continue;
      }
      if (t.valve === undefined || !t.nozzle || t.nozzle === 'inlet') continue;
      const v = data[base(parts[t.valve].name)];
      if (!v) continue;
      fedByLever = true;
      const place = places.get(t.valve) ?? 'middle';
      // A one-port cylinder's port ("only"): air extends it; vented, its load returns it.
      if (v.joins[place].air === t.nozzle && !fed(t.valve)) upstream = true;
      else if (v.joins[place].air === t.nozzle) pressed.push({ stroke: t.port === 'only' || t.stroke !== 'retract' ? 'extend' : 'retract', valve: t.valve, place });
      else if (t.port === 'only' && v.joins[place].vents === t.nozzle) vented = true;
    }
    const ways = new Set(pressed.map((p) => p.stroke));
    if (ways.size === 1) {
      const p = pressed[0];
      drives.push({ joint: slide.joint, way: (p.stroke === 'extend' ? slide.extend : -slide.extend) as 1 | -1, cylinder, piston, stroke: p.stroke, valve: p.valve, place: p.place, ...(p.suction ? { suction: true as const } : {}) });
    } else if (vented && !ways.size) free.push({ joint: slide.joint, cylinder, piston, why: 'vented' });
    else if (!ways.size && !upstream && !fedByLever) free.push({ joint: slide.joint, cylinder, piston, why: 'no lever' });
    else held.push({ joint: slide.joint, cylinder, piston, why: ways.size > 1 ? 'both ways' : upstream ? 'closed upstream' : 'closed' });
  }
  return { drives, held, free };
}

// For each valve and each place of its lever, the others in the middle, or as `others` sets them
// (a valve feeding valves, set so that air reaches them: the 8110's p826): the drive.
export function airDriveByLever(mech: Mechanism, parts: PlacedPart[], traces: AirTrace[], valves: number[], others: Map<number, Place> = new Map()): Map<number, Record<Place, AirDriveResult>> {
  const result = new Map<number, Record<Place, AirDriveResult>>();
  for (const valve of valves) {
    const byPlace = {} as Record<Place, AirDriveResult>;
    for (const place of PLACES) byPlace[place] = airDrive(mech, parts, traces, new Map([...others, [valve, place]]));
    result.set(valve, byPlace);
  }
  return result;
}
