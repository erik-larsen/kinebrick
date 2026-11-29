// The collision test's groups (groupsOf) and the placements of the parts of bodies that moved
// (placements) give what the loops they replace gave (decision 379's step 4).
import { describe, expect, it } from 'vitest';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { groupsOf } from '../src/collisions.ts';
import { placements } from '../src/placed.ts';

// A repeatable stream of numbers in [0, 1).
function random(seed: number) {
  return () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
}

// The loop Collisions.watch had: every pair of parts.
function everyPair(bodyOf: number[], skip: Set<number>, n: number) {
  const groups = new Map<number, { onA: Set<number>; onB: Set<number>; count: number; a: number; b: number }>();
  const bodies = Math.max(0, ...bodyOf) + 1;
  for (let a = 0; a < n; a++) {
    for (let b = a + 1; b < n; b++) {
      if (bodyOf[a] === bodyOf[b] || skip.has(a * n + b)) continue;
      const key = bodyOf[a] * bodies + bodyOf[b];
      let group = groups.get(key);
      if (!group) groups.set(key, (group = { onA: new Set(), onB: new Set(), count: 0, a, b }));
      group.count++;
      group.onA.add(a);
      group.onB.add(b);
    }
  }
  return [...groups.values()].map((g) => ({ onA: [...g.onA].sort((x, y) => x - y), onB: [...g.onB].sort((x, y) => x - y), count: g.count, a: g.a, b: g.b, lastClear: null }));
}

describe('groupsOf', () => {
  it('makes the groups the loop over every pair made, in its order', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const next = random(seed);
      const n = 1 + Math.floor(next() * 40);
      const bodies = 1 + Math.floor(next() * 6);
      const bodyOf = Array.from({ length: n }, () => Math.floor(next() * bodies));
      const skip = new Set<number>();
      // Some pairs not watched, many on some seeds (whole groups left out).
      const share = next();
      for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (next() < share) skip.add(a * n + b);
      expect(groupsOf(bodyOf, skip, n)).toEqual(everyPair(bodyOf, skip, n));
    }
  });
});

describe('placements', () => {
  it('places each part as its body pose times its start, placing again only what moved', () => {
    const next = random(7);
    const pose = () => new Matrix4().compose(new Vector3(next() * 200, next() * 200, next() * 200), new Quaternion(next(), next(), next(), next()).normalize(), new Vector3(1, 1, 1));
    const bodyOf = Array.from({ length: 50 }, () => Math.floor(next() * 5));
    const starts = bodyOf.map(() => pose());
    const poses = [0, 1, 2, 3, 4].map(() => pose());
    const place = placements();
    for (let step = 0; step < 30; step++) {
      // A few bodies move at each step; a pose is sometimes changed in place.
      for (let b = 0; b < 5; b++) if (next() < 0.4) (next() < 0.5 ? (poses[b] = pose()) : poses[b].copy(pose()));
      const got = place(poses, bodyOf, starts);
      bodyOf.forEach((body, i) => expect(got[i].elements).toEqual(poses[body].clone().multiply(starts[i]).elements));
    }
    // Another reading: new starts, all placed afresh.
    const again = bodyOf.map(() => pose());
    const got = place(poses, bodyOf, again);
    bodyOf.forEach((body, i) => expect(got[i].elements).toEqual(poses[body].clone().multiply(again[i]).elements));
  });
});
