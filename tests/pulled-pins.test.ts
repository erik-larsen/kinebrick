import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { firstStepsViewer, rowOf } from '../scripts/first-steps-viewer.ts';
import { runSteps } from '../src/pieces.ts';

// The 8270's outriggers (function 5): four long pins (p88 to p91), each with a wheel on its end, are pulled out
// 20 LDU one after another, and the legs (p73, p75) can then turn. On the card they could not until 27 December
// 2026: the wheel was not read with its pin, and every second reading put the pin back in (see whereSlid in
// src/slide.ts). The function check reads every part where it stands, so it never had this.
const PINS = [88, 89, 90, 91];
const LEGS = [73, 75];
const missing = !existsSync('ldraw/parts') || !existsSync(rowOf('8270-1', 5).file);

describe('pins pulled out with a wheel on their end (the 8270)', () => {
  it.skipIf(missing)('stay out as the next is pulled, and after each drag', async () => {
    const k: any = await firstStepsViewer(rowOf('8270-1', 5));
    const built = k.matrices().map((m: any) => m.clone());
    runSteps(k.run(true));
    const legParts = LEGS.flatMap((leg) => k.mech.bodies[k.mech.bodyOf[leg]].parts);
    const inLegs = () => PINS.filter((pin) => k.mech.connections.some((c: any) => (c.male === pin && legParts.includes(c.female)) || (c.female === pin && legParts.includes(c.male))));
    const out = () => PINS.map((pin) => Math.round(Math.abs(k.matrices()[pin].elements[12] - built[pin].elements[12]) * 100) / 100);
    const canTurn = () => LEGS.map((leg) => k.kin.jointMotion(k.kin.parentLink(k.mech.bodyOf[leg]).joint) !== null);
    // As the row is ready to play, and after two drags of anything (each drag's end reads again what was slid).
    for (let drag = 0; drag < 3; drag++) {
      expect(inLegs()).toEqual([]);
      expect(out()).toEqual([20, 20, 20, 20]);
      expect(canTurn()).toEqual([true, true]);
      k.setup.onDragEnded();
    }
  }, 60_000);
});
