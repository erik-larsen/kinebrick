import { existsSync, readFileSync } from 'node:fs';
import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { readParts } from '../scripts/load-model.ts';
import { partShapes } from '../scripts/part-shapes.ts';
import { Collisions, connectedPairs } from '../src/collisions.ts';
import { shiftOrTurnFirst, slideFirst, stepOffset, uprightSteps } from '../src/first-steps.ts';
import { Kinematics } from '../src/kinematics.ts';
import type { PlacedPart } from '../src/ldr.ts';
import { inferMechanism, neverStops } from '../src/mechanism.ts';
import { runSteps, turnInPieces } from '../src/pieces.ts';
import { pointDirections, pushDirections, pushStep } from '../src/push.ts';
import { turnedBefore } from '../src/turned-before.ts';

// The two models with a stick that is slid across its gate and then tilted, as a Mechanisms card row
// finds it after the row that tilted it on the gate's other side: the 42082 Rough Terrain Crane's boom
// (function 6) after its winch (function 8), and the 42042 Crawler Crane's sticks slid right (function
// 11) after left (function 6). Played so, the rows did not start till a stick was turned upright before
// it slides (22 December 2026; see uprightSteps in src/first-steps.ts): on the page the 42082's gate
// knob went 2 of its 40 LDU, as it does here. `stops`: how far the gate lets the tilted stick go, in
// LDU, of the `by` it is slid. Only the parts near the stick are read, about 200 of the 42082's 4,000:
// the whole models gave the same stops, and took 3 minutes. Needs the OMR files and the library in ldraw/.
const TILT = 0.3;
const NEAR = 150; // LDU from the stick's knob, to a part's middle
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
const cases = [
  { name: "the 42082's gate knob, from the winch column to the boom's", file: 'omr/42082-1 Rough Terrain Crane.mpd', stick: 2738, knob: 2738, group: [2737, 2738, 2739], stands: -40, by: 40, stops: 2.25 },
  { name: "the 42042's left stick, from its left slot to its right", file: 'omr/42042-1 Crawler Crane.mpd', stick: 829, knob: 831, group: [830, 831], stands: 20, by: -40, stops: 8.25 },
  { name: "the 42042's right stick, from its left slot to its right", file: 'omr/42042-1 Crawler Crane.mpd', stick: 840, knob: 859, group: [858, 859], stands: 20, by: -40, stops: 8.25 },
];

// The viewer as far as sliding and tilting a stick needs it, of the parts near it: `group`, the stick's
// catch and knob, stands `stands` LDU across its gate (x), as the row before slid it.
async function viewer(file: string, knob: number, group: number[], stands: number) {
  const model = readParts(file, true);
  const place = (i: number) => new Vector3().setFromMatrixPosition(model.parts[i].matrix);
  const near = model.parts.flatMap((p, i) => (!p.path && !p.flexible && !p.removed && place(i).distanceTo(place(knob)) < NEAR ? [i] : []));
  const across = new Matrix4().makeTranslation(stands, 0, 0);
  const built = near.map((i) => ({ ...model.parts[i] }));
  let parts = built.map((p, i) => (group.includes(near[i]) ? { ...p, matrix: across.clone().multiply(p.matrix) } : p));
  const read = (slid: Set<number>) => inferMechanism(parts, model.table, roles, [], new Set(), false, null, new Set(slid));
  let mech = read(new Set());
  let kin = new Kinematics(mech);
  let before: number[] = [];
  const slid = new Set<number>();
  // The parts near the stick as a model's text of their own, to have their shapes.
  const line = ({ color, name, matrix: { elements: e } }: PlacedPart) => ['1', color, e[12], e[13], e[14], e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10], name].join(' ');
  const shapes = await partShapes(file, built.map(line).join('\n'), built);
  const collisions = new Collisions(parts.map((_, i) => (mech.roles[i] === 'driving ring' ? [] : shapes[i].shape)), mech.bodyOf, connectedPairs(mech), built.map((p) => p.matrix));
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
    parts = parts.map((p, i) => ({ ...p, matrix: places[mech.bodyOf[i]].clone().multiply(p.matrix) }));
    mech = read(slid);
    kin = new Kinematics(mech);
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
  watch();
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
  return { near, keep, readAfresh, interaction, get mech() { return mech; }, get kin() { return kin; }, matrices, setup, pushStep, pointDirections, pushDirections, turnsBefore: (joint: number) => before[joint] ?? 0 };
}

describe('a stick slid across its gate after a row that tilted it', () => {
  for (const { name, file, stick: stickPart, knob: knobPart, group, stands, by, stops } of cases) {
    it.skipIf(!existsSync(file) || !existsSync('ldraw/parts'))(name, async () => {
      const k = await viewer(file, knobPart, group, stands);
      const [stick, knob] = [k.near.indexOf(stickPart), k.near.indexOf(knobPart)];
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
    }, 120_000);
  }
});
