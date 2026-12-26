import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { bears, gapsUnder, listedWheels } from '../scripts/drags/bears.ts';

// How low each part reaches (LDraw y, down), its body and its model in the file.
const gaps = (wheels: number[], parts: [number | null, number, number][]) => gapsUnder(wheels, parts.map((p) => p[0]), parts.map((p) => p[1]), parts.map((p) => p[2])).map((g) => g.gap);

test('a saw blade above the plates the model stands on does not bear on the ground', () => {
  // As the 8032's: its plates at 7.8, its blade 155.7 LDU above.
  const [gap] = gaps([1], [[7.8, 0, 0], [-147.9, 6, 0]]);
  expect(gap).toBeCloseTo(155.7);
  expect(bears(gap)).toBe(false);
});

test('a wheel with no tyre that is the lowest thing on its model bears on the ground', () => {
  // As the 8203's front wheels; its rear ones are drawn 4 LDU higher.
  const [front, rear] = gaps([1, 2], [[10, 0, 0], [28.5, 1, 0], [24.5, 3, 0]]);
  expect([bears(front), bears(rear)]).toEqual([true, false]);
});

test("a rim bears by the tyre that turns with it, and by its own model's lowest point alone", () => {
  expect(gaps([0], [[20, 1, 0], [28, 1, 0], [null, 1, 0], [28.5, 0, 0], [90, 7, 7]])).toEqual([0.5]);
});

test('what a list calls free wheels and tracks', () => {
  const of = (set: string) => listedWheels(JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf8')).curated.functions);
  expect(of('8032-1')).toEqual({ wheels: [59], tracks: false }); // a saw blade
  expect(of('8203-1')).toEqual({ wheels: [10, 11, 14, 15], tracks: false });
  expect(of('8419-1')).toEqual({ wheels: [], tracks: true });
  expect(listedWheels([{ mechanisms: ['free-wheels'], control: 'p3 4185', skip: 'not built' }])).toEqual({ wheels: [], tracks: false });
});
