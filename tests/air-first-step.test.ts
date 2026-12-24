import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { AirPlay } from '../src/airPlay.ts';
import { airBackSteps, noAir, shiftOrTurnFirstSteps } from '../src/first-steps.ts';
import { Kinematics } from '../src/kinematics.ts';
import { runSteps, turnInPieces } from '../src/pieces.ts';

// A row's first step on a valve's lever (airOfFirstSteps in src/first-steps.ts): the lever turned, its
// air runs until the cylinders stop, and the lever goes back to the middle; undone, the cylinders stand
// where they stood. On the 8049's right lever p506, which drives the boom-top cylinder p450. Read from
// the OMR file, which a checkout on GitHub does not have.
const FILE = 'omr/8049-1 Tractor with Log Loader.mpd';
const ok = existsSync(FILE) && existsSync('ldraw/parts/4694c04.dat');
describe.skipIf(!ok)("a row's first step on a valve's lever", async () => {
  const { parts, mech } = ok ? await loadModel(FILE, true) : ({} as Awaited<ReturnType<typeof loadModel>>);
  const pairings = ok ? JSON.parse(readFileSync('data/sets/8049-1.json', 'utf-8')).curated.airPairings : [];
  // A stand-in for the viewer, with the model's own mechanism, solver and air.
  const viewer = () => {
    const kin = new Kinematics(mech);
    const airPlay = new AirPlay(mech, parts, pairings);
    airPlay.set(kin);
    const flags: boolean[] = [];
    const k = {
      mech, kin, airPlay,
      matrices: () => parts.map((p, i) => kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix)),
      freeDrivePins: () => {},
      airByStep: (on: boolean) => flags.push(on),
      setup: { blockedBy: () => null, onDragEnded: () => {}, onMoved: () => {}, camera: { position: null } },
      interaction: {
        *turnPartSteps(part: number, angle: number, _from: unknown, slice: number) {
          return yield* turnInPieces(kin, kin.parentLink(mech.bodyOf[part])!.joint, angle, () => true, slice);
        },
      },
    };
    const lever = airPlay.levers.find((v) => v.casing === 290)!;
    const slide = mech.joints.findIndex((j) => j.kind === 'slide' && [j.bodyA, j.bodyB].includes(mech.bodyOf[450]));
    return { k, kin, airPlay, lever: lever.lever, slide, flags };
  };
  for (const slice of [Infinity, 0.035]) {
    it(`runs the air and leaves the lever in the middle, and is undone (${slice === Infinity ? 'whole' : 'in pieces'})`, () => {
      for (const by of [0.5236, -0.5236]) {
        const v = viewer();
        const built = v.kin.slideOffset(v.slide);
        const air = noAir();
        expect(runSteps(shiftOrTurnFirstSteps(v.k, v.lever, by, null, slice, air))).toBe(true);
        const range = mech.joints[v.slide].range!;
        const at = v.kin.slideOffset(v.slide);
        // At an end of its travel, held there with the lever in the middle.
        expect(Math.min(Math.abs(at - range[0]), Math.abs(at - range[1]))).toBeLessThan(1e-2);
        expect(Math.abs(at - built)).toBeGreaterThan(5);
        expect(v.airPlay.places(v.kin).get(290)).toBe('middle');
        expect(v.airPlay.frame(v.kin, 0.1)).toBe(0);
        expect([...air.stood.keys()]).toEqual([450]);
        expect(runSteps(airBackSteps(v.k, v.lever, air, slice))).toBe(true);
        expect(Math.abs(v.kin.slideOffset(v.slide) - built)).toBeLessThan(0.1);
        expect(v.airPlay.places(v.kin).get(290)).toBe('middle');
        // The page's frames have the air again after each.
        expect(v.flags).toEqual([true, false, true, false]);
      }
    });
  }
});
