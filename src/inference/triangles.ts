// Hinge lines that make a triangle: three bodies, or fewer lines than would let them move, joined
// in a ring by hinges that all run one way. A ring over three lines can't move, as a triangle can't;
// over four it is a linkage. What locks a mechanism so, against what the parts say it is for, is read
// as what it is: an axle that slides (see slidersOnRods), a link that turns on its pin (see onePinLinks).

import { Vector3 } from 'three';
import type { Connection } from '../mechanism.ts';
import { AXIS_TOLERANCE } from './shared.ts';

const ONE_WAY = 0.02; // the sine of the angle by which two lines may differ and still run one way

export const wayOf = (c: Connection) => new Vector3().subVectors(c.to, c.from).normalize();
export const oneWay = (a: Vector3, b: Vector3) => new Vector3().crossVectors(a, b).length() < ONE_WAY;
export const across = (a: Vector3, b: Vector3) => Math.abs(a.dot(b)) < ONE_WAY;
// Whether a line through `from` runs through `at`, both the way `way`.
export const oneLine = (from: Vector3, at: Vector3, way: Vector3) => new Vector3().subVectors(from, at).cross(way).length() < AXIS_TOLERANCE;
export const otherBody = (c: Connection, body: number, bodyOf: number[]) => (bodyOf[c.male] === body ? bodyOf[c.female] : bodyOf[c.male]);

// Each body's connections to other bodies, in their order.
export function betweenBodies(connections: Connection[], bodyOf: number[]): Map<number, Connection[]> {
  const byBody = new Map<number, Connection[]>();
  for (const c of connections) {
    const [a, b] = [bodyOf[c.male], bodyOf[c.female]];
    if (a === b) continue;
    for (const x of [a, b]) (byBody.get(x) ?? byBody.set(x, []).get(x)!).push(c);
  }
  return byBody;
}

// Whether a way leads from `body` over its hinges `out` (all on one line) to the body `target`, by
// hinges the same way as those, over two hinge lines more. `last` says which connections may come
// home to the target.
export function closesTriangle(byBody: Map<number, Connection[]>, bodyOf: number[], body: number, out: Connection[], target: number, last: (c: Connection) => boolean = () => true): boolean {
  const way = wayOf(out[0]);
  const queue = out.map((c) => ({ at: otherBody(c, body, bodyOf), lines: [out[0]], seen: [body] }));
  while (queue.length) {
    const { at, lines, seen } = queue.shift()!;
    for (const c of byBody.get(at) ?? []) {
      if (c.kind !== 'revolute' || !oneWay(wayOf(c), way)) continue;
      const next = otherBody(c, at, bodyOf);
      const over = lines.some((k) => oneLine(c.from, k.from, way)) ? lines : [...lines, c];
      if (next === target) {
        if (over.length === 3 && last(c)) return true;
      } else if (over.length < 3 && !seen.includes(next)) queue.push({ at: next, lines: over, seen: [...seen, at] });
    }
  }
  return false;
}
