import { Matrix4, Vector3 } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { keepAtRelease } from '../scripts/drags/drag.ts';
import { cameHome, pullHome, pullLines, pullsOf, shareHome, stayed } from '../scripts/drags/pull-home.ts';

afterEach(() => { for (const name of ['window', 'location', 'requestAnimationFrame']) delete (globalThis as any)[name]; });

const DEGREE = Math.PI / 180;

// A page with one lever, part 1, on a hinge about z, which the way out left at 40 degrees. The hand's push takes it by
// `answers` in turn: how far the lever turns, in degrees. `log` holds what the measure did, and `asked` what it asked
// the solver, each in order.
function pageOf(answers: number[], { held = 1, over = false, at = 40, afresh = false } = {}) {
  const log: string[] = [];
  let mech: any = { bodyOf: [0, 1], joints: [{ kind: 'revolute', bodyA: 0, bodyB: 1, from: new Vector3(), to: new Vector3(0, 0, 1) }] };
  const kin: any = {
    jointAngles: [at * DEGREE],
    poses: [new Matrix4(), new Matrix4()],
    parentLink: (body: number) => (log.push('solver'), body === 1 ? { joint: 0, parent: 0 } : null),
    jointMotion: () => (log.push('solver'), [1]),
    pointVelocity: (_: unknown, body: number, p: Vector3) => (body === 1 ? new Vector3(-p.y, p.x, 0) : new Vector3()),
    snapshot: () => kin.jointAngles.slice(),
    restore: (was: number[]) => { log.push('put back'); kin.jointAngles = was.slice(); },
  };
  const place = () => new Matrix4().makeRotationZ(kin.jointAngles[0]).multiply(new Matrix4().makeTranslation(100, 0, 0));
  const camera = { position: new Vector3() };
  const k: any = {
    get mech() { return mech; }, kin, parts: [{ name: 'frame.dat' }, { name: '1.dat' }], matrices: () => [new Matrix4(), place()],
    setup: { camera, onMoved: () => {}, ldrawSpace: { matrixWorld: new Matrix4() }, renderer: { domElement: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 2, height: 2 }) } } },
    interaction: { hitAt: () => (over ? { part: 0, point: new Vector3() } : { part: 1, point: new Vector3().setFromMatrixPosition(place()) }), dragState: () => ({ part: held }) },
  };
  (Vector3.prototype as any).project = function () { return this; };
  Object.assign(globalThis, { location: { search: '' }, requestAnimationFrame: (f: () => void) => f() });
  (globalThis as any).window = Object.assign(globalThis, { kinebrick: k, addEventListener: () => {}, atRelease: null });
  const stroke = async (kind: string) => {
    log.push(kind);
    kin.jointAngles[0] += (answers.shift() ?? 0) * DEGREE;
    if (afresh) mech = { ...mech };
    keepAtRelease();
    log.push('let go');
  };
  const where = async () => [[place().elements[12], place().elements[13], kin.jointAngles[0]]];
  const v: any = {
    measures: true, pointer: () => [0, 0], letGoDone: async () => {}, stops: async () => [], where, centreOf: async () => [0, 0],
    page: { evaluate: async (work: (given: any) => unknown, given: unknown) => work(given), waitForTimeout: async () => {} },
    aim: async () => !over,
    press: async () => { log.push('press'); },
    push: (dx: number, dy: number) => (v.pushes.push([dx, dy]), stroke('push')), turn: () => stroke('turn'), follow: () => stroke('arc'), pushes: [],
    moved: async (_: number[], [was]: number[][]) => {
      const [now] = await where();
      return [{ part: 1, ldu: Math.hypot(now[0] - was[0], now[1] - was[1]), degrees: Math.abs(now[2] - was[2]) / DEGREE, moved: true }];
    },
  };
  // The way out began at 0 degrees.
  const start = { place: [[100, 0, 0]], angles: [[0, 0]] as [number, number][] };
  (globalThis as any).window.pullBegan = mech;
  return { v, log, start, angle: () => kin.jointAngles[0] / DEGREE };
}
const out = { dx: 0, dy: 150 };

