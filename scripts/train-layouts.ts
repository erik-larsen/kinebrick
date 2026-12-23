// Makes each train set's model for the viewer, from its OMR file (npm run omr -- --trains), in
// models/trains/: the track as a layout, with the trains set on it.
//
// Where the file lays its track out (every piece joined to the next, in one piece), the track
// stays as it is. Where it doesn't (OMR files follow the building instructions, which often give
// the track as a pile of pieces), a layout is made from the set's own track pieces (see
// layOut): an oval if it has curves enough for one, else a line, with its switches and crossings
// in it.
//
// Then each train is set on the track: its cars in order along the track, each moved, level, so
// that its wheelsets are on the track's centre line and its wheels on the rail heads, and closed
// up magnet to magnet (cars a file couples already keep their gap). A train on the track keeps
// its place along it; cars beside the track (or standing where a layout made here doesn't run)
// are set on after the trains on it, as one train. The viewer then closes what gaps are left
// (see setOnRails in src/kinematics.ts).
//
// Each set's function list, what the check checks (see scripts/train-checks.ts), is written to
// data/trains/<set>.json, keeping the results already there.
//
// Only the track Kinebrick knows the shape of (see trackPiece in src/track.ts) is laid out; a
// set with no such track is left out.
//
//   npx tsx scripts/train-layouts.ts          every train set
//   npx tsx scripts/train-layouts.ts 4563     only sets whose number has this in it
//   npx tsx scripts/train-layouts.ts --check  writes nothing: says which layouts, as kept, aren't
//                                             what would be made now, and ends with exit code 1 if
//                                             any isn't (with sets named, only those)
//
// Run --check with the whole train check, and after any change to the parts' roles, the corrections,
// the errata or this file: a layout is made from what is read of its parts, so one made before a
// part was read may stand wrong and look like a fault of the train. (The 10233's coach stood 29 LDU
// too near its locomotive from 5 to 21 December 2026, set before its magnets were read; its run
// stopped on the first curve.)

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { Box3, Matrix4, Vector3 } from 'three';
import { ADDED, embeddedParts, parseModel, PIECES_AFTER, PIECES_LAST } from '../src/ldr.ts';
import { applyErrata } from '../src/errata.ts';
import { drawnDirectly, piecesLines, piecesRole } from '../src/pack.ts';
import { buildTrack, layOutTrack, railPieces, Track, trackPiece } from '../src/track.ts';
import { ALIGN_TOLERANCE, ANGLE_TOLERANCE } from '../src/inference/shared.ts';
import { loadModel, readParts } from './load-model.ts';
import { partShapes } from './part-shapes.ts';
import { type TrainFunction, trainFunctions } from './train-checks.ts';

