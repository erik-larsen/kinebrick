// Drags in the viewer, as a user's pointer makes them, in a browser with no window (Playwright),
// for the scripts beside this one: one per function, each ending in yes or no on what moved.
// The viewer must be running; its address is the first argument, or preview's,
// http://localhost:5174. Not part of `npx vitest run`: all of them, with scripts/drags/all.ts.
//
// A part is found on the screen by where it is drawn: the pointer goes to the middle of it, and
// round it in rings, until the viewer marks that part as the one under it; where it was found on
// the part is kept, so the next time takes one try. Parts are measured as the check measures them: moved if
// they went at least 1 LDU or turned at least 1 degree (MOVED in check-functions.ts) against what
// they're measured against (the frame, unless another part is given).

import { chromium, type Browser, type Page } from 'playwright';
import { Matrix4 } from 'three';

const MOVED = 1;

export type Viewer = {
  page: Page;
  browser: Browser;
  // Puts the pointer on `part`; false if it can't be seen from where the camera is, or the time
  // `until` (ms since 1970, as Date.now) comes before it is found.
  aim(part: number, until?: number | null): Promise<boolean>;
  // Presses there (with Shift if `shift`), waits for any search for pins to end, and lets go if
  // `release`. Says what the viewer said and which pins are freed now.
  press(options?: { shift?: boolean; release?: boolean }): Promise<{ said: string[]; freed: number[] }>;
  // With the pointer pressed: moves it by (dx, dy) pixels, or round `part`'s middle by `turn`
  // radians on the screen, then waits until nothing moves; then lets go.
  push(dx: number, dy: number): Promise<void>;
  // Where aim() last put the pointer, in pixels: the point a press grabs.
  pointer(): [number, number];
  // With `moveSettle` set (ms), push and turn wait after each pointer move until the viewer has
  // worked it off (interaction.dragBusy, and no search for pins running), at most that long a move (decision 506): how far a stroke
  // takes the model then turns on the strokes, not on how fast the machine works each move off.
  // Null (the default): the moves go one after another, as before. movesLimited counts the moves
  // that met the limit since it was last read and reset.
  moveSettle: number | null;
  movesLimited: number;
  turn(part: number, turn: number): Promise<void>;
  // Where the parts are now, to compare with later (see moved).
  where(parts: number[]): Promise<number[][]>;
  // How far each part went, in LDU, and turned, in degrees, against `against` (a part of the
  // frame if -1; else one of `parts`), since `before` (from where(parts)).
  moved(parts: number[], before: number[][], against?: number): Promise<{ part: number; ldu: number; degrees: number; moved: boolean }[]>;
  // The pairs of parts whose collision stopped a motion since the last call.
  stops(): Promise<string[]>;
  // Puts the pointer on `part`, turning the camera round the model first if it can't be seen, as a
  // user would (up to 12 times): how many turns that took, or -1 if it still can't be seen.
  reach(part: number): Promise<number>;
  // Turns the camera round the model by dragging the pointer `dx` pixels across where no part is,
  // as a user orbits it. False if there was a part under every place tried.
  orbit(dx: number, dy?: number): Promise<boolean>;
  close(): Promise<void>;
};

// Where the viewer under test takes its parts from: the LDraw library in the viewer's own folder
// (ldraw/, which npm run dev serves), not the copy on the web. A browser with no window keeps
// nothing between runs, so every model opened fetched each of its parts again, and on 2026-11-20
// a day of sweeps brought the web copy to answer 429, too many requests, for everyone. Set
// KINEBRICK_WEB_LIBRARY=1 to test with the web copy all the same.
// How long reach() may look for a view of a part before it gives up, in ms (KB_REACH_S seconds): every control the full sweep of 2026-11-25 found took 416 s or less (the 42110's fn8), and the three it never found 861 to 1,104 s.
export const REACH_MS = Number(process.env.KB_REACH_S ?? 600) * 1000;

export const LIBRARY = process.env.KINEBRICK_WEB_LIBRARY ? '' : '&library=/ldraw/';
// More settings put on every viewer address the scripts open (KB_VIEWER_SETTINGS, e.g. freeparts=off to sweep with the free-parts rule off), or none.
export const VIEWER_SETTINGS = process.env.KB_VIEWER_SETTINGS ? '&' + process.env.KB_VIEWER_SETTINGS : '';

