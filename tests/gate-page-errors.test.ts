// What the gate's tests keep of what goes wrong on a page (scripts/drags/page-errors.ts). (The page's own list: tests/page-errors.test.ts.)
import { describe, expect, it } from 'vitest';
import { type Aside, endOfRun, errorWords, NO_ERRORS, placeIn, putAside, sinceLast, thrownIn, withOfTheSet } from '../scripts/drags/page-errors.ts';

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

  it("leave out the browser's notice of a layout done twice, by its very words, and nothing that only speaks of it", () => {
    for (const words of NO_ERRORS) expect(sinceLast([listed({ words, stack: null })], [], [{ words }])).toEqual([]);
    expect(sinceLast([], [], [{ words: 'ResizeObserver loop' }])).toHaveLength(1);
  });

  it("are the row's that was played, not its neighbour's", async () => {
    let list: ReturnType<typeof sinceLast> = [];
    const throws = (words: string) => list.push({ kind: 'thrown', words, times: 1 });
    const page = { takeErrors: async () => list.splice(0) };
    const asides: Aside[] = [];
    throws('at the Reset');
    await putAside(page, asides, 'before fn 1');
    throws('of fn 1');
    const own = await endOfRun(page, asides, async () => (throws('of fn 2'), 'as fn 2 was started after fn 1'));
    expect(own.map((e) => e.words)).toEqual(['of fn 1']);
    expect(asides.map((a) => [a.when, a.errors[0].words])).toEqual([['before fn 1', 'at the Reset'], ['as fn 2 was started after fn 1', 'of fn 2']]);
    await putAside(page, asides, 'before fn 2');
    expect(asides).toHaveLength(2);
  });

  it('stay by the set, as its loops at fault do, when something played later is put into its record', () => {
    const aside = (when: string): Aside => ({ when, errors: [{ kind: 'thrown', words: 'x is null', times: 1 }] });
    const loop = (from: string) => ({ model: 'x', loop: `the loop from ${from}`, faults: ['it has no path'] });
    const was = { set: '1-1', asides: [aside('before fn 1')], openedLoops: [loop('p1')] };
    expect(withOfTheSet(was, { asides: [aside('before fn 1'), aside('before fn 2')], openedLoops: [loop('p1'), loop('p2')] })).toEqual({ set: '1-1', asides: [aside('before fn 1'), aside('before fn 2')], openedLoops: [loop('p1'), loop('p2')] });
    expect(withOfTheSet(was, {})).toEqual(was);
    const bare: { set: string; asides?: Aside[] } = { set: '1-1' };
    expect(withOfTheSet(bare, {})).toEqual({ set: '1-1' });
  });

  it('fail a stroke only where one was thrown while it ran', () => {
    const [e] = sinceLast([listed()], [], []);
    expect(thrownIn([e, { ...e, times: 7 }])).toEqual([errorWords(e)]);
    expect(thrownIn([{ ...e, opening: true }, { kind: 'no helper', words: 'w', times: 1 }])).toEqual([]);
  });
});
