// The frame measure of settling (decision 755, stage 1): for each set named, the viewer opened with
// the springs on and the model lifted (option=springs, lifted=1), each shock absorber pressed half its
// travel from rest the way it has more room (Kinematics.targetStep, through window.kinebrick), then
// let go to the viewer's own settling (interaction.settle, as a drag let go starts it), its frames
// measured from the let-go until it rests, as the sweep measures a stroke (FRAME_HOOK, frameFigures).
// Prints, for each spring, the frame figures and the settling's steps and longest step (ms).
// A viewer run: in a viewer turn only (decision 734).
//   npx --no-install tsx scripts/drags/settle-frames.ts http://localhost:5174 9392-1 8448-1 42110-1
import { readFileSync } from 'node:fs';
import { frameFigures, open } from './drag.ts';

for (const set of process.argv.slice(3)) {
  const rec = JSON.parse(readFileSync(`data/sets/${set}.json`, 'utf8'));
  const v = await open(rec.curated.model, 'option=springs&lifted=1');
  const springs: { joint: number; half: number; way: number }[] = await v.page.evaluate(() => {
    const k = (window as any).kinebrick;
    return k.mech.joints.flatMap((j: any, i: number) => {
      if (!j.spring || !j.range) return [];
      const [lo, hi] = j.range;
      return [{ joint: i, half: (hi - lo) / 2, way: hi - j.spring.rest >= j.spring.rest - lo ? 1 : -1 }];
    });
  });
  for (const { joint, half, way } of springs) {
    const pressed = await v.page.evaluate(({ joint, half, way }) => {
      const k = (window as any).kinebrick;
      const steps = Math.ceil(half);
      for (let i = 0; i < steps; i++) if (!k.kin.targetStep([{ row: k.kin.slideRow(k.mech.joints[joint]), rate: (way * half) / steps, weight: 1 }])) break;
      k.setup.onMoved();
      return k.kin.slideOffset(joint);
    }, { joint, half, way });
    const before = await v.page.evaluate(() => (window as any).kinebrick.interaction.settleStats());
    await v.framesOpen(false);
    await v.page.evaluate(() => (window as any).kinebrick.interaction.settle());
    await v.page.waitForFunction(() => !(window as any).kinebrick.interaction.settling(), null, { timeout: 60_000, polling: 50 });
    await v.framesClose();
    const after = await v.page.evaluate(() => (window as any).kinebrick.interaction.settleStats());
    const fps = frameFigures(await v.takeFrames(), v.calibMs);
    const rest = await v.page.evaluate((joint) => (window as any).kinebrick.kin.slideOffset(joint), joint);
    console.log(JSON.stringify({ set, joint, pressed: Math.round(pressed * 100) / 100, rest: Math.round(rest * 1000) / 1000, settleSteps: after.steps - before.steps, settleMostMs: Math.round(after.most * 10) / 10, fps }));
  }
  await v.close();
}
