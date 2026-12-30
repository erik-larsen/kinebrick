import { existsSync, readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import type { PlacedPart } from '../src/ldr.ts';
import { libraryName } from '../src/mechanism.ts';
import { findCatches, findSliders, type Catch, type Slider } from '../src/shift.ts';

const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
const placed = (name: string, x: number, y: number, z: number, rows = [1, 0, 0, 0, 1, 0, 0, 0, 1]): PlacedPart => ({ name, color: 16, matrix: new Matrix4().set(rows[0], rows[1], rows[2], x, rows[3], rows[4], rows[5], y, rows[6], rows[7], rows[8], z, 0, 0, 0, 1) });
const moved = (parts: PlacedPart[], which: number[], m: Matrix4) => parts.map((p, i) => (which.includes(i) ? { ...p, matrix: m.clone().multiply(p.matrix) } : p));
const across = (x: number) => new Matrix4().makeTranslation(x, 0, 0);

// A changeover catch (6641) at the middle, on an axle 8 (3707) along x through the axle hole in its
// middle (at z -20), fast in a beam at one end of the axle; and driving rings where its fork reaches
// (60 LDU from its middle), at the x given.
const [CATCH, AXLE] = [0, 1];
const FIRST_RING = 3;
const model = (rings: number[]): PlacedPart[] => [
  placed('6641.dat', 0, 0, 0),
  placed('3707.dat', 0, 0, -20),
  // A beam 2 with an axle hole (60483), its hole (its y) along x.
  placed('60483.dat', -70, 0, -20, [0, 1, 0, -1, 0, 0, 0, 0, 1]),
  ...rings.map((x) => placed('18947.dat', x, 0, -60)),
];

describe('the ring of a catch slid across (findCatches)', () => {
  const partRoles = (parts: PlacedPart[]) => parts.map((p) => roles[p.name] ?? '');
  const sliders = (parts: PlacedPart[]): Slider[] => parts.flatMap((p, i) => (p.name === '18947.dat' ? [{ part: i, base: AXLE, positions: [-10, 0, 10] }] : []));
  const ringOf = (parts: PlacedPart[], known: Catch[]) => {
    const catches = findCatches(parts, sliders(parts), partRoles(parts), known);
    return { ring: catches[0]?.ring.part, catches };
  };
  const parts = model([0, 40]);

  it('is the one it now stands at, and the first again once back', () => {
    const built = ringOf(parts, []);
    expect(built.ring).toBe(FIRST_RING);
    const slid = ringOf(moved(parts, [CATCH], across(40)), built.catches);
    expect(slid.ring).toBe(FIRST_RING + 1);
    // The fork is the same place on the catch.
    expect(slid.catches[0].fork.toArray()).toEqual(built.catches[0].fork.toArray());
    expect(ringOf(parts, slid.catches).ring).toBe(FIRST_RING);
  });
  it('is none where it stands at none, and the one it comes to from there', () => {
    const built = ringOf(parts, []);
    const between = ringOf(moved(parts, [CATCH], across(20)), built.catches);
    expect(between.ring).toBeUndefined();
    expect(ringOf(moved(parts, [CATCH], across(-30)), built.catches).ring).toBeUndefined();
    expect(ringOf(parts, between.catches).ring).toBe(FIRST_RING);
  });
  it('stays the one it shifted, though a fresh look finds none there', () => {
    const built = ringOf(parts, []);
    // The ring slid 15 LDU along its shaft (y): 61.8 LDU off the catch.
    const shifted = moved(parts, [FIRST_RING], new Matrix4().makeTranslation(0, 15, 0));
    expect(ringOf(shifted, []).ring).toBeUndefined();
    expect(ringOf(shifted, built.catches).ring).toBe(FIRST_RING);
  });
});

// The two models with such catches: the gate knob p2738 of the 42082 (its catch p2737 at the middle
// one of three rings), and the two gate sticks of the 42042 (their catches p830 and p858 each midway
// between two).
describe('the catches of the sets that slide across', () => {
  const sets = [
    { file: 'omr/42082-1 Rough Terrain Crane.mpd', knob: 2738, axle: 2735, catchPart: 2737, group: [2737, 2738, 2739], built: 2728, rings: { [-40]: 2727, 40: 2729 } },
    { file: 'omr/42042-1 Crawler Crane.mpd', knob: 831, axle: 829, catchPart: 830, group: [830, 831], built: undefined, rings: { [-20]: 576, 20: 575 } },
    { file: 'omr/42042-1 Crawler Crane.mpd', knob: 859, axle: 840, catchPart: 858, group: [858, 859], built: undefined, rings: { [-20]: 578, 20: 577 } },
  ];
  for (const { file, knob, axle, catchPart, group, built, rings } of sets) {
    it.skipIf(!existsSync(file) || !existsSync('ldraw/parts'))(`slides the ${file.slice(4, 9)}'s p${catchPart} by its knob, to each ring`, async () => {
      const L = await loadModel(file, true);
      const { mech } = L.read(L.parts.map((p) => ({ ...p })), new Set(), new Set([knob]));
      expect(mech.slid).toEqual([knob]);
      const slide = mech.joints.find((j) => j.asked)!;
      expect(new Set([slide.bodyA, slide.bodyB])).toEqual(new Set([mech.bodyOf[knob], mech.bodyOf[axle]]));

      const named = (parts: PlacedPart[]) => parts.map((p) => ({ ...p, name: libraryName(p.name, L.table) }));
      const catches = (parts: PlacedPart[], known: Catch[]) => findCatches(named(parts), findSliders(named(parts), L.mech, L.table, L.slides), L.mech.roles, known);
      const ring = (list: Catch[]) => list.find((c) => c.part === catchPart)?.ring.part;
      const asBuilt = catches(L.parts, []);
      expect(ring(asBuilt)).toBe(built);
      for (const [by, part] of Object.entries(rings)) {
        const slid = catches(moved(L.parts, group, across(Number(by))), asBuilt);
        expect(ring(slid)).toBe(part);
        // Slid home, or put back by Reset, it holds what it held as loaded: the 42042's none.
        expect(ring(catches(L.parts, slid))).toBe(built);
      }
    }, 120_000);
  }
});
