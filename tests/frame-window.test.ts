import { describe, expect, it } from 'vitest';
import { endStroke, FRAME_HOOK, frameFigures, keepAtRelease, letGoFigures, longestStall, measureStroke, stallFigures, type FrameWindow, withoutWaits, workedOff } from '../scripts/drags/drag.ts';

// The sweep's frame window round a stroke (see endStroke): open until the page has drawn two frames
// with nothing left to do, and for a valve's lever until its cylinders have stopped. On a made page
// that works each pointer move off in the next frame, and does further work `late`: the pins of a
// cylinder that a valve's lever drives are searched for only in a frame that finds no move owed. The
// window closed at the last move, and the 8464's boom read 17 ms for its longest gap (gate 760).

const FRAME = 1000 / 60;

// The page: `late`, ms of work in the first frame that finds no move owed after `moves` moves;
// `air`, the work of each frame, in ms, in which the cylinders go once the pointer is let go;
// `atLetGo`, ms of work the page does as the pointer lets go (the mechanism read afresh).
function madePage({ moves, late, air = [], atLetGo = 0 }: { moves: number; late: number; air?: number[]; atLetGo?: number }) {
  let now = 0;
  let drawn = 0; // the last frame's number: frames begin at whole steps of FRAME
  let owed = false;
  let made = 0;
  let didLate = false;
  let letGo = false;
  let drives = [...air];
  let callbacks: ((t: number) => void)[] = [];
  const heard: Record<string, (() => void)[]> = {}; // what listens for the pointer, by event
  const window: any = {
    addEventListener: (name: string, f: () => void) => (heard[name] ??= []).push(f),
    requestAnimationFrame: (cb: (t: number) => void) => callbacks.push(cb),
    kinebrick: {
      kin: {},
      interaction: { dragBusy: () => owed },
      setup: { pinSearches: 0 },
      airPlay: { set: () => (letGo ? drives : []) },
    },
  };
  const performance = { now: () => now };
  // As the browser runs a script: the hook puts its own requestAnimationFrame on the window, and a
  // script that calls it bare gets that one.
  const run = (script: string) =>
    new Function('window', 'performance', 'addEventListener', 'console', `const requestAnimationFrame = (cb) => window.requestAnimationFrame(cb); return (${script.trim().replace(/;$/, '')});`)(window, performance, window.addEventListener, console);
  run(FRAME_HOOK);
  // The page's own loop: a move owed is worked off after it, as interaction.ts does.
  const loop = () => {
    window.requestAnimationFrame(loop);
    if (owed) return void (owed = false);
    if (made >= moves && !didLate) {
      didLate = true;
      now += late;
    } else if (letGo && drives.length) now += drives.shift()!;
  };
  window.requestAnimationFrame(loop);
  const frame = () => {
    drawn = Math.max(drawn + 1, Math.ceil(now / FRAME));
    now = Math.max(now, drawn * FRAME);
    const due = callbacks;
    callbacks = [];
    const t = now;
    for (const cb of due) cb(t);
  };
  // A script's answer, the page drawing frames till it comes.
  const evaluate = async (script: string | (() => unknown)): Promise<any> => {
    if (typeof script === 'function') {
      (globalThis as any).window = window;
      try {
        return script();
      } finally {
        delete (globalThis as any).window;
      }
    }
    let answer: { value: unknown } | null = null;
    Promise.resolve(run(script)).then((value) => (answer = { value }));
    for (let k = 0; k < 2000; k++) {
      await Promise.resolve();
      await Promise.resolve();
      if (answer) return (answer as { value: unknown }).value;
      frame();
    }
    throw new Error('no answer');
  };
  const waitForTimeout = async (ms: number) => {
    for (const until = now + ms; now < until; ) frame();
  };
  return {
    window,
    evaluate,
    waitForTimeout,
    move: () => {
      made++;
      owed = true;
    },
    letGo: async () => {
      for (const f of heard.pointerup) f();
      letGo = true;
      now += atLetGo;
    },
    frame,
    hear: (name: string) => heard[name].forEach((f) => f()),
    work: (ms: number) => (now += ms),
    now: () => now,
  };
}

