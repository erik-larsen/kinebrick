// What carries a path's drawn shape (a flexible axle, a hose or a cable that a CAD program draws
// along an LDCad path, with no parts of its own): the part one of its ends sits in. A drawn shape
// moves with the part it follows (PlacedShape.nearPart); one whose submodel places no part followed
// the part nearest its submodel's origin, which for the 42026's two flexible axles was a front
// wheel's: they turned with the wheel about an unseen axis (Erik, 2026-12-12). Its ends are the
// path's first and last points; the part an end sits in is one with a connection point (a hole
// first, else any) whose cylinder holds the point. The first end is asked first; where its two ends
// sit in two bodies it is carried by the first for now (its bending comes with "Hoses that bend").
import { Vector3 } from 'three';
import type { ConnectionTable } from './connections.ts';
import { worldCylinders, type WorldCylinder } from './inference/shared.ts';
import type { PlacedPart, PlacedPath } from './ldr.ts';

// How far from a connection point's axis, beyond its radius, and past its ends, a path's end may
// lie and still sit in it, in LDU: LDCad puts an end at the hole's centre line, near its face.
const END_SLACK = 4;

// How far a point lies outside a cylinder (0 inside), or Infinity where it lies beyond its ends.
function outside(c: WorldCylinder, p: Vector3): number {
  const length = c.secs.reduce((sum, s) => sum + s.length, 0);
  const rel = p.clone().sub(c.start);
  const along = rel.dot(c.dir);
  if (along < -END_SLACK || along > length + END_SLACK) return Infinity;
  const radius = Math.max(...c.secs.map((s) => s.radius));
  const off = rel.addScaledVector(c.dir, -along).length() - radius;
  return off <= END_SLACK ? Math.max(off, 0) : Infinity;
}

// The connection points a path's end may sit in: every part's but a path's own links and a part an
// erratum removed (worked out once for all the model's paths).
export function carrierCylinders(parts: PlacedPart[], table: ConnectionTable): WorldCylinder[] {
  return worldCylinders(parts, table).filter((c) => !parts[c.part].path && !parts[c.part].removed);
}

// The part a path's end sits in, or -1 where none holds either end. `own`: the path's own parts
// (its caps, a submodel's parts), never its carrier.
export function pathCarrier(path: PlacedPath, cylinders: WorldCylinder[], own: (part: number) => boolean = () => false): number {
  if (path.looped || !path.points.length) return -1;
  for (const end of [path.points[0].center, path.points[path.points.length - 1].center]) {
    let best: { part: number; off: number; hole: boolean } | null = null;
    for (const c of cylinders) {
      if (own(c.part)) continue;
      const off = outside(c, end);
      if (off === Infinity) continue;
      const hole = c.gender === 'F';
      if (!best || (hole && !best.hole) || (hole === best.hole && off < best.off)) best = { part: c.part, off, hole };
    }
    if (best) return best.part;
  }
  return -1;
}
