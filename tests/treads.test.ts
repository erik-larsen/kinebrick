import { Matrix4 } from 'three';
import { expect, test } from 'vitest';
import { type Kept, rowMeasure, type Tread, wasCarried } from '../scripts/drags/treads.ts';

// A wheel of radius 38 under a plane that went `went` along the ground and sank by `sank`: rolled `rolled` by
// the solver, its middle carried `carried` upwards as seen from the plane.
const wheel = ({ went = 0, sank = 0, rolled = 0, carried = 0 }): Tread => {
  const stand = new Matrix4().makeTranslation(went, sank, 0);
  return { part: 7, nth: 0, rolled, center: [went, sank - carried, 0], standPart: 0, stand: stand.toArray(), radius: 38, shown: stand.clone().multiply(new Matrix4().makeRotationZ(rolled / 38)).toArray(), track: false };
};
const start = [wheel({})];
const turn = 2 * Math.PI * 38;
// What is measured over some looks, the last as given.
const over = (looks: Tread[], kept: Kept = new Map()) => ({ last: looks.map((t) => rowMeasure(start, [t], kept)).at(-1)!, kept });

test('a wheel that rolls the model has rolled about its own axle', () => {
  expect(over([wheel({ went: 130, rolled: 130 })]).last).toMatchObject({ rolled: 130, travel: 130, seen: true, done: true });
});

test('after a whole turn a wheel stands as it stood: it turned where a look on the way saw it', () => {
  const [half, whole] = [wheel({ went: turn / 2, rolled: turn / 2 }), wheel({ went: turn, rolled: turn })];
  expect(over([whole]).last.seen).toBe(false);
  expect(over([half, whole]).last.seen).toBe(true);
  // One the solver rolls and the screen never shows turning.
  const still = (t: Tread) => ({ ...t, shown: start[0].shown });
  expect(over([still(half), still(whole)]).last.seen).toBe(false);
});

test('landing gear that folds carries its wheel, which rolls a little on the ground', () => {
  // As the 42066's: 9 LDU rolled, 44 carried.
  const { last, kept } = over([wheel({ sank: 44, rolled: 9, carried: 44 })]);
  expect(last).toBeNull();
  expect(wasCarried(start, kept)).toBe(true);
  // Unfolded again, what it rolled stays a little off.
  expect(over([wheel({ rolled: 3 })], kept).last).toBeNull();
});

test('a castor swung round and round is carried as far as it rolls, though never far off', () => {
  const round = Array.from({ length: 49 }, (_, i) => {
    const a = (i * Math.PI) / 12;
    return { ...wheel({ rolled: 28 * a }), center: [28 * Math.cos(a) - 28, 0, 28 * Math.sin(a)] };
  });
  const { last, kept } = over(round);
  expect(last).toBeNull();
  expect(wasCarried(start, kept)).toBe(true);
});

test('a wheel on a spring, carried a little, still rolls', () => {
  expect(over([wheel({ went: 130, rolled: 130, carried: 12 })]).last.rolled).toBe(130);
});

test('a wheel that turns and that the solver rolls nowhere was not carried', () => {
  const { last, kept } = over([{ ...wheel({}), shown: wheel({ rolled: 40 }).shown }]);
  expect(last).toBeNull();
  expect(wasCarried(start, kept)).toBe(false);
});

test("the two ends of a track's run, both on the part that carries it, are looked at apart", () => {
  // As the 42069's: 180 LDU apart, and going along with the model.
  const ends = (t: Tread) => [t, { ...t, nth: 1, center: [t.center[0] - 180, t.center[1], t.center[2]] }];
  const kept: Kept = new Map();
  const looks = [10, 20, 30, 40, 50].map((went) => rowMeasure(ends(start[0]), ends(wheel({ went, rolled: went })), kept));
  expect(looks.at(-1)).toMatchObject({ rolled: 50, travel: 50, slips: [] });
  expect([...kept.values()].map((k) => Math.round(k.carried))).toEqual([0, 0]);
});
