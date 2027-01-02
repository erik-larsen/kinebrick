import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { readRecords, sweepSection } from '../scripts/gate-close.ts';
import { statusOf } from '../scripts/green.ts';
import { panelsOf } from '../src/panel-rows.ts';
import { shownBy } from '../src/shown-by.ts';

const proposed = { by: 'a session', date: '2026-12-30', words: 'The control is the axle in the L motor.' };
const byMotor = { proposed, signedOff: { ...proposed, by: 'orchestrator' } };
const read = (path: string) => JSON.parse(readFileSync(path, 'utf-8'));
const kinds = read('data/mechanisms.json').kinds;

describe('how a function was shown to work', () => {
  it('is by hand where a hand works it: Play alone shows nothing of a knob or a lever', () => {
    expect(shownBy({}, 'shown', undefined)).toBe('by hand');
    expect(shownBy({}, 'not shown', 'plays')).toBeNull();
    expect(shownBy({ byMotor }, 'shown', 'plays')).toBe('by hand');
  });
  it('is by Play for a function worked by its motor, where the hand does not show it', () => {
    expect(shownBy({ byMotor }, 'not shown', 'plays')).toBe('by Play');
    expect(shownBy({ byMotor }, undefined, 'plays')).toBe('by Play');
    expect(shownBy({ byMotor }, 'not shown', 'does not play')).toBeNull();
    expect(shownBy({ byMotor }, 'not shown', undefined)).toBeNull();
  });
});

// A set of one function, the ripper of the 42131, with or without its mark, as its readers see it.
const record = (mark: object, generated: object = { result: 'works' }) => ({ set: '9-1', curated: { model: 'models/9.mpd', functions: [{ does: 'The motor lifts the ripper.', mechanisms: ['linear-actuator: ripper'], control: 'p1 3706', moves: ['p2 32524'], ...mark }] }, generated: { functions: [{ turned: [[12, -46]], rates: [{ 'p2 32524': [0.5, 0] }], ...generated }] } });
const swept = { functions: [{ function: 1, verdict: 'not shown', fps: { median: 60, worst: 50, pressMs: 5, load: 3 } }], date: '', commit: '' };
const played = (verdict: 'plays' | 'does not play') => ({ set: '9-1', commit: '', date: '', mode: '', functions: [{ function: 1, model: 'models/9.mpd', verdict, runs: [] }] });
const cardOf = (r: ReturnType<typeof record>, tried: Parameters<typeof panelsOf>[5], holds: { set: string; function: number }[] = []) => panelsOf('9-1', r as any, swept, holds, kinds, tried).get('models/9.mpd')!;

describe("a motor's function on the card", () => {
  it('has its button once its Play is shown, and says that it does not go by hand', () => {
    expect(cardOf(record({ byMotor }), played('plays'))).toMatchObject({ rows: [{ n: 1, byPlay: true }], cannot: [] });
    expect(cardOf(record({}), played('plays'))).toMatchObject({ rows: [], cannot: [{ n: 1, why: 'the viewer does not show it yet' }], trial: [] });
  });
  it('is greyed until then, and played by the Play test all the same', () => {
    const before = cardOf(record({ byMotor }), null);
    expect(before).toMatchObject({ rows: [], cannot: [{ why: 'it does not go by hand, and its Play is not tested yet' }], trial: [{ n: 1 }] });
    expect(before.cannot[0].hand).toBeUndefined();
    expect(cardOf(record({ byMotor }), 'all').rows).toHaveLength(1);
    expect(cardOf(record({}), 'all').rows).toHaveLength(0);
  });
  // The 42131's function 6 is held at partly until its ripper is shown to move.
  it('is played by the test while it is held, from what the check found, and stays greyed on the card', () => {
    const held = record({ byMotor }, { result: 'partly', hold: { reason: '', date: '' }, found: { result: 'works', turned: [[12, -46]], shiftPressed: [3616] } });
    const holds = [{ set: '9-1', function: 1 }];
    expect(cardOf(held, 'all', holds).rows).toMatchObject([{ n: 1, shift: [3616] }]);
    expect(cardOf(held, played('plays'), holds)).toMatchObject({ rows: [], cannot: [{ n: 1 }], trial: [{ n: 1 }] });
  });
  it('is not played where the check finds that it does not work', () => {
    expect(cardOf(record({ byMotor }, { result: 'partly' }), 'all').rows).toHaveLength(0);
  });
});