// How often settle() asks whether a part still moves, in ms (decision 389's step 9).
export const SETTLE_POLL = 250;

// Waits while the page's air drive runs (a valve's lever down or up, a cylinder not yet stopped;
// see AirPlay in src/airPlay.ts), asked every SETTLE_POLL ms, `most` ms at most. Returns how long
// it waited, in ms.
export async function waitAirDrive(page: { evaluate: (f: () => boolean) => Promise<boolean>; waitForTimeout: (ms: number) => Promise<void> }, most: number): Promise<number> {
  const t = Date.now();
  // The drive for the levers' places as they stand now (AirPlay.set): asked straight after a drag,
  // before the page's next frame has read the lever's new place, driving() still said nothing went.
  const going = () => {
    const k = (window as any).kinebrick;
    return !!k?.airPlay && k.airPlay.set(k.kin).length > 0;
  };
  while (Date.now() - t < most && (await page.evaluate(going))) await page.waitForTimeout(SETTLE_POLL);
  return Date.now() - t;
}

// How long the settle (see Viewer.moveSettle) waits for a search for pins to answer, in ms: as long as
// press() waits for one (600 polls of 100 ms). Searches beside other runs took over the 10 s a move
// is given (the 42083's steering, once in each of three runs side by side).
const PIN_SEARCH_MS = 60_000;

