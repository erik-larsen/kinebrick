// The Mechanisms panel's rows (decisions 697 and 699; src/panel-rows.ts, src/panels-plugin.ts):
// which functions are listed, played, or greyed, their names, and the modules the site gets.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { keptFileName, packedFileName } from '../src/collisions.ts';
import { functionName, panelName, panelsOf, partOf, playSpeed, type SetRecord, withoutPlay } from '../src/panel-rows.ts';
import { byItsMotor } from '../src/shown-by.ts';
import { panelsPlugin } from '../src/panels-plugin.ts';

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const holds: { set: string; function: number }[] = read('data/holds.json');
const kinds = read('data/mechanisms.json').kinds;
const sets = readdirSync('data/sets').filter((f) => /^\d[^/]*-\d+\.json$/.test(f)).map((f) => f.replace(/\.json$/, ''));
const viewerOf = (set: string) => (existsSync(`data/viewer/${set}.json`) ? read(`data/viewer/${set}.json`) : null);

describe('the Mechanisms panel rows', () => {
  it('lists, for every set, only functions that work, are not held, are shown, and that stage 3 can play', () => {
    let rows = 0;
    for (const set of sets) {
      const record: SetRecord = read(`data/sets/${set}.json`);
      const viewer = viewerOf(set);
      for (const panel of panelsOf(set, record, viewer, holds, kinds, 'all').values()) {
        for (const row of panel.rows) {
          rows++;
          const fn = record.curated.functions[row.n - 1];
          // One worked by its motor is played by the test though the card greys it: its Play is what shows it (see shown-by.test.ts).
          const stored = record.generated?.functions?.[row.n - 1];
          const checked = byItsMotor(fn) && stored?.found ? stored.found : stored;
          expect(checked?.result).toBe('works');
          if (!byItsMotor(fn)) {
            expect(holds.some((h) => h.set === set && h.function === row.n)).toBe(false);
            expect(viewer.functions.find((f: { function: number }) => f.function === row.n)?.verdict).toBe('shown');
          }
          expect(row.air ?? false).toBe(!!fn.air);
          expect(fn.together && row.others.length > 0).toBeFalsy();
          // What Play does first, as the list has it (stage 2).
          expect(row.first?.length ?? 0).toBe(fn.first?.length ?? 0);
          expect(row.lifted ?? false).toBe(fn.lifted ?? false);
          expect(!!row.held).toBe(!!fn.held);
          expect(row.together?.length ?? 0).toBe(fn.together ? [fn.control].flat().length : 0);
          // Shift pressed on the control first where the check pressed it (its `shiftPressed`); else
          // the pins the check freed for the function's drags (its `freedFor`), by part number.
          const freedFor = [...new Set((checked?.freedFor ?? []).map((f: { pin: string }) => Number(f.pin.split(' ')[0].slice(1))))];
          expect(row.shift ?? []).toEqual(checked?.shiftPressed?.length ? checked.shiftPressed : freedFor);
          // Pushed on Play where the check pushed it, but for a paddle.
          const result = record.generated?.functions?.[row.n - 1];
          expect(row.pushed ?? false).toBe(result?.pushed?.[0] === true && !result.stepAsked);
          expect(row.control).toBe(partOf(Array.isArray(fn.control) ? fn.control[0] : fn.control!));
          // Its own row, in a group with the functions of the same control and play.
          expect(row.does).toBe(fn.does);
          for (const n of row.group ?? []) expect([!!record.curated.functions[n - 1].air, [record.curated.functions[n - 1].control].flat()[0]]).toEqual([!!fn.air, [fn.control].flat()[0]]);
        }
        for (const grey of panel.cannot) {
          const n = grey.n;
          const works = record.generated?.functions?.[n - 1]?.result === 'works';
          const held = holds.some((h) => h.set === set && h.function === n);
          const shown = viewer?.functions.find((f: { function: number }) => f.function === n)?.verdict === 'shown';
          expect(works && !held && shown).toBe(false);
        }
      }
    }
    // Stage 1: the plain functions and those with several controls worked one at a time.
    expect(rows).toBeGreaterThan(500);
  });

  it('names a function by its first kind and its detail, skipping the kinds that only say how it is driven', () => {
    expect(functionName({ does: '', mechanisms: ['turntable: superstructure'] }, kinds)).toBe('Turntable: superstructure');
    expect(functionName({ does: '', mechanisms: ['electric-motor: XL', 'remote-control', 'function-selector', 'differential: centre', 'portal-axle'] }, kinds)).toBe('Differential: centre');
    expect(functionName({ does: '', mechanisms: ['electric-motor: XL'] }, kinds)).toBe('Electric motor: XL');
    expect(functionName({ does: '', mechanisms: ['free-wheels'] }, kinds)).toBe('Free wheels');
    expect(functionName({ does: '', mechanisms: ['hinge: bonnet'], name: 'Bonnet' }, kinds)).toBe('Bonnet');
  });

  it('never gives two rows of a model the same name (a curated "name" tells them apart)', () => {
    for (const set of sets) {
      for (const [model, panel] of panelsOf(set, read(`data/sets/${set}.json`), viewerOf(set), holds, kinds, 'all')) {
        const names = [...panel.rows, ...panel.trial].map((r) => r.name);
        expect([model, names.filter((n, i) => names.indexOf(n) !== i)]).toEqual([model, []]);
      }
    }
  });

  it('gives them no same name either if every function that works were shown, as the next sweep may show it', () => {
    for (const set of sets) {
      const record = read(`data/sets/${set}.json`);
      const shown = { functions: record.curated.functions.map((_: unknown, i: number) => ({ function: i + 1, verdict: 'shown' })) };
      for (const [model, panel] of panelsOf(set, record, shown, holds, kinds, 'all')) {
        const names = [...panel.rows, ...panel.trial].map((r) => r.name);
        expect([model, names.filter((n, i) => names.indexOf(n) !== i)]).toEqual([model, []]);
      }
    }
  });

  it("lists, for a row of several controls worked one at a time, the parts its first control moves (the 8012's twelve leg joints)", () => {
    const record: SetRecord = read('data/sets/8012-1.json');
    const fn = record.curated.functions[5];
    expect([(fn.control as string[]).length, fn.moves!.length]).toEqual([12, 12]);
    const rows = [...panelsOf('8012-1', record, viewerOf('8012-1'), holds, kinds, 'all').values()].flatMap((p) => p.rows);
    const row = rows.find((r) => r.n === 6)!;
    // The thigh p2378 is played; it twists in its ring p2387, and that is all the row is held to.
    expect([row.control, row.moves, row.others.length]).toEqual([2378, [[2378, 2387]], 11]);
    // The 42000's pushrod suspension: two rockers, each moving its own side fast and the other side a
    // seventh as fast. The row plays the first rocker and is held to its side.
    const racer: SetRecord = read('data/sets/42000-1.json');
    const pushrod = [...panelsOf('42000-1', racer, viewerOf('42000-1'), holds, kinds, 'all').values()].flatMap((p) => p.rows).find((r) => r.n === 6)!;
    expect([pushrod.control, pushrod.moves.map(([part]) => part)]).toEqual([278, [298, 464]]);
    // A row of one control keeps all its listed parts.
    const one = [...panelsOf('851-1', read('data/sets/851-1.json'), viewerOf('851-1'), holds, kinds, 'all').values()].flatMap((p) => p.rows).find((r) => r.n === 4)!;
    expect(one.moves.length).toBe(read('data/sets/851-1.json').curated.functions[3].moves.length);
  });

  it("gives the 8285's two functions on one valve lever their own rows, in one group (stage 3)", () => {
    const panels = panelsOf('8285-1', read('data/sets/8285-1.json'), viewerOf('8285-1'), holds, kinds, 'all');
    const rows = [...panels.values()].flatMap((p) => p.rows).filter((r) => r.air);
    expect(rows.filter((r) => r.n === 12 || r.n === 13).map((r) => r.group)).toEqual([[12, 13], [12, 13]]);
    expect(rows.find((r) => r.n === 12)!.name).not.toBe(rows.find((r) => r.n === 13)!.name);
  });

  it("has Shift pressed first on the 42082's cab door, which its links' pins weld into the superstructure", () => {
    const record: SetRecord = read('data/sets/42082-1.json');
    // As shown in the viewer: its sweep at 243ad8c3 leaves it "not decided" (the hand's drag back stops
    // at 1.3 degrees), which keeps it off the card; the rule is tested apart from that verdict.
    const viewer = viewerOf('42082-1');
    for (const f of viewer.functions) if (f.function === 9) f.verdict = 'shown';
    // Since gate 762 the row is held too (the door slides less than a stud), which also keeps it off the card:
    // the rule is tested on what the check found, with the hold taken off.
    const functions = (record as any).generated.functions;
    if (functions[8].found) functions[8] = functions[8].found;
    const notHeld = holds.filter((h) => !(h.set === '42082-1' && h.function === 9));
    const row = [...panelsOf('42082-1', record, viewer, notHeld, kinds, 'all').values()].flatMap((p) => p.rows).find((r) => r.n === 9);
    expect(row?.control).toBe(3789);
    expect(row?.shift).toEqual([3792, 3793]); // its links' friction pins
  });

  it("pushes a control on the card where the check pushed it, but for a paddle", () => {
    const rowOf = (set: string, n: number) => [...panelsOf(set, read(`data/sets/${set}.json`), viewerOf(set), holds, kinds, 'all').values()].flatMap((p) => p.rows).find((r) => r.n === n);
    // The nine rows played both ways. Pushed, no stop at the start: the 8832 fn2, 42096 fn4 and
    // 9392 fn4 played only so; the 8820 fn2 played both ways. (The ninth, the 8862 fn7, was pushed by
    // its boom and played neither way; it is worked by its valve's lever p660 now, by air.)
    for (const [set, n] of [['8832-1', 2], ['42096-1', 4], ['9392-1', 4], ['8820-1', 2]] as const) expect(rowOf(set, n)?.pushed, `${set} fn${n}`).toBe(true);
    expect(rowOf('8862-1', 7)?.control).toBe(660);
    expect(rowOf('8862-1', 7)?.pushed).toBeUndefined();
    expect(rowOf('8862-1', 7)?.air).toBeTruthy();
    // The check's push met a part at once one way, and on 11 December 2026 the 42055 fn9, 42062 fn7 and
    // 42106 fn4 played only turned. On 27 December all three played pushed, and the 42075 fn7 only so.
    for (const [set, n] of [['42055-1', 9], ['42062-1', 7], ['42106-1', 4], ['42075-1', 7]] as const) expect(rowOf(set, n)?.pushed, `${set} fn${n}`).toBe(true);
    // The check did not push the 8110 fn14; the 42056 fn3 is a pair of paddles.
    for (const [set, n] of [['8110-1', 14], ['42056-1', 3]] as const) {
      expect(rowOf(set, n), `${set} fn${n}`).toBeDefined();
      expect(rowOf(set, n)?.pushed, `${set} fn${n}`).toBeUndefined();
    }
  });

  it("gives a rigid row that works and is shown no row, no trial and no grey entry (the 852's landing skids)", () => {
    const record: SetRecord = read('data/sets/852-1.json');
    expect(record.curated.functions[2].control).toBeUndefined();
    expect(record.curated.functions[2].mechanisms).toEqual(['rigid']);
    // As the check and the sweep's hand find it once the skids' braces are pinned (decision 731).
    const works: SetRecord = { ...record, generated: { functions: record.generated!.functions!.map((f, i) => (i === 2 ? { ...f, result: 'works' } : f)) } };
    const viewer = viewerOf('852-1');
    viewer.functions = [...viewer.functions.filter((f: { function: number }) => f.function !== 3), { function: 3, verdict: 'shown' }];
    for (const panel of panelsOf('852-1', works, viewer, holds, kinds, 'all').values()) {
      expect([...panel.rows, ...panel.trial].some((r) => r.n === 3)).toBe(false);
      expect(panel.cannot.some((g) => g.n === 3)).toBe(false);
    }
  });

  it("gives a spring row (springBack) once the sweep shows it: the 8820's shock absorber, its arm the control, lifted", () => {
    const record: SetRecord = read('data/sets/8820-1.json');
    const i = record.curated.functions.findIndex((f) => (f as { springBack?: boolean }).springBack);
    expect(i).toBe(2);
    const viewer = viewerOf('8820-1');
    // Grey without a verdict from the sweep's spring judge (sweepSpring).
    const unswept = { ...viewer, functions: viewer.functions.filter((f: { function: number }) => f.function !== 3) };
    for (const panel of panelsOf('8820-1', record, unswept, holds, kinds, 'all').values()) {
      expect(panel.rows.some((r) => r.n === 3)).toBe(false);
      expect(panel.cannot.some((g) => g.n === 3)).toBe(true);
    }
    // A row as the sweep stored it.
    expect(viewer.functions.find((f: { function: number }) => f.function === 3).verdict).toBe('shown');
    const rows = [...panelsOf('8820-1', record, viewer, holds, kinds, 'all').values()].flatMap((p) => p.rows).filter((r) => r.n === 3);
    expect(rows).toHaveLength(1);
    expect(rows[0].spring).toBe(true);
    expect(rows[0].lifted).toBe(true);
    expect(rows[0].endless).toBeUndefined();
    expect(rows[0].control).toBe(102);
  });

  it("gives a model's hanging parts whether their row is listed or not, and marks the row (hangs): the 8273's fork, the 42031's basket", () => {
    for (const [set, n, count] of [['8273-1', 7, 13], ['42031-1', 3, 16]] as const) {
      const record: SetRecord = read(`data/sets/${set}.json`);
      for (const viewer of [viewerOf(set), { functions: record.curated.functions.map((_, i) => ({ function: i + 1, verdict: 'shown' })) }]) {
        const panels = [...panelsOf(set, record, viewer, holds, kinds, 'all').values()];
        expect(panels.flatMap((p) => p.hangs ?? [])).toHaveLength(count);
        const rows = panels.flatMap((p) => p.rows);
        for (const row of rows) expect(row.hangs).toBe(row.n === n ? true : undefined);
      }
    }
  });

  it('plays a row at the faster of two speeds: its slowest listed part at 5 LDU a second, none sliding faster than 40; or its fastest at 20', () => {
    const rpm = (radians: number) => Math.round((radians * 60) / (2 * Math.PI));
    expect(playSpeed([1], [1])).toBe(rpm(20)); // one part: the fastest at 20
    expect(playSpeed([1, 10], [0, 0])).toBe(rpm(5)); // the slowest at 5
    expect(playSpeed([0.5, 10], [0.5, 10])).toBe(rpm(4)); // though none slides faster than 40
    expect(playSpeed([0.01, 10], [0, 0])).toBe(rpm(2)); // a part that only shakes in the play is left out
    expect(playSpeed([30], [0])).toBe(15); // never slower than the usual speed
    expect(playSpeed([0.1], [0.1])).toBe(200); // nor over 200
    expect(playSpeed([0.01], [0.01])).toBe(15);
    expect(playSpeed([], [])).toBe(15);
  });

  it("gives a row its speed from the check's record, and none where Play does not turn it by the motor or it lists nothing else", () => {
    const rowsOf = (set: string) => [...panelsOf(set, read(`data/sets/${set}.json`), viewerOf(set), holds, kinds, 'all').values()].flatMap((p) => p.rows);
    const rowOf = (set: string, n: number) => rowsOf(set).find((r) => r.n === n)!;
    expect(rowOf('42054-1', 4).rpm).toBe(200); // its boom, 0.1 LDU a radian
    expect(rowOf('42096-1', 2).rpm).toBeUndefined(); // ends both ways in the check, 1.5 radians apart from the middle
    for (const set of ['42043-1', '42055-1', '8049-1', '8820-1', '8832-1']) for (const row of rowsOf(set)) if (row.air || row.spring || row.pushed) expect(row.rpm, `${set} fn${row.n}`).toBeUndefined();
    const alone = rowOf('956-1', 3); // the free wheels: the list names no part but its controls
    expect([alone.moves, alone.rpm]).toEqual([[], undefined]);
  });

  it("gives the 956's rows as its list has them", () => {
    const panels = panelsOf('956-1', read('data/sets/956-1.json'), viewerOf('956-1'), holds, kinds, 'all');
    const panel = panels.get('models/956-Auto Chassis.mpd')!;
    expect(panel.rows.map((r) => [r.n, r.name, r.control])).toEqual([
      [1, 'Rack and pinion steering', 354],
      [2, 'Piston engine: 4 cylinders', expect.any(Number)],
      [3, 'Free wheels', 340],
      [4, 'Sliding-gear gearbox: 2 speeds', 450],
      [5, 'Rack and pinion: right seat', 168],
      [6, 'Rack and pinion: left seat', 173],
      [7, 'Hinge: armrest', 425],
    ]);
    // Its two front wheels: a free-wheels row's wheels, of which Play turns those the rolling does not.
    expect(panel.rows[2].others).toEqual([]);
    expect(panel.rows[2].wheels).toEqual([340, 342]);
  });

  it("lists a function with its button only where the panel's test found it plays (decision 704)", () => {
    const record = read('data/sets/956-1.json');
    const tried = (verdicts: [number, string, string?][]) => ({ set: '956-1', commit: '', date: '', mode: '', functions: verdicts.map(([n, verdict, reason]) => ({ function: n, model: 'models/956-Auto Chassis.mpd', verdict: verdict as 'plays', ...(reason ? { reason } : {}), runs: [] })) });
    const panel = (played: ReturnType<typeof tried> | null) => panelsOf('956-1', record, viewerOf('956-1'), holds, kinds, played).get('models/956-Auto Chassis.mpd')!;
    // No record: nothing listed to play; every function it could play is a trial row (for the test).
    expect(panel(null).rows).toEqual([]);
    expect(panel(null).trial.map((r) => r.n)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const some = panel(tried([[1, 'plays'], [3, 'does not play', 'the control did not move']]));
    expect(some.rows.map((r) => r.n)).toEqual([1]);
    expect(some.trial.map((r) => r.n)).toEqual([2, 3, 4, 5, 6, 7]);
    // Greyed with the reason, marked as worked by hand; one with no record too (the orchestrator's
    // ruling of 2026-12-12: every function of the list not skipped is on the card).
    expect(some.cannot.find((g) => g.n === 3)).toMatchObject({ why: 'it does not play in the viewer yet: the control did not move', hand: true });
    expect(some.cannot.find((g) => g.n === 2)).toMatchObject({ why: 'its Play is not tested yet', hand: true });
  });

  it('names models as the kept files do', () => {
    for (const set of sets) {
      const record: SetRecord = read(`data/sets/${set}.json`);
      for (const model of new Set([record.curated.model, ...record.curated.functions.flatMap((f) => (f.model ? [f.model] : []))])) expect(panelName(model)).toBe(keptFileName(model));
    }
  });

  it('works a control one way only where the other way is no more than the play between its parts', () => {
    // As the check stored the 42078's doors at gate 764: built shut, 0.02 radians of play further in.
    expect(withoutPlay([0.02, -0.22])).toEqual([0, -0.22]);
    expect(withoutPlay([1.5, -0.03])).toEqual([1.5, 0]);
    expect(withoutPlay([0.04, -0.64])).toEqual([0.04, -0.64]); // more than play
    expect(withoutPlay([0.03, -0.09])).toEqual([0.03, -0.09]); // a control that goes little either way
    expect(withoutPlay([0, 0])).toEqual([0, 0]);
    const record: SetRecord = read('data/sets/42078-1.json');
    const doors = record.curated.functions.findIndex((fn) => partOf([fn.control].flat()[0]!) === 2631);
    record.generated!.functions![doors].turned = [[0.02, -0.22], [0.22, -0.02]];
    const row = () => [...panelsOf('42078-1', record, viewerOf('42078-1'), holds, kinds, 'all').values()].flatMap((p) => p.rows).find((r) => r.n === doors + 1)!;
    expect(row().way).toBe(-1);
    expect(row().controls!.map((c) => [c.part, c.way, ...c.reach])).toEqual([[2631, -1, -0.22, 0], [2665, 1, 0, 0.22]]);
    // Doors that did go both ways would have no one way.
    record.generated!.functions![doors].turned = [[0.1, -0.22], [0.22, -0.1]];
    expect(row().way).toBeUndefined();
    expect(row().controls!.map((c) => [c.part, c.way, ...c.reach])).toEqual([[2631, undefined, -0.22, 0.1], [2665, undefined, -0.1, 0.22]]);
  });

  it('makes the modules the page loads: an index of models and a small module for each set', async () => {
    const plugin = panelsPlugin(process.cwd());
    const load = plugin.load as (this: unknown, id: string) => string | null;
    const resolve = plugin.resolveId as (id: string) => string | null;
    const index = load.call({}, resolve('virtual:panels')!)!;
    expect(index).toContain('"956-Auto Chassis":"956-1"');
    expect(index).toContain('"956-1": () => import("virtual:panel/956-1")');
    const module = load.call({}, resolve('virtual:panel/956-1')!)!;
    const panels = JSON.parse(module.replace(/^export default /, '').replace(/;\s*$/, ''));
    expect(Object.keys(panels)).toEqual(['956-Auto Chassis']);
    expect(module.length).toBeLessThan(10_000);
  });

  it("gives every packed model's size, for how much there is to load", () => {
    const index = (panelsPlugin(process.cwd()).load as (this: unknown, id: string) => string).call({}, '\0virtual:panels');
    const sizes: Record<string, number> = JSON.parse(/packedSizes = (.*);/.exec(index)![1]);
    const models = Object.keys(read('packed/models.json')).map(packedFileName);
    expect(models.filter((m) => sizes[m] !== readFileSync(`packed/${m}.mpd`).length)).toEqual([]);
  });
});
