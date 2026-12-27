import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel, readParts } from '../scripts/load-model.ts';
import { readAs } from '../src/pinColours.ts';
import { pivotsKey } from '../src/pivotsKey.ts';

// Pins a file draws as the wrong kind, told by their colour (data/pins-by-colour.json).
describe('a pin drawn as the wrong kind', () => {
  const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
  it('is read as the one with friction, by its number and its colour', () => {
    expect(readAs({ name: '3673.dat', color: 0 })).toBe('2780.dat');
    expect(readAs({ name: '32556.dat', color: 1 })).toBe('6558.dat');
    expect(roles['2780.dat']).toBe('friction pin');
    expect(roles['6558.dat']).toBe('friction pin');
  });
  it('is not a pin of another colour, nor a black axle pin', () => {
    for (const [name, color] of [['3673.dat', 7], ['3673.dat', 71], ['32556.dat', 19], ['32556.dat', 0], ['3749.dat', 0], ['3749.dat', 1]] as [string, number][]) expect(readAs({ name, color })).toBe(name);
  });
  const quad = 'omr/9392-1 Quad Bike.mpd';
  it.skipIf(!existsSync(quad))('holds what it joins in the 9392 Quad Bike, keeps its number, and is in the key of the kept files', async () => {
    const { mech, parts } = await loadModel(quad, true);
    expect(parts[1]).toMatchObject({ name: '32556.dat', color: 1 });
    expect(mech.roles[1]).toBe('friction pin');
    expect(mech.connections.some((c) => c.male === 1 && c.held)).toBe(true);
    const read = readParts(quad, true);
    const tan = read.parts.map((p, i) => (i === 1 ? { ...p, color: 19 } : p));
    expect(pivotsKey(tan, read.table, roles)).not.toBe(pivotsKey(read.parts, read.table, roles));
  });
  // The hinges of three functions, which these pins no longer leave free: each is found.
  const helicopter = 'omr/9396-1 Helicopter.mpd';
  it.skipIf(!existsSync(helicopter))("leaves the 9396's loading ramp its hinge, found from its actuator, and its rotor mast its slide", async () => {
    const { mech, parts } = await loadModel(helicopter, true);
    expect(mech.connections.filter((c) => c.freed).map((c) => c.male)).toContain(1255);
    expect(mech.bodyOf[1256]).not.toBe(0);
    const mast = mech.connections.find((c) => c.male === 211 && c.female === 340)!;
    expect(parts[211].name).toBe('3707.dat');
    expect(mast).toMatchObject({ kind: 'slide', turns: true });
  });
});
