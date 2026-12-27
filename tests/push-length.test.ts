import { describe, expect, it } from 'vitest';
import { PUSH_FAR, pushLength } from '../scripts/push-length.ts';

describe('how far the check pushes a control that turns', () => {
  it('is enough for its turn, however far from its axis it is pushed, with room for what moves along', () => {
    for (const radius of [150, 242, 1000]) for (const reach of [1.5, -1.5]) expect(pushLength(reach, radius)).toBeGreaterThan(1.5 * radius);
  });
  it('is what it always was for a short lever', () => {
    expect(pushLength(1.5, 20)).toBe(PUSH_FAR);
  });
});
