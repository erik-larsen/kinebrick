import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { carrierOf, moved, offPlace, placesOf } from '../scripts/drags/places.ts';
import { loadModel } from '../scripts/load-model.ts';
import { placements } from '../src/placed.ts';

// What the card's switching test measures a first step's control against (scripts/drags/places.ts).
const file = existsSync('omr') && existsSync('ldraw/parts') ? readdirSync('omr').find((f) => f.startsWith('42031-1 ')) : undefined;

describe('a control that the first steps set', () => {
  // The 42031's boom row: its first step raises the boom with the knob p139, which sits on the boom; its motor then slews
  // the boom at p101. Play on another row puts the knob back and leaves the boom slewed.
  it.skipIf(!file)('is at its place once it is back on the part that carries it, wherever the row left that part', async () => {
    const { mech, kin, parts } = await loadModel(`omr/${file}`, true);
    const placeMoved = placements();
    const matrices = () => placeMoved(kin.poses, mech.bodyOf, parts.map((p) => p.matrix));
    // As the page works them out.
    const inPage = (text: string) => new Function('window', `return ${text}`)({ kinebrick: { mech, kin, matrices } });
    const places = (part: number, on: number): number[][] => inPage(placesOf([[part, -1], [part, on]]));
    const turn = (part: number, by: number) => {
      const body = mech.bodyOf[part];
      const { joint } = kin.parentLink(body)!;
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      const went = kin.turnJoint(joint, by);
      kin.letGoAfterDrag();
      return went;
    };
    const row = { control: 101, first: [{ control: 139, by: -12 }], moves: [[101, 1], [122, 1]] as [number, number][] };
    const on = inPage(carrierOf(row, 139));
    expect(on).toBe(101);
    const loaded = places(139, on);

    expect(turn(139, -12)).toBeCloseTo(-12);
    expect(Math.abs(turn(101, 1))).toBeCloseTo(1);
    // Not put back yet: off its place on the boom too.
    expect(offPlace(loaded, places(139, on))).toBeGreaterThan(1);
    expect(turn(139, 12)).toBeCloseTo(12);
    expect(offPlace(loaded, places(139, on))).toBeLessThan(0.01);
    expect(moved(loaded[0], places(139, on)[0])).toBeGreaterThan(50);

    // The boom's own row (function 1) moves nothing that carries the slewing boom: against the frame, as before.
    expect(inPage(carrierOf({ control: 139, moves: [[120, 101], [133, 101]] }, 101))).toBe(-1);
    // A row that works several controls in turn: each of them may carry it.
    expect(inPage(carrierOf({ control: 120, controls: [120, 101].map((part) => ({ part, ref: '', reach: [0, 1] as [number, number], open: [false, false] as [boolean, boolean], shows: [] })), moves: [] }, 139))).toBe(101);
  });

  it('is at its place where it has not left the frame, whatever went on under it', () => {
    const at = (x: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];
    expect(offPlace([at(0), at(5)], [at(0), at(90)])).toBe(0);
    expect(offPlace([at(0), at(5)], [at(90), at(5)])).toBe(0);
    expect(offPlace([at(0), at(5)], [at(90), at(25)])).toBe(20);
  });
});
