import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { inferMechanism, type Pivots } from '../src/mechanism.ts';
import { readParts } from '../scripts/load-model.ts';
import { touchingOf } from './touching.ts';

// The pins the rule for stuck actuators freed as loaded are kept for the readings after a shift (see Pivots in
// src/mechanism.ts), and the rule is worked out again only where they no longer say enough. No model is known in which a
// shift sticks an actuator, so what the reading as loaded found is given here as it would be in such a model.
// The 42061 Telehandler: its actuator is stuck until the rule frees the pins it swings on.
const file = existsSync('omr') ? readdirSync('omr').find((f) => f.startsWith('42061-1 ') && f.endsWith('.mpd')) : undefined;

describe.skipIf(!file || !existsSync('ldraw/parts'))('the pins of stuck actuators, once the parts have moved', () => {
  const none = new Set<number>();
  let read: (kept: number[] | Pivots | null, slid?: Set<number>) => Pivots;
  let found: Pivots; // as the rule works it out
  let held: Pivots; // with no pin freed: the actuator stuck
  beforeAll(async () => {
    const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
    const { text, parts, table, paths } = readParts(`omr/${file}`, true);
    const touching = await touchingOf(`omr/${file}`, text, parts);
    read = (kept, slid = none) => inferMechanism(parts, table, roles, paths, none, false, kept, slid, touching).pivots!;
    found = read(JSON.parse(readFileSync(`data/pivots/${file!.replace(/\.mpd$/, '')}.json`, 'utf-8')).pins);
    held = read([]);
  }, 120000);

  it('says what is stuck with no pin freed, and what the pins freed join', () => {
    expect(found.pins.length).toBeGreaterThan(0);
    expect(found.joined.length).toBeGreaterThanOrEqual(found.pins.length);
    expect(held.stuck.length).toBeGreaterThan(found.stuck.length);
  });
  it('works the rule out again where an actuator is stuck that was free as loaded', () => {
    expect(read({ pins: [], joined: [], stuck: [] }).pins).toEqual(found.pins);
  }, 60000);
  it('leaves the rule where the actuator was stuck as loaded too', () => {
    expect(read(held)).toBe(held);
  }, 60000);
  it('keeps the pins found as loaded', () => {
    expect(read(found)).toBe(found);
  }, 60000);
  it('keeps them free also where the actuator would do without them', () => {
    // One pin more than the rule asks for stands for a pin that the shift has made needless.
    const { parts, table, paths } = readParts(`omr/${file}`, true);
    const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));
    const c = inferMechanism(parts, table, roles, paths, none, false, found.pins).connections.find((x) => x.held && !x.seat)!;
    const more = read([...found.pins, c.male]);
    expect(more.pins).toContain(c.male);
    expect(read(more)).toBe(more);
  }, 60000);
  it('works the rule out again where one of the pins slid, or joins something else', () => {
    expect(read({ ...found, joined: ['0 1'] }).pins).toEqual(found.pins);
    const slid = read(found, new Set([found.pins[0]]));
    expect(slid).not.toBe(found);
  }, 60000);
});
