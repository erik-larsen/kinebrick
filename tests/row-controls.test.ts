// A card row of several controls, each worked there and back in turn (src/row-controls.ts): which of its
// controls play, on one row of each kind. Each control is turned here as the motor turns it, with no
// collision test and no page.
import { existsSync, readFileSync } from 'node:fs';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Kinematics } from '../src/kinematics.ts';
import { type PanelRow, panelsOf, type RowControl } from '../src/panel-rows.ts';
import { areWheels, controlsInTurn, homeAgain, legOver, newRound, reachOf, room, toEnd } from '../src/row-controls.ts';

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

// A row as the card would have it, whatever the panel test says of it.
function rowOf(set: string, n: number): { row: PanelRow; file: string } {
  const record = read(`data/sets/${set}.json`);
  const viewer = { functions: record.curated.functions.map((_: unknown, i: number) => ({ function: i + 1, verdict: 'shown' })) };
  for (const [file, panel] of panelsOf(set, record, viewer, [], read('data/mechanisms.json').kinds, 'all')) {
    const row = panel.rows.find((r) => r.n === n);
    if (row) return { row, file };
  }
  throw new Error(`${set} has no row ${n}`);
}

describe("the word in a row's note", () => {
  it('is Wheel where the controls are wheels or tyres, by their titles', () => {
    expect(areWheels(['Wheel Rim 14 x 18 with Axlehole', 'Tyre 14/ 43 x 30 with Grooved Tread'])).toBe(true);
    expect(areWheels(['13971', 'Wheel Rim 8 x 11.2 with Centre Groove', ''])).toBe(true); // a part without a title
    expect(areWheels(['Wheel Rim 14 x 18 with Axlehole', 'Technic Gear 24 Tooth'])).toBe(false);
    expect(areWheels(['Technic Knob Wheel', 'Technic Beam 3'])).toBe(false);
    expect(areWheels(['', '13971'])).toBe(false);
  });
});

describe('one control there and back', () => {
  const play = (reach: [number, number], step: number, stopAt = Infinity) => {
    const round = newRound(reach);
    const places: number[] = [];
    let way = Math.sign(step);
    for (let i = 0; i < 1000 && round.leg < 3; i++) {
      const asked = room(round, way * Math.abs(step));
      const went = Math.sign(asked) * Math.min(Math.abs(asked), Math.max(0, stopAt - way * round.at));
      if (legOver(round, went, went !== asked)) {
        places.push(Math.round(round.at * 1e6) / 1e6);
        way = -way;
      }
    }
    return places;
  };
  it('goes to its end one way, to its end the other way, and back', () => {
    expect(play([-0.5, 1.5], 0.4)).toEqual([1.5, -0.5, 0]);
    expect(play([-0.5, 1.5], -0.4)).toEqual([-0.5, 1.5, 0]);
  });
  it('turns back where it meets something before its end', () => {
    expect(play([-1.5, 1.5], 0.4, 1)).toEqual([1, -1, 0]);
  });
  it('built at one end of its travel, goes to the other and back', () => {
    expect(play([0, 1.5], 0.4)).toEqual([1.5, 0, 0]);
  });
  // A push has no angle to ask room for: which way its joint goes is known once it has moved. Refused at
  // once, as it stands at its end, it moves in its second leg (the 8865's p21).
  it('refused at once, goes the other way to its end, and home', () => {
    for (const way of [1, -1]) {
      const round = newRound(way > 0 ? [-0.02, 0.43] : [-0.43, 0.02]);
      expect(toEnd(round, 0)).toBe(Infinity);
      expect(legOver(round, 0, true)).toBe(true);
      expect(toEnd(round, way * 0.1)).toBeCloseTo(0.33, 9);
      expect(legOver(round, way * 0.4, false)).toBe(false);
      expect(legOver(round, way * 0.01, true)).toBe(true); // it runs into something a little before its end
      expect(toEnd(round, way * -0.4)).toBeCloseTo(0.01, 9);
      expect(legOver(round, way * -0.4, false)).toBe(false);
      expect(legOver(round, way * -0.01, false)).toBe(true);
      expect([round.leg, Math.abs(round.at) < 1e-9]).toEqual([3, true]);
    }
  });
  // A way the check was not stopped: on until it stops, or until all it shows is back where it began.
  const control = (open?: [boolean, boolean]) => ({ part: 1, ref: 'p1', reach: [-0.3, 1.5] as [number, number], open, shows: [[1, -1]] as [number, number][] });
  it('goes on past where the check gave up, to where it stops, and as far as the check where that was stopped', () => {
    expect(play(reachOf(control([false, true]), false), 0.4, 4.2)).toEqual([4.2, -0.3, 0]);
    expect(play(reachOf(control([false, true]), true), 0.4, 4.2)).toEqual([1.5, -0.3, 0]); // a slide
    expect(play(reachOf(control(), false), 0.4, 4.2)).toEqual([1.5, -0.3, 0]);
  });
  // It shows a part that turns once in five of its own turns, and goes round in a circle or turns where it is.
  it.each([['back where it began', 100, 5], ['a quarter round where it is', 0, 2]])('turning without end, is done once what it shows is %s', (_, circle, turns) => {
    let at = 0;
    const seen = homeAgain<number>([[1, -1]], () => at / 5, (a, b) => { const d = Math.abs(a - b) % (2 * Math.PI); return (Math.min(d, 2 * Math.PI - d) * 180) / Math.PI; }, (a, b) => circle * Math.abs(2 * Math.sin((a - b) / 2)));
    const round = newRound(reachOf(control([true, true]), false), seen.home);
    let steps = 0;
    for (let over = false; !over && steps < 1000; steps++) {
      const went = room(round, 0.4);
      at += went;
      seen.look();
      over = legOver(round, went, false);
    }
    expect(round.leg).toBe(3);
    expect(at).toBeCloseTo(turns * 2 * Math.PI, 6);
  });
});

