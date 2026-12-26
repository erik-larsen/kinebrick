import { existsSync } from 'node:fs';
import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { slideFirst } from '../src/first-steps.ts';
import { pointDirections, pushDirections, pushStep } from '../src/push.ts';
import { slidePart } from '../src/slide.ts';

// The two pins that hold down the 42095 Stunt Racer's top, pulled forward 40 LDU each (its function 4). The
// car stands on its tracks and a pull on the second rolled it along: over the ground the pin went 40, out of
// its block 20, and the top met it as it tipped. Measured out of the block, which the pull now holds still.
const racer = 'omr/42095-1 Remote-Controlled Stunt Racer.mpd';
const pins = [499, 500];
const block = 242; // a part of the body both slide in

describe.skipIf(!existsSync(racer) || !existsSync('ldraw/parts/32054.dat'))('a pin pulled out of a car that can roll', () => {
  const setUp = async () => {
    const m = await loadModel(racer, true);
    let { parts, mech, kin } = m;
    const slid = new Set<number>();
    const matrices = () => parts.map((p, i) => kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix));
    const readAfresh = () => {
      const now = matrices();
      ({ parts, mech, kin } = m.read(parts.map((p, i) => ({ ...p, matrix: now[i] })), new Set<number>(), slid));
    };
    const place = (i: number) => {
      const at = matrices()[i];
      return { position: new Vector3().setFromMatrixPosition(at), axes: [0, 1, 2].map((c) => new Vector3().setFromMatrixColumn(at, c).normalize()) };
    };
    // Where a pin is in its block, by the block's own axes (rounded in the file: 0.03% long).
    const inBlock = (pin: number) => new Vector3().setFromMatrixPosition(new Matrix4().copy(matrices()[block]).invert().multiply(matrices()[pin]));
    const setup = {
      camera: new PerspectiveCamera(),
      slideOnAxle: (part: number) => {
        slid.add(part);
        readAfresh();
        return mech.slid!.includes(part);
      },
      blockedBy: () => kin.atLimit(),
      slidOut: readAfresh,
      onDragEnded: () => {},
    };
    return { readAfresh, slid, place, inBlock, state: () => ({ kin, mech, place }), viewer: { get mech() { return mech; }, get kin() { return kin; }, matrices, pushStep, pointDirections, pushDirections, setup } };
  };

  it('comes as far out of it as the check pulls it', async () => {
    const k = await setUp();
    for (const pin of pins) {
      k.slid.add(pin);
      k.readAfresh();
      const before = k.inBlock(pin);
      const { went, halt } = slidePart(k.state, k.readAfresh, pin, -40, () => k.state().kin.atLimit() === null);
      expect([went, halt]).toEqual([expect.closeTo(40, 5), '']);
      expect(k.inBlock(pin).distanceTo(before)).toBeCloseTo(40, 1);
    }
  }, 120_000);

  it("comes as far out of it as the viewer's first step pulls it", async () => {
    const k = await setUp();
    for (const pin of pins) {
      const before = k.inBlock(pin);
      const went = slideFirst(k.viewer, pin, -40)!;
      expect(k.inBlock(pin).distanceTo(before)).toBeCloseTo(went, 1);
      expect(k.viewer.kin.fixedBody).toBe(-1);
      k.readAfresh();
    }
  }, 120_000);
});
