import { existsSync, readdirSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { couplings } from '../src/constraints/couplings.ts';
import type { BodyRow, Equations } from '../src/constraints/equations.ts';
import { Kinematics } from '../src/kinematics.ts';
import type { Mechanism } from '../src/mechanism.ts';

// A drive shaft between two joints slides along itself at one of them (see plungingShafts in
// inference/plunge.ts), so that the suspension its wheel hangs on can move: the 42115's four half
// shafts, and the 42083's front two. Measured on each model with every pin free, lifted, one suspension
// arm turned through part of its travel.
const omr = existsSync('omr') ? readdirSync('omr') : [];
const CASES = [
  // The half shaft's sliding end; a suspension arm and the way it is turned; how many shock absorbers can move; how much
  // shorter the shaft can get by its holes' depths; and a change of length on the arm's way (more than 0, longer). The
  // 42083's goes past its holes' floors, which stops nothing: the check records it.
  { set: '42115-1', end: 884, arm: 845, way: 1, shocks: 8, shorter: 6.8, asked: 5 },
  { set: '42083-1', end: 149, arm: 139, way: -1, shocks: 8, shorter: 5.2, asked: -8 },
];

for (const { set, end, arm, way, shocks, shorter, asked } of CASES) {
  const file = omr.find((f) => f.startsWith(`${set} `));
  describe.skipIf(!file)(`the ${set}'s half shaft`, async () => {
    const m = file ? await loadModel(`omr/${file}`, true) : null!;
    const mech = file ? m.allFree(m.parts) : null!;
    const k = file ? mech.couplings.findIndex((c) => c.plunges?.part === end) : -1;

    // The model with the arm turned until the shaft has changed its length by `asked`; worked once for each solver option.
    const kept = new Map<boolean, { kin: Kinematics; longer: number; turned: number }>();
    const slid = (workingSet = true) => {
      const was = kept.get(workingSet);
      if (was) return was;
      const kin = new Kinematics(mech, { lifted: true, workingSet });
      const control = mech.bodyOf[arm];
      const joint = kin.parentLink(control)!.joint;
      kin.holdWhatTheDragDoesntNeed(control, () => kin.jointMotion(joint) !== null, joint);
      let turned = 0;
      let longer = 0;
      for (let step = 0; step < 20 && Math.abs(longer) < Math.abs(asked); step++) {
        turned += kin.turnJoint(joint, way * 0.02);
        longer = kin.plunged().find((p) => p.coupling === k)!.longer;
      }
      kept.set(workingSet, { kin, longer, turned });
      return kept.get(workingSet)!;
    };

    it('slides at the end whose axle sits in its hole, and every shock absorber can move', () => {
      expect(k).toBeGreaterThanOrEqual(0);
      expect(mech.couplings[k].turningOnly).toBeFalsy();
      expect(mech.couplings[k].plunges!.shorter).toBeCloseTo(shorter, 0);
      const free = (new Kinematics(mech, { lifted: true }) as unknown as { freeMotions(): number[][] }).freeMotions();
      const springs = mech.joints.filter((j) => j.kind === 'slide' && j.springHeld && j.sliding);
      const moving = springs.filter((j) => free.some((x) => [0, 1, 2, 3, 4, 5].some((i) => Math.abs(x[6 * j.bodyA + i] - x[6 * j.bodyB + i]) > 1e-6)));
      expect(moving.length).toBeGreaterThanOrEqual(shocks);
    });

    it('keeps its line through the joint and its other end in place as the suspension moves', () => {
      const { kin, longer } = slid();
      const { body } = mech.couplings[k].plunges!;
      const at = kin.plungeAt(kin.couplings[k].shafts, body);
      expect(longer * Math.sign(asked)).toBeGreaterThanOrEqual(Math.abs(asked));
      const past = new Map<number, number>();
      kin.notePlunged(past);
      expect(past.has(end)).toBe(-longer > shorter);
      expect(at.middle.distanceTo(at.beside.clone().sub(at.built))).toBeLessThan(0.05);
      const other = mech.couplings.find((c, i) => i !== k && (c.bodyA === body || c.bodyB === body))!;
      const [a, b] = [other.bodyA, other.bodyB].map((x) => other.center.clone().applyMatrix4(kin.poses[x]));
      expect(a.distanceTo(b)).toBeLessThan(0.05);
    });

    it('is held by rows that no motion of the whole model breaks, nor the shaft spinning, however far it has slid', () => {
      const { kin } = slid();
      const n = 6 * mech.bodies.length;
      const rows: BodyRow[] = [];
      const only = { couplings: [kin.couplings[k]], mech: { ...mech, couplings: [mech.couplings[k]] }, poses: kin.poses, shaftAxis: kin.shaftAxis.bind(kin), plungeAt: kin.plungeAt.bind(kin) } as unknown as Kinematics;
      couplings(only, { n, gaps: false, skipTree: false, add: (row: BodyRow) => void rows.push(row) } as unknown as Equations);
      expect(rows).toHaveLength(3); // two across the shaft's line, and the turning
      const broken = (motion: number[]) => Math.max(...rows.map((row) => Math.abs(row.dotDense(motion))));
      for (const [w, v] of [[[1, 0, 0], [0, 0, 0]], [[0, 1, 0], [0, 0, 0]], [[0, 0, 1], [0, 0, 0]], [[0.3, -0.5, 0.8], [40, -20, 10]]]) {
        expect(broken(mech.bodies.flatMap(() => [...w, ...v]))).toBeLessThan(1e-6);
      }
      // Both shafts turned alike, each about its own axis: only the joint's turning row could tell, and it is met.
      const spin = new Array(n).fill(0);
      for (const sh of kin.couplings[k].shafts) {
        const d = kin.shaftAxis(sh).multiplyScalar(sh === kin.couplings[k].shafts[0] ? sh.away : -sh.away);
        const p = sh.near.clone().applyMatrix4(kin.poses[sh.body]);
        const v = new Vector3().crossVectors(p, d);
        [d.x, d.y, d.z, v.x, v.y, v.z].forEach((x, i) => (spin[6 * sh.body + i] = x));
      }
      expect(broken(spin)).toBeLessThan(1e-6);
    });

    it('goes the same on the working set and without it', () => {
      const [on, off] = [slid(true), slid(false)];
      expect(on.turned).toBeCloseTo(off.turned, 6);
      expect(on.longer).toBeCloseTo(off.longer, 2);
    });
  });
}

const arocs = omr.find((f) => f.startsWith('42043-1'));
describe.skipIf(!arocs)("the 42043's shaft p2163", () => {
  const slides = (mech: Mechanism) => mech.couplings.find((c) => c.plunges?.part === 2029)?.plunges?.body === mech.bodyOf[2163];

  it('slides at its joint end p2029, and no drawn piece of an air hose rides with it', async () => {
    const { mech } = await loadModel(`omr/${arocs}`, true);
    expect(slides(mech)).toBe(true);
    // Two pieces of the hose (p1510 and p1511) rode with the shaft while the set's valves were not
    // read; the hose now rides with its valve, on the crane's base.
    expect(mech.roles[1510]).toBe('path');
    expect(mech.bodyOf[1510]).toBe(mech.bodyOf[2366]);
    expect(mech.bodyOf[1510]).not.toBe(mech.bodyOf[2029]);
  });

  // What is only drawn holds nothing. No hose's piece rides with that end any more, so here a sticker does,
  // put in the place of one of them.
  it('slides there also where something only drawn rides with that end', async () => {
    const model = await loadModel(`omr/${arocs}`, true);
    const sticker = model.table.stickers![0];
    const { mech } = model.read(model.parts.map((p, i) => (i === 1510 ? { name: sticker, color: p.color, matrix: model.parts[2029].matrix.clone() } : p)));
    expect(mech.roles[1510]).toBe('decoration');
    expect(mech.bodyOf[1510]).toBe(mech.bodyOf[2029]);
    expect(slides(mech)).toBe(true);
  });
});

// The 42078's landing gear: each leg's shaft slides on its axle, and the leg's cross block (p1939) turns
// freely about its pin now that the shaft doesn't hold it. Swung on its king pin, the trailer carries
// both. A step puts the shaft back on its ends only to first order, and closing the loops shared what
// was left with the block, the same way each step, there and back: 0.37 LDU a swing.
const TRUCK = omr.find((f) => f.startsWith('42078-1 '));
describe.skipIf(!TRUCK)("the 42078's landing gear shafts", () => {
  it('stand where they stood when the trailer has swung there and back, twice', async () => {
    const { mech, kin } = await loadModel(`omr/${TRUCK}`, true);
    const trailer = mech.bodyOf[1634];
    const joint = kin.parentLink(trailer)!.joint;
    const built = kin.poses.map((p) => p.clone());
    for (const angle of [0.6, -0.6, 0.6, -0.6]) {
      kin.holdWhatTheDragDoesntNeed(trailer, () => kin.jointMotion(joint) !== null, joint);
      expect(kin.turnJoint(joint, angle)).toBeCloseTo(angle, 6);
      kin.letGoAfterDrag();
      for (const { longer } of kin.plunged()) expect(Math.abs(longer)).toBeLessThan(0.01);
    }
    const [now, then] = [kin.poses, built].map((poses) => poses[0].clone().invert().multiply(poses[mech.bodyOf[1937]]).elements);
    now.forEach((x, i) => expect(Math.abs(x - then[i])).toBeLessThan(i < 12 ? 1e-4 : 0.05));
  }, 120_000);
});
