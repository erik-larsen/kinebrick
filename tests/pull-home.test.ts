import { readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { keepAtRelease } from '../scripts/drags/drag.ts';
import { foundOf } from '../scripts/holds.ts';
import { alsoOnFloor } from '../scripts/on-floor.ts';
import { motionHome, onFloor, pathHome, pullHome, pullLines, pullsOf, shareHome, sorted } from '../scripts/drags/pull-home.ts';

afterEach(() => { for (const name of ['window', 'location', 'requestAnimationFrame']) delete (globalThis as any)[name]; });

const DEGREE = Math.PI / 180;

// A page with one lever, part 1, on a hinge about z, which the way out left at 40 degrees. The hand's push takes it by
// `answers` in turn: how far the lever turns, in degrees. `log` holds what the measure did, and 'solver'
// where it had the solver work out a motion.
function pageOf(answers: number[], { held = 1, over = false, at = 40, afresh = false, eye = [0, 0, 0] as [number, number, number] } = {}) {
  const log: string[] = [];
  let mech: any = { bodyOf: [0, 1], joints: [{ kind: 'revolute', bodyA: 0, bodyB: 1, from: new Vector3(), to: new Vector3(0, 0, 1) }] };
  const kin: any = {
    jointAngles: [at * DEGREE],
    poses: [new Matrix4(), new Matrix4()],
    parentLink: (body: number) => (body === 1 ? { joint: 0, parent: 0 } : null), // a look-up in the solver too, which works nothing out
    jointMotion: () => (log.push('solver'), [1]),
    pointVelocity: (_: unknown, body: number, p: Vector3) => (body === 1 ? new Vector3(-p.y, p.x, 0) : new Vector3()),
    snapshot: () => kin.jointAngles.slice(),
    restore: (was: number[]) => { log.push('put back'); kin.jointAngles = was.slice(); },
  };
  const place = () => new Matrix4().makeRotationZ(kin.jointAngles[0]).multiply(new Matrix4().makeTranslation(100, 0, 0));
  const camera = { position: new Vector3(...eye) };
  const k: any = {
    get mech() { return mech; }, kin, parts: [{ name: 'frame.dat' }, { name: '1.dat' }], matrices: () => [new Matrix4(), place()],
    setup: { camera, onMoved: () => {}, ldrawSpace: { matrixWorld: new Matrix4(), worldToLocal: (p: Vector3) => p }, renderer: { domElement: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 2, height: 2 }) } } },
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
  const where = async () => [place().elements.slice(), new Matrix4().elements.slice()];
  const v: any = {
    measures: true, pointer: () => [0, 0], letGoDone: async () => {}, stops: async () => [], where, centreOf: async () => [0, 0],
    page: { evaluate: async (work: (given: any) => unknown, given: unknown) => work(given), waitForTimeout: async () => {} },
    aim: async () => !over,
    press: async () => { log.push('press'); },
    push: (dx: number, dy: number) => (v.pushes.push([dx, dy]), stroke('push')), turn: () => stroke('turn'), follow: (points: number[][]) => (v.ways.push(points), stroke('follow')), pushes: [], ways: [],
    moved: async (_: number[], [was]: number[][]) => {
      const [now] = await where();
      const turned = Math.atan2(now[1], now[0]) - Math.atan2(was[1], was[0]);
      return [{ part: 1, ldu: Math.hypot(now[12] - was[12], now[13] - was[13]), degrees: Math.abs(Math.atan2(Math.sin(turned), Math.cos(turned))) / DEGREE, moved: true }];
    },
  };
  // The way out began at 0 degrees.
  const start = { place: [new Matrix4().makeTranslation(100, 0, 0).elements.slice(), new Matrix4().elements.slice()], angles: [[0, 0]] as [number, number][] };
  (globalThis as any).window.pullBegan = mech;
  return { v, log, start, angle: () => kin.jointAngles[0] / DEGREE };
}
const out = { dx: 0, dy: 150 };

