// The browser's measure of a drag (the speed-and-feel plan's stage 0, item 1; decision 632): opens a
// model in the viewer, in a browser with no window that draws with the graphics card (as
// frames.ts does), grabs a part and drags it through a fixed stroke at a fixed pointer speed: the
// pointer swept round the joint's hub on the screen, `stroke` radians at `speed` radians a second,
// one pointer move a frame. For each frame: the gap since the last, the time on the page's own
// thread split into the solver (solve: the drag's holds, its turns and pushes, the collision test
// left out), the collision test (collide) and the drawing (draw), and the lag, the angle the
// pointer asks for less the angle shown (the drag's owed turn). And the time from the press to the
// first frame in which the part has moved. One line of JSON.
// A part held by friction pins (a door on its hinges): the first press frees them, as in the viewer
// ("drag it again"), and the stroke is made again; `pinsFreedMs` is the time from that first press
// to the model read afresh (`pinsFreedMs` is null where none were), and the figures are the second stroke's.
//
// The pin helper's messages are timed too (see pinWorker.ts): `pinAskMs` from the press's question
// to its answer (with the build of the model with every pin free, where that wasn't done yet), and
// `pinReadMs` from the answer to the model read afresh with the pins freed.
//
//   npx tsx scripts/perf/drag-frames.ts <model file> <part> [way: 1 or -1] [stroke rad] [speed rad/s] [http://localhost:5174] [seconds to wait after loading, 4]
//
// The viewer must be running (npm run dev -- --port 5174). The part is one the viewer turns on its
// joint (a hinge, a lever, a wheel) or pushes; a push's lag is 0, and its motion is the part's
// travel (movedLdu).
import { chromium } from 'playwright';
import { LAUNCH, LIBRARY } from '../drags/drag.ts';

const [file, partArg, wayArg = '1', strokeArg = '1.0', speedArg = '2.0', base = 'http://localhost:5174', waitArg = '4'] = process.argv.slice(2);
const part = Number(partArg);
const way = Number(wayArg) < 0 ? -1 : 1;
const stroke = Number(strokeArg);
const speed = Number(speedArg);

const browser = await chromium.launch(LAUNCH);
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.addInitScript('window.__name = (f) => f');
// Before the page's own code: every frame callback is timed, and the drag's state read after it.
// The solver's and the collision test's calls are timed on whichever Kinematics the page has now
// (freed pins read the model afresh, with a new one).
await page.addInitScript(() => {
  const w = window as any;
  w.frames = [];
  w.inFrame = { solve: 0, collide: 0, draw: 0 };
  // The pin helper's messages, each way, with when.
  w.workerLog = [];
  const Base = window.Worker;
  (window as any).Worker = class extends Base {
    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options);
      this.addEventListener('message', (e: MessageEvent) => w.workerLog.push({ at: performance.now(), way: 'in', ask: e.data?.ask, pins: e.data?.pins?.length }));
    }
    postMessage(message: any, ...rest: any[]) {
      w.workerLog.push({ at: performance.now(), way: 'out', ask: message?.ask, model: !!message?.model });
      return (super.postMessage as any)(message, ...rest);
    }
  };
  // The press's question to the pin helper, its answer, and the model read afresh after it.
  w.pinTimes = (rereadAt: number | null) => {
    const ask = w.workerLog.find((x: any) => x.way === 'out' && x.ask !== undefined && x.at >= w.pressedAt);
    const answer = ask && w.workerLog.find((x: any) => x.way === 'in' && x.ask === ask.ask);
    const sent = w.workerLog.find((x: any) => x.model);
    return { pinAskMs: answer ? Math.round(answer.at - ask.at) : null, pinReadMs: answer && rereadAt ? Math.round(rereadAt - answer.at) : null, pinsAnswered: answer ? answer.pins : null, helperStartedBeforePressMs: sent ? Math.round(w.pressedAt - sent.at) : null };
  };
  const time = (object: any, name: string, key: 'solve' | 'collide' | 'draw') => {
    const original = object?.[name];
    if (typeof original !== 'function' || original.timed) return;
    let depth = 0;
    const timed = function (this: unknown, ...args: unknown[]) {
      if (depth) return original.apply(this, args);
      depth++;
      const s = performance.now();
      const collided = w.inFrame.collide;
      try {
        return original.apply(this, args);
      } finally {
        depth--;
        // The solver's time without the collision test it asks for each step.
        w.inFrame[key] += performance.now() - s - (key === 'solve' ? w.inFrame.collide - collided : 0);
      }
    };
    (timed as any).timed = true;
    object[name] = timed;
  };
  w.wrap = () => {
    const k = w.kinebrick;
    if (!k?.kin || w.wrappedKin === k.kin) return;
    w.wrappedKin = k.kin;
    for (const name of ['turnJoint', 'holdWhatTheDragDoesntNeed', 'pushStepHoldingEnds', 'pushStepByTiers', 'jointMotion']) time(k.kin, name, 'solve');
    time(k.setup, 'blockedBy', 'collide');
    time(k.setup.renderer, 'render', 'draw');
  };
  const raf = window.requestAnimationFrame.bind(window);
  let last = 0;
  window.requestAnimationFrame = (cb: FrameRequestCallback) =>
    raf((t) => {
      if (w.timing) w.wrap();
      const s = performance.now();
      cb(t);
      const e = performance.now();
      if (w.recording) {
        const k = w.kinebrick;
        const d = k?.interaction?.dragState?.();
        const angle = d && d.joint >= 0 ? k.kin.jointAngles[d.joint] - d.startAngle : null;
        // How far the part has moved from where the stroke began (LDU), for a drag that pushes.
        const m = k?.matrices?.()[w.watched]?.elements;
        if (m && !w.startAt) w.startAt = [m[12], m[13], m[14]];
        const moved = m && w.startAt ? Math.hypot(m[12] - w.startAt[0], m[13] - w.startAt[1], m[14] - w.startAt[2]) : null;
        w.frames.push({ at: s, gap: last ? s - last : 0, work: e - s, ...w.inFrame, lag: d ? Math.abs(d.owed) : null, angle, joint: d ? d.joint : null, moved, kin: w.kinebrick.kin === w.strokeKin });
        if (w.kinebrick.kin !== w.strokeKin) w.rereadAt ??= s;
      }
      // Each frame's times are those since the last frame's end: the pointer's events between
      // frames (the press, which chooses the drag's holds) count in the frame after them.
      w.inFrame = { solve: 0, collide: 0, draw: 0 };
      last = s;
    });
});
const started = Date.now();
await page.goto(`${base}/?file=${encodeURIComponent(file)}&option=debug${LIBRARY}&show=${part}`);
await page.waitForFunction(() => { const k = (window as any).kinebrick; return k && k.kin && k.kin.poses.length > 0 && k.interaction; }, null, { timeout: 600_000 });
const loadSeconds = (Date.now() - started) / 1000;
await page.waitForTimeout(Number(waitArg) * 1000);
await page.evaluate(() => { const w = window as any; w.timing = true; w.wrap(); });