// Waits until the page has drawn two frames: what a step of the camera, or a model just opened,
// needs before the next look (where fixed waits of 300 and 1,000 ms stood; decision 389's step 9).
export async function frames(page: Page) {
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

// How the browser under test is launched. Without a window, Chromium draws WebGL in software
// (SwiftShader), and the viewer draws every frame: one browser took 3 to 4 of the Mac's cores to
// draw, idle or not, and a drag of the 9397's steering did 15 steps in 20 s against 59 with the
// graphics card (decision 273, 2026-11-21). On a Mac it draws with Metal: 0.2 of a core.
// KINEBRICK_SOFTWARE_GL=1 keeps the software drawing.
export const LAUNCH = {
  headless: true,
  args: process.platform === 'darwin' && !process.env.KINEBRICK_SOFTWARE_GL ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : [],
};

export async function open(file: string, settings = ''): Promise<Viewer> {
  const base = process.argv[2] ?? 'http://localhost:5174';
  const browser = await chromium.launch(LAUNCH);
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  // The feel (src/feel.ts) stays off (option=plain), so every stored verdict is made without it,
  // unless the settings ask for it (scripts/drags/coast.ts).
  const plain = /(^|&)option=[^&]*\bfeel\b/.test(settings) ? '' : ',plain';
  await page.goto(`${base}/?file=${encodeURIComponent(file)}&option=debug${plain}${LIBRARY}${VIEWER_SETTINGS}${settings ? '&' + settings : ''}`);
  await page.waitForFunction(() => {
    const k = (window as any).kinebrick;
    return k && k.kin && k.kin.poses.length > 0;
  }, null, { timeout: 300_000 });
  await frames(page);
  // The viewer's searches for the friction pins that hold a part (setup.pinsToFree, answered by a
  // worker), counted while they run: one that answers frees pins, works the mechanism out afresh
  // and ends the drag, at a moment that turns on the machine's load (the 42083's steering: a search
  // begun on play in one way of part B answered before that way ended, between ways, or in the next
  // way's first move, and that way's control went 86, 0 or 6 degrees and back). The settle waits for
  // it as for a move (see caughtUp). As a string, as the page lacks esbuild's __name.
  await page.evaluate(`(() => {
    const s = window.kinebrick.setup;
    if (s.pinSearches !== undefined) return;
    s.pinSearches = 0;
    const ask = s.pinsToFree;
    s.pinsToFree = (...args) => { s.pinSearches++; return ask(...args).finally(() => { s.pinSearches--; }); };
  })()`);
  // Every stop the viewer makes for a collision, kept for stops().
  await page.evaluate(() => {
    const k = (window as any).kinebrick;
    const w = window as any;
    w.stopsSeen = [];
    const blockedBy = k.setup.blockedBy;
    k.setup.blockedBy = () => {
      const hit = blockedBy();
      // A part against itself is the viewer's ground test (belowGround in collisions.ts: the part
      // would go below the ground), not a collision: named so (decision 299).
      if (hit && Array.isArray(hit)) w.stopsSeen.push(hit[0] === hit[1] ? `ground: p${hit[0]}` : hit.join('/'));
      return hit;
    };
  });
  // A part of the frame, what parts are measured against unless another is named.
  const framePart: number = await page.evaluate(() => (window as any).kinebrick.mech.bodyOf.indexOf(0));
  const viewerBefore = async (before: number[][], parts: number[], against: number) => {
    const i = parts.indexOf(against);
    if (i < 0) throw new Error(`p${against}, measured against, must be among the parts measured`);
    return before[i];
  };
  const found = new Map<number, [number, number]>();
  let at: [number, number] = [0, 0];
  let down = false;

  // Where `part`'s middle is drawn, in pixels.
  const middle = (part: number) =>
    page.evaluate((p) => {
      const k = (window as any).kinebrick;
      const camera = k.setup.camera;
      const v = camera.position.clone().set(0, 0, 0).applyMatrix4(k.matrices()[p]).applyMatrix4(k.setup.ldrawSpace.matrixWorld).project(camera);
      const r = k.setup.renderer.domElement.getBoundingClientRect();
      return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height] as [number, number];
    }, part);
  const label = () =>
    page.evaluate(() => [...document.querySelectorAll('div')].filter((d) => d.children.length === 0 && getComputedStyle(d).display !== 'none').map((d) => d.textContent ?? '').find((t) => t.includes(' · ') && !/ parts · /.test(t)) ?? '');
  const messages = () =>
    page.evaluate(() => [...document.querySelectorAll('div')].filter((d) => d.children.length === 0 && getComputedStyle(d).display !== 'none').map((d) => d.textContent ?? '').filter((t) => t.length < 200 && /pins|can't|jammed|Finding/i.test(t)));
  const freedNow = () => page.evaluate(() => (new URLSearchParams(location.search).get('free') ?? '').split(',').filter((s) => s).map(Number));
  // Waits until no part moves for a second, or `most` milliseconds. Asked every SETTLE_POLL ms, so
  // that it ends a second after the last motion, not up to two (it asked once a second, and ended
  // when two answers a second apart agreed).
  const settle = async (most = 30_000) => {
    const start = Date.now();
    let last = '';
    let still = Date.now();
    while (Date.now() - start < most) {
      await page.waitForTimeout(SETTLE_POLL);
      const now = await page.evaluate(() => JSON.stringify((window as any).kinebrick.kin.jointAngles.map((a: number) => a.toFixed(4))));
      if (now !== last) {
        last = now;
        still = Date.now();
      } else if (Date.now() - still >= 1000) return;
    }
  };

  // Where the check grabs `part` besides its middle (grabOf in scripts/check-functions.ts): GRAB
  // LDU from it along each of the part's own axes, each way, drawn in pixels. Aimed at where the
  // middle is covered (the 42110's roof box lid, whose middle no view shows).
  const GRAB = 10;
  const grabPoints = (part: number) =>
    page.evaluate(({ p, grab }) => {
      const k = (window as any).kinebrick;
      const camera = k.setup.camera;
      const m = k.matrices()[p];
      const r = k.setup.renderer.domElement.getBoundingClientRect();
      const out: [number, number][] = [];
      for (const c of [0, 1, 2]) for (const way of [1, -1]) {
        const axis = camera.position.clone().setFromMatrixColumn(m, c).normalize().multiplyScalar(way * grab);
        const v = camera.position.clone().setFromMatrixPosition(m).add(axis).applyMatrix4(k.setup.ldrawSpace.matrixWorld).project(camera);
        out.push([r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height]);
      }
      return out;
    }, { p: part, grab: GRAB });

  // After a pointer move of a stroke, and after its last before letting go: waits until the viewer
  // has worked it off, and any search for pins it began has answered (see moveSettle).
  const caughtUp = async () => {
    if (viewer.moveSettle === null) return;
    // As a string: a function here would be given esbuild's __name, which the page lacks.
    const done = await page.evaluate(`new Promise((resolve) => {
      const k = window.kinebrick;
      const until = performance.now() + ${viewer.moveSettle};
      const pinsUntil = performance.now() + ${PIN_SEARCH_MS};
      const look = () => {
        const busy = k.interaction.dragBusy();
        const searching = k.setup.pinSearches > 0;
        if (!busy && !searching) resolve(true);
        else if ((busy && performance.now() > until) || (searching && performance.now() > pinsUntil)) resolve(false);
        else requestAnimationFrame(look);
      };
      look();
    })`);
    if (!done) viewer.movesLimited++;
  };

  const viewer: Viewer = {
    page,
    browser,
    moveSettle: null,
    movesLimited: 0,
    async aim(part, until = null) {
      // The rings are tried in the page, with hover events only (the viewer marks the part under
      // the pointer, appearance.hoveredPart); then the pointer itself goes where it was found.
      const [x, y] = await middle(part);
      const kept = found.get(part) ?? null;
      // Rings round the middle; where none finds the part, rings round each grab point.
      const ringsAt = (cx: number, cy: number, keep: [number, number] | null) => page.evaluate(
        ({ p, x, y, kept, until }) => {
          const k = (window as any).kinebrick;
          const canvas = k.setup.renderer.domElement as HTMLCanvasElement;
          const tries: [number, number][] = kept ? [kept] : [];
          for (let ring = 0; ring <= 12; ring++) for (let n = 0; n < Math.max(1, ring * 8); n++) {
            const a = (2 * Math.PI * n) / Math.max(1, ring * 8);
            tries.push([ring * 4 * Math.cos(a), ring * 4 * Math.sin(a)]);
          }
          for (const [dx, dy] of tries) {
            // The camera search's limit (reach), tested at each point, not only between views.
            if (until !== null && Date.now() > until) return null;
            canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: x + dx, clientY: y + dy, pointerId: 1, bubbles: true, pointerType: 'mouse', isPrimary: true }));
            if (k.setup.appearance.hoveredPart === p) return [dx, dy] as [number, number];
          }
          return null;
        },
        { p: part, x: cx, y: cy, kept: keep, until },
      );
      let hit: [number, number] | null = await ringsAt(x, y, kept);
      if (!hit) {
        for (const [gx, gy] of await grabPoints(part)) {
          const h = await ringsAt(gx, gy, null);
          if (h) { hit = [gx - x + h[0], gy - y + h[1]]; break; }
        }
      }
      if (!hit) return false;
      at = [x + hit[0], y + hit[1]];
      await page.mouse.move(at[0], at[1]);
      if ((await page.evaluate(() => (window as any).kinebrick.setup.appearance.hoveredPart)) !== part) return false;
      found.set(part, hit);
      return true;
    },
    async press({ shift = false, release = false } = {}) {
      if (shift) await page.keyboard.down('Shift');
      await page.mouse.move(at[0], at[1]);
      await page.mouse.down();
      down = true;
      if (shift) await page.keyboard.up('Shift');
      const said: string[] = [];
      for (let i = 0; i < 600; i++) {
        await page.waitForTimeout(100);
        const now = await messages();
        // Not the passing "Finding the pins that hold it…": whether a poll sees it depends on how
        // fast the page answers, and the answer after it is what counts.
        for (const m of now) if (!/Finding/.test(m) && !said.includes(m)) said.push(m);
        if (i > 3 && !now.some((m) => /Finding/.test(m))) break;
      }
      if (release) {
        await page.mouse.up();
        down = false;
      }
      return { said, freed: await freedNow() };
    },
    pointer() {
      return [at[0], at[1]];
    },
    async push(dx, dy) {
      for (let i = 1; i <= 20; i++) {
        await page.mouse.move(at[0] + (dx * i) / 20, at[1] + (dy * i) / 20);
        await caughtUp();
      }
      await settle();
      await caughtUp();
      if (down) await page.mouse.up();
      down = false;
    },
    async turn(part, turn) {
      // Round where the viewer turns the part about (turnCentre: its axle level with the point
      // grabbed), so that the pointer's first move, out from the grabbed point to the circle, is
      // straight out from there and sweeps no angle; round the part's middle where that isn't known.
      const centre = await page.evaluate(([x, y]) => (window as any).kinebrick.interaction.turnCentre(x, y), at);
      const [cx, cy] = centre ?? (await middle(part));
      const a0 = Math.atan2(at[1] - cy, at[0] - cx);
      const r = Math.max(40, Math.hypot(at[0] - cx, at[1] - cy));
      for (let i = 1; i <= 40; i++) {
        const a = a0 + (turn * i) / 40;
        await page.mouse.move(cx + r * Math.cos(a), cy + r * Math.sin(a));
        await caughtUp();
      }
      await settle();
      await caughtUp();
      if (down) await page.mouse.up();
      down = false;
    },
    async where(parts) {
      const all = [...parts, framePart];
      const m = await page.evaluate((ps) => {
        const every = (window as any).kinebrick.matrices();
        return ps.map((p: number) => every[p].elements.slice());
      }, all);
      return m;
    },
    async moved(parts, before, against = -1) {
      // `before` is from where(parts): the parts, then a part of the frame.
      const ref = against >= 0 ? against : framePart;
      const now = await viewer.where([...parts, ref]);
      const refBefore = against >= 0 ? (await viewerBefore(before, parts, against)) : before[before.length - 1];
      // (where() puts a part of the frame last: the reference is the one after `parts`.)
      const refNow = now[parts.length];
      return parts.map((part, i) => {
        const { ldu, degrees } = motionOf(refBefore, before[i], refNow, now[i]);
        return { part, ldu: round(ldu), degrees: round(degrees), moved: ldu >= MOVED || degrees >= MOVED };
      });
    },
    async stops() {
      return page.evaluate(() => {
        const w = window as any;
        const seen = [...new Set<string>(w.stopsSeen)];
        w.stopsSeen = [];
        return seen;
      });
    },
    async reach(part) {
      // Round the model at the height the camera starts at, then from above and from below
      // (decision 279, item 4: the 8285's, 42078's and 42080's controls were seen from no point of
      // the first circle), each a turn of 12 steps; and from each, closer in (the mouse wheel).
      // At most REACH_MS in all: a part hidden from every side (the 42056's seat axles, inside
      // the seats' pin holes) took 37 minutes of rings round 72 views on a big model.
      const until = Date.now() + REACH_MS;
      let turns = 0;
      for (const tilt of [0, -150, 300]) {
        if (tilt && !(await viewer.orbit(0, tilt))) return -1;
        for (let i = 0; i < 12; i++, turns++) {
          if (Date.now() > until) return -1;
          if (await viewer.aim(part, until)) return turns;
          if (!(await viewer.orbit(120))) return -1;
        }
      }
      for (let zoom = 0; zoom < 3; zoom++) {
        if (Date.now() > until) return -1;
        const [x, y] = await middle(part);
        await page.mouse.move(x, y);
        await page.mouse.wheel(0, -400);
        await frames(page);
        for (let i = 0; i < 12; i++, turns++) {
          if (Date.now() > until) return -1;
          if (await viewer.aim(part, until)) return turns;
          if (!(await viewer.orbit(120))) return -1;
        }
      }
      return -1;
    },
    async orbit(dx, dy = 0) {
      for (const [x, y] of [[985, 685], [15, 685], [985, 15], [15, 120]]) {
        await page.mouse.move(x, y);
        if ((await page.evaluate(() => (window as any).kinebrick.setup.appearance.hoveredPart)) >= 0) continue;
        await page.mouse.down();
        for (let i = 1; i <= 10; i++) await page.mouse.move(x - (dx * i) / 10, y - (dy * i) / 10);
        await page.mouse.up();
        await frames(page);
        return true;
      }
      return false;
    },
    async close() {
      await browser.close();
    },
  };
  return viewer;
}