// A stroke of `moves` moves on the made page, as push and turn make it, and its windows, the let-go's
// closed as the viewer's letGoDone closes it, or not (`done`). `after` is told the page's time as the
// stroke returns, when the sweep measures how far the parts went.
async function stroke(asked: Parameters<typeof madePage>[0], airWait = 0, done = true, after: (now: number, released: number, kept: number | null) => void = () => {}): Promise<FrameWindow[]> {
  const page = madePage(asked);
  let released = 0;
  let kept: number | null = null;
  const caughtUp = (frames = 0) => page.evaluate(workedOff(10_000, frames)) as Promise<boolean>;
  await page.evaluate('window.kbFrames.openWindow(false)');
  let caught = true;
  for (let i = 0; i < asked.moves; i++) {
    page.move();
    caught = await caughtUp();
  }
  const v = { moveSettle: 10_000, airWait, framesClose: (toEnd?: boolean) => page.evaluate(`window.kbFrames.closeWindow(${!!toEnd})`), letGoOpen: () => page.evaluate('window.kbFrames.openLetGo()') };
  await endStroke(v, { evaluate: page.evaluate, waitForTimeout: page.waitForTimeout }, { caughtUp, settle: () => page.waitForTimeout(1000), keep: async () => {
    kept = page.now();
  }, letGo: async () => {
    released = page.now();
    await page.letGo();
  } }, caught);
  after(page.now(), released, kept);
  if (done && (await page.evaluate('window.kbFrames.letGoIsOpen()'))) {
    const worked = await page.evaluate(workedOff(10_000, 2));
    await page.evaluate(`window.kbFrames.closeLetGo(${!worked})`);
  }
  if (!done) {
    await page.evaluate('window.kbFrames.openWindow(false)'); // the next stroke's
    await page.evaluate('window.kbFrames.closeWindow(true)');
  }
  return page.evaluate('window.kbFrames.take()');
}
const strokesOf = (windows: FrameWindow[]) => windows.filter((w) => !w.letGo);

