import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { DrivePins, pinsForDrive } from '../src/airPins.ts';
import type { AirDrive } from '../src/airDrive.ts';
import { AirPlay } from '../src/airPlay.ts';
import { Kinematics } from '../src/kinematics.ts';
import { panelsOf } from '../src/panel-rows.ts';

// The pins the viewer frees as a valve's lever starts a cylinder's drive (see DrivePins): those the
// check kept for the cylinder, with no search, whose tries each build the model again within the one
// frame. A hand on the 42053's middle lever saw nothing move for 2 seconds (gate 760).

const read = (path: string) => JSON.parse(readFileSync(path, 'utf-8'));
const drive = (cylinder: number): AirDrive => ({ joint: cylinder, way: 1, cylinder, piston: 0, stroke: 'extend', valve: 0, place: 'down' }) as AirDrive;

describe('the pins freed as a drive starts', () => {
  const none = new Set<number>();
  // The cylinders `held` by pins, each till all of its pins are freed; `searched`: those searched for.
  const asked = (kept: Record<number, number[]>, held: Record<number, number[]>) => {
    const pins = new DrivePins(kept);
    const freed = new Set<number>();
    const holding = new Set<number>();
    const searched: number[] = [];
    const stuck = (d: AirDrive) => held[d.cylinder].some((pin) => !freed.has(pin));
    const toFree = (way = 1) => {
      const found = pins.toFree(Object.keys(held).map((c) => drive(Number(c))), () => way, stuck, freed, holding, (c) => (searched.push(c), held[c].filter((pin) => !freed.has(pin))));
      for (const pin of found) {
        freed.add(pin);
        holding.delete(pin);
      }
      return found;
    };
    return { pins, freed, holding, searched, toFree };
  };
  it('takes the kept pins, and searches for none', () => {
    const a = asked({ 1: [10] }, { 1: [10] });
    expect(a.toFree()).toEqual([10]);
    expect(a.toFree()).toEqual([]);
    expect(a.searched).toEqual([]);
  });
  it('frees with one cylinder’s kept pins another that they hold too', () => {
    const a = asked({ 1: [10, 11] }, { 1: [10, 11], 2: [10, 11] });
    expect(a.toFree()).toEqual([10, 11]);
    expect(a.toFree()).toEqual([]);
    expect(a.searched).toEqual([]);
  });
  it('searches where none are kept, once', () => {
    const a = asked({}, { 1: [10] });
    expect(a.toFree()).toEqual([10]);
    a.freed.clear();
    expect(a.toFree()).toEqual([]);
    expect(a.searched).toEqual([1]);
  });
  it('searches where the kept pins leave the cylinder stuck', () => {
    const a = asked({ 1: [9] }, { 1: [10] });
    expect(a.toFree()).toEqual([9]);
    expect(a.toFree()).toEqual([10]);
    expect(a.searched).toEqual([1]);
  });
  it('frees pins that hold again only once the lever drives the other way', () => {
    const a = asked({ 1: [10] }, { 1: [10] });
    a.toFree();
    expect(a.toFree()).toEqual([]);
    a.freed.clear();
    a.holding.add(10);
    expect(a.toFree()).toEqual([]);
    expect(a.toFree(-1)).toEqual([10]);
    expect(a.searched).toEqual([]);
  });
  it('frees again the kept pins and those searched for besides, where it needed both', () => {
    const a = asked({ 1: [10] }, { 1: [10, 11] });
    expect(a.toFree()).toEqual([10]);
    expect(a.toFree()).toEqual([11]);
    expect(a.toFree()).toEqual([]);
    a.freed.clear();
    a.holding.add(10).add(11);
    expect(a.toFree(-1)).toEqual([10, 11]);
    expect(a.toFree(-1)).toEqual([]);
    expect(a.searched).toEqual([1]);
  });
  it('starts afresh after Reset', () => {
    const a = asked({ 1: [10] }, { 1: [10] });
    a.toFree();
    a.freed.clear();
    a.pins.clear();
    expect(a.toFree()).toEqual([10]);
  });
  it('is not asked for a cylinder that slides', () => {
    expect(new DrivePins({ 1: [10] }).toFree([drive(1)], () => 1, () => false, none, none, () => [10])).toEqual([]);
  });
});

// The first move of the lever, on the models themselves. The budget is counted in readings of the
// model, not in milliseconds, which would fail on a busy machine: one reading, with the pins freed,
// and no search (the search took 7 readings on the 42053, 9 for each of the 8464's two cylinders).
// The models are OMR files, which a checkout may not have.
for (const [set, n, lever, pins] of [['42053-1', 3, 2713, [2027]], ['8464-1', 7, 579, [131, 143, 230, 249]]] as [string, number, number, number[]][]) {
  const record = read(`data/sets/${set}.json`);
  const file: string = record.curated.functions[n - 1].model ?? record.curated.model;
  describe.skipIf(!existsSync(file) || !existsSync('ldraw/parts/4694c04.dat'))(`the ${set}'s function ${n}, its lever's first move`, () => {
    it('reads the model once, with the pins the check kept, and the cylinders then slide', async () => {
      const model = await loadModel(file, true);
      const kept = panelsOf(set, record, null, [], read('data/mechanisms.json').kinds, 'all').get(file)!.drivePins;
      let went = 0;
      for (const way of [1, -1]) {
        let { mech, kin } = model;
        kin = new Kinematics(mech);
        const pairings = record.curated.airPairings ?? [];
        let air = new AirPlay(mech, model.parts, pairings);
        air.set(kin);
        const link = kin.parentLink(mech.bodyOf[lever])!;
        kin.turnJoint(link.joint, way * 0.5236);
        const drivePins = new DrivePins(kept);
        const freed = new Set<number>();
        let readings = 0;
        let searches = 0;
        const build = (more: Set<number>) => {
          readings++;
          return model.read(model.parts, more).mech;
        };
        const stuck = (d: AirDrive) => kin.slideDriveMotion([{ joint: d.joint, way: d.way }]) === null;
        expect(air.set(kin).some(stuck)).toBe(true);
        for (;;) {
          const found = drivePins.toFree(air.set(kin), (c) => air.wayOf(c), stuck, freed, new Set(), (c) => {
            searches++;
            return pinsForDrive(build, model.parts, air.traces, air.places(kin), c, freed);
          });
          if (!found.length) break;
          for (const pin of found) freed.add(pin);
          // As the page's freePins: read afresh with them free, and posed as it stood.
          const [was, wasKin] = [mech, kin];
          mech = build(freed);
          kin = new Kinematics(mech);
          kin.poseAsRead(was, wasKin.poses, wasKin.jointAngles, new Map());
          air = new AirPlay(mech, model.parts, pairings);
        }
        expect(searches).toBe(0);
        expect(readings).toBe(1);
        expect([...freed].sort((a, b) => a - b)).toEqual(pins);
        expect(air.set(kin).length).toBeGreaterThan(0);
        expect(air.set(kin).filter(stuck)).toEqual([]);
        const step = air.frame(kin, 0.1);
        went = Math.max(went, step);
      }
      // One way at least: the 8464's boom stands at its low end as built.
      expect(went).toBeGreaterThan(0.5);
    }, 120_000);
  });
}
