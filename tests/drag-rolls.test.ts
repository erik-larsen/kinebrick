import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { motorRunPart } from '../src/mechanism.ts';

// Whether a drag rolls the model (Kinematics.dragRolls): it turns or drives a wheel on the ground, through
// gears and, since 2026-12-18, through a differential's casing to its satellites and sides. A drive motor
// that turns a differential's ring gear rolls the model; a steering motor doesn't. Needs the library in
// ldraw/ and the models in omr/.
const hauler = 'omr/42114-1 6x6 Volvo Articulated Hauler.mpd';
const offRoader = 'omr/42099-1 4X4 X-treme Off-Roader.mpd';
const ready = existsSync('ldraw/parts');

const rollsFor = async (file: string, parts: number[]) => {
  const { mech } = await loadModel(file, true);
  const kin = new Kinematics(mech, { lifted: false });
  return parts.map((part) => {
    const body = mech.bodyOf[motorRunPart(mech, part)];
    const link = kin.parentLink(body)!;
    kin.drag.turning = { grabbed: body, joint: link.joint };
    const rolls = kin.dragRolls();
    kin.letGoAfterDrag();
    return rolls;
  });
};

describe('drags that roll the model', () => {
  it.skipIf(!ready || !existsSync(hauler))("the 42114's drive motor (p427) rolls it, through the differentials; its steering motor (p1031) doesn't", async () => {
    expect(await rollsFor(hauler, [427, 1031])).toEqual([true, false]);
  });
  it.skipIf(!ready || !existsSync(offRoader))("the 42099's front drive motor's output (p878) rolls it; its steering (p1096) doesn't", async () => {
    expect(await rollsFor(offRoader, [878, 1096])).toEqual([true, false]);
  });
});
