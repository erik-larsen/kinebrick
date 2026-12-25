// The play hints (src/hint.ts): what it says a drag would move is what a small turn moves, the
// helper's copy of the mechanism gives the same answers, and the page's side asks one question at a
// time, keeps the answers that still hold, and stops asking where they come too late.
import { Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { Carried, HELPER_IDLE, HintAsker, revive, rowParts, RowsAt, SLOW_ANSWER, SLOW_ANSWERS, wentAlong, wouldMove } from '../src/hint.ts';
import { Kinematics } from '../src/kinematics.ts';

const chassis = await loadModel('models/956-Auto Chassis.mpd', false);
const engine = await loadModel('models/858-Auto Engines-V-6 Engine.mpd', false);
type Model = typeof chassis;

const solver = ({ mech, kin }: Model) => {
  const own = new Kinematics(mech);
  own.scrub = kin.scrub;
  return own;
};
const middle = ({ parts }: Model, part: number) => new Vector3().setFromMatrixPosition(parts[part].matrix);
const sorted = (bodies: Iterable<number>) => [...bodies].sort((a, b) => a - b);
const hintOf = (model: Model, part: number, kin = solver(model)) => sorted(wouldMove(kin, model.mech.bodyOf[part], middle(model, part)));

// What a turn of the part's joint by `angle` moves, what a drag of it doesn't need held.
function turned(model: Model, part: number, angle: number) {
  const kin = solver(model);
  const body = model.mech.bodyOf[part];
  const { joint } = kin.parentLink(body)!;
  const from = kin.poses.map((pose) => pose.clone());
  kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(joint) !== null, joint);
  expect(Math.abs(kin.turnJoint(joint, angle))).toBeGreaterThan(angle / 2);
  return sorted(wentAlong(kin, body, from, 1e-5));
}

describe('what a drag would move', () => {
  it.each([
    ["the 956's steering wheel", chassis, 354],
    ["the 956's left rear wheel", chassis, 340],
    ["the 858 V6's crank", engine, 133],
  ] as [string, Model, number][])('%s: the bodies a small turn moves', (_, model, part) => {
    const hint = hintOf(model, part);
    expect(hint).toContain(model.mech.bodyOf[part]);
    expect(hint.length).toBeGreaterThan(1);
    expect(hint).toEqual(turned(model, part, 0.05));
  });

  it("lights the 858 V6's pistons with its crank", () => {
    const hint = hintOf(engine, 133);
    for (const piston of [16, 20, 24, 28, 32, 36]) expect(hint).toContain(engine.mech.bodyOf[piston]);
  });

  it("doesn't light the car with a wheel that rolls it", () => {
    expect(hintOf(chassis, 340)).not.toContain(0);
  });

  it('says nothing of a frame or a frozen body, and leaves the solver as it was', () => {
    const kin = solver(chassis);
    const wheel = chassis.mech.bodyOf[340];
    expect(wouldMove(kin, 0, new Vector3()).size).toBe(0);
    const before = kin.snapshot();
    wouldMove(kin, wheel, middle(chassis, 340));
    expect(kin.snapshot()).toEqual(before);
    kin.toggleFreeze(wheel);
    expect(wouldMove(kin, wheel, middle(chassis, 340)).size).toBe(0);
  });

  it('is the same from the copy the helper gets', () => {
    for (const [model, part] of [[chassis, 354], [chassis, 340], [engine, 133]] as [Model, number][]) {
      const copy = new Kinematics(revive(structuredClone(model.mech)), structuredClone(model.kin.options));
      copy.restore(revive(structuredClone(model.kin.snapshot())));
      copy.scrub = model.kin.scrub;
      expect(hintOf(model, part, copy)).toEqual(hintOf(model, part));
    }
  });
});

describe('what is kept', () => {
  it('is dropped at a freeze, a change of the scrub, and a new reading', () => {
    const carried = new Carried();
    const kin = solver(chassis);
    const keep = () => carried.of(kin).set(3, new Set([3]));
    keep();
    expect(carried.of(kin).has(3)).toBe(true);
    kin.toggleFreeze(5);
    expect(carried.of(kin).has(3)).toBe(false);
    keep();
    kin.scrub += 0.1;
    expect(carried.of(kin).has(3)).toBe(false);
    keep();
    expect(carried.of(new Kinematics({ ...chassis.mech })).size).toBe(0);
  });
});

describe("a card row's parts", () => {
  const { mech } = chassis;
  it("are the control and the parts it moves, each with its body, but not the frame's", () => {
    const lit = rowParts(mech, { control: 354, moves: [[342, -1], [340, -1]] });
    for (const part of [354, 342, 340]) for (const p of mech.bodies[mech.bodyOf[part]].parts) expect(lit.has(p)).toBe(true);
    const framePart = mech.bodies[0].parts[0];
    expect([...rowParts(mech, { control: framePart, moves: [] })]).toEqual([framePart]);
  });

  it('are a motor alone, not what it is fixed to, which stands still as its shaft turns', () => {
    const roles = mech.roles.map((role, part) => (part === 354 ? 'motor' : role));
    expect([...rowParts({ ...mech, roles }, { control: 354, moves: [] })]).toEqual([354]);
  });

  it('are the named parts alone where friction pins are freed first', () => {
    expect([...rowParts(mech, { control: 354, moves: [], shift: [1] })]).toEqual([354]);
  });
});

