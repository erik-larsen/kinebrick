import { describe, expect, it } from 'vitest';
import { connectedPairs } from '../src/collisions.ts';
import type { Mechanism } from '../src/mechanism.ts';

// connectedPairs pairs each connection only with those on the same pin or axle (decision 670): the
// pairs, and their order, must be those of every connection paired with every other, as it was.
type Connection = Mechanism['connections'][number];

// connectedPairs as it was before decision 670, with every connection paired with every other.
function everyPair(mech: Mechanism): Set<string> {
  const connected = new Set<string>();
  const pairKey = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`);
  for (const c of mech.connections) connected.add(pairKey(c.male, c.female));
  for (const a of mech.connections) {
    for (const b of mech.connections) {
      if (a.asked || b.asked) continue;
      if (a.male === b.male && a.female !== b.female && a.kind !== 'stud' && b.kind !== 'stud') connected.add(pairKey(a.female, b.female));
    }
  }
  for (const m of mech.meshes) connected.add(pairKey(mech.gears[m.gearA].part, mech.gears[m.gearB].part));
  for (const a of mech.gears) for (const b of mech.gears) if (a.part !== b.part) connected.add(pairKey(a.part, b.part));
  const rails = mech.roles.flatMap((r, i) => (r === 'rail' ? [i] : []));
  // (The train's rules, as connectedPairs has them: wheels and what's studded or fixed to the rails,
  // what turns with a wheel, and a road-rail vehicle's road wheels and what stands with the track.)
  const railSet = new Set(rails);
  const under = mech.connections.flatMap((c) => (['stud', 'rigid'].includes(c.kind) && railSet.has(c.male) !== railSet.has(c.female) ? [railSet.has(c.male) ? c.female : c.male] : []));
  const wheelBodies = new Set(mech.treads.map((t) => t.body).filter((b) => b !== 0));
  const onWheels = mech.bodyOf.flatMap((b, i) => (wheelBodies.has(b) ? [i] : []));
  for (const w of new Set([...mech.treads.map((t) => t.part), ...onWheels])) for (const r of [...rails, ...under]) connected.add(pairKey(w, r));
  const roadWheels = new Set(mech.treads.filter((t) => t.body !== 0 && mech.roles[t.part] !== 'train wheel').map((t) => t.body));
  const withTrack = mech.bodyOf.flatMap((b, i) => (b === 0 ? [i] : []));
  if (rails.length) for (const w of mech.bodyOf.flatMap((b, i) => (roadWheels.has(b) ? [i] : []))) for (const g of withTrack) connected.add(pairKey(w, g));
  const couplings = mech.roles.flatMap((r, i) => (r === 'coupling' || r === 'magnet' ? [i] : []));
  for (const a of couplings) for (const b of couplings) if (a !== b) connected.add(pairKey(a, b));
  return connected;
}

// A made-up mechanism: `count` connections among `parts` parts, a few pins carrying many parts, some
// studs, some asked to slide, the same pair twice, a part on a pin twice; gears, a mesh, a tread on
// rails and couplings.
function made(seed: number, count: number, parts: number): Mechanism {
  let s = seed;
  const next = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pick = (n: number) => Math.floor(next() * n);
  const kinds = ['rigid', 'revolute', 'slide', 'ball', 'stud', 'coupling'];
  const connections = Array.from({ length: count }, () => {
    const male = next() < 0.5 ? pick(5) : pick(parts);
    let female = pick(parts);
    if (female === male) female = (female + 1) % parts;
    return { male, female, kind: kinds[pick(kinds.length)], asked: next() < 0.05 ? true : undefined } as unknown as Connection;
  });
  if (count >= 2) connections.push({ ...connections[0] }, { ...connections[1] });
  const roles = Array.from({ length: parts }, (_, i) => (i % 17 === 0 ? 'rail' : i % 23 === 0 ? 'coupling' : i % 29 === 0 ? 'magnet' : ''));
  const gears = [3, 8, 13, 21].map((part) => ({ part }));
  // (Each part a body of its own, none standing with the track: the train's rules in connectedPairs
  // read the parts' bodies.)
  const bodyOf = Array.from({ length: parts }, (_, i) => i + 1);
  return { connections, gears, meshes: [{ gearA: 0, gearB: 1 }, { gearA: 2, gearB: 3 }], treads: [{ part: 6 }], roles, bodyOf } as unknown as Mechanism;
}

describe('connectedPairs', () => {
  it('gives the pairs of every connection paired with every other, in the same order', () => {
    for (const [seed, count, parts] of [[1, 0, 10], [2, 1, 10], [3, 40, 12], [4, 400, 60], [5, 2000, 300], [6, 3000, 40]]) {
      const mech = made(seed, count, parts);
      expect([...connectedPairs(mech)], `seed ${seed}`).toEqual([...everyPair(mech)]);
    }
  });

  it('pairs the parts on one axle, but not those on it by studs or asked to slide', () => {
    const c = (male: number, female: number, kind = 'revolute', asked?: boolean) => ({ male, female, kind, asked }) as unknown as Connection;
    const mech = { connections: [c(0, 1), c(0, 2), c(0, 3, 'stud'), c(0, 4, 'slide', true), c(5, 6)], gears: [], meshes: [], treads: [], roles: [], bodyOf: [] } as unknown as Mechanism;
    expect([...connectedPairs(mech)]).toEqual(['0,1', '0,2', '0,3', '0,4', '5,6', '1,2']);
  });
});
