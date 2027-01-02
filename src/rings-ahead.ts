// Where the driving rings of a model will stand as its Mechanisms card's rows play. A changeover catch that turns past
// its shift angle slides its ring to another click-in place, and the page then reads the whole mechanism afresh, in that
// frame: 0.9 to 1.4 s on the 42055's lever (31 December 2026), each place once, as readings are kept (see readings.ts).
// So the first play after the model opened stood still there, and the second did not. Known beforehand, those readings
// are made by the page's helper while nothing waits for it (see readRowsAhead in main.ts).
//
// Worked out from the catches' shape alone: each step of a row turns its control as far as the list says, and Play turns
// it there and back; the catch on the control's own body turns with it, one linked to it at the rate it has as loaded.
// Not followed: a paddle, which clicks its catch's wheel on a step at a time (the 42083's function 2). For what this
// misses, or what is not read by the time it is needed, the motor waits (see shiftReads in main.ts).
import { Matrix4 } from 'three';
import type { ConnectionTable } from './connections.ts';
import { Kinematics } from './kinematics.ts';
import type { PlacedPart } from './ldr.ts';
import { type Mechanism, motorRunPart } from './mechanism.ts';
import type { PanelRow } from './panel-rows.ts';
import { type Catch, catchShifts, nearestPosition, type Slider, sliderMovedTo, sliderPosition } from './shift.ts';

// How far a catch's lever is taken each way, in radians, and in what steps: past its ring's last place, which it is
// nearest from about 0.3 on. A rotary catch goes once round.
const LEVER_REACH = 0.8;
const STEP = 0.02;

export type RingRow = Pick<PanelRow, 'n' | 'control' | 'controls' | 'way' | 'first' | 'moves' | 'shift'>;
// Where rings stand, by part: those that a row has shifted, also one back in its place as loaded.
export type Rings = Map<number, number>;
export type RingPlace = { rows: number[]; rings: Rings };

export interface RingModel {
  parts: PlacedPart[]; // as loaded, as is all the rest
  mech: Mechanism;
  table: ConnectionTable;
  sliders: Slider[];
  catches: Catch[];
}

// The model's parts with its rings where `rings` says: as the page reads it after those shifts (see readAsBuilt in main.ts).
export function withRings({ parts, table, sliders }: Pick<RingModel, 'parts' | 'table' | 'sliders'>, rings: Rings): PlacedPart[] {
  const moves = new Map<number, Matrix4>();
  for (const [ring, to] of rings) {
    const slider = sliders.find((s) => s.part === ring)!;
    const by = sliderMovedTo(parts, table, slider, to).multiply(parts[ring].matrix.clone().invert());
    for (const i of slider.riders ?? [ring]) moves.set(i, by);
  }
  return parts.map((p, i) => (moves.has(i) ? { ...p, matrix: moves.get(i)!.clone().multiply(p.matrix) } : p));
}