describe("the card's rows a part belongs to", () => {
  const { mech } = chassis;
  const row = (name: string, control: number, moves: number[], more = {}) => ({ n: 1, name, does: '', control, others: [], stays: [], moves: moves.map((p): [number, number] => [p, -1]), ...more });
  // As the 956's list has them, in the card's order: the steering, the engine and the free wheels.
  const rows = [row('Rack and pinion steering', 354, [342, 340, 295]), row('Piston engine: 4 cylinders', 450, [571, 577]), row('Free wheels', 340, [], { wheels: [340, 342] })];
  const at = new RowsAt(rows);
  const kin = solver(chassis);

  it('are those that name it or its body, the ones it works first', () => {
    expect(at.names(kin, 354, null)).toEqual(['Rack and pinion steering']);
    expect(at.names(kin, 571, null)).toEqual(['Piston engine: 4 cylinders']);
    expect(at.names(kin, 340, null)).toEqual(['Free wheels', 'Rack and pinion steering']); // a front wheel: worked by one, moved by the other
    expect(at.names(kin, 342, null)).toEqual(['Rack and pinion steering', 'Free wheels']); // worked by neither
  });

  it('are, for a part no row names, those whose control a drag of it would move, once that is known', () => {
    const between = mech.bodyOf.findIndex((body, part) => at.names(kin, part, null).length === 0 && kin.parentLink(body) !== null && hintOf(chassis, part).includes(mech.bodyOf[354]));
    expect(between).toBeGreaterThanOrEqual(0);
    expect(at.names(kin, between, null)).toEqual([]);
    expect(at.names(kin, between, new Set(hintOf(chassis, between)))).toContain('Rack and pinion steering');
  });

  it('are none for the frame, and one name once for rows of the same name', () => {
    expect(at.names(kin, mech.bodies[0].parts.find((p) => !rows.some((r) => rowParts(mech, r).has(p)))!, new Set())).toEqual([]);
    expect(new RowsAt([rows[0], rows[0]]).names(kin, 354, null)).toEqual(['Rack and pinion steering']);
  });
});

describe('asking the helper', () => {
  // A helper that answers when told to.
  function asking() {
    const sent: any[] = [];
    let stops = 0;
    const helper = { postMessage: (m: any) => sent.push(m), onmessage: null as any, onerror: null as any, terminate: () => stops++ };
    const carried = new Carried();
    const state = { kin: solver(chassis), steering: null };
    let shown = 0;
    let started = 0;
    const asker = new HintAsker(() => (started++, helper), () => state, carried, () => shown++);
    const answer = (ms = 1) => helper.onmessage({ data: { moves: new Set([1]), ms } });
    const bodies = () => sent.filter((m) => m.body !== undefined).map((m) => m.body);
    return { asker, answer, sent, bodies, carried, state, shown: () => shown, started: () => started, stops: () => stops };
  }
  const at = new Vector3();

  it('starts it at the first question, sends the mechanism once, and never asks what is known', () => {
    const t = asking();
    expect(t.started()).toBe(0);
    t.asker.ask(1, at);
    t.answer();
    t.asker.ask(1, at);
    t.asker.ask(2, at);
    expect(t.started()).toBe(1);
    expect(t.sent.filter((m) => m.mech).length).toBe(1);
    expect(t.bodies()).toEqual([1, 2]);
    expect(t.shown()).toBe(1);
  });

  it('asks one at a time, and then only the latest of those that waited', () => {
    const t = asking();
    for (const body of [1, 2, 3, 4]) t.asker.ask(body, at);
    expect(t.bodies()).toEqual([1]);
    t.answer();
    expect(t.bodies()).toEqual([1, 4]);
    t.asker.ask(5, at);
    t.asker.forget();
    t.answer();
    expect(t.bodies()).toEqual([1, 4]);
  });

  it('lets go an answer for a mechanism read afresh, or with other parts frozen', () => {
    const t = asking();
    t.asker.ask(1, at);
    t.state.kin = new Kinematics({ ...chassis.mech });
    t.answer();
    t.asker.ask(1, at);
    t.state.kin.toggleFreeze(5);
    t.answer();
    expect(t.shown()).toBe(0);
    expect(t.carried.of(t.state.kin).size).toBe(0);
    expect(t.sent.filter((m) => m.mech).length).toBe(2);
  });

  it('asks no more after its third late answer', () => {
    const t = asking();
    for (let body = 1; body <= SLOW_ANSWERS; body++) {
      expect(t.asker.stopped).toBe(false);
      t.asker.ask(body, at);
      t.answer(SLOW_ANSWER + 1);
    }
    expect(t.asker.stopped).toBe(true);
    expect(t.stops()).toBe(1);
    t.asker.ask(20, at);
    expect(t.bodies()).toEqual([1, 2, 3]);
  });

  it('stops it a minute after its last answer, never while it is asked, and starts it again at the next question', () => {
    vi.useFakeTimers();
    try {
      const t = asking();
      t.asker.ask(1, at);
      vi.advanceTimersByTime(2 * HELPER_IDLE); // still at work
      expect(t.stops()).toBe(0);
      t.answer();
      vi.advanceTimersByTime(HELPER_IDLE - 1);
      t.asker.ask(2, at); // a question begins the minute afresh
      t.answer();
      vi.advanceTimersByTime(HELPER_IDLE - 1);
      expect(t.stops()).toBe(0);
      vi.advanceTimersByTime(1);
      expect(t.stops()).toBe(1);
      t.asker.ask(3, at);
      expect(t.started()).toBe(2);
      expect(t.sent.filter((m) => m.mech).length).toBe(2); // the mechanism is sent again
      expect(t.bodies()).toEqual([1, 2, 3]);
    } finally {
      vi.useRealTimers();
    }
  });
});
