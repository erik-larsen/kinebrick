// The check reads a moved model again as the viewer does: with each drawn path (a hose, a rope, a band)
// gone with the parts it runs round (see movePaths and load-model.ts's read). Read where the file drew
// them, hoses lie on no port, and ropes and bands on no wheel.
import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { airHeldAsBuilt } from '../src/airHeld.ts';
import { AirPlay } from '../src/airPlay.ts';
import type { PlacedPart } from '../src/ldr.ts';
import { loadModel } from '../scripts/load-model.ts';

const file = existsSync('omr') ? readdirSync('omr').find((f) => f.startsWith('42043-1 ')) : undefined;
const LEVER = 7325; // the outer boom's valve lever, 4695
const GRAB = 6171; // the grab's cylinder, on the outer boom, its two hoses to a valve on the truck

describe.skipIf(!file || !existsSync('ldraw/parts/4694c04.dat'))("the 42043 read again with its outer boom raised", () => {
  it("keeps the grab's hoses on their ports, and the grab off the frame", async () => {
    const { parts, mech, kin, read } = await loadModel(`omr/${file}`, true);
    kin.holdByAir(airHeldAsBuilt(mech, parts, []));
    const joint = kin.parentLink(mech.bodyOf[LEVER])!.joint;
    const play = new AirPlay(mech, parts, []);
    const went = kin.turnJoint(joint, -0.5236);
    play.set(kin);
    play.runToStop(kin);
    kin.turnJoint(joint, -went);

    const poses = kin.unsettledPoses();
    const now: PlacedPart[] = parts.map((p, i) => ({ ...p, matrix: poses[mech.bodyOf[i]].clone().multiply(p.matrix) }));
    const moved = now[GRAB].matrix.elements.slice(12, 15).map((x, k) => x - parts[GRAB].matrix.elements[12 + k]);
    expect(Math.hypot(...moved)).toBeGreaterThan(20); // else nothing is tested
    const again = read(now);

    expect(mech.airTraces).toHaveLength(8);
    expect(again.mech.airTraces).toEqual(mech.airTraces);
    expect(again.mech.bodyOf[GRAB]).not.toBe(0);
    expect(again.mech.bodies[again.mech.bodyOf[GRAB]].parts).toEqual(mech.bodies[mech.bodyOf[GRAB]].parts);
    expect(airHeldAsBuilt(again.mech, now, [])).toHaveLength(airHeldAsBuilt(mech, parts, []).length);
  }, 240_000);
});

describe("the 855's boom, extended", () => {
  it("keeps its rope on its drum, its pulleys and its hook", async () => {
    const { parts, mech, kin, read } = await loadModel("models/855-Mobile Crane.mpd", false);
    expect(Math.abs(kin.turnJoint(kin.parentLink(mech.bodyOf[483])!.joint, 20))).toBeGreaterThan(1);
    const poses = kin.unsettledPoses();
    const again = read(parts.map((p, i) => ({ ...p, matrix: poses[mech.bodyOf[i]].clone().multiply(p.matrix) }))).mech;
    const shape = (m: typeof mech) => m.strings.map((s) => [s.drum !== null, s.pulleys.length, s.hook?.pulley]);
    expect(mech.strings).toHaveLength(1);
    expect(shape(again)).toEqual(shape(mech));
  }, 120_000);
});
