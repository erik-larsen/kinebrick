import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { handTravel } from '../scripts/drags/by-hand.ts';
import { firstSteps } from '../scripts/drags/first.ts';
import { firstStepsViewer, rowOf } from '../scripts/first-steps-viewer.ts';
import * as steps from '../src/first-steps.ts';

// Two faults of gate 763's sweep, each seen in its records (29 December 2026).

afterEach(() => {
  delete (globalThis as any).window;
  delete (globalThis as any).requestAnimationFrame;
});

// The sweep's viewer as firstSteps works it, round a `kinebrick` in this process: what it hands the page runs here, and
// every stop is counted as drag.ts counts it, until stops() is asked.
function viewerOf(k: any) {
  (globalThis as any).window = { kinebrick: k };
  (globalThis as any).requestAnimationFrame = (then: () => void) => setTimeout(then, 0);
  let seen: string[] = [];
  const blockedBy = k.setup.blockedBy;
  k.setup.blockedBy = () => {
    const hit = blockedBy();
    if (Array.isArray(hit) && !k.setup.longStep) seen.push(hit.join('/'));
    return hit;
  };
  const met = new Set<string>(); // all of them, whoever asked
  return {
    met,
    page: {
      evaluate: async (work: unknown, given?: unknown) => {
        const done = typeof work === 'function' ? await work(given) : undefined;
        seen.forEach((s) => met.add(s));
        return done;
      },
      waitForFunction: async () => {},
      waitForTimeout: async () => {},
    },
    reach: async () => -1,
    stops: async () => [...new Set(seen.splice(0))],
  };
}

describe('the stops a first step met are not those of the turn after it', () => {
  // The booklet's page 65: the latch p293 is turned aside, then the tedder's arms swing. The sweep turns it as the
  // camera sees it, here the wrong way first, where it meets p291. The arm p299 is no knob, so the viewer's turn takes it 0,
  // and given that stop it was "not shown", though the hand swung both arms.
  it.skipIf(!existsSync('ldraw/parts') || !existsSync(rowOf('9393-1', 5).file))("the 9393's latch meets p291 on its way, and its arms are given no stop", async () => {
    const k: any = await firstStepsViewer(rowOf('9393-1', 5));
    k.firstSteps = steps;
    const turned = k.interaction.turnPartSteps;
    k.interaction.turnPartSteps = (part: number, by: number, from: unknown, slice: number) => turned(part, -by, from, slice);
    const v = viewerOf(k);
    expect(await firstSteps(v as any, [{ control: 'p293 60483', by: 1.57 }], ['p299 48989', 'p309 48989'])).toEqual({ notDone: [], failed: false });
    expect([...v.met]).toContain('291/293');
    expect(await v.stops()).toEqual([]);
  }, 60_000);

  // The same with no model, for a checkout that has none.
  it('whatever the step met', async () => {
    const k: any = { setup: { blockedBy: () => [291, 293] }, firstSteps: { heldByPins: () => false, stoppedShort: () => false, workFirst: () => (k.setup.blockedBy(), { done: true, went: 1.57, asked: 1.57, met: null, shifted: [] }) } };
    const v = viewerOf(k);
    await firstSteps(v as any, [{ control: 'p293 60483', by: 1.57 }]);
    expect([...v.met]).toEqual(['291/293']);
    expect(await v.stops()).toEqual([]);
  });
});

// A record of one function judged again by the sweep itself (sweep.ts --judge), in a folder of its own. The function is
// the 42069's eighth, as gate 763 swept it: the rear door p1300 opened, then the tray p722 drawn out of the car, which
// the viewer's turn does not take. `hand`: how far the hand took the tray, in LDU and degrees.
function trayJudged(hand: [number, number]): any {
  const folder = mkdtempSync(join(tmpdir(), 'sweep-judge-'));
  try {
    for (const d of ['data/sets', 'data/viewer']) mkdirSync(join(folder, d), { recursive: true });
    const [door, tray] = ['p1300 64782', 'p722 64782'];
    const [doorMoves, trayMoves] = ['p1306 57519', 'p743 32524'];
    const moved = { [doorMoves]: [0, 0], [trayMoves]: [0, 0] };
    const curated = { functions: [{ does: 'The rear door swings open, and the white tray inside slides out.', mechanisms: ['hinge: rear door', 'slide: tray'], control: [door, tray], moves: [doorMoves, trayMoves] }] };
    const generated = { functions: [{ result: 'works', collisionStops: [[0, 1, 1296, 2273, 0.3, 0.3], [1, -1, 102, 728, 2, 2]] }] };
    const line = {
      function: 1,
      verdict: 'not shown',
      why: `A: ${trayMoves} not moved`,
      A: [
        { control: door, way: 1, went: 0.3, stops: ['1296/2273'], moved: { ...moved, [doorMoves]: [66.97, 17.19] } },
        { control: door, way: -1, went: -1.5, stops: [], moved: { ...moved, [doorMoves]: [334.87, 85.94] } },
        { control: tray, way: 1, went: 0, stops: [], moved },
        { control: tray, way: -1, went: 0, stops: [], moved },
      ],
      B: [
        { control: door, seen: true, controlWent: [191.51, 86.3], moved: [doorMoves], went: { ...moved, [doorMoves]: [305.37, 86.3] }, staysMoved: [], stops: ['1296/2273'] },
        { control: tray, seen: true, controlWent: hand, moved: [trayMoves], went: { ...moved, [trayMoves]: hand }, staysMoved: [], stops: ['706/722', '102/728'] },
      ],
    };
    writeFileSync(join(folder, 'data/sets/42069-1.json'), JSON.stringify({ curated, generated }));
    const record = join(folder, 'data/viewer/42069-1.json');
    writeFileSync(record, JSON.stringify({ set: '42069-1', functions: [line] }));
    execFileSync(process.execPath, ['--import', pathToFileURL(resolve('node_modules/tsx/dist/loader.mjs')).href, resolve('scripts/drags/sweep.ts'), '--judge'], { cwd: folder, env: { ...process.env, KB_SWEEP_COMMIT: 'test' }, stdio: 'pipe' });
    return JSON.parse(readFileSync(record, 'utf-8')).functions[0];
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

describe('a control that the hand slides is judged by its slide', () => {
  it("shows the 42069's tray, drawn 143.78 LDU out and turned by nothing", () => {
    const line = trayJudged([143.78, 0]);
    expect(line.verdict).toBe('shown');
    expect(line.stopsJudged[1]).toMatchObject({ control: 'p722 64782', judged: 'stands', byHand: true });
    expect(line.stopsJudged[1].why).toContain('stopped at 143.78 LDU by hand (706/722, 102/728)');
  }, 30_000);

  it('leaves it to the booklet where it slid a stud or less, as with the door shut (16 LDU, gate 762)', () => {
    const line = trayJudged([16, 0]);
    expect(line.verdict).toBe('not decided');
    expect(line.why).toContain('a travel of 20 LDU or less each way, stopped at 16 LDU by hand');
  }, 30_000);

  it('takes 20 LDU as short and 20.1 as not, and a control that turned a degree or more by its turn, however far it went', () => {
    expect([[20, 0], [20.1, 0], [143.78, 0.99], [143.78, 1], [84.03, 6.24], [0, 11.46], [0, 11.45]].map((went) => handTravel(went as [number, number]).short)).toEqual([true, false, false, true, true, false, true]);
  });
});