describe('the account of a row played in turn', () => {
  it('keeps how far from where it began each control ended', () => {
    const control = (part: number): RowControl => ({ part, ref: `p${part}`, reach: [0, 1], shows: [[part, -1]] });
    const inTurn = controlsInTurn([control(7), control(9)], () => 0, () => 0);
    inTurn.ended(0);
    inTurn.next();
    inTurn.ended(58.5);
    inTurn.next();
    inTurn.ended(0.2);
    expect(inTurn.account()).toEqual({ played: [7, 9], now: 7, rounds: 1, home: [[7, 0], [9, 58.5], [7, 0.2]], blocked: [] });
  });

  // The 8245's arm, held between its own stop and the buggy: 0.04 radians of the 2.9 its check turned it.
  it('keeps which controls ran into something both ways, and forgets one that swings again', () => {
    const control = (part: number): RowControl => ({ part, ref: `p${part}`, reach: [-1.4, 1.5], shows: [[part, -1]] });
    const inTurn = controlsInTurn([control(242), control(246)], () => 0, () => 0);
    const [own, buggy]: [number, number][] = [[244, 249], [38, 244]];
    inTurn.ended(0, [{ at: -0.009, met: own }, { at: 0.029, met: buggy }]);
    inTurn.next();
    expect([inTurn.note(), inTurn.account().blocked]).toEqual(['2 of 2 playing. 1 of 2 ran into something, both ways', [{ part: 242, met: [own, buggy] }]]);
    // An arm that swings as far as it should, contacts at both its ends.
    inTurn.ended(0, [{ at: -1.4, met: own }, { at: 1.5, met: buggy }]);
    inTurn.next();
    expect(inTurn.note()).toBe('1 of 2 playing. 1 of 2 ran into something, both ways');
    // At an end where nothing says what it met, what was known stays.
    inTurn.ended(0, [{ at: -0.009, met: null }, { at: 0.029, met: buggy }]);
    expect(inTurn.account().blocked).toHaveLength(1);
    inTurn.ended(0, [{ at: -1.4, met: own }, { at: 0.5, met: null }]);
    expect([inTurn.note(), inTurn.allStill()]).toEqual(['1 of 2', false]);
  });

  it('forgets a control that has gone a whole turn, which nothing stopped', () => {
    const wheel: RowControl = { part: 7, ref: 'p7', reach: [-1.5, 1.5], shows: [[7, -1]] };
    const inTurn = controlsInTurn([wheel, { ...wheel, part: 9 }], () => 0, () => 0);
    inTurn.ended(0, [{ at: 0, met: [7, 1] }, { at: 0.01, met: [7, 2] }]);
    expect(inTurn.account().blocked).toHaveLength(1);
    inTurn.ended(0, []);
    expect(inTurn.account().blocked).toEqual([]);
  });

  it('knows when none of its controls can move at all', () => {
    const control = (part: number): RowControl => ({ part, ref: `p${part}`, reach: [0, 1], shows: [[part, -1]] });
    const inTurn = controlsInTurn([control(7), control(9)], () => 0, () => 0);
    for (const part of [7, 9]) {
      expect(inTurn.allStill()).toBe(false);
      inTurn.ended(0, [{ at: 0, met: [part, 1] }, { at: 0, met: [part, 2] }]);
      inTurn.next();
    }
    expect([inTurn.allStill(), inTurn.note()]).toEqual([true, '1 of 2 playing. 1, 2 of 2 ran into something, both ways']);
  });
});

