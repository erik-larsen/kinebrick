import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { holdingAgain, onePinLinks } from '../src/inference/onePin.ts';
import type { Connection } from '../src/mechanism.ts';

// A crank that tilts an arm through a link, whose pin in the crank is a friction pin (the 42113's
// nacelles). All in the plane x = 0: the crank on the frame at 0, 0, the arm on it at 100, 0.
describe('a link that one friction pin holds', () => {
  // Parts: 0 the frame, 1 and 2 the crank (its shaft and its arm), 3 the friction pin, 4 the link, 5 the arm, 6 one body more.
  const X = new Vector3(1, 0, 0);
  const join = (kind: Connection['kind'], male: number, female: number, y: number, z: number, way = X): Connection => {
    const from = new Vector3(0, y, z);
    return { male, female, kind, from, to: from.clone().addScaledVector(way, 10) };
  };
  const held = (male: number, female: number, y: number, z: number, way = X): Connection => ({ ...join('rigid', male, female, y, z, way), held: true });
  const bodies = [0, 1, 1, 1, 1, 2, 3];
  const crank = [join('revolute', 1, 0, 0, 0), join('rigid', 1, 2, 0, 0)];
  const link = [held(3, 2, 60, 0), held(3, 4, 60, 0)];
  const arm = [join('revolute', 4, 5, 60, 80), join('revolute', 5, 0, 0, 100)];

  it('turns on it, where holding it locks a triangle', () => {
    expect(onePinLinks([...crank, ...link, ...arm], bodies)).toEqual([3]);
  });
  it('is held where the linkage moves with the pin held, or leads nowhere', () => {
    expect(onePinLinks([...crank, ...link, arm[0], join('revolute', 5, 6, 0, 100), join('revolute', 6, 0, 40, 100)], bodies)).toEqual([]);
    expect(onePinLinks([...crank, ...link, arm[0]], bodies)).toEqual([]);
  });
  it('is held by a second pin, or by a hinge that runs another way', () => {
    const second = [held(6, 2, 40, 0), held(6, 4, 40, 0)];
    expect(onePinLinks([...crank, ...link, ...second, ...arm], [0, 1, 1, 1, 1, 2, 1])).toEqual([]);
    expect(onePinLinks([...crank, ...link, join('revolute', 4, 5, 60, 80, new Vector3(0, 1, 0)), arm[1]], bodies)).toEqual([]);
  });
  it('is held where the shaft at its other end runs in every piece the pin joins', () => {
    expect(onePinLinks([...crank, ...link, ...arm, join('revolute', 2, 5, 60, 80)], bodies)).toEqual([]);
  });
  it('turns where it is two beams side by side on that shaft, and the rest has no part of it', () => {
    expect(onePinLinks([...crank, ...link, ...arm, held(3, 6, 60, 0), join('revolute', 6, 5, 60, 80)], [0, 1, 1, 1, 1, 2, 1])).toEqual([3]);
  });
  it('is found with a freed pin beside it holding again', () => {
    // The crank's arm sits on its shaft's part by a friction pin (6) 30 along, which the user freed: the
    // crank is two bodies and the triangle has a fourth line, until that pin holds again.
    const freed = { ...held(6, 2, 30, 0), kind: 'revolute' as const, held: false, stiff: true, freed: true };
    const all = [crank[0], join('rigid', 6, 1, 30, 0), freed, ...link, ...arm];
    expect(onePinLinks(all, [0, 1, 2, 2, 2, 3, 1])).toEqual([]);
    expect(onePinLinks(holdingAgain(all, new Set([6])), [0, 1, 1, 1, 1, 2, 1])).toEqual([3, 6]); // 6 by the same rule, and free already
    expect(holdingAgain(all, new Set([3]))).toEqual(all); // a pin that holds anyway
  });
  it('is no link where its two ends lie on one line, or where no friction pin holds it', () => {
    expect(onePinLinks([...crank, ...link, join('revolute', 4, 5, 60, 0), arm[1]], bodies)).toEqual([]);
    expect(onePinLinks([...crank, join('rigid', 3, 2, 60, 0), join('rigid', 3, 4, 60, 0), ...arm], bodies)).toEqual([]);
  });
});
