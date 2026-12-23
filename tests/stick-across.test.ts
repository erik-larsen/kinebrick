import { existsSync } from 'node:fs';
import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions, connectedPairs } from '../src/collisions.ts';
import { shiftOrTurnFirst, slideFirst, stepOffset, uprightSteps } from '../src/first-steps.ts';
import { neverStops } from '../src/mechanism.ts';
import { runSteps, turnInPieces } from '../src/pieces.ts';
import { pointDirections, pushStep } from '../src/push.ts';
import { turnedBefore } from '../src/turned-before.ts';

// The two models with a stick that is slid across its gate and then tilted, as a Mechanisms card row
// finds it after the row that tilted it on the gate's other side: the 42082 Rough Terrain Crane's boom
// (function 6) after its winch (function 8), and the 42042 Crawler Crane's sticks slid right (function
// 11) after left (function 6). Played so, the rows did not start till a stick was turned upright before
// it slides (22 December 2026; see uprightSteps in src/first-steps.ts): on the page the 42082's gate
// knob went 2 of its 40 LDU, as it does here. `stops`: how far the gate lets the tilted stick go, in
// LDU, of the `by` it is slid. The 42082's is slid 10 only, well past that, as each LDU takes so large
// a model about a second. Needs the OMR files and the library in ldraw/.
const TILT = 0.3;
const cases = [
  { name: "the 42082's gate knob, from the winch column towards the boom's", file: 'omr/42082-1 Rough Terrain Crane.mpd', stick: 2738, knob: 2738, group: [2737, 2738, 2739], stands: -40, by: 10, stops: 2 },
  { name: "the 42042's left stick, from its left slot to its right", file: 'omr/42042-1 Crawler Crane.mpd', stick: 829, knob: 831, group: [830, 831], stands: 20, by: -40, stops: 8 },
  { name: "the 42042's right stick, from its left slot to its right", file: 'omr/42042-1 Crawler Crane.mpd', stick: 840, knob: 859, group: [858, 859], stands: 20, by: -40, stops: 8 },
];

// The viewer as far as sliding and tilting a stick needs it: `group`, the stick's catch and knob, stands
// `stands` LDU across its gate (x) as the row before slid it; the parts near the gate stop a drag.
async function viewer(file: string, knob: number, group: number[], stands: number) {
  const model = await loadModel(file, true);
  let { mech, kin, parts } = model;
  let before: number[] = [];
  const slid = new Set<number>();
  const shapes = await partShapes(file, model.text, parts);
  const place = (i: number) => new Vector3().setFromMatrixPosition(parts[i].matrix);
  const watched = (i: number) => !parts[i].path && !parts[i].flexible && mech.roles[i] !== 'driving ring' && place(i).distanceTo(place(knob)) < 150;
  const collisions = new Collisions(parts.map((_, i) => (watched(i) ? shapes[i].shape : [])), mech.bodyOf, connectedPairs(mech), parts.map((p) => p.matrix));
  const matrices = () => parts.map((p, i) => kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix));
  const watch = () => {
    collisions.ignored = neverStops(mech);
    collisions.keepNearAsLoaded = true;
    collisions.watch(mech.bodyOf, connectedPairs(mech), parts.map((p) => p.matrix));
  };
  const readAfresh = () => {
    const back = kin.poses[0].clone().invert();
    const places: Matrix4[] = kin.poses.map((pose) => back.clone().multiply(pose));
    const [was, turns] = [mech, kin.jointAngles.map((a, j) => a + (before[j] ?? 0))];
    ({ mech, kin, parts } = model.read(parts.map((p, i) => ({ ...p, matrix: places[mech.bodyOf[i]].clone().multiply(p.matrix) })), new Set(), new Set(slid)));
    before = turnedBefore(mech, was, turns, (body) => places[body]);
    watch();
  };
  const setup = {
    camera: new PerspectiveCamera(),
    slideOf: () => null,
    slideOnAxle: (part: number) => {
      if (!slid.has(part)) {
        slid.add(part);
        readAfresh();
      }
      return !!mech.slid?.includes(part);
    },
    blockedBy: () => kin.atLimit() ?? collisions.check(matrices()),
    onDragEnded: () => {},
  };
  const across = new Matrix4().makeTranslation(stands, 0, 0);
  parts = parts.map((p, i) => (group.includes(i) ? { ...p, matrix: across.clone().multiply(p.matrix) } : p));
  readAfresh();
  // What puts the viewer back as it now stands.
  const keep = () => {
    const [was, turns, asked, state] = [{ mech, kin, parts }, before, [...slid], kin.snapshot()];
    return () => {
      ({ mech, kin, parts } = was);
      before = turns;
      slid.clear();
      for (const part of asked) slid.add(part);
      kin.restore(state);
      watch();
    };
  };
  const interaction = {
    *turnPartSteps(part: number, by: number) {
      const { joint } = kin.parentLink(mech.bodyOf[part])!;
      kin.holdWhatTheDragDoesntNeed(mech.bodyOf[part], () => kin.jointMotion(joint) !== null, joint);
      yield* turnInPieces(kin, joint, by, () => setup.blockedBy() === null, Infinity);
      kin.letGoAfterDrag();
    },
  };
  return { keep, readAfresh, interaction, get mech() { return mech; }, get kin() { return kin; }, matrices, setup, pushStep, pointDirections, turnsBefore: (joint: number) => before[joint] ?? 0 };
}

describe('a stick slid across its gate after a row that tilted it', () => {
  for (const { name, file, stick, knob, group, stands, by, stops } of cases) {
    it.skipIf(!existsSync(file) || !existsSync('ldraw/parts'))(name, async () => {
      const k = await viewer(file, knob, group, stands);
      // Tilted, a stick's catch shifts its ring, which has the mechanism read afresh: its angle starts at 0 there.
      shiftOrTurnFirst(k, stick, TILT, null);
      k.readAfresh();
      expect(k.kin.jointAngles[k.kin.parentLink(k.mech.bodyOf[stick])!.joint]).toBe(0);
      expect(stepOffset(k, stick)).toBeCloseTo(TILT, 6);

      const putBack = k.keep();
      expect(slideFirst(k, knob, by)).toBeCloseTo(stops, 6);
      putBack();
      runSteps(uprightSteps(k, stick, Infinity));
      expect(stepOffset(k, stick)).toBeCloseTo(0, 6);
      expect(slideFirst(k, knob, by)).toBeCloseTo(Math.abs(by), 6);
    }, 480_000);
  }
});
