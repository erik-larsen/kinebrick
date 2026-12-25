import { readFileSync } from 'node:fs';
import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { libraryConnections } from '../src/connections.ts';
import { slideFirst } from '../src/first-steps.ts';
import { Kinematics } from '../src/kinematics.ts';
import type { PlacedPart } from '../src/ldr.ts';
import { inferMechanism } from '../src/mechanism.ts';
import { pointDirections, pushDirections, pushStep } from '../src/push.ts';

const table = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
const placed = (name: string, x: number, y: number, z: number, rows = [1, 0, 0, 0, 1, 0, 0, 0, 1]): PlacedPart => ({ name, color: 16, matrix: new Matrix4().set(rows[0], rows[1], rows[2], x, rows[3], rows[4], rows[5], y, rows[6], rows[7], rows[8], z, 0, 0, 0, 1) });
const UPRIGHT = [0, -1, 0, 1, 0, 0, 0, 0, 1];
const LEVEL = [1, 0, 0, 0, 1, 0, 0, 0, 1];

// As the 42082's gate knob on its superstructure: a frame beam (32278), an upright axle (32073) that
// turns in it with a cross block (6536) fast on top, and an axle 8 (3707) along x through the block's
// other hole, 20 LDU from the upright axle. Pushed along x, the axle 8 can go by its own slide in the
// block, or by the block turning on the frame.
const [FRAME, , BLOCK, KNOB] = [0, 1, 2, 3];
const model = (): PlacedPart[] => [
  placed('32278.dat', 0, 0, 0, LEVEL),
  placed('32073.dat', 0, -20, 0, UPRIGHT),
  placed('6536.dat', 0, -20, 0, [0, 0, 1, 1, 0, 0, 0, 1, 0]),
  placed('3707.dat', 0, -20, 20, LEVEL),
];

// The viewer as far as a sliding first step needs it.
const viewer = () => {
  const parts = model();
  const mech = inferMechanism(parts, table, roles, [], new Set(), false, null, new Set([KNOB]));
  const kin = new Kinematics(mech);
  const matrices = () => parts.map((p, i) => kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix));
  return { mech, kin, matrices, pushStep, pointDirections, pushDirections, setup: { slideOnAxle: (p: number) => mech.slid!.includes(p), camera: new PerspectiveCamera(), blockedBy: () => null, onDragEnded: () => {} } };
};
const place = (m: Matrix4) => new Vector3().setFromMatrixPosition(m);

describe('a first step that slides a part (slideFirst)', () => {
  it.each([5, -5])('slides it by %i along its own slide, and what it sits in stays', (by) => {
    const k = viewer();
    const slide = k.mech.joints.find((j) => j.asked)!;
    // Friction holds the slide as read: the step lets it go for the push, and holds it again after.
    expect(slide.springHeld).toBe(true);
    const before = k.matrices();
    expect(slideFirst(k, KNOB, by)).toBeCloseTo(5, 6);
    const after = k.matrices();
    const went = place(after[KNOB]).applyMatrix4(k.kin.poses[k.mech.bodyOf[FRAME]].clone().invert()).sub(place(before[KNOB]));
    expect(went.x).toBeCloseTo(by, 4);
    expect(went.length()).toBeCloseTo(5, 4);
    expect(k.kin.poses[k.mech.bodyOf[BLOCK]].clone().invert().multiply(k.kin.poses[k.mech.bodyOf[FRAME]]).elements[0]).toBeCloseTo(1, 6);
    expect(slide.springHeld).toBe(true);
  });

  // The steps grow to 8 LDU where nothing is in the way; what is met stops it where steps of 1 would.
  it.each([[Infinity, 30, 7], [12.5, 12, 0]])('with something in its way after %d LDU, it goes %d', (free, goes, pushes) => {
    const k = viewer();
    const before = place(k.matrices()[KNOB]);
    k.setup.blockedBy = () => (place(k.matrices()[KNOB]).distanceTo(before) > free ? [KNOB, FRAME] : null) as any;
    let pushed = 0;
    const push = k.pushStep;
    k.pushStep = (...args) => (pushed++, push(...args));
    expect(slideFirst(k, KNOB, 30)).toBeCloseTo(goes, 6);
    expect(place(k.matrices()[KNOB]).distanceTo(before)).toBeCloseTo(goes, 4);
    if (pushes) expect(pushed).toBeLessThanOrEqual(pushes);
  });

  it('says at its end which part no longer slides: one on the body of the control', () => {
    for (const [controls, stays] of [[[KNOB], KNOB], [[FRAME], -1]] as const) {
      const k = viewer();
      const ends: unknown[][] = [];
      k.setup.onDragEnded = (...args: unknown[]) => void ends.push(args);
      slideFirst(k, KNOB, 5, [...controls]);
      expect(ends).toEqual([[false, stays]]);
    }
  });
});
