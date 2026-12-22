import { describe, expect, it } from 'vitest';
import { apart, detailTable, largestGap, shareOut } from '../scripts/branch-check.ts';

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

  it('counts those past the most it names', () => {
    expect(detailTable(details, 1).split('\n').slice(2)).toEqual(['| 42076-1 | 2 | 12 | yes |', '', 'And 3 more.']);
  });
});
