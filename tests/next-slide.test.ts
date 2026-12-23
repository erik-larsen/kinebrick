import { existsSync } from 'node:fs';
import type { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { firstStepsViewer, mechanismInWords, rowOf } from '../scripts/first-steps-viewer.ts';
import { NextSlide } from '../src/next-slide.ts';
import { runSteps } from '../src/pieces.ts';

// The slide a row's next first step needs, asked for in the reading that the step before it makes (see
// src/next-slide.ts). Every row whose first steps slide a part, 23 December 2026: each ends with the same
// mechanism and every part in the same place as with each slide asked for at its own step. Only the parts
// within NEAR LDU of the row's controls are read, 31 to 411 of them: the nine whole models gave the same
// answer, and took 5 minutes. Needs the OMR files and the library in ldraw/.
const NEAR = 150;
const rows = [
  { set: '42042-1', number: 6, readings: [4, 3] },
  { set: '42042-1', number: 11, readings: [4, 3] },
  { set: '42078-1', number: 12, readings: [4, 3] },
  { set: '42082-1', number: 6, readings: [4, 3] },
  { set: '42082-1', number: 8, readings: [4, 3] },
  { set: '42095-1', number: 4, readings: [4, 3] },
  { set: '42114-1', number: 7, readings: [2, 2] },
  { set: '8270-1', number: 5, readings: [8, 5] },
  { set: '8837-1', number: 5, readings: [2, 2] },
];
const missing = (set: string, number: number) => !existsSync('ldraw/parts') || !existsSync(rowOf(set, number).file);
const farthest = (a: Matrix4[], b: Matrix4[]) => Math.max(...a.map((m, i) => Math.max(...m.elements.map((e, j) => Math.abs(e - b[i].elements[j])))));

describe("a row's next slide, asked for one step early", () => {
  for (const { set, number, readings } of rows) {
    it.skipIf(missing(set, number))(`the ${set}'s function ${number} ends the same, in ${readings[1]} readings, not ${readings[0]}`, async () => {
      const ends = [];
      for (const early of [false, true]) {
        const k = await firstStepsViewer(rowOf(set, number), NEAR);
        const results: unknown[] = [];
        runSteps(k.run(early, (_, result) => results.push(result)));
        ends.push({ places: k.matrices(), mechanism: mechanismInWords(k.mech), results, readings: k.count.read });
      }
      const [late, early] = ends;
      expect(early.mechanism).toEqual(late.mechanism);
      expect(farthest(early.places, late.places)).toBeLessThan(1e-6);
      expect(early.results).toEqual(late.results);
      expect([late.readings, early.readings]).toEqual(readings);
    }, 60_000);
  }

  // Stopped after its first step, before the one that slides the stick across its gate.
  it.skipIf(missing('42082-1', 6))('is taken back where the row stops first: the stick sits fast on its axle again', async () => {
    const ends = [];
    for (const early of [false, true]) {
      const k = await firstStepsViewer(rowOf('42082-1', 6), NEAR);
      const stick = k.steps[1].part;
      let steps = 0;
      const run = k.run(early, () => steps++);
      while (!steps) run.next();
      if (early) expect(k.mech.slid).toEqual([stick]);
      run.return();
      k.nextSlide.takeBack();
      expect([...k.slid]).toEqual([]);
      expect(k.mech.joints.some((j: any) => j.asked)).toBe(false);
      ends.push({ k, stick, places: k.matrices(), mechanism: mechanismInWords(k.mech) });
    }
    const [late, early] = ends;
    expect(early.mechanism).toEqual(late.mechanism);
    expect(farthest(early.places, late.places)).toBeLessThan(1e-6);
    // Another row asks for it as if for the first time, and it slides.
    expect(early.k.setup.slideOnAxle(early.stick)).toBe(true);
  }, 60_000);
});

// The same with a mechanism that is only what it says of its slides: `can`, the parts that can slide;
// `due`, whether the step's end needs a reading.
describe('NextSlide', () => {
  const viewer = (can: number[], upright = true) => {
    const slid = new Set<number>();
    const v = { slid, mech: { slid: [] as number[] }, reads: 0, read: () => {}, next: null as any };
    v.read = () => {
      v.reads++;
      v.mech = { slid: [...slid].filter((p) => can.includes(p)) };
    };
    v.next = new NextSlide(slid, () => v.mech as any, () => upright, v.read, () => {});
    return v;
  };

  it('serves the next step with the reading of this one', () => {
    const v = viewer([7]);
    v.next.wants(7);
    v.next.during(v.read);
    expect([v.mech.slid, v.reads]).toEqual([[7], 1]);
    v.next.begin(7);
    v.next.takeBack(); // its own step has begun: the slide stays
    expect([v.mech.slid, v.reads]).toEqual([[7], 1]);
  });

  it('asks for nothing where no reading is due, and in the next one that is', () => {
    const v = viewer([7]);
    v.next.wants(7);
    v.next.during(() => {});
    expect([[...v.slid], v.reads]).toEqual([[], 0]);
    v.next.during(v.read);
    expect([v.mech.slid, v.reads]).toEqual([[7], 1]);
  });

  it('leaves a part that cannot slide, or is tilted, to its own step', () => {
    for (const v of [viewer([]), viewer([7], false)]) {
      v.next.wants(7);
      v.next.during(v.read);
      expect([[...v.slid], v.mech.slid]).toEqual([[], []]);
    }
  });

  it('takes the asked slide back once, and no other', () => {
    const v = viewer([3, 7]);
    v.slid.add(3); // slid by hand before
    v.next.wants(7);
    v.next.during(v.read);
    v.next.takeBack();
    expect([v.mech.slid, v.reads]).toEqual([[3], 2]);
    v.next.takeBack();
    expect(v.reads).toBe(2);
  });
});