describe('the frame window round a stroke', () => {
  it('counts work the page does a frame after the last move', async () => {
    const windows = await stroke({ moves: 40, late: 900 });
    expect(strokesOf(windows)).toHaveLength(1);
    expect(frameFigures(windows, 22)!.longestMs).toBeGreaterThanOrEqual(900);
  });
  it('closes two frames after the last move where nothing is left, without the settle’s still second', async () => {
    const windows = await stroke({ moves: 40, late: 0 });
    const figures = frameFigures(windows, 22)!;
    expect(figures.longestMs).toBeLessThan(2 * FRAME);
    expect((windows[0].end - windows[0].at) / FRAME).toBeLessThan(45);
  });
  it('stays open for a valve’s lever until its cylinders have stopped, after the let-go too', async () => {
    const windows = await stroke({ moves: 40, late: 0, air: [5, 5, 700, 5] }, 54_000);
    expect(windows).toHaveLength(1);
    expect(frameFigures(windows, 22)!.longestMs).toBeGreaterThanOrEqual(700);
    // Not so for a part that is no valve's lever.
    expect(frameFigures(await stroke({ moves: 40, late: 0, air: [5, 5, 700, 5] }), 22)!.longestMs).toBeLessThan(2 * FRAME);
  });
  it('counts a stroke’s last second, which the whole seconds from its opening leave out', () => {
    // 60 frames a second for 2 seconds, then nothing for 0.9 of one.
    const t = Array.from({ length: 120 }, (_, i) => (i + 1) * FRAME);
    const window: FrameWindow = { at: 0, end: 2900, t, press: [], steps: 0 };
    expect(frameFigures([window], 22)!.worst).toBeGreaterThan(50);
    // And a record says which way its figures were measured.
    expect(frameFigures([window], 22)!.window).toBeUndefined();
    expect(frameFigures([{ ...window, stroke: true }], 22)!.window).toBe(2);
    expect(frameFigures([{ ...window, stroke: true }], 22)!.worst).toBeLessThan(10);
  });
  it('measures what the page does as the pointer lets go apart, and leaves the row’s own figures alone', async () => {
    const slow = await stroke({ moves: 40, late: 0, atLetGo: 1500 });
    const quick = await stroke({ moves: 40, late: 0 });
    expect(slow.filter((w) => w.letGo)).toHaveLength(1);
    // The row's own figures: the same with the work and without.
    const [a, b] = [slow, quick].map((w) => frameFigures(w, 22)!);
    expect([a.worst, a.longestMs, a.frames]).toEqual([b.worst, b.longestMs, b.frames]);
    const figures = letGoFigures(slow)!;
    expect(figures.longestMs).toBeGreaterThanOrEqual(1500);
    expect(figures.longestMs).toBeLessThan(1500 + 2 * FRAME);
    expect(figures.worst).toBeLessThan(10);
    // Nothing done then: no gap to speak of, and the last second full of frames.
    expect(letGoFigures(quick)!.longestMs).toBeLessThan(2 * FRAME);
    expect(letGoFigures(quick)!.worst).toBeGreaterThan(50);
    // A freeze under a second counts by the second it stands in.
    const half = letGoFigures(await stroke({ moves: 40, late: 0, atLetGo: 900 }))!;
    expect(half.worst).toBeLessThan(10);
    // A valve's lever counts its let-go in the row's own window, as before.
    expect(letGoFigures(await stroke({ moves: 40, late: 0, air: [5] }, 54_000))).toBeNull();
  });
  it('lets no frame be drawn between the let-go and the measure of how far the parts went', async () => {
    let [now, released] = [NaN, NaN];
    await stroke({ moves: 40, late: 0 }, 0, true, (a, b) => ([now, released] = [a, b]));
    expect(now).toBe(released);
  });
  it('keeps where the parts stand once all is worked off, before the pointer lets go, and not for a valve’s lever', async () => {
    let [released, kept] = [NaN, null as number | null];
    await stroke({ moves: 40, late: 900 }, 0, true, (_, b, c) => ([released, kept] = [b, c]));
    expect(kept).not.toBeNull();
    expect(kept!).toBeLessThanOrEqual(released);
    expect(kept!).toBeGreaterThan(released - 100);
    await stroke({ moves: 40, late: 0 }, 5000, true, (_, b, c) => ([released, kept] = [b, c])).catch(() => {});
    expect(kept).toBeNull();
  });
  // As the sweep measures a stroke: each part's distance from where it stood, by the readings that keepAtRelease keeps in
  // the page. `atUp`: what the viewer does in the let-go's own event; `later`: what the frames after it do.
  const strokeReads = async (held: Record<string, number>, atUp: (at: Record<string, number>) => void, later: (at: Record<string, number>) => void, up = true) => {
    const page = madePage({ moves: 0, late: 0 });
    const at = { ...held };
    page.window.kinebrick.matrices = () => ({ ...at });
    page.window.kinebrick.kin.jointAngles = [];
    page.window.addEventListener('pointerup', () => atUp(at));
    const none = async () => {};
    const v = { moveSettle: 10_000, airWait: 0, framesClose: none, letGoOpen: none };
    await endStroke(v, page, { caughtUp: async () => true, settle: none, keep: () => page.evaluate(keepAtRelease), letGo: up ? page.letGo : none }, true);
    later(at); // before the readings are asked for, which takes frames
    const most: Record<string, number> = {};
    await measureStroke(async (when) => {
      for (const [part, went] of Object.entries(page.window.atRelease.places[when] as Record<string, number>)) most[part] = Math.max(most[part] ?? 0, went);
    });
    return most;
  };
  it('reads a driving ring that the viewer slides as the drag ends', async () => {
    expect(await strokeReads({ lever: 20, ring: 0 }, (at) => (at.ring = 10), () => {})).toEqual({ lever: 20, ring: 10 });
  });
  it('reads a stepper that goes onto its step at the let-go, and its control’s way, which goes back then', async () => {
    expect(await strokeReads({ lever: 20, wheel: 0 }, (at) => Object.assign(at, { lever: 0, wheel: 90 }), () => {})).toEqual({ lever: 20, wheel: 90 });
  });
  it('reads a sprung part’s whole way, though it goes back after the let-go', async () => {
    expect(await strokeReads({ lever: 20, spring: 12 }, () => {}, (at) => (at.spring = 3))).toEqual({ lever: 20, spring: 12 });
  });
  it('does not count a part that falls after the let-go', async () => {
    expect(await strokeReads({ lever: 20, arm: 0 }, () => {}, (at) => (at.arm = 40))).toEqual({ lever: 20, arm: 0 });
    // Nor where the page never hears the let-go: then the reading from before it stands for both.
    expect(await strokeReads({ lever: 20, arm: 0 }, () => {}, (at) => (at.arm = 40), false)).toEqual({ lever: 20, arm: 0 });
  });
  it('closes the let-go’s window by itself, with nothing waiting for it', async () => {
    const page = madePage({ moves: 0, late: 0, atLetGo: 1500 });
    await page.evaluate('window.kbFrames.openLetGo()');
    await page.letGo();
    for (let i = 0; i < 6; i++) page.frame(); // the sweep at its next stroke's aim
    expect(await page.evaluate('window.kbFrames.letGoIsOpen()')).toBe(false);
    const figures = letGoFigures(await page.evaluate('window.kbFrames.take()'))!;
    expect(figures.longestMs).toBeGreaterThanOrEqual(1500);
    expect(figures.ms).toBeLessThan(1500 + 5 * FRAME);
    expect(figures.limited).toBeUndefined();
  });
  it('keeps a let-go’s window that the next stroke cuts off, with no frame since the let-go too', async () => {
    const frozen = await stroke({ moves: 40, late: 0, atLetGo: 1500 }, 0, false);
    expect(frozen.filter((w) => w.letGo)).toHaveLength(1);
    expect(letGoFigures(frozen)!.longestMs).toBeGreaterThanOrEqual(1500);
    expect(letGoFigures(frozen)!.limited).toBe(1);
    // Where the page was idle, no gap to speak of.
    expect(letGoFigures(await stroke({ moves: 40, late: 0 }, 0, false))!.longestMs).toBeLessThan(2 * FRAME);
  });
  it('drops a let-go’s window with no let-go in it, at the next stroke', async () => {
    const page = madePage({ moves: 0, late: 0 });
    await page.evaluate('window.kbFrames.openLetGo()');
    page.frame();
    await page.evaluate('window.kbFrames.openWindow(false)');
    await page.evaluate('window.kbFrames.closeWindow(true)');
    expect((await page.evaluate('window.kbFrames.take()')).some((w: FrameWindow) => w.letGo)).toBe(false);
  });
  it('gives no worst second where none was measured, and says where the wait gave up', () => {
    const short: FrameWindow = { at: 0, end: 500, t: [100, 200, 300, 400], press: [], steps: 0, letGo: true, released: 50 };
    expect(letGoFigures([short])).toEqual({ worst: null, longestMs: 100, ms: 450 });
    expect(letGoFigures([short, { ...short, limited: true }])!.limited).toBe(1);
  });
  it('starts its count again where a move is owed in between', async () => {
    const page = madePage({ moves: 99, late: 0 });
    page.move();
    const answer = page.evaluate(workedOff(10_000, 2));
    await answer;
    expect(page.now() / FRAME).toBeCloseTo(3, 6);
  });
});

