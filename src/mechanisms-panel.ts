// The Mechanisms card (decisions 697 and 699): for a LEGO set's model, the mechanisms of its
// instructions that Kinebrick can work (see panel-rows.ts), each with a play button. Play keeps
// the mechanism's control moving as Ctrl-click does (the motor: to the end of its travel, back and
// on, or turning without end); pause stops it where it is. One plays at a time: the motor is one,
// so Play on another row, or a Ctrl-click, stops the first. Reset stops it. Clicking a name points
// the camera at the mechanism's parts. With Warnings on, the mechanisms Kinebrick can't work yet
// are listed greyed, without a button. Rows with the same control and play (PanelRow.group) share
// one play state: Play on one shows each of them listed as playing, Pause on one pauses all, and
// they are one row playing (ruled 2026-12-10).

import type { Panel, PanelRow } from './panel-rows.ts';

export type PanelHooks = {
  // Keep the row's control moving (the motor), after what its stage asks first (its first steps,
  // held parts, the model lifted; see PanelRow); a reason if it can't, or what it waits for, ending
  // in "…" (`tell` says later).
  start: (row: PanelRow, tell: (text: string) => void) => string | null;
  pause: (paused: boolean) => void;
  running: () => boolean;
  paused: () => boolean;
  motorPart: () => number;
  aim: (parts: number[]) => void;
  warnings: () => boolean;
};

const PLAY = '▶';
const PAUSE = '⏸';

// The rows the card lists with a play button: those the panel's test found play, and with `trial`
// (option=paneltest, for the test itself) every one it could play in this stage, in the list's order.
export const playable = (panel: Panel, trial: boolean) => (trial ? [...panel.rows, ...panel.trial].sort((a, b) => a.n - b.n) : panel.rows);

// Fills `element` with the panel's rows; returns what to call when the motor or Warnings change.
export function mechanismsPanel(element: HTMLElement, panel: Panel, hooks: PanelHooks, trial = false): () => void {
  const rows = playable(panel, trial);
  // Whether two rows share one play state (the same row, or one group).
  const same = (a: PanelRow, b: PanelRow) => a === b || (a.group?.includes(b.n) ?? false);
  // The row playing (and the part the motor keeps moving for it: a motor's output may be another
  // part than the control), or the row just asked to play, which starts once the motor runs.
  let playing: { row: PanelRow; part: number } | null = null;
  let asked: PanelRow | null = null;
  const buttons = new Map<PanelRow, HTMLButtonElement>();
  const notes = new Map<PanelRow, HTMLElement>();

  const list = document.createElement('ul');
  list.className = 'mechanisms';
  element.replaceChildren(list);

  const tell = (row: PanelRow, text: string) => {
    const note = notes.get(row)!;
    note.textContent = text;
    note.hidden = !text;
  };

  for (const row of rows) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'play';
    button.textContent = PLAY;
    button.title = button.ariaLabel = `Play: ${row.name}`;
    button.onclick = () => {
      for (const other of rows) tell(other, '');
      if (playing && same(playing.row, row)) {
        hooks.pause(!hooks.paused());
        return;
      }
      asked = row;
      const why = hooks.start(row, (text) => tell(row, text));
      if (!hooks.running()) {
        if (why) tell(row, why);
        // It can't move, unless it waits for something (friction pins being looked for, its first
        // steps): then it starts when that is done.
        if (!why?.endsWith('…')) asked = null;
      } else if (hooks.paused()) {
        hooks.pause(false);
      }
      update();
    };
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = row.name;
    name.title = row.others.length ? `${row.does}\n\nAlso worked by ${row.others.join(', ')}: ▶ works ${`p${row.control}`}.` : row.does;
    name.onclick = () => hooks.aim([row.control, ...row.moves.map(([part]) => part)]);
    const note = document.createElement('div');
    note.className = 'note';
    note.hidden = true;
    item.append(button, name, note);
    list.append(item);
    buttons.set(row, button);
    notes.set(row, note);
  }
  const greyed = panel.cannot.filter((grey) => !rows.some((row) => row.n === grey.n)).map((grey) => {
    const item = document.createElement('li');
    item.className = 'cannot';
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = grey.name;
    name.title = `${grey.does}\n\nNot yet: ${grey.why}.`;
    item.append(name);
    list.append(item);
    return item;
  });

  const update = () => {
    const running = hooks.running();
    if (asked && running) {
      playing = { row: asked, part: hooks.motorPart() };
      asked = null;
    }
    if (playing && (!running || hooks.motorPart() !== playing.part)) playing = null;
    for (const [row, button] of buttons) {
      const shared = !!playing && same(playing.row, row);
      const on = shared && !hooks.paused();
      button.textContent = on ? PAUSE : PLAY;
      button.classList.toggle('on', shared);
      button.title = button.ariaLabel = `${on ? 'Pause' : 'Play'}: ${row.name}`;
    }
    const warn = hooks.warnings();
    for (const item of greyed) item.hidden = !warn;
  };
  update();
  return update;
}
