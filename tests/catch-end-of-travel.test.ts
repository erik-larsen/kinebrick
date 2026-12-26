import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { PlacedPart } from '../src/ldr.ts';
import { loadModel } from '../scripts/load-model.ts';
import { catchShifts, findCatches, findSliders, inLastPlace, sliderPosition } from '../src/shift.ts';

// A lever that slides a driving ring by its catch is at the end of its travel once the ring is in
// its last place (see endOfTravel in check-functions.ts), far short of half the check's reach.
describe("the end of a catch's travel", () => {
  // Turns the lever by `amount` in small steps; the place its catch then slides the ring to, or null.
  const ringTo = async (model: string, lever: number, ring: number, amount: number) => {
    const { mech, kin, parts, table } = await loadModel(model, true);
    const catches = findCatches(parts, findSliders(parts, mech, table), mech.roles);
    const joint = kin.parentLink(mech.bodyOf[lever])!.joint;
    kin.holdWhatTheDragDoesntNeed(mech.bodyOf[lever], () => kin.jointMotion(joint) !== null, joint);
    for (let i = 0; i < 10; i++) kin.turnJoint(joint, amount / 10, () => kin.atLimit() === null);
    const now: PlacedPart[] = parts.map((p, i) => ({ ...p, matrix: kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix) }));
    const to = catchShifts(now, table, catches).get(ring);
    return { from: sliderPosition(parts, table, catches.find((c) => c.ring.part === ring)!.ring), to: to ?? null, last: to !== undefined && inLastPlace(catches, ring, to) };
  };

  const truck = 'omr/42024-1 Container Truck.mpd';
  it.skipIf(!existsSync(truck))("is reached both ways by the 42024 Container Truck's yellow handle", async () => {
    const one = await ringTo(truck, 50, 561, 0.1);
    const other = await ringTo(truck, 50, 561, -0.1);
    expect(one.from).toBeCloseTo(0);
    expect(one.last && other.last).toBe(true);
    expect(one.to).toBe(-other.to!);
  });
  it.skipIf(!existsSync(truck))('is not reached where the ring has not left its place', async () => {
    expect((await ringTo(truck, 50, 561, 0.02)).to).toBe(null);
  });

  const tow = 'omr/9395-1 Pick-Up Tow Truck.mpd';
  it.skipIf(!existsSync(tow))("is reached one way by the 9395 Pick-Up Tow Truck's red lever, whose ring is built in its other end place", async () => {
    const [one, other] = [await ringTo(tow, 612, 60, 0.2), await ringTo(tow, 612, 60, -0.2)];
    expect(one.from).toBeCloseTo(-5);
    expect([one, other].filter((x) => x.last && x.to === 5).length).toBe(1);
    expect([one, other].filter((x) => x.to === null).length).toBe(1);
  });

  it("is no rotary catch's", () => {
    const ring = { part: 1, base: 0, positions: [-10, 0, 10] };
    const fork = null as never;
    expect(inLastPlace([{ part: 2, ring, fork }], 1, 10)).toBe(true);
    expect(inLastPlace([{ part: 2, ring, fork }], 1, 0)).toBe(false);
    expect(inLastPlace([{ part: 2, ring, fork, rotary: true }], 1, 10)).toBe(false);
  });
});
