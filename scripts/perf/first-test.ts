// The first collision test after loading (setup.blockedBy), timed: the first call, the second, and
// a tenth, with the collision pass done and nothing moved.
import { chromium } from 'playwright';
import { LAUNCH, LIBRARY } from '../drags/drag.ts';
const [base, ...models] = process.argv.slice(2);
for (const which of models) {
  const [kind, name] = [which.slice(0, which.indexOf(':')), which.slice(which.indexOf(':') + 1)];
  const browser = await chromium.launch(LAUNCH);
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(`${base}/?${kind}=${encodeURIComponent(name)}&option=debug${LIBRARY}`);
  await page.waitForFunction(() => !!(window as any).kinebrick && !document.getElementById('collision-note')?.textContent, null, { timeout: 900_000 });
  await page.waitForTimeout(1000);
  const times = await page.evaluate(() => {
    const k = (window as any).kinebrick;
    const out: number[] = [];
    for (let i = 0; i < 10; i++) { const s = performance.now(); k.setup.blockedBy(); out.push(Math.round((performance.now() - s) * 10) / 10); }
    // A first step of a turn, as a drag takes it: the first joint that turns.
    const j = k.mech.joints.findIndex((x: any) => x.kind === 'revolute');
    const snap = k.kin.snapshot();
    const s = performance.now();
    k.kin.turnJoint(j, 0.035, () => k.setup.blockedBy() === null);
    const step = Math.round(performance.now() - s);
    k.kin.restore(snap);
    return { blockedBy: out, firstStep: step };
  });
  console.log(which, JSON.stringify(times));
  await browser.close();
}
