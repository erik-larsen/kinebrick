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

import { openModel, viewerAt } from './open-page.ts';
import { type Heard, listenTo, thrownIn } from './page-errors.ts';
import { cpus, loadavg } from 'node:os';
import { chromium, type Browser, type Page } from 'playwright';
import { Matrix4 } from 'three';
import { type Beside, besideEnd, besideStart, type Look } from '../beside.ts';
import { type LoopMoved, type LoopRead, LOOPS_ON_PAGE, loopsToRead, movedLoops, openedLoops } from '../loop-joints.ts';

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
  // The same along `points` on the screen.
  follow(points: [number, number][]): Promise<void>;
  // Where aim() last put the pointer, in pixels: the point a press grabs.
  pointer(): [number, number];
  // With `moveSettle` set (ms), push and turn wait after each pointer move until the viewer has
  // worked it off (interaction.dragBusy, and no search for pins running), at most that long a move (decision 506): how far a stroke
  // takes the model then turns on the strokes, not on how fast the machine works each move off.
  // Null (the default): the moves go one after another, as before. movesLimited counts the moves
  // that met the limit since it was last read and reset.
  moveSettle: number | null;
  movesLimited: number;
  // How long, in ms, push and turn wait once they let go for the air a valve's lever sets going to
  // stop (see waitAirDrive); 0 (the default) where the part pressed is no valve's lever.
  airWait: number;
  // The frame measure (see FRAME_HOOK): a press without `release` opens a window, and push or turn
  // closes it once the viewer has worked off the stroke (see endStroke); framesOpen and framesClose do so by hand (a
  // motor's run, a Play). takeFrames gives the windows since it was last called, and forgets them. The last
  // one says what else ran on the machine from the first one's opening until then (see beside.ts).
  framesOpen(press?: boolean): Promise<void>;
  // False while a hand's strokes are not to count in it (see pull-home.ts): no window opens then.
  measures: boolean;
  // `stroke`: the window's last second counts too (see frameFigures).
  framesClose(stroke?: boolean): Promise<void>;
  // The window round the let-go: endStroke opens it, and the page closes it by itself once it has drawn
  // STILL_FRAMES frames with nothing left to do, so that nothing waits for it between two strokes: a
  // wait there moved where the next stroke began on a set that rides on its springs (the 8466's
  // function 8). letGoDone waits for it, after a control's last stroke. Does nothing where none is open.
  letGoOpen(): Promise<void>;
  letGoDone(): Promise<void>;
  takeFrames(): Promise<FrameWindow[]>;
  // The chains, tracks and belts (scripts/loop-joints.ts): watched from loopsOpen on, LOOPS_MS apart; takeLoops ends that and
  // gives those that moved meanwhile, with what is wrong with them. Nothing is read, and [] given, where the model has none.
  loopsOpen(): Promise<void>;
  takeLoops(set: string): Promise<LoopMoved[]>;
  // Those at fault as the model opened, whether anything moves them or not.
  loopsOpened(set: string): { loop: string; faults: string[] }[];
  // What went wrong on the page since it was last asked (page-errors.ts), the first time with what came as the model opened.
  // `errors`: all of it so far, closing the page included.
  takeErrors(): Promise<Heard[]>;
  errors: Heard[];
  // The page's time for the calibration's fixed work when it opened, in ms (see calibrate).
  calibMs: number;
  // `centre`: where on the screen it turns about, asked before the press (centreOf); else asked as the turn begins.
  turn(part: number, turn: number, centre?: [number, number]): Promise<void>;
  centreOf(part: number): Promise<[number, number]>;
  // Where the parts are now, to compare with later (see moved).
  // Where parts are now; or, with `atStart`, where they were as the last row's motor started, where the
  // page has kept that (see keepStart in panel.ts).
  // With 'release', where they were just before the last stroke's pointer let go, with 'letGo' as that event ended (see
  // endStroke, keepAtRelease): what springs, the ground or gravity do once nothing holds the control is not the hand's.
  // Where they are now, if nothing was kept.
  where(parts: number[], at?: boolean | HandReading): Promise<number[][]>;
  // How far each part went, in LDU, and turned, in degrees, against `against` (a part of the
  // frame if -1; else one of `parts`), since `before` (from where(parts)). `at` as in where().
  moved(parts: number[], before: number[][], against?: number, at?: boolean | HandReading): Promise<{ part: number; ldu: number; degrees: number; moved: boolean }[]>;
  // The pairs of parts whose collision stopped a motion since the last call.
  stops(): Promise<string[]>;
  // Puts the pointer on `part`, turning the camera round the model first if it can't be seen, as a
  // user would (up to 12 times): how many turns that took, or -1 if it still can't be seen.
  // With `close`: where no such view shows it, the camera is put close to the part (see CLOSE_VIEWS), and
  // `closeView` says from where; null where a usual view did.
  reach(part: number, close?: boolean): Promise<number>;
  closeView: CloseView | null;
  // Where the last reach's close views came to CLOSE_MS: the distance they had come to, in LDU (that one and the
  // nearer ones not all tried); null where they did not. A part not seen then may still be in sight from there.
  closeRanOut: number | null;
  // reach()'s usual views alone.
  reachRound(part: number): Promise<number>;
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
// The views from close by that reach() tries where every usual one fails: `from` LDU off the part's middle, `up`
// degrees above level, `round` degrees about the upright. From within a wagon the camera sees the 7722's chair
// under the roof, which no view from outside does. The viewer lets a person zoom in and pan as near. All views
// at one distance before a nearer one is tried: a stroke is so many pixels, and from close by it asks for less of
// the part (100 pixels are some 45 LDU from 500 off, 11 from 120). At the first distance that shows it, the view
// that shows the most of the part's points (its middle and grab points) is taken, the first of equals. Those from
// a little above come before the level, the steep and those from below.
// The three nearest are for parts deep in a model, in sight only from between the parts round them: the 42131's p3168
// from 80, the 41999's p0 and the 8868's p2093 from 50, the 42078's p1326 from 30 (2026-12-27).
export type CloseView = { from: number; up: number; round: number };
export const CLOSE_VIEWS: CloseView[] = [500, 260, 120, 80, 50, 30].flatMap((from) => [30, 45, 15, 60, 0, 75, -30, -60].flatMap((up) => Array.from({ length: 24 }, (_, k) => ({ from, up, round: 15 * k }))));
// And for how long, in ms: a limit of their own, since the usual views may use up all of REACH_MS on a big model.
export const CLOSE_MS = 120_000;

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

