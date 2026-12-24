import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mechanismsPanel, type PanelHooks } from '../src/mechanisms-panel.ts';
import type { PanelRow } from '../src/panel-rows.ts';

// Under a row, the card shows how the row gets on ("Control 1 of 4", a wait) or a message (why it can't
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
  const card = (rows: PanelRow[], start: PanelHooks['start']) => {
    const element = new Item();
    const state = { running: false, ended: null as string | null };
    const hooks = { start, pause() {}, stop() { state.running = false; }, running: () => state.running, ended: () => state.ended, paused: () => false, motorPart: () => 1, aim() {}, hover() {}, playing() {}, warnings: () => false };
    const update = mechanismsPanel(element as unknown as HTMLElement, { set: '1-1', rows, cannot: [], trial: [] }, hooks);
    const [button, , note] = [0, 1, 2].map((k) => (i: number) => element.children[0].children[i].children[k]);
    return { state, update, play: (i: number) => button(i).onclick(), marked: (i: number) => button(i).textContent, note: (i: number) => [note(i).className, note(i).textContent, note(i).hidden] };
  };

  it("marks a row's progress and a refusal apart", () => {
    const c = card([row(1), row(2)], (r, tell) => {
      if (r.n === 2) return "This part can't move";
      c.state.running = true;
      tell('Control 1 of 2: p1 3482', true);
      return null;
    });
    c.play(0);
    expect(c.note(0)).toEqual(['note progress', 'Control 1 of 2: p1 3482', false]);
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
    next('Control 2 of 2: p2 3482', true);
    expect(c.note(0)[0]).toBe('note progress');
    next("This part can't move", false);
    expect(c.note(0)).toEqual(['note', "This part can't move", false]);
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
});
