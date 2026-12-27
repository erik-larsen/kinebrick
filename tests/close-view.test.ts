import { describe, expect, it } from 'vitest';
import { CLOSE_VIEWS } from '../scripts/drags/drag.ts';

describe('the views from close by, where no usual one shows a part', () => {
  it('go all round, from above, level and below, the farther first', () => {
    expect(new Set(CLOSE_VIEWS.map((v) => `${v.from} ${v.up} ${v.round}`)).size).toBe(3 * 8 * 24);
    expect(CLOSE_VIEWS[0]).toEqual({ from: 500, up: 30, round: 0 });
    const far = CLOSE_VIEWS.map((v) => v.from);
    expect(far).toEqual([...far].sort((a, b) => b - a));
    expect(Math.min(...CLOSE_VIEWS.map((v) => v.up))).toBe(-60);
    expect(Math.max(...CLOSE_VIEWS.map((v) => v.up))).toBeLessThan(90);
  });
});
