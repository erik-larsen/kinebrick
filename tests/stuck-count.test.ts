import { describe, expect, it } from 'vitest';
import { stuckTable, type StuckRow } from '../scripts/stuck-count.ts';

// The count of what the rule for stuck actuators costs (see scripts/stuck-count.ts), read from a check's output.
const row = (more: Partial<StuckRow>): string => `STUCK ${JSON.stringify({ model: 'm', does: 'lifts', fresh: true, readings: 1, asked: 1, stuck: 1, builds: 2, ms: 500, most: 500, sets: [''], ...more })}`;

describe('the count of the rule for stuck actuators', () => {
  it('sums the fresh readings apart from those as loaded, and names each differing answer', () => {
    const log = [
      'Checking 1 sets, 1 at a time',
      row({ readings: 10, asked: 4, stuck: 3, builds: 6, ms: 3000 }),
      `> ${row({ fresh: false, readings: 2, asked: 2, ms: 1000, sets: ['1', '1,2'] })}`, // a runner puts its own words before a line
      row({ asked: 2, readings: 2, ms: 1000, differs: { freed: [], slid: [7], pins: [1], loaded: [], stuck: ['3/4'], loadedStuck: ['3/4'] } }),
      row({ differs: { freed: [9], slid: [], pins: [], loaded: [1], stuck: ['5/6'], loadedStuck: [] } }),
    ].join('\n');
    const table = stuckTable(log);
    expect(table[0]).toBe('Fresh readings: 13; the rule asked at 7, with 1 sets of freed pins; an actuator stuck at 5; 10 whole builds, 5 s in all');
    expect(table[1]).toBe('Readings as loaded: 2; the rule asked at 2, with 2 sets of freed pins; an actuator stuck at 1; 2 whole builds, 1 s in all');
    expect(table[2]).toBe("Its answer differs from the loaded model's at 3 fresh readings, 1 of them with an actuator stuck that was not stuck as loaded");
    expect(table).toHaveLength(5);
    expect(table[3]).toContain('pins 1, as loaded none');
  });
});
