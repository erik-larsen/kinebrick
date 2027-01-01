import { describe, expect, it } from 'vitest';
import { type Follows, handLines } from '../scripts/drags/hand-way.ts';
import { pullLines } from '../scripts/drags/pull-home.ts';

// The report of the ways that go against the hand. The figures are the 42037's steering gear p349, before the mend of 31
// December 2026 and with it.
const fn = (follows: Follows | undefined, turned: number | undefined, kind = 'along') => ({ B: [{ control: 'p349 32270', drags: [{ kind, amount: 1, follows, turned }] }] });
const [before, after] = [fn({ along: -1 }, -1.179), fn({ along: 0.99 }, 1.114)];

describe('the report of the way of the hand', () => {
  it('names a control that goes against it', () => {
    expect(handLines('42037-1 function 3', before, undefined).against).toEqual(['42037-1 function 3: p349, along 1: goes against the hand (-1)']);
    expect(handLines('42037-1 function 3', after, undefined).against).toEqual([]);
  });

  it('names one that the same stroke turns the other way than before', () => {
    expect(handLines('42037-1 function 3', after, before)).toEqual({ against: [], otherWay: ['42037-1 function 3: p349, along 1: its joint turned 1.114, had -1.179; with the hand 0.99, had -1'] });
    expect(handLines('42037-1 function 3', after, after).otherWay).toEqual([]);
  });

  it('holds each of the four fixed pushes against the same one of before', () => {
    const pushes = (...turned: number[]) => ({ B: [{ control: 'p9 3001', drags: turned.map((t, i) => ({ kind: 'push', amount: 1, n: i + 1, follows: { along: 0.9 }, turned: t })) }] });
    expect(handLines('x', pushes(1, -1, 2, -2), pushes(1, -1, 2, -2)).otherWay).toEqual([]);
    expect(handLines('x', pushes(1, -1, -2, -2), pushes(1, -1, 2, -2)).otherWay).toEqual(['x: p9, push 3: its joint turned -2, had 2; with the hand 0.9, had 0.9']);
  });

  it('is silent on a stroke round the control, on a knob seen edge-on, and on what did not move or was not watched', () => {
    for (const one of [fn({ along: -1 }, 1, 'round'), fn({ along: -1, edgeOn: true }, 1), fn({ along: null }, 0), fn(undefined, undefined)]) expect(handLines('x', one, one)).toEqual({ against: [], otherWay: [] });
  });

  it('is printed with the pulls, by the sweep and at the gate\'s close', () => {
    const swept = (f: object) => ({ functions: [{ function: 3, ...f }] });
    expect(pullLines('42037-1', swept(before), null).against).toHaveLength(1);
    expect(pullLines('42037-1', swept(after), swept(before)).otherWay).toHaveLength(1);
  });
});