describe('the stalls', () => {
  // On the made page: frames, a press, work of `answer` ms before the frame that answers it, frames, then a
  // standstill of 900 ms and one of 300, and frames again.
  const stalled = async (play: boolean, events: string[], answer = 400) => {
    const page = madePage({ moves: 0, late: 0 });
    const frames = (n: number) => { for (let i = 0; i < n; i++) page.frame(); };
    await page.evaluate(`window.kbFrames.openWindow(${play})`);
    frames(5);
    page.work(700); // before the press: no stall
    const at = page.now();
    for (const name of events) page.hear(name);
    page.work(answer);
    frames(30);
    const from = page.now();
    page.work(900);
    frames(10);
    page.work(300);
    frames(10);
    await page.evaluate('window.kbFrames.closeWindow(false)');
    return { windows: (await page.evaluate('window.kbFrames.take()')) as FrameWindow[], from: from - at };
  };
  it('keeps the longest gap after the first frame that follows the press, and when it began', async () => {
    const { windows, from } = await stalled(false, ['pointerdown', 'pointerup', 'click']);
    const figures = frameFigures(windows, 22)!;
    expect(figures.pressMs).toBeGreaterThanOrEqual(400);
    expect(figures.pressMs).toBeLessThan(400 + 2 * FRAME);
    expect(figures.stallMs).toBeGreaterThanOrEqual(900);
    expect(figures.stallMs).toBeLessThan(900 + 2 * FRAME);
    expect(Math.abs(figures.stallAt! - from)).toBeLessThan(2);
    expect(figures.gaps200).toBe(2);
  });
  it('counts a Play from the click on its button, not from the window’s opening', async () => {
    const { windows, from } = await stalled(true, ['click']);
    const figures = frameFigures(windows, 22)!;
    expect(windows[0].press).toHaveLength(1);
    expect(figures.pressMs).toBeGreaterThanOrEqual(400);
    expect(figures.pressMs).toBeLessThan(400 + 2 * FRAME);
    expect(Math.abs(figures.stallAt! - from)).toBeLessThan(2);
    // A click that no press was awaited of says nothing.
    expect(stallFigures((await stalled(false, ['click'])).windows)).toEqual({ pressMs: null, stallMs: null, stallAt: null, gaps200: null });
  });
  it('leaves the answer to a second press out: that is its pressMs', () => {
    // Presses at 0 and 1000, each answered after 500 ms; the longest gap between is 100.
    const window: FrameWindow = { at: 0, end: 1700, t: [500, 600, 700, 800, 900, 1000, 1500, 1600], press: [500, 500], pressed: [[0, 500], [1000, 1500]], steps: 0 };
    expect(stallFigures([window])).toEqual({ pressMs: 500, stallMs: 100, stallAt: 500, gaps200: 0 });
    expect(stallFigures([{ ...window, letGo: true }])).toEqual({ pressMs: null, stallMs: null, stallAt: null, gaps200: null });
  });
  it('gives a row the longest of its runs, with what else ran in that run', () => {
    const beside = (jobs: string[]) => ({ from: '', to: '', load: [1, 1], jobs, othersSeconds: 0, othersCores: 0 });
    const run = (stallMs: number | null, jobs: string[] = []) => ({ stallMs, stallAt: 40, gaps200: 1, worst: 60, beside: beside(jobs) }) as any;
    expect(longestStall([run(300, ['a']), null, run(700, ['b']), run(null)])).toEqual({ stallMs: 700, stallAt: 40, gaps200: 1, beside: beside(['b']) });
    expect(longestStall([null, run(null)])).toBeNull();
  });
});

