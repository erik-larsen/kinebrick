// Flex-System cables (see flexCables): a straight one is a rod with a ball at each end.
import { Matrix4, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { flexCables } from '../src/inference/couplings.ts';
import type { PlacedPart } from '../src/ldr.ts';
import type { Connection } from '../src/mechanism.ts';

// A part at a place, its x axis at `angle` degrees from the model's x, in the x-z plane.
const part = (name: string, x: number, z: number, angle: number, within: string[] = ['cable.ldr']): PlacedPart =>
  ({ name, matrix: new Matrix4().makeRotationY((-angle * Math.PI) / 180).setPosition(x, 0, z), within }) as unknown as PlacedPart;
// A cap 10 LDU out from its connector, along the connector's x axis.
const end = (name: string, x: number, z: number, angle: number, within?: string[]): PlacedPart[] => {
  const rad = (angle * Math.PI) / 180;
  return [part(name, x, z, angle, within), part('342.dat', x + 10 * Math.cos(rad), z + 10 * Math.sin(rad), angle, within)];
};
const pin = (part: number, x: number, z: number): Connection => ({ male: 100 + part, female: part, kind: 'revolute', from: new Vector3(x, -10, z), to: new Vector3(x, 10, z) }) as Connection;

test('a straight cable ties its two connectors, and each turns as a ball at its middle', () => {
  const parts = [...end('2900.dat', 0, 0, 0), ...end('2901.dat', 200, 0, 180)];
  const connections = [pin(0, 0, 0), pin(2, 200, 0), pin(50, 0, 0)];
  const rods = flexCables(parts, connections);
  expect(rods.map((c) => [c.male, c.female, c.kind])).toEqual([[0, 2, 'rigid']]);
  expect(connections.map((c) => c.kind)).toEqual(['ball', 'ball', 'revolute']);
  expect(connections[1].from.toArray()).toEqual([200, 0, 0]);
  expect(connections[1].to.toArray()).toEqual([200, 0, 0]);
});

test('a cable drawn a little arched is still straight', () => {
  expect(flexCables([...end('2900.dat', 0, 0, 8), ...end('2900.dat', 280, 0, 172)], [])).toHaveLength(1);
});

test('a cable that goes round a bend is left alone, and so are its hinges', () => {
  const connections = [pin(0, 0, 0)];
  expect(flexCables([...end('2901.dat', 0, 0, 36), ...end('2900.dat', 200, 0, 138)], connections)).toHaveLength(0);
  expect(connections[0].kind).toBe('revolute');
});

test('two cables side by side are paired by their own caps, not with each other', () => {
  const parts = [...end('2900.dat', 0, 0, 0), ...end('2900.dat', 120, 0, 180), ...end('2900.dat', 0, 20, 0), ...end('2900.dat', 120, 20, 180)];
  expect(flexCables(parts, []).map((c) => [c.male, c.female])).toEqual([[0, 2], [4, 6]]);
});

test('caps of two submodels, or caps with no connector, are no cable', () => {
  expect(flexCables([...end('2900.dat', 0, 0, 0, ['a.ldr']), ...end('2900.dat', 120, 0, 180, ['b.ldr'])], [])).toHaveLength(0);
  expect(flexCables([part('342.dat', 0, 0, 0), part('342.dat', 100, 0, 180)], [])).toHaveLength(0);
});
