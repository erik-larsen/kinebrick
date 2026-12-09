// A pneumatic valve's lever as a control with three places (decision 558, B2b's first item): it
// turns on its casing between down, middle and up, 30 degrees apart (data/valves.json, from the
// LDraw library's three complete valves), and stays in the place it is left in.
//
// No new kind of joint: the lever already turns in its casing's hole by a hinge (the casing's
// SNAP_CYL in data/corrections.ldr). It is made stiff, as a friction pin's hinge is (Joint.stiff):
// a drag turns it only where it is dragged itself, and anything else leaves it where it stands, so
// it keeps its place as a detent does. Its place is read from its angle on the casing, the nearest
// of the three, as a driving ring's click-in place is the nearest of its places (nearestPosition):
// the lever's angle is the only state, and the place follows from it.

import { Matrix4, Vector3 } from 'three';
import type { PlacedPart } from './ldr.ts';
import type { Connection, Joint, Mechanism } from './mechanism.ts';
import valvesJson from '../data/valves.json' with { type: 'json' };

export type Place = 'down' | 'middle' | 'up';
export const PLACES: Place[] = ['down', 'middle', 'up'];

interface ValveData {
  lever: { part: string; at: number[]; axis: number[]; handle: number[] | null; places: Record<Place, number>; neutral?: number[] };
  nozzles: Record<string, number[]>;
  joins: Record<Place, { air: string | null; vents?: string }> & { sure?: boolean };
}

// data/valves.json's valves, by casing part name.
export function valveData(): Record<string, ValveData> {
  return (valvesJson as unknown as { valves: Record<string, ValveData> }).valves;
}

export interface ValveLever {
  casing: number; // the casing part
  lever: number; // the lever part (4695)
  axis: Vector3; // the lever's turning axis in model coordinates (the casing's own, turned)
  centre: Vector3; // where the lever turns, in model coordinates
  places: Record<Place, number>; // each place's angle about `axis`, radians, from the casing's neutral
  built: number; // the lever's angle as built, radians
  neutral?: number[]; // the lever's own turn in its neutral place, where not the casing's (see leverAngle)
}

const base = (name: string) => name.replace(/^.* - /, '');

// The lever's angle about the casing's x axis, from the two parts' matrices: the casing's
// neutral has the lever unturned (the library's -f1), so the lever's orientation in the casing's
// frame is a turn about x by this angle.
// `neutral`: the lever's own turn in its neutral place, where it is not the casing's (the V2
// valve's rotor), as a matrix's nine entries row by row.
export function leverAngle(casing: Matrix4, lever: Matrix4, neutral?: number[]): number {
  const rel = new Matrix4().copy(casing).invert().multiply(lever);
  if (neutral) rel.multiply(new Matrix4().set(neutral[0], neutral[1], neutral[2], 0, neutral[3], neutral[4], neutral[5], 0, neutral[6], neutral[7], neutral[8], 0, 0, 0, 0, 1).invert());
  return angleAboutX(rel.elements);
}
const angleAboutX = (e: number[]) => Math.atan2(e[6], e[5]); // m21, m11 (column-major)

// Each valve's lever: the part of the lever's name nearest the place the data gives it in its
// casing (within 2 LDU), with its places and its angle as built.
export function valveLevers(parts: PlacedPart[]): ValveLever[] {
  const data = valveData();
  const found: ValveLever[] = [];
  parts.forEach((p, casing) => {
    const v = data[base(p.name)];
    if (!v) return;
    const at = new Vector3(...v.lever.at).applyMatrix4(p.matrix);
    const lever = parts.findIndex((q) => base(q.name) === v.lever.part && new Vector3().setFromMatrixPosition(q.matrix).distanceTo(at) < 2);
    if (lever < 0) return;
    const deg = (d: number) => (d * Math.PI) / 180;
    found.push({
      casing,
      lever,
      axis: new Vector3(...v.lever.axis).transformDirection(p.matrix).normalize(),
      centre: at,
      places: { down: deg(v.lever.places.down), middle: deg(v.lever.places.middle), up: deg(v.lever.places.up) },
      built: leverAngle(p.matrix, parts[lever].matrix, v.lever.neutral),
      ...(v.lever.neutral ? { neutral: v.lever.neutral } : {}),
    });
  });
  return found;
}

// The place nearest an angle.
export function placeAt(lever: ValveLever, angle: number): Place {
  return PLACES.reduce((best, place) => (Math.abs(lever.places[place] - angle) < Math.abs(lever.places[best] - angle) ? place : best), 'middle' as Place);
}

// The lever's place as built, and how far it turns from where it is built to a place.
export const builtPlace = (lever: ValveLever): Place => placeAt(lever, lever.built);
export const turnTo = (lever: ValveLever, place: Place): number => lever.places[place] - lever.built;

// Makes each valve lever's hinge stiff, so that it stays in the place it is left in (see above):
// the connections between a lever and its casing. Returns how many it made stiff.
export function holdLevers(parts: PlacedPart[], connections: Connection[]): number {
  let n = 0;
  for (const v of valveLevers(parts)) {
    for (const c of connections) {
      const pair = [c.male, c.female];
      if (c.kind === 'revolute' && pair.includes(v.lever) && pair.includes(v.casing)) {
        c.stiff = true;
        n++;
      }
    }
  }
  return n;
}

// The lever's angle in a mechanism's pose (the lever's and the casing's bodies placed by `placeOf`).
export function leverAngleNow(lever: ValveLever, parts: PlacedPart[], mech: Mechanism, placeOf: (body: number) => Matrix4): number {
  const at = (part: number) => placeOf(mech.bodyOf[part]).clone().multiply(parts[part].matrix);
  return leverAngle(at(lever.casing), at(lever.lever), lever.neutral);
}

// Each valve lever's hinge on its casing (decision 513, B2b's third piece): it stops at the down and
// up places, 30 degrees each side of the middle, and is left in the nearest of its three places
// (Kinematics.snapToPlace): the joint's turnStops and turnPlaces, as the joint measures its turn
// (bodyB against bodyA about from -> to, from where it was built), and the two parts that meet at
// a stop. A lever on the same body as its casing, or with no hinge joint to it, has none.
export function leverStops(parts: PlacedPart[], bodyOf: number[], joints: Joint[]) {
  for (const v of valveLevers(parts)) {
    const [lever, casing] = [bodyOf[v.lever], bodyOf[v.casing]];
    if (lever === casing) continue;
    const j = joints.find((x) => x.kind === 'revolute' && ((x.bodyA === casing && x.bodyB === lever) || (x.bodyA === lever && x.bodyB === casing)));
    if (!j) continue;
    // The lever's angle about its axis, against its casing, as the joint's turn.
    const sign = (j.bodyB === lever ? 1 : -1) * (new Vector3().subVectors(j.to, j.from).dot(v.axis) < 0 ? -1 : 1);
    const at = (place: Place) => sign * (v.places[place] - v.built);
    const [a, b] = [at('down'), at('up')];
    j.turnStops = a < b ? [a, b] : [b, a];
    j.turnPlaces = PLACES.map(at);
    j.stopParts = [v.lever, v.casing];
  }
}
