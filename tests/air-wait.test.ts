import { afterEach, describe, expect, it } from 'vitest';
import { SETTLE_POLL, waitAirDrive } from '../scripts/drags/drag.ts';

// The sweep's part B after a drag of a valve's lever (decision 574, its third piece): it waits
// while the page's air drive runs, asked every SETTLE_POLL ms, as the settle waits for a drag.
afterEach(() => {
  delete (globalThis as any).window;
});

describe('waitAirDrive, part B waiting for a lever’s drive to stop', () => {
  // A page whose drive stops after `frames` asks; each wait passes the time asked.
  const page = (frames: number) => {
    let asked = 0;
    (globalThis as any).window = { kinebrick: { kin: {}, airPlay: { set: () => (asked++ < frames ? [{}] : []) } } };
    return { evaluate: async (f: () => boolean) => f(), waitForTimeout: async (_ms: number) => {}, asked: () => asked };
  };
  it('asks until the drive has stopped', async () => {
    const p = page(3);
    await waitAirDrive(p, 10_000);
    expect(p.asked()).toBe(4);
  });
  it('asks once where nothing is driven (no air, or a lever in the middle)', async () => {
    const p = page(0);
    await waitAirDrive(p, 10_000);
    expect(p.asked()).toBe(1);
  });
  it('gives up after `most` ms', async () => {
    (globalThis as any).window = { kinebrick: { kin: {}, airPlay: { set: () => [{}] } } };
    const waited = await waitAirDrive({ evaluate: async (f: () => boolean) => f(), waitForTimeout: (ms: number) => new Promise((r) => setTimeout(r, ms)) }, 2 * SETTLE_POLL);
    expect(waited).toBeGreaterThanOrEqual(2 * SETTLE_POLL);
    expect(waited).toBeLessThan(5 * SETTLE_POLL);
  });
});