// A point on the part to grab (the screen point nearest its middle that hovers it), and its hub
// (the part's middle where it doesn't turn like a knob).
async function findGrab() {
  return page.evaluate((p) => {
    const k = (window as any).kinebrick;
    const canvas = k.setup.renderer.domElement;
    const r = canvas.getBoundingClientRect();
    const camera = k.setup.camera;
    const mid = camera.position.clone().set(0, 0, 0).applyMatrix4(k.matrices()[p]).applyMatrix4(k.setup.ldrawSpace.matrixWorld).project(camera);
    const cx = r.left + ((mid.x + 1) / 2) * r.width;
    const cy = r.top + ((1 - mid.y) / 2) * r.height;
    for (let d = 0; d < 300; d += 3)
      for (let a = 0; a < 2 * Math.PI; a += Math.PI / 12) {
        const x = cx + d * Math.cos(a), y = cy + d * Math.sin(a);
        canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, pointerId: 1, bubbles: true, pointerType: 'mouse', isPrimary: true }));
        if (k.setup.appearance.hoveredPart !== p) continue;
        const hub = k.interaction.turnCentre ? k.interaction.turnCentre(x, y) : null;
        return { x, y, hub: hub ? [hub.x ?? hub[0], hub.y ?? hub[1]] : [cx, cy] };
      }
    return null;
  }, part);
}