const CSV = 'models/train-sets.csv';
// The sleepers that single rails (see railPieces) lie on: taken out with them where a layout is
// made afresh, the whole pieces it lays bringing their own.
const SLEEPERS = /^(4166a?b?|767|3034)\.dat$/i;
// Sets whose model starts from a corrected file of Kinebrick's own rather than the OMR's: the
// Metroliner (4558, and its re-release 10001) places its couplings 1 to 3 LDU off their hinges,
// as no rule could set right, and models/ has it corrected (see docs/ldraw-errata.md).
const CORRECTED: Record<string, string> = { '4558-1': 'models/10001-Metroliner.mpd', '10001-1': 'models/10001-Metroliner.mpd' };
// States a layout is set in, other than the file's, so that its train can run: not errata (the
// file's state is a real one), each by set: why, the words added to its run's function, what the
// run read in the file's own state, and the lines [as the OMR file has them, as set, or null to
// leave out]. Only the sets in IN_STATE are set so: taking one back is that one line.
const STATES: Record<string, { why: string; does: string; asFiled: string; lines: [string, string | null][] }> = {
  // Decision 563: the 7817's outriggers, folded in, their feet off, as page 5 step 4 of its booklet
  // draws the wagon before step 5 swings the beams out and adds the feet. Medium confidence: the
  // booklet shows the state as a building step, not as play (before Erik for his look).
  '7817-1': {
    why: "The file has the crane at work: its four outrigger plates (4263) swung out on their friction pins (4459) and the four cone feet (3942a) down on the ground, reaching 20 LDU below the track's top. Page 5 step 4 (https://lego.brickinstructions.com/instructions/07000/7817/005.jpg) draws the wagon with the plates folded in under the deck and no feet; step 5 swings them out and adds the feet. Set as step 4: each plate turned 90 degrees about its pin towards the wagon's middle, the feet left out.",
    does: 'run with the outriggers folded in and their feet off, as page 5 step 4 draws the wagon (https://lego.brickinstructions.com/instructions/07000/7817/005.jpg); with the feet down the wagon stands at work',
    asFiled: "With the file's state (the outriggers out, their feet down) the run went 921 of a 6947 LDU lap and stopped where a foot (p77 3942a) met a curve's track piece (p1195 3229bc04), decision 561's check at 37e46440.",
    lines: [
      ['1 7 90 -48 155.5088 0 0 1 0 1 0 -1 0 0 3942a.dat', null],
      ['1 7 -90 -48 155.5088 0 0 1 0 1 0 -1 0 0 3942a.dat', null],
      ['1 7 90 -48 -64.4912 0 0 1 0 1 0 -1 0 0 3942a.dat', null],
      ['1 7 -90 -48 -64.4912 0 0 1 0 1 0 -1 0 0 3942a.dat', null],
      ['1 7 90 -56 125.5088 0 0 1 0 1 0 -1 0 0 4263.dat', '1 7 60 -56 95.5088 1 0 0 0 1 0 0 0 1 4263.dat'],
      ['1 7 -90 -56 125.5088 0 0 1 0 1 0 -1 0 0 4263.dat', '1 7 -60 -56 95.5088 1 0 0 0 1 0 0 0 1 4263.dat'],
      ['1 7 90 -56 -34.4912 0 0 1 0 1 0 -1 0 0 4263.dat', '1 7 60 -56 -4.4912 1 0 0 0 1 0 0 0 1 4263.dat'],
      ['1 7 -90 -56 -34.4912 0 0 1 0 1 0 -1 0 0 4263.dat', '1 7 -60 -56 -4.4912 1 0 0 0 1 0 0 0 1 4263.dat'],
    ],
  },
};
const IN_STATE = new Set(['7817-1']);
// Lines of an OMR file that are wrong, or that Kinebrick changes for its layouts, and what they should be, by set: [why, the line
// as the file has it, the line as it should be].
const ERRATA: Record<string, [string, string, string][]> = {
  '4565-1': [
    [
      "The locomotive's front bogie is placed 8 LDU lower than its motor, though both turn in the same train base: its wheels would stand 10 LDU lower than the motor's",
      '1 0 -120 8 -0.008 0 0 -1 0 1 0 1 0 0 4565 - locomotive - wheels 2.ldr',
      '1 0 -120 0 -0.008 0 0 -1 0 1 0 1 0 0 4565 - locomotive - wheels 2.ldr',
    ],
  ],
  '6399-1': [
    [
      "The two cars stand 3.7 LDU too far from the motor: their bars miss its clips. And the train's three parts are drawn off the track's centre line, 0.6, 0.25 and 1.5 LDU towards the platforms: the last car's floor, 80 LDU wide, would run into station 1's platform, 40 LDU from the centre line. Each is placed on the centre line",
      '1 4 -387 -304 -455 1 0 0 0 1 0 0 0 1 6399 - train A.ldr',
      '1 4 -383.3 -304 -455.556 1 0 0 0 1 0 0 0 1 6399 - train A.ldr',
    ],
    ['', '1 4 253 -304 -455 1 0 0 0 1 0 0 0 1 6399 - train C.ldr', '1 4 249.3 -304 -456.484 1 0 0 0 1 0 0 0 1 6399 - train C.ldr'],
    ['', '1 4 -67 -304 -455 1 0 0 0 1 0 0 0 1 6399 - train B.ldr', '1 4 -67 -304 -455.25 1 0 0 0 1 0 0 0 1 6399 - train B.ldr'],
    [
      "Three of the plates that join one piece of track to the next are placed 2 LDU off the joint they join, so their studs miss the track's: two at the far curve of the lower track, 2 LDU along it, and one at the top of the far ramp, 2 LDU low",
      '1 7 -1746.713 -14.001 -1337.052 0 -1 0 0 0 1 -1 0 0 3710.dat',
      '1 7 -1746.713 -14.001 -1335.052 0 -1 0 0 0 1 -1 0 0 3710.dat',
    ],
    ['', '1 7 -1826.713 -14.001 -1337.046 0 1 0 0 0 -1 -1 0 0 3710.dat', '1 7 -1826.713 -14.001 -1335.046 0 1 0 0 0 -1 -1 0 0 3710.dat'],
    ['', '1 7 1012.009 -256.001 -1934.495 -1 0 0 0 0 1 0 1 0 3710.dat', '1 7 1012.009 -254.001 -1934.495 -1 0 0 0 0 1 0 1 0 3710.dat'],
    [
      "A pillar of station 1, under its platform, stands inside the lower track's curve at its east end, its top 61 LDU from the centre line: a car, 373 LDU between its pivots, cuts 31 LDU inside the centre line on a curve, and its side comes to 71 LDU from it. The pillar is moved a stud further from the track",
      '1 0 240 -192 400 -1 0 0 0 1 0 0 0 -1 3660.dat',
      '1 0 240 -192 380 -1 0 0 0 1 0 0 0 -1 3660.dat',
    ],
    ['', '1 0 240 -168 400 1 0 0 0 1 0 0 0 1 3004.dat', '1 0 240 -168 380 1 0 0 0 1 0 0 0 1 3004.dat'],
    ['', '1 7 240 -144 400 1 0 0 0 1 0 0 0 1 3004.dat', '1 7 240 -144 380 1 0 0 0 1 0 0 0 1 3004.dat'],
    ['', '1 0 240 -120 400 1 0 0 0 1 0 0 0 1 2454.dat', '1 0 240 -120 380 1 0 0 0 1 0 0 0 1 2454.dat'],
  ],
  '6990-1': [
    [
      "The third car's wheel chassis and its axles are placed tipped 5.5 degrees, as on the ramp, but not its connector, which is one with the chassis: placed level under the car, as the first car's are (Kinebrick tips the chassis on the car as it runs)",
      '1 0 0 16.069 121.438 0 0 -1 0.0958458 0.995396 0 0.995396 -0.0958458 0 2686.dat',
      '1 0 0 16 120 0 0 -1 0 1 0 1 0 0 2686.dat',
    ],
    ['', '1 0 0 25.617 95.402 0 0 -1 0.0958458 0.995396 0 0.995396 -0.0958458 0 2688.dat', '1 0 0 28 95 0 0 -1 0 1 0 1 0 0 2688.dat'],
    ['', '1 0 0 30.411 145.173 0 0 -1 0.0958458 0.995396 0 0.995396 -0.0958458 0 2688.dat', '1 0 0 28 145 0 0 -1 0 1 0 1 0 0 2688.dat'],
    [
      "Station 1's two lamps are posed swung in on their swivels, over the track: 72 LDU from its centre line and 81 LDU over the rail heads, they stand in a car's way. Each is swung half a turn on its swivel, out over the platform",
      '1 0 -160 -354 -112 -0.707107 0 0.707107 0 1 0 -0.707107 0 -0.707107 6990 - Station 1 - Lamp.ldr',
      '1 0 -160 -354 -112 0.707107 0 -0.707107 0 1 0 0.707107 0 0.707107 6990 - Station 1 - Lamp.ldr',
    ],
    ['', '1 0 -160 -354 112 0.707107 0 0.707107 0 1 0 -0.707107 0 0.707107 6990 - Station 1 - Lamp.ldr', '1 0 -160 -354 112 -0.707107 0 -0.707107 0 1 0 0.707107 0 -0.707107 6990 - Station 1 - Lamp.ldr'],
  ],
  '6991-1': [
    [
      "The radar's big wheel, at the foot of the lower axle that hangs from its universal joint, stands over the track, below the train's roof and the cabins it carries: a passing train pushes it aside (its rounded foot slides out along the support's channel) and turns it, which turns the antenna. Kinebrick can't push a part by touch, so the lower half is set swung 10 degrees out at the joint, as the train leaves it: the foot 37 LDU out along the channel, the wheel clear of the train. The joint is placed as its pieces, its lower end turned with the axle",
      `1 7 0 0 0 1 0 0 0 1 0 0 0 1 2654a.dat
1 1 0 -8 0 1 0 0 0 1 0 0 0 1 4032a.dat
1 1 0 -16 0 1 0 0 0 1 0 0 0 1 4032a.dat
0 STEP
1 0 0 -96 0 0 0 -1 -1 0 0 0 1 0 3737.dat
0 STEP
1 7 0 -81 0 -1 0 0 0 0 1 0 1 0 6577.dat
1 7 0 -26 0 -1 0 0 0 0 1 0 1 0 3713.dat
1 7 0 -46 0 -1 0 0 0 0 1 0 1 0 3713.dat
1 7 0 -66 0 -1 0 0 0 0 1 0 1 0 3713.dat
0 STEP
1 0 0 -96 0 -1 0 0 0 0 1 0 1 0 3482c02.dat
0 STEP
1 7 0 -216 0 -1 0 0 0 0 1 0 1 0 3712c03.dat
`,
      `1 7 -24.115 -3.282 28.728 0.994 -0.112 0.007 0.112 0.985 -0.133 0.007 0.133 0.991 2654a.dat
1 1 -23.222 -11.16 27.664 0.994 -0.112 0.007 0.112 0.985 -0.133 0.007 0.133 0.991 4032a.dat
1 1 -22.329 -19.038 26.6 0.994 -0.112 0.007 0.112 0.985 -0.133 0.007 0.133 0.991 4032a.dat
1 0 -13.397 -97.823 15.96 0.112 0.007 -0.994 -0.985 -0.133 -0.112 -0.133 0.991 -0.007 3737.dat
1 7 -15.072 -83.051 17.955 -0.994 0.007 -0.112 -0.112 -0.133 0.985 -0.007 0.991 0.133 6577.dat
1 7 -21.212 -28.887 25.27 -0.994 0.007 -0.112 -0.112 -0.133 0.985 -0.007 0.991 0.133 3713.dat
1 7 -18.98 -48.583 22.61 -0.994 0.007 -0.112 -0.112 -0.133 0.985 -0.007 0.991 0.133 3713.dat
1 7 -16.747 -68.279 19.95 -0.994 0.007 -0.112 -0.112 -0.133 0.985 -0.007 0.991 0.133 3713.dat
1 0 -13.397 -97.823 15.96 -0.994 0.007 -0.112 -0.112 -0.133 0.985 -0.007 0.991 0.133 3482c02.dat
1 7 -3.349 -186.456 3.99 -0.994 0.007 -0.112 -0.112 -0.133 0.985 -0.007 0.991 0.133 3712.dat
1 7 0 -246 0 0 -1 0 0 0 -1 1 0 0 3712.dat
1 7 0 -216 0 -1 0 0 0 0 1 0 1 0 3326a.dat
`,
    ],
  ],
  '7839-1': [
    [
      "The depot's loading platform reaches 5 LDU over the freight car's side, as for driving cars onto it: the train can't leave without it being lifted. Moved 8 LDU back from the track",
      '1 16 90 -69 0 -1 0 0 0 1 0 0 0 -1 7839 - depot - loading platform.ldr',
      '1 16 90 -69 8 -1 0 0 0 1 0 0 0 -1 7839 - depot - loading platform.ldr',
    ],
  ],
  '7936-1': [
    [
      "The set's fourth piece of track stands apart, beside the crossing, not joined to the crossing's three: Kinebrick would lay the four out afresh, in a line that runs along the crossing's road, its lowered barriers over the rails. Set end to end with the crossing's three, as one line through the crossing",
      '1 0 320 0 300 1 0 0 0 1 0 0 0 1 7936 - Track.ldr',
      '1 0 0 0 640 1 0 0 0 1 0 0 0 1 7936 - Track.ldr',
    ],
    [
      "And the round tile with a lifting ring on that piece's middle, by which the excavator lifts it, stands up between the rails, in the excavator's way: left out",
      '1 0 0 -8 0 0 0 1 0 1 0 -1 0 0 2376.dat\n',
      "0 // Kinebrick: the round tile with a lifting ring left out\n",
    ],
  ],
  // Not errors, but changes for Kinebrick's layouts.
  'test-1': [
    [
      "The test layout lays the 4563's track out afresh, larger: its speed regulator, where the 4563 has it, would stand across the new oval's straight; moved outside the oval",
      '1 0 270 -128 -1400 1 0 0 0 1 0 0 0 1 2869C02.DAT',
      '1 0 270 -128 -1720 1 0 0 0 1 0 0 0 1 2869C02.DAT',
    ],
  ],
  '10277-1': [
    [
      "The display stand's two bricks between the rails hold the locomotive's middle section up, clipped to it: left out, it stands on its wheels",
      '1 0 0 -56 -1560 1 0 0 0 1 0 0 0 1 3010.dat\n1 0 0 -56 -1360 1 0 0 0 1 0 0 0 1 3010.dat\n',
      '0 // Kinebrick: the display stand\'s two bricks under the middle section left out\n',
    ],
    [
      // Signed by the orchestrator (decision 424), 2026-12-02: "Accepted under decision 424: book page 86 sets each axle into the brick's hole, and page 91's side views show the disc's centre above the wheels' axles; the 32064a's hole is 10 below the brick's top, at y -22, where the file has the axles at -16." The disc is a dummy: nothing drives it (page 91).
      "Each driveline's jackshaft (a notched axle 32062 with its disc 2723 and wedge belt wheel 4185a) is pushed into the axle hole in the middle of the bogie's side (book page 86, step 122: https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6328112.pdf#page=86), its disc's centre above the wheels' axles (page 91: https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6328112.pdf#page=91). The file places the six parts at y -16, 6 LDU below the holes of the Technic bricks 32064a (10 below the bricks' top, at y -22), so they ride loose. Moved 6 LDU up into the holes, in the Front Driveline submodel the locomotive places twice",
      '1 0 -20 -16 -40 0 0 -1 0 1 0 1 0 0 32062.dat\n1 0 -20 -16 40 0 0 -1 0 1 0 1 0 0 32062.dat\n1 0 -20 -16 -45 -1 0 0 0 1 0 0 0 -1 4185a.dat\n1 0 -20 -16 45 -1 0 0 0 1 0 0 0 -1 4185a.dat\n1 0 -20 -16 -50 -1 0 0 0 0 -1 0 -1 0 2723.dat\n1 0 -20 -16 60 -1 0 0 0 0 -1 0 -1 0 2723.dat\n',
      '1 0 -20 -22 -40 0 0 -1 0 1 0 1 0 0 32062.dat\n1 0 -20 -22 40 0 0 -1 0 1 0 1 0 0 32062.dat\n1 0 -20 -22 -45 -1 0 0 0 1 0 0 0 -1 4185a.dat\n1 0 -20 -22 45 -1 0 0 0 1 0 0 0 -1 4185a.dat\n1 0 -20 -22 -50 -1 0 0 0 0 -1 0 -1 0 2723.dat\n1 0 -20 -22 60 -1 0 0 0 0 -1 0 -1 0 2723.dat\n',
    ],
  ],
};
const OUT_DIR = join('models', 'trains');
const SETS_DIR = join('data', 'trains');
// A train whose wheelsets are all within this distance (LDU) of the track is on it already: a
// file may place a train on a curve 2 studs off, its rotations rounded.
const NEAR = 60;
// Cars on the track whose ends are less than this far apart (LDU) are of one train, which is
// closed up, magnet to magnet; and how far apart two magnets' middles are when their faces meet.
const TRAIN_GAP = 200;
const COUPLE = 16;
// Magnets this far apart (LDU, between their middles) couple as they are (see magnetCouplings in
// src/mechanism.ts, whose reach is between their faces).
const REACH = 40;
// A figure this close (LDU) to a car's part, as built, rides in or on it.
const RIDING = 40;
// The gap left between trains set on at the start of the track, and before the first (LDU).
const GAP = 80;

// The fields of a CSV line. Fields may be quoted, with commas inside.
function csvFields(line: string): string[] {
  return [...line.matchAll(/("([^"]*(?:""[^"]*)*)"|[^,]*)(,|$)/g)].slice(0, -1).map((m) => (m[2] !== undefined ? m[2].replaceAll('""', '"') : m[1]));
}

// A number as a model file writes it: no more than 6 decimals, no trailing zeros.
const num = (x: number) => {
  const s = (Math.abs(x) < 5e-7 ? 0 : x).toFixed(6).replace(/\.?0+$/, '');
  return s === '-0' ? '0' : s;
};

// A part line placed afresh: its colour and name as they were, at `m` (part -> model).
function partLine(tokens: string[], m: Matrix4): string {
  const e = m.elements; // column by column
  const values = [e[12], e[13], e[14], e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]];
  return ['1', tokens[1], ...values.map(num), ...tokens.slice(14)].join(' ');
}

// A part line's placement (part -> model).
function lineMatrix(tokens: string[]): Matrix4 {
  const [x, y, z, a, b, c, d, e, f, g, h, i] = tokens.slice(2, 14).map(Number);
  return new Matrix4().set(a, b, c, x, d, e, f, y, g, h, i, z, 0, 0, 0, 1);
}

// A turn about the upright by `angle` (a heading: x turns towards -z), then a shift.
function levelMove(angle: number, shift: Vector3): Matrix4 {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return new Matrix4().set(c, 0, s, shift.x, 0, 1, 0, shift.y, -s, 0, c, shift.z, 0, 0, 0, 1);
}
const heading = (v: Vector3) => Math.atan2(-v.z, v.x);

// The file's lines, and where its main model's lines are (from its first FILE line, if it has
// one, to the next).
function mainRange(lines: string[]): [number, number] {
  const files = lines.flatMap((l, i) => (/^\s*0\s+FILE\s/i.test(l) ? [i] : []));
  if (files.length === 0) return [0, lines.length];
  return [files[0], files[1] ?? lines.length];
}

