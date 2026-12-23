// The joins made by hand (data/joins, src/joins.ts): each entry is whole and names its two parts as
// the model has them; read with it, the two are joined as it says; and read without it, they are
// not: the day the reading joins them by itself, the entry is to go, and this test says so.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { applyJoins, type JoinEntry, joinSetOf, type Joins, REASONS } from '../src/joins.ts';

const sets: Joins[] = readdirSync('data/joins').filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(`data/joins/${f}`, 'utf-8')));
const listOf = (set: string) => JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8')).curated;
const number = (part: string) => Number(/^p(\d+)/.exec(part)![1]);

// How the model has the two parts of an entry: one body, a slide between their bodies, a mesh of
// the two gears, or none of these.
function heldAs(mech: Awaited<ReturnType<typeof loadModel>>['mech'], e: JoinEntry): string {
  const [a, b] = [number(e.part), number(e.on)];
  const [bodyA, bodyB] = [mech.bodyOf[a], mech.bodyOf[b]];
  if (e.kind === 'mesh') return mech.meshes.some((m) => [mech.gears[m.gearA].part, mech.gears[m.gearB].part].sort((x, y) => x - y).join() === [a, b].sort((x, y) => x - y).join()) ? 'mesh' : 'none';
  if (bodyA === bodyB) return mech.loose.includes(a) ? 'none' : 'fixed';
  return mech.joints.some((j) => j.kind === 'slide' && ((j.bodyA === bodyA && j.bodyB === bodyB) || (j.bodyA === bodyB && j.bodyB === bodyA))) ? 'slide' : 'none';
}

describe('joins made by hand', () => {
  afterEach(() => {
    delete process.env.KINEBRICK_NO_JOINS;
    delete process.env.KINEBRICK_PROPOSED;
  });
  for (const { set, entries } of sets) {
    const { model, functions } = listOf(set);
    it(`${set}: each entry is whole`, () => {
      expect(joinSetOf(model)).toBe(set);
      expect(new Set(entries.map((e) => e.id)).size).toBe(entries.length);
      for (const e of entries) {
        expect(REASONS).toContain(e.reason);
        expect(e.page).toMatch(/https:\/\//);
        expect(e.why.length).toBeGreaterThan(20);
        expect(e.functions.length).toBeGreaterThan(0);
        for (const f of e.functions) expect(functions[f - 1]).toBeDefined();
      }
    });
    it.skipIf(!existsSync(model) || !existsSync('ldraw/parts'))(`${set}: joined with the entries, and not without`, async () => {
      process.env.KINEBRICK_PROPOSED = '1';
      const read = await loadModel(model, model.startsWith('omr/'));
      expect(read.errata.refused).toEqual([]);
      for (const e of entries) expect(`${e.id}: ${heldAs(read.mech, e)}`).toBe(`${e.id}: ${e.kind}`);
      process.env.KINEBRICK_NO_JOINS = '1';
      const without = await loadModel(model, model.startsWith('omr/'));
      for (const e of entries) expect(`${e.id}: ${heldAs(without.mech, e)}`, 'the reading joins the two by itself now: take the entry out').toBe(`${e.id}: none`);
    }, 120_000);
  }

  it('refuses an entry whose number names another part, and leaves an unsigned one out', () => {
    const parts = [{ name: '3001.dat' }, { name: '3002.dat' }] as Parameters<typeof applyJoins>[0];
    const entry = { id: 'x', part: 'p0 3001', on: 'p1 3003', kind: 'fixed', reason: 'rests by weight', page: '', why: '', functions: [1], signedOff: { by: 'test', date: '' } } as JoinEntry;
    expect(applyJoins(parts, { set: 's', entries: [entry] })).toEqual(['x: p1 3003 names no such part']);
    expect(applyJoins(parts, { set: 's', entries: [{ ...entry, on: 'p1 3002', signedOff: null }] })).toEqual([]);
    expect(parts[0].joins).toBeUndefined();
    expect(applyJoins(parts, { set: 's', entries: [{ ...entry, on: 'p1 3002' }] })).toEqual([]);
    expect(parts[0].joins).toEqual([{ to: 1, kind: 'fixed' }]);
  });
});