// One stroke: pressed at the grab, swept round the hub at the grab's radius (at least 40 pixels),
// `way` turning the pointer anticlockwise on the screen (1) or clockwise (-1), one move a frame at
// `speed`; then up to two seconds for the drag to catch up, and let go.
async function strokeOnce(grab: { x: number; y: number; hub: number[] }) {
  const [hx, hy] = grab.hub;
  const radius = Math.max(40, Math.hypot(grab.x - hx, grab.y - hy));
  const a0 = Math.atan2(grab.y - hy, grab.x - hx);
  await page.mouse.move(grab.x, grab.y);
  await page.evaluate((p) => { const w = window as any; w.frames = []; w.watched = p; w.startAt = null; w.strokeKin = w.kinebrick.kin; w.rereadAt = undefined; w.recording = true; w.pressedAt = performance.now(); }, part);
  await page.mouse.down();
  const frameMs = 1000 / 60;
  const steps = Math.ceil(stroke / speed / (frameMs / 1000));
  for (let i = 1; i <= steps; i++) {
    const a = a0 - (way * (stroke * i)) / steps;
    await page.mouse.move(hx + radius * Math.cos(a), hy + radius * Math.sin(a));
    await page.waitForTimeout(frameMs);
  }
  for (let i = 0; i < 120; i++) {
    if (!(await page.evaluate(() => (window as any).kinebrick.interaction.dragBusy()))) break;
    await page.waitForTimeout(frameMs);
  }
  await page.mouse.up();
  await page.waitForTimeout(300);
  return page.evaluate(() => {
    const w = window as any;
    w.recording = false;
    const f: { at: number; gap: number; work: number; solve: number; collide: number; draw: number; lag: number | null; angle: number | null; joint: number | null; moved: number | null; kin: boolean }[] = w.frames;
    const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
    const r = (x: number) => Math.round(x * 100) / 100;
    const gaps = f.slice(1).map((x) => x.gap).sort((a, b) => a - b);
    const lags = f.flatMap((x) => (x.lag === null ? [] : [x.lag]));
    const angles = f.flatMap((x) => (x.angle === null ? [] : [x.angle]));
    const moved = f.find((x) => (x.angle !== null && Math.abs(x.angle) > 1e-6) || (x.moved !== null && x.moved > 1e-3));
    const reread = f.find((x) => !x.kin);
    return {
      frames: f.length,
      gapMedian: r(gaps[Math.floor(gaps.length / 2)] ?? 0),
      gapWorst: r(gaps[gaps.length - 1] ?? 0),
      workWorst: r(Math.max(0, ...f.map((x) => x.work))),
      solve: r(mean(f.map((x) => x.solve))),
      solveWorst: r(Math.max(0, ...f.map((x) => x.solve))),
      collide: r(mean(f.map((x) => x.collide))),
      collideWorst: r(Math.max(0, ...f.map((x) => x.collide))),
      draw: r(mean(f.map((x) => x.draw))),
      lagMean: r(mean(lags)),
      lagWorst: r(Math.max(0, ...lags)),
      pressToFirstMoveMs: moved ? Math.round(moved.at - w.pressedAt) : null,
      turned: r(angles.length ? angles[angles.length - 1] : 0),
      movedLdu: r(Math.max(0, ...f.map((x) => x.moved ?? 0))),
      joint: f.find((x) => x.joint !== null)?.joint ?? null,
      rereadMs: reread ? Math.round(reread.at - w.pressedAt) : null,
    };
  });
}

let grab = await findGrab();
// A part no point of which can be hovered from where the camera starts (hidden behind others): the
// camera turned round the part's middle, a quarter turn at a time and from above and below, until
// one can.
for (let k = 1; !grab && k < 12; k++) {
  await page.evaluate(([p, k]) => {
    const kb = (window as any).kinebrick;
    const { camera, controls, ldrawSpace } = kb.setup;
    const mid = camera.position.clone().set(0, 0, 0).applyMatrix4(kb.matrices()[p]).applyMatrix4(ldrawSpace.matrixWorld);
    const reach = camera.position.distanceTo(controls.target);
    const around = (k % 4) * (Math.PI / 2) + Math.PI / 4;
    const up = [0.6, -0.6, 0.1][Math.floor(k / 4)];
    controls.target.copy(mid);
    camera.position.set(mid.x + reach * Math.cos(around) * Math.cos(up), mid.y + reach * Math.sin(up), mid.z + reach * Math.sin(around) * Math.cos(up));
    camera.lookAt(mid);
    controls.update();
    camera.updateMatrixWorld();
  }, [part, k]);
  await page.waitForTimeout(100);
  grab = await findGrab();
}
if (!grab) {
  console.log(JSON.stringify({ file, part, error: 'no screen point hovers the part' }));
  await browser.close();
  process.exit(0);
}
let result = await strokeOnce(grab);
let pinsFreedMs: number | null = null;
// Friction pins freed by the press, the model read afresh (in a worker: up to 60 seconds): drag it
// again, as the viewer asks.
if (Math.abs(result.turned) < 1e-6 && result.movedLdu < 1e-3) {
  for (let i = 0; i < 600 && pinsFreedMs === null; i++) {
    pinsFreedMs = await page.evaluate(() => { const w = window as any; if (w.kinebrick.kin === w.strokeKin) return null; w.rereadAt ??= performance.now(); return Math.round(w.rereadAt - w.pressedAt); });
    if (pinsFreedMs === null) await page.waitForTimeout(100);
  }
}
const pinTimes = await page.evaluate(() => { const w = window as any; return w.pinTimes(w.rereadAt ?? null); });
if (pinsFreedMs !== null) {
  await page.waitForTimeout(1000);
  grab = await findGrab();
  if (grab) result = await strokeOnce(grab);
}
console.log(JSON.stringify({ file, part, way, stroke, speed, loadSeconds, pinsFreedMs, ...pinTimes, ...result }));
await browser.close();
