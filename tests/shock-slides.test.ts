import { existsSync, readFileSync } from 'node:fs';
import { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { libraryConnections } from '../src/connections.ts';
import { rodApart } from '../src/inference/pistons.ts';
import { inferMechanism, libraryName } from '../src/mechanism.ts';
import type { PlacedPart } from '../src/ldr.ts';
import { hasNoSpring } from '../src/springs.ts';

const table = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const roles = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
const placed = (name: string, x: number, y: number, z: number): PlacedPart => ({ name, color: 16, matrix: new Matrix4().makeTranslation(x, y, z) });

describe('a shock absorber in two parts', () => {
  // A 6.5L shock as its complete part (73129) places its halves: the rod 4254 110 above the
  // cylinder 4255, fully out.
  const mech = inferMechanism([placed('4255.dat', 0, 0, 0), placed('4254.dat', 0, 110, 0)], table, roles, []);
  const slide = mech.joints.find((j) => j.kind === 'slide');

  // Each end stop has ALIGN_TOLERANCE (1 LDU) beyond it, the tolerance the rod is found in its
  // cylinder with (see shockAbsorbers in pistons.ts).
  it('slides, and turns, between its end stops: fully out as built, 20 LDU to fully in, and 1 LDU beyond each', () => {
    expect(slide).toBeDefined();
    expect(slide!.turns).toBe(true);
    const [lo, hi] = slide!.range!;
    expect(Math.min(Math.abs(lo), Math.abs(hi))).toBeCloseTo(1, 6);
    expect(Math.max(Math.abs(lo), Math.abs(hi))).toBeCloseTo(21, 6);
  });

  // The coil as the complete part places it, 56 above the cylinder, with a brick nearer it than the rod.
  it.each(['70038.dat', '22977.dat'])('takes its coil (%s) along with the rod, not with what is nearest it', (coil) => {
    const all = inferMechanism([placed('4255.dat', 0, 0, 0), placed('4254.dat', 0, 110, 0), placed(coil, 0, 56, 0), placed('3701.dat', 20, 56, 0)], table, roles, []);
    expect(all.bodyOf[2]).toBe(all.bodyOf[1]);
    expect(all.bodyOf[2]).not.toBe(all.bodyOf[0]);
    expect(all.loose).not.toContain(2);
  });

  it('is held by its spring at rest: its slide and its joint say so', () => {
    expect(mech.connections.some((c) => c.kind === 'slide' && c.springHeld === true)).toBe(true);
    expect(slide!.springHeld).toBe(true);
  });

  it('is not held where data/springs.json says its cylinder has no spring: a pneumatic pump, which a crank works (the 8110, whose pump its motor could not move)', () => {
    for (const [base, rod] of [['2943a.dat', '2944c02.dat'], ['2943ac01.dat', '2944c02.dat'], ['u9413.dat', '2944c02.dat']]) {
      const { from, to, dir } = table.shocks![base][0];
      const out = (from + to) / 2;
      const pump = inferMechanism([placed(base, 0, 0, 0), placed(rod, dir[0] * out, dir[1] * out, dir[2] * out)], table, roles, []).joints.find((j) => j.kind === 'slide');
      expect(pump, base).toBeDefined();
      expect(pump!.springHeld, base).toBeUndefined();
    }
    // The 42043's and 42053's own base says so too; a shock absorber has a spring, and a cylinder the file doesn't name isn't known to have none.
    expect(['2943-v2.dat', '4255.dat', '32181c01.dat'].map(hasNoSpring)).toEqual([true, false, false]);
  });

  const slides = (parts: PlacedPart[]) => inferMechanism(parts, table, roles, []).connections.filter((c) => c.kind === 'slide' && c.springHeld).map((c) => [c.male, c.female]);

  it('is still one where its rod is built up to 2 LDU off its axis, with no other near (the 42125, 1.002 off)', () => {
    expect(slides([placed('4255.dat', 0, 0, 0), placed('4254.dat', 1.002, 110, 0)])).toEqual([[1, 0]]);
    expect(slides([placed('4255.dat', 0, 0, 0), placed('4254.dat', 2.1, 110, 0)])).toEqual([]);
  });

  it('keeps the rod on its axis, and only that one, where another stands 1.5 LDU off', () => {
    expect(slides([placed('4255.dat', 0, 0, 0), placed('4254.dat', 1.5, 100, 0), placed('4254.dat', 0, 110, 0)])).toEqual([[2, 0]]);
  });
});

// The 42043's pneumatic pump, drawn as its pieces under a number of its own file: the base 2943-v2, the
// cylinder 99799 on it, the cap 2941 and the piston rod 2944, 111.4 above the base (its stroke is 100 to 140).
describe("the 42043's pump", () => {
  const pump = (rodAt: number) => [placed('42043 - 2943-v2.dat', 0, 0, 0), placed('99799.dat', 0, -88, 0), placed('2941.dat', 0, -90, 0), placed('2944.dat', 0, -rodAt, 0)];
  const read = (rodAt: number) => inferMechanism(pump(rodAt), table, roles, []);
  const apart = (rodAt: number, rod: number, cylinder: number) => rodApart(pump(rodAt), read(rodAt).connections, table, (name) => libraryName(name, table), rod, cylinder);

  it('has its rod sliding in it, and its cylinder and cap fixed to its base', () => {
    const mech = read(111.4);
    expect(mech.connections.filter((c) => c.kind === 'slide').map((c) => [c.male, c.female])).toEqual([[3, 0]]);
    expect(mech.bodyOf[1]).toBe(mech.bodyOf[0]);
    expect(mech.bodyOf[2]).toBe(mech.bodyOf[0]);
    expect(mech.bodyOf[3]).not.toBe(mech.bodyOf[0]);
  });

  it('counts its rod as apart only where it is a rod with its cylinder and does not slide in it', () => {
    expect(apart(111.4, 3, 0)).toBe(false);
    expect(apart(160, 3, 0)).toBe(true); // drawn beyond its stroke
    expect(apart(160, 3, 2)).toBe(false); // the cap is no cylinder
  });
});

const CLAW = 'omr/8868-1 Air Tech Claw Rig.mpd';
it.skipIf(!existsSync(CLAW) || !existsSync('ldraw/parts'))("the 8868's compressor: its rod p3360 slides in its base p2721, held by nothing", async () => {
  const { mech } = await loadModel(CLAW, true);
  const slides = mech.connections.filter((c) => c.kind === 'slide' && c.male === 3360 && c.female === 2721);
  expect(slides).toHaveLength(1);
  expect(slides[0].springHeld).toBeUndefined();
});