// How the scripts read a set's parts from the OMR (see readParts in load-model.ts).
const primitives = new Set<string>(JSON.parse(readFileSync('packed/primitives.json', 'utf-8')));
const pieceLines: Record<string, string[]> = JSON.parse(readFileSync('packed/pieces.json', 'utf-8'));
// A part read as its pieces: the library's (packed/pieces.json), or a copy the model file brings
// that is read so by its role (the 12V motor's, see splitMotors12V).
const piecesIn = (text: string) => {
  const embedded = embeddedParts(text);
  return (n: string): string[] | null => {
    if (pieceLines[n]) return pieceLines[n];
    const role = embedded.has(n) ? piecesRole(n, ROLES, embedded) : undefined;
    return role ? piecesLines(role, embedded.get(n)!) : null;
  };
};
const readText = (text: string) => parseModel(text, (n) => drawnDirectly(n, primitives), piecesIn(text)).parts;
// The same, with only the first of a part's pieces numbered after the model's other parts or last
// (PIECES_AFTER, PIECES_LAST): the parts in their own places, numbered in the order of their lines.
const inPlaceIn = (text: string) => {
  const piecesOf = piecesIn(text);
  return (n: string) => {
    const own = piecesOf(n);
    if (!own || !own.some((l) => [PIECES_AFTER, PIECES_LAST].includes(l.trim()))) return own;
    return own.filter((l) => /^\s*1\s/.test(l)).slice(0, 1);
  };
};

// For each part the model places (in the order parseModel gives them), the line of the main
// model it comes from: its own, or the submodel's that places it. A part read as its pieces
// numbered after the model's other parts (PIECES_AFTER, the winch 73037's) or last (PIECES_LAST)
// has only its first piece in its own place; the rest come after every other part of the main
// model (before its added lines, ADDED) or at the very end, and map to the line of the part they
// are pieces of (decision 607).
function lineOfEachPart(lines: string[]): number[] {
  const [start, end] = mainRange(lines);
  const piecesOf = piecesIn(lines.join('\n'));
  // A part's pieces as they'd be read in place: only the first of those numbered after or last.
  const inPlace = inPlaceIn(lines.join('\n'));
  const lastOnes = (n: string) => (piecesOf(n)?.some((l) => l.trim() === PIECES_LAST) ? piecesOf(n) : inPlace(n));
  const of: number[] = [];
  const after: number[] = [];
  const last: number[] = [];
  for (let i = start; i < end; i++) {
    if (lines[i].trim() === ADDED) of.push(...after.splice(0));
    if (!/^\s*1\s/.test(lines[i])) continue;
    const alone = [...lines.slice(0, start), ...(start < end && /FILE/i.test(lines[start]) ? [lines[start]] : []), lines[i], ...lines.slice(end)].join('\n');
    const all = readText(alone).length;
    const own = parseModel(alone, (n) => drawnDirectly(n, primitives), inPlace).parts.length;
    const withLast = parseModel(alone, (n) => drawnDirectly(n, primitives), lastOnes).parts.length;
    for (let k = 0; k < own; k++) of.push(i);
    for (let k = own; k < all - (withLast - own); k++) after.push(i);
    for (let k = 0; k < withLast - own; k++) last.push(i);
  }
  return [...of, ...after, ...last];
}

// The model's mechanism, read as the scripts read an OMR set.
async function mechanismOf(text: string) {
  const file = join(tmpdir(), `kinebrick-train-${process.pid}.mpd`);
  writeFileSync(file, text);
  try {
    return await loadModel(file, true);
  } finally {
    rmSync(file);
  }
}

// ---------------------------------------------------------------------------
// Laying the track out

// The set's track pieces laid out afresh (see layOutTrack in src/track.ts), as model lines.
function layOut(pieces: { name: string; color: string }[]): string[] {
  return layOutTrack(pieces.map((p) => p.name)).map((m, i) => partLine(['1', pieces[i].color, ...new Array(12).fill('0'), pieces[i].name], m));
}

// ---------------------------------------------------------------------------
// Setting the trains on the track

