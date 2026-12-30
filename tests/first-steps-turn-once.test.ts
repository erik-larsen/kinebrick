import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { firstStepsViewer, rowOf } from '../scripts/first-steps-viewer.ts';
import { stepOffset, workFirst } from '../src/first-steps.ts';
import { runSteps } from '../src/pieces.ts';

// A turned first step, or its put-back, turns its part once, the way it asks for, from whichever side the camera looks
// (see shiftOrTurnFirstSteps in src/first-steps.ts).
const ready = (set: string, fn: number) => existsSync('ldraw/parts') && existsSync(rowOf(set, fn).file);

// The camera on the side of a part from where a turn counter-clockwise goes as its joint counts (1), or on the other (-1).
function look(k: any, part: number, sense: number) {
  const { from, to, bodyB } = k.mech.joints[k.kin.parentLink(k.kin.whole(k.mech.bodyOf[part])).joint];
  const side = bodyB === k.kin.whole(k.mech.bodyOf[part]) ? sense : -sense;
  k.setup.camera.position.copy(from).add(new Vector3().subVectors(to, from).normalize().multiplyScalar(1000 * side));
  expect(k.interaction.turnSense(part, k.setup.camera.position)).toBe(sense);
}
// Every place that a part is tried at from here on, in radians from its place as loaded.
function tried(k: any, part: number): number[] {
  const at: number[] = [];
  const { blockedBy } = k.setup;
  k.setup.blockedBy = () => {
    at.push(stepOffset(k, part));
    return blockedBy();
  };
  return at;
}

describe('a turned first step', () => {
  // The latch of the tedder (function 5), which the step turns aside by 1.57.
  it.skipIf(!ready('9393-1', 5))("goes straight to its place where nothing is in its way (the 9393's latch p293)", async () => {
    for (const sense of [1, -1]) {
      const k: any = await firstStepsViewer(rowOf('9393-1', 5));
      look(k, 293, sense);
      const at = tried(k, 293);
      const { by } = k.steps[0];
      expect(workFirst(k, 293, by, null).went).toBeCloseTo(Math.abs(by), 6);
      expect(at.length).toBeGreaterThan(10);
      expect(Math.min(...at.map((angle) => angle * Math.sign(by)))).toBeGreaterThan(-1e-6);
    }
  }, 60_000);

  // Its two front doors (function 7), opened as far as they go and put back: on the page p1235 went out to 1.69 before
  // it came home; here, where something stops it just past 1.31, it was tried there first.
  it.skipIf(!ready('41999-1', 7))("goes straight home as it is put back (the 41999's doors)", async () => {
    for (const sense of [1, -1]) {
      const k: any = await firstStepsViewer(rowOf('41999-1', 7));
      runSteps(k.run(true));
      for (const { part } of [...k.steps].reverse()) {
        look(k, part, sense);
        const opened = Math.abs(stepOffset(k, part));
        expect(opened).toBeGreaterThan(1.2);
        const at = tried(k, part);
        workFirst(k, part, 0, null);
        expect(Math.abs(stepOffset(k, part))).toBeLessThan(1e-3);
        expect(at.length).toBeGreaterThan(10);
        expect(Math.max(...at.map(Math.abs))).toBeLessThan(opened + 1e-3);
      }
    }
  }, 120_000);

  // The doors are opened for the shell p1351, which the row tilts with the pins 1434 and 1462 freed. Tilted by 0.05 it
  // stands in the way of the door p1235 as that closes.
  it.skipIf(!ready('41999-1', 7))("stays where it is where it is barred at once (the 41999's door p1235)", async () => {
    for (const sense of [1, -1]) {
      const k: any = await firstStepsViewer(rowOf('41999-1', 7));
      runSteps(k.run(true));
      k.freePins([1434, 1462]);
      const body = k.kin.whole(k.mech.bodyOf[1351]);
      const { joint } = k.kin.parentLink(body);
      k.kin.holdWhatTheDragDoesntNeed(body, () => k.kin.jointMotion(joint) !== null, joint);
      expect(k.kin.turnJoint(joint, -0.05, () => k.setup.blockedBy() === null)).toBeCloseTo(-0.05, 6);
      k.kin.letGoAfterDrag();
      look(k, 1235, sense);
      workFirst(k, 1235, 0, null);
      const barred = stepOffset(k, 1235);
      expect(Math.abs(barred)).toBeGreaterThan(0.5);
      look(k, 1235, sense);
      const at = tried(k, 1235);
      workFirst(k, 1235, 0, null);
      expect(stepOffset(k, 1235)).toBeCloseTo(barred, 2);
      expect(Math.max(...at.map(Math.abs))).toBeLessThan(Math.abs(barred) + 1e-3);
    }
  }, 120_000);
});
