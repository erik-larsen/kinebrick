import { describe, expect, it } from 'vitest';
import { isUnder } from '../scripts/sets-under.ts';

describe('isUnder, the sets quick in the viewer', () => {
  it('goes by the slowest timed function', () => {
    expect(isUnder([39, 452, null], 9000, 1000)).toBe(true);
    expect(isUnder([39, 1412], 10, 1000)).toBe(false);
    expect(isUnder([1000], 10, 1000)).toBe(false);
  });

  it('goes by the last check where no function is timed', () => {
    expect(isUnder([], 60, 1000)).toBe(true);
    expect(isUnder([null, null], 1273, 1000)).toBe(false);
    expect(isUnder([], undefined, 1000)).toBe(false);
  });
});
