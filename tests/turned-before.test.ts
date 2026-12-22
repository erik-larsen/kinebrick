import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { stepOffset } from '../src/first-steps.ts';
import { meshesChanged } from '../src/mechanism.ts';
import { turnedBefore } from '../src/turned-before.ts';

// The 952 Tractor's hitch lever p235, which its harrow row (function 5) lowers first: the harrow's
// gear then meets the power take-off, the mechanism is read afresh from where the parts stand, and
// the lever's angle starts at 0 there. The Mechanisms card took it for back as loaded, and left the
// harrow down for the row played next (22 December 2026). Read afresh here as the viewer does (see
// readWhereItIs in src/main.ts). Needs the OMR files and the library in ldraw/.
const file = 'omr/952-1 Tractor.mpd';
const ready = existsSync(file) && existsSync('ldraw/parts');
const LEVER = 235;

it.skipIf(!ready)("the 952's hitch lever is counted from its place as loaded, also once the mechanism is read afresh from where it stands", async () => {
  const model = await loadModel(file, true);
  let { mech, kin, parts } = model;
  let before: number[] = [];
  const offset = () => stepOffset({ mech, kin, setup: {}, turnsBefore: (joint: number) => before[joint] ?? 0 }, LEVER);
  const turnLever = (by: number) => {
    const body = mech.bodyOf[LEVER];
    const joint = kin.parentLink(body)!.joint;
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
    for (let i = 0; i < 28; i++) kin.turnJoint(joint, by / 28, () => true);
    kin.letGoAfterDrag();
  };
  const readWhereItIs = () => {
    const back = kin.poses[0].clone().invert();
    const places = kin.poses.map((pose) => back.clone().multiply(pose));
    const [was, turns] = [mech, kin.jointAngles.map((a, j) => a + (before[j] ?? 0))];
    ({ mech, kin, parts } = model.read(parts.map((p, i) => ({ ...p, matrix: places[mech.bodyOf[i]].clone().multiply(p.matrix) }))));
    before = turnedBefore(mech, was, turns, (body) => places[body]);
  };

  turnLever(-1.39);
  expect(meshesChanged(mech, kin.poses)).toBe(true);
  readWhereItIs();
  expect(kin.jointAngles[kin.parentLink(mech.bodyOf[LEVER])!.joint]).toBe(0);
  expect(offset()).toBeCloseTo(-1.39, 6);

  // Back up, out of mesh, and read afresh once more.
  turnLever(1.39);
  readWhereItIs();
  expect(offset()).toBeCloseTo(0, 6);
}, 120_000);
