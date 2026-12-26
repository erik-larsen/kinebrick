// The Mechanisms card (decisions 697 and 699): for a LEGO set's model, the mechanisms of its
// instructions that Kinebrick can work (see panel-rows.ts), each with a play button. Play keeps
// the mechanism's control moving as Ctrl-click does (the motor: to the end of its travel, back and
// on, or turning without end); pause stops it where it is. One plays at a time: the motor is one,
// so Play on another row, or a Ctrl-click, stops the first. Reset stops it. Clicking a name points
// the camera at the mechanism's parts. The mechanisms the card can't play yet are listed greyed,
// their button off, marked "by hand" where the function works by hand, "not yet" where it doesn't. Rows with the same control and play (PanelRow.group) share
// one play state: Play on one shows each of them listed as playing, Pause on one pauses all, and
// they are one row playing (ruled 2026-12-10).

import type { Panel, PanelRow } from './panel-rows.ts';

export type PanelHooks = {
  // Keep the row's control moving (the motor), after what its stage asks first (its first steps,
  // held parts, the model lifted; see PanelRow); a reason if it can't, or what it waits for, ending
  // in "…" (`tell` says later; `progress`: how the row gets on, not why it can't). A row of several
  // controls goes on from one to the next by itself (see PanelRow.controls): `next` is called as it
  // does, with the row's note, and whether it still goes on. `tip`: the note's tooltip, a part's number,
  // shown with Tech Hints on only (see techHints).
  start: (row: PanelRow, tell: (text: string, progress?: boolean, tip?: string) => void, next: (text: string, on: boolean, tip?: string) => void) => string | null;
  pause: (paused: boolean) => void;
  // Ends the motor at once and for good, playing or paused (another row's Play, see below).
  stop: () => void;
  running: () => boolean;
  // Why the motor stopped by itself; null while it runs, or where it was stopped by hand.
  ended: () => string | null;
  paused: () => boolean;
  motorPart: () => number;
  aim: (parts: number[]) => void;
  // The row the pointer is on, or null as it leaves the row or plays it (the Play Hints option);
  // and the row now playing, or null.
  hover: (row: PanelRow | null) => void;
  playing: (row: PanelRow | null) => void;
  warnings: () => boolean;
  techHints: () => boolean;
};

// What a row's note is found by where it is a message: why the row can't play, or why it stopped. How the
// row gets on (which of its controls plays, what it waits for) is marked `progress` and is none.
export const MESSAGE = '.note:not(.progress)';

const PLAY = '▶';
const PAUSE = '⏸';

// The rows the card lists with a play button: those the panel's test found play, and with `trial`
// (option=paneltest, for the test itself) every one it could play in this stage, in the list's order.
export const playable = (panel: Panel, trial: boolean) => (trial ? [...panel.rows, ...panel.trial].sort((a, b) => a.n - b.n) : panel.rows);

// What the card says of a row: its name, and its sentence (the name's tooltip there), with Tech Hints on
// followed by the parts that work it, by number. The label at the pointer shows the same (Play Hints; Erik's
// words of 25 December 2026: "exact same text in card and at cursor"), so both take it from here.
export type RowText = { name: string; does: string };
export const rowText = (row: PanelRow, techHints: boolean): RowText => ({
  name: row.name,
  does: techHints && row.others.length ? `${row.does}\n\nWorked by p${row.control} or ${row.others.join(', ')}: ▶ works each in turn that has something more to show.` : row.does,
});

