import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { namedReadings, STORED, unlike } from '../scripts/stored-readings.ts';

describe('the readings kept in the repository', () => {
  // If this fails, records were stored without their readings: run npm run readings.
  it('are those the records in data/sets name, and no others', () => {
    expect(unlike(namedReadings(), existsSync(STORED) ? readdirSync(STORED) : [])).toEqual({ missing: [], extra: [] });
  });
});

describe('unlike, what the folder lacks and what it has too many', () => {
  it('names the sets whose readings are missing, and the files no record names', () => {
    const named = new Map([['855-1', 'a.json.gz'], ['8110-1', 'b.json.gz']]);
    expect(unlike(named, ['a.json.gz', 'c.json.gz'])).toEqual({ missing: ['8110-1'], extra: ['c.json.gz'] });
  });

  it('finds nothing where two sets share a file', () => {
    expect(unlike(new Map([['855-1', 'a.json.gz'], ['855-2', 'a.json.gz']]), ['a.json.gz'])).toEqual({ missing: [], extra: [] });
  });
});
