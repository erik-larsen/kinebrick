// The proof of the push's kept free motions (Kinematics.freeMotionsKept, the orchestrator's mend (1)
// of 2026-12-10): a model that stands on its tyres opened in the viewer and pushed along the ground
// by its body, as the sweep's roll pushes it (200 px in 2 s, then until the viewer catches up); each
// time the push or its arrow takes the kept motions, they are worked out afresh beside them and
// compared, number by number, with what working them out leaves behind (scrubNeeded and the rest).
// Prints, for each model, how often the kept motions were taken and worked out, the largest
// difference (0 where they are the same), the frames (see FrameFigures), how far the grabbed part
// went (LDU), the time from the press to the viewer caught up (ms), and the pairs that stopped it.
//
//   npx tsx scripts/perf/kept-check.ts <viewer> <set> [set …]      (KB_KEPT_CHECK=0: the frames alone)
import { readFileSync } from 'node:fs';
import { frameFigures, open } from '../drags/drag.ts';

const [, , , ...sets] = process.argv;
for (const set of sets) {
  const model: string = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf-8')).curated.model;
  const v = await open(model);
  try {
    await v.page.waitForFunction(`!!window.kinebrick.collisions() && !window.kinebrick.collisions().waiting`, null, { timeout: 600_000 });
    // As strings: the page lacks esbuild's __name.
    // KB_KEPT_CHECK=0: no comparison, for the frames alone (and on a viewer without the kept motions).
    if (process.env.KB_KEPT_CHECK !== '0') await v.page.evaluate(`(() => {
      const kin = window.kinebrick.kin;
      const w = window;
      w.keptCheck = { kept: 0, worked: 0, most: 0, unlike: 0 };
      const kept = kin.freeMotionsKept.bind(kin);
      const fresh = kin.freeMotions.bind(kin);
      kin.freeMotionsKept = () => {
        const was = kin.freeKept;
        const m = kept();
        if (kin.freeKept !== was) { w.keptCheck.worked++; return m; }
        w.keptCheck.kept++;
        const found = [kin.scrubNeeded, kin.leastScrub, kin.slipRows];
        const f = fresh();
        const again = [kin.scrubNeeded, kin.leastScrub, kin.slipRows];
        if (f.length !== m.length || JSON.stringify(found) !== JSON.stringify(again)) w.keptCheck.unlike++;
        else for (let i = 0; i < f.length; i++) for (let j = 0; j < f[i].length; j++) w.keptCheck.most = Math.max(w.keptCheck.most, Math.abs(f[i][j] - m[i][j]));
        [kin.scrubNeeded, kin.leastScrub, kin.slipRows] = found;
        return m;
      };
    })()`);
    const grab = (await v.page.evaluate(`(() => {
      const k = window.kinebrick;
      const kin = k.kin;
      if (!kin.contactTreads.length || kin.frameFixed()) return null;
      const ground = kin.groundBody();
      const bodies = new Set(ground > 0 ? [ground] : kin.frames);
      const canvas = k.setup.renderer.domElement;
      const r = canvas.getBoundingClientRect();
      const camera = k.setup.camera;
      const toScreen = (p) => { const q = p.clone().applyMatrix4(k.setup.ldrawSpace.matrixWorld).project(camera); return [r.left + ((q.x + 1) / 2) * r.width, r.top + ((1 - q.y) / 2) * r.height]; };
      for (let ring = 0; ring <= 80; ring++) for (let n = 0; n < Math.max(1, ring * 8); n++) {
        const a = (2 * Math.PI * n) / Math.max(1, ring * 8);
        const x = r.left + r.width / 2 + ring * 4 * Math.cos(a), y = r.top + r.height / 2 + ring * 4 * Math.sin(a);
        canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, pointerId: 1, bubbles: true, pointerType: 'mouse', isPrimary: true }));
        const p = k.setup.appearance.hoveredPart;
        if (p === null || p === undefined || p < 0 || !bodies.has(k.mech.bodyOf[p])) continue;
        const tread = k.mech.treads[kin.contactTreads[0]];
        const axis = tread.axis.clone().transformDirection(kin.poses[tread.body]);
        const forward = camera.position.clone().set(0, 1, 0).cross(axis).normalize();
        const at = camera.position.clone().setFromMatrixPosition(k.matrices()[p]);
        const [x0, y0] = toScreen(at);
        const [x1, y1] = toScreen(at.clone().addScaledVector(forward, 20));
        const len = Math.hypot(x1 - x0, y1 - y0);
        return len < 1e-6 ? null : { part: p, x, y, dir: [(x1 - x0) / len, (y1 - y0) / len] };
      }
      return null;
    })()`)) as { part: number; x: number; y: number; dir: [number, number] } | null;
    if (!grab) {
      console.log(JSON.stringify({ set, skipped: 'no tyre on the ground, or no part of its body to grab' }));
      continue;
    }
    const before = await v.where([grab.part]);
    const t0 = Date.now();
    await v.page.mouse.move(grab.x, grab.y);
    await v.takeFrames();
    await v.framesOpen();
    await v.page.mouse.down();
    for (let i = 1; i <= 120; i++) {
      await v.page.mouse.move(grab.x + (200 * grab.dir[0] * i) / 120, grab.y + (200 * grab.dir[1] * i) / 120);
      await v.page.waitForTimeout(1000 / 60);
    }
    const until = Date.now() + 60_000;
    while (Date.now() < until && (await v.page.evaluate(() => (window as any).kinebrick.interaction.dragBusy()))) await v.page.waitForTimeout(250);
    await v.framesClose();
    const ms = Date.now() - t0;
    await v.page.mouse.up();
    const now = await v.where([grab.part]);
    const moved = Math.round(Math.hypot(now[0][12] - before[0][12], now[0][13] - before[0][13], now[0][14] - before[0][14]));
    const check = await v.page.evaluate(() => (window as any).keptCheck ?? {});
    const fps = frameFigures(await v.takeFrames(), v.calibMs);
    console.log(JSON.stringify({ set, part: grab.part, ...check, median: fps?.median, worst: fps?.worst, pressMs: fps?.pressMs, steps: fps?.steps, moved, ms, stops: await v.stops() }));
  } catch (e) {
    console.log(JSON.stringify({ set, error: String(e).slice(0, 200) }));
  } finally {
    await v.close();
  }
}
