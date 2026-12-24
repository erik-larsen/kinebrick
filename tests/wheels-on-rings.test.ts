// The 42082 Rough Terrain Crane's upper body turns on eight small wheels (50254) between two rings of four
// quarters (24121) each. A wheel reaches each quarter in turn, so none of them stops it (see onRings).
import { existsSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { connectedPairs, onRings } from '../src/collisions.ts';

const crane = 'omr/42082-1 Rough Terrain Crane.mpd';
it.skipIf(!existsSync(crane) || !existsSync('ldraw/parts'))("the 42082's eight wheels may touch every quarter of both rings, and nothing else may for them", async () => {
  const { mech } = await loadModel(crane, true);
  const wheels = [1618, 1621, 1624, 1627, 1630, 1633, 1636, 1639];
  const quarters = [1541, 1542, 1545, 1546, 1679, 1680, 1682, 1683];
  const pairs = onRings(mech).map(([a, b]) => `${a},${b}`).sort();
  expect(pairs).toEqual(wheels.flatMap((w) => quarters.map((q) => `${w},${q}`)).sort());
  const connected = connectedPairs(mech);
  for (const w of wheels) for (const q of quarters) expect(connected.has(`${Math.min(w, q)},${Math.max(w, q)}`)).toBe(true);
}, 120_000);

const excavator = 'omr/42055-1 Bucket Wheel Excavator.mpd';
it.skipIf(!existsSync(excavator) || !existsSync('ldraw/parts'))("the 42055's rings, which turn on gears, have no such wheel", async () => {
  const { mech } = await loadModel(excavator, true);
  expect(onRings(mech)).toEqual([]);
}, 120_000);