// `generated`: the track is an oval laid for a set sold without it (see ovalFor). Then no car
// stands on the track as the file places it, wherever the oval passes by it: every car is set on
// it as a car beside the track is. And a main line moves with the car that has the most of its
// parts, if any has: a car's body the file doesn't join to its wheels (the 7810's engine) leaves
// that car short of half its line's parts, and there's no scenery on the line to hold it back.
async function setTrainsOnTrack(text: string, generated = false, before?: string): Promise<{ text: string; trains: number; moved: number }> {
  const lines = text.split(/\r?\n/);
  const original = [...lines];
  const { parts, mech } = await mechanismOf(text);
  const track = mech.track;
  const riders = mech.riders ?? [];
  if (!track || riders.length === 0) return { text, trains: 0, moved: 0 };
  const lineOf = lineOfEachPart(lines);
  if (lineOf.length !== parts.length) throw new Error(`read ${lineOf.length} parts line by line, but ${parts.length} in all`);
  // Cars: what's joined together, the track, the magnets' couplings and figures aside (a figure
  // stands on a platform or rides in a car: it joins neither to the other).
  const lead = parts.map((_, i) => i);
  const find = (i: number): number => (lead[i] === i ? i : (lead[i] = find(lead[i])));
  const coupled: [number, number][] = [];
  for (const c of mech.connections) {
    if (['rail', 'figure'].includes(mech.roles[c.male]) || ['rail', 'figure'].includes(mech.roles[c.female])) continue;
    if (mech.roles[c.male] === 'magnet' && mech.roles[c.female] === 'magnet') coupled.push([c.male, c.female]);
    else lead[find(c.male)] = find(c.female);
  }
  // A body's car: that of its first part that is neither track nor a figure, which the cars leave
  // out (a figure in a cab rides in the cab's body, and may be its first part: the 7740's loco was
  // read as the driver's own car, its bogies' pivots as joining two cars, decision 608).
  const ownPart = (m: typeof mech, body: number) => m.bodies[body].parts.find((i) => !['rail', 'figure'].includes(m.roles[i])) ?? m.bodies[body].parts[0];
  const carOf = (body: number) => find(ownPart(mech, body));
  // Each rider's running radius: how far its wheels reach below the axle.
  const radius = (r: (typeof riders)[number]) => mech.treads.find((t) => t.body === r.body)?.radius ?? 22;
  const identity = new Matrix4();
  const run = trackRun(track);
  let key = -1;
  // How far along the run a point is nearest, or null if that's off the run (a siding).
  const along = (p: Vector3) => {
    track.near(p, identity, key);
    const place = track.placeOf(key--)!;
    const e = run.entries.find((x) => x.line === place.line);
    return e ? e.from + (e.dir > 0 ? place.s : track.lines[place.line].length - place.s) : null;
  };
  // The point at a distance along the run, and which way the run goes there.
  const at = (g: number) => {
    if (run.loop) g = ((g % run.length) + run.length) % run.length;
    else g = Math.max(run.start, Math.min(run.length, g));
    const e = run.entries.find((x) => g >= x.from - 1e-6 && g <= x.from + track.lines[x.line].length + 1e-6) ?? run.entries[0];
    const length = track.lines[e.line].length;
    const { point, t } = track.pointAt(e.line, e.dir > 0 ? g - e.from : length - (g - e.from));
    return { point, t: t.multiplyScalar(e.dir) };
  };
  // Each car with wheelsets: its wheelsets' middles and its magnets', where along the run its
  // middle is (null if it's off the track), which way along it it points, and where its ends are
  // and each wheelset is, measured along it from its middle.
  const magnets = mech.roles.flatMap((r, i) => (r === 'magnet' ? [i] : []));
  const partAt = (i: number) => new Vector3().setFromMatrixPosition(parts[i].matrix);
  // A magnet's car: the one it's joined to, or if it's joined to none (a file may place it, or
  // its coupling, a little off where it hangs), the car with a part nearest its coupling's pin
  // (or, with no coupling, nearest the magnet).
  const carParts = parts.flatMap((_, i) => (riders.some((r) => carOf(r.body) === find(i)) ? [i] : []));
  const magnetCar = (m: number) => {
    const group = find(m);
    if (riders.some((r) => carOf(r.body) === group)) return group;
    const pin = mech.roles.findIndex((r, i) => r === 'coupling' && find(i) === group);
    const from = partAt(pin >= 0 ? pin : m);
    const near = carParts.reduce((best, i) => (partAt(i).distanceTo(from) < partAt(best).distanceTo(from) ? i : best), carParts[0]);
    return find(near);
  };
  const row = riders[riders.length - 1].center.clone().sub(riders[0].center).setY(0).normalize();
  const cars = [...new Set(riders.map((r) => carOf(r.body)))].map((car) => {
    const mine = riders.filter((r) => carOf(r.body) === car);
    const centers = mine.map((r) => r.center.clone());
    const mean = centers.reduce((sum, c) => sum.add(c), new Vector3()).multiplyScalar(1 / centers.length);
    let u = new Vector3().crossVectors(new Vector3(0, -1, 0), mine[0].axis).normalize();
    let far = 0;
    for (const a of centers) for (const b of centers) if (a.distanceTo(b) > far) [far, u] = [a.distanceTo(b), b.clone().sub(a).setY(0).normalize()];
    const on = !generated && mine.every((r) => Math.abs(track.near(r.center, identity, key--)?.offset ?? Infinity) < NEAR);
    const g = on ? along(mean) : null;
    // Pointing the way the run goes; off the track, the way the cars stand in a row (from the
    // first car's wheelsets to the last's, as the file lists them).
    if (g !== null && u.dot(at(g).t) < 0) u.negate();
    if (g === null && u.dot(row) < 0) u.negate();
    // (Its ends: its wheelsets, its magnets, and every part of it (decision 563): a car with no
    // magnets reaches past its wheelsets, as the 10233's, whose cars were closed up wheelset to
    // wheelset and set 130 LDU into each other.)
    const ends = [...centers, ...magnets.filter((m) => magnetCar(m) === car).map(partAt), ...parts.flatMap((_, i) => (find(i) === car ? [partAt(i)] : []))].map((p) => p.clone().sub(mean).dot(u));
    return { car, mine, centers, mean, u, g, front: Math.min(...ends), rear: Math.max(...ends), wheels: centers.map((c) => c.clone().sub(mean).dot(u)) };
  });
  // The trains: the cars on the track in order along it, a car joining the one before it if
  // their ends are less than TRAIN_GAP apart; and the cars off the track, in the order they stand
  // in, as one more.
  const onTrack = cars.filter((c) => c.g !== null).sort((a, b) => a.g! - b.g!);
  const trains: (typeof cars)[] = [];
  for (const c of onTrack) {
    const last = trains[trains.length - 1]?.at(-1);
    if (last && c.g! + c.front - (last.g! + last.rear) < TRAIN_GAP) trains[trains.length - 1].push(c);
    else trains.push([c]);
  }
  // On a loop, a train may stand across where the run starts: its two parts are one.
  if (run.loop && trains.length > 1) {
    const [first, last] = [trains[0], trains[trains.length - 1]];
    const end = last[last.length - 1];
    if (first[0].g! + first[0].front + run.length - (end.g! + end.rear) < TRAIN_GAP) {
      for (const c of first) c.g! += run.length;
      last.push(...trains.shift()!);
    }
  }
  const off = cars.filter((c) => c.g === null);
  if (off.length) trains.push(off.sort((a, b) => a.mean.dot(row) - b.mean.dot(row)));
  // Each train laid along the track from where its first car's front end is (or, off the track,
  // after the trains on it), car after car, magnet to magnet: two cars coupled as built keep
  // the gap they have; the rest close up.
  const moves = new Map<number, Matrix4>(); // by car
  let free = onTrack.length ? Math.max(...onTrack.map((c) => c.g! + c.rear)) + GAP : (run.loop ? 0 : run.start) + GAP;
  const coupledAsBuilt = (c: (typeof cars)[number], next: (typeof cars)[number]) => coupled.some(([a, b]) => [find(a), find(b)].includes(c.car) && [find(a), find(b)].includes(next.car));
  // Where along the run, from `from` on, a stretch this long has the fewest other parts on it
  // (a figure or a platform standing on the track), for a train set on from beside it.
  const others = parts.flatMap((p, i) => (mech.roles[i] !== 'rail' && !SLEEPERS.test(p.name) && !carParts.includes(i) && magnets.every((m) => find(m) !== find(i)) ? [new Vector3().setFromMatrixPosition(p.matrix)] : []));
  const clearStretch = (from: number, length: number) => {
    const end = run.loop ? from + run.length : run.length - length;
    let best = { g: from, count: Infinity };
    for (let g = from; g <= Math.max(from, end); g += 40) {
      let count = 0;
      for (let d = 0; d <= length; d += 40) {
        const p = at(g + d).point;
        count += others.filter((o) => Math.hypot(o.x - p.x, o.z - p.z) < 80).length;
      }
      if (count < best.count) best = { g, count };
    }
    return best.g;
  };
  // Chains of pivots (decisions 563, 576): a car's bodies joined to each other by revolute joints
  // about the upright that bear on wheelsets (a bogie plate's pin in a train base's hole, one side
  // carrying wheelsets of its own or on axles turning in it), the bodies at its ends that carry none
  // left out (a coupling's holder swivelling on a bogie). Where they make one chain whose ends carry
  // wheelsets, with a body between them (a car on two bogies; an articulated train, whose cars
  // share a pivot or a wheeled section between them), the car is set by them: every pivot on the
  // track's centre line, each the chord's length from the one before as they are apart; each body
  // between two pivots set by them; each end turned about its pivot to the track's heading there.
  // Each body's move is written into the lines that place its parts (see the end). A car whose
  // pivots make no such chain, or whose lines can't be written so, is set as a whole on its
  // wheelsets' places, as before, and listed.
  // The chains are read from the train as the file builds it, before the track is laid out afresh
  // under it (`before`: the file with that track set far below the trains, decisions 591 and 593): read with the new
  // track lying through it, the 4551's front bogie was held on its frame with the track. Its parts
  // are the laid file's first ones, in one order (the track's lines go after the rest); where they
  // aren't, the laid file's own reading is used, as before.
  const beforeRead = before ? await mechanismOf(before) : null;
  const cm = beforeRead && beforeRead.parts.length <= parts.length && beforeRead.parts.every((p, i) => parts[i].name === p.name) ? beforeRead.mech : mech;
  const cmLead = parts.map((_, i) => i);
  const cmFind = (i: number): number => (cmLead[i] === i ? i : (cmLead[i] = cmFind(cmLead[i])));
  for (const c of cm.connections) {
    if (['rail', 'figure'].includes(cm.roles[c.male]) || ['rail', 'figure'].includes(cm.roles[c.female])) continue;
    if (cm.roles[c.male] === 'magnet' && cm.roles[c.female] === 'magnet') continue;
    cmLead[cmFind(c.male)] = cmFind(c.female);
  }
  const cmCar = (b: number) => cmFind(ownPart(cm, b));
  const cmRiders = riders.map((r) => ({ ...r, body: cm.bodyOf[mech.bodies[r.body].parts[0]] }));
  const up = new Vector3(0, -1, 0);
  const upright = (j: (typeof cm.joints)[number]) => j.kind === 'revolute' && new Vector3().crossVectors(j.to.clone().sub(j.from).normalize(), up).length() < ANGLE_TOLERANCE;
  const level = (j: (typeof cm.joints)[number]) => j.kind === 'revolute' && !upright(j);
  const axlesOf = (b: number) => new Set([b, ...cm.joints.flatMap((k) => (level(k) && (k.bodyA === b || k.bodyB === b) ? [k.bodyA === b ? k.bodyB : k.bodyA] : []))]);
  const wheelsetsOn = (b: number) => cmRiders.filter((r) => axlesOf(b).has(r.body));
  type Chain = { nodes: number[]; pivots: Vector3[] }; // pivots[k] joins nodes[k] and nodes[k + 1]
  const chainOf = (car: number): Chain | 'none' | 'not a chain' => {
    // (Not a coupling's swivel: its holder turning on a bogie, between two cars, as the 7745's.)
    const couplers = parts.flatMap((p, i) => (['coupling', 'magnet'].includes(mech.roles[i]) ? [new Vector3().setFromMatrixPosition(p.matrix)] : []));
    let edges = cm.joints.filter((j) => upright(j) && cmCar(j.bodyA) === car && cmCar(j.bodyB) === car && (wheelsetsOn(j.bodyA).length > 0 || wheelsetsOn(j.bodyB).length > 0) && !axlesOf(j.bodyA).has(j.bodyB) && !couplers.some((p) => p.distanceTo(j.from) < REACH));
    const degrees = () => {
      const n = new Map<number, number>();
      for (const j of edges) for (const b of [j.bodyA, j.bodyB]) n.set(b, (n.get(b) ?? 0) + 1);
      return n;
    };
    for (;;) {
      const ends = [...degrees()].filter(([b, n]) => n === 1 && wheelsetsOn(b).length === 0).map(([b]) => b);
      if (!ends.length) break;
      edges = edges.filter((j) => !ends.includes(j.bodyA) && !ends.includes(j.bodyB));
    }
    if (!edges.length) return 'none';
    const n = degrees();
    const ends = [...n].filter(([, k]) => k === 1).map(([b]) => b);
    if ([...n.values()].some((k) => k > 2) || ends.length !== 2 || n.size < 3) return 'not a chain';
    // (Nor where an end is the car's largest body, its main body: a pivot the reading left out
    // holds that end on it, as the 4551's front bogie and bonnet were held on its body as the
    // builder read it, and the chain is only part of the car.)
    const largest = cm.bodies.reduce((best, body, b) => (cmCar(b) === car && body.parts.length > (best < 0 ? -1 : cm.bodies[best].parts.length) ? b : best), -1);
    if (ends.includes(largest)) return 'not a chain';
    const nodes = [ends[0]];
    const pivots: Vector3[] = [];
    let left = [...edges];
    while (left.length) {
      const last = nodes[nodes.length - 1];
      const j = left.find((k) => k.bodyA === last || k.bodyB === last);
      if (!j) return 'not a chain';
      left = left.filter((k) => k !== j);
      nodes.push(j.bodyA === last ? j.bodyB : j.bodyA);
      pivots.push(j.from.clone());
    }
    return { nodes, pivots };
  };
  // A heading's turn, the shorter way, mod a half turn (a bogie runs either way).
  const halfTurn = (a: number) => a - Math.PI * Math.round(a / Math.PI);
  const flat = (v: Vector3) => v.clone().setY(0);
  // Each part's move, for the cars set by their chains; and the cars not set so.
  const partMove = new Map<number, Matrix4>();
  const unplaced: string[] = [];
  // A kept car's lift, one move for each lift (to a tenth of an LDU), so that a submodel holding
  // several cars lifted alike moves as one.
  const lifts = new Map<number, Matrix4>();
  const lifted = (dy: number) => {
    const key = Math.round(dy * 10);
    if (!lifts.has(key)) lifts.set(key, new Matrix4().makeTranslation(0, key / 10, 0));
    return lifts.get(key)!;
  };
  for (const train of trains) {
    // A train on the track whose cars' magnets all come within reach of each other keeps its
    // place: each car only raised or lowered, its wheels to the rail heads (the viewer sets it on
    // the line and couples it, see setOnRails).
    const kept = train[0].g !== null && train.every((c, k) => k === 0 || c.g! + c.front - (train[k - 1].g! + train[k - 1].rear) < REACH);
    let cursor = train[0].g !== null ? train[0].g! + train[0].front : clearStretch(free, train.reduce((n, c) => n + c.rear - c.front + COUPLE, 0));
    // A car set on the run with its middle at `middle`: turned and moved as a whole to put its
    // wheelsets on their places, or set by its chain of pivots (each part's move).
    // (Placed again, it forgets its last place: its parts' moves and its note in `unplaced`.)
    const placeCar = (c: (typeof train)[number], middle: number) => {
      const first = `p${mech.bodies[c.mine[0].body].parts[0]} (`;
      for (let n = unplaced.length - 1; n >= 0; n--) if (unplaced[n].startsWith(first)) unplaced.splice(n, 1);
      parts.forEach((_, i) => {
        if (find(i) === c.car) partMove.delete(i);
      });
      const targets = kept ? c.mine.map((r, i) => c.centers[i].clone().setY((track.under(c.centers[i], identity)?.y ?? track.head()) - radius(r))) : c.wheels.map((w, i) => at(middle + w).point.addScaledVector(new Vector3(0, 1, 0), -radius(c.mine[i])));
      // Turned about the upright and moved, as one, to put its wheelsets on their places.
      const ct = targets.reduce((sum, t) => sum.add(t), new Vector3()).multiplyScalar(1 / targets.length);
      let angle: number;
      if (targets.length > 1) {
        let [cross, dot] = [0, 0];
        c.centers.forEach((src, i) => {
          const [a, b] = [src.clone().sub(c.mean), targets[i].clone().sub(ct)];
          cross += a.z * b.x - a.x * b.z;
          dot += a.x * b.x + a.z * b.z;
        });
        angle = Math.atan2(cross, dot);
      } else angle = heading(at(middle).t) - heading(c.u);
      const turned = c.mean.clone().applyMatrix4(levelMove(angle, new Vector3()));
      moves.set(c.car, kept ? lifted(ct.y - c.centers.reduce((sum, p) => sum + p.y, 0) / c.centers.length) : levelMove(angle, ct.clone().sub(turned)));
      // A car on a chain of pivots: set by them (see chainOf), coupled as built or not: a car
      // coupled as built to the one before it is then moved along the run until their magnets
      // stand as far apart as built (see below; decision 599).
      const cCar = cmCar(cm.bodyOf[mech.bodies[c.mine[0].body].parts[0]]);
      const chain = kept ? 'none' : chainOf(cCar);
      if (chain === 'not a chain') unplaced.push(`p${mech.bodies[c.mine[0].body].parts[0]} (its pivots make no chain)`);
      if (typeof chain === 'object') {
        let { nodes, pivots } = chain;
        const along = (p: Vector3) => p.clone().sub(c.mean).dot(c.u);
        if (along(pivots[0]) > along(pivots[pivots.length - 1])) [nodes, pivots] = [[...nodes].reverse(), [...pivots].reverse()];
        // Each pivot's place along the run: the first where the car would put it, each next one the
        // chord's length on; then all shifted alike so that the chain's middle is the car's.
        const g = [middle + along(pivots[0])];
        for (let k = 1; k < pivots.length; k++) {
          const apart = flat(pivots[k]).distanceTo(flat(pivots[k - 1]));
          let gk = g[k - 1] + apart;
          for (let n = 0; n < 8; n++) gk += apart - flat(at(gk).point).distanceTo(flat(at(g[k - 1]).point));
          g.push(gk);
        }
        const drift = (g[g.length - 1] - (middle + along(pivots[pivots.length - 1]))) / 2;
        const places = g.map((x) => x - drift);
        // (Not past a line's end, where every place would be the end's.)
        if (!run.loop && places.some((x) => x < run.start || x > run.length)) {
          unplaced.push(`p${mech.bodies[c.mine[0].body].parts[0]} (its pivots run off the track's end)`);
          return;
        }
        const targets = places.map((x) => at(x).point);
        // (Its wheels to the rail heads, as a car set on its wheelsets is.)
        const height = targets.reduce((sum, p) => sum + p.y, 0) / targets.length;
        const lift = c.mine.reduce((sum, r, i) => sum + (height - radius(r)) - c.centers[i].y, 0) / c.mine.length;
        const nodeMove = new Map<number, Matrix4>();
        for (let k = 1; k < nodes.length - 1; k++) {
          const [p, q, a, b] = [pivots[k - 1], pivots[k], targets[k - 1], targets[k]];
          const turn = heading(b.clone().sub(a)) - heading(q.clone().sub(p));
          const mid = p.clone().add(q).multiplyScalar(0.5);
          const goal = a.clone().add(b).multiplyScalar(0.5);
          nodeMove.set(nodes[k], levelMove(turn, flat(goal).sub(flat(mid.applyMatrix4(levelMove(turn, new Vector3())))).setY(lift)));
        }
        for (const [k, next, pk] of [[0, 1, 0], [nodes.length - 1, nodes.length - 2, pivots.length - 1]]) {
          const base = nodeMove.get(nodes[next])!;
          const pivot = pivots[pk].clone().applyMatrix4(base);
          // Its wheelsets' middle: where it stands off the pivot (a bonnet carrying one axle well
          // ahead of the pivot it turns on, as the 4551's: decision 577), it goes on the centre line
          // too, the chord's length on from the pivot; where it stands on it (a bogie), the end is
          // turned to the track's heading there.
          const own = wheelsetsOn(nodes[k]);
          const middleOf = own.reduce((sum, r) => sum.add(r.center), new Vector3()).multiplyScalar(1 / own.length);
          const off = flat(middleOf).distanceTo(flat(pivots[pk]));
          let by: number;
          if (off > ALIGN_TOLERANCE) {
            const sign = Math.sign(along(middleOf) - along(pivots[pk])) || (k === 0 ? -1 : 1);
            let gm = places[pk] + sign * off;
            for (let n = 0; n < 8; n++) gm += sign * (off - flat(at(gm).point).distanceTo(flat(at(places[pk]).point)));
            if (!run.loop && (gm < run.start || gm > run.length)) {
              unplaced.push(`p${mech.bodies[c.mine[0].body].parts[0]} (an end's wheelsets run off the track's end)`);
              return;
            }
            by = heading(at(gm).point.sub(pivot)) - heading(middleOf.clone().applyMatrix4(base).sub(pivot));
          } else {
            const way = new Vector3().crossVectors(up, own[0].axis).transformDirection(base);
            by = halfTurn(heading(at(places[pk]).t) - heading(way));
          }
          const about = new Matrix4().makeTranslation(pivot.x, 0, pivot.z).multiply(levelMove(by, new Vector3())).multiply(new Matrix4().makeTranslation(-pivot.x, 0, -pivot.z));
          nodeMove.set(nodes[k], about.multiply(base));
        }
        // Every other body of the car with the chain's body it is joined to (a coupling's holder
        // with its bogie, a figure with its seat).
        const bodyMove = new Map(nodeMove);
        for (let grew = true; grew; ) {
          grew = false;
          for (const j of cm.joints) {
            for (const [a, b] of [[j.bodyA, j.bodyB], [j.bodyB, j.bodyA]]) {
              if (bodyMove.has(a) && !bodyMove.has(b) && cmCar(b) === cCar) {
                bodyMove.set(b, bodyMove.get(a)!);
                grew = true;
              }
            }
          }
        }
        const mine = parts.flatMap((_, i) => (find(i) === c.car ? [i] : []));
        if (mine.every((i) => bodyMove.has(cm.bodyOf[i]))) for (const i of mine) partMove.set(i, bodyMove.get(cm.bodyOf[i])!);
        else unplaced.push(`p${mech.bodies[c.mine[0].body].parts[0]} (a body of it is joined to none of its chain)`);
      }
    };
    // Where a part of a placed car now stands: its own move (a car set by its chain), or its car's.
    const placedAt = (i: number) => partAt(i).applyMatrix4(partMove.get(i) ?? moves.get(find(i)) ?? identity);
    train.forEach((c, k) => {
      let middle = cursor - c.front;
      const next = train[k + 1];
      const coupledToNext = next && coupledAsBuilt(c, next);
      // The gap to the next car's front end: as built, if they're coupled (measured between their
      // middles), else magnet to magnet.
      cursor = middle + c.rear + (coupledToNext ? Math.abs(next.mean.clone().sub(c.mean).dot(c.u)) - c.rear + next.front : COUPLE);
      placeCar(c, middle);
      // Coupled as built to the car before it: the two magnets kept as far apart as built (their
      // places across the run, level), the car moved back or on along the run by what differs. A
      // chain's places, or a curve, change the gap a little, and two magnets drawn into each other
      // read their cars as one (the 7745's fall of 4 December).
      const pair = k > 0 ? coupled.find(([a, b]) => [find(a), find(b)].includes(train[k - 1].car) && [find(a), find(b)].includes(c.car)) : undefined;
      if (pair) {
        const built = flat(partAt(pair[0])).distanceTo(flat(partAt(pair[1])));
        for (let n = 0; n < 8; n++) {
          const off = flat(placedAt(pair[0])).distanceTo(flat(placedAt(pair[1]))) - built;
          if (Math.abs(off) < ALIGN_TOLERANCE) break;
          middle -= off;
          cursor -= off;
          placeCar(c, middle);
        }
      }
    });
    free = Math.max(free, cursor + GAP);
  }
  // Every main line whose parts are mostly in a car that moves, moved with it.
  const votes = new Map<number, Map<number, number>>();
  parts.forEach((_, i) => {
    const car = find(i);
    if (!moves.has(car)) return;
    const v = votes.get(lineOf[i]) ?? new Map<number, number>();
    v.set(car, (v.get(car) ?? 0) + 1);
    votes.set(lineOf[i], v);
  });
  // A figure's line moves with the car it stood in or on: the one with a part nearest it, within
  // RIDING. On an oval laid for a set sold without track (`generated`), so does every line not
  // moved yet but the track's, however far it stands: there is no scenery to leave behind, and a
  // figure the file places part by part, some of them figures and some not (the 10002's: its torso
  // and arms aren't), would otherwise come apart.
  const carPartsAt = parts.flatMap((p, i) => (moves.has(find(i)) && mech.roles[i] !== 'figure' ? [{ car: find(i), at: new Vector3().setFromMatrixPosition(p.matrix) }] : []));
  parts.forEach((p, i) => {
    if ((mech.roles[i] !== 'figure' && !generated) || votes.has(lineOf[i])) return;
    if (generated && (mech.roles[i] === 'rail' || SLEEPERS.test(p.name))) return;
    const at = new Vector3().setFromMatrixPosition(p.matrix);
    const near = carPartsAt.reduce((best, c) => (c.at.distanceTo(at) < (best?.at.distanceTo(at) ?? Infinity) ? c : best), null as (typeof carPartsAt)[number] | null);
    if (!near || (!generated && near.at.distanceTo(at) > RIDING)) return;
    const lineParts = lineOf.filter((l) => l === lineOf[i]).length;
    votes.set(lineOf[i], new Map([[near.car, lineParts]]));
  });
  // The parts on each line, those joined to nothing aside (they don't hold a line back: a
  // road-rail vehicle's loose road wheels).
  const partsOnLine = new Map<number, number>();
  lineOf.forEach((l, i) => {
    if (!mech.loose.includes(i)) partsOnLine.set(l, (partsOnLine.get(l) ?? 0) + 1);
  });
  let moved = 0;
  for (const [line, v] of votes) {
    // Cars that move alike count together (a kept train's, all lifted as one).
    const byMove = new Map<Matrix4, number>();
    for (const [car, n] of v) byMove.set(moves.get(car)!, (byMove.get(moves.get(car)!) ?? 0) + n);
    const [move, n] = [...byMove].sort((a, b) => b[1] - a[1])[0];
    if (!generated && n * 2 < (partsOnLine.get(line) ?? 0)) continue;
    const tokens = lines[line].trim().split(/\s+/);
    const placed = move.clone().multiply(lineMatrix(tokens));
    lines[line] = partLine(tokens, placed);
    moved++;
  }
  // The cars set by their chains, written: each line that places parts of them gets the move its
  // parts share, relative to the move its block already has from the lines above it; a line whose
  // parts move differently (a car's submodel holding its bogies) gets its most parts' move, and the
  // lines of the submodel it places are written in turn. That submodel must be placed once: a copy
  // for each placement is not made (decision 576), and such a car stays set as a whole.
  const chainLines = writeChains(original, lineOf, partMove, (cars) => unplaced.push(...cars.map((p) => `p${p} (a submodel of it is placed more than once)`)), (i) => find(i));
  for (const [line, text] of chainLines) lines[line] = text;
  if (unplaced.length) console.log(`  cars set as a whole, not by their pivots: ${unplaced.join(', ')}`);
  return { text: lines.join('\n'), trains: trains.length, moved: moved + chainLines.size };
}

