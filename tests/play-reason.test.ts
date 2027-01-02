import { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { EACH_FRAME } from '../scripts/drags/each-frame.ts';
import { eachFrameOf, noNumberIn, notFinished, type Played, reasonOf, turnClock, verdictOf } from '../scripts/drags/play-reason.ts';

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

describe('a row still going as its time ran out', () => {
  const slow: Played = { ...played, rounds: { why: null, left: 'p1902 came to 5 ends of 6' } };
  const left = 'p1902 came to 5 ends of 6 within 120 s, and it was still going';

  it('has no reason against it, but what it had still to do', () => {
    expect([reasonOf(slow), notFinished(slow)]).toEqual([null, left]);
    expect(notFinished(played)).toBe(null);
    // Of several controls, one after the other: the one it was at has not moved all it will.
    const some: Played = { ...played, controls: { all: false, played: [{ part: 1, moved: 90, shows: [[2, 40]] }, { part: 3, moved: 0, shows: [[4, 0]] }] } };
    expect([reasonOf(some), notFinished(some)]).toEqual([null, 'not every control had played within 120 s, and it was still going (p3 did not move yet)']);
    const ends = { ...some, rounds: { why: null, left: 'p1 came to 2 ends of 6, p3 came to 0 ends of 6' } };
    expect(notFinished(ends)).toBe('not every control had played within 120 s, and it was still going (p1 came to 2 ends of 6, p3 came to 0 ends of 6; p3 did not move yet)');
    const moving: Played = { ...some, controls: { all: false, played: [{ part: 1, moved: 90, shows: [[2, 40]], offHome: 0 }, { part: 3, moved: 9, shows: [[4, 0]] }] } };
    expect([reasonOf(moving), notFinished(moving)]).toEqual([null, 'not every control had played within 120 s, and it was still going']);
    expect(reasonOf({ ...some, controls: { ...some.controls!, all: true } })).toBe('a further control did not move (p3)');
  });

  it('has a reason where a control whose turn was over did not move, or did not move its parts', () => {
    const over = (moved: number, shown: number): Played => ({ ...played, controls: { all: false, played: [{ part: 1, moved: 90, shows: [[2, 40]], offHome: 0 }, { part: 3, moved, shows: [[4, shown]], offHome: 0 }, { part: 6, moved: 0, shows: [[7, 0]] }] } });
    expect(reasonOf(over(0, 0))).toBe('a further control did not move (p3)');
    expect(reasonOf(over(90, 0))).toBe('a further control did not move its parts (p3: p4)');
    expect(reasonOf(over(90, 12))).toBe(null);
  });

  it('has a reason where the run shows another fault', () => {
    expect(reasonOf({ ...slow, kept: false })).toBe('it stopped at an end without turning back');
    expect(reasonOf({ ...slow, stays: [[5, 3]] })).toBe('a part listed to stay moved (p5 by 3)');
  });

  it('is not finished where no run shows a fault, and does not play where one does', () => {
    const [good, late, bad] = [{ reason: null }, { reason: null, unfinished: left }, { reason: 'it moved while paused' }];
    expect(verdictOf([good, good])).toEqual({ verdict: 'plays', reason: null });
    for (const runs of [[late, good], [good, late], [late, late], [good, good, late]]) expect(verdictOf(runs)).toEqual({ verdict: 'not finished', reason: left });
    for (const runs of [[bad, late], [late, bad], [bad, good]]) expect(verdictOf(runs)).toEqual({ verdict: 'does not play', reason: 'unsteady: one of two runs failed (it moved while paused)' });
    expect(verdictOf([bad, bad])).toEqual({ verdict: 'does not play', reason: 'it moved while paused' });
    expect(verdictOf([bad])).toEqual({ verdict: 'does not play', reason: 'it moved while paused' });
    expect(verdictOf([bad, { reason: 'another row went on playing' }])).toEqual({ verdict: 'does not play', reason: 'it moved while paused; then another row went on playing' });
    expect(verdictOf([late, good, bad])).toEqual({ verdict: 'does not play', reason: 'it moved while paused' });
    expect(verdictOf([])).toBe(null); // no run, no verdict
  });

  it('counts a control\'s time from where the page said that the turn before it was over', () => {
    const atTurn = turnClock(1000);
    expect(atTurn(null, 121_000)).toBe(120); // one control alone: all the time
    expect(atTurn({ home: [] }, 31_000)).toBe(30);
    expect(atTurn({ home: [[1, 0]] }, 41_000)).toBe(0);
    expect(atTurn({ home: [[1, 0]] }, 121_000)).toBe(80);
  });
});
