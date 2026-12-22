import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Mechanism } from '../src/mechanism.ts';
import { loadModel } from '../scripts/load-model.ts';

// Parts the reading took whole, or had no teeth or travel for (data/corrections.ldr,
// data/roles.json). Each test reads a set from its model file in models/, or from the OMR's, which
// a checkout on GitHub does not have.
const slideOf = (mech: Mechanism, a: number, b: number) =>
  mech.joints.find((j) => j.kind === 'slide' && j.springHeld && j.sliding && [...j.sliding].sort((x, y) => x - y).join() === [a, b].sort((x, y) => x - y).join());

describe('parts read as their pieces, and gears and shock absorbers the reading did not know', () => {
  it('8855: the propeller turns with its gear, whose off-centre hole holds the crank’s axle', async () => {
    const { parts, mech } = await loadModel('models/8855-Prop Plane.mpd', false);
    expect(parts[428].name).toBe('3701.dat'); // the brick keeps the number of the assembly 2742c01
    expect(parts[598].name).toBe('8855-2740.dat');
    expect(parts[599].name).toBe('2742.dat');
    expect(mech.gears.find((g) => g.part === 598)?.teeth).toBe(24);
    expect(mech.bodyOf[599]).toBe(mech.bodyOf[598]); // the propeller, on the gear's shaft
    expect(mech.bodyOf[428]).not.toBe(mech.bodyOf[598]);
    const held = (a: number, b: number) => mech.connections.find((c) => [c.male, c.female].sort((x, y) => x - y).join() === [a, b].sort((x, y) => x - y).join())?.kind;
    expect(held(598, 428)).toBe('revolute');
    expect(held(598, 91)).toBe('revolute'); // the axle p91, 16 LDU off the gear's own
  }, 120000);

  it('8448: each half of the rear deck’s shock absorber (32181c01, 32183c02) slides on the other, 60 LDU of travel', async () => {
    const { parts, mech } = await loadModel('models/8448-Super Car.mpd', false);
    expect(parts[1147].name).toBe('32181c01.dat');
    expect(parts[1148].name).toBe('32183c02.dat');
    const slide = slideOf(mech, 1147, 1148);
    expect(slide).toBeDefined();
    // The block's 30 to 90, and the play at each end.
    const [least, most] = slide!.range!;
    expect(most - least).toBeGreaterThanOrEqual(60);
    expect(most - least).toBeLessThan(63);
  }, 240000);

  const ducati = 'omr/42107-1 Ducati Panigale V4 R.mpd';
  it.skipIf(!existsSync(ducati) || !existsSync('ldraw/parts'))('42107: the front fork’s two legs (65151-f1) are read as rod and cylinder, each sliding 40 LDU', async () => {
    const { parts, mech } = await loadModel(ducati, true);
    for (const [rod, cylinder] of [[371, 642], [376, 643]]) {
      expect(parts[rod].name).toBe('65141c01.dat');
      expect(parts[cylinder].name).toBe('65143c01.dat');
      expect(mech.bodyOf[rod]).not.toBe(mech.bodyOf[cylinder]);
      const slide = slideOf(mech, rod, cylinder);
      expect(slide).toBeDefined();
      const [least, most] = slide!.range!;
      expect(most - least).toBeGreaterThanOrEqual(40);
      expect(most - least).toBeLessThan(43);
    }
  }, 240000);

  const truck = 'omr/9397-1 Logging Truck.mpd';
  it.skipIf(!existsSync(truck) || !existsSync('ldraw/parts'))('9397: the centre of each 24 tooth clutch gear (32053) is a gear', async () => {
    const { parts, mech } = await loadModel(truck, true);
    for (const centre of [552, 685]) {
      expect(parts[centre].name).toBe('32053.dat');
      expect(mech.gears.filter((g) => g.part === centre).map((g) => g.teeth)).toEqual([24]);
    }
  }, 240000);
});