// What a function comes to by what moved, as the check has it: works if the control went at least
// half of `turned` (radians: as far as the check turned it) and every part it lists moved, partly
// if something moved (the control, or a part), no if nothing did.
export type Result = 'works' | 'partly' | 'no';
export function resultOf(control: { moved: boolean; degrees: number }, moved: { moved: boolean }[], turned: number): Result {
  const halfway = (turned / 2) * (180 / Math.PI);
  if (control.moved && control.degrees >= halfway && moved.every((m) => m.moved)) return 'works';
  return control.moved || moved.some((m) => m.moved) ? 'partly' : 'no';
}

// Whether the viewer shows at least what the check gives.
export const atLeast = (viewer: Result, check: Result) => ['no', 'partly', 'works'].indexOf(viewer) >= ['no', 'partly', 'works'].indexOf(check);

// Says the answer and ends: yes (exit 0) or no (exit 1), with what was seen and how long it took.
export function answer(yes: boolean, seen: string[], started: number): never {
  for (const line of seen) console.log(line);
  console.log(`${yes ? 'yes' : 'no'} (${Math.round((Date.now() - started) / 1000)} s)`);
  process.exit(yes ? 0 : 1);
}

const round = (x: number) => Math.round(x * 100) / 100;

// How far a part went, and turned in degrees, against a reference part, from the two parts'
// matrices before and now. Either may be stretched: LDraw models place flexible parts (a hose's
// segments, a string) by matrices that scale them, and the part of the frame measured against may
// be one (the 42099's frame part p140 is a hose segment four times as long as its shape). So the
// inverses are worked out, not taken as transposes: taken so, a wheel turned 80 degrees against
// that part came out as 0. The angle is from the trace of the part's motion, which a stretch of
// the part itself leaves as it is.
export function motionOf(refBefore: number[], before: number[], refNow: number[], now: number[]): { ldu: number; degrees: number } {
  const m = (e: number[]) => new Matrix4().fromArray(e);
  // The part's place in its reference's frame, before and now.
  const a = m(refBefore).invert().multiply(m(before));
  const b = m(refNow).invert().multiply(m(now));
  const motion = a.clone().invert().multiply(b).elements;
  // How far it went: from where it would be now had it kept its place in the reference.
  const kept = m(refNow).multiply(a).elements;
  const ldu = Math.hypot(now[12] - kept[12], now[13] - kept[13], now[14] - kept[14]);
  const degrees = (Math.acos(Math.max(-1, Math.min(1, (motion[0] + motion[5] + motion[10] - 1) / 2))) * 180) / Math.PI;
  return { ldu, degrees };
}

