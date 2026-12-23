// On a train layout, what rides along rides with a train before the track (decision 555): a rail's
// connection point counts only where no other body's lies within RIDE_REACH (LOAD_REACH, 40 LDU).
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { decorations, RIDE_REACH, rideAlong } from '../src/inference/rideAlong.ts';
import type { WorldCylinder } from '../src/inference/shared.ts';
import type { PlacedPart } from '../src/ldr.ts';

// Each in a submodel of its own: the track's, a car's, or the loose part's (see trackSubmodels).
const placed = (x: number, submodel = 'car.ldr'): PlacedPart => ({ name: '3001.dat', color: 16, matrix: new Matrix4().makeTranslation(x, 0, 0), submodel });
const point = (part: number, x: number) => ({ part, start: new Vector3(x, 0, 0), dir: new Vector3(0, -1, 0), gender: 'M', secs: [{ shape: 'R', radius: 6, length: 4 }] }) as unknown as WorldCylinder;

describe('on a train layout, a rail is the last thing to ride with', () => {
  it('the reach is the gap a load may stand above a train', () => {
    expect(RIDE_REACH).toBe(40);
  });

  // A loose part at x 0, a rail's connection point at x 5 (part 1), and a car's at `car` (part 2).
  const anchorOf = (car: number, rails?: Set<number>) => rideAlong([placed(0, 'load.ldr'), placed(5, 'track.ldr'), placed(car)], [point(1, 5), point(2, car)], [], [0], undefined, [], null, null, rails)[0].female;
  it('a loose part rides with a car within reach, though a rail is nearer', () => {
    expect(anchorOf(30, new Set([1]))).toBe(2);
  });
  it('out of reach of any car, with the nearest, a rail among them', () => {
    expect(anchorOf(60, new Set([1]))).toBe(1);
  });
  it('off a layout, with the nearest, as before', () => {
    expect(anchorOf(30)).toBe(1);
  });

  // A figure (part 0) by a rail (part 1, at x 5) and a car's part (part 2), on a layout.
  const figureWith = (car: number) => decorations([placed(0, 'figure.ldr'), placed(5, 'track.ldr'), placed(car)], ['figure', 'rail', 'structure'], [point(1, 5), point(2, car)], [])[0].female;
  it("a figure rides with a car's part within reach, though a rail is nearer", () => {
    expect(figureWith(30)).toBe(2);
  });
  it('a figure with no car in reach rides with the track', () => {
    expect(figureWith(60)).toBe(1);
  });

  // A figure whose feet are at y, by a car's part 5 LDU from it, the rail heads at y -16 (up is -y).
  const standing = (y: number, joined = false) => {
    const legsAt = { ...placed(0, 'figure.ldr'), matrix: new Matrix4().makeTranslation(0, y - 28, 0) };
    const legs = { ...point(0, 0), start: new Vector3(0, y, 0) };
    const fit = joined ? [{ male: 0, female: 2, kind: 'rigid' as const, from: new Vector3(), to: new Vector3() }] : [];
    return decorations([legsAt, placed(60, 'track.ldr'), placed(5)], ['figure', 'rail', 'structure'], [legs, point(1, 60), point(2, 5)], fit, new Map(), [{ part: 1, from: new Vector3(60, -16, 0) }]);
  };
  it("a figure on the ground beside a train is held to the track, though a car's part is nearer", () => {
    expect(standing(0)).toMatchObject([{ male: 0, female: 1, kind: 'rigid' }]);
  });
  it('a figure standing higher than the rail heads rides with the car', () => {
    expect(standing(-30)[0].female).toBe(2);
  });
  it('a figure joined to a car by a fit is left alone', () => {
    expect(standing(0, true)).toEqual([]);
  });

  // A part of the track's own submodel (a loose sleeper) rides with its rails, whatever train stands above it.
  it("a part of the track's own submodel rides with the rails", () => {
    const ps = [placed(0, 'track.ldr'), placed(5, 'track.ldr'), placed(30)];
    expect(rideAlong(ps, [point(1, 5), point(2, 30)], [], [0], undefined, [], null, null, new Set([1]))[0].female).toBe(1);
  });

  // A loose part by a train wheel (part 1, at x 5) and a car's part (part 2, at x 60) (decision 586).
  it('a loose part never rides with a train wheel, on a layout', () => {
    const ps = [placed(0, 'load.ldr'), placed(5), placed(60)];
    const cs = [point(1, 5), point(2, 60)];
    expect(rideAlong(ps, cs, [], [0], undefined, [], null, null, new Set([9]), new Set([1]))[0].female).toBe(2);
    expect(rideAlong(ps, cs, [], [0])[0].female).toBe(1);
  });
});