// A script for the page: answers once the viewer has worked off what the pointer asked of it, no
// search for pins running, and has then drawn `frames` more frames with nothing left to do. True;
// or false after `most` ms with a move still not worked off (PIN_SEARCH_MS for a search). As a
// string: a function would be given esbuild's __name, which the page lacks.
export const workedOff = (most: number, frames = 0) => `new Promise((resolve) => {
      const k = window.kinebrick;
      const until = performance.now() + ${most};
      const pinsUntil = performance.now() + ${PIN_SEARCH_MS};
      let still = 0;
      const look = () => {
        const busy = k.interaction.dragBusy();
        const searching = k.setup.pinSearches > 0;
        if (!busy && !searching) {
          if (still >= ${frames}) return resolve(true);
          still++;
        } else {
          still = 0;
          if ((busy && performance.now() > until) || (searching && performance.now() > pinsUntil)) return resolve(false);
        }
        requestAnimationFrame(look);
      };
      look();
    })`;

// How many frames the page draws after a stroke's last move is worked off before the frame window
// closes: some of the page's work waits for a frame in which no move is owed (the pins of a cylinder
// that a valve's lever drives), and the frame after it shows that work done. The window closed at the
// last move, and the 8464's boom (function 7) read 17 ms for its longest gap, though its pins were
// searched for and its mechanism read afresh, over a second's work (gate 760).
export const STILL_FRAMES = 2;

// Ends a stroke whose moves are made (push, turn): the frame window closed, and the pointer let go
// once nothing moves. The window stays open until the page has drawn STILL_FRAMES frames with
// nothing left to do; for a valve's lever (`airWait`) until its cylinders have stopped, after the
// let-go too, as a Play's does. Not the settle's still second, where the lever is no valve's.
// `caught`: whether the last move was worked off; where it was not, no frames are waited for.
// What the page does as the pointer lets go (above all reading the mechanism afresh) is measured in a
// window of its own, where the lever is no valve's: from the settle's still second until the page
// closes it (see Viewer, FRAME_HOOK and letGoFigures). Opened only: how far the parts went is measured first. Where
// they stand is kept just before the pointer lets go and as its event ends (`keep`, see keepAtRelease): from then on the springs
// settle and a sprung control goes back, some of the way before a reading asked for after it is made. Not for a
// valve's lever, whose cylinders go on moving after the let-go.
// Not with moveSettle null, where there is no still second.
export async function endStroke(
  v: { moveSettle: number | null; airWait: number; framesClose: (stroke?: boolean) => Promise<void>; letGoOpen: () => Promise<void> },
  page: Parameters<typeof waitAirDrive>[0],
  does: { caughtUp: (frames?: number) => Promise<boolean>; settle: () => Promise<void>; keep: () => Promise<void>; letGo: () => Promise<void> },
  caught: boolean,
): Promise<void> {
  if (caught) await does.caughtUp(STILL_FRAMES);
  const alone = v.moveSettle !== null && !v.airWait;
  if (alone) {
    await v.framesClose(true);
    await v.letGoOpen();
  }
  await does.settle();
  await does.caughtUp();
  if (!v.airWait && !alone) await v.framesClose(true);
  if (!v.airWait) await does.keep();
  await does.letGo();
  if (!v.airWait) return;
  await waitAirDrive(page, v.airWait);
  await does.caughtUp(STILL_FRAMES);
  await v.framesClose(true);
}

// Run in the page just before the pointer lets go: keeps where the parts stand (`release`), and has the let-go's own
// event keep it once more as it ends (`letGo`), heard on the window, after the viewer's own listeners. What the viewer
// does to finish the hand's move is done inside that event: endDrag in interaction.ts puts a stepper on its nearest
// step, and onDragEnded slides a driving ring that a catch shifts (meshAfresh in main.ts). The springs, the weight of
// what hangs and the ground move the parts only from the next frame on (settleOn, weighFrame).
export const keepAtRelease = () => {
  const w = window as any;
  const k = w.kinebrick;
  const release = k.matrices();
  // Until that event comes, and where it never does (the pointer already up), the first reading stands for both: the
  // places at the moment of asking would count what fell since.
  // `held`: the part that the hand holds, which need not be the one it aimed at (see pull-home.ts).
  const kept: any = { places: { release, letGo: release }, mech: k.mech, jointAngles: k.kin.jointAngles.slice(), held: k.interaction?.dragState?.()?.part ?? null };
  w.atRelease = kept;
  w.addEventListener('pointerup', () => { kept.places.letGo = k.matrices(); }, { once: true });
};
export type HandReading = 'release' | 'letGo';

// How far a stroke moved the parts, by both readings that keepAtRelease keeps; `measure` keeps the larger. The first
// alone missed the rings and steppers (the 42055's function 6 and the 42083's 2, 2026-12-30); the second alone, a
// control that the let-go puts back (a pawl's).
export async function measureStroke(measure: (at: HandReading) => Promise<void>): Promise<void> {
  await measure('release');
  await measure('letGo');
}

// A page opened in the place of another in the middle of a control's strokes: what the old one saw of its loops, and the new one,
// which watches them on.
export async function nextPage<P extends { v: Pick<Viewer, 'loopsOpen' | 'takeLoops' | 'close'> }>(old: Pick<Viewer, 'takeLoops' | 'close'>, set: string, open: () => Promise<P>): Promise<P & { loops: LoopMoved[] }> {
  const loops = await old.takeLoops(set);
  await old.close();
  const page = await open();
  await page.v.loopsOpen();
  return { ...page, loops };
}

// A row's further rounds, if it plays any, and then its loops and the parts that lost their place (`lost`, see each-frame.ts):
// the rounds take them further than the time before, and a part may lose its place in them alone.
export async function seenAfter<R>(v: Pick<Viewer, 'takeLoops'>, set: string, rounds: () => Promise<R>, lost: () => Promise<number[]>): Promise<{ rounds: R; loops: LoopMoved[]; lost: number[] }> {
  const played = await rounds();
  return { rounds: played, loops: await v.takeLoops(set), lost: await lost() };
}

