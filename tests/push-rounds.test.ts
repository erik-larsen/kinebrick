import { describe, expect, it } from 'vitest';
import { pushedControls, roundsLeft, turnsBack, whyRoundsFail } from '../scripts/drags/push-rounds.ts';
import type { PanelRow } from '../src/panel-rows.ts';

// The figures are those of 29 December 2026: how far the check turned each control, and where the motor turned back.
describe('the rounds of a pushed row', () => {
  const wing = { part: 2530, reach: [-1.01, 1.5] as [number, number] };
  const arm = { part: 299, reach: [-1.52, 0.1] as [number, number] };

  it('pass where both ends come near the check in each round, whichever way the page counts', () => {
    expect(whyRoundsFail(arm, [0.1, -1.52, 0.1, -1.52, 0.1, -1.5])).toBe(null);
    expect(whyRoundsFail(arm, [-0.1, 1.52, -0.1, 1.52, -0.1, 1.5])).toBe(null);
    expect(whyRoundsFail(arm, [-1.52, 0.1, -1.52, 0.1, -1.52, 0.1, -0.7])).toBe(null); // the rounds after are not judged
    // Further than the check, which turns a control only so far (the 42065's function 5).
    expect(whyRoundsFail({ part: 567, reach: [0, 1.5] }, [2.6, -0.02, 2.6, -0.02, 2.6, -0.02])).toBe(null);
    // A short way may fall short by 0.05 radians (the 42111's function 6).
    expect(whyRoundsFail({ part: 0, reach: [0, 0.1] }, [0.08, 0, 0.081, 0, 0.08, 0])).toBe(null);
  });

  it('fail where one end falls short, comes at two places, or is not reached often enough', () => {
    expect(whyRoundsFail(arm, [0.1, -1.52, 0.1, -0.68, 0.1, -1.52])).toBe('p299 ended 0.84 rad short of the check, of 1.62');
    expect(whyRoundsFail(wing, [1.52, -1.22, 1.51, -0.83, 1.52, -0.92])).toBe('p2530 came to the same end at -1.22 and at -0.83 rad');
    expect(whyRoundsFail(wing, [1.52, -0.9, 1.51])).toBe('p2530 came to 3 ends of 6');
  });

  it('are no fault of a row still at them as its time ran out, where the ends it came to are right', () => {
    // The 42110's door on an iMac, 2 January 2027: 5 ends in 120.1 s, and all 6 in 119.2 s the time after.
    const door = { part: 1902, reach: [-1.5, 0] as [number, number] };
    const five = [1.754, 0.007, 1.754, 0.007, 1.754];
    expect(whyRoundsFail(door, five)).toBe('p1902 came to 5 ends of 6'); // it had stopped
    expect(whyRoundsFail(door, five, true)).toBe(null);
    expect(roundsLeft([[door, five]])).toBe('p1902 came to 5 ends of 6');
    expect(roundsLeft([[door, [...five, 0.007]]])).toBe(null);
    // Of several controls each is told, the one that is done too.
    expect(roundsLeft([[{ part: 1816, reach: [0, 1.5] }, [...five, 0.007, 1.754]], [door, [1.754]]])).toBe('p1816 came to 6 ends of 6, p1902 came to 1 ends of 6');
    for (const few of [[], [1.754], [1.754, 0.007]]) expect(whyRoundsFail(door, few, true)).toBe(null);
    // A fault that the ends it came to show already is one, whatever the time.
    expect(whyRoundsFail(door, [0.7, 0.007, 0.7], true)).toBe('p1902 ended 0.8 rad short of the check, of 1.5');
    expect(whyRoundsFail(wing, [1.52, -1.22, 1.51, -0.83], true)).toBe('p2530 came to the same end at -1.22 and at -0.83 rad');
  });

  it('are a fault of a control that never turned back, though it was at its turn for long enough', () => {
    const door = { part: 1902, reach: [-1.5, 0] as [number, number] };
    // It rocks or creeps: no end, or one alone, in the whole time.
    expect(whyRoundsFail(door, [], true, 120)).toBe('p1902 never turned back in its time (0 ends of 6)');
    expect(whyRoundsFail(door, [0.02], true, 60)).toBe('p1902 never turned back in its time (1 ends of 6)');
    // Of several controls, one whose turn began late may still turn back; and two ends are judged as ends.
    expect(whyRoundsFail(door, [], true, 20)).toBe(null);
    expect(whyRoundsFail(door, [1.754, 0.007], true, 120)).toBe(null);
  });

  it('are asked of pushed controls that have ends alone', () => {
    const row = (more: object) => ({ control: 5, moves: [], stays: [], ...more }) as unknown as PanelRow;
    expect(pushedControls(row({ pushed: true }), [[0.1, -1.52]])).toEqual([{ part: 5, reach: [-1.52, 0.1] }]);
    expect(pushedControls(row({ pushed: true }), undefined)).toEqual([]);
    expect(pushedControls(row({}), [[0.1, -1.52]])).toEqual([]);
    expect(pushedControls(row({ pushed: true, endless: true }), [[1.5, -1.5]])).toEqual([]);
    expect(pushedControls(row({ pushed: true, spring: true }), [[1.5, -1.5]])).toEqual([]);
    const controls = [{ part: 5, reach: [0, 1], pushed: true }, { part: 6, reach: [0, 1] }, { part: 7, reach: [-1, 1], pushed: true, endless: true }];
    expect(pushedControls(row({ controls }), [[1, 0], [1, 0], [1, -1]])).toEqual([{ part: 5, reach: [0, 1] }]);
    expect(turnsBack(arm)).toBeCloseTo(0.0324, 6);
  });
});
