import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { listedInputs } from '../scripts/readings.ts';
import { digestOf } from '../scripts/value-digest.ts';
import type { AirPairing } from '../src/inference/air.ts';
import type { Obstacle } from '../src/obstacles.ts';

// What a set's list says of its model besides its functions is part of what its check works by: changed, the
// readings its record keeps no longer stand for it (inputsOf in scripts/check-functions.ts).
describe("a list's air pairings and obstacles in the digest of what works a check", () => {
  const pairing: AirPairing = { cylinder: 'p1 2793c03', port: 'base', valve: 'p2 4694c04', nozzle: 'outlet 0', source: 'page 3' };
  const obstacle: Obstacle = { parts: ['p3 3001', 'p4 3001'], note: 'a wall' };
  const digest = (airPairings?: AirPairing[], obstacles?: Obstacle[]) => digestOf({ text: 'a model', ...listedInputs({ airPairings, obstacles }) });
  const as = digest([pairing], [obstacle]);

  it.each<[string, Partial<AirPairing>]>([
    ['cylinder', { cylinder: 'p5 2793c03' }],
    ['port', { port: 'rod' }],
    ['valve', { valve: 'p6 4694c04' }],
    ['outlet', { nozzle: 'outlet 1' }],
    ['outlet, no longer read', { nozzle: null }],
    ['source, which the record gives', { source: 'page 4' }],
  ])('is another with a pairing changed in its %s', (_, change) => {
    expect(digest([{ ...pairing, ...change }], [obstacle])).not.toBe(as);
  });

  it('is another with a pairing more or none, or another part in the way', () => {
    expect(digest([pairing, { ...pairing, port: 'rod' }], [obstacle])).not.toBe(as);
    expect(digest(undefined, [obstacle])).not.toBe(as);
    expect(digest([pairing], [{ ...obstacle, parts: ['p3 3001'] }])).not.toBe(as);
  });

  it("is the same with another note on what stands in the way, and in a list that has neither, as it was", () => {
    expect(digest([pairing], [{ ...obstacle, note: 'two bricks' }])).toBe(as);
    expect(digest()).toBe(digestOf({ text: 'a model' }));
    expect(digest([], [])).toBe(digestOf({ text: 'a model' }));
  });

  // A list with something new for the check: put it in listedInputs, or here if the digest needs it not. The
  // functions are in it by themselves, the settings as lines of the model's text; the booklets and the questions
  // are for the reader.
  it('leaves out nothing else that the lists hold for their models', () => {
    const known = new Set(['model', 'functions', 'airPairings', 'obstacles', 'settings', 'instructions', 'questions']);
    const more = new Map<string, string>();
    for (const file of readdirSync('data/sets').filter((f) => f.endsWith('.json'))) for (const key of Object.keys(JSON.parse(readFileSync(`data/sets/${file}`, 'utf-8')).curated)) if (!known.has(key)) more.set(key, file);
    expect([...more.keys()].sort()).toEqual([]);
  });
});
