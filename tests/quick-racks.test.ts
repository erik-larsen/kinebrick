// Closing the loops the quick way where racks alone stand open (Options.quickRacks, see
// closeLoopsHeld in src/kinematics.ts): the answer for one lone open rack is kept from step to step and
// scaled to the new gap, and the closing ends once no gap is over a hundred-millionth of an LDU.
import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { catchShifts, findCatches, findSliders, sliderMovedTo } from '../src/shift.ts';

const RACER = 'omr/42050-1 Drag Racer.mpd';
const GRAND_PRIX = 'omr/42000-1 Grand Prix Racer.mpd';

it.skipIf(!existsSync(RACER) || !existsSync('ldraw/parts'))("the 42050's rack steering ends where the full closing takes it, with half the work", async () => {
  const { mech, parts } = await loadModel(RACER, true);
  const steer = (quickRacks: boolean) => {
    const kin = new Kinematics(mech, { quickRacks });
    // How often a closing works out the tiers' mix, most of its time.
    const inside = kin as unknown as { closeLoopsHeld(keep: number): number; measures(...a: unknown[]): unknown };
    const { closeLoopsHeld, measures } = inside;
    let closing = false;
    let worked = 0;
    inside.closeLoopsHeld = function (keep) {
      closing = true;
      const last = closeLoopsHeld.call(this, keep);
      closing = false;
      return last;
    };
    inside.measures = function (...a) {
      if (closing) worked++;
      return measures.apply(this, a);
    };
    const wheel = mech.bodyOf[415];
    const joint = kin.parentLink(wheel)!.joint;
    kin.holdWhatTheDragDoesntNeed(wheel, () => kin.jointMotion(joint) !== null, joint);
    let turned = 0;
    for (let i = 0; i < 13; i++) turned += kin.turnJoint(joint, 0.4 / 13);
    expect(turned).toBeCloseTo(0.4, 9);
    expect(kin.firmOpening()).toBeLessThan(1e-8);
    return { worked, at: parts.map((p, i) => new Vector3().setFromMatrixPosition(kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix))) };
  };
  const full = steer(false);
  const quick = steer(true);
  expect(quick.worked).toBeGreaterThan(0);
  expect(quick.worked).toBeLessThanOrEqual(full.worked / 2);
  quick.at.forEach((p, i) => expect(p.distanceTo(full.at[i])).toBeLessThan(1e-6));
}, 120_000);

// With its selector lever turned, the 42000's shaft p158 turns 4.6 radians exactly and then goes on until
// the play of a ball joint has run out, and where that is, anywhere from 5.9 to 6.6 radians, hangs on the
// last digits of the steps before. More than racks stand open there, so each closing is as it was: ended
// at a hundred-millionth all the same, the shaft stopped half a radian sooner.
it.skipIf(!existsSync(GRAND_PRIX) || !existsSync('ldraw/parts'))("the 42000's shaft on a ball joint's play ends to the digit where it did", async () => {
  const LEVER = 246;
  const FREED = new Set([244]); // the friction pin that would hold the lever
  const loaded = await loadModel(GRAND_PRIX, true);
  const turnToItsEnd = (quickRacks: boolean) => {
    const { parts, mech, kin } = loaded.read(loaded.parts.map((p) => ({ ...p })), FREED);
    const lever = mech.bodyOf[LEVER];
    const turns = kin.parentLink(lever)!.joint;
    kin.holdWhatTheDragDoesntNeed(lever, () => kin.jointMotion(turns) !== null, turns);
    kin.turnJoint(turns, 0.4);
    kin.letGoAfterDrag();
    // The rings its catches slide, moved as the page moves them, and the model read as it then is.
    const sliders = findSliders(parts, mech, loaded.table, loaded.slides);
    const now = parts.map((p, i) => ({ ...p, matrix: kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix) }));
    for (const [ring, to] of catchShifts(now, loaded.table, findCatches(parts, sliders, mech.roles))) {
      const slider = sliders.find((s) => s.part === ring)!;
      const by = sliderMovedTo(now, loaded.table, slider, to).multiply(now[ring].matrix.clone().invert());
      for (const i of slider.riders ?? [ring]) now[i] = { ...now[i], matrix: by.clone().multiply(now[i].matrix) };
    }
    const shifted = loaded.read(now, FREED);
    const shaft = new Kinematics(shifted.mech, { ...shifted.kin.options, quickRacks });
    const body = shifted.mech.bodyOf[158];
    const joint = shaft.parentLink(body)!.joint;
    shaft.holdWhatTheDragDoesntNeed(body, () => shaft.jointMotion(joint) !== null, joint);
    let turned = shaft.turnJoint(joint, 0.05, undefined, 0.035);
    for (let went = 0.1; went >= 0.1 - 1e-9 && turned < 18; turned += went) went = shaft.turnJoint(joint, 0.1, undefined, 0.035);
    return turned;
  };
  const full = turnToItsEnd(false);
  expect(full).toBeGreaterThan(5.5);
  expect(full).toBeLessThan(7);
  expect(turnToItsEnd(true)).toBe(full);
}, 120_000);