// The lines that set the parts of the cars set by their chains (see setTrainsOnTrack): `lines`, the
// file as read; `lineOf`, each part's line of the main model; `partMove`, each such part's move.
// Where a car's lines can't be written so, it's left out (its parts keep the move its votes gave
// them) and `refused` is told the car's first part.
function writeChains(lines: string[], lineOf: number[], partMove: Map<number, Matrix4>, refused: (cars: number[]) => void, carOf: (part: number) => number): Map<number, string> {
  const out = new Map<number, string>();
  if (!partMove.size) return out;
  const fileOf: string[] = [];
  let file = '';
  let files = 0;
  for (const line of lines) {
    const m = /^\s*0\s+FILE\s+(.*\S)\s*$/i.exec(line);
    if (m) file = files++ === 0 ? '' : m[1].toLowerCase();
    fileOf.push(file);
  }
  const tokensOf = (i: number) => lines[i].trim().split(/\s+/);
  const nameOf = (i: number) => tokensOf(i).slice(14).join(' ');
  const blocks = new Map<string, number[]>();
  lines.forEach((l, i) => /^\s*1\s/.test(l) && blocks.set(fileOf[i], [...(blocks.get(fileOf[i]) ?? []), i]));
  const partFiles = new Set([...embeddedParts(lines.join('\n')).keys()].map((n) => n.toLowerCase()));
  // How many parts a line places in its own place, as the model is read (a shortcut may be
  // several, an embedded part one): the line read alone as the main model, with every block of the
  // file after it. A part's pieces numbered after the model's other parts aren't counted: they
  // aren't numbered with its line's (the 12V motor's wheels, see splitMotors12V), and go with it.
  const [mainStart, mainEnd] = mainRange(lines);
  const before = [...lines.slice(0, mainStart), ...(mainStart < mainEnd && /FILE/i.test(lines[mainStart]) ? [lines[mainStart]] : [])];
  const after = lines.slice(mainEnd);
  const counts = new Map<string, number>();
  const countOf = (i: number): number => {
    const name = nameOf(i).toLowerCase();
    if (!counts.has(name)) {
      const alone = [...before, `1 16 0 0 0 1 0 0 0 1 0 0 0 1 ${nameOf(i)}`, ...after].join('\n');
      counts.set(name, parseModel(alone, (n) => drawnDirectly(n, primitives), inPlaceIn(alone)).parts.length);
    }
    return counts.get(name)!;
  };
  const placements = (name: string) => lines.filter((l) => /^\s*1\s/.test(l) && l.trim().split(/\s+/).slice(14).join(' ').toLowerCase() === name).length;
  const same = (a: Matrix4, b: Matrix4) => a.elements.every((v, k) => Math.abs(v - b.elements[k]) < 1e-9);
  // One line, its parts from `start` on, in a block whose frame was `frame` and has moved by `moved`.
  const write = (i: number, start: number, frame: Matrix4, moved: Matrix4, edits: Map<number, string>): boolean => {
    const n = countOf(i);
    const moves = Array.from({ length: n }, (_, k) => partMove.get(start + k));
    // (A part of no car's, a loose part or a figure's in a car's submodel, goes with its line.)
    const tally = new Map<Matrix4, number>();
    for (const m of moves) if (m) tally.set(m, (tally.get(m) ?? 0) + 1);
    if (!tally.size) return true; // (all of no car: it goes with its block)
    const move = [...tally].sort((a, b) => b[1] - a[1])[0][0];
    const placed = lineMatrix(tokensOf(i));
    if (!same(move, moved)) edits.set(i, partLine(tokensOf(i), frame.clone().invert().multiply(moved.clone().invert()).multiply(move).multiply(frame).multiply(placed)));
    if (tally.size === 1) return true;
    const child = nameOf(i).toLowerCase();
    // (A part the file brings, read as its pieces, takes one move, its most pieces': its lines
    // are the part's shape, not a submodel's, and its pieces aren't numbered in their order: the
    // 12V motor's wheels come after every other part, see splitMotors12V.)
    if (partFiles.has(child)) return true;
    if (!blocks.has(child) || placements(child) !== 1) return false;
    let at = start;
    for (const k of blocks.get(child)!) {
      if (!write(k, at, frame.clone().multiply(placed), move, edits)) return false;
      at += countOf(k);
    }
    return true;
  };
  const failed = new Set<number>();
  const firstOf = new Map<number, number>();
  lineOf.forEach((line, p) => firstOf.has(line) || firstOf.set(line, p));
  const byLine = new Map<number, { edits: Map<number, string>; cars: Set<number> }>();
  for (const [line, first] of firstOf) {
    const own = lineOf.flatMap((l, p) => (l === line ? [p] : []));
    if (!own.some((p) => partMove.has(p))) continue;
    const edits = new Map<number, string>();
    const cars = new Set(own.filter((p) => partMove.has(p)).map(carOf));
    // (A line read as other than its parts: its cars set as a whole. Its pieces numbered after
    // the model's other parts, beyond its own run of numbers, aren't counted, see countOf.)
    if (own.filter((p) => p < first + countOf(line)).length !== countOf(line)) {
      for (const car of cars) failed.add(car);
      continue;
    }
    if (write(line, first, new Matrix4(), new Matrix4(), edits)) byLine.set(line, { edits, cars });
    else for (const car of cars) failed.add(car);
  }
  // (A car with a line refused is left out whole: none of its lines written.)
  for (const { edits, cars } of byLine.values()) if (![...cars].some((car) => failed.has(car))) for (const [k, text] of edits) out.set(k, text);
  if (failed.size) refused([...failed]);
  return out;
}

