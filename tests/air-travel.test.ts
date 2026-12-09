import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { airHeldAsBuilt } from '../src/airHeld.ts';
import { AirPlay } from '../src/airPlay.ts';
import { leverAngleNow, placeAt } from '../src/valves.ts';

// The air drive's travel doesn't turn on rounding (decision 641): the 8285 Tow Truck's slide j249
// (p2270 in p2273) rests at its end while the air drives the wheel-lift arm; closing the loops carried
// it a hair past its end at each step, and the steps were refused or taken by rounding, so the
// cylinder p51 stopped "blocked" 17.4 to 20.06 LDU out by the path the lever had turned on. Held at
// its end (see driveSlides), the drive goes the cylinder's whole stroke, as it does in full.
describe("the air drive's travel", () => {
  const file = 'omr/8285-1 Tow Truck.mpd';
  it.skipIf(!existsSync(file))("the 8285's wheel-lift cylinder goes its whole stroke, lever down", async () => {
    const { mech, kin, parts } = await loadModel(file, true);
    kin.holdByAir(airHeldAsBuilt(mech, parts));
    const play = new AirPlay(mech, parts);
    const lever = play.levers.find((v) => v.lever === 2342)!;
    const body = mech.bodyOf[lever.lever];
    const joint = kin.parentLink(body)!.joint;
    const angle = () => leverAngleNow(lever, parts, mech, (b) => kin.poses[b]);
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    let want = lever.places.down - angle();
    kin.turnJoint(joint, want);
    if (placeAt(lever, angle()) !== 'down') kin.turnJoint(joint, -2 * want);
    kin.letGoAfterDrag();
    expect(placeAt(lever, angle())).toBe('down');
    const drives = play.set(kin);
    const cylinder = drives.find((d) => d.cylinder === 51)!;
    const from = kin.slideOffset(cylinder.joint);
    let stopped = '';
    for (let k = 0; k < 20 && !stopped; k++) {
      const r = kin.driveSlides([{ joint: cylinder.joint, way: cylinder.way }], 10);
      stopped = r.stopped.find((s) => s.joint === cylinder.joint)?.why ?? '';
    }
    expect(stopped).toBe('end');
    expect(Math.abs(kin.slideOffset(cylinder.joint) - from)).toBeCloseTo(68, 1);
  }, 60000);
});
