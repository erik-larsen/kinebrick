// The 9397 Logging Truck's function 3, run as the check runs it: the motor lifts the plough by its linear actuator.
// With the 282 pins that its colours say hold by friction, a remainder of rounding passed for a motion in the search
// for the pins to free (see apart, in src/kinematics.ts): the plough's arms stood still, and it moved 0.364 LDU a radian,
// on play.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';

const file = 'data/sets/9397-1.json';
const model = 'omr/9397-1 Logging Truck.mpd';

it.skipIf(!existsSync(model) || !existsSync('ldraw/parts'))("lifts the 9397's plough by its actuator, not on play", () => {
  const r = spawnSync(process.execPath, ['--max-old-space-size=4000', '--import', 'tsx', 'scripts/check-functions.ts', '--one', file, '--only', '2'], { encoding: 'utf-8', maxBuffer: 1e8 });
  const { functions } = JSON.parse(r.stdout);
  const lifts = functions[2] ?? functions[0];
  expect(lifts.result).toBe('works');
  // The plough's own piece, 32073, in LDU for each radian of the motor.
  expect(lifts.rates[0]['p1340 32073'][1]).toBeCloseTo(1.03, 2);
}, 240_000);
