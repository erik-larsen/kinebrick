import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { libraryConnections } from '../src/connections.ts';
import { findConnections, SEAT_SHORT } from '../src/inference/fits.ts';
import { worldCylinders } from '../src/inference/shared.ts';
import { parseModel } from '../src/ldr.ts';

// A pin or axle short of its hole by at most SEAT_SHORT along its axis is seated, where nothing else
// sits in that hole (decision 614, B1). A liftarm 1 x 3 (32523), its holes along y from y 10 to
// -10; an axle 4 (3705) turned to run along y, its end `short` LDU below the middle hole.
const table = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const axle = (y: number, x = 0) => `1 0 ${x} ${y} 0 0 -1 0 1 0 0 0 0 1 3705.dat`;
const joins = (lines: string[]) => findConnections(worldCylinders(parseModel(lines.join('\n')).parts, table), true, new Set()).map((c) => `${c.male}-${c.female} ${c.kind}`);
const liftarm = '1 4 0 0 0 1 0 0 0 1 0 0 0 1 32523.dat';
// The axle's end at y -10 - short: its middle 40 below that.
const short = (s: number) => axle(10 + s + 40);
describe('a pin or axle short of its hole', () => {
  it(`is seated ${SEAT_SHORT} LDU short, and is not 3 LDU short`, () => {
    expect(joins([liftarm, short(2)])).toContain('1-0 revolute');
    expect(joins([liftarm, short(3)])).toEqual([]);
  });
  it('is seated half a stud short as well, and joins as it would pushed in', () => {
    expect(joins([liftarm, short(0.5)])).toEqual(joins([liftarm, short(-1.5)]));
  });
  it('is not seated in a hole another axle already sits in', () => {
    expect(joins([liftarm, short(2), axle(0, 0).replace('3705', '4519')]).filter((j) => j.startsWith('1-'))).toEqual([]);
  });
});