// The controls a row plays, by number in its list: those of the first round.
async function played(set: string, n: number) {
  const { row, file } = rowOf(set, n);
  const model = await loadModel(file, true);
  const { kin: loaded, parts } = model;
  // Its friction pins freed, as Play frees them.
  const mech = row.shift ? model.read(parts, new Set(row.shift)).mech : model.mech;
  const kin = new Kinematics(mech, { lifted: !!row.lifted });
  kin.scrub = loaded.scrub;
  const at = (i: number) => kin.poses[mech.bodyOf[i]].clone().multiply(parts[i].matrix);
  const placeOf = (part: number, against: number) => at(against < 0 ? mech.bodies[0].parts[0] : against).invert().multiply(at(part));
  const far = (a: Matrix4, b: Matrix4) => {
    const turn = new Quaternion().setFromRotationMatrix(a.clone().invert().multiply(b));
    return Math.max(new Vector3().setFromMatrixPosition(a).distanceTo(new Vector3().setFromMatrixPosition(b)), (2 * Math.acos(Math.min(1, Math.abs(turn.w))) * 180) / Math.PI);
  };
  const controls = row.controls!;
  const inTurn = controlsInTurn(controls, placeOf, far);
  for (let c = controls[0]; inTurn.account().rounds === 0; c = inTurn.next()) {
    kin.frozen = new Set((c.held ?? []).map((p) => mech.bodyOf[p]));
    const body = mech.bodyOf[c.part];
    const joint = kin.parentLink(body)!.joint;
    const round = newRound(c.reach);
    let way = c.way ?? 1;
    for (let i = 0; i < 500 && round.leg < 3; i++) {
      kin.drag.turning = { grabbed: body, joint };
      kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
      const asked = room(round, way * 0.1);
      const went = asked ? kin.turnJoint(joint, asked, () => true) : 0;
      kin.letGoAfterDrag();
      inTurn.look();
      if (legOver(round, went, Math.abs(went - asked) > 1e-9)) way = -way;
    }
    if (inTurn.firstShowsAll()) return [1];
  }
  return inTurn.account().played.map((part) => controls.findIndex((c) => c.part === part) + 1);
}

describe.skipIf(!existsSync('omr') || !existsSync('ldraw/parts'))('which controls of a row play', () => {
  const rows: [string, number, string, number[]][] = [
    ['42053-1', 8, 'each moves a listed part of its own', [1, 2]],
    ['8012-1', 6, 'twelve leg joints, each its own', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
    ['8063-1', 8, 'two gears that move the same parts', [1]],
    ['42123-1', 3, 'no listed parts: two doors', [1, 2]],
    ['42032-1', 4, 'no listed parts: two tracks that go round together', [1]],
    ['8859-1', 5, 'no listed parts: two wheels that go round together', [1]],
  ];
  it.each(rows)('%s function %i: %s', async (set, n, _, expected) => {
    expect(await played(set, n)).toEqual(expected);
  }, 300_000);
});
