import { describe, expect, it } from 'vitest';
import { againstStored, apart, changedSets, changedSince, cutOf, detailTable, differences, figureList, largestGap, lostSinceCut, shareOut } from '../scripts/branch-check.ts';

describe('shareOut, the sets split over machines', () => {
  it('gives each share about the same work, every set in one share', () => {
    const sets = [
      { name: 'a', seconds: 100 },
      { name: 'b', seconds: 60 },
      { name: 'c', seconds: 50 },
      { name: 'd', seconds: 10 },
    ];
    expect(shareOut(sets, 2)).toEqual([['a', 'd'], ['b', 'c']]);
  });

  it('leaves out a share with nothing in it', () => {
    expect(shareOut([{ name: 'a', seconds: 5 }], 3)).toEqual([['a']]);
  });
});

describe('apart, how far two records differ', () => {
  it('is 0 for the same record, whatever the run took', () => {
    expect(apart({ result: 'works', turned: [[1.5, -1.5]], seconds: 3, peak: 300 }, { result: 'works', turned: [[1.5, -1.5]], seconds: 9 })).toBe(0);
  });

  it('is the largest difference between two numbers', () => {
    expect(apart({ turned: [[1.5, -1.5]] }, { turned: [[1.25, -1]] })).toBe(0.5);
  });

  it('is Infinity where a word or an entry differs', () => {
    expect(apart({ result: 'works' }, { result: 'partly' })).toBe(Infinity);
    expect(apart({ still: ['p1'] }, {})).toBe(Infinity);
    expect(apart({ result: 'works' }, undefined)).toBe(Infinity);
  });
});

describe('largestGap, the largest difference between two numbers', () => {
  it('is found also where a word or an entry differs', () => {
    expect(largestGap({ cause: 'a', turned: [[1.5, -1.5]] }, { cause: 'b', turned: [[1.25, -1]], still: ['p1'] })).toBe(0.5);
  });

  it('leaves out what the run took', () => {
    expect(largestGap({ seconds: 3, back: 1 }, { seconds: 90, back: 1 })).toBe(0);
  });
});

// A stop is recorded as its control, its way, the two parts that met, and how far the control had
// turned there and in all.
describe('part numbers in a record', () => {
  it('are names, not sizes: another pair met at a stop, the 8012 Super Battle Droid function 1', () => {
    const before = { collisionStops: [[0, 1, 55, 98, 1.04, 1.04], [0, -1, 3854, 3865, 0, 0]] };
    const now = { collisionStops: [[0, 1, 55, 98, 1.1, 1.1], [0, -1, 75, 80, 0.2, 0.2]] };
    expect(apart(before, now)).toBe(Infinity);
    expect(largestGap(before, now)).toBeCloseTo(0.2, 9);
  });

  it('are not set against another way where a stop is gone from the list, the 8012 function 3', () => {
    const before = { collisionStops: [[0, -1, 3854, 3865, 0, 0], [3, -1, 2442, 3092, 0.3, 0.3]] };
    const now = { collisionStops: [[3, -1, 2442, 3092, 0.3, 0.3]] };
    expect(apart(before, now)).toBe(Infinity);
    expect(largestGap(before, now)).toBe(0);
  });

  it('leave how far the control turned to the same stop a number', () => {
    expect(apart({ collisionStops: [[0, 1, 38, 2374, 0.7, 0.7]] }, { collisionStops: [[0, 1, 38, 2374, 0.8, 0.8]] })).toBeCloseTo(0.1, 9);
  });

  it('are names for the pins freed with Shift too', () => {
    expect(apart({ shiftPressed: [3792, 3793] }, { shiftPressed: [3455, 3793] })).toBe(Infinity);
    expect(largestGap({ shiftPressed: [3792, 3793] }, { shiftPressed: [3455, 3793] })).toBe(0);
  });

  it('are the same in the same record, two stops of one way with it', () => {
    const record = { collisionStops: [[0, 1, 24, 28, 0.47, 0.47], [0, 1, 36, 40, 0.6, 0.6]], shiftPressed: [3792] };
    expect(apart(record, structuredClone(record))).toBe(0);
  });
});

describe('detailTable, the functions with the same result and other details', () => {
  const details = [
    { set: '8416-1', number: 3, gap: 0, more: true },
    { set: '42079-1', number: 4, gap: 0.7999999999999972, more: false },
    { set: '42079-1', number: 2, gap: 0.7999999999999972, more: false },
    { set: '42076-1', number: 2, gap: 12, more: true },
  ];

  it('names each, the largest difference first', () => {
    expect(detailTable(details, 40).split('\n').slice(2)).toEqual([
      '| 42076-1 | 2 | 12 | yes |',
      '| 42079-1 | 2 | 0.8 |  |',
      '| 42079-1 | 4 | 0.8 |  |',
      '| 8416-1 | 3 | 0 | yes |',
    ]);
  });

  it('says what changed since the records were made, where that is known', () => {
    expect(detailTable([{ ...details[0], since: 'how the model is read' }, details[1]], 40).split('\n')).toEqual([
      '| Set | Function | Largest difference between two numbers | Also a word, a part or an entry | Changed since the record was made |',
      '| --- | --- | --- | --- | --- |',
      '| 42079-1 | 4 | 0.8 |  |  |',
      '| 8416-1 | 3 | 0 | yes | how the model is read |',
    ]);
  });

  it('counts those past the most it names', () => {
    expect(detailTable(details, 1).split('\n').slice(2)).toEqual(['| 42076-1 | 2 | 12 | yes |', '', 'And 3 more.']);
  });
});

