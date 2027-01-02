import { expect, it } from 'vitest';
import { BodyRow, inBasis } from '../src/linalg.ts';

// A row of the equations as it was kept until 31 December 2026: a Map, its places sorted each time it was read.
class Mapped {
  at = new Map<number, number>();
  add = (i: number, v: number) => void this.at.set(i, (this.at.get(i) ?? 0) + v);
  sub = (i: number, v: number) => void this.at.set(i, (this.at.get(i) ?? 0) - v);
  set = (i: number, v: number) => void this.at.set(i, v);
  entries = () => [...this.at].sort((x, y) => x[0] - y[0]);
}

// Numbers that are the same in every run (mulberry32).
function numbers(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

it('a row kept in order holds what one kept in a Map did, to the last bit, whatever order it is written in', () => {
  const next = numbers(1);
  for (let round = 0; round < 300; round++) {
    const n = 60;
    const [row, was] = [new BodyRow(n), new Mapped()];
    for (let k = 0; k < 1 + Math.floor(next() * 30); k++) {
      const i = Math.floor(next() * n);
      const v = next() < 0.1 ? (next() < 0.5 ? 0 : -0) : (next() - 0.5) * 10 ** Math.floor(next() * 8 - 4);
      const how = (['add', 'sub', 'set'] as const)[Math.floor(next() * 3)];
      row[how](i, v);
      was[how](i, v);
    }
    const [now, before] = [row.entries(), was.entries()];
    expect(now.length).toBe(before.length);
    // (Object.is, so that 0 and -0 count as two.)
    expect(now.every(([i, v], k) => i === before[k][0] && Object.is(v, before[k][1]))).toBe(true);
    for (let i = 0; i < n; i++) expect(Object.is(row.get(i), was.at.get(i) ?? 0)).toBe(true);
    // Read by what goes over it: a dot product, as a list, and in a basis, against the same row as a list of every number.
    const list = row.dense();
    const z = Array.from({ length: n }, () => next() - 0.5);
    let sum = 0;
    for (let i = 0; i < n; i++) if (list[i] !== 0) sum += list[i] * z[i];
    expect(row.dotDense(z)).toBe(sum);
    const basis = Array.from({ length: n }, () => Array.from({ length: 7 }, () => (next() < 0.5 ? 0 : next() - 0.5)));
    expect([...inBasis([row], basis)[0]]).toEqual([...inBasis([list], basis)[0]]);
  }
});

it('rows put together place by place, whatever order each was written in', () => {
  const [a, b] = [new BodyRow(12), new BodyRow(12)];
  a.set(7, 2);
  a.set(1, 5);
  b.set(3, 1);
  b.add(1, 0.5);
  expect(BodyRow.elementwise(12, [a, b], ([x, y]) => x - y).entries()).toEqual([[1, 4.5], [3, -1], [7, 2]]);
});
