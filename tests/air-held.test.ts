import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { airHeldAsBuilt } from '../src/airHeld.ts';
import { Kinematics } from '../src/kinematics.ts';

// The air-held set (decision 513, B2b's first piece): a cylinder whose air is shut in by its valve
// is as stiff as a strut. On the 8049 Tractor with Log Loader, both valves' levers are built in the
// middle, so both cylinders (the post's p420 and the boom-top's p450) are held. Read from the OMR
// file, which a checkout on GitHub does not have.
const file = 'omr/8049-1 Tractor with Log Loader.mpd';
const ready = existsSync(file) && existsSync('ldraw/parts/4694c04.dat');

describe.skipIf(!ready)("the 8049's cylinders held by their air", async () => {
  const d = JSON.parse(readFileSync('data/sets/8049-1.json', 'utf-8'));
  const { parts, mech } = ready ? await loadModel(file, true) : ({} as Awaited<ReturnType<typeof loadModel>>);
  const held = ready ? airHeldAsBuilt(mech, parts, d.curated.airPairings) : [];
  // How far each slide goes in the free motion that slides it most, for a small step of each
  // free motion: 0 where no free motion slides it.
  const slid = (kin: Kinematics, joint: number) =>
    Math.max(
      0,
      ...kin.freeMotions().map((m) => {
        const before = kin.snapshot();
        const from = kin.slideOffset(joint);
        kin.advance(m, 1e-3);
        const by = Math.abs(kin.slideOffset(joint) - from);
        kin.restore(before);
        return by;
      }),
    );
  it('holds both cylinders, each by its slide', () => {
    expect(held.length).toBe(2);
    for (const j of held) expect(mech.joints[j].kind).toBe('slide');
  });
  it('lets no free motion slide a held cylinder, where without the air some does', () => {
    const kin = new Kinematics(mech);
    const free = held.map((j) => slid(kin, j));
    expect(Math.max(...free)).toBeGreaterThan(1e-6);
    kin.holdByAir(held);
    for (const j of held) expect(slid(kin, j)).toBeLessThan(1e-9);
    expect(kin.airHeldSlides().sort()).toEqual([...held].sort());
  });
  it('names the air as why a motion that slides a cylinder cannot go, and holds it again after', () => {
    const kin = new Kinematics(mech);
    kin.holdByAir(held);
    const j = held.find((x) => {
      const k = new Kinematics(mech);
      return slid(k, x) > 1e-6;
    })!;
    const moves = () => slid(kin, j) > 1e-6;
    expect(moves()).toBe(false);
    expect(kin.airWhy(moves)).toContain(j);
    expect(moves()).toBe(false);
    kin.holdByAir([]);
    expect(moves()).toBe(true);
    expect(kin.airWhy(moves)).toEqual([]);
  });
  // A joint's motion is searched once for the same inputs and taken again (Options.reuseSearch):
  // the air-held slides are among those inputs, or a search made with the air held answers after
  // it is let go (the viewer's drag of the 8049's arm, its hinge stuck with the air let go too, so
  // airWhy named nothing and friction pins were freed instead).
  it("answers a joint's motion afresh once the air is let go", () => {
    const kin = new Kinematics(mech);
    const joint = mech.joints.findIndex((j, i) => {
      if (j.kind !== 'revolute') return false;
      const k = new Kinematics(mech);
      if (k.jointMotion(i, false) === null) return false;
      k.holdByAir(held);
      return k.jointMotion(i, false) === null;
    });
    expect(joint).toBeGreaterThanOrEqual(0);
    kin.holdByAir(held);
    expect(kin.jointMotion(joint, false)).toBeNull();
    kin.holdByAir([]);
    expect(kin.jointMotion(joint, false)).not.toBeNull();
    expect(kin.airWhy(() => kin.jointMotion(joint, false) !== null)).toEqual([]);
  });
});
