import { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { EACH_FRAME } from '../scripts/drags/each-frame.ts';
import { eachFrameOf, noNumberIn, type Played, reasonOf } from '../scripts/drags/play-reason.ts';

// A row of two controls that played well: p1 shows p2, p3 shows p4, and p5 is listed to stay.
const played: Played = { controlMoved: 90, kept: true, moves: [[2, 40]], controls: { all: true, played: [{ part: 1, moved: 90, shows: [[2, 40]] }, { part: 3, moved: 90, shows: [[4, 12]] }] }, stays: [[5, 0]], paused: 0, alone: true };

describe('why a row of Play does not pass', () => {
  it('passes a row whose every reading is a number', () => {
    expect(reasonOf(played)).toBe(null);
    expect(reasonOf({ ...played, noNumber: [] })).toBe(null);
  });

  it('does not pass one with a part whose place was no number, however far the others went, and names it', () => {
    expect(reasonOf({ ...played, noNumber: [4, 5] })).toBe('the place of p4, p5 was no number');
  });

  it('names the parts that had such a place in one frame only, which the figures of every frame leave out', () => {
    // A page of the frame (part 0) and two parts on bodies of their own, of which the second has one bad frame.
    const poses = [0, 1, 2].map(() => new Matrix4());
    const w: any = {
      kbFrames: { onFrame: null },
      kinebrick: { mech: { bodyOf: [0, 1, 2] }, kin: { poses, jointAngles: [], parentLink: () => null }, matrices: () => poses.map((m) => m.clone()), interaction: { startMotor: () => null, startAir: () => null, startSpring: () => null } },
    };
    new Function('window', `return ${EACH_FRAME}`)(w);
    w.kbEach.watch([[1, -1], [2, -1]]);
    w.kbEach.begin();
    for (const at of [3, NaN, 5]) {
      poses[1] = new Matrix4().setPosition(0, 0, 4);
      poses[2] = new Matrix4().setPosition(0, 0, at);
      w.kbFrames.onFrame();
    }
    const each = w.kbEach.stop();
    expect(each[1][0]).toBe(5); // a clean figure, which tells nothing of the bad frame
    expect(noNumberIn([7, 8], each)).toEqual([8]);
    expect(noNumberIn([7, 8], null)).toEqual([]);
  });

  it('has the page watch the parts listed to move and the control at each frame too, behind those whose figures are read by their place', () => {
    expect(eachFrameOf({ stays: [[5, -1]], moves: [[2, 1]] }, [[3, -1], [4, -1]], [1, 6])).toEqual([[5, -1], [3, -1], [4, -1], [2, 1], [1, 6]]);
  });
});
