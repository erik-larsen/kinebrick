import { describe, expect, it } from 'vitest';
import { apart, shareOut } from '../scripts/branch-check.ts';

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