// On an oval laid for a set sold without track, nothing but a train stands on the track (decision
// 468): a line of the main model with a part joined to a track piece (a figure the file stood
// beside its train, which the oval came to pass under, its feet on the sleepers: the 4537's, the
// 10158's), and so reaching below its rail heads, is set down beside it. A line with a train's wheels or motor in it is a train's, and
// stays (the 4536's hopper car, a plate under it read as on a rail). Lines joined to each other
// go as one (the 10158's figure and the 4449 beside it): moved out along the track's normal
// until their part nearest the centre line is half the track's width and the track's width
// again from it, its width that of the oval's own straight piece (see trackWidth), and so
// joined to nothing there.
async function clearTheTrack(text: string, width: number): Promise<{ text: string; moved: number }> {
  const lines = text.split(/\r?\n/);
  const file = join(tmpdir(), `kinebrick-train-${process.pid}.mpd`);
  writeFileSync(file, text);
  let read;
  try {
    const shapes = await partShapes(file, text, readParts(file, true).parts);
    read = { ...(await loadModel(file, true, undefined, shapes)), shapes };
  } finally {
    rmSync(file);
  }
  const { parts, mech, shapes } = read;
  const track = mech.track;
  if (!track) return { text, moved: 0 };
  // How low each part reaches (LDraw's y points down): the greatest y of its shape as placed.
  const lowest = (i: number) => {
    const box = new Box3();
    for (const m of shapes[i]?.shape ?? []) {
      m.geometry.computeBoundingBox();
      box.union(m.geometry.boundingBox!.clone().applyMatrix4(m.matrix).applyMatrix4(parts[i].matrix));
    }
    return box.isEmpty() ? -Infinity : box.max.y;
  };
  const lineOf = lineOfEachPart(lines);
  const train = (i: number) => ['train wheel', 'train motor'].includes(mech.roles[i]);
  const rail = (i: number) => mech.roles[i] === 'rail';
  const trains = new Set(parts.flatMap((_, i) => (train(i) || rail(i) ? [lineOf[i]] : [])));
  const onTrack = new Set(mech.connections.flatMap((c) => (rail(c.male) !== rail(c.female) ? [lineOf[rail(c.male) ? c.female : c.male]] : [])).filter((l) => !trains.has(l)));
  // (`trains`: the track's lines too, which stay.) The lines joined to each other: each with the lines it goes with.
  const group = new Map<number, Set<number>>();
  const groupOf = (l: number) => group.get(l) ?? group.set(l, new Set([l])).get(l)!;
  for (const c of mech.connections) {
    const [a, b] = [lineOf[c.male], lineOf[c.female]];
    if (a === b || trains.has(a) || trains.has(b)) continue;
    const [ga, gb] = [groupOf(a), groupOf(b)];
    if (ga === gb) continue;
    for (const l of gb) { ga.add(l); group.set(l, ga); }
  }
  const identity = new Matrix4();
  let key = -1;
  let moved = 0;
  for (const set of new Set([...onTrack].map(groupOf))) {
    let nearest: { n: Vector3; offset: number } | null = null;
    parts.forEach((p, i) => {
      if (!set.has(lineOf[i])) return;
      const x = track.near(new Vector3().setFromMatrixPosition(p.matrix), identity, key--);
      if (x && (!nearest || Math.abs(x.offset) < Math.abs(nearest.offset))) nearest = x;
    });
    if (!nearest) continue;
    // (Joined to the track: the mechanism welds what stands apart from the trains to the track, a
    // load it doesn't put on its car too. What stands on the track reaches below its rail heads;
    // what stands higher, on a car, stays: the 4543's tractor and trailer on its flatbed.)
    if (Math.max(...parts.flatMap((_, i) => (set.has(lineOf[i]) ? [lowest(i)] : []))) <= track.head()) continue;
    const { n, offset } = nearest as { n: Vector3; offset: number };
    const clear = width / 2 + width;
    if (Math.abs(offset) >= clear) continue;
    const shift = new Matrix4().makeTranslation(n.clone().multiplyScalar((offset < 0 ? -1 : 1) * (clear - Math.abs(offset))));
    for (const line of set) {
      const tokens = lines[line].trim().split(/\s+/);
      lines[line] = partLine(tokens, shift.clone().multiply(lineMatrix(tokens)));
      moved++;
    }
  }
  return { text: lines.join('\n'), moved };
}

// A track piece's width (LDU): the narrower of its shape's two extents across the ground, as the
// part's shape has it (a straight piece is longer than it is wide).
async function trackWidth(piece: string): Promise<number> {
  const file = join(tmpdir(), `kinebrick-piece-${process.pid}.ldr`);
  writeFileSync(file, `1 7 0 0 0 1 0 0 0 1 0 0 0 1 ${piece}\n`);
  try {
    const [shape] = await partShapes(file);
    const box = new Box3();
    for (const m of shape.shape) {
      m.geometry.computeBoundingBox();
      box.union(m.geometry.boundingBox!.clone().applyMatrix4(m.matrix));
    }
    const size = box.getSize(new Vector3());
    return Math.min(size.x, size.z);
  } finally {
    rmSync(file);
  }
}

// The track as one run, for laying trains along it: from the start of its first line, on through
// the lines that follow, to a buffer or (a loop) back to the start; and for a line rather than a
// loop, back from that start the other way too. Each line on it: where along the run it starts,
// and which way along the run it goes (1 from its start to its end).
function trackRun(track: Track) {
  const entries: { line: number; dir: number; from: number }[] = [];
  let [line, dir, from] = [0, 1, 0];
  for (;;) {
    entries.push({ line, dir, from });
    from += track.lines[line].length;
    const next = track.beyond(line, dir > 0 ? 1 : 0);
    if (!next) break;
    [line, dir] = [next[0], next[1] === 0 ? 1 : -1];
    if (line === 0 && dir === 1) return { entries, length: from, loop: true, start: 0 };
    if (entries.some((e) => e.line === line)) break;
  }
  let [l, d, back] = [0, -1, 0];
  for (;;) {
    const next = track.beyond(l, d > 0 ? 1 : 0);
    if (!next) break;
    [l, d] = [next[0], next[1] === 0 ? 1 : -1];
    if (entries.some((e) => e.line === l)) break;
    back += track.lines[l].length;
    entries.unshift({ line: l, dir: -d, from: -back });
  }
  return { entries, length: from, loop: false, start: -back };
}

