// Friction pins that what stands on the ground turns (the orchestrator's word of 2026-12-23).

import type { Connection, Rail, Tread } from '../mechanism.ts';
import { pinOf } from './pins.ts';
import { AXIS_TOLERANCE } from './shared.ts';
import { GROUND_TOLERANCE } from './treads.ts';

const UPRIGHT = 0.999; // how upright a pin's line is, at least, and how level a wheel's axle (its cosine, and its sine)
const RAIL_REACH = 4; // LDU: how far off the height of the rail heads a wheel on them may be drawn

// Friction pins are read as holding what they join (see fixPins), and most do. But where an upright
// friction pin alone joins two halves of a model that each stand on wheels, the ground turns the one
// on the other as the model goes round a curve, stronger than the pin holds: the 10194's leading truck
// hangs on a link with such a pin in each end, its trailing truck on one. Held there, truck and frame
// are one piece, which no curve lets through. So such a pin is left to turn, stiffly.
// It joins them alone where, with it out, nothing else leads from the one half to the other: no
// second pin on another line, no gear, no link. Pins on one line are taken out together: the halves
// turn about that line.
// Both halves must stand: without that, two pins would be left to turn that hold. The 42106's p2158 holds
// the ramp its motorbike stands on to the trailer, the bike's wheels 87 LDU above the ground, and the
// 8274's p961 a piece high on the machine, two small wheels beyond it.
// `joins`: pairs of parts joined otherwise than by a connection (by gears that mesh); returns the pins.
export function steeredPins(connections: Connection[], treads: Tread[], rails: Rail[], roles: string[], joins: [number, number][] = []): number[] {
  const held = connections.filter((c) => c.held && !c.clip && Math.abs(c.to.clone().sub(c.from).normalize().y) >= UPRIGHT);
  if (!held.length) return [];
  const standing = standingWheels(treads, rails);
  if (standing.length < 2) return [];

  // The pins by their lines.
  const lines: { x: number; z: number; pins: Set<number> }[] = [];
  for (const c of held) {
    const pin = pinOf(c);
    const line = lines.find((l) => Math.hypot(l.x - c.from.x, l.z - c.from.z) <= AXIS_TOLERANCE);
    if (line) line.pins.add(pin);
    else lines.push({ x: c.from.x, z: c.from.z, pins: new Set([pin]) });
  }

  // The parts joined whatever pins are taken out, each group by its first; then what the pins join.
  const lead = roles.map((_, i) => i);
  const find = (i: number): number => (lead[i] === i ? i : (lead[i] = find(lead[i])));
  const taken = new Set(lines.flatMap((l) => [...l.pins]));
  const all: [number, number][] = [...connections.map((c): [number, number] => [c.male, c.female]), ...joins].filter(([a, b]) => roles[a] !== 'rail' && roles[b] !== 'rail');
  for (const [a, b] of all) if (!taken.has(a) && !taken.has(b)) lead[find(a)] = find(b);
  const near = new Map<number, number[]>();
  for (const [a, b] of all) {
    if (!taken.has(a) && !taken.has(b)) continue;
    for (const [x, y] of [[find(a), find(b)], [find(b), find(a)]]) (near.get(x) ?? near.set(x, []).get(x)!).push(y);
  }
  const onWheels = new Set(standing.map(find));

  const found: number[] = [];
  for (const { pins } of lines) {
    // The halves: what each group beside the pins leads to, the pins out.
    const half = new Map<number, number>();
    let halves = 0;
    for (const pin of pins) for (const start of near.get(pin) ?? []) {
      if (pins.has(start) || half.has(start)) continue;
      const reached = [start];
      half.set(start, halves);
      for (const p of reached) for (const q of near.get(p) ?? []) {
        if (pins.has(q) || half.has(q)) continue;
        half.set(q, halves);
        reached.push(q);
      }
      halves++;
    }
    if (halves < 2) continue;
    if (new Set([...onWheels].map((p) => half.get(p)).filter((h) => h !== undefined)).size >= 2) found.push(...pins);
  }
  return found.sort((a, b) => a - b);
}

// The wheels that stand: on a level axle, their lowest points at the height of a rail's head, on a
// layout, or else of the model's lowest wheel.
function standingWheels(treads: Tread[], rails: Rail[]): number[] {
  const level = treads.filter((t) => Math.abs(t.axis.y) <= Math.sqrt(1 - UPRIGHT * UPRIGHT)).map((t) => ({ part: t.part, low: t.center.y + t.radius }));
  const ground = level.reduce((most, t) => Math.max(most, t.low), -Infinity);
  const stands = (low: number) => rails.length
    ? rails.some((r) => low >= Math.min(r.from.y, r.to.y) - RAIL_REACH && low <= Math.max(r.from.y, r.to.y) + RAIL_REACH)
    : low >= ground - GROUND_TOLERANCE;
  return level.filter((t) => stands(t.low)).map((t) => t.part);
}
