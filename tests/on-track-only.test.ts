// Parts that are a train's or a figure's only where the model has a track (ON_TRACK_ONLY in
// src/mechanism.ts): the 50254 Train Wheel Small and a figure's tools.

import { readFileSync } from 'node:fs';
import { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { libraryConnections } from '../src/connections.ts';
import { inferMechanism } from '../src/mechanism.ts';

const table = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
const read = (names: string[]) => inferMechanism(names.map((name, i) => ({ name, color: 0, matrix: new Matrix4().makeTranslation(0, 0, i * 400) })) as never, table, roles);

describe('parts that are a train\'s or a figure\'s only on a track', () => {
  const tools = ['3836.dat', '3837.dat', '3959.dat', '4006.dat', '4349.dat', '4522.dat', '98368.dat'];

  it('are plain parts without a tread where the model has none, as the rollers of the 42082\'s turntable are', () => {
    const mech = read(['3001.dat', '50254.dat', ...tools]);
    expect(mech.roles).toEqual(new Array(9).fill('structure'));
    expect(mech.treads).toEqual([]);
  });

  it('are a train wheel, with its tread, and a figure\'s tools where it has one', () => {
    const mech = read(['74746.dat', '50254.dat', ...tools]);
    expect(mech.roles).toEqual(['rail', 'train wheel', ...tools.map(() => 'figure')]);
    expect(mech.treads.map((t) => [t.part, t.radius])).toEqual([[1, 10]]);
  });

  it('leave another train wheel as it is: the 70720c01 has its tread without a track too', () => {
    expect(read(['3001.dat', '70720c01.dat']).roles[1]).toBe('train wheel');
  });
});
