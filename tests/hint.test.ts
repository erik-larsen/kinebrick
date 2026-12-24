// The play hints (src/hint.ts): what it says a drag would move is what a small turn moves, the
// helper's copy of the mechanism gives the same answers, a part is named by the card's rows that move
// it, and the page's side asks what each row moves once, one question at a time.
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { askedOf, Carried, partsOf, revive, RowAsker, rowAsks, rowParts, RowsAt, wentAlong, wouldMove } from '../src/hint.ts';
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
    expect(at.names(kin, 354)).toEqual(['Rack and pinion steering']);
    expect(at.names(kin, 571)).toEqual(['Piston engine: 4 cylinders']);
    expect(at.names(kin, 340)).toEqual(['Free wheels', 'Rack and pinion steering']); // a front wheel: worked by one, moved by the other
    expect(at.names(kin, 342)).toEqual(['Rack and pinion steering', 'Free wheels']); // worked by neither
  });

  it('are, for a part no row names, those whose motion moves it, once that is found', () => {
    const found = new RowsAt(rows);
    const moves = partsOf(mech, new Set(hintOf(chassis, 354)));
    const between = [...moves].find((part) => found.names(kin, part).length === 0)!;
    expect(between).toBeGreaterThanOrEqual(0);
    found.add(rows[0], moves);
    expect(found.names(kin, between)).toEqual(['Rack and pinion steering']);
  });

  it('are none for the frame, and one name once for rows of the same name', () => {
    expect(at.names(kin, mech.bodies[0].parts.find((p) => !rows.some((r) => rowParts(mech, r).has(p)))!)).toEqual([]);
    expect(new RowsAt([rows[0], rows[0]]).names(kin, 354)).toEqual(['Rack and pinion steering']);
  });
});

describe('what is asked for a row', () => {
  const row = { n: 1, name: 'A', does: '', control: 7, others: [], moves: [[8, -1], [7, -1]] as [number, number][], stays: [] };
  const parts = (more: object) => rowAsks({ ...row, ...more }).map((ask) => ask.part);

  it('is each part Play works', () => {
    expect(parts({})).toEqual([7]);
    expect(parts({ together: [9] })).toEqual([7, 9]);
    expect(parts({ wheels: [7, 9, 10] })).toEqual([7, 9, 10]);
    const control = (part: number, held?: number[]) => ({ part, ref: '', reach: [0, 0], shows: [], held });
    expect(rowAsks({ ...row, controls: [control(7, [3]), control(9)] } as never)).toEqual([{ part: 7, held: [3] }, { part: 9, held: [] }]);
  });

  it('is the parts it is listed to move too, where first steps or the air come between', () => {
    expect(parts({ first: [{ control: 7, by: -16, slide: true }] })).toEqual([7, 8]);
    expect(parts({ air: true })).toEqual([7, 8]);
    expect(rowAsks({ ...row, air: true, held: [3], moves: [[8, 5]] })).toEqual([{ part: 7, held: [3] }, { part: 8, held: [3], listed: true, against: 5 }]);
  });

  it('is a listed part as it stands, with what it moves against frozen; for a part of the frame, all that moves against the other', () => {
    const { mech } = chassis;
    const kin = solver(chassis);
    const [wheel, steering, frame] = [340, 354, mech.bodies[0].parts[0]];
    expect(askedOf(kin, { part: wheel, held: [], against: steering, listed: true })).toEqual({ body: mech.bodyOf[wheel], against: null, frozen: [mech.bodyOf[steering]] });
    const asked = askedOf(kin, { part: frame, held: [], against: steering, listed: true });
    expect(asked).toEqual({ body: mech.bodyOf[steering], against: mech.bodyOf[steering], frozen: [] });
    expect(wouldMove(kin, asked.body, middle(chassis, steering), asked.against)).toContain(0);
  });

  it('is nothing where friction pins are freed first', () => expect(parts({ shift: [1] })).toEqual([]));
});

