// The loading time, split (stage 0's second measure of docs/speed-and-feel.md): for each model,
// its first opening in a fresh browser and its second in the same browser (its HTTP cache and
// Cache Storage kept), the time from the start of the page to each phase, read from outside the
// page with nothing in src/ changed: the panel's status line (#summary) marks the phases, the
// collision note (#collision-note) the first collision pass, the page's resource timing the
// downloads, window.kinebrick (set as the pointer's handlers are) the first moment a drag is
// accepted, and the first frame after that the first frame drawn with the model in it.
//   npx tsx scripts/perf/load-split.ts http://localhost:5210 "model:956-Auto Chassis" "file:omr/42110-1 Land Rover Defender.mpd" …
import { chromium } from 'playwright';
import { LAUNCH, LIBRARY } from '../drags/drag.ts';

const [base, ...models] = process.argv.slice(2);

async function openOnce(page: import('playwright').Page, which: string) {
  const [kind, name] = [which.slice(0, which.indexOf(':')), which.slice(which.indexOf(':') + 1)];
  const url = `${base}/?${kind}=${encodeURIComponent(name)}&option=debug${LIBRARY}`;
  await page.goto(url);
  await page.waitForFunction(() => (window as any).__marks?.ready && (window as any).__marks?.frame && (window as any).__marks?.collisionsDone, null, { timeout: 900_000 });
  await page.waitForTimeout(500);
  return page.evaluate(() => {
    const m = (window as any).__marks;
    const res = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    const span = (test: (n: string) => boolean) => {
      const r = res.filter((e) => test(e.name));
      if (!r.length) return null;
      return { from: Math.round(Math.min(...r.map((e) => e.startTime))), to: Math.round(Math.max(...r.map((e) => e.responseEnd))), count: r.length, kb: Math.round(r.reduce((a, e) => a + (e.transferSize || 0), 0) / 1024) };
    };
    return {
      statuses: m.statuses,
      collisionStart: m.collisionStart, collisionsDone: m.collisionsDone, collisionLog: m.collisionLog,
      ready: m.ready, frame: m.frame,
      modelFile: span((n) => /\/(omr|models)\/.*\.(mpd|ldr|io)$/.test(decodeURIComponent(n))),
      packedFile: span((n) => /\/packed\//.test(decodeURIComponent(n))),
      code: span((n) => /\/(src|node_modules|@vite|@fs)\//.test(n)),
      data: span((n) => /\/data\//.test(n)),
      biggest: res.slice().sort((a, b) => (b.responseEnd - b.startTime) - (a.responseEnd - a.startTime)).slice(0, 4).map((e) => [decodeURIComponent(e.name).replace(location.origin, '').slice(0, 70), Math.round(e.startTime), Math.round(e.responseEnd)]),
      library: span((n) => /\/ldraw\//.test(n)),
      parts: (window as any).kinebrick?.parts?.length,
    };
  });
}

const page0Script = () => {
  const w = window as any;
  w.__marks = { statuses: [] as [number, string][], ready: 0, frame: 0, collisionStart: 0, collisionsDone: 0, collisionLog: '' };
  const t = () => Math.round(performance.now());
  const watch = () => {
    const summary = document.getElementById('summary');
    const note = document.getElementById('collision-note');
    if (!summary || !note) return void setTimeout(watch, 1);
    let last = '';
    new MutationObserver(() => {
      const s = (summary.textContent ?? '').replace(/\d+(\.\d+)?/g, 'N');
      if (s !== last) w.__marks.statuses.push([t(), s]);
      last = s;
    }).observe(summary, { childList: true, characterData: true, subtree: true });
    new MutationObserver(() => {
      if (note.textContent) w.__marks.collisionStart ||= t();
      else if (w.__marks.collisionStart) w.__marks.collisionsDone ||= t();
    }).observe(note, { childList: true, characterData: true, subtree: true });
  };
  watch();
  const log = console.log.bind(console);
  console.log = (...a: unknown[]) => {
    const s = a.map(String).join(' ');
    if (/^collision pass: /.test(s)) { w.__marks.collisionLog = s; if (/0 tested$/.test(s) && !w.__marks.collisionStart) w.__marks.collisionsDone ||= t(); }
    if (/^collision pass beside the page/.test(s)) w.__marks.workerTook = s;
    log(...a);
  };
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb: FrameRequestCallback) => raf((x) => {
    cb(x);
    if (w.kinebrick && !w.__marks.ready) { w.__marks.ready = t(); w.__marks.readyAt = x; }
    else if (w.__marks.ready && !w.__marks.frame && x > w.__marks.readyAt) w.__marks.frame = t();
  });
  // The kept first pass needs no helper: the collision note is never set. Count it done when ready.
  const poll = () => { if (w.kinebrick && w.__marks.collisionLog && !w.__marks.collisionStart) w.__marks.collisionsDone ||= t(); if (!w.__marks.collisionsDone) setTimeout(poll, 20); };
  poll();
};

for (const which of models) {
  const browser = await chromium.launch(LAUNCH);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addInitScript('window.__name = (f) => f');
  await context.addInitScript(page0Script);
  const page = await context.newPage();
  const first = await openOnce(page, which);
  const page2 = await context.newPage();
  await page.close();
  const second = await openOnce(page2, which);
  console.log(JSON.stringify({ model: which, first, second }));
  await browser.close();
}
