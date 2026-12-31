import { existsSync, readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { onlyAgainstWorm, pinsToFree } from '../src/inference/friction.ts';
import { panelsOf } from '../src/panel-rows.ts';
import { asksForPins, goesOnPlay, pinsBehindWorm, pinsForDrag } from '../src/pinSearch.ts';

// Which friction pins must turn for a control is asked with the worms still that it could only turn
// from their gears' side, which locks (see wormsLocked in src/inference/friction.ts).
describe('the pins named for a control behind a worm', () => {
  const truck = 'omr/8289-1 Fire Truck.mpd';
  it.skipIf(!existsSync(truck) || !existsSync('ldraw/parts'))("are the 8289's folding links', and its ladder then unfolds, the cage level", async () => {
    const { mech, kin, parts, read, allFree } = await loadModel(truck, true);
    // As read, the side gear p794 could only slew the turntable, whose drive has a worm.
    expect(onlyAgainstWorm(mech, kin, 794)).toBe(true);
    expect(pinsToFree(allFree(parts), 794)).toEqual([921, 925]);
    const now = read(parts, new Set([921, 925]));
    expect(onlyAgainstWorm(now.mech, now.kin, 794)).toBe(false);
    const side = now.mech.bodyOf[794];
    const { joint } = now.kin.parentLink(side)!;
    now.kin.holdWhatTheDragDoesntNeed(side, () => now.kin.jointMotion(joint) !== null, joint);
    for (let i = 0; i < 100; i++) now.kin.turnJoint(joint, 0.05, () => true);
    // How far a part has turned against another, in degrees.
    const turned = (part: number, on: number) => {
      const m = new Matrix4().copy(now.kin.poses[now.mech.bodyOf[on]]).invert().multiply(now.kin.poses[now.mech.bodyOf[part]]).elements;
      return (Math.acos(Math.min(1, (m[0] + m[5] + m[10] - 1) / 2)) * 180) / Math.PI;
    };
    expect(turned(946, 773)).toBeGreaterThan(10); // the first section on the turntable
    expect(turned(955, 946)).toBeGreaterThan(10); // the second on the first
    expect(turned(992, 679)).toBeLessThan(0.1); // the cage
    expect(turned(773, 679)).toBeLessThan(0.01); // the turntable
  }, 120_000);

  const loader = 'omr/8283-1 Telehandler (Front End Loader).mpd';
  it.skipIf(!existsSync(loader) || !existsSync('ldraw/parts'))("are the 8283's boom extension's own, not its lift's", async () => {
    const { parts, allFree } = await loadModel(loader, true);
    expect(pinsToFree(allFree(parts), 175)).toEqual([173, 224]);
  }, 120_000);

  // What the page's helper answers for a part that goes only by turning a worm (see pinsBehindWorm).
  it.skipIf(!existsSync(truck) || !existsSync('ldraw/parts'))("are the page's answer too, and none for a part that only its worm locks", async () => {
    const { mech, kin, parts, read, allFree } = await loadModel(truck, true);
    const free = allFree(parts);
    const asked = (part: number) => pinsBehindWorm((freed) => read(parts, freed).mech, free, part, new Vector3().setFromMatrixPosition(parts[part].matrix), new Set());
    expect(asked(794)).toEqual([921, 925]);
    expect(onlyAgainstWorm(mech, kin, 773)).toBe(true); // the turntable, turned by its worm
    expect(asked(773)).toEqual([]);
  }, 120_000);
});

// Which pins Play frees for a control with no exact motion as read (see goesOnPlay).
describe('the pins Play frees for a control that goes on play', () => {
  const helicopter = 'omr/8844-1 Helicopter.mpd';
  it.skipIf(!existsSync(helicopter) || !existsSync('ldraw/parts'))("are none for the 8844's p128, though trying them finds one", async () => {
    const { mech, kin, parts, read, allFree } = await loadModel(helicopter, true);
    expect(kin.jointMotion(kin.parentLink(mech.bodyOf[128])!.joint, false)).toBe(null);
    const before = kin.jointAngles.slice();
    expect(goesOnPlay(mech, kin, 128)).toBe(true);
    expect(kin.jointAngles).toEqual(before); // asked, and nothing moved
    const asked = (search: boolean) => pinsForDrag((freed) => read(parts, freed).mech, allFree(parts), 128, new Vector3().setFromMatrixPosition(parts[128].matrix), new Set(), search);
    expect(asked(true)).toEqual([100]);
    expect(asked(false)).toEqual([]);
  }, 120_000);
});

// The 42111's rear axle, held by friction pins as read, is the control of its function 6, which swings it, and
// of its spring row, function 7, for which the check frees none, as it goes on play. That one works only partly, so the card doesn't
// list it: here both are said to work and to be shown.
it('Play looks for the pins of a control that does not go as read, on a spring row only where it does not go on play either', () => {
  const read = (path: string) => JSON.parse(readFileSync(path, 'utf-8'));
  const record = read('data/sets/42111-1.json');
  record.generated.functions = record.generated.functions.map((f: any) => (f.hold && f.found ? f.found : f)); // one held since is taken as the check found it
  record.generated.functions[6].result = 'works';
  const viewer = { functions: [6, 7].map((n) => ({ function: n, verdict: 'shown' })) };
  const rows = [...panelsOf('42111-1', record, viewer as any, [], read('data/mechanisms.json').kinds, 'all').values()].flatMap((p) => p.rows);
  const [axle, springs] = [6, 7].map((n) => rows.find((r) => r.n === n)!);
  expect(springs.control).toBe(axle.control);
  const asks = (asRead: boolean, onPlay: boolean) => [axle, springs].map((row) => asksForPins(row, () => asRead, () => onPlay));
  expect(asks(false, true)).toEqual([true, false]);
  expect(asks(false, false)).toEqual([true, true]);
  expect(asks(true, true)).toEqual([false, false]);
});
