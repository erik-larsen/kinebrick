// Where a model's loading time goes, by function: a CPU profile of the page from the address to the
// first moment a drag is accepted, with each function's own time and its whole time (once, where it
// calls itself). Nothing in src/ changed.
//   npx tsx scripts/perf/load-profile.ts http://localhost:5210 "file:omr/42110-1 Land Rover Defender.mpd"
import { chromium } from 'playwright';
import { LAUNCH, LIBRARY } from '../drags/drag.ts';

const [base, ...models] = process.argv.slice(2);
for (const which of models) {
  const [kind, name] = [which.slice(0, which.indexOf(':')), which.slice(which.indexOf(':') + 1)];
  const browser = await chromium.launch(LAUNCH);
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  await cdp.send('Profiler.start');
  await page.goto(`${base}/?${kind}=${encodeURIComponent(name)}&option=debug${LIBRARY}`);
  await page.waitForFunction(() => !!(window as any).kinebrick, null, { timeout: 900_000 });
  const { profile } = (await cdp.send('Profiler.stop')) as any;
  const byId = new Map<number, any>(profile.nodes.map((n: any) => [n.id, n]));
  const parent = new Map<number, number>();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const self = new Map<number, number>();
  profile.samples.forEach((id: number, i: number) => self.set(id, (self.get(id) ?? 0) + (profile.timeDeltas[i] ?? 0) / 1000));
  const label = (n: any) => `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.replace(/^.*\/(src|node_modules)\//, '$1/').replace(/\?.*$/, '')}:${n.callFrame.lineNumber + 1}`;
  const selfBy = new Map<string, number>();
  const wholeBy = new Map<string, number>();
  for (const [id, ms] of self) {
    const n = byId.get(id);
    selfBy.set(label(n), (selfBy.get(label(n)) ?? 0) + ms);
    const seen = new Set<string>();
    for (let x: number | undefined = id; x !== undefined; x = parent.get(x)) {
      const l = label(byId.get(x));
      if (seen.has(l)) continue;
      seen.add(l);
      wholeBy.set(l, (wholeBy.get(l) ?? 0) + ms);
    }
  }
  const top = (m: Map<string, number>, k: number) => [...m].sort((a, b) => b[1] - a[1]).slice(0, k).map(([l, ms]) => `${Math.round(ms)} ms  ${l}`);
  console.log(`== ${which}: ${Math.round([...self.values()].reduce((a, b) => a + b, 0))} ms sampled`);
  console.log('-- whole time, src/ functions');
  console.log(top(new Map([...wholeBy].filter(([l]) => /\bsrc\//.test(l))), 40).join('\n'));
  console.log('-- own time');
  console.log(top(selfBy, 25).join('\n'));
  await browser.close();
}
