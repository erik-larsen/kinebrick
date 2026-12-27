import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';

// Near a linkage's dead point each round of closing the loops overshoots and is undone. Tried again on a basis worked
// out afresh where the bodies already stood, it is the very same round: left out, the bodies must stand where they
// stood, to the last bit (see closeLoopsRounds). The 42000 Grand Prix Racer's rear flap, which its linear actuator
// pushes, up to its dead point, by the actuator's own clutch gear in the gearbox (p177).
const model = 'omr/42000-1 Grand Prix Racer.mpd';
it.skipIf(!existsSync(model) || !existsSync('ldraw/parts'))('a round just undone is not tried again on the same basis', async () => {
  const { mech } = await loadModel(model, true);
  const run = (endRepeated: boolean) => {
    const kin = new Kinematics(mech, { endRepeated });
    const counted = kin as unknown as { move: (...a: unknown[]) => unknown };
    const move = counted.move;
    let moves = 0;
    counted.move = function (...a) {
      moves++;
      return move.apply(this, a);
    };
    const gear = mech.bodyOf[177];
    const { joint } = kin.parentLink(gear)!;
    kin.holdWhatTheDragDoesntNeed(gear, () => kin.jointMotion(joint) !== null, joint);
    const turned = kin.turnJoint(joint, -9, () => kin.atLimit() === null);
    expect(kin.atDeadPoint(joint)).toBe(true);
    return { stands: { turned, poses: kin.poses.map((p) => [...p.elements]), angles: [...kin.jointAngles] }, moves };
  };
  const [tried, left] = [run(false), run(true)];
  expect(left.stands).toEqual(tried.stands);
  expect(left.moves).toBeLessThan(tried.moves);
}, 60_000);
