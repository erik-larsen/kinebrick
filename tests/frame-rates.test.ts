import { existsSync } from 'node:fs';
import { BoxGeometry, Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { setUpInteraction, type InteractionSetup } from '../src/interaction.ts';
import { Kinematics } from '../src/kinematics.ts';

// Where a motion takes a model does not depend on how fast the page draws (the stepping join's step 5): the
// same row, played by the viewer's own motor on a page of stand-ins in quick, even frames and in slow, uneven
// ones, asks the solver the same turns, one after another, and leaves every part in the same places. The two
// are compared as far as the shorter one goes.
const page = globalThis as any;
const was = { document: page.document, window: page.window };
// The clock goes on by a frame's time for each frame, and by `workMs` each time it is read: work that takes
// time, so that what is left to the next frame, and the rest after a slow one, fall otherwise too.
let clock = 0;
let workMs = 0;
beforeAll(() => void vi.spyOn(performance, 'now').mockImplementation(() => (clock += workMs)));
afterAll(() => {
  vi.restoreAllMocks();
  Object.assign(page, was);
});

async function viewer(file: string, lifted = true) {
  const { mech, parts } = await loadModel(file, true);
  const element = () => ({ addEventListener: () => {}, style: {}, offsetWidth: 0, offsetHeight: 0, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) });
  page.document = { getElementById: element };
  page.window = { addEventListener: () => {}, innerWidth: 800, innerHeight: 600 };
  const nothing = () => {};
  const ldrawSpace = new Group();
  ldrawSpace.rotation.x = Math.PI;
  const model = new Group();
  for (const _ of parts) {
    const object = new Group().add(new Mesh(new BoxGeometry(1, 1, 1)));
    object.matrixAutoUpdate = false;
    model.add(object);
  }
  ldrawSpace.add(model);
  const place = () => {
    parts.forEach((p, i) => model.children[i].matrix.copy(s.kin.poses[mech.bodyOf[i]]).multiply(p.matrix));
    ldrawSpace.updateMatrixWorld(true);
  };
  const s: InteractionSetup = {
    renderer: { domElement: element() } as any,
    camera: new PerspectiveCamera(),
    controls: { addEventListener: nothing } as any,
    ldrawSpace,
    model,
    partNames: parts.map((p) => p.name),
    mech,
    kin: new Kinematics(mech, { lifted }),
    appearance: { update: nothing, flashBlocked: nothing } as any,
    partTitle: async (name) => name,
    onMoved: place,
    onFreezeChanged: nothing,
    onMotorChanged: nothing,
    onTurned: nothing,
    onDragEnded: nothing,
    onMotionStarted: nothing,
    allowScrub: () => null,
    scrubLimit: 0,
    blockedBy: () => s.kin.atLimit(),
    slideOf: () => null,
    stickOf: () => null,
    shiftStick: nothing,
    shift: nothing,
    pinsToFree: async () => [],
    pinsToShift: async () => ({ pins: [], why: null }),
    freePins: nothing,
  };
  place();
  return { s, interaction: setUpInteraction(s) };
}

// How a row is played: its control, the way it turns first, whether it is pushed and whether it turns without
// end (see PanelRow), its speed in turns a minute, and the first steps turned before it.
type Row = { file: string; part: number; way: number; pushed?: boolean; endless?: boolean; rpm?: number; first?: [number, number][] };
const QUICK = [1 / 60];
// Between 5 and 400 ms, in no even order.
const UNEVEN = [0.005, 0.12, 0.033, 0.4, 0.017, 0.07, 0.25, 0.009, 0.05, 0.15];

// Plays a row for `seconds` in these frames, over and over: each turn the solver was asked, with where every body
// stood after it. (A turn asked within another is the solver's own.)
async function play(row: Row, frames: number[], seconds: number, work: number): Promise<string[]> {
  workMs = 0;
  const { s, interaction } = await viewer(row.file);
  for (const [part, by] of row.first ?? []) s.kin.turnJoint(s.kin.parentLink(s.mech.bodyOf[part])!.joint, by, () => s.kin.atLimit() === null);
  const asked: string[] = [];
  let within = false;
  for (const name of ['turnJoint', 'advance'] as const) {
    const kin = s.kin as any;
    const plain = kin[name];

    kin[name] = function (...given: any[]) {
      if (within) return plain.apply(this, given);
      within = true;
      try {
        const went = plain.apply(this, given);
        const numbers = given.filter((x) => typeof x === 'number');
        const stands = s.kin.poses.reduce((sum: number, m, b) => m.elements.reduce((x, e, k) => x + e * (b + 1) * (k + 1), sum), 0);
        asked.push(`${name} ${numbers.join(' ')} -> ${typeof went === 'number' ? went : ''} at ${stands}`);
        return went;
      } finally {
        within = false;
      }
    };
  }
  interaction.setMotorRpm(row.rpm ?? 15);
  const seenFrom = new Vector3(0.9, 0.7, 1.1).multiplyScalar(1000);
  expect(interaction.startMotor(row.part, seenFrom, false, undefined, false, row.way, [], row.pushed ?? false, row.endless ?? false)).toBeNull();
  workMs = work;
  for (let t = 0, i = 0; t < seconds; i++) {
    const frame = frames[i % frames.length];
    t += frame;
    clock += 1000 * frame;
    interaction.runMotor(frame);
    await new Promise((r) => setTimeout(r));
  }
  workMs = 0;
  return asked;
}

const ROWS: [string, Row, number][] = [
  ["the 8283's steering, which turns back at both its ends", { file: 'omr/8283-1 Telehandler (Front End Loader).mpd', part: 264, way: 1, rpm: 60 }, 6],
  ["the 851's lever, which turns back at a dead point", { file: 'omr/851-1 Tractor.mpd', part: 232, way: 1 }, 12],
  ["the 42039's selector lever, between its two stops", { file: 'omr/42039-1 24 Hours Race Car.mpd', part: 716, way: 1 }, 8],
  ["the 8283's bucket knob, which turns without end one way", { file: 'omr/8283-1 Telehandler (Front End Loader).mpd', part: 174, way: -1, endless: true, rpm: 60 }, 3],
  ["the 8810's swinging arm, pushed", { file: 'omr/8810-1 Cafe Racer.mpd', part: 32, way: -1, pushed: true }, 4],
];

describe('a row goes the same way at any frame rate', () => {
  for (const [what, row, seconds] of ROWS)
    it.skipIf(!existsSync(row.file) || !existsSync('ldraw/parts'))(what, async () => {
      const quick = await play(row, QUICK, seconds, 0);
      const slow = await play(row, UNEVEN, seconds, 3);
      const both = Math.min(quick.length, slow.length);
      expect(both).toBeGreaterThan(5);
      // The first turn that differs, and how many went before it: the whole lists would fill the screen.
      const differs = quick.slice(0, both).findIndex((x, i) => x !== slow[i]);
      expect({ alikeFor: differs < 0 ? both : differs, next: slow[differs] }).toEqual({ alikeFor: both, next: quick[differs] });
    }, 120_000);
});
