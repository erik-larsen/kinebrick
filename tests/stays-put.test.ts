import { existsSync, readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { keptFileName } from '../src/collisions.ts';
import { staysPut } from '../src/stays-put.ts';

// Parts 0 and 1 are the model, on wheels; the rest are loose, all on the ground unless said.
type Given = { loose: number[]; joined?: [number, number][]; near?: [number, number][]; submodels?: Record<number, string>; carried?: number[]; inAir?: number[]; wheelIn?: number };
const stays = ({ loose, joined = [], near = [], submodels = {}, carried = [], inAir = [], wheelIn }: Given) => {
  const parts = Array.from({ length: 8 }, (_, i) => ({ submodel: submodels[i], carrier: carried.includes(i) ? 0 : undefined }));
  const box = (part: number) => ({ part, min: new Vector3(part * 100, 0, 0), max: new Vector3(part * 100 + 20, 20, 20) });
  const mech = {
    loose,
    connections: joined.map(([male, female]) => ({ male, female })),
    treads: wheelIn === undefined ? [] : [{ center: new Vector3(wheelIn * 100 + 10, 10, 10) }],
    looseBoxes: loose.map(box),
  };
  return staysPut(mech as unknown as Parameters<typeof staysPut>[0], parts as unknown as Parameters<typeof staysPut>[1], near, (i) => !inAir.includes(i)).map((piece) => piece.sort());
};

describe('the loose pieces that stay where they were built (staysPut)', () => {
  it('a part that touches nothing stays', () => expect(stays({ loose: [2] })).toEqual([[2]]));
  it('parts that touch only each other stay, as one piece', () => expect(stays({ loose: [2, 3, 4], near: [[2, 3], [3, 4]] })).toEqual([[2, 3, 4]]));
  it('a heap with one part that touches the model rides on it', () => expect(stays({ loose: [2, 3, 4], near: [[2, 3], [3, 4], [4, 1]] })).toEqual([]));
  it('a piece in the air rides', () => expect(stays({ loose: [2, 3], near: [[2, 3]], inAir: [2, 3] })).toEqual([]));
  it('an assembly of its own stays though the model touches it', () => expect(stays({ loose: [2, 3], joined: [[2, 3]], near: [[2, 0]], submodels: { 0: 'truck', 2: 'ramp', 3: 'ramp' } })).toEqual([[2, 3]]));
  it('a part of a submodel that is fixed to the model rides where it touches the model', () => expect(stays({ loose: [2], near: [[2, 0]], submodels: { 0: 'truck', 2: 'truck' } })).toEqual([]));
  it('a loose tyre round a wheel, and a part whose carrier is known, are no pieces apart', () => {
    expect(stays({ loose: [2], wheelIn: 2 })).toEqual([]);
    expect(stays({ loose: [2, 3], near: [[2, 3]], carried: [3] })).toEqual([]);
  });

  // The model's own stones: 83 on the floor and 17 in the bucket.
  const file = 'omr/42100-1 Liebherr R 9800.mpd';
  it.skipIf(!existsSync(file) || !existsSync('ldraw/parts'))('the 42100\'s stones on the floor all stay, and those in its bucket ride', async () => {
    const { mech, kin, parts } = await loadModel(file, true);
    const near: [number, number][] = JSON.parse(readFileSync(`data/collisions/${keptFileName(file)}.json`, 'utf-8')).near;
    const boxes = new Map(mech.looseBoxes!.map((b) => [b.part, b]));
    const pieces = staysPut(mech, parts, near, (i) => (boxes.get(i)?.max.y ?? -Infinity) > kin.groundY! - 1);
    const stones = mech.loose.filter((i) => parts[i].name === '3941.dat');
    const still = new Set(pieces.flat());
    expect(stones).toHaveLength(100);
    expect(stones.filter((i) => still.has(i))).toHaveLength(83);
    expect(pieces.filter((piece) => piece.length > 1).map((piece) => piece.length).sort()).toEqual([3, 4, 4, 4, 4, 4, 4]);
  }, 180_000);
});