describe('differences, all that differs between two records of a function', () => {
  it('names each figure, however small, with its place, before and after', () => {
    expect(differences({ result: 'works', turned: [[1.5, -1.5]], seconds: 3 }, { result: 'works', turned: [[1.49, -1.5]], seconds: 9 })).toEqual(['turned.0.0 1.5 -> 1.49']);
  });

  it('names words and entries that only one has', () => {
    expect(differences({ result: 'works', still: ['p1'] }, { result: 'partly' })).toEqual(['result "works" -> "partly"', 'still ["p1"] -> not there']);
    expect(differences(undefined, { result: 'works' })).toEqual(['not there -> {"result":"works"}']);
  });

  it('names the stops by their control and way', () => {
    expect(differences({ collisionStops: [[0, 1, 38, 2374, 0.7, 0.7]] }, { collisionStops: [[0, 1, 38, 2374, 0.71, 0.7]] })).toEqual(['collisionStops.control 0, way 1.at 0.7 -> 0.71']);
  });

  it('finds nothing where apart finds nothing', () => {
    const record = { collisionStops: [[0, 1, 24, 28, 0.47, 0.47]], shiftPressed: [3792], cause: null };
    expect(differences(record, structuredClone(record))).toEqual([]);
  });

  it('are listed one line for each function', () => {
    expect(figureList([{ set: '8416-1', number: 3, gap: 0.010000000000000009, differences: ['back 1 -> 0.99', 'cause "a" -> "b"'] }])).toBe('set\tfunction\tlargest difference\twhat differs, before -> after\n8416-1\t3\t0.01\tback 1 -> 0.99; cause "a" -> "b"\n');
  });
});

describe('changedSets, the sets a branch itself changes', () => {
  const sets = [
    { name: '8416-1', models: ['omr/8416-1 Forklift.mpd'], readings: 'abc' },
    { name: '42072-1', models: ['omr/42072-1 WHACK!.mpd'], readings: 'def' },
    { name: '858-1', models: ['models/858-Auto Engines-V-6 Engine.mpd', 'models/858-Auto Engines-Boxer Engine.mpd'] },
  ];

  it('are those with a changed file of their own, each kind of file by itself', () => {
    const files = ['data/sets/8416-1.json', 'data/readings/abc.json.gz', 'omr/8416-1 Forklift.mpd', 'data/errata/8416-1.json', 'data/pivots/8416-1 Forklift.json', 'data/pins/8416-1 Forklift.json', 'data/collisions/8416-1 Forklift.json'];
    for (const file of files) expect(changedSets([file], sets), file).toEqual(['8416-1']);
  });

  it('take in a set by any of its models', () => {
    expect(changedSets(['models/858-Auto Engines-Boxer Engine.mpd', 'data/sets/42072-1.json'], sets)).toEqual(['42072-1', '858-1']);
  });

  it('leave out the others: the code, what all sets share, and readings no record names', () => {
    expect(changedSets(['src/kinematics.ts', 'data/roles.json', 'data/collisions/library.json', 'data/readings/undefined0.json.gz', 'data/sets/416-1.json'], sets)).toEqual([]);
  });
});

describe('againstStored, the record a branch stores held against the one just made', () => {
  it('finds nothing in the same record, whatever the run took and within rounding', () => {
    expect(againstStored('8416-1', [{ result: 'works', turned: [1.5], seconds: 3 } as never], [{ result: 'works', turned: [1.51], seconds: 9 } as never])).toEqual({ results: [], details: [] });
  });

  it('names a function whose result differs, or that only one of them has', () => {
    expect(againstStored('8416-1', [{ result: 'works' }, { result: 'works' }], [{ result: 'partly' }]).results).toEqual(['| 8416-1 | 1 | works | partly |', '| 8416-1 | 2 | works | not there |']);
  });

  it('names a function with the same result and other figures or words apart from its result', () => {
    expect(againstStored('8416-1', [{ result: 'partly', turned: [1.5] } as never, { result: 'no', cause: 'loose-part' } as never], [{ result: 'partly', turned: [0.17] } as never, { result: 'no', cause: 'not-driven' } as never])).toEqual({
      results: [],
      details: [
        { set: '8416-1', number: 1, gap: 1.33, more: false },
        { set: '8416-1', number: 2, gap: 0, more: true },
      ],
    });
  });
});

