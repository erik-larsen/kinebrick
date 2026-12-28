import { Vector3 } from 'three';

// Which way a part goes for which way its control turns (the orchestrator's acceptance of 2026-12-27,
// decision 424). A function that works by its list only had to move its parts: the 8285's and the 42069's
// winches read "works" for weeks with their hooks going up where their booklets have them go down.
//
// A list's row may state it, in `goes`: the control turned clockwise or anticlockwise, seen from a side of
// the model that the row names, and the side one of its parts then goes to. A row without it is checked as
// before.

// The sides of a model, in LDraw's axes, whose y points down. Which of x and z is a model's front differs
// from file to file, so a row names the axis and its text says what lies there.
const SIDES = {
  '+x': [1, 0, 0],
  '-x': [-1, 0, 0],
  '+z': [0, 0, 1],
  '-z': [0, 0, -1],
  above: [0, -1, 0],
  below: [0, 1, 0],
} as const;
export type Side = keyof typeof SIDES;

export interface Goes {
  turned: 'clockwise' | 'anticlockwise';
  seenFrom: Side;
  part: string; // the part that shows it, as "p1047 30395"
  to: Side; // where it goes: "above" is up
  source: string; // the page that shows it, or what on the page says it
  control?: string; // for a function with several controls, whose way this is; else its first
  signedOff?: { by: string; date: string; words: string }; // who looked at the page, and what they saw there
}

export const sideOf = (side: Side): Vector3 => {
  const at = SIDES[side];
  if (!at) throw new Error(`no side "${side}": one of ${Object.keys(SIDES).join(', ')}`);
  return new Vector3(...at);
};

// How squarely an axis must point at the side it is seen from: 60 degrees off at most. Beyond it, which
// way is clockwise can't be told by eye from there.
const SQUARELY = 0.5;

// Whether a turn of `turned` radians about `axis` (the right-hand way) goes the way the row states: 1 for
// that way, -1 for the other. LDraw's axes are right-handed, so a right-hand turn about an axis that points
// at whoever looks is anticlockwise to them.
export function statedWay({ turned: stated, seenFrom }: Goes, axis: Vector3, turned: number): 1 | -1 {
  const facing = axis.clone().normalize().dot(sideOf(seenFrom));
  if (Math.abs(facing) < SQUARELY) throw new Error(`which way the control turns can't be seen from ${seenFrom}`);
  const anticlockwise = turned * facing > 0;
  return anticlockwise === (stated === 'anticlockwise') ? 1 : -1;
}

// How far the part goes to its stated side for each radian the control turns the stated way (LDU; below 0,
// it goes the other way), from one way worked. Null where the control didn't turn.
export function wentWay(goes: Goes, axis: Vector3, turned: number, went: Vector3): number | null {
  if (Math.abs(turned) < 0.01) return null;
  return (went.dot(sideOf(goes.to)) / Math.abs(turned)) * statedWay(goes, axis, turned);
}

// The stated way in words, for the check's report.
export function inWords({ turned, seenFrom, part, to }: Goes): string {
  const towards = to === 'above' ? 'up' : to === 'below' ? 'down' : `towards ${to}`;
  return `${part} should go ${towards} as the control turns ${turned}, seen from ${seenFrom}`;
}

// Less than this for each radian is no way at all: the part stands still, or turns on the spot (LDU).
export const NO_WAY = 0.01;
