import { describe, expect, it } from 'vitest';
import { judgedByHand } from '../scripts/drags/by-hand.ts';

// The sweep's judgement by the hand, on the figures of three stored records (24 December 2026).
const a = (control: string, way: number, went: number, moved: Record<string, [number, number]> = {}, stops: string[] = []) => ({ control, way, went, stops, moved });
const b = (control: string, controlWent: [number, number], moved: string[], went: Record<string, [number, number]> = {}) => ({ control, seen: true, controlWent, moved, went, staysWent: {}, staysMoved: [] as string[], stops: [] });

describe('the hand judges what the turn cannot take', () => {
  // The 42077's function 4: the turn takes two of its four suspension controls, the hand all four.
  const fn = { control: ['p517', 'p102'], moves: ['p1081', 'p104'] };
  const line = (handMoves: string[]) => ({
    verdict: 'not shown',
    why: 'A: p1081 not moved',
    A: [a('p517', 1, 0), a('p517', -1, 0), a('p102', 1, 0.23, { p104: [23, 6.59] }), a('p102', -1, 0, {}, ['104/1086'])],
    B: [b('p517', [0, 13.9], handMoves, { p1081: [24.21, 3.63] }), b('p102', [13.64, 13.05], ['p104'], { p104: [20.96, 6.02] })],
  });

  it('each control by itself: the hand those the turn does not take, the turn the others', () => {
    const out = judgedByHand(fn, line(['p1081']), undefined);
    expect(out.verdict).toBe('shown');
    expect(out.why).toBeUndefined();
    expect(out.judgedByHand).toContain('by hand p517');
  });

  it('is not shown where the hand leaves a part of its control still', () => {
    const out = judgedByHand(fn, line([]), undefined);
    expect(out.verdict).toBe('not shown');
    expect(out.why).toBe('by hand: p1081 not moved');
  });

  it('is not shown where a control goes neither way', () => {
    const still = line(['p1081']);
    still.B[0].controlWent = [0, 0];
    expect(judgedByHand(fn, still, undefined).verdict).toBe('not shown');
  });
});

describe('a slow part counts by hand too, at half of what the rate predicts', () => {
  const why = 'B: no listed part moved by hand';

  it("the 42055's upper works: 0.99 degrees for 867 of the motor", () => {
    const line = { verdict: 'not shown', why, A: [a('p3153', 1, 15.3, { p418: [0, 1] })], B: [b('p3153', [7.98, 866.8], [], { p418: [0, 0.99] })] };
    const fn = { control: 'p3153', moves: ['p418'] };
    expect(judgedByHand(fn, line, [{ p418: [0.00114, 0] }]).verdict).toBe('shown');
    // Under half of it, or with no rate: as before.
    expect(judgedByHand(fn, { ...line, B: [b('p3153', [7.98, 866.8], [], { p418: [0, 0.4] })] }, [{ p418: [0.00114, 0] }]).verdict).toBe('not shown');
    expect(judgedByHand(fn, line, undefined).verdict).toBe('not shown');
  });

  it("not where the control itself sticks: the 8855's stick, 0.3 degrees", () => {
    const line = { verdict: 'not shown', why, A: [a('p144', 1, 0)], B: [b('p144', [1.01, 0.3], [], { p347: [0, 0.29] })] };
    expect(judgedByHand({ control: 'p144', moves: ['p347'] }, line, [{ p347: [0.916, 0] }]).verdict).toBe('not shown');
  });
});
