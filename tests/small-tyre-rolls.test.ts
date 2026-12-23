import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// Models that roll on the small tyre 2815.
const rolled = async (model: string, part: number, turn: number) => {
  const { mech, kin: read } = await loadModel(model, true);
  const kin = new Kinematics(mech, {});
  kin.scrub = read.scrub;
  const body = mech.bodyOf[part];
  const joint = kin.parentLink(body)!.joint;
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  const step = Math.sign(turn) * 0.05;
  let turned = 0;
  while (Math.abs(turned) < Math.abs(turn) - 1e-6) {
    const did = kin.turnJoint(joint, step, () => kin.atLimit() === null);
    if (!did) break;
    turned += did;
  }
  return { mech, kin, turned };
};

describe('a model on its small tyres', () => {
  // Its hidden wheels spin the fans, which stand on the pivots the steering turns: that drive isn't steering
  // to hold. Held, the wheel could only turn on play, steering.
  it.skipIf(!existsSync('omr/42120-1 Rescue Hovercraft.mpd') || !existsSync('ldraw/parts'))('42120: a front wheel turned rolls the hovercraft straight, its steering still', async () => {
    const { mech, kin, turned } = await rolled('omr/42120-1 Rescue Hovercraft.mpd', 113, 1);
    expect(turned).toBeCloseTo(1, 2);
    expect(kin.onPlay).toBe(0);
    const steering = kin.parentLink(mech.bodyOf[99])!.joint;
    expect(Math.abs(kin.revoluteTurn(steering))).toBeLessThan(1e-3);
  }, 60_000);

  // The idler (p51) hangs on an arm (p45) between the rear axle's gear and the reel's.
  it.skipIf(!existsSync('omr/8202-1 Bungee Chopper.mpd') || !existsSync('ldraw/parts'))('8202: a front wheel turned either way leaves the idler arm where it is', async () => {
    for (const turn of [1.5, -1.5]) {
      const { mech, kin, turned } = await rolled('omr/8202-1 Bungee Chopper.mpd', 61, turn);
      expect(turned).toBeCloseTo(turn, 2);
      const arm = kin.parentLink(mech.bodyOf[45])!.joint;
      expect(Math.abs(kin.revoluteTurn(arm))).toBeLessThan(1e-3);
    }
  }, 60_000);
});