// A Play that waits for a reading of the mechanism (shiftReads in src/main.ts): the model stands still and the page draws fast.
describe('the frames drawn while a row waits', () => {
  // A page that draws a frame after each of these gaps, in ms; `waits` says for each frame which wait it stands in, if any.
  function play(gaps: [number, number | null][]) {
    let now = 1000;
    let callbacks: ((t: number) => void)[] = [];
    let wait: number | null = null;
    const window: any = {
      requestAnimationFrame: (cb: (t: number) => void) => callbacks.push(cb),
      kinebrick: { kin: {}, shiftWaits: () => ({ waited: Array(wait ?? 0).fill(1), waiting: wait === null ? 0 : 5 }) },
    };
    new Function('window', 'performance', 'addEventListener', FRAME_HOOK)(window, { now: () => now }, () => {});
    const loop = () => void window.requestAnimationFrame(loop);
    window.requestAnimationFrame(loop);
    window.kbFrames.openWindow(true);
    for (const [gap, inWait] of gaps) {
      now += gap;
      wait = inWait;
      const due = callbacks;
      callbacks = [];
      for (const cb of due) cb(now);
    }
    window.kbFrames.closeWindow(false);
    return window.kbFrames.take() as FrameWindow[];
  }
  const many = (n: number, gap: number, wait: number | null = null) => Array(n).fill([gap, wait]) as [number, number | null][];

  it('are left out of its figures, and the long frames on both sides of the wait stay in', () => {
    // 2 s at 5 frames a second; a step of 900 ms that finds the reading not made; 6 s of waiting at 50; the shift, 700 ms; 3 s more at 5.
    const windows = play([...many(10, 200), [900, 0], ...many(300, 20, 0), [700, null], ...many(15, 200)]);
    expect(windows[0].still).toHaveLength(1);
    expect(frameFigures(windows, 22, 1)).toMatchObject({ seconds: 12.6, longestMs: 900 });
    expect(frameFigures(windows.map(withoutWaits), 22, 1)).toMatchObject({ seconds: 6.6, longestMs: 900, median: 5 });
  });

  it('keep the frame between two waits, one right after the other', () => {
    const windows = play([...many(5, 200), ...many(50, 20, 0), [800, 1], ...many(50, 20, 1), ...many(5, 200)]);
    expect(windows[0].still).toHaveLength(2);
    expect(frameFigures(windows.map(withoutWaits), 22, 1)).toMatchObject({ longestMs: 800 });
  });

  it('change nothing where a row does not wait', () => {
    const windows = play(many(20, 200));
    expect(windows.map(withoutWaits)).toEqual(windows);
  });
});
