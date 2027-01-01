// What the gate's tests keep of what goes wrong on a page (scripts/drags/page-errors.ts). (The page's own list: tests/page-errors.test.ts.)
import { describe, expect, it } from 'vitest';
import { errorWords, placeIn, sinceLast, thrownIn } from '../scripts/drags/page-errors.ts';

const STACK = "TypeError: x is undefined\n    at Kinematics.turnBackOnTrail (http://localhost:5173/src/kinematics.ts?t=17:7944:21)\n    at drag (http://localhost:5173/src/interaction.ts:10:2)";
const listed = (more: object = {}) => ({ kind: 'thrown', words: 'x is undefined', stack: STACK, doing: 'drag', part: 482, times: 1, ...more });

describe("a page's errors", () => {
  it('have a place without the host and the line, the same at another commit and on another machine', () => {
    expect(placeIn(STACK)).toBe('Kinematics.turnBackOnTrail, src/kinematics.ts');
    expect([placeIn(null), placeIn('no stack')]).toEqual([undefined, undefined]);
  });

  it('are those that came since the last time, each once with how often', () => {
    const now = [listed({ times: 40 }), listed({ words: 'y', times: 2 }), listed({ words: 'z', kind: 'not drawn', stack: null, doing: 'other', part: null })];
    expect(sinceLast(now, [10, 2], [])).toEqual([
      { kind: 'thrown', words: 'x is undefined', place: 'Kinematics.turnBackOnTrail, src/kinematics.ts', doing: 'drag', part: 482, times: 30 },
      { kind: 'not drawn', words: 'z', times: 1 },
    ]);
  });

  it('are those of the browser where the page keeps no list, or its list misses one', () => {
    const thrown = [{ words: 'x is undefined', stack: STACK }, { words: 'x is undefined', stack: STACK }];
    expect(sinceLast([], [], thrown)).toEqual([{ kind: 'thrown', words: 'x is undefined', place: 'Kinematics.turnBackOnTrail, src/kinematics.ts', times: 2 }]);
    expect(sinceLast([listed({ times: 2 })], [], thrown)).toHaveLength(1);
    expect(sinceLast([listed()], [], [...thrown, { words: 'another' }])).toHaveLength(2);
  });

  it('fail a stroke only where one was thrown while it ran', () => {
    const [e] = sinceLast([listed()], [], []);
    expect(thrownIn([e, { ...e, times: 7 }])).toEqual([errorWords(e)]);
    expect(thrownIn([{ ...e, opening: true }, { kind: 'no helper', words: 'w', times: 1 }])).toEqual([]);
  });
});
