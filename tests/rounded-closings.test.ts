import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { pushStep } from '../src/push.ts';

// Closing the loops where no control is kept (a hand's push, springs that settle) stops at what rounding left of a
// gap (see ROUNDED_GAP): closed all the same, a gap of a few billionths of an LDU moved what is nearly free by up
// to 100,000,000 times as much, a little different each time. Needs the library in ldraw/ and the models in omr/.
const ready = (file: string) => existsSync('ldraw/parts') && existsSync(file);

// The most that one round of closing moved a body for the gap it closed, of the rounds for a gap under 1e-7 LDU, and
// how many rounds there were in all, while `run` works `kin`.
function closings(kin: Kinematics, run: () => void): { most: number; rounds: number } {
  const k = kin as any;
  const { move, closeLoopsRounds } = k;
  let [closing, most, rounds] = [0, 0, 0];
  k.closeLoopsRounds = function (...args: unknown[]) {
    closing++;
    try {
      return closeLoopsRounds.apply(this, args);
    } finally {
      closing--;
    }
  };
  k.move = function (motion: number[], amount: number) {
    if (closing) {
      const gaps: number[] = [];
      k.buildEquations(gaps, null, true);
      const gap = gaps.reduce((max, g) => Math.max(max, Math.abs(g)), 0);
      const size = motion.reduce((max, x) => Math.max(max, Math.abs(x * amount)), 0);
      rounds++;
      if (gap > 0 && gap < 1e-7) most = Math.max(most, size / gap);
    }
    return move.call(this, motion, amount);
  };
  try {
    run();
  } finally {
    [k.move, k.closeLoopsRounds] = [move, closeLoopsRounds];
  }
  return { most, rounds };
}

describe('a gap that is only rounding is not closed', () => {
  const buggy = 'omr/8841-1 Dune Buggy - Desert Racer.mpd';
  it.skipIf(!ready(buggy))('as the 8841 Dune Buggy is pushed along 20 LDU', async () => {
    const { mech, parts, kin: loaded } = await loadModel(buggy, true);
    const kin = new Kinematics(mech, { ...loaded.options, lifted: false });
    kin.scrub = loaded.scrub;
    const at = new Vector3().setFromMatrixPosition(parts[35].matrix);
    const dir = new Vector3(0, 0, 1);
    const { most, rounds } = closings(kin, () => {
      for (let n = 0; n < 20; n++) expect(pushStep(kin, mech.bodyOf[35], at, dir, 1)).toBe('moved');
    });
    expect(rounds).toBeGreaterThan(20);
    expect(most).toBeLessThan(1e6);
  }, 60_000);

  const car = 'omr/42096-1 Porsche 911 RSR.mpd';
  it.skipIf(!ready(car))("as the springs of the 42096 Porsche 911 RSR come back from a turned arm", async () => {
    const { mech, kin: loaded } = await loadModel(car, true);
    const kin = new Kinematics(mech, { ...loaded.options, lifted: false });
    kin.scrub = loaded.scrub;
    const arm = mech.bodyOf[22];
    const { joint } = kin.parentLink(arm)!;
    kin.holdWhatTheDragDoesntNeed(arm, () => kin.jointMotion(joint) !== null, joint);
    kin.turnJoint(joint, -0.05, () => kin.atLimit() === null);
    kin.letGoAfterDrag();
    expect(kin.springsOut()).toBeGreaterThan(3);
    let steps = 0;
    const { most, rounds } = closings(kin, () => {
      while (steps < 300 && kin.settleStep(1 / 30) > 0) steps++;
    });
    expect(steps).toBeLessThan(300);
    expect(rounds).toBeGreaterThan(10);
    expect(most).toBeLessThan(1e6);
  }, 60_000);
});