describe('changedSince, what changed since a stored record was made', () => {
  const replay = { code: 'c', options: 'o', holds: 'h', plan: 'one', readings: 'r' };
  const since = (was: Partial<typeof replay>, is: Partial<typeof replay>) => changedSince({ commit: 'b6ccfdc61', replay: { ...replay, ...was } }, { replay: { ...replay, ...is } });

  it('names the code first, with the commit the record is from: the 8844, stored before the solver changed', () => {
    expect(since({}, { code: 'other', readings: 'other' })).toBe('the code: the record is from b6ccfdc61');
  });

  it('names the reading where the code is the same', () => {
    expect(since({}, { readings: 'other' })).toBe('how the model is read');
  });

  it("names the set's holds and the check's options", () => {
    expect(since({ holds: 'other' }, {})).toBe("the set's holds");
    expect(since({ options: 'other' }, {})).toBe("the check's options");
  });

  it('says that the check does not repeat itself where nothing changed', () => {
    expect(since({}, {})).toBe('nothing: the check does not repeat itself');
  });

  it("says that it isn't known where a record can't tell", () => {
    expect(changedSince({}, { replay })).toMatch(/^not known/);
    expect(changedSince({ replay }, {})).toMatch(/^not known/);
    expect(since({ plan: 'functions', readings: 'other' }, {})).toMatch(/^not known/);
  });

  it('stands beside each difference', () => {
    expect(againstStored('8844-1', [{ result: 'works' }], [{ result: 'no' }], 'how the model is read').results).toEqual(['| 8844-1 | 1 | works | no | how the model is read |']);
    expect(againstStored('8844-1', [{ result: 'no', turned: [1] } as never], [{ result: 'no', turned: [2] } as never], 'how the model is read').details).toEqual([{ set: '8844-1', number: 1, gap: 1, more: false, since: 'how the model is read' }]);
  });
});

describe('cutOf, where a branch was cut', () => {
  // claude/strings-8074 of 24 December 2026: three commits on claude/ropes-drum, which stands on claude/winch-8110.
  const mine = ['c93856ddf', '61b', '61a', '25d8b0280', '25b', 'ececcaba0'];
  const ropes = new Set(['25d8b0280', '25b', 'ececcaba0']);
  const winch = new Set(['ececcaba0']);

  it('is the nearest commit that another branch has too, with all that have it', () => {
    expect(cutOf(mine, new Map([['winch-8110', winch], ['ropes-drum', ropes], ['strings-8854', new Set(['x', ...ropes])]]))).toEqual({ commit: '25d8b0280', branches: ['ropes-drum', 'strings-8854'] });
  });

  it('leaves out the branches cut from this one', () => {
    expect(cutOf(mine, new Map([['tackle', new Set(['y', ...mine])], ['ropes-drum', ropes]]))?.commit).toBe('25d8b0280');
    expect(cutOf(['c93856ddf'], new Map([['tackle', new Set(['y', 'c93856ddf'])]]))).toBe(null);
  });

  it('is none where the branch was cut from preview itself', () => {
    expect(cutOf(mine, new Map([['another', new Set(['z'])]]))).toBe(null);
  });
});

describe('lostSinceCut, what a branch lost since it was cut', () => {
  const file = (...results: string[]) => ({ set: '42082-1', curated: { functions: results.map(() => ({ does: 'The cab door slides open' })) }, generated: { functions: results.map((result) => ({ result })) } });
  const line = (number: number, change: string) => `42082-1 function ${number} (The cab door slides open): ${change}`;

  it('does not count what preview itself lowered and the branch merged in', () => {
    expect(lostSinceCut(file('works'), file('works'), file('partly'), file('partly'))).toEqual({ lost: [], lowered: [line(1, 'works → partly')] });
  });

  it('counts what an earlier branch mended and preview never had, whatever preview did since', () => {
    expect(lostSinceCut(file('works'), file('no'), file('no'), file('no')).lost).toEqual([line(1, 'works → no')]);
    expect(lostSinceCut(file('works'), file('partly'), file('no'), file('no')).lost).toEqual([line(1, 'works → no')]);
  });

  it('counts what is worse than in preview now, too', () => {
    expect(lostSinceCut(file('works'), file('works'), file('partly'), file('no')).lost).toEqual([line(1, 'works → no')]);
    expect(lostSinceCut(file('works'), file('works'), file('works'), file('partly')).lost).toEqual([line(1, 'works → partly')]);
  });

  it('judges each function by itself', () => {
    expect(lostSinceCut(file('works', 'works'), file('works', 'no'), file('partly', 'no'), file('partly', 'no'))).toEqual({ lost: [line(2, 'works → no')], lowered: [line(1, 'works → partly')] });
  });

  it('counts every loss in a set that preview does not have', () => {
    expect(lostSinceCut(file('works'), null, null, file('no')).lost).toEqual([line(1, 'works → no')]);
  });
});