// The places the rings come to as each row plays from the model as loaded, in the order it reaches them, each once: with
// the rows that come there. None after a step that slides a part, nor once the row frees pins: those readings differ.
export function ringsAhead(rows: RingRow[], model: RingModel): RingPlace[] {
  const { parts, mech, table, sliders, catches } = model;
  if (!catches.length) return [];
  const found = new Map<string, RingPlace>();
  let solver: Kinematics | null = null; // one of its own: the page's may be in use
  const link = (body: number) => (solver ??= new Kinematics(mech)).parentLink(body);
  const bodyOf = (part: number) => mech.bodyOf[motorRunPart(mech, part)];
  const catchBodies = [...new Set(catches.map((c) => mech.bodyOf[c.part]))];
  // The parts whose turn the list says turns a catch that is not on their body.
  const linked = new Set(rows.filter((r) => catches.some((c) => r.moves.some(([p]) => p === c.part || p === c.ring.part))).map((r) => r.control));
  // How far each catch turns for each radian of a control.
  const rates = new Map<number, Map<number, number>>();
  const ratesOf = (control: number) => {
    const known = rates.get(control);
    if (known) return known;
    const own = bodyOf(control);
    const rate = new Map<number, number>();
    rates.set(control, rate);
    if (catchBodies.includes(own)) rate.set(own, 1);
    else if (linked.has(control)) {
      const joint = link(own)?.joint;
      if (joint === undefined || mech.joints[joint].kind !== 'revolute') return rate;
      const kin = solver!;
      const before = kin.snapshot();
      const was = kin.jointAngles.slice();
      kin.holdWhatTheDragDoesntNeed(own, () => kin.jointMotion(joint) !== null, joint);
      const went = kin.turnJoint(joint, STEP);
      kin.letGoAfterDrag();
      for (const body of catchBodies) {
        const at = link(body)?.joint;
        if (at !== undefined && Math.abs(went) > 1e-6 && Math.abs(kin.jointAngles[at] - was[at]) > 1e-6) rate.set(body, (kin.jointAngles[at] - was[at]) / went);
      }
      kin.restore(before);
    }
    return rate;
  };
  // The catch `body` turned `angle` on its joint, as the solver turns it.
  const turned = (body: number, angle: number): Matrix4 | null => {
    const joint = mech.joints[link(body)?.joint ?? -1];
    if (joint?.kind !== 'revolute') return null;
    const axis = joint.to.clone().sub(joint.from).normalize();
    const { x, y, z } = joint.from;
    return new Matrix4().makeTranslation(x, y, z).multiply(new Matrix4().makeRotationAxis(axis, joint.bodyB === body ? angle : -angle)).multiply(new Matrix4().makeTranslation(-x, -y, -z));
  };
  for (const row of rows) {
    const rings: Rings = new Map();
    const angles = new Map<number, number>(); // how far each catch has been turned
    // The rings go where the catches now hold them, and the page reads that.
    const shift = () => {
      const now = withRings(model, rings);
      for (const [body, angle] of angles) {
        const by = turned(body, angle);
        if (by) for (const c of catches) if (mech.bodyOf[c.part] === body) now[c.part] = { ...parts[c.part], matrix: by.clone().multiply(parts[c.part].matrix) };
      }
      const shifts = catchShifts(now, table, catches);
      if (!shifts.size) return;
      for (const [ring, to] of shifts) rings.set(ring, to);
      note();
    };
    const note = () => {
      const key = [...rings].sort(([a], [b]) => a - b).join(';');
      const place = found.get(key);
      if (!place) found.set(key, { rows: [row.n], rings: new Map(rings) });
      else if (!place.rows.includes(row.n)) place.rows.push(row.n);
    };
    const turnTo = (control: number, angle: number) => {
      for (const [body, rate] of ratesOf(control)) angles.set(body, rate * angle);
      shift();
    };
    let reads = true;
    for (const step of row.first ?? []) {
      if (step.slide) {
        reads = false;
        break;
      }
      const ring = sliders.find((s) => s.part === step.control || s.riders?.includes(step.control));
      if (!ring) turnTo(step.control, step.by ?? 0);
      // A ring set by itself: one that a catch holds is brought there by turning the catch, which is not followed here.
      else if (step.place === undefined && !catches.some((c) => c.ring.part === ring.part)) {
        const built = sliderPosition(parts, table, ring);
        const to = nearestPosition(ring, built + (step.by ?? 0));
        if (Math.abs(to - built) < 1e-6) continue;
        rings.set(ring.part, to);
        note();
        shift();
      } else {
        reads = false;
        break;
      }
    }
    if (!reads || row.shift?.length) continue;
    for (const { part, way } of row.controls ?? [{ part: row.control, way: row.way }]) {
      const rate = ratesOf(part);
      // A catch that is not held as loaded where its ring stands shifts it as anything moves (the 42083's p398).
      if (!rate.size) shift();
      else {
        const round = catches.some((c) => c.rotary && rate.has(mech.bodyOf[c.part]));
        const least = Math.min(...[...rate.values()].map(Math.abs));
        const reach = (round ? 2 * Math.PI : LEVER_REACH) / least;
        const steps = Math.ceil(reach / (STEP / Math.max(...[...rate.values()].map(Math.abs))));
        const by = ((way ?? 1) < 0 ? -1 : 1) * (reach / steps);
        const from = (row.first ?? []).filter((s) => s.control === part).at(-1)?.by ?? 0;
        const path = round ? [[0, steps]] : [[0, steps], [steps, -steps], [-steps, 0]];
        for (const [a, b] of path) for (let k = a; k !== b; k += Math.sign(b - a)) turnTo(part, from + (k + Math.sign(b - a)) * by);
      }
    }
  }
  return [...found.values()];
}
