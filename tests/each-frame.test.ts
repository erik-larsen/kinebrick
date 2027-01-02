import { Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { motionOf } from '../scripts/drags/drag.ts';
import { EACH_FRAME } from '../scripts/drags/each-frame.ts';

// The script the Play test puts in the page, run here on a page of three parts: 0 the model's frame, 1 on
// body 1 and 2 on body 2, each part placed away from its body's middle.
const placed = [new Matrix4().setPosition(5, 0, 0), new Matrix4().makeRotationX(0.4).setPosition(0, 40, 0), new Matrix4().setPosition(0, 0, 60)];
const turned = (degrees: number) => new Matrix4().makeRotationZ((degrees * Math.PI) / 180);

function page() {
  const read = (bodyOf: number[], built: Matrix4[]) => ({ mech: { bodyOf }, kin: { poses: bodyOf.map(() => new Matrix4()), jointAngles: [0, 0], parentLink: (body: number) => (body > 0 ? { joint: body === bodyOf[1] ? 0 : 1, parent: 0 } : null), housing: () => 0 }, built });
  let now = read([0, 1, 2], placed);
  const w: any = {
    kbFrames: { onFrame: null },
    kinebrick: {
      get mech() { return now.mech; },
      get kin() { return now.kin; },
      matrices: () => now.built.map((m, part) => now.kin.poses[now.mech.bodyOf[part]].clone().multiply(m)),
      interaction: { startMotor: (part: number) => `started ${part}`, startAir: () => null, startSpring: () => null },
    },
  };
  new Function('window', `return ${EACH_FRAME}`)(w);
  return {
    w,
    pose: (body: number, m: Matrix4) => (now.kin.poses[body] = m),
    // The mechanism read afresh where the parts now stand, with its bodies numbered otherwise.
    readAgain: (bodyOf: number[]) => (now = read(bodyOf, w.kinebrick.matrices())),
    turn: (angle: number) => (now.kin.jointAngles[0] = angle),
    frame: () => w.kbFrames.onFrame?.(),
  };
}

describe('how far the parts that should stay go in any one frame', () => {
  it('keeps a swing of three frames, as motionOf measures it, from the start of the motor on', () => {
    const { w, pose, frame } = page();
    w.kbEach.watch([[1, -1], [2, -1]]);
    pose(1, turned(30)); // before the motor starts: where it stands then is what counts
    frame();
    expect(w.kinebrick.interaction.startMotor(7)).toBe('started 7');
    const before = w.placesAtStart.map((m: Matrix4) => m.toArray());
    for (const degrees of [31.5, 32.5, 35.5, 30, 30]) {
      pose(1, turned(degrees));
      frame();
      if (degrees !== 35.5) continue;
      const now = w.kinebrick.matrices().map((m: Matrix4) => m.toArray());
      const { ldu, degrees: angle } = motionOf(before[0], before[1], now[0], now[1]);
      expect(angle).toBeCloseTo(5.5, 6);
      expect(ldu).toBeGreaterThan(3);
    }
    const [[most, frames], still] = w.kbEach.stop();
    expect(most).toBeCloseTo(5.5, 6);
    expect(frames).toBe(3);
    expect(still[0]).toBeCloseTo(0, 6);
    expect(still[1]).toBe(0);
    expect(w.kbFrames.onFrame).toBe(null);
  });

  it('begins at once where it is asked to, and keeps the furthest in LDU and in degrees apart', () => {
    const { w, pose, frame } = page();
    w.kbEach.watch([[1, -1]]);
    w.kbEach.begin();
    const before = w.placesAtStart.map((m: Matrix4) => m.toArray());
    let furthest = { ldu: 0, degrees: 0 };
    for (const degrees of [2, 7, -4, 0]) {
      pose(1, turned(degrees));
      frame();
      const now = w.kinebrick.matrices().map((m: Matrix4) => m.toArray());
      const at = motionOf(before[0], before[1], now[0], now[1]);
      furthest = { ldu: Math.max(furthest.ldu, at.ldu), degrees: Math.max(furthest.degrees, at.degrees) };
    }
    const [[most, , ldu, degrees]] = w.kbEach.stop();
    expect(degrees).toBeCloseTo(7, 6);
    expect(degrees).toBeCloseTo(furthest.degrees, 6);
    expect(ldu).toBeCloseTo(furthest.ldu, 6);
    expect(most).toBe(Math.max(ldu, degrees));
  });

  it('goes on with another part of the frame where freed pins take the first one out of it', () => {
    const { w, pose, readAgain, frame } = page();
    readAgain([0, 0, 1]);
    w.kbEach.watch([[2, -1]]);
    w.kbEach.begin();
    readAgain([2, 0, 1]); // the pins freed: part 0 swings off, part 2 stands
    pose(2, new Matrix4().setPosition(0, 30, 0));
    frame();
    pose(1, new Matrix4().setPosition(0, 0, 4));
    frame();
    const [[most]] = w.kbEach.stop();
    expect(most).toBeCloseTo(4, 6);
  });

  it('keeps a place that is no number out of its figures, and counts the frames that had one', () => {
    const { w, pose, frame } = page();
    w.kbEach.watch([[1, -1]]);
    w.kbEach.begin();
    for (const at of [3, NaN, 5]) {
      pose(1, new Matrix4().setPosition(0, 0, at));
      frame();
    }
    const [[most, , ldu, , noNumber]] = w.kbEach.stop();
    expect([most, ldu, noNumber]).toEqual([5, 5, 1]);
  });

  it('names a part of each body that had a frame without a place, listed or not, and forgets them for the next row', () => {
    const { w, pose, frame } = page();
    w.kbEach.watch([[1, -1]]);
    w.kbEach.begin();
    frame();
    expect(w.kbEach.lost()).toEqual([]);
    pose(2, new Matrix4().setPosition(0, NaN, 0)); // on no list, as the output of a motor is
    frame();
    pose(2, new Matrix4());
    frame();
    expect(w.kbEach.stop()[0][4]).toBe(0);
    expect(w.kbEach.lost()).toEqual([2]);
    w.kbEach.watch([[1, -1]]);
    expect(w.kbEach.lost()).toEqual([]);
  });

  it('measures against the part named, and on through a new reading of the mechanism', () => {
    const { w, pose, readAgain, frame } = page();
    w.kbEach.watch([[1, 2], [1, -1]]);
    w.kinebrick.interaction.startAir(3);
    for (const body of [1, 2]) pose(body, new Matrix4().setPosition(0, 0, 9)); // both go together
    frame();
    readAgain([0, 2, 1]);
    frame();
    const [together, alone] = w.kbEach.stop();
    expect(together[0]).toBeCloseTo(0, 6);
    expect(alone[0]).toBeCloseTo(9, 6);
    expect(alone[1]).toBe(3); // the two frames, and the look as it stops
  });

  it('keeps how far a control turned, whole turns too, and on through a new reading', () => {
    const { w, turn, readAgain, frame } = page();
    turn(1); // before the motor starts
    w.kbEach.watch([], [1, 2]);
    w.kinebrick.interaction.startMotor(1);
    for (const angle of [4, 9, 8]) {
      turn(angle);
      frame();
    }
    readAgain([0, 2, 1]); // its angles count from here
    frame();
    for (const angle of [1, 3, -20]) {
      turn(angle);
      frame();
    }
    w.kbEach.stop();
    // Up 8, back 1, on to 10, then back to 13 the other way.
    expect(w.kbEach.turned()).toEqual([[1, 13], [2, 0]]);
  });

  it('keeps where a pushed control turns back, by its pose, on through a new reading and after the stop', () => {
    const { w, pose, readAgain, frame } = page();
    // Its joint reads 0 throughout, as a loose pin's does.
    const to = (radians: number) => (pose(1, new Matrix4().makeRotationZ(radians)), frame());
    w.kbEach.watch([], [], [[1, 0.05], [2, 0.05]]);
    w.kinebrick.interaction.startMotor(1);
    for (const a of [0.2, 0.7, 0.68, 0.71, 0.6, 0, -1, -2.5, -4, -3.9]) to(a); // a hair back is no end; past half a turn
    expect(w.kbEach.ends()).toEqual([[1, [expect.closeTo(0.71, 6), expect.closeTo(-4, 6)], expect.closeTo(-3.9, 6)], [2, [], 0]]);
    w.kbEach.stop();
    readAgain([0, 1, 2]); // read where it stands: its poses begin again
    w.kinebrick.interaction.startMotor(1); // its next round, counted from where the first began
    for (const a of [2, 3.9 + 0.5]) to(a);
    to(3.9);
    expect(w.kbEach.ends()[0][1].map((x: number) => +x.toFixed(6))).toEqual([0.71, -4, 0.5]);
    w.kbEach.done();
    expect(w.kbFrames.onFrame).toBe(null);
  });

  it('sees a place that is no number in the rounds after the stop too, and keeps the ends of a control that had one', () => {
    const { w, pose, frame } = page();
    const to = (radians: number) => (pose(1, new Matrix4().makeRotationZ(radians)), frame());
    const nowhere = new Matrix4().setPosition(0, NaN, 0);
    w.kbEach.watch([[2, -1]], [], [[1, 0.05]]);
    w.kinebrick.interaction.startMotor(1);
    for (const a of [0.3, 0.7, 0.5]) to(a);
    w.kbEach.stop();
    expect(w.kbEach.lost()).toEqual([]);
    pose(2, nowhere); // a listed part, for one frame of the second round
    frame();
    pose(2, new Matrix4());
    for (const a of [0, -0.4]) to(a);
    expect(w.kbEach.lost()).toEqual([2]);
    pose(1, nowhere); // the pushed control itself
    frame();
    for (const a of [0, 0.6, 0.4]) to(a);
    expect(w.kbEach.ends()[0][1].map((x: number) => +x.toFixed(6))).toEqual([0.7, -0.4, 0.6]);
    expect(w.kbEach.lost()).toEqual([2, 1]);
  });

  it('sees a place that is no number as a motor starts, before a frame is drawn', () => {
    const { w, pose, frame } = page();
    w.kbEach.watch([], [], [[1, 0.05]]);
    pose(1, new Matrix4().setPosition(0, NaN, 0));
    w.kinebrick.interaction.startMotor(1);
    pose(1, new Matrix4());
    frame();
    expect(w.kbEach.lost()).toEqual([1]);
  });

  it('keeps the ends of a control in its own turns alone, and home as the other end of one that goes one way', () => {
    const { w, pose, frame } = page();
    const to = (one: number, other: number) => (pose(1, new Matrix4().makeRotationZ(one)), pose(2, new Matrix4().makeRotationZ(other)), frame());
    w.kbEach.watch([], [], [[1, 0.02], [2, 0.02]]);
    for (let round = 0; round < 3; round++) {
      w.kinebrick.interaction.startMotor(1); // both ways, and moves the other
      for (const a of [0.15, 0.3, 0.1, -0.2, 0]) to(a, a / 2);
      w.kinebrick.interaction.startMotor(2); // one way, and moves the first
      for (const a of [0.2, 0.4, 0.2, 0]) to(-a, a);
    }
    w.kinebrick.interaction.startMotor(1);
    const [[, one], [, other]] = w.kbEach.ends();
    expect(one.map((x: number) => +x.toFixed(6))).toEqual([0.3, -0.2, 0.3, -0.2, 0.3, -0.2]);
    expect(other.map((x: number) => +x.toFixed(6))).toEqual([0.4, 0, 0.4, 0, 0.4, 0]);
  });

  it('gives nothing where no motor started', () => {
    const { w, frame } = page();
    w.kbEach.watch([[1, -1]]);
    frame();
    expect(w.kbEach.stop()).toBe(null);
  });
});
