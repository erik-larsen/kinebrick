import { readdirSync, readFileSync } from 'node:fs';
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

// One stick for two things (27 December 2026): the 8855's works the elevators fore and aft and the ailerons
// sideways, and a hand a little aslant takes the ailerons along. The figures are its sweep's of that night.
describe('a hand that works another function when it goes the other way', () => {
  const elevators = { control: 'p144', moves: ['p347', 'p371'], stays: ['p556', 'p561'], otherWay: { function: 2 } };
  const ailerons = { control: 'p154', moves: ['p144', 'p556', 'p561'], stays: ['p347'] };
  const line = (went: Record<string, [number, number]> = {}, turned: Record<string, [number, number]> = {}) => {
    const staysWent: Record<string, [number, number]> = { p556: [0.92, 5.24], p561: [0.97, 5.53], ...went };
    return {
      verdict: 'not shown',
      why: 'A: p347, p371 not moved',
      A: [a('p144', 1, 0, turned), a('p144', -1, 0)],
      B: [{ ...b('p144', [23.51, 26.92], ['p347', 'p371'], { p347: [0, 24.21], p371: [16.87, 0.89] }), staysWent, staysMoved: Object.keys(staysWent) }],
    };
  };

  it('is shown though it takes the other function\'s parts a little along, and the record keeps how far', () => {
    const out = judgedByHand(elevators, line(), undefined, [elevators, ailerons]);
    expect(out.verdict).toBe('shown');
    expect(out.why).toBeUndefined();
    expect(out.pardoned).toEqual({ p556: [0.92, 5.24], p561: [0.97, 5.53] });
    expect(out.decidedBy.join()).toContain('p561 went 0.97 LDU, 5.53 degrees');
  });

  it('is not shown without the mark', () => {
    const { otherWay: _, ...unmarked } = elevators;
    const out = judgedByHand(unmarked, line(), undefined, [unmarked, ailerons]);
    expect(out.verdict).toBe('not shown');
    expect(out.why).toBe('by hand: p556, p561 listed to stay moved');
    expect(out.pardoned).toBeUndefined();
  });

  it('is not shown where the other function does not list the part to move', () => {
    const out = judgedByHand(elevators, line(), undefined, [elevators, { ...ailerons, moves: ['p144', 'p556'] }]);
    expect(out.verdict).toBe('not shown');
    expect(out.why).toBe('by hand: p561 listed to stay moved');
  });

  it('is not shown where the part goes as far as the function\'s own, in degrees or in LDU', () => {
    for (const further of [[0.97, 24.21], [0.97, 30], [16.87, 5.53], [20, 5.53]] as [number, number][]) {
      const out = judgedByHand(elevators, line({ p561: further }), undefined, [elevators, ailerons]);
      expect(out.verdict).toBe('not shown');
      expect(out.why).toBe('by hand: p561 listed to stay moved');
    }
  });

  it('where the function\'s own parts only turn, pardons a slide under 1 LDU and none of 1 or more', () => {
    const turning = { ...elevators, moves: ['p347'] };
    expect(judgedByHand(turning, line(), undefined, [turning, ailerons]).verdict).toBe('shown');
    expect(judgedByHand(turning, line({ p561: [1, 5.53] }), undefined, [turning, ailerons]).why).toBe('by hand: p561 listed to stay moved');
  });

  it('pardons only what the hand moves, not what the turn moves', () => {
    // Two controls, of which the turn takes the second and moves the part with it.
    const fn = { ...elevators, control: ['p144', 'p145'] };
    const given = line();
    given.A.push(a('p145', 1, 0.5, { p561: [0.97, 5.53] }));
    given.B.push({ ...b('p145', [0, 28], []), staysWent: {}, staysMoved: [] });
    const out = judgedByHand(fn, given, undefined, [fn, ailerons]);
    expect(out.verdict).toBe('not shown');
    expect(out.why).toBe('by hand: p561 listed to stay moved');
    // Judged by the turn alone, the mark says nothing.
    const byTurn = { verdict: 'not shown', why: 'A: none not moved; p561 listed to stay moved', A: [a('p144', 1, 0.5, { p347: [0, 24], p371: [16, 1], p561: [0.97, 5.53] })], B: given.B.slice(0, 1) };
    expect(judgedByHand(elevators, byTurn, undefined, [elevators, ailerons])).toBe(byTurn);
  });

  it('judged again, the record says the same', () => {
    const once = judgedByHand(elevators, line(), undefined, [elevators, ailerons]);
    expect(judgedByHand(elevators, { ...line(), ...once, verdict: 'not shown', why: line().why }, undefined, [elevators, ailerons])).toEqual(once);
  });

  it('judged again once the mark is gone, a record keeps no word of it', () => {
    const { otherWay: _, ...unmarked } = elevators;
    const partly = judgedByHand(elevators, line({ p561: [0.97, 30] }), undefined, [elevators, ailerons]);
    expect(partly.verdict).toBe('not shown');
    expect(partly.pardoned).toEqual({ p556: [0.92, 5.24] });
    const again = judgedByHand(unmarked, partly, undefined, [unmarked, ailerons]);
    expect(again.why).toBe('by hand: p556, p561 listed to stay moved');
    expect(again.pardoned).toBeUndefined();
    expect(again.decidedBy).toBeUndefined();
  });

  it('every mark in the lists names another function that moves this one\'s control and the parts it pardons, and is signed', () => {
    const wrong: string[] = [];
    let marks = 0;
    for (const f of readdirSync('data/sets').filter((x) => x.endsWith('.json'))) {
      const fns: any[] = JSON.parse(readFileSync(`data/sets/${f}`, 'utf-8')).curated?.functions ?? [];
      fns.forEach((fn, i) => {
        if (!fn.otherWay) return;
        marks++;
        const other = fns[fn.otherWay.function - 1];
        const say = (what: string) => wrong.push(`${f} function ${i + 1}: ${what}`);
        if (!other || other === fn) return say('names no other function');
        if ((other.model ?? null) !== (fn.model ?? null)) say('names a function of another model');
        const works = [other.control ?? [], other.moves ?? []].flat();
        for (const c of [fn.control ?? []].flat()) if (!works.includes(c)) say(`the other function does not work ${c}`);
        if (!(fn.stays ?? []).some((s: string) => (other.moves ?? []).includes(s))) say('the other function moves no part listed to stay');
        const { by, date, words } = fn.otherWay.signedOff ?? {};
        if (!by || !date || !words) say('is not signed');
      });
    }
    expect(wrong).toEqual([]);
    expect(marks).toBeGreaterThan(0);
  });
});
