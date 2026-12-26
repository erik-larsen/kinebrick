// Links that one friction pin alone holds (a trial, the orchestrator's word of 2026-12-22).

import type { Connection } from '../mechanism.ts';
import { pinOf } from './pins.ts';
import { betweenBodies, closesTriangle, oneLine, oneWay, wayOf } from './triangles.ts';

const LARGEST = 40; // parts in a link: a larger piece is no link
const APART = 10; // LDU, half a hole: how far apart a link's two lines lie at least

// Friction pins are read as holding what they join (see fixPins), and most do. But a link held by one
// friction pin alone, whose other end turns on a pin that runs the same way, turns on its friction
// pin too when it is worked: the 42113's nacelles, each tilted by a crank (32140) through a link
// (32316), whose pin in the crank is a friction pin (2780). Held there, the crank and the link are
// one piece, and with the nacelle and the wing a triangle of three hinge lines, which locks the
// nacelle, the crank and the motor that turns both cranks. So such a pin is left to turn, stiffly:
// it gives only where nothing else can (see Kinematics). Only where holding it makes that triangle:
// over more lines the linkage moves with the pin held, and nothing says that it turns.
// `connections` and `bodyOf` are of the model read with its friction pins held; returns the pins.
export function onePinLinks(connections: Connection[], bodyOf: number[]): number[] {
  const near = new Map<number, number[]>(); // the parts fixed to each part, within its body
  for (const c of connections) {
    if (bodyOf[c.male] !== bodyOf[c.female]) continue;
    for (const [a, b] of [[c.male, c.female], [c.female, c.male]]) (near.get(a) ?? near.set(a, []).get(a)!).push(b);
  }
  const byBody = betweenBodies(connections, bodyOf);
  const holds = new Map<number, Connection>(); // each friction pin that holds, by one of its holds
  for (const c of connections) if (c.held && c.from.distanceTo(c.to) > 1e-6 && !holds.has(pinOf(c))) holds.set(pinOf(c), c);

  const found: number[] = [];
  for (const [pin, held] of holds) {
    const way = wayOf(held);
    // The pieces the pin joins, each as it is without the pin; null for one of more than LARGEST parts.
    const pieces: (Set<number> | null)[] = [];
    const ends = [...new Set(near.get(pin) ?? [])];
    for (const end of ends) {
      if (pieces.some((p) => p?.has(end))) continue;
      const piece = new Set([end]);
      for (const p of piece) {
        if (piece.size > LARGEST) break;
        for (const q of near.get(p) ?? []) if (q !== pin) piece.add(q);
      }
      pieces.push(piece.size > LARGEST ? null : piece);
    }
    if (pieces.length < 2) continue;
    // The largest is what the pin holds the others to; of two alike, either may turn.
    const size = (p: Set<number> | null) => p?.size ?? Infinity;
    const largest = Math.max(...pieces.map(size));
    const alike = pieces.filter((p) => size(p) === largest).length > 1;
    const body = bodyOf[pin];
    const turns = pieces.some((piece) => {
      if (!piece || (piece.size === largest && !alike)) return false;
      const inPiece = (c: Connection) => piece.has(c.male) || piece.has(c.female);
      const out = (byBody.get(body) ?? []).filter(inPiece);
      if (!out.length || !out.every((c) => c.kind === 'revolute' && oneWay(wayOf(c), way) && oneLine(c.from, out[0].from, way))) return false;
      if (out[0].from.clone().sub(held.from).cross(way).length() < APART) return false;
      // Where the shaft through the link's other end runs in every piece the pin joins, shaft and pin
      // hold them together: with the pin free nothing more would turn. In the 42113's gearbox such a
      // pin (p759, by the shaft p691) holds the frame round the gears, and freeing it let that frame
      // go, so the motor turned the rotors no more. (The 8272's wishbones are two beams side by side
      // on one shaft, but the piece they carry has no part of it: they turn.)
      const onShaft = (byBody.get(body) ?? []).filter((c) => c.kind === 'revolute' && oneWay(wayOf(c), way) && oneLine(c.from, out[0].from, way)).map((c) => (bodyOf[c.male] === body ? c.male : c.female));
      if (pieces.every((p) => onShaft.some((part) => (p ? p.has(part) : !pieces.some((q) => q?.has(part)))))) return false;
      return closesTriangle(byBody, bodyOf, body, out, body, (c) => !inPiece(c));
    });
    if (turns) found.push(pin);
  }
  return found.sort((a, b) => a - b);
}

// `connections` as they are with those of `pins` holding again that nothing but the caller freed. Asked
// only of a model read with some pins freed, the rule above misses links: a freed pin beside a link
// takes its body apart, and the triangle with it. With its fork's pin p105 freed, the 42032's bucket
// lever was held again by p127 and p132, which turn in the model as loaded.
export const holdingAgain = (connections: Connection[], pins: Set<number>): Connection[] =>
  connections.map((c) => (c.freed && pins.has(pinOf(c)) ? { ...c, kind: 'rigid', held: true, stiff: false, freed: false } : c));
