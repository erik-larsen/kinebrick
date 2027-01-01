// The mechanisms kept from readings after a shift (src/readings.ts, decision 739's order): a reading
// used again equals one made afresh. Every click-in position of each slider of three sets is
// visited twice, as the viewer reads a shift (readAsBuilt, at rest: the ring and its riders moved,
// the rest as built); the second visit takes the kept mechanism, which is compared whole (bodies,
// joints, connections, gears, meshes, couplings, loops: every field, numbers to 6 decimals) with a
// fresh reading. Between visits each kept mechanism is used, a Kinematics made on it and its first
// joint that moves turned, so that nothing the solver does to it goes unseen.
import { existsSync, readdirSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { freedInRecord, keptThroughReset, whole } from '../scripts/kept-through-reset.ts';
import { firstStepsViewer, rowOf } from '../scripts/first-steps-viewer.ts';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import type { PlacedPart, PlacedPath } from '../src/ldr.ts';
import { type Mechanism, pathsBack, type Pivots } from '../src/mechanism.ts';
import { runSteps } from '../src/pieces.ts';
import { KeptReadings, readingKey } from '../src/readings.ts';
import { findSliders, sliderMovedTo } from '../src/shift.ts';
import { letGoOwnSlides } from '../src/slide.ts';

const SETS = ['42029-1', '42094-1', '8258-1'];
const fileOf = (set: string) => (existsSync('omr') ? readdirSync('omr').find((f) => f.startsWith(`${set} `) && f.endsWith('.mpd')) : undefined);

// The OMR files are not in the repository: on GitHub the test is skipped.
if (SETS.every(fileOf)) {
  describe('mechanisms kept from readings after a shift', () => {
    for (const set of SETS) {
      it(`equal fresh ones at every slider position of the ${set}, visited twice`, async () => {
        const model = await loadModel(`omr/${fileOf(set)}`, true);
        const sliders = findSliders(model.parts, model.mech, model.table, model.slides);
        expect(sliders.length).toBeGreaterThan(0);
        // The model with one slider moved to `position`, as readAsBuilt places it.
        const placedAt = (slider: (typeof sliders)[number], position: number): PlacedPart[] => {
          const by = sliderMovedTo(model.parts, model.table, slider, position).multiply(model.parts[slider.part].matrix.clone().invert());
          const moved = new Set(slider.riders ?? [slider.part]);
          return model.parts.map((p, i) => (moved.has(i) ? { ...p, matrix: by.clone().multiply(p.matrix) } : p));
        };
        const visits = sliders.flatMap((slider) => slider.positions.map((position) => placedAt(slider, position)));
        const kept = new KeptReadings(visits.length);
        const keyOf = (placed: PlacedPart[]) => readingKey(placed, [], new Set(), new Set());
        for (const placed of visits) {
          const mech = kept.mechanism(keyOf(placed), () => model.read(placed).mech);
          const kin = new Kinematics(mech);
          const j = mech.joints.findIndex((_, k) => kin.jointMotion(k) !== null);
          if (j >= 0) kin.turnJoint(j, 0.3);
        }
        for (const placed of visits) {
          const key = keyOf(placed);
          expect(kept.has(key)).toBe(true);
          expect(whole(kept.mechanism(key, () => { throw new Error('not kept'); }))).toBe(whole(model.read(placed).mech));
        }
      }, 240_000);
    }
  });
} else describe.skip('mechanisms kept from readings after a shift', () => it('needs the OMR files', () => {}));

describe('the kept readings', () => {
  it('keep the newest, at most their limit, and hand back the one asked for', () => {
    const kept = new KeptReadings(2);
    const mech = (n: number) => ({ n }) as unknown as Mechanism;
    kept.mechanism('a', () => mech(1));
    kept.mechanism('b', () => mech(2));
    expect(kept.mechanism('a', () => mech(9))).toEqual(mech(1)); // 'a' is the newest now
    kept.mechanism('c', () => mech(3));
    expect([kept.has('a'), kept.has('b'), kept.has('c')]).toEqual([true, false, true]);
    kept.clear();
    expect(kept.size).toBe(0);
  });
});

// The model's first reading, kept beside the others for Reset (KeptReadings.keepFirst). Nothing drops it, so it must be one that
// no push changes: never one with an asked slide, as a model opened with `slide=` in its address has.
describe("the model's first reading", () => {
  const mech = (asked: boolean) => ({ joints: [{ kind: 'slide', asked }] }) as unknown as Mechanism;
  it('is still there when the others are dropped or pushed out', () => {
    const kept = new KeptReadings(1);
    const first = mech(false);
    kept.keepFirst('as loaded', first);
    kept.keep('a', mech(false));
    kept.keep('b', mech(false));
    kept.clear();
    expect(kept.has('as loaded')).toBe(true);
    expect(kept.mechanism('as loaded', () => { throw new Error('read again'); })).toBe(first);
  });
  const set = '42078-1';
  it.skipIf(!fileOf(set))("of the 42078, opened with its door's pin asked to slide, is not kept: a push that Reset cuts short has changed it", async () => {
    const model = await loadModel(`omr/${fileOf(set)}`, true);
    const pin = 2641;
    const read = () => model.read(model.parts, new Set(), new Set([pin])).mech;
    const [first, right] = [read(), whole(read())];
    expect(whole(first)).toBe(right);
    letGoOwnSlides(first, first.bodyOf[pin]); // the push begun, and what it gives back at its end not called
    expect(whole(first)).not.toBe(right);
    const kept = new KeptReadings();
    kept.keepFirst('slid', first);
    expect(whole(kept.mechanism('slid', read))).toBe(right);
    // With nothing asked to slide the same push changes nothing.
    const asLoaded = whole(model.mech);
    letGoOwnSlides(model.mech, model.mech.bodyOf[pin]);
    expect(whole(model.mech)).toBe(asLoaded);
  }, 120_000);
  it.skipIf(!fileOf('42082-1'))("of the 42082 is as it was after its boom's row, whose first steps slide its gate knob", async () => {
    const k = await firstStepsViewer(rowOf('42082-1', 6), 200);
    const first = k.mech as Mechanism;
    const was = whole(first);
    runSteps(k.run(true));
    expect(k.mech).not.toBe(first); // the slide was read afresh
    expect(whole(first)).toBe(was);
  }, 120_000);
});

// The same through a Reset, with the pins freed that a set's own record names: a row that frees pins is read once,
// not at each Play (see KeptReadings in src/main.ts). Each has a chain or a rope; the 8835 and the 42109 free pins.
// All the sets: scripts/kept-through-reset.ts.
const THROUGH_RESET = ['8074-1', '8416-1', '8835-1', '42109-1'];
if (THROUGH_RESET.every(fileOf)) {
  describe('mechanisms kept through a Reset', () => {
    for (const set of THROUGH_RESET) {
      it(`equal fresh ones on the ${set}, turned, put back and freed again`, async () => {
        const lots = freedInRecord(set);
        for (const f of await keptThroughReset(`omr/${fileOf(set)}`, lots)) expect(f).toMatchObject({ same: true, stays: true });
      }, 240_000);
    }
  });
} else describe.skip('mechanisms kept through a Reset', () => it('needs the OMR files', () => {}));

describe("a path's points, put back as loaded", () => {
  it('are the same points, so that whoever holds them has them back too', () => {
    const point = (x: number) => ({ center: new Vector3(x, 0, 0), axis: new Vector3(0, 0, 1), circle: false, radius: 0, turn: 0 });
    const path = { looped: false, skin: '', points: [point(0), point(10)] } as unknown as PlacedPath;
    const start = [path.points.map((p) => ({ ...p, center: p.center.clone(), axis: p.axis.clone() }))];
    const held = [...path.points]; // as a string's path of its own holds them
    for (const p of path.points) p.center = p.center.clone().setY(5);
    pathsBack([path], start);
    expect(held.map((p) => p.center.toArray())).toEqual([[0, 0, 0], [10, 0, 0]]);
    // And a later move leaves the places to go back to alone.
    path.points[0].center.setY(7);
    pathsBack([path], start);
    expect(held[0].center.toArray()).toEqual([0, 0, 0]);
  });
});

describe('the key of a reading', () => {
  it('names the pins freed, those asked to slide and the kept pins it is given', () => {
    const key = (freed: number[], slid: number[], given: number[] | Pivots | null) => readingKey([], [], new Set(freed), new Set(slid), given);
    const pivots = { pins: [3], joined: [], stuck: [] } as Pivots;
    const keys = [key([], [], null), key([3], [], null), key([], [3], null), key([], [], [3]), key([], [], []), key([], [], pivots)];
    expect(new Set(keys).size).toBe(keys.length);
    expect(key([4, 3], [], [3])).toBe(key([3, 4], [], [3]));
  });
});