describe("a motor's function in the reports", () => {
  it('counts for green where it plays', () => {
    const says = (mark: object, verdict: 'plays' | 'does not play') => statusOf(record(mark) as any, swept, played(verdict)).notProven;
    expect(says({ byMotor }, 'plays')).toEqual([]);
    expect(says({ byMotor }, 'does not play')).toEqual(['never shown: function 1']);
    expect(says({}, 'plays')).toEqual(['never shown: function 1']);
  });

  const folders: string[] = [];
  afterAll(() => folders.forEach((f) => rmSync(f, { recursive: true })));
  const report = (r: object, viewer: object = swept) => {
    const folder = mkdtempSync(join(tmpdir(), 'shown-by-test-'));
    folders.push(folder);
    for (const [kind, content] of Object.entries({ sets: r, viewer: { set: '9-1', ...viewer }, panel: played('plays') })) {
      mkdirSync(join(folder, 'data', kind), { recursive: true });
      writeFileSync(join(folder, 'data', kind, '9-1.json'), JSON.stringify(content));
    }
    const lines = sweepSection(readRecords(folder), readRecords(folder));
    return (title: string) => { const at = lines.findIndex((l) => l.startsWith(title)); return lines.slice(at + 1, at + 1 + Number(/: (\d+)$/.exec(lines[at])![1])).map((l) => l.trim()); };
  };
  it("is listed apart at the gate's close, and needs no hold", () => {
    expect(report(record({ byMotor }))('Shown by Play, not by hand')).toEqual(['9-1 fn 1: not shown by hand']);
    expect(report(record({ byMotor }))('Works by the check, not shown, no hold')).toEqual([]);
    expect(report(record({}))('Works by the check, not shown, no hold')).toEqual(['9-1 fn 1: not shown']);
  });
  it('has its mark reported where the control sits in no motor, or the hand shows it too', () => {
    const wrongMark = 'marked as worked by its motor, but its control sits in none';
    expect(report(record({ byMotor }, { result: 'works', wrongMark }))('Marks "worked by its motor"')).toEqual([`9-1 fn 1: ${wrongMark}`]);
    expect(report(record({ byMotor }), { functions: [{ function: 1, verdict: 'shown' }] })('Marks "worked by its motor"')).toEqual(['9-1 fn 1: the hand shows it too, so the mark is not needed']);
  });

  it('counts a mark once it is signed: one only proposed changes nothing, and is reported', () => {
    expect(shownBy({ byMotor: { proposed } }, 'not shown', 'plays')).toBeNull();
    expect(shownBy({ byMotor: { proposed } }, 'shown', 'plays')).toBe('by hand');
    const held = record({ byMotor: { proposed } }, { result: 'partly', hold: { reason: '', date: '' }, found: { result: 'works', turned: [[12, -46]] } });
    expect(cardOf(held, 'all').rows).toHaveLength(0);
    const says = report(record({ byMotor: { proposed } }));
    expect(says('Shown by Play, not by hand')).toEqual([]);
    expect(says('Marks "worked by its motor" that are proposed')).toEqual(['9-1 fn 1: The control is the axle in the L motor. (a session, 2026-12-30)']);
  });

  it('says who proposed each mark in the lists, when and why, and the same of its signature', () => {
    const marks = readdirSync('data/sets').filter((x) => x.endsWith('.json')).flatMap((f) => ((read(`data/sets/${f}`).curated?.functions ?? []) as any[]).flatMap((fn, i) => (fn.byMotor ? [[`${f} function ${i + 1}`, fn] as const] : [])));
    expect(marks.length).toBeGreaterThan(0);
    for (const [name, fn] of marks) {
      expect(fn.control, name).toBeTruthy();
      for (const one of [fn.byMotor.proposed, ...(fn.byMotor.signedOff ? [fn.byMotor.signedOff] : [])]) for (const key of ['by', 'date', 'words']) expect(one?.[key], `${name}: ${key}`).toBeTruthy();
    }
  });
});