describe('the pull home after a way out', () => {
  it('is one pull by the joint where that brings the control home, and leaves the model where the way out left it', async () => {
    const { v, log, start, angle } = pageOf([-38]);
    const { home, changed } = await pullHome(v, 1, start, out, 150, []);
    expect(home!.pulls).toEqual([{ by: 'joint', home: 0.95 }]);
    expect(changed).toBe(false);
    expect(angle()).toBeCloseTo(40);
    expect(log.filter((x) => x === 'push')).toHaveLength(1);
    // Back towards 0 degrees: down and to the right on a screen whose y goes down.
    expect(v.pushes[0][0]).toBeGreaterThan(0);
    expect(v.pushes[0][1]).toBeGreaterThan(0);
    expect(v.measures).toBe(true);
  });

  it('asks the solver nothing between the press and the let-go, and puts nothing back before the first pull', async () => {
    const { v, log, start } = pageOf([0, 0, 0]);
    await pullHome(v, 1, start, { round: 1.5 }, 150, []);
    const runs = log.join(' ').split('press').slice(1).map((after) => after.trim().split(' let go')[0]);
    expect(runs).toEqual(['push', 'turn', 'arc']);
    expect(log.indexOf('put back')).toBeGreaterThan(log.indexOf('press'));
  });

  it('keeps every pull that failed, the second and third from where the way out ended', async () => {
    const { v, start } = pageOf([-2, -4, -40]);
    const { home } = await pullHome(v, 1, start, out, 150, []);
    expect(home!.pulls).toEqual([{ by: 'joint', home: 0.05 }, { by: 'line', home: 0.1 }, { by: 'arc', home: 1 }]);
  });

  it('counts no pull in which the hand held another part', async () => {
    const { v, start } = pageOf([0, 0, 0], { held: 0 });
    const { home } = await pullHome(v, 1, start, out, 150, []);
    expect(home!.pulls.map((p) => p.holds)).toEqual([0, 0, 0]);
    expect([stayed(home!.pulls), cameHome(home!.pulls)]).toEqual([false, false]);
  });

  it('says what lay over a control that could not be taken', async () => {
    const { v, start } = pageOf([], { over: true });
    expect((await pullHome(v, 1, start, out, 150, [])).home!.pulls).toEqual([{ by: 'joint', notMade: 'p0 frame' }]);
  });

  it('is not made where the control stands at home, nor twice for one place', async () => {
    const home = pageOf([], { at: 1 });
    expect((await pullHome(home.v, 1, home.start, out, 150, [])).home).toBeNull();
    const { v, start, log } = pageOf([-40]);
    const stood: number[][][] = [];
    await pullHome(v, 1, start, out, 150, stood);
    const second = await pullHome(v, 1, start, out, 150, stood);
    expect(second.home).toMatchObject({ same: true, pulls: [] });
    expect(log.filter((x) => x === 'press')).toHaveLength(1);
  });

  it('says where a pull had the mechanism read afresh, and pulls no more there', async () => {
    const { v, start } = pageOf([0, 0], { afresh: true });
    const { home, changed } = await pullHome(v, 1, start, out, 150, []);
    expect(changed).toBe(true);
    expect(home!.pulls).toHaveLength(1);
  });
});

describe('the share of the way out that a pull brought back', () => {
  it('goes by the joint, with its sign', () => {
    expect(shareHome([30, 40, 0.7], [15, 20, -0.35], [15, 20])).toBeCloseTo(0.5);
    expect(shareHome([30, 40, 0.7], [15, 20, 0.35], [45, 60])).toBeCloseTo(-0.5);
  });
  // The 42063's handlebars: pulled through home to their other end, as far from it as before.
  it('else by the three distances, past home too', () => {
    expect(shareHome([0, 21.5, null], [0, 43, null], [0, 21.5])).toBeCloseTo(2);
    expect(shareHome([20, 0, null], [18, 0, null], [2, 0])).toBeCloseTo(0.9);
    expect(shareHome([20, 0, null], [3, 0, null], [23, 0])).toBeCloseTo(-0.15);
  });
});

describe('the report of the pulls', () => {
  const failed = [{ by: 'joint' as const, home: 0.02 }, { by: 'line' as const, home: 0.1 }];
  const came = [{ by: 'joint' as const, home: 0.98 }];
  const swept = (drags: object[]) => ({ functions: [{ function: 1, B: [{ control: 'p177 59443', drags }] }] });
  const way = (home: object) => ({ kind: 'round', amount: 1.5, home: { out: [0, 50, 0.9], ...home } });

  it('names a control that stays both times, by places, with what it had', () => {
    const now = swept([way({ pulls: failed, again: { out: [0, 50, 0.9], pulls: failed } }), way({ pulls: came }), way({ pulls: [], same: true })]);
    expect(pullLines('42022-1', now, swept([way({ pulls: came }), way({ pulls: came })])).stay).toEqual(['42022-1 function 1: p177 does not come back from 1 of 2 places, had 0']);
    expect(pullLines('42022-1', now, null).stay).toEqual(['42022-1 function 1: p177 does not come back from 1 of 2 places, not pulled back before']);
  });

  // The 42022's knob stayed at about one place in five: a first failure is not thrown away.
  it('lists apart what came back the second time, or could not be pulled again', () => {
    const now = swept([way({ pulls: failed, again: { out: [0, 50, 0.9], pulls: came } }), way({ pulls: failed, again: null })]);
    expect(pullLines('42022-1', now, null)).toMatchObject({ stay: [], second: ['42022-1 function 1: p177 came back the second time, from 1 of 2 places', '42022-1 function 1: p177 did not come back from 1 of 2 places, and could not be pulled a second time'] });
  });

  it('lists apart what came back by a later pull, and what was not made', () => {
    const now = swept([way({ pulls: [...failed, ...came] }), { kind: 'along', amount: -1, notMade: 'p12 3001' }]);
    expect(pullLines('1-1', now, null)).toMatchObject({ stay: [], later: ['1-1 function 1: p177 came back, but not by the first pull, from 1 of 1 places'], notMade: ['1-1 function 1: p177, push along -1: p12 3001 in the way'] });
  });

  it('says nothing of a record from before the pulls', () => {
    expect(pullsOf({ B: [{ control: 'p1 3001', drags: [{ kind: 'round', amount: 1.5 }] }, { control: ['p1 3001'], together: true }] })).toMatchObject([{ places: 0, stay: 0 }]);
  });
});