// A page's roll with what its loops and its errors were meanwhile: a roll runs the tracks of a model that stands on them. Null, as
// `roll` gives it, for a model that stands on no wheels, unless something went wrong even so.
export async function rollSeen(v: Pick<Viewer, 'loopsOpen' | 'takeLoops' | 'takeErrors'>, set: string, roll: () => Promise<Record<string, unknown> | null>): Promise<Record<string, unknown> | null> {
  await v.loopsOpen();
  const rolled = await roll().catch((e) => ({ error: String(e).slice(0, 200) }));
  const loops = await v.takeLoops(set);
  const errors = await v.takeErrors();
  if (!rolled && !loops.length && !thrownIn(errors).length) return null;
  return { ...(rolled ?? { error: 'it stands on no wheels or tracks' }), ...(loops.length ? { loops } : {}), ...(errors.length ? { errors } : {}) };
}

// Waits until the page has drawn two frames: what a step of the camera, or a model just opened,
// needs before the next look (where fixed waits of 300 and 1,000 ms stood; decision 389's step 9).
export async function frames(page: Page) {
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

// How the browser under test is launched. Without a window, Chromium draws WebGL in software
// (SwiftShader), and the viewer draws every frame: one browser took 3 to 4 of the Mac's cores to
// draw, idle or not, and a drag of the 9397's steering did 15 steps in 20 s against 59 with the
// graphics card (decision 273, 2026-11-21). On a Mac it draws with Metal: 0.2 of a core.
// KINEBRICK_SOFTWARE_GL=1 keeps the software drawing. KINEBRICK_ANGLE names another way to the card, for a
// machine that is no Mac (a test runner on Linux: vulkan or gl-egl); without it such a machine draws in software.
const angle = process.env.KINEBRICK_ANGLE ?? (process.platform === 'darwin' ? 'metal' : '');
export const LAUNCH = {
  headless: true,
  args: angle && !process.env.KINEBRICK_SOFTWARE_GL ? [`--use-angle=${angle}`, '--enable-gpu', '--ignore-gpu-blocklist'] : [],
};

// How often a loop's links are read while it runs: what it costs in frames is measured before this goes in.
const LOOPS_MS = 250;

export async function open(file: string, settings = ''): Promise<Viewer> {
  const base = viewerAt(process.argv[2] ?? 'http://localhost:5174');
  const browser = await chromium.launch(LAUNCH);
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  await page.addInitScript(FRAME_HOOK);
  const ear = listenTo(page);
  // The feel (src/feel.ts) stays off (option=plain), so every stored verdict is made without it,
  // unless the settings ask for it (scripts/drags/coast.ts).
  const plain = /(^|&)option=[^&]*\bfeel\b/.test(settings) ? '' : ',plain';
  // (Closed where no model opens, too: a script that goes on to the next one would leave a browser running each time.)
  await openModel(page, `${base}/?file=${encodeURIComponent(file)}&option=debug${plain}${LIBRARY}${VIEWER_SETTINGS}${settings ? '&' + settings : ''}`, 300_000).catch(async (e) => {
    await browser.close();
    throw e;
  });
  await frames(page);
  const calibMs = await calibrate(page);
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
      // Not for a push's longer step (setup.longStep): refused, it is taken again by halves down to
      // the push's usual step, which meets what is in the way and is counted.
      if (hit && Array.isArray(hit) && !k.setup.longStep) w.stopsSeen.push(hit[0] === hit[1] ? `ground: p${hit[0]}` : hit.join('/'));
      return hit;
    };
  });
  // Its chains, tracks and belts, as the model opens.
  const loops = await loopsToRead(page, file);
  if (loops.length) {
    await page.evaluate(LOOPS_ON_PAGE);
    await page.evaluate((l) => (window as any).kbLoops.begin(l), loops);
  }
  const loopsAtOpening = loops.length ? ((await page.evaluate('window.kbLoops.seen()')) as LoopRead[]) : [];
  const opening = await ear.take(true);
  // A part of the frame, what parts are measured against unless another is named.
  const framePart: number = await page.evaluate(() => (window as any).kinebrick.mech.bodyOf.indexOf(0));
  // The parts of the frame as opened, each with its place against framePart. Pins freed later may leave
  // framePart in another body: the 9392's rear arm holds the model's first part, and once its pin was freed,
  // the arm measured against it "did not move" while it swung.
  await page.evaluate((ref) => {
    const { mech, matrices } = (window as any).kinebrick;
    const all = matrices();
    const back = all[ref].clone().invert();
    (window as any).kbFrame = mech.bodies[0].parts.map((part: number) => ({ part, at: back.clone().multiply(all[part]) }));
  }, framePart);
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
  // What is on the page, but not what the Mechanisms card says of a row (Play Hints), which may name pins too.
  const label = () =>
    page.evaluate(() => [...document.querySelectorAll('div')].filter((d) => d.children.length === 0 && d.getClientRects().length > 0 && !d.matches('#label .name')).map((d) => d.textContent ?? '').find((t) => t.includes(' · ') && !/ parts · /.test(t)) ?? '');
  const messages = () =>
    page.evaluate(() => [...document.querySelectorAll('div')].filter((d) => d.children.length === 0 && d.getClientRects().length > 0 && !d.matches('#label .name')).map((d) => d.textContent ?? '').filter((t) => t.length < 200 && /pins|can't|jammed|Finding/i.test(t)));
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
  // `frames`: how many more frames it then waits for (see workedOff). False where it gave up.
  const caughtUp = async (frames = 0): Promise<boolean> => {
    if (viewer.moveSettle === null) return true;
    const done = (await page.evaluate(workedOff(viewer.moveSettle, frames))) as boolean;
    if (!done) viewer.movesLimited++;
    return done;
  };
  const keep = async () => {
    await page.evaluate(keepAtRelease);
  };
  const letGo = async () => {
    if (down) await page.mouse.up();
    down = false;
  };

  // The camera put at a close view of `part`, looking at its middle.
  const lookFrom = async (part: number, view: CloseView) => {
    await page.evaluate(([p, from, up, round]) => {
      const { setup, matrices } = (window as any).kinebrick;
      const { camera, controls, ldrawSpace } = setup;
      const middle = camera.position.clone().setFromMatrixPosition(matrices()[p]).applyMatrix4(ldrawSpace.matrixWorld);
      const scale = camera.position.clone().setFromMatrixScale(ldrawSpace.matrixWorld).y;
      const [u, r] = [(up * Math.PI) / 180, (round * Math.PI) / 180];
      camera.position.set(Math.cos(u) * Math.cos(r), Math.sin(u), Math.cos(u) * Math.sin(r)).multiplyScalar(from * scale).add(middle);
      controls.target.copy(middle);
      controls.update();
      camera.updateMatrixWorld();
    }, [part, view.from, view.up, view.round]);
  };
  // How many of the part's points the pointer finds it at, as the camera stands.
  const pointsSeen = async (part: number) => {
    const points = [await middle(part), ...(await grabPoints(part))];
    return page.evaluate(({ p, points }) => {
      const { renderer, appearance } = (window as any).kinebrick.setup;
      let seen = 0;
      for (const [clientX, clientY] of points) {
        renderer.domElement.dispatchEvent(new PointerEvent('pointermove', { clientX, clientY, pointerId: 1, bubbles: true, pointerType: 'mouse', isPrimary: true }));
        if (appearance.hoveredPart === p) seen++;
      }
      return seen;
    }, { p: part, points });
  };
  // Where the camera stood before the close views: put back where they fail too, and before the next reach(), whose
  // usual views else went round from within the model.
  let kept: number[] | null = null;
  const putBack = async () => {
    if (!kept) return;
    await page.evaluate((at) => {
      const { camera, controls } = (window as any).kinebrick.setup;
      camera.position.fromArray(at, 0);
      controls.target.fromArray(at, 3);
      controls.update();
      camera.updateMatrixWorld();
    }, kept);
    await frames(page);
    kept = null;
    viewer.closeView = null;
    found.clear();
  };
  const reachClose = async (part: number): Promise<boolean> => {
    const until = Date.now() + CLOSE_MS;
    kept = await page.evaluate(() => {
      const { camera, controls } = (window as any).kinebrick.setup;
      return [...camera.position.toArray(), ...controls.target.toArray()];
    });
    for (const from of new Set(CLOSE_VIEWS.map((v) => v.from))) {
      let [best, most]: [CloseView | null, number] = [null, 0];
      for (const view of CLOSE_VIEWS.filter((v) => v.from === from)) {
        if (most === 7) break;
        if (Date.now() > until) {
          viewer.closeRanOut ??= from;
          break;
        }
        await lookFrom(part, view);
        const seen = await pointsSeen(part);
        if (seen > most) [best, most] = [view, seen];
      }
      if (!best) continue;
      await lookFrom(part, best);
      await frames(page);
      found.delete(part);
      if (!(await viewer.aim(part))) continue;
      viewer.closeView = best;
      return true;
    }
    await putBack();
    return false;
  };

  // The machine as the frame windows' first one opened (see takeFrames).
  let measuring: Look | null = null;
  const viewer: Viewer = {
    page,
    browser,
    closeView: null,
    closeRanOut: null,
    moveSettle: null,
    movesLimited: 0,
    airWait: 0,
    measures: true,
    calibMs,
    async framesOpen(press = false) {
      if (!viewer.measures) return;
      measuring ??= besideStart();
      await page.evaluate(`window.kbFrames.openWindow(${press})`);
    },
    async framesClose(stroke = false) {
      await page.evaluate(`window.kbFrames.closeWindow(${stroke})`);
    },
    async letGoOpen() {
      if (!viewer.measures) return;
      await page.evaluate('window.kbFrames.openLetGo()');
    },
    async letGoDone() {
      if (viewer.moveSettle === null || !(await page.evaluate('window.kbFrames.letGoIsOpen()'))) return;
      // Not by caughtUp: a let-go that takes longer than moveSettle is no move that wasn't worked off.
      const done = (await page.evaluate(workedOff(viewer.moveSettle, STILL_FRAMES))) as boolean;
      await page.evaluate(`window.kbFrames.closeLetGo(${!done})`);
    },
    errors: [],
    async takeErrors() {
      const heard = [...opening.splice(0), ...(await ear.take())];
      viewer.errors.push(...heard);
      return heard;
    },
    async loopsOpen() {
      if (loops.length) await page.evaluate(`window.kbLoops.start(${LOOPS_MS})`);
    },
    loopsOpened: (set: string) => openedLoops(set, loops, loopsAtOpening),
    async takeLoops(set: string) {
      return loops.length ? movedLoops(set, loops, (await page.evaluate('window.kbLoops.stop()')) as LoopRead[]) : [];
    },
    async takeFrames() {
      const windows = (await page.evaluate('window.kbFrames.take()')) as FrameWindow[];
      const beside = besideEnd(measuring);
      measuring = null;
      if (windows.length && beside) windows[windows.length - 1].beside = beside;
      return windows;
    },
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
      // A press that a stroke follows opens a frame window, which the stroke closes.
      if (!release) await viewer.framesOpen();
      await page.evaluate(() => { (window as any).atRelease = null; });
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
      let caught = true;
      for (let i = 1; i <= 20; i++) {
        await page.mouse.move(at[0] + (dx * i) / 20, at[1] + (dy * i) / 20);
        caught = await caughtUp();
      }
      await endStroke(viewer, page, { caughtUp, settle, keep, letGo }, caught);
    },
    async follow(points) {
      let caught = true;
      for (const [x, y] of points) {
        await page.mouse.move(x, y);
        caught = await caughtUp();
      }
      await endStroke(viewer, page, { caughtUp, settle, keep, letGo }, caught);
    },
    async centreOf(part) {
      return (await page.evaluate(([x, y]) => (window as any).kinebrick.interaction.turnCentre(x, y), at)) ?? (await middle(part));
    },
    async turn(part, turn, centre) {
      // Round where the viewer turns the part about (turnCentre: its axle level with the point
      // grabbed), so that the pointer's first move, out from the grabbed point to the circle, is
      // straight out from there and sweeps no angle; round the part's middle where that isn't known.
      const [cx, cy] = centre ?? (await viewer.centreOf(part));
      const a0 = Math.atan2(at[1] - cy, at[0] - cx);
      const r = Math.max(40, Math.hypot(at[0] - cx, at[1] - cy));
      let caught = true;
      for (let i = 1; i <= 40; i++) {
        const a = a0 + (turn * i) / 40;
        await page.mouse.move(cx + r * Math.cos(a), cy + r * Math.sin(a));
        caught = await caughtUp();
      }
      await endStroke(viewer, page, { caughtUp, settle, keep, letGo }, caught);
    },
    async where(parts, at = false) {
      const all = [...parts, framePart];
      const m = await page.evaluate(([ps, when]) => {
        const { mech, matrices } = (window as any).kinebrick;
        const every = (typeof when === 'string' ? (window as any).atRelease?.places[when] : when && (window as any).placesAtStart) || matrices();
        const places = (ps as number[]).map((p) => every[p].elements.slice());
        // framePart's place as the frame carries it, where it is no longer in the frame (see kbFrame).
        const ref = (ps as number[])[ps.length - 1];
        const kept = mech.bodyOf[ref] === 0 ? undefined : (window as any).kbFrame.find((f: { part: number }) => mech.bodyOf[f.part] === 0);
        if (kept) places[places.length - 1] = every[kept.part].clone().multiply(kept.at.clone().invert()).elements.slice();
        return places;
      }, [all, at] as const);
      return m;
    },
    async moved(parts, before, against = -1, at = false) {
      // `before` is from where(parts): the parts, then a part of the frame.
      const ref = against >= 0 ? against : framePart;
      const now = await viewer.where([...parts, ref], at);
      const refBefore = against >= 0 ? (await viewerBefore(before, parts, against)) : before[before.length - 1];
      // (where() puts a part of the frame last: the reference is the one after `parts`.)
      const refNow = against >= 0 ? now[parts.length] : now[now.length - 1];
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
    async reach(part, close = false) {
      await putBack();
      viewer.closeRanOut = null;
      const turns = await viewer.reachRound(part);
      return turns >= 0 || !close ? turns : (await reachClose(part)) ? 0 : -1;
    },
    async reachRound(part) {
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
      if (!page.isClosed()) await viewer.takeErrors().catch(() => []);
      await browser.close();
    },
  };
  return viewer;
}

// The frame measure (the orchestrator's ruling of 2026-12-10 on Erik's bar: a set is green only where
// every function holds 10 frames a second in the viewer; he found the 42129 at 3 or less when rolled).
// Put in the page before its own code: every frame the browser draws is counted once (by the time
// requestAnimationFrame gives its callbacks, the same for all of a frame's), while a window is open.
// A window also keeps the press's freeze: from the pointer's press (or, for a Play, from the click on its
// button) to the first frame after it; and the solver's steps (the outermost
// calls of turnJoint and the push's steps, on whichever Kinematics the page has now).
// As a string: the page lacks esbuild's __name.
export const FRAME_HOOK = `(() => {
  const w = window;
  if (w.kbFrames) return;
  // onFrame: called once for each frame drawn (see each-frame.ts), or null.
  const fw = { open: null, windows: [], pressAt: null, clicks: false, kin: null, depth: 0, onFrame: null, still: 0 };
  w.kbFrames = fw;
  fw.openWindow = (press) => {
    // A let-go's window still open: cut off by the next stroke, and kept, with no frame since the let-go
    // too (so looks a freeze that the next stroke's press came into). With no let-go in it, dropped.
    if (fw.letGoIsOpen()) {
      if (fw.open.released !== undefined) fw.closeLetGo(true);
      else fw.open = null;
    }
    if (fw.open) fw.closeWindow();
    fw.open = { at: performance.now(), end: 0, t: [], press: [], pressed: [], steps: 0 };
    fw.pressAt = null;
    fw.wait = -1;
    fw.clicks = !!press; // the click on a button, which no pointer presses, is the press
  };
  fw.openLetGo = () => {
    fw.openWindow(false);
    fw.open.letGo = true;
  };
  fw.letGoIsOpen = () => !!fw.open && !!fw.open.letGo;
  fw.closeLetGo = (limited) => {
    if (!fw.letGoIsOpen()) return;
    if (limited) fw.open.limited = true;
    fw.closeWindow(false);
  };
  fw.closeWindow = (stroke) => {
    if (!fw.open) return;
    if (stroke) fw.open.stroke = true;
    fw.open.end = performance.now();
    fw.windows.push(fw.open);
    fw.open = null;
    fw.pressAt = null;
  };
  fw.take = () => {
    const out = fw.windows;
    fw.windows = [];
    return out;
  };
  addEventListener('pointerdown', () => { if (fw.open) { fw.pressAt = performance.now(); fw.clicks = false; } }, true);
  addEventListener('click', () => { if (fw.open && fw.clicks) { fw.pressAt = performance.now(); fw.clicks = false; } }, true);
  // Before the page's own answer to it: capturing, on the window.
  addEventListener('pointerup', () => { if (fw.open && fw.open.letGo) { fw.open.released = performance.now(); fw.still = 0; } }, true);
  const counted = (kin, name) => {
    const f = kin[name];
    if (typeof f !== 'function') return;
    kin[name] = function (...args) {
      if (fw.depth === 0 && fw.open) fw.open.steps++;
      fw.depth++;
      try { return f.apply(this, args); } finally { fw.depth--; }
    };
  };
  const raf = w.requestAnimationFrame.bind(w);
  let last = -1;
  w.requestAnimationFrame = (cb) => raf((t) => {
    const kin = w.kinebrick && w.kinebrick.kin;
    if (kin && fw.kin !== kin) {
      fw.kin = kin;
      for (const name of ['turnJoint', 'pushStepByTiers', 'pushStepHoldingEnds']) counted(kin, name);
    }
    if (t !== last) {
      last = t;
      if (fw.open) {
        fw.open.t.push(t);
        const waits = w.kinebrick && w.kinebrick.shiftWaits && w.kinebrick.shiftWaits();
        if (waits && waits.waiting > 0) {
          const spans = (fw.open.still = fw.open.still || []);
          // Another wait right after one: the frame between them, which may be long, is none of either.
          if (fw.wait === waits.waited.length) spans[spans.length - 1][1] = t;
          else spans.push([t, t]);
          fw.wait = waits.waited.length;
        } else fw.wait = -1;
        if (fw.open.released !== undefined) {
          const k = w.kinebrick;
          if (k.interaction.dragBusy() || k.setup.pinSearches > 0) fw.still = 0;
          else if (fw.still++ >= ${STILL_FRAMES}) fw.closeLetGo(false);
        }
      }
      if (fw.open) {
        // The freeze from the time the frame's callbacks run: the frame's own time (t) is when it
        // began, which may come before a press handled within it.
        if (fw.pressAt !== null) {
          fw.open.press.push(Math.max(0, performance.now() - fw.pressAt));
          fw.open.pressed.push([fw.pressAt, t]);
          fw.pressAt = null;
        }
      }
      // An error in it must not stop the page's own frames.
      try { if (fw.onFrame) fw.onFrame(); } catch (e) { fw.onFrame = null; console.error(e); }
    }
    cb(t);
  });
})()`;

// `letGo`: a window round the pointer's letting go (see endStroke); `released`: when it let go;
// `limited`: the next stroke, or the end of the wait, came before the page had nothing left to do.
// `pressed`: for each press, when it came and the time of the first frame after it.
// `still`: each time a row waited in it for the page's helper to read the mechanism (shiftReads in main.ts), from the first
// frame that found it waiting to the last (see withoutWaits).
export type FrameWindow = { at: number; end: number; t: number[]; press: number[]; pressed?: [number, number][]; steps: number; stroke?: boolean; beside?: Beside; letGo?: boolean; released?: number; limited?: boolean; still?: [number, number][] };

// The calibration: a fixed piece of work in the page (5 million multiply-adds), its median time of
// three, in ms. CALIB_IDLE_MS is its time on this machine (the 32 GB Mac mini, headless Chromium)
// with nothing else busy; a page that takes longer shares the machine.
export const CALIB_IDLE_MS = 22;
export async function calibrate(page: Page): Promise<number> {
  const runs: number[] = [];
  for (let k = 0; k < 3; k++) runs.push(await page.evaluate(`(() => { const s = performance.now(); let x = 0; for (let i = 0; i < 5e6; i++) x = (x * 1.0000001 + i) % 1e9; window.kbCalib = x; return performance.now() - s; })()`) as number);
  return runs.sort((a, b) => a - b)[1];
}

// The bar (Erik, 2026-12-10): a function is below it where the worst second of its slowest control
// has fewer than BAR_FPS frames, the press's freeze counted; NEAR_FPS and under is near it.
export const BAR_FPS = 10;
export const NEAR_FPS = 15;
// Under this, the measure is made once more, alone (sweep.ts --frames-again), and the better kept.
export const AGAIN_FPS = 12;

export type FrameFigures = {
  closeFrom?: number; // drawn from a close view, this many LDU off the control (see CLOSE_VIEWS): a view few people look from
  window?: 2; // a stroke's figures, its window open to its end (see endStroke) and its last second counted; without it, from before gate 761, closed at the last move, or a motor's run or a Play
  median: number; // frames a second: the median of the whole seconds of all the windows
  // The fewest frames in any whole second, counted from a window's opening (a window under a second:
  // its own rate), and in a stroke's last second, counted back from its closing. The seconds from the
  // opening leave out what is over a whole number of them, the end of the stroke, where work done late
  // stands: the 8868's function 5 had a gap of 433 ms, and 57 frames in its worst second (gate 760).
  worst: number;
  longestMs: number; // the longest gap between frames, from a window's opening to its closing
  pressMs: number | null; // the longest press's freeze: from the press (a Play's click) to the first frame after it
  // The stalls: see stallFigures. Not judged (STALLS_NOT_JUDGED).
  stallMs?: number | null;
  stallAt?: number | null;
  gaps200?: number | null;
  steps: number; // the solver's steps in the windows
  frames: number;
  seconds: number; // the windows' time in all
  calib: number; // the page's calibration time over CALIB_IDLE_MS (1: the machine as idle)
  load: number; // the machine's load average (1 minute) when the figures were taken
  cores: number;
  pages: number; // the sweep's pages at once (KB_SWEEP_PAGES), 1 for panel.ts
  loaded: boolean; // calib over 1.5, or load over cores less pages. Only a mark: what counts goes by `load` (noProof in green.ts)
  // What else ran on the machine from just before the first window's opening until just after the windows were
  // taken: not this script nor its browser, which are the measure (see beside.ts). None in older records.
  beside?: Beside;
};

// A stall is any gap between frames after the first frame that follows a press: someone who holds the control, or
// watches a Play, sees the model stand still. The press's own freeze is pressMs, not a stall; a let-go's is in
// letGoFigures. `pressMs` is the longest press's freeze, `stallMs` is the longest of the windows, `stallAt` when it began, in ms from the press before it
// (from the click, for a Play), `gaps200` how many were longer than STALL_LONG ms. All null where no press was
// answered by a frame. Used by the sweep, the Play test and the train's frames (scripts/train-fps.ts).
export type StallFigures = { pressMs: number | null; stallMs: number | null; stallAt: number | null; gaps200: number | null };
export const STALL_LONG = 200;
// Said in each record that holds them (the orchestrator, 27 December 2026: no verdict and no green rule reads them
// before a limit is set, from the figures of all green sets of one gate).
export const STALLS_NOT_JUDGED = 'stallMs, stallAt and gaps200 are a report only: no verdict reads them';
export function stallFigures(windows: FrameWindow[]): StallFigures {
  const press = windows.filter((w) => !w.letGo).flatMap((w) => w.press);
  let longest: StallFigures = { pressMs: press.length ? Math.round(Math.max(...press)) : null, stallMs: null, stallAt: null, gaps200: null };
  for (const w of windows) {
    if (w.letGo || !w.pressed?.length) continue;
    const times = [...w.t.filter((t) => t <= w.end), w.end];
    for (let i = 1; i < times.length; i++) {
      const press = w.pressed.filter(([, first]) => first <= times[i - 1]).at(-1);
      // Before the first press's frame, or up to the first frame after another press (its pressMs).
      if (!press || w.pressed.some(([, first]) => first === times[i])) continue;
      const gap = Math.round(times[i] - times[i - 1]);
      const gaps200 = (longest.gaps200 ?? 0) + (gap > STALL_LONG ? 1 : 0);
      longest = gap > (longest.stallMs ?? -1) ? { ...longest, stallMs: gap, stallAt: Math.max(0, Math.round(times[i - 1] - press[0])), gaps200 } : { ...longest, gaps200 };
    }
  }
  return longest;
}

// A window without its waits for a reading, what follows each moved up. The model stands still while it waits and the
// page draws fast, which flattered a Play's frames: the 42055's function 6 had 17 frames in its middle second with a wait
// of 13.5 s in it, and 5 without one (the iMac, 31 December 2026). The frames before and after a wait stay, however long.
export function withoutWaits(w: FrameWindow): FrameWindow {
  const { still, ...rest } = w;
  if (!still?.length) return rest;
  const up = (t: number) => t - still.reduce((sum, [from, to]) => sum + Math.max(0, Math.min(t, to) - from), 0);
  const drawn = w.t.filter((t) => !still.some(([from, to]) => t > from && t <= to));
  return { ...rest, at: up(w.at), end: up(w.end), t: drawn.map(up), ...(w.pressed ? { pressed: w.pressed.map(([at, first]) => [up(at), up(first)] as [number, number]) } : {}) };
}

// The figures of a set of windows (one control's strokes, one Play), or null if there are none.
export function frameFigures(windows: FrameWindow[], calibMs: number, pages = Number(process.env.KB_SWEEP_PAGES ?? 1)): FrameFigures | null {
  // On whichever window has it: takeFrames puts it on the last, which a let-go's may be, so it is read before those are taken out.
  const beside = windows.find((w) => w.beside)?.beside;
  windows = windows.filter((w) => !w.letGo); // measured apart (see letGoFigures)
  if (!windows.length) return null;
  const perSecond: number[] = [];
  const last: number[] = []; // the frames of each stroke's last second
  let longest = 0;
  let frames = 0;
  let seconds = 0;
  let steps = 0;
  for (const w of windows) {
    const length = w.end - w.at;
    seconds += length;
    frames += w.t.length;
    steps += w.steps;
    const times = [w.at, ...w.t.filter((t) => t >= w.at && t <= w.end), w.end];
    for (let i = 1; i < times.length; i++) longest = Math.max(longest, times[i] - times[i - 1]);
    const whole = Math.floor(length / 1000);
    if (whole === 0) {
      if (length > 0) perSecond.push((w.t.length * 1000) / length);
      continue;
    }
    for (let k = 0; k < whole; k++) perSecond.push(w.t.filter((t) => t >= w.at + k * 1000 && t < w.at + (k + 1) * 1000).length);
    if (w.stroke) last.push(w.t.filter((t) => t > w.end - 1000 && t <= w.end).length);
  }
  const sorted = [...perSecond].sort((a, b) => a - b);
  const round1 = (x: number) => Math.round(x * 10) / 10;
  const load = round1(loadavg()[0]);
  const cores = cpus().length;
  const calib = Math.round((calibMs / CALIB_IDLE_MS) * 100) / 100;
  return {
    ...(windows.some((w) => w.stroke) ? { window: 2 as const } : {}),
    median: round1(sorted[Math.floor(sorted.length / 2)] ?? 0),
    worst: round1(Math.min(sorted[0] ?? 0, ...last)),
    longestMs: Math.round(longest),
    ...stallFigures(windows),
    steps,
    frames,
    seconds: round1(seconds / 1000),
    calib,
    load,
    cores,
    pages,
    loaded: calib > 1.5 || load > cores - pages,
    ...(beside ? { beside } : {}),
  };
}

// What the page did as the pointer let go, over a control's strokes: the longest gap between frames
// from the let-go on, how long the page took until nothing was left to do, and the fewest frames in
// any whole second from the let-go and in the last second, which begins before a let-go that took
// less (`worst`, null where no whole second was measured). `limited`: at how many let-gos the wait for
// the page gave up. The time the sweep takes to measure the parts is in `ms`.
// Work that begins later than the page's first frames with nothing left to do (a reading made by a
// worker, springs still settling) is not in it: with no drag, the viewer is not busy at once.
// Its own figure beside the row's: it does not count under the bar (the orchestrator, 26 December
// 2026: printed for one gate first). Null where no let-go was measured.
export type LetGoFigures = { worst: number | null; longestMs: number; ms: number; limited?: number };
export function letGoFigures(windows: FrameWindow[]): LetGoFigures | null {
  const all = windows.filter((w) => w.letGo && w.released !== undefined);
  if (!all.length) return null;
  let [worst, longest, ms] = [Infinity, 0, 0];
  for (const w of all) {
    const from = w.released!;
    ms = Math.max(ms, w.end - from);
    const times = [from, ...w.t.filter((t) => t >= from && t <= w.end), w.end];
    for (let i = 1; i < times.length; i++) longest = Math.max(longest, times[i] - times[i - 1]);
    const inSecond = (start: number) => w.t.filter((t) => t > start && t <= start + 1000).length;
    for (let k = 0; k < Math.floor((w.end - from) / 1000); k++) worst = Math.min(worst, inSecond(from + k * 1000));
    if (w.end - w.at >= 1000) worst = Math.min(worst, inSecond(w.end - 1000));
  }
  const limited = all.filter((w) => w.limited).length;
  return { worst: worst === Infinity ? null : worst, longestMs: Math.round(longest), ms: Math.round(ms), ...(limited ? { limited } : {}) };
}

// The slowest of several figures (the fewest frames in a worst second), or null.
export const slowestFigures = (all: (FrameFigures | null | undefined)[]): FrameFigures | null =>
  all.reduce<FrameFigures | null>((a, b) => (!b ? a : !a || b.worst < a.worst ? b : a), null);
// The longest stall of a row's runs, with what else ran on the machine in that run; null where none has one.
export type Stall = Omit<StallFigures, 'pressMs'> & { beside?: Beside };
export const longestStall = (all: (FrameFigures | null | undefined)[]): Stall | null =>
  all.reduce<Stall | null>((a, b) => (b && typeof b.stallMs === 'number' && b.stallMs > (a?.stallMs ?? -1) ? { stallMs: b.stallMs, stallAt: b.stallAt ?? null, gaps200: b.gaps200 ?? null, ...(b.beside ? { beside: b.beside } : {}) } : a), null);
// The better of two measures of the same thing: load only slows a frame, so the faster is the truer.
export const betterFigures = (a: FrameFigures | null, b: FrameFigures | null): FrameFigures | null => (!a ? b : !b ? a : b.worst > a.worst ? b : a);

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

// Run in the page with page.evaluate(turnsFromHere): from then on window.sweepTurned(part) is how far that
// part has turned on its joint since (radians), or null where it turns on none. The model may be read
// afresh on the way (a ring slid, a clutch freed to slip) and its joints numbered otherwise: the part's
// joint is found in the reading it started from and in the one it is in now. By the old number, the
// 42054's cab motor (joint 109, and 111 once its clutch gears had slipped) was read by another joint's
// angle and ran on for a minute (22 December 2026).
export function turnsFromHere() {
  const w = window as any;
  const k = w.kinebrick;
  const from = { kin: k.kin, mech: k.mech, angles: [...k.kin.jointAngles] };
  const jointOf = (kin: any, mech: any, part: number) => {
    const link = part >= 0 ? kin.parentLink(mech.bodyOf[part]) : null;
    return link ? { joint: link.joint, sign: mech.joints[link.joint].bodyB === mech.bodyOf[part] ? 1 : -1 } : null;
  };
  w.sweepTurned = (part: number) => {
    const was = jointOf(from.kin, from.mech, part);
    const now = jointOf(k.kin, k.mech, part);
    return was && now ? was.sign * now.sign * k.kin.jointAngles[now.joint] - from.angles[was.joint] : null;
  };
}

// The sweep's motor run (runMotor in sweep.ts) stops the motor in the page at the first of its
// turns that takes the motor's output `asked` radians from where it was (window.sweepTurned, see turnsFromHere), or at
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
// `ends`: at which end it is paused, the first or the second. With 2 it runs on the other way from its first end: the
// 8258's function 3 meets something 5 degrees out one way, and moves its parts only the other way.
// `stands`: a motor whose output came no further in its present way, in this many of its turns, is at an end for good,
// whatever the viewer says of it. window.sweepFurthest is how far the output came at the most, either way (radians).
// Counted in turns and not by a clock: a slower machine makes fewer of them in a second (the 42113's motor came 265
// degrees on the main machine in 10 s, 191 on a runner). Turns in which the motor waits for a reading made beside the page
// (setup.readingAhead) count for nothing: a faster machine makes more of them in the same wait.
// window.sweepRan: whether the motor ever ran. window.sweepNoNumber: in how many turns its output's angle was no number.
export function watchMotor({ asked, ends = 1, stands = Infinity }: { asked: number; ends?: number; stands?: number }) {
  const w = window as any;
  const k = w.kinebrick;
  const { onMoved, onMotorChanged } = k.setup;
  w.sweepEnded = false;
  w.sweepUnwatch = () => {
    k.setup.onMoved = onMoved;
    k.setup.onMotorChanged = onMotorChanged;
  };
  // The output, kept in window.sweepOutput for the sweep's reading: a motor stopped for good
  // at an end is no longer the motor part, and its turn is still read there.
  w.sweepOutput = -1;
  const at = (): number => {
    const part = k.interaction.motorPart();
    if (part >= 0) w.sweepOutput = part;
    return w.sweepTurned(w.sweepOutput) ?? 0;
  };
  const turned = () => Math.abs(at());
  w.sweepFurthest = 0;
  w.sweepRan = false;
  w.sweepNoNumber = 0;
  let [still, begun, far] = [0, 0, 0]; // turns without a gain; where its present way began; how far it has come in it
  let met = 0; // the ends it has been at
  k.setup.onMoved = () => {
    onMoved();
    w.sweepRan ||= k.interaction.motorRunning();
    const now = turned();
    if (!Number.isFinite(now)) return void w.sweepNoNumber++;
    const on = Math.abs(at() - begun);
    still = on > far + 1e-4 ? 0 : k.setup.readingAhead?.() ? still : still + 1;
    far = Math.max(far, on);
    w.sweepFurthest = Math.max(w.sweepFurthest, now);
    if (still >= stands) w.sweepEnded = true;
    if (now >= asked || w.sweepEnded) k.interaction.pauseMotor(true);
  };
  k.setup.onMotorChanged = () => {
    onMotorChanged();
    const running = k.interaction.motorRunning();
    w.sweepRan ||= running;
    // Not the motor's start (nothing turned yet), nor the pause above. One that ran and stopped without a turn is at an
    // end, too: jammed.
    if (w.sweepEnded || k.interaction.motorPaused() || (turned() === 0 && (running || !w.sweepRan))) return;
    met++;
    [still, begun, far] = [0, at(), 0];
    if (running && met < ends) return;
    w.sweepEnded = true;
    if (running) k.interaction.pauseMotor(true);
  };
}

// Radians: how near the check's travel a turn that the check took the whole way (its stop is 'limit') counts
// as having reached it, whatever the viewer met there (the orchestrator's ruling of 2026-12-17 on the 42054).
export const LIMIT_MARGIN = 0.005;

// Whether a sweep's turn of a control fell short of what it asked (`asked`, with the step past the check's
// stop where one was made), so that a collision it met counts as a stop: not where the check went the whole
// way (`checkStop` 'limit') and the turn ended short of the check's travel (`checkTurned`) by less than
// LIMIT_MARGIN. There the parts met at the end of the travel, and whether the viewer's last step sees them meet
// is a matter of its rounding: the 42054's function 3, its lever at 1.438 of 1.44 rad, p700 against p1318, a
// stop in four sweeps and none in two. A turn that went the check's travel and stopped in the step past it
// still fell short. And only where the turn asked no more than the check's travel (`own`: what it asked
// without that step): a part that turns without end is asked a full turn whatever the check's record, to see
// whether the viewer stops where the check did, and there the stop is what it was asked for (the 8002's
// function 5, stopped at 0.065 of 1.5 rad; 29 ways of the sweep of 2026-12-19).
export function turnFellShort(went: number, asked: number, checkTurned: number, checkStop: string | null, own = asked): boolean {
  const w = Math.abs(went);
  const atEnd = checkStop === 'limit' && own <= checkTurned + 1e-3 && w >= checkTurned - LIMIT_MARGIN && w < checkTurned - 1e-3;
  return w < asked - 1e-3 && !atEnd;
}