describe('the pull home after a way out', () => {
  it('is one straight pull towards where the control was, which leaves the model where the way out left it', async () => {
    const { v, log, start, angle } = pageOf([-38]);
    const { home, changed } = await pullHome(v, 1, start, out, 150, []);
    expect(home.pulls).toEqual([{ by: 'straight', home: 0.95 }]);
    expect(changed).toBe(false);
    expect(angle()).toBeCloseTo(40);
    expect(log.filter((x) => x === 'follow')).toHaveLength(1);
    // Back towards 0 degrees: down and to the right on a screen whose y goes down, 150 pixels in all.
    const last = v.ways[0].at(-1);
    expect(last[0]).toBeGreaterThan(0);
    expect(last[1]).toBeGreaterThan(0);
    expect(Math.hypot(last[0], last[1])).toBeCloseTo(150);
    expect(v.measures).toBe(true);
  });

  // The 42022's knob: a question just before the press hid that it stayed.
  it('asks nothing of the solver before it, nor between any press and its let-go', async () => {
    const { v, log, start } = pageOf([0, 0, 0, 0]);
    await pullHome(v, 1, start, { round: 1.5 }, 150, []);
    expect(log.slice(0, log.indexOf('press'))).toEqual([]);
    const runs = log.join(' ').split('press').slice(1).map((after) => after.trim().split(' let go')[0]);
    expect(runs).toEqual(['follow', 'follow', 'follow', 'turn']);
  });

  it('is along the path by which the control came where that turned it more than a quarter round', async () => {
    const { v, start } = pageOf([-140], { at: 140 });
    const { home } = await pullHome(v, 1, start, out, 150, []);
    expect(home.pulls).toEqual([{ by: 'path', home: 1 }]);
    expect(v.ways[0]).toHaveLength(25);
  });

  it('is by the side nearest the camera where a knob is seen edge-on', async () => {
    // Seen from below in the plane that it turns in: that side goes left on the way home, and the point held goes right.
    const eye: [number, number, number] = [0, -500, 0];
    const knob = pageOf([-40], { eye });
    const { home } = await pullHome(knob.v, 1, knob.start, out, 150, [], true);
    expect(home.pulls).toEqual([{ by: 'side', home: 1 }]);
    const [x, y] = knob.v.ways[0].at(-1);
    expect([Math.round(x), Math.round(y)]).toEqual([-150, 0]);
    // Not where the page only pushes the part, nor where the knob is seen from the front.
    for (const [from, turns] of [[eye, false], [[0, -500, 500], true]] as [typeof eye, boolean][]) {
      const { v, start } = pageOf([-40], { eye: from });
      expect((await pullHome(v, 1, start, out, 150, [], turns)).home.pulls).toEqual([{ by: 'straight', home: 1 }]);
    }
  });

  it('decides alone: another that brings the control home sorts the failure and does not excuse it', async () => {
    const { v, start } = pageOf([-2, -4, -40]);
    const { home } = await pullHome(v, 1, start, out, 150, []);
    expect(home.pulls).toEqual([{ by: 'straight', home: 0.05 }, { by: 'path', home: 0.1 }, { by: 'joint', home: 1 }]);
    expect(sorted(home.pulls)).toBe('aimed');
    const none = pageOf([-2, -2, -2, -2]);
    expect(sorted((await pullHome(none.v, 1, none.start, out, 150, [])).home.pulls)).toBe('none');
  });

  it('counts for nothing where the hand held another part', async () => {
    const { v, start } = pageOf([0, 0, 0, 0], { held: 0 });
    const { home } = await pullHome(v, 1, start, out, 150, []);
    expect(home.pulls.map((p) => p.holds)).toEqual([0, 0, 0, 0]);
    expect(sorted(home.pulls)).toBeNull();
  });

  it('says what lay over a control that could not be taken', async () => {
    const { v, start } = pageOf([], { over: true });
    expect((await pullHome(v, 1, start, out, 150, [])).home.pulls).toEqual([{ by: 'straight', notMade: 'p0 frame in the way' }]);
  });

  it('is not made where the control stands at home, nor twice for one place, and the record says so', async () => {
    const home = pageOf([], { at: 1 });
    expect((await pullHome(home.v, 1, home.start, out, 150, [])).home).toMatchObject({ atHome: true, pulls: [] });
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
    expect(home.pulls).toHaveLength(1);
  });
});