// Fills `element` with the panel's rows; returns what to call when the motor, Warnings or Tech Hints change.
export function mechanismsPanel(element: HTMLElement, panel: Panel, hooks: PanelHooks, trial = false): (reset?: boolean) => void {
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

  const tips = new Map<PanelRow, string>(); // the notes' tooltips
  const names = new Map<PanelRow, HTMLElement>();
  const tell = (row: PanelRow, text: string, progress = text.endsWith('…'), tip = '') => {
    const note = notes.get(row)!;
    tips.set(row, tip);
    note.title = hooks.techHints() ? tip : '';
    note.className = progress ? 'note progress' : 'note';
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
      hooks.hover(null);
      const pausing = playing !== null && same(playing.row, row);
      // A row of several controls, paused or set going again, keeps its note: which of them plays.
      for (const other of rows) if (!pausing || other !== row || !row.controls) tell(other, '');
      if (pausing) {
        hooks.pause(!hooks.paused());
        return;
      }
      // Another row's motor, playing or paused, ends at once and for good: nothing of it may turn
      // once this row is asked for, while this one waits for its first steps, a shift, friction pins
      // or the mechanism read afresh (Erik's report of 2026-12-12: the 42029's bonnet, paused, went on
      // when the bed was played, and the bed did not rise).
      if (hooks.running() || asked) hooks.stop();
      asked = row;
      const next = (text: string, on: boolean, tip?: string) => {
        playing = null;
        asked = on ? row : null;
        tell(row, text, on, tip);
        // While the control before still runs, the next one's start updates the card.
        if (!hooks.running()) update();
      };
      const why = hooks.start(
        row,
        (text, progress, tip) => {
          tell(row, text, progress, tip);
          // A wait that ends in a message and in no motor: the row does not start, and is marked no longer.
          if (note.textContent && note.className === 'note' && asked === row && !hooks.running()) {
            asked = null;
            update();
          }
        },
        next,
      );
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
    name.textContent = rowText(row, hooks.techHints()).name;
    name.onclick = () => hooks.aim([row.control, ...row.moves.map(([part]) => part)]);
    const note = document.createElement('div');
    note.className = 'note';
    note.hidden = true;
    // A mouse's or pen's pointer only: a finger doesn't hover.
    item.onpointerenter = (e) => e.pointerType !== 'touch' && hooks.hover(row);
    item.onpointerleave = () => hooks.hover(null);
    item.append(button, name, note);
    list.append(item);
    buttons.set(row, button);
    notes.set(row, note);
    names.set(row, name);
  }
  const greyed = panel.cannot.filter((grey) => !rows.some((row) => row.n === grey.n)).map((grey) => {
    const item = document.createElement('li');
    item.className = 'cannot';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'play';
    button.textContent = PLAY;
    button.disabled = true;
    button.title = button.ariaLabel = grey.hand ? `Worked by hand only: ${grey.name}` : `Not yet: ${grey.name}`;
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = grey.name;
    name.title = `${grey.does}\n\nNot yet: ${grey.why}.`;
    const mark = document.createElement('span');
    mark.className = 'mark';
    mark.textContent = grey.hand ? 'by hand' : 'not yet';
    item.append(button, name, mark);
    list.append(item);
    return item;
  });

  // `reset`: Reset was pressed. A row asked for that still waits (its first steps, friction pins) does not
  // start then, so it is marked no longer; it had kept its note, "Doing its first steps…", for good. And no
  // row's note says any longer why it stopped: the 8258's boom, back up as loaded, still read "it's jammed".
  const update = (reset = false) => {
    if (reset) {
      asked = null;
      for (const row of rows) tell(row, '');
    }
    const running = hooks.running();
    if (asked && running) {
      playing = { row: asked, part: hooks.motorPart() };
      asked = null;
    }
    if (playing && (!running || hooks.motorPart() !== playing.part)) {
      // A row that ends by itself says why.
      const why = running ? null : hooks.ended();
      if (why) tell(playing.row, why);
      playing = null;
    }
    hooks.playing(playing?.row ?? null);
    for (const [row, button] of buttons) {
      // A row asked for and still waiting (its first steps, the mechanism read afresh) is marked too.
      const shared = playing ? same(playing.row, row) : !!asked && same(asked, row);
      const on = shared && !hooks.paused();
      button.textContent = on ? PAUSE : PLAY;
      button.classList.toggle('on', shared);
      button.title = button.ariaLabel = `${on ? 'Pause' : 'Play'}: ${row.name}`;
    }
    for (const [row, name] of names) name.title = rowText(row, hooks.techHints()).does;
    for (const [row, note] of notes) note.title = hooks.techHints() ? (tips.get(row) ?? '') : '';
    // Every function the card can't play is listed, marked (the orchestrator's ruling of 2026-12-12).
    for (const item of greyed) item.hidden = false;
  };
  update();
  return update;
}
