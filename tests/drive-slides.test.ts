import { existsSync, readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { airDriveByLever } from '../src/airDrive.ts';
import { pairTraces } from '../src/inference/air.ts';
import { Kinematics } from '../src/kinematics.ts';
import { valveLevers } from '../src/valves.ts';

// The air's drive (decision 513, B2b's second piece): Kinematics.driveSlides slides the cylinders a
// valve's place drives, together, the cylinders it closes held by their air, each driven one
// dropped and held at its travel's end. Read from the OMR files, which a checkout on GitHub does
// not have.
const ready = (file: string) => existsSync(file) && existsSync('ldraw/parts/4694c04.dat');

async function load(set: string) {
  const d = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8'));
  const { parts, mech } = await loadModel(d.curated.model, true);
  const traces = pairTraces(mech.airTraces ?? [], d.curated.airPairings, parts);
  const byLever = airDriveByLever(mech, parts, traces, valveLevers(parts).map((v) => v.casing));
  // The drive for one valve's place, from the model as built: how far each driven slide went, why
  // each stopped, and how far each part's middle moved.
  const drive = (valve: number, place: 'down' | 'up', amount: number) => {
    const r = byLever.get(valve)![place];
    const kin = new Kinematics(mech);
    kin.holdByAir(r.held.map((h) => h.joint));
    const at = () => parts.map((p, i) => new Vector3().setFromMatrixPosition(kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix)));
    const start = at();
    const heldFrom = r.held.map((h) => kin.slideOffset(h.joint));
    const result = kin.driveSlides(r.drives, amount);
    const moved = at().map((p, i) => p.distanceTo(start[i]));
    return { r, kin, result, moved, heldNow: r.held.map((h, i) => Math.abs(kin.slideOffset(h.joint) - heldFrom[i])) };
  };
  return { parts, mech, drive };
}

describe.skipIf(!ready('omr/8049-1 Tractor with Log Loader.mpd'))("the 8049's boom-top cylinder driven", async () => {
  const { mech, drive } = ready('omr/8049-1 Tractor with Log Loader.mpd') ? await load('8049-1') : ({} as Awaited<ReturnType<typeof load>>);
  it('goes out to the end of its stroke with the right valve down, and in to the other end with it up, the post cylinder held', () => {
    for (const place of ['down', 'up'] as const) {
      const { r, kin, result, heldNow } = drive(290, place, 100);
      const j = r.drives[0].joint;
      const range = mech.joints[j].range!;
      expect(result.stopped).toEqual([{ joint: j, why: 'end' }]);
      // At the end its way leads to, and as far as that is.
      const end = r.drives[0].way > 0 ? range[1] : range[0];
      expect(Math.abs(kin.slideOffset(j) - end)).toBeLessThan(1e-2);
      expect(Math.abs(result.went[0] - Math.abs(end))).toBeLessThan(1e-2);
      for (const x of heldNow) expect(x).toBeLessThan(1e-6);
      expect(kin.atLimit()).toBeNull();
      // Held by its air where it stopped.
      expect(kin.airHeldSlides()).toContain(j);
    }
  });
  // Closing the loops after each step moves every part by a hair; the arm's 37 parts move far.
  it('moves the arm, not the tractor: the frame stands still', () => {
    const { moved } = drive(290, 'down', 100);
    const still = moved.filter((x) => x < 0.01).length;
    expect(still).toBeGreaterThan(400);
    expect(Math.max(...moved)).toBeGreaterThan(100);
  });
  // Each step is its first order's 1 LDU, which closing the loops changes by a hair.
  it('goes no further than asked', () => {
    const { result } = drive(290, 'down', 5);
    expect(Math.abs(result.went[0] - 5)).toBeLessThan(0.02);
    expect(result.stopped).toEqual([]);
  });
});

describe.skipIf(!ready('omr/8868-1 Air Tech Claw Rig.mpd'))("the 8868's slew pair driven", async () => {
  const { drive } = ready('omr/8868-1 Air Tech Claw Rig.mpd') ? await load('8868-1') : ({} as Awaited<ReturnType<typeof load>>);
  it('slides both cylinders of the pair together, one out and one in, as far as the first end; the other then stops with it', () => {
    const { r, result } = drive(1952, 'down', 100);
    expect(r.drives.length).toBe(2);
    expect(result.went[0]).toBeGreaterThan(1);
    expect(Math.abs(result.went[0] - result.went[1])).toBeLessThan(1e-3);
    expect(result.stopped.map((s) => s.why).sort()).toEqual(['end', 'stuck']);
  });
});
