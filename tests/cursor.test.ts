// The pointer's three looks (decision 632): the normal pointer over nothing or over a part a drag
// would not move, the open hand over a part it would move, the closed hand while dragging. Whether
// a part is movable is told from the mechanism as read, without a solve (see src/cursor.ts).
import { describe, expect, it } from 'vitest';
import type { Mechanism } from '../src/mechanism.ts';
import { cursorFor, type Movability, movable } from '../src/cursor.ts';

// Eight parts in six bodies: 0 and 1 the frame; 2 a door on a hinge to the frame (body 1); 3 a
// wheel on an axle (body 2), and 4 a gear fixed to it; 5 a loose part riding on the frame with
// no joint of its own (body 3); 6 a link of a chain filed under body 4, which has no joint; 7 a
// driving ring that clicks into places, filed under body 5, which has no joint.
function fixture(): Mechanism {
  return {
    bodyOf: [0, 0, 1, 2, 2, 3, 4, 5],
    bodies: [0, 1, 2, 3, 4, 5].map((b) => ({ name: b ? `body ${b}` : 'frame', parts: [] })),
    joints: [
      { kind: 'revolute', bodyA: 0, bodyB: 1, stiff: false },
      { kind: 'revolute', bodyA: 0, bodyB: 2, stiff: false },
    ],
    loops: [{ links: [6], wheels: [] }],
    frames: [0],
  } as unknown as Mechanism;
}

const rolling: Movability = { frameHeld: () => false, frozen: () => false, clicks: (p) => p === 7 };
const held: Movability = { ...rolling, frameHeld: (b) => b === 0 };

describe('which parts show the open hand', () => {
  it('shows it over a part whose body turns on a joint: a door, a wheel and what is fixed to it', () => {
    for (const part of [2, 3, 4]) expect(movable(fixture(), part, rolling)).toBe(true);
  });

  it("shows it over a link of a loop and over a part that clicks into places, though neither's body has a joint", () => {
    expect(movable(fixture(), 6, rolling)).toBe(true);
    expect(movable(fixture(), 7, rolling)).toBe(true);
  });

  it('shows it over the frame where a drag rolls the model, and not where the frame is held still', () => {
    expect(movable(fixture(), 0, rolling)).toBe(true);
    expect(movable(fixture(), 1, rolling)).toBe(true);
    expect(movable(fixture(), 0, held)).toBe(false);
    expect(movable(fixture(), 1, held)).toBe(false);
  });

  it('gives the normal pointer over nothing, a body with no joint, and a frozen body', () => {
    expect(movable(fixture(), -1, rolling)).toBe(false);
    expect(movable(fixture(), 5, rolling)).toBe(false);
    expect(movable(fixture(), 2, { ...rolling, frozen: (b) => b === 1 })).toBe(false);
  });

  it('reads a mechanism read afresh anew, not from the last one kept', () => {
    const mech = fixture();
    expect(movable(mech, 5, rolling)).toBe(false);
    const afresh = { ...mech, joints: [...mech.joints, { kind: 'revolute', bodyA: 0, bodyB: 3, stiff: false }] } as Mechanism;
    expect(movable(afresh, 5, rolling)).toBe(true);
  });
});

describe('the three looks', () => {
  it('is the closed hand during a drag, the open hand over a movable part, else the normal pointer', () => {
    expect(cursorFor(true, fixture(), -1, rolling)).toBe('grabbing');
    expect(cursorFor(true, fixture(), 2, rolling)).toBe('grabbing');
    // A drag tried on a part that can't move keeps the normal pointer.
    expect(cursorFor(true, fixture(), 5, rolling)).toBe('default');
    expect(cursorFor(false, fixture(), 2, rolling)).toBe('grab');
    expect(cursorFor(false, fixture(), 5, rolling)).toBe('default');
    expect(cursorFor(false, fixture(), -1, rolling)).toBe('default');
  });
});
