import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';

// Slip clutches (decision 755, stage 4): a clutch gear (76019) is rigid on its axle until a slip
// frees it (its part in the reading's `freed`, see clutchGears), and the check's slip row runs the
// control to its stop and on (checkSlip). On the 8275 Motorized Bulldozer, whose blade motor drives
// the clutch gear p121 (book: the 24 tooth clutch gears slip at the blade's ends), its function 7
// given a control and the blade's arms here, as a worker's list would.
const FILE = 'omr/8275-1 Motorized Bulldozer.mpd';
describe.skipIf(!existsSync(FILE) || !existsSync('ldraw/parts'))('slip clutches', () => {
  it('reads the clutch gear rigid on its axle, and turning stiffly on it once freed', async () => {
    const loaded = await loadModel(FILE, true);
    const fit = (m: typeof loaded.mech) => m.connections.find((c) => c.female === 121)!;
    expect(fit(loaded.mech).kind).toBe('rigid');
    expect(loaded.mech.bodyOf[121]).toBe(loaded.mech.bodyOf[fit(loaded.mech).male]);
    const freed = loaded.read(loaded.parts, new Set([121]), new Set()).mech;
    expect(fit(freed).kind).toBe('revolute');
    expect(fit(freed).stiff).toBe(true);
    expect(freed.bodyOf[121]).not.toBe(freed.bodyOf[fit(freed).male]);
  }, 120_000);
  // Two friction pins of the blade's links are freed for the motor, as for the row that raises the blade: with
  // them held the blade stopped after 1.5 degrees either way, and the clutch slipped there. The blade has an end
  // both ways, after 25 turns of the motor's gear and after 2 the other way: the joiner p2542 on the crank's axle
  // meets the link's bracket p2786, on the one side and on the other. `reach`: another limit than SLIP_REACH.
  const slipRow = (reach?: number) => {
    const d = JSON.parse(readFileSync('data/sets/8275-1.json', 'utf-8'));
    const { skip: _, ...fn } = d.curated.functions[6];
    d.curated.functions[6] = { ...fn, control: 'p125 3647', moves: ['p2780 32140', 'p2805 32140'], slips: true };
    const file = join(mkdtempSync(join(tmpdir(), 'slip-')), '8275-1.json');
    writeFileSync(file, JSON.stringify(d));
    const env = { ...process.env, ...(reach ? { KINEBRICK_SLIP_REACH: String(reach) } : {}) };
    const r = spawnSync(process.execPath, ['--max-old-space-size=4000', '--import', 'tsx', 'scripts/check-functions.ts', '--one', file, '--only', '6'], { env, encoding: 'utf-8', maxBuffer: 1e8, timeout: 590_000 });
    // Past its time the run is ended here: the test's own limit can't end it, as this call waits for it.
    if (r.error) throw r.error;
    return JSON.parse(r.stdout).functions[6];
  };
  it('slips at both ends of the blade’s travel: the motor turns on 1 rad past it, the blade stands, and turned back it drives again', () => {
    const f = slipRow();
    expect(f.result).toBe('works');
    expect(f.freedFor.map((x: { pin: string }) => x.pin)).toEqual(['p2760 6558', 'p2766 6558']);
    expect(f.slipped.map((w: { end: boolean }) => w.end)).toEqual([true, true]);
    expect(f.slipped[0].to).toBeGreaterThan(150);
    expect(f.slipped[1].to).toBeLessThan(-10);
    for (const w of f.slipped) {
      expect(w.on).toBeGreaterThanOrEqual(1);
      expect(w.stood).toBeLessThanOrEqual(0.5);
      expect(w.again).toBe(true);
      expect(w.clutch).toEqual(['p121 76019']);
    }
  }, 600_000);
  // Within 5 rad the blade has no end: neither way is judged, and the record says why, with no figure to be
  // taken for a slip (the limit of 40 was: "slips at 40.05").
  it('says of a way without a stop that it has no end within the limit', () => {
    const f = slipRow(5);
    expect(f.result).toBe('no');
    expect(f.cause).toBe('no-end');
    expect(f.slipped).toEqual([1, -1].map((way) => ({ way, end: false, said: 'no end within the limit (5 rad)' })));
  }, 300_000);
});

// The 76244, the same 24 tooth clutch gear with a dark stone centre (CLUTCH_GEARS), on the 42070 6x6 All
// Terrain Tow Truck's p84: rigid on its axle as read, turning stiffly on it once freed, as the 76019.
const TRUCK = 'omr/42070-1 6x6 All Terrain Tow Truck.mpd';
describe.skipIf(!existsSync(TRUCK) || !existsSync('ldraw/parts'))('the 76244 clutch gear', () => {
  it('is rigid on its axle as read, and turns stiffly on it once freed', async () => {
    const loaded = await loadModel(TRUCK, true);
    const fit = (m: typeof loaded.mech) => m.connections.find((c) => c.female === 84 && (c.kind === 'rigid' || c.kind === 'revolute'))!;
    expect(loaded.parts[84].name).toMatch(/76244\.dat$/);
    expect(fit(loaded.mech).kind).toBe('rigid');
    const freed = loaded.read(loaded.parts, new Set([84]), new Set()).mech;
    expect(fit(freed).kind).toBe('revolute');
    expect(fit(freed).stiff).toBe(true);
  }, 120_000);
});