describe('asking the helper', () => {
  // Three rows of the 956, the second worked by two parts, and a helper that answers when told to.
  const row = (name: string, control: number, more = {}) => ({ n: 1, name, does: '', control, others: [], moves: [], stays: [], ...more });
  const rows = [row('a', 354, { held: [340] }), row('b', 340, { together: [342] }), row('c', 450, { lifted: true })];
  const { mech } = chassis;
  function asking(asked: any[] = rows) {
    const sent: any[] = [];
    let stops = 0;
    let started = 0;
    const helper = { postMessage: (m: any) => sent.push(m), onmessage: null as any, onerror: null as any, terminate: () => stops++ };
    const state = { kin: solver(chassis), busy: false };
    const found: [string, Set<number>][] = [];
    const asker = new RowAsker(asked, () => (started++, helper), () => (state.busy ? null : { kin: state.kin, steering: null, at: (part) => middle(chassis, part) }), (r, parts) => found.push([r.name, parts]));
    const questions = () => sent.filter((m) => m.body !== undefined);
    return { asker, helper, sent, questions, state, found, answer: () => helper.onmessage({ data: { moves: new Set([mech.bodyOf[354]]), ms: 1 } }), started: () => started, stops: () => stops };
  }

  it('starts it at the first question, asks one at a time, each once, and stops it after the last', () => {
    const t = asking();
    expect(t.started()).toBe(0);
    t.asker.ask();
    t.asker.ask();
    expect(t.questions().map((q) => q.body)).toEqual([mech.bodyOf[354]]);
    for (let k = 0; k < 4; k++) t.answer();
    expect(t.questions().map((q) => q.body)).toEqual([354, 340, 342, 450].map((part) => mech.bodyOf[part]));
    expect(t.found.map(([name]) => name)).toEqual(['a', 'b', 'b', 'c']);
    expect([...t.found[0][1]].sort()).toEqual([...mech.bodies[mech.bodyOf[354]].parts].sort());
    t.asker.ask();
    expect(t.questions().length).toBe(4);
    expect(t.sent.filter((m) => m.mech).length).toBe(1);
    expect([t.started(), t.stops()]).toEqual([1, 1]);
  });

  it("gives each question the row's held parts and lift", () => {
    const t = asking();
    t.asker.ask();
    for (let k = 0; k < 3; k++) t.answer();
    expect(t.questions().map((q) => q.frozen)).toEqual([[mech.bodyOf[340]], [], [], []]);
    expect(t.questions().map((q) => q.options.lifted)).toEqual([false, false, false, true]);
  });

  it('waits while something moves, and sends a mechanism read afresh', () => {
    const t = asking();
    t.asker.ask();
    t.state.busy = true;
    t.answer();
    expect(t.questions().length).toBe(1);
    t.state.busy = false;
    t.state.kin = new Kinematics({ ...chassis.mech });
    t.asker.ask();
    expect(t.questions().length).toBe(2);
    expect(t.sent.filter((m) => m.mech).length).toBe(2);
  });

  it('asks of a row worked by air with no cylinder held', () => {
    const t = asking([row('air', 340, { air: true }), row('b', 340)]);
    t.state.kin.holdByAir([chassis.mech.joints.findIndex((j) => j.kind === 'slide')]);
    t.asker.ask();
    t.answer();
    expect(t.questions().map((q) => q.state.airHeld.length)).toEqual([0, 1]);
  });

  it("asks for no listed part that the row's earlier answers move", () => {
    const more = [row('air', 340, { air: true, moves: [[354, -1], [450, -1], [342, -1]] })];
    const t = asking(more);
    t.asker.ask();
    for (let k = 0; k < 3; k++) t.answer(); // each: the steering wheel's body moves
    expect(t.questions().map((q) => q.body)).toEqual([340, 450, 342].map((part) => mech.bodyOf[part]));
    expect(t.stops()).toBe(1);
  });

  it('asks no more once the helper has failed', () => {
    const t = asking();
    t.asker.ask();
    t.helper.onerror({});
    t.asker.ask();
    expect([t.questions().length, t.started(), t.stops()]).toEqual([1, 1, 1]);
  });
});
