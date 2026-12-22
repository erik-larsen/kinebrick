import { describe, expect, it } from 'vitest';
import { turnFellShort } from '../scripts/drags/drag.ts';

// A sweep's turn that the check took the whole way and that ended within 0.005 rad of the check's travel
// counts as having reached it (the orchestrator's ruling of 2026-12-17 on the 42054's function 3).
describe("the sweep's stops at the end of the check's travel", () => {
  it("doesn't count a stop where the check went the whole way and the turn ended a hair short (the 42054's lever, 1.438 of 1.44 rad)", () => {
    expect(turnFellShort(1.438, 1.44, 1.44, 'limit')).toBe(false);
    expect(turnFellShort(-1.438, 1.44, 1.44, 'limit')).toBe(false);
  });
  it('counts one where the turn ended further short, or where the check stopped short itself', () => {
    expect(turnFellShort(1.43, 1.44, 1.44, 'limit')).toBe(true);
    expect(turnFellShort(1.438, 1.44, 1.44, 'dead point')).toBe(true);
    expect(turnFellShort(1.438, 1.44, 1.44, null)).toBe(true);
  });
  it("counts one in the step past the check's stop: the turn went the check's travel and stopped there", () => {
    expect(turnFellShort(1.44, 1.475, 1.44, 'limit')).toBe(true);
  });
  it("counts one where more than the check's travel was asked: a part that turns without end, asked a full turn (the 8002's shaft, 0.065 of 1.5 rad, the check at 0.07)", () => {
    expect(turnFellShort(0.065, 1.5, 0.07, 'limit')).toBe(true);
    expect(turnFellShort(-0.689, 1.5, 0.69, 'limit')).toBe(true);
    expect(turnFellShort(1.438, 1.475, 1.44, 'limit', 1.44)).toBe(false);
  });
  it('counts none where the turn went all it asked', () => {
    expect(turnFellShort(1.475, 1.475, 1.44, 'limit')).toBe(false);
  });
});