// A shortcut the OMR file carries itself (an assembly the library doesn't have yet, such as
// 7722's battery box car, 3443c12) is read as one part, which Kinebrick knows nothing of. One
// that holds train wheels (itself, or through another such shortcut) is read as its pieces
// instead, as a submodel, so that its wheels ride the rails.
const ROLES: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
function wheelShortcutsAsPieces(text: string): string {
  const files = text.split(/^(?=0\s+FILE\s)/im);
  const nameOf = (file: string) => /^0\s+FILE\s+(.+?)\s*$/im.exec(file)?.[1].toLowerCase() ?? '';
  const refs = (file: string) => [...file.matchAll(/^\s*1(?:\s+\S+){13}\s+(.+?)\s*$/gm)].map((m) => m[1].toLowerCase());
  const shortcuts = new Map(files.filter((f) => /^\s*0\s+!LDRAW_ORG\s+(Unofficial_)?Shortcut\b/im.test(f)).map((f) => [nameOf(f), f]));
  const holdsWheels = (name: string, depth = 0): boolean => depth < 4 && refs(shortcuts.get(name)!).some((r) => ['train wheel', 'train motor'].includes(ROLES[r]) || (shortcuts.has(r) && holdsWheels(r, depth + 1)));
  return files.map((f) => (shortcuts.has(nameOf(f)) && holdsWheels(nameOf(f)) ? f.replace(/^\s*0\s+!LDRAW_ORG\s+(Unofficial_)?Shortcut\b.*$/im, '0 // Kinebrick: read as its pieces, for its train wheels') : f)).join('');
}

// The library's assembled wheel bogies (2878c01, 2878c02) seat their wheelset 34 LDU below the
// bogie's origin, 2 LDU lower than the 10001 Metroliner's file seats it in the bogie (2878), and
// than a 9V motor's wheels stand beside it: a locomotive with both (the 4565's) couldn't stand on
// all its wheels. Each is placed as its bogie and its wheelset, the wheelset 32 LDU down.
function splitBogies(text: string): string {
  const WHEELSETS: Record<string, string> = { '2878c01.dat': '70720c01.dat', '2878c02.dat': '57877c01.dat' };
  return text.replace(/^(\s*1\s+(\S+)((?:\s+\S+){12}))\s+(2878c0[12]\.dat)\s*$/gim, (_, _line, color: string, numbers: string, name: string) => {
    const tokens = ['1', color, ...numbers.trim().split(/\s+/)];
    const m = lineMatrix(tokens);
    return [`1 ${color}${numbers} 2878.dat`, partLine(['1', '0', ...tokens.slice(2), WHEELSETS[name.toLowerCase()]], m.clone().multiply(new Matrix4().makeTranslation(0, 32, 0)))].join('\n');
  });
}

// A 9V train motor (70358, which is the library's 2894c01) has its four wheels as part of it, so
// it would slide along the rails with its wheels still. Each is placed as its pieces instead: its
// two covers (2894, 2893), held fast together, and its four wheels (2895), each turning on its
// axle in the top cover (see data/corrections.ldr), so that the wheels turn as it runs.
const MOTOR_PIECES = readFileSync(join('ldraw', 'parts', '2894c01.dat'), 'utf-8')
  .split(/\r?\n/)
  .filter((line) => /^\s*1\s/.test(line))
  .map((line) => line.trim().split(/\s+/));
function splitMotors(text: string): string {
  return text.replace(/^\s*1\s+(\S+)((?:\s+\S+){12})\s+(70358|2894c01)\.dat\s*$/gim, (_, color: string, numbers: string) => {
    const m = lineMatrix(['1', color, ...numbers.trim().split(/\s+/)]);
    // A piece in colour 16 takes the motor's colour.
    return MOTOR_PIECES.map((piece) => partLine(['1', piece[1] === '16' ? color : piece[1], ...piece.slice(2)], m.clone().multiply(lineMatrix(piece)))).join('\n');
  });
}

// A 12V train motor (501ac01, 501bc01) has its six wheels as part of it too: two in the motor
// itself, four in its body's subpart (s/501s01), so it would slide along the rails with its
// wheels still. Each is placed as a copy of itself that the model file brings, read as its pieces
// (role "pieces", so no other part's number moves): a copy of its body without the four wheels,
// and its six wheels (867), each with its tyre (458) and turning in the body (see
// data/corrections.ldr), so that the wheels turn as it runs.
function splitMotors12V(text: string): string {
  const used = new Set<string>();
  text = text.replace(/^(\s*1(?:\s+\S+){13}\s+)(501[ab]c01\.dat)\s*$/gim, (_, start: string, name: string) => {
    const kind = name.toLowerCase()[3];
    used.add(kind);
    return `${start}kinebrick - 501${kind}c01.dat`;
  });
  const library = (name: string) => readFileSync(join('ldraw', 'parts', name), 'utf-8').split(/\r?\n/);
  // A file's shape: its drawn lines and their BFC lines (its header, certification and comments
  // left out: the copy has its own).
  const shape = (lines: string[]) => lines.filter((line) => /^\s*[1-5]\s/.test(line) || /^\s*0\s+BFC\s+INVERTNEXT/.test(line));
  const wheel = (line: string) => /^\s*1\s/.test(line) && /\s867\.dat\s*$/i.test(line);
  const files: string[] = [];
  for (const kind of [...used].sort()) {
    const body = shape(library(`501${kind}.dat`)).filter((line) => !/s\\501s01\.dat\s*$/i.test(line));
    const subpart = shape(library(join('s', '501s01.dat')));
    const motor = library(`501${kind}c01.dat`).filter((line) => /^\s*1\s/.test(line));
    files.push(
      `0 FILE kinebrick - 501${kind}.dat`,
      `${library(`501${kind}.dat`)[0]} without its four outer wheels (Kinebrick's copy, see scripts/train-layouts.ts)`,
      `0 Name: kinebrick - 501${kind}.dat`,
      '0 !LDRAW_ORG Unofficial_Part',
      '0 BFC CERTIFY CCW',
      ...body,
      ...subpart.filter((line) => !wheel(line)),
      '',
      `0 FILE kinebrick - 501${kind}c01.dat`,
      `${library(`501${kind}c01.dat`)[0]}, as its pieces (Kinebrick's copy, see scripts/train-layouts.ts)`,
      `0 Name: kinebrick - 501${kind}c01.dat`,
      '0 !LDRAW_ORG Unofficial_Part',
      ...motor.map((line) => line.replace(/\s501[ab]\.dat\s*$/i, ` kinebrick - 501${kind}.dat`)),
      ...subpart.filter(wheel),
      '',
    );
  }
  return files.length ? `${text.replace(/\n*$/, '\n')}\n${files.join('\n')}` : text;
}

// The first trains with a sealed magnet (the 10194) have it drawn as the two halves of its casing
// (64417, the second turned over), by themselves or in a buffer beam complete with its magnet (64422, and 64414 with a
// plough). No half is a magnet, and a beam's magnet swings on it, so such a beam is placed as its pieces,
// and each pair of halves as the whole magnet, 64417c01, which draws the same two halves 16 LDU below its origin.
function wholeMagnets(text: string): string {
  const pieces = (name: string) => readFileSync(join('ldraw', 'parts', name), 'utf-8').split(/\r?\n/).filter((line) => /^\s*1\s/.test(line));
  const tokensOf = (line: string) => line.trim().split(/\s+/);
  const lines = text.split('\n').flatMap((line) => {
    const tokens = tokensOf(line);
    if (tokens[0] !== '1' || !/^(64422|64414)\.dat$/i.test(tokens.slice(14).join(' '))) return [line];
    return pieces(tokens[14].toLowerCase()).map((piece) => {
      const own = tokensOf(piece);
      if (own[1] === '16') own[1] = tokens[1];
      return partLine(own, lineMatrix(tokens).multiply(lineMatrix(own)));
    });
  });
  const half = (line: string | undefined) => {
    const tokens = line === undefined ? [] : tokensOf(line);
    return tokens[0] === '1' && /^64417\.dat$/i.test(tokens.slice(14).join(' ')) ? { tokens, matrix: lineMatrix(tokens) } : null;
  };
  const turnedOver = new Matrix4().makeScale(-1, -1, 1);
  for (let i = 0; i + 1 < lines.length; i++) {
    const [a, b] = [half(lines[i]), half(lines[i + 1])];
    if (!a || !b || a.matrix.clone().multiply(turnedOver).elements.some((v, k) => Math.abs(v - b.matrix.elements[k]) > 0.01)) continue;
    a.tokens.splice(14, a.tokens.length, '64417c01.dat');
    lines.splice(i, 2, partLine(a.tokens, a.matrix.multiply(new Matrix4().makeTranslation(0, -16, 0))));
  }
  return lines.join('\n');
}

// ---------------------------------------------------------------------------

// Kinebrick's own test layouts, made as a set's are: a set's model with track pieces added, laid
// out afresh. No OMR set with 9V track has a switch or a crossing, so the first runs the 4563's
// train on its oval with a switch and a crossing added, a siding on the switch's branch.
const TESTS: { set: string; name: string; from: string; add: string[] }[] = [
  { set: 'test-1', name: 'Switch and crossing', from: '4563-1', add: ['75542-f1.dat', '32087.dat', ...new Array(6).fill('74746.dat')] },
];

// A set sold without track (its theme `theme`, as models/train-sets.csv has it) is given an oval
// of its era's track: 4.5V or 12V for those trains, else 9V (whose plastic successor has the same
// shape). Its two sides each as long as the set's model is across, in straights, with one more,
// so the whole train stands on the oval with room to run: a model laid out as one train is about
// as long as it is across.
function ovalFor(theme: string, parts: { matrix: Matrix4 }[]): string[] {
  const [straight, quarter] = /4\.5V/.test(theme) ? ['3228bc01.dat', '3229bc04.dat'] : /12V/.test(theme) ? ['3240bc01.dat', '3241ac04.dat'] : ['74746.dat', '74747c04.dat'];
  const at = parts.map((p) => new Vector3().setFromMatrixPosition(p.matrix));
  const across = Math.max(...['x', 'z'].map((k) => Math.max(...at.map((v) => v[k as 'x' | 'z'])) - Math.min(...at.map((v) => v[k as 'x' | 'z']))));
  const side = Math.ceil(across / 320) + 1;
  return [...new Array(4).fill(quarter), ...new Array(2 * side).fill(straight)];
}

// The largest distance of a wheelset's middle from the track's centre line, as a layout file sets
// its trains (to a tenth of an LDU), or null if it has no track or no wheelsets.
async function offLineOf(file: string): Promise<number | null> {
  const { mech } = await loadModel(file, true);
  const riders = mech.riders ?? [];
  if (!mech.track || !riders.length) return null;
  const at = new Matrix4();
  return Math.round(10 * Math.max(...riders.map((r, k) => Math.abs(mech.track!.near(r.center, at, 800000 + k)?.offset ?? 0)))) / 10;
}

// With --check, the folder the layouts are made in, and the files kept that differ; else null.
const scratch = process.argv.includes('--check') ? mkdtempSync(join(tmpdir(), 'kinebrick-layouts-')) : null;
const stale: string[] = [];

