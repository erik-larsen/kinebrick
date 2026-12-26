import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { mechanismsPanel, rowText, type PanelHooks } from '../src/mechanisms-panel.ts';
import { panelsOf, type PanelRow } from '../src/panel-rows.ts';

// Under a row, the card shows how the row gets on ("Wheel 1 of 4", a wait) or a message (why it can't
// play, why it stopped), marked apart: the menu's test (scripts/drags/menu.ts) fails a row for a message only.
// Read by the words, 110 rows of several controls failed it for the line that says which one plays (gate
// 758, 23 December 2026). A stand-in for the page, as the tests run without one.
class Item {
  className = '';
  textContent = '';
  hidden = false;
  title = '';
  onclick = () => {};
  children: Item[] = [];
  classList = { toggle() {} };
  append(...items: Item[]) { this.children.push(...items); }
  replaceChildren(...items: Item[]) { this.children = items; }
}
const page = globalThis as unknown as { document: unknown };
const was = page.document;
beforeAll(() => { page.document = { createElement: () => new Item() }; });
afterAll(() => { page.document = was; });

const row = (n: number, more: Partial<PanelRow> = {}): PanelRow => ({ n, name: `Row ${n}`, does: '', control: n, others: [], moves: [], stays: [], ...more });

describe('the notes under the rows of the Mechanisms card', () => {
  // The card with the given rows, and what its hooks were called with.
  const card = (rows: PanelRow[], start: PanelHooks['start'], techHints = false) => {
    const element = new Item();
    const state = { running: false, ended: null as string | null, techHints };
    const hooks = { start, pause() {}, stop() { state.running = false; }, running: () => state.running, ended: () => state.ended, paused: () => false, motorPart: () => 1, aim() {}, hover() {}, playing() {}, warnings: () => false, techHints: () => state.techHints };
    const update = mechanismsPanel(element as unknown as HTMLElement, { set: '1-1', rows, cannot: [], trial: [] }, hooks);
    const [button, , note] = [0, 1, 2].map((k) => (i: number) => element.children[0].children[i].children[k]);
    return { state, update, play: (i: number) => button(i).onclick(), marked: (i: number) => button(i).textContent, note: (i: number) => [note(i).className, note(i).textContent, note(i).hidden], tip: (i: number) => note(i).title, about: (i: number) => element.children[0].children[i].children[1].title, name: (i: number) => element.children[0].children[i].children[1].textContent };
  };

  it("marks a row's progress and a refusal apart", () => {
    const c = card([row(1), row(2)], (r, tell) => {
      if (r.n === 2) return "This part can't move";
      c.state.running = true;
      tell('Wheel 1 of 2', true);
      return null;
    });
    c.play(0);
    expect(c.note(0)).toEqual(['note progress', 'Wheel 1 of 2', false]);
    c.play(1);
    expect(c.note(1)).toEqual(['note', "This part can't move", false]);
    expect(c.note(0)[2]).toBe(true);
  });

  it('a wait is progress; what the wait ends in may be a message', () => {
    let later = (_text: string) => {};
    const c = card([row(1)], (_row, tell) => ((later = tell), 'Finding the pins that hold it…'));
    c.play(0);
    expect(c.note(0)[0]).toBe('note progress');
    expect(c.marked(0)).toBe('⏸');
    later('It is held fast');
    expect(c.note(0)).toEqual(['note', 'It is held fast', false]);
    expect(c.marked(0)).toBe('▶'); // it does not start
  });

  it('the next control is progress, one that cannot go on is a message', () => {
    let next = (_text: string, _on: boolean) => {};
    const c = card([row(1)], (_row, _tell, n) => ((next = n), (c.state.running = true), null));
    c.play(0);
    next('Wheel 2 of 2', true);
    expect(c.note(0)[0]).toBe('note progress');
    next("This part can't move", false);
    expect(c.note(0)).toEqual(['note', "This part can't move", false]);
  });

  it("the part's number is the line's tooltip, with Tech Hints on only", () => {
    let next = (_text: string, _on: boolean, _tip?: string) => {};
    const c = card([row(1)], (_row, tell, n) => ((next = n), (c.state.running = true), tell('Wheel 1 of 2', true, 'p1 3482'), null));
    c.play(0);
    expect(c.tip(0)).toBe('');
    c.state.techHints = true; // ticked while the row plays
    c.update();
    expect(c.tip(0)).toBe('p1 3482');
    next('Wheel 2 of 2', true, 'p2 3482');
    expect(c.tip(0)).toBe('p2 3482');
    next("This part can't move", false);
    expect(c.tip(0)).toBe('');
  });

  it("a name's tooltip gives the numbers of the parts that work it with Tech Hints on only", () => {
    const c = card([row(1, { does: 'The doors open.', others: ['p2 3739'] }), row(2, { does: 'It steers.' })], () => null);
    expect([c.about(0), c.about(1)]).toEqual(['The doors open.', 'It steers.']);
    c.state.techHints = true;
    c.update();
    expect(c.about(0)).toContain('The doors open.\n\nWorked by p1 or p2 3739');
    expect(c.about(1)).toBe('It steers.');
  });

  // The label at the pointer shows rowText (see showLabel in src/interaction.ts, and tests/hover-label.test.ts).
  it.each(['8258-1', '8880-1', '42082-1', '42043-1'])("the label at the pointer says of each row of the %s what the card says of it", (set) => {
    const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
    const rows = [...panelsOf(set, read(`data/sets/${set}.json`), read(`data/viewer/${set}.json`), read('data/holds.json'), read('data/mechanisms.json').kinds, 'all').values()].flatMap((p) => p.rows);
    expect(rows.length).toBeGreaterThan(3);
    for (const techHints of [false, true]) {
      const c = card(rows, () => null, techHints);
      expect(rows.map((_, i) => ({ name: c.name(i), does: c.about(i) }))).toEqual(rows.map((r) => rowText(r, techHints)));
    }
  });

  it('why a row stopped by itself is a message', () => {
    const c = card([row(1)], () => ((c.state.running = true), null));
    c.play(0);
    c.state.running = false;
    c.state.ended = 'Stopped: two parts jam';
    c.update();
    expect(c.note(0)).toEqual(['note', 'Stopped: two parts jam', false]);
  });

  it('Reset, pressed while a row waits, lets the row go and takes its note away', () => {
    const c = card([row(1)], () => 'Doing its first steps…');
    c.play(0);
    c.update();
    expect([c.note(0)[1], c.marked(0)]).toEqual(['Doing its first steps…', '⏸']);
    c.update(true);
    expect([c.note(0)[2], c.marked(0)]).toEqual([true, '▶']);
  });

  it('Reset takes away why a row stopped', () => {
    const c = card([row(1)], () => ((c.state.running = true), null));
    c.play(0);
    c.state.running = false;
    c.state.ended = 'Stopped: two parts jam';
    c.update();
    expect(c.note(0)[2]).toBe(false);
    c.update(true);
    expect(c.note(0).slice(1)).toEqual(['', true]);
  });
});
