// A link that asks a part to slide on its axle (?slide=<part>) opens with that part free to slide, as Shift
// on it makes it: read the same as when asked by hand on an open page, kept in the address, and slid by a
// drag. The page read its first mechanism without the address's parts, so the 8074's axle only turned.
// Usage: slide-link.ts <the viewer's address> <model file> <part>; ends with yes or no.
import { open } from './drag.ts';

const [, , , model, partArg] = process.argv;
const part = Number(partArg);
type Viewer = Awaited<ReturnType<typeof open>>;
// How the part is read: whether it slides, the joints, and how far the loops stand open.
const read = (v: Viewer) =>
  v.page.evaluate((p: number) => {
    const k = (window as any).kinebrick;
    return {
      slides: (k.mech.slid ?? []).includes(p),
      why: k.mech.slideWhy?.[p] ?? null,
      bodies: k.mech.bodies.length,
      joints: k.mech.joints.map((j: any) => j.kind).join(),
      open: Number(k.kin.loopOpening().most.toFixed(4)),
    };
  }, part);

const byHand = await open(model);
const asked = await byHand.page.evaluate((p: number) => (window as any).kinebrick.setup.slideOnAxle(p), part);
const hand = await read(byHand);
await byHand.close();

const v = await open(model, `slide=${part}`);
const link = await read(v);
const inAddress = await v.page.evaluate(() => new URLSearchParams(location.search).get('slide'));
// The two ways across the screen, as the axle may lie either way.
let slid = 0;
const seen = await v.reach(part);
for (const [dx, dy] of [[40, 0], [0, 40], [-40, 0], [0, -40]]) {
  if (slid >= 1 || seen < 0 || !(await v.aim(part))) break;
  const before = await v.where([part]);
  await v.press();
  await v.push(dx, dy);
  slid = (await v.moved([part], before))[0].ldu;
}
await v.close();

const same = JSON.stringify(hand) === JSON.stringify(link);
console.log(JSON.stringify({ model, part, asked, hand: { ...hand, joints: undefined }, link: { ...link, joints: undefined }, same, inAddress, slid: Number(slid.toFixed(2)) }));
console.log(link.slides && same && inAddress === partArg && slid >= 1 ? 'yes' : 'no');