// Makes one set's model, and its function list (see the top of this file). `add`: track pieces
// to add, which has the track laid out afresh. `trackless`: the theme of a set sold without
// track, which is given an oval (see ovalFor).
async function makeModel(set: string, name: string, source: string, add: string[] = [], trackless?: string) {
  let text: string;
  try {
    text = readFileSync(source, 'utf-8');
  } catch {
    console.log(`${set}: no ${source} (npm run omr -- --trains downloads it)`);
    return;
  }
  text = text.replace(/\r\n/g, '\n');
  for (const [why, wrong, right] of ERRATA[set] ?? []) {
    if (!text.includes(wrong)) throw new Error(`${set}: no line ${wrong} to correct (${why})`);
    text = text.replace(wrong, right);
  }
  // And the set's errata as signed off (data/errata/<set>.json, see src/errata.ts), as the check
  // applies them to an OMR file of its own: the 7817's crane on its turntable (decision 561).
  const errataFile = join('data', 'errata', `${set}.json`);
  if (existsSync(errataFile)) {
    // (KINEBRICK_PROPOSED=1: the entries not yet signed off too, as the check's --proposed, to see a set before and after.)
    const { text: corrected, refused } = applyErrata(text, JSON.parse(readFileSync(errataFile, 'utf-8')), process.env.KINEBRICK_PROPOSED === '1', null);
    if (refused.length) throw new Error(`${set}: errata refused: ${refused.join('; ')}`);
    text = corrected;
  }
  const state = IN_STATE.has(set) ? STATES[set] : undefined;
  for (const [asFiled, asSet] of state?.lines ?? []) {
    const at = text.split('\n').filter((l) => l.trim().split(/\s+/).join(' ') === asFiled);
    if (at.length !== 1) throw new Error(`${set}: the state's line ${asFiled} is found ${at.length} times`);
    text = text.replace(at[0] + '\n', asSet === null ? '' : asSet + '\n');
  }
  text = splitBogies(text);
  text = splitMotors(text);
  text = splitMotors12V(text);
  text = wholeMagnets(text);
  text = wheelShortcutsAsPieces(text);
  // A coupling's magnet turned up, out of use (4022c02, 4023c02), is turned down, so that the
  // train runs coupled (4022c01, 4023c01).
  text = text.replace(/\b(4022|4023)c02\.dat\b/gi, '$1c01.dat');
  const parts = readText(text);
  if (trackless !== undefined) add = ovalFor(trackless, parts);
  // Laid out: every piece joined to the rest, in one piece.
  const track = buildTrack(parts) ?? new Track();
  if (!track.lines.length && !add.length) return;
  const known = [...new Set(track.lines.map((l) => l.part))];
  const lead = track.lines.map((_, i) => i);
  const find = (i: number): number => (lead[i] === i ? i : (lead[i] = find(lead[i])));
  track.links.forEach((ends, l) => ends.forEach((e) => e.forEach(([m]) => (lead[find(l)] = find(m)))));
  track.lines.forEach((line, l) => track.lines.forEach((other, m) => line.part === other.part && (lead[find(l)] = find(m))));
  const laid = new Set(track.lines.map((_, i) => find(i))).size === 1 && add.length === 0;
  let lines = text.split(/\r?\n/);
  let note = 'the track as the OMR file lays it out';
  // The file with its new track set far below the trains, where the track is laid out afresh: the
  // trains as the file builds them, read for their chains (see setTrainsOnTrack).
  let withoutTrack: string | undefined;
  if (!laid) {
    // Every track piece taken out, wherever it was, and laid out afresh in the main model. Single
    // rails go as the whole pieces they make (see railPieces), with their sleepers.
    const rails = railPieces(parts);
    const pieces: { name: string; color: string }[] = rails.map((p) => ({ name: p.name, color: '7' }));
    lines = lines.filter((l) => {
      const tokens = l.trim().split(/\s+/);
      const name = tokens.slice(14).join(' ');
      if (tokens[0] !== '1' || tokens.length < 15) return true;
      // (A sleeper only where the set has single rails to lie on it: the 3034 is a 2 x 8 plate
      // too, and a set without them builds with it. Taken as a sleeper, the 4525's truck lost
      // the plate that joins its two halves, and left one of its wheelsets behind.)
      if ((SLEEPERS.test(name) && (rails.length > 0 || !/^3034\.dat$/i.test(name))) || railPieces([{ name, matrix: new Matrix4() }, { name, matrix: new Matrix4().makeTranslation(0, 0, 100) }]).length) return false;
      if (!trackPiece(name)) return true;
      pieces.push({ name, color: tokens[1] });
      return false;
    });
    pieces.push(...add.map((name) => ({ name, color: '7' })));
    const [, end] = mainRange(lines);
    const laidPieces = layOut(pieces);
    lines.splice(end, 0, ...laidPieces);
    // (The same file with the new track far below the trains, for their chains: read as a layout,
    // by the layout's rules, but with no track lying through a train. Read with no track at all,
    // the 10233's middle section was one body with its coach, and its wheelset stood 51 LDU off
    // the line: decision 593.)
    // It is set below by the file's own extent: the largest span, along any axis, of the places of the
    // lines in it, the new track's among them. Its pieces then lie no higher than the lowest of every
    // other line's place, and, as the track is laid out along x and z, at least its own span lower.
    const places = lines.map((line) => line.trim().split(/\s+/)).filter((tokens) => tokens[0] === '1').map((tokens) => tokens.slice(2, 5).map(Number));
    const extent = Math.max(...[0, 1, 2].map((axis) => Math.max(...places.map((p) => p[axis])) - Math.min(...places.map((p) => p[axis]))));
    const below = (line: string) => {
      const tokens = line.trim().split(/\s+/);
      return tokens[0] === '1' ? partLine(tokens, new Matrix4().makeTranslation(0, extent, 0).multiply(lineMatrix(tokens))) : line;
    };
    withoutTrack = [...lines.slice(0, end), ...laidPieces.map(below), ...lines.slice(end + laidPieces.length)].join('\n');
    note = trackless !== undefined ? 'an oval of track laid out for it (the set has none)' : add.length ? `a test layout: the track of ${set.replace(/^test-\d+$/, 'a set')}, with pieces added, laid out afresh` : "the track laid out afresh from the set's own pieces";
  }
  // Kinebrick's note, after the main model's header.
  const [start] = mainRange(lines);
  const firstPart = lines.findIndex((l, i) => i > start && !/^\s*0\s/.test(l) && l.trim() !== '');
  lines.splice(firstPart < 0 ? start + 1 : firstPart, 0, `0 // Kinebrick: ${note}, with the trains set on it (scripts/train-layouts.ts)`);
  let made = await setTrainsOnTrack(lines.join('\n'), trackless !== undefined, withoutTrack);
  if (trackless !== undefined) {
    const cleared = await clearTheTrack(made.text, await trackWidth(add.find((n) => trackPiece(n)?.kind === 'straight')!));
    made = { ...made, text: cleared.text, moved: made.moved + cleared.moved };
  }
  const out = join(OUT_DIR, `${set.startsWith('test') ? 'Test' : set.replace(/-1$/, '')}-${name}`.replace(/[/\\:]/g, '-') + '.mpd');
  const layout = made.text.replace(/\n*$/, '\n');
  // (With --check, to a file of its own, to be read as the layout is, and compared.)
  const at = scratch === null ? out : join(scratch, basename(out));
  writeFileSync(at, layout);
  const json = join(SETS_DIR, `${set}.json`);
  const was = existsSync(json) ? JSON.parse(readFileSync(json, 'utf-8')) : {};
  const functions = await trainFunctions(at);
  // How far its wheelsets stand from the track's centre line as set: the largest distance of a
  // wheelset's middle (decision 577), kept, so that a change to the setting shows in the record.
  const offLine = await offLineOf(at);
  if (state) for (const f of functions) if (f.kind === 'run') f.does += `: ${state.does}`;
  // A function of no train kind (a crossing's barrier, a crane on a wagon: gap 8 of decision 451) is
  // written by hand, from the booklet, and kept after the train's own.
  // An uncoupling and the coupling again (gap 9 of decision 451) come after those, so that no function listed before it
  // changes its number.
  const uncouplings = functions.filter((f) => ['uncouple', 'couple', 'meet'].includes(f.kind));
  functions.splice(0, functions.length, ...functions.filter((f) => !['uncouple', 'couple', 'meet'].includes(f.kind)));
  functions.push(...((was.curated?.functions ?? []) as TrainFunction[]).filter((f) => !f.kind), ...uncouplings);
  const record = JSON.stringify({ set, curated: { model: out, functions, ...(state ? { state: { why: state.why, asFiled: state.asFiled } } : {}), ...(offLine !== null ? { offLine } : {}) }, generated: was.generated ?? {} }, null, 2) + '\n';
  if (scratch !== null) {
    const kept = (file: string) => (existsSync(file) ? readFileSync(file, 'utf-8') : null);
    if (kept(out) !== layout) stale.push(out);
    if (kept(json) !== record) stale.push(json);
    return;
  }
  writeFileSync(json, record);
  console.log(`${out}: ${laid ? 'laid out' : 'layout made'}, ${known.length + add.length} track pieces, ${made.trains} trains, ${made.moved} lines moved, ${functions.length} functions`);
}

const only = process.argv.slice(2).filter((a) => a !== '--check');
const csv = readFileSync(CSV, 'utf-8').trim().split(/\r?\n/);
const header = csvFields(csv[0]);
mkdirSync(OUT_DIR, { recursive: true });
mkdirSync(SETS_DIR, { recursive: true });
const sourceOf = (row: Record<string, string>) => CORRECTED[row.set_num] ?? join('omr', 'trains', `${row.set_num} ${row.name}`.replace(/[/\\:]/g, '-') + '.mpd');
const rows = csv.slice(1).map((l) => Object.fromEntries(header.map((h, i) => [h, csvFields(l)[i] ?? ''])));
const all = [...rows.map((r) => r.set_num), ...TESTS.map((t) => t.set)];
if (scratch !== null && !only.length) {
  // Every layout: shared between two processes, each with every other set (3 minutes, where one takes 6).
  const codes = await Promise.all([0, 1].map((k) => new Promise<number>((done) => {
    const sets = all.filter((_, i) => i % 2 === k);
    spawn(process.execPath, [...process.execArgv, process.argv[1], '--check', ...sets], { stdio: 'inherit' }).on('exit', (code) => done(code ?? 1));
  })));
  rmSync(scratch, { recursive: true });
  process.exit(Math.max(...codes));
}
for (const row of rows) {
  if (only.length && !only.some((o) => row.set_num.includes(o))) continue;
  await makeModel(row.set_num, row.name, sourceOf(row), [], row.track ? undefined : row.theme);
}
for (const test of TESTS) {
  if (only.length && !only.some((o) => test.set.includes(o))) continue;
  await makeModel(test.set, test.name, sourceOf(rows.find((r) => r.set_num === test.from)!), test.add);
}
if (scratch !== null) {
  rmSync(scratch, { recursive: true });
  const checked = all.filter((set) => only.some((o) => set.includes(o))).length;
  console.log(`${checked} layouts made again: ${stale.length ? `not as kept: ${stale.join(', ')}` : 'all as kept'}`);
  if (stale.length) process.exit(1);
}
