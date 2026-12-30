import { readdirSync, readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { type Goes, inWords, sideOf, statedWay, wentWay } from '../scripts/ways.ts';

// Which way a part goes for which way its control turns (scripts/ways.ts). LDraw's y points down, and its
// axes are right-handed: x to the right and y down on the page, z goes away from the reader.
const goes = (more: Partial<Goes> = {}): Goes => ({ turned: 'anticlockwise', seenFrom: '-z', part: 'p1 1', to: 'above', source: '', ...more });

describe('a stated way', () => {
  it('is seen as a clock is: from -z, a turn that takes the top of a wheel to the left is anticlockwise', () => {
    // A right-hand turn about -z, on the wheel's top (y -1).
    const axis = new Vector3(0, 0, -1);
    const top = axis.clone().cross(new Vector3(0, -1, 0));
    expect(top.x).toBe(-1); // to the left, with x to the right
    expect(statedWay(goes(), axis, 0.3)).toBe(1);
    expect(statedWay(goes(), axis, -0.3)).toBe(-1);
    expect(statedWay(goes({ turned: 'clockwise' }), axis, 0.3)).toBe(-1);
  });
  it('is the other way from the other side, and the same whichever way the joint is read', () => {
    expect(statedWay(goes({ seenFrom: '+z' }), new Vector3(0, 0, -1), 0.3)).toBe(-1);
    expect(statedWay(goes(), new Vector3(0, 0, 1), -0.3)).toBe(1);
  });
  it("can't be told from a side the control's axis lies across", () => {
    expect(() => statedWay(goes({ seenFrom: '+x' }), new Vector3(0, 0, 1), 0.3)).toThrow("can't be seen from +x");
  });
  it('is how far the part went to its side, for each radian, below 0 the wrong way', () => {
    const axis = new Vector3(0, 0, -1);
    expect(wentWay(goes(), axis, 0.5, new Vector3(3, -10, 0))).toBeCloseTo(20);
    expect(wentWay(goes(), axis, 0.5, new Vector3(3, 10, 0))).toBeCloseTo(-20);
    // Turned the other way, the part goes the other way: the same answer.
    expect(wentWay(goes(), axis, -0.5, new Vector3(3, 10, 0))).toBeCloseTo(20);
    expect(wentWay(goes(), axis, 0, new Vector3(3, 10, 0))).toBeNull();
  });
  it('is said in words', () => {
    expect(inWords(goes({ to: 'below' }))).toBe('p1 1 should go down as the control turns anticlockwise, seen from -z');
  });
});

describe('the ways the lists state', () => {
  it('each name a way, two sides, a part and the page it is from', () => {
    for (const f of readdirSync('data/sets').filter((x) => x.endsWith('.json'))) {
      for (const fn of JSON.parse(readFileSync(`data/sets/${f}`, 'utf-8')).curated?.functions ?? []) {
        for (const g of [fn.goes ?? []].flat() as Goes[]) {
          expect(['clockwise', 'anticlockwise'], f).toContain(g.turned);
          expect(sideOf(g.seenFrom).length(), f).toBe(1);
          expect(sideOf(g.to).length(), f).toBe(1);
          expect(g.part, f).toMatch(/^p\d+ \S/);
          expect(g.source, f).toMatch(/page \d+/);
        }
      }
    }
  });
});
