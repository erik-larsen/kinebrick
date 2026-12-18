// Rods posed short of their pins (the orchestrator's ruling of 2026-12-10).
//
// A linear actuator's or a cylinder's rod is often drawn a little in or out of where its end would
// meet the part it pushes: its extension is a pose, not part of how it is built. The 42024's two
// actuators stop 3.48 LDU short of the pins of the container arms they push (p842 and p843 in the
// holes of their 60483s p619 and p618), so the reading joined them to nothing and the arms never
// moved; the 8464's bucket cylinder p203 stops 2.65 LDU short of its pin p205.
//
// A rod here is a body whose joints are all slides (at least one). A free round end hole of one of
// its parts, and a pin of another body (a male round section, not an axle in an axle hole) parallel
// to it and overlapping it along its axis, whose axis lies off the hole's by at most ROD_REACH along
// the slide and at most AXIS_TOLERANCE across it, and where the rod's slide can go that far: the pin
// joins the hole, turning in it, on the pin's own axis. The rod is not moved: the joint is made
// where the pin is, which, with the slide, is the rod slid to the pin as the model starts. Where
// two pins of one rod would ask the slide for different amounts, neither is taken.

import { Vector3 } from 'three';
import type { Connection, Joint } from '../mechanism.ts';
import { AXIS_TOLERANCE, type WorldCylinder } from './shared.ts';

// How far along the slide a rod may be drawn short of its pin, in LDU.
export const ROD_REACH = 6;
// Two pins of one rod ask the same slide if their amounts differ by less than this, in LDU.
const SAME_AMOUNT = 0.5;

const length = (c: WorldCylinder) => c.secs.reduce((a, s) => a + s.length, 0);
const round = (c: WorldCylinder) => c.secs.some((s) => s.shape === 'R' && Math.abs(s.radius - 6) < AXIS_TOLERANCE + 0.1);

export function rodPins(cyls: WorldCylinder[], connections: Connection[], bodyOf: number[], joints: Joint[]): Connection[] {
  const jointsOf = new Map<number, Joint[]>();
  for (const j of joints) for (const b of [j.bodyA, j.bodyB]) jointsOf.set(b, [...(jointsOf.get(b) ?? []), j]);
  const rods = [...jointsOf].filter(([b, js]) => b !== 0 && js.every((j) => j.kind === 'slide'));
  if (!rods.length) return [];
  const pins = cyls.filter((c) => c.gender === 'M' && round(c));
  const added: Connection[] = [];
  for (const [rod, [slide]] of rods) {
    const d = slide.to.clone().sub(slide.from).normalize();
    const sign = slide.bodyB === rod ? 1 : -1;
    const asks: { c: Connection; need: number }[] = [];
    for (const hole of cyls) {
      if (hole.gender !== 'F' || bodyOf[hole.part] !== rod || !round(hole)) continue;
      const len = length(hole);
      // Already joined at this hole: a connection with this part as female on the hole's axis.
      const onAxis = (v: Vector3) => {
        const w = v.clone().sub(hole.start);
        return w.addScaledVector(hole.dir, -w.dot(hole.dir)).length() < 1;
      };
      if (connections.some((c) => c.female === hole.part && onAxis(c.from) && onAxis(c.to))) continue;
      for (const pin of pins) {
        if (bodyOf[pin.part] === rod || Math.abs(pin.dir.dot(hole.dir)) < 0.995) continue;
        const w = pin.start.clone().sub(hole.start);
        const off = w.clone().addScaledVector(hole.dir, -w.dot(hole.dir));
        const across0 = off.length();
        if (across0 > ROD_REACH) continue;
        // Overlap along the hole's axis.
        const a0 = w.dot(hole.dir);
        const a1 = a0 + length(pin) * pin.dir.dot(hole.dir);
        const lo = Math.max(0, Math.min(a0, a1));
        const hi = Math.min(len, Math.max(a0, a1));
        if (hi - lo < 1) continue;
        // The miss split along the slide (projected across the hole's axis) and across it.
        const dp = d.clone().addScaledVector(hole.dir, -d.dot(hole.dir));
        if (dp.length() < 1e-6) continue;
        const along = off.dot(dp.clone().normalize());
        const across = Math.sqrt(Math.max(0, across0 * across0 - along * along));
        if (across > AXIS_TOLERANCE || Math.abs(along) < 0.05) continue;
        const need = (sign * along) / dp.length();
        if (slide.range && (need < slide.range[0] - 1e-6 || need > slide.range[1] + 1e-6)) continue;
        // The joint on the pin's axis, over the part of the hole it reaches.
        const at = (t: number) => pin.start.clone().add(hole.dir.clone().multiplyScalar(t - a0));
        asks.push({ c: { male: pin.part, female: hole.part, kind: 'revolute', from: at(lo), to: at(hi) }, need });
      }
    }
    if (asks.length && asks.every((a) => Math.abs(a.need - asks[0].need) < SAME_AMOUNT)) added.push(...asks.map((a) => a.c));
  }
  return added;
}