describe('the way home, from where the parts are drawn', () => {
  const frame = new Matrix4().elements.slice();
  const about = (angle: number, x: number, y: number) => new Matrix4().makeTranslation(x, y, 0).multiply(new Matrix4().makeRotationZ(angle)).multiply(new Matrix4().makeTranslation(-x, -y, 0));
  const point = new Vector3(30, 5, 7);
  it('goes round the axis on which the control turned, wherever that is', () => {
    const now = about(1.2, 10, 5);
    const { turn, points } = pathHome(motionHome([frame, frame], [now.elements.slice(), frame]), point.clone().applyMatrix4(now), 1.2);
    expect(turn).toBeCloseTo(1.2);
    expect(points.at(-1)!.distanceTo(point)).toBeLessThan(1e-9);
    for (const p of points) expect(Math.hypot(p.x - 10, p.y - 5)).toBeCloseTo(20);
  });
  it('goes the long way round where the joint turned more than half a round', () => {
    const now = about(4, 10, 5);
    const { turn, points } = pathHome(motionHome([frame, frame], [now.elements.slice(), frame]), point.clone().applyMatrix4(now), 4);
    expect(turn).toBeCloseTo(4);
    expect(points[12].distanceTo(point.clone().applyMatrix4(about(4 * (12 / 25), 10, 5)))).toBeLessThan(1e-9);
  });
  it('is straight for a control that slid, and leaves out what the frame did meanwhile', () => {
    const [slid, moved] = [new Matrix4().makeTranslation(0, 12, 0), about(0.3, 50, 50)];
    const { turn, points } = pathHome(motionHome([frame, frame], [moved.clone().multiply(slid).elements.slice(), moved.elements.slice()]), point.clone().applyMatrix4(slid).applyMatrix4(moved), null);
    expect(turn).toBe(0);
    expect(points.at(-1)!.distanceTo(point.clone().applyMatrix4(moved))).toBeLessThan(1e-9);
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

describe('the functions that are played on the floor too', () => {
  const steering = { lifted: true, control: 'p177 59443' };
  const ends = { stop: [['limit', 'limit']], turned: [[0.31, -0.55]] };
  it('are those of a lifted model that a hand turns to an end', () => {
    expect(onFloor(steering, ends)).toBe(true);
    expect(onFloor(steering, { turned: [[0.52, -0.52]] })).toBe(true); // no end named, but not its whole reach
    expect(onFloor({ ...steering, lifted: undefined }, ends)).toBe(false);
    expect(onFloor({ ...steering, springBack: true }, ends)).toBe(false);
    expect(onFloor({ ...steering, hangs: ['p5 1'] }, ends)).toBe(false);
  });
  it('leave out a wheel that turns without end, which the floor holds by right', () => {
    expect(onFloor({ lifted: true, control: ['p1 1', 'p2 1'] }, { stop: [[null, null], [null, null]], turned: [[1.5, -1.5], [1.5, -1.5]] })).toBe(false);
  });
  // The 42038's steering: the check finds no end for its gear, which goes on turning.
  it('hold every steering that the check runs there too, with an end or without', () => {
    const endless = { stop: [[null, null]], turned: [[1.5, -1.5]] };
    expect(onFloor(steering, endless)).toBe(false);
    expect(onFloor({ ...steering, mechanisms: ['rack-steering'] }, endless)).toBe(true);
  });
  it('are found in the lists, the steerings of the 42022 and the 42038 among them', () => {
    for (const set of ['42022-1', '42038-1']) {
      const d = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8'));
      expect(alsoOnFloor(d.curated.functions[0])).toBe(true);
      expect(onFloor(d.curated.functions[0], foundOf(d.generated.functions[0]))).toBe(true);
    }
  });
});

describe('the report of the pulls', () => {
  const none = [{ by: 'straight' as const, home: 0.02 }, { by: 'path' as const, home: 0.1 }];
  const aimed = [...none, { by: 'joint' as const, home: 0.98 }];
  const came = [{ by: 'straight' as const, home: 0.98 }];
  const swept = (drags: object[]) => ({ functions: [{ function: 1, B: [{ control: 'p177 59443', drags }] }] });
  const went = [0, 50, 0.9];
  const way = (pulls: object[], again?: object[] | null) => ({ kind: 'round', amount: 1.5, home: { out: went, pulls, ...(again === undefined ? {} : { again: again && { out: went, pulls: again } }) } });
  const says = (drags: object[], then: object[] | null = null) => pullLines('42022-1', swept(drags), then && swept(then));

  it('names a control that no pull brings home, by places, with what it had', () => {
    const now = [way(none, none), way(came), { kind: 'round', amount: -1.5, home: { out: went, same: true, pulls: [] } }];
    expect(says(now, [way(came), way(came)]).none).toEqual(['42022-1 function 1: p177 does not come back from 1 of 2 places, had 0']);
    expect(says(now).none).toEqual(['42022-1 function 1: p177 does not come back from 1 of 2 places, not pulled back before']);
  });

  // The 8855's stick: home only when the hand aims afresh. A fault of its own kind, never read as home.
  it('names one that comes home only by another pull on a line of its own', () => {
    const line = '42022-1 function 1: p177 comes back only when aimed afresh from 1 of 1 places, not pulled back before';
    expect(says([way(aimed, aimed)])).toMatchObject({ none: [], aimed: [line] });
    expect(says([way(none, aimed)])).toMatchObject({ none: [], aimed: [line] });
  });

  // The 42022's knob stayed at about one place in five: a first failure is not thrown away.
  it('lists apart what came back the second time, or could not be pulled again', () => {
    expect(says([way(aimed, came), way(none, null)])).toMatchObject({ none: [], aimed: [], second: ['42022-1 function 1: p177 came back the second time, from 1 of 2 places', '42022-1 function 1: p177 did not come back from 1 of 2 places, and could not be pulled a second time'] });
  });

  it('says what was not made, and what another part was held in', () => {
    expect(says([{ kind: 'along', amount: -1, notMade: 'p12 3001' }, way([{ by: 'straight', home: 0, holds: 6 }])]).notMade).toEqual(['42022-1 function 1: p177, push along -1: p12 3001 in the way', '42022-1 function 1: p177, pull after round 1.5: the hand held p6']);
  });

  it('says nothing of a record from before the pulls', () => {
    expect(pullsOf({ B: [{ control: 'p1 3001', drags: [{ kind: 'round', amount: 1.5 }] }, { control: ['p1 3001'], together: true }] })).toMatchObject([{ places: 0, none: 0, aimed: 0 }]);
  });
});