// The sweep's motor run (runMotor in sweep.ts) stops the motor in the page at the first of its
// turns that takes the motor's output `asked` radians from where it was (window.sweepSnap), or at
// an end of its travel, whichever comes first: run in the page with page.evaluate(watchMotor,
// { asked }) as the motor starts, it reads the output's turn after each of the motor's turns
// (setup.onMoved, called once a frame) and pauses the motor there. window.sweepUnwatch() puts
// setup.onMoved and setup.onMotorChanged back.
// The sweep's poll alone, every SETTLE_POLL ms, missed it where the motor runs to the end of its
// travel just past `asked`: it turns back there at once, and stays past `asked` for one frame,
// about 40 ms, each end. The 42129 Zetros Truck's steering motor (function 5) swings from end to
// end in about 805 ms, three of the poll's gaps of about 270 ms, so the polls fell on the same
// points of each swing, and the run went on for 13 to 56 seconds and 44 swings, where the motor
// first came past `asked` within a second (1 December 2026).
// An end: the viewer's motor turns back at the end of its travel (runMotor in interaction.ts),
// and says so by setup.onMotorChanged, called while it still runs and isn't paused; or it stops
// for good there (stuck both ways), no longer running. Either is an end, and the motor is paused
// at it (window.sweepEnded): watched for `asked` alone, the 42109's function 3 ran to its end,
// turned back, and was paused at `asked` on the other side, the reading of the wrong travel.
export function watchMotor({ asked }: { asked: number }) {
  const w = window as any;
  const k = w.kinebrick;
  const { onMoved, onMotorChanged } = k.setup;
  w.sweepEnded = false;
  w.sweepUnwatch = () => {
    k.setup.onMoved = onMoved;
    k.setup.onMotorChanged = onMotorChanged;
  };
  // The output's joint, kept in window.sweepJoint for the sweep's reading: a motor stopped for good
  // at an end is no longer the motor part, and its joint is still read there.
  w.sweepJoint = -1;
  const turned = () => {
    const part = k.interaction.motorPart();
    const link = part >= 0 ? k.kin.parentLink(k.mech.bodyOf[part]) : null;
    if (link) w.sweepJoint = link.joint;
    return w.sweepJoint >= 0 ? Math.abs(k.kin.jointAngles[w.sweepJoint] - w.sweepSnap.jointAngles[w.sweepJoint]) : 0;
  };
  k.setup.onMoved = () => {
    onMoved();
    if (turned() >= asked) k.interaction.pauseMotor(true);
  };
  k.setup.onMotorChanged = () => {
    onMotorChanged();
    // Not the motor's start (nothing turned yet), nor the pause above.
    if (w.sweepEnded || k.interaction.motorPaused() || turned() === 0) return;
    w.sweepEnded = true;
    if (k.interaction.motorRunning()) k.interaction.pauseMotor(true);
  };
}
