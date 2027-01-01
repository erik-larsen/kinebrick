import { describe, expect, it } from 'vitest';
import { Followed, madeRoom, MOVED } from '../scripts/drags/places.ts';

// A part's pose as placesOf gives it: its turning part, then its place.
const at = (x: number): number[] => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0];

// The test of the pairs of rows (scripts/drags/switch.ts) follows what the earlier row left, from the click on.
describe('what the earlier row left, followed after the switch', () => {
  it('keeps the furthest that each part was seen from where it stood', () => {
    const left = new Followed([at(0), at(10)]);
    left.see([at(3), at(10)]);
    left.see([at(0), at(10.5)]);
    expect(left.most).toEqual([3, 0.5]);
  });

  it('starts afresh where the page moved it by right, and tells how far that was; a motor that goes on after it still fails', () => {
    const control = new Followed([at(0)]);
    control.see([at(1.1)]);
    expect(control.again([at(1.4)])).toBeCloseTo(1.4, 9);
    control.see([at(1.4)]);
    expect(control.most[0]).toBeLessThan(MOVED);
    control.see([at(2.9)]);
    expect(control.most[0]).toBeGreaterThanOrEqual(MOVED);
  });

  it('a page that keeps no account of room made has made none', () => {
    const read = (kinebrick: object) => new Function('window', `return ${madeRoom}`)({ kinebrick });
    expect(read({})).toEqual([]);
    expect(read({ madeRoom: new Map([[3153, -2.5]]) })).toEqual([[3153, -2.5]]);
  });
});
