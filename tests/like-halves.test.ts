// A part that touches one half of a ring as built may touch the like half as it comes round (see
// Collisions.goesRound): where a turn about a joint's line brings the one to the other, the contact holds at every
// angle between, and it is never more than ROUND_DEEP deep. Each case places three parts of a set and no others:
// `a`, `b`, which it touches as built, and `c`, the part like b.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions, connectedPairs, pairNumber } from '../src/collisions.ts';
import { likeParts } from '../src/mechanism.ts';

type Asked = { holdsAlong: (...args: unknown[]) => boolean };

async function three(set: string, [a, b, c]: [number, number, number], degrees: number) {
  const file: string = JSON.parse(readFileSync(`data/sets/${set}-1.json`, 'utf-8')).curated.model;
  const { mech, parts } = await loadModel(file, true);
  const shapes = await partShapes(file);
  const built = parts.map((p) => p.matrix);
  const like = likeParts(mech, parts);
  const collisions = (withLike: boolean) => {
    const found = new Collisions(parts.map((_, i) => ([a, b, c].includes(i) ? shapes[i].shape : [])), mech.bodyOf, connectedPairs(mech), built, true);
    if (withLike) found.like = like;
    const kept = readdirSync('data/collisions').find((f) => f.startsWith(`${set}-1 `))!;
    const near: [number, number][] = JSON.parse(readFileSync(`data/collisions/${kept}`, 'utf-8')).near;
    found.setNear(found.candidates(mech.bodyOf, connectedPairs(mech), built), new Set(near.map(([x, y]) => pairNumber(x, y, parts.length))), built, built);
    return found;
  };
  const about = (line: { at: Vector3; way: Vector3 }, by: number) => new Matrix4().makeTranslation(line.at).multiply(new Matrix4().makeRotationAxis(line.way, by)).multiply(new Matrix4().makeTranslation(line.at.clone().negate()));
  const placed = (m: Matrix4, as: Matrix4) => m.elements.every((v, k) => Math.abs(v - as.elements[k]) < 0.5);
  // The line that brings b to where c is, by so many degrees.
  const line = like.lines.find((l) => placed(about(l, (degrees * Math.PI) / 180).multiply(built[b]), built[c]))!;
  expect(line).toBeDefined();
  const turns = mech.bodyOf.map((body) => body === mech.bodyOf[b] || body === mech.bodyOf[c]);
  // Where the first contact is as the bodies of b and c turn all the way round, looked at every 4 degrees; null if there is none.
  const round = (found: Collisions) => {
    for (let at = 0; at <= 360; at += 4) {
      const turned = about(line, (at * Math.PI) / 180);
      const met = found.check(built.map((m, i) => (turns[i] ? turned.clone().multiply(m) : m)));
      if (met) return { at, met };
    }
    return null;
  };
  return { collisions, round };
}

const sets = ['42112', '42049', '42083'].every((s) => existsSync('omr') && readdirSync('omr').some((f) => f.startsWith(`${s}-1 `)));
describe.skipIf(!sets || !existsSync('ldraw/parts'))('a part that touches one of two like parts', () => {
  it("runs on the other too: the 42112's roller p592 on its drum's ring, two halves", async () => {
    const { collisions, round } = await three('42112', [592, 1118, 1123], 180);
    expect(round(collisions(false))?.met).toEqual([592, 1123]);
    const found = collisions(true) as unknown as Asked;
    // Asked once, however often the two meet.
    const asked: boolean[] = [];
    const holds = found.holdsAlong;
    found.holdsAlong = function (...args) {
      asked.push(holds.apply(this, args));
      return asked.at(-1)!;
    };
    expect(round(found as unknown as Collisions)).toBeNull();
    expect(asked).toEqual([true]);
    expect(round(found as unknown as Collisions)).toBeNull();
    expect(asked).toHaveLength(1);
  }, 120_000);

  it("is stopped by it where nothing is touched on the way: the 42049's p340", async () => {
    const { collisions, round } = await three('42049', [340, 238, 222], 180);
    const without = round(collisions(false));
    expect(without?.met).toEqual([222, 340]);
    expect(round(collisions(true))).toEqual(without);
  }, 120_000);

  it("is stopped by it where they go through each other on the way: the 42083's beam p656", async () => {
    const { collisions, round } = await three('42083', [656, 583, 617], -106);
    const without = round(collisions(false));
    expect(without?.met).toEqual([617, 656]);
    const found = collisions(true) as unknown as Asked;
    let asked = 0;
    const holds = found.holdsAlong;
    found.holdsAlong = function (...args) {
      asked++;
      return holds.apply(this, args);
    };
    expect(round(found as unknown as Collisions)).toEqual(without);
    const once = asked;
    expect(once).toBeGreaterThan(0);
    // A no is kept as well.
    expect(round(found as unknown as Collisions)).toEqual(without);
    expect(asked).toBe(once);
  }, 120_000);
});
