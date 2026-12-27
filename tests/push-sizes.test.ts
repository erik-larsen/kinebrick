// How much a push turns the model's joints, without and with its loops' holds (Kinematics.pushSizes): with them it can't
// be less, and where they cost nothing it is the same.
import { existsSync } from 'node:fs';
import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { holdForPush } from '../src/push.ts';

// The sizes that pressing `part` at its own origin measures, one pair for each time it is asked.
async function sizesOf(file: string, part: number): Promise<[number, number][]> {
  const { mech, parts } = await loadModel(file, true);
  const kin = new Kinematics(mech);
  const found: [number, number][] = [];
  const measured = kin as unknown as { pushSizes(free: number[][], grabbed: number, ruledOut: number[][]): [number, number] };
  const was = measured.pushSizes.bind(kin);
  measured.pushSizes = (free, grabbed, ruledOut) => {
    const sizes = was(free, grabbed, ruledOut);
    if (ruledOut.length) found.push(sizes);
    return sizes;
  };
  holdForPush(kin, mech.bodyOf[part], new Vector3().setFromMatrixPosition(parts[part].matrix));
  return found;
}

const ready = (file: string) => existsSync(file) && existsSync('ldraw/parts');
const UNIMOG = 'omr/8110-1 Mercedes-Benz Unimog U 400.mpd';
const BANDIT = 'omr/8815-1 Speedway Bandit.mpd';

it.skipIf(!ready(UNIMOG))("measures a push of the 8110's motor with its loops held in the motions they leave, not by rounding", async () => {
  const [[loose, held]] = await sizesOf(UNIMOG, 60);
  expect(loose).toBeCloseTo(0.0743, 3);
  expect(held).toBeCloseTo(0.114, 3); // 174 with what is ruled out priced high
}, 120_000);

it.skipIf(!ready(BANDIT))("still finds the detour that the 8815's loops make", async () => {
  const [[loose, held]] = await sizesOf(BANDIT, 0);
  expect(loose).toBeCloseTo(0.0746, 3);
  expect(held).toBeCloseTo(0.3344, 3);
}, 120_000);
