// The rows of the Mechanisms panel (decisions 697 and 699): for a LEGO set's model, the functions
// of its instructions that Kinebrick can work, each with a short name, what it does, and the part
// that works it. Made from the set's record (data/sets/<set>.json), its viewer sweep's record
// (data/viewer/<set>.json), the holds (data/holds.json) and the kinds of mechanism
// (data/mechanisms.json), when the site is built or served (see vite.config.ts), so the page never
// loads the whole record.
//
// A function is listed when its check found it works, it is not held, the viewer's sweep shows it,
// the panel can play it yet, and the panel's own test (scripts/drags/panel.ts, its record in
// data/panel/<set>.json) found that it plays, twice in a row (decision 704); with no record, it is
// not listed. One the test found does not play is kept apart with the reason, as are those the
// check or the sweep can't work. Stage 1 plays a function worked by one control, or by
// several worked one at a time (not "together"): Play works the first, the others named in its
// tooltip. Stage 2 plays, besides, a function that needs first steps, held parts or the model
// lifted, and one whose controls are worked together; one that needs the air is left out until
// stage 3. The functions Kinebrick can't work (for their result, a hold or the sweep's
// verdict) are kept apart, for the panel to list greyed with Warnings on.

export type PanelRow = {
  n: number; // its place in the set's list of functions, from 1
  name: string;
  does: string;
  control: number; // the part Play keeps moving
  // The way its joint turns first (1 or -1), where the check could turn it only that way from the
  // model as built (it is built at one end of its travel); else none (counter-clockwise as seen).
  way?: number;
  others: string[]; // the function's other controls, worked one at a time ("p342 3739"), for the tooltip
  // The parts the list says move and stay, each with the part it is measured against (-1: the frame).
  moves: [number, number][];
  stays: [number, number][];
  // Stage 2 (decision 699): what Play does before the motor, each as the check and the sweep do it,
  // and left so until Reset. Its first steps, in order (a part slid along its axle, a ring set by
  // `by` or to its place against a part, or a joint turned `by`); the parts frozen as Alt-click
  // freezes them; the model lifted off the ground; the controls worked together, all kept turning
  // at once (the first is `control`).
  first?: { control: number; by?: number; place?: number; slide?: boolean }[];
  held?: number[];
  lifted?: boolean;
  together?: number[];
};
export type PanelGrey = { n: number; name: string; does: string; why: string };
// `trial`: the functions the panel could play in this stage that its test hasn't found play (no
// record, or "does not play"), listed only for the test itself (option=paneltest).
export type Panel = { set: string; rows: PanelRow[]; cannot: PanelGrey[]; trial: PanelRow[] };
// The panel test's record of a set (data/panel/<set>.json), written by scripts/drags/panel.ts only.
export type PanelRecord = { set: string; commit: string; date: string; mode: string; functions: { function: number; model: string; verdict: 'plays' | 'does not play'; reason?: string; freezeMs?: number; load?: number; runs: unknown[] }[] };

type Fn = {
  does: string;
  mechanisms: string[];
  name?: string;
  control?: string | string[];
  moves?: string[];
  stays?: string[];
  first?: { control: string; by?: number; place?: string; slide?: boolean }[];
  held?: string[] | Record<string, string[]>;
  lifted?: boolean;
  air?: string;
  together?: boolean;
  model?: string;
  skip?: string;
};
export type SetRecord = { curated: { model: string; functions: Fn[] }; generated?: { functions?: { result?: string; turned?: [number, number][] }[] } };
export type ViewerRecord = { functions: { function: number; verdict?: string }[] } | null;
export type Hold = { set: string; function: number };
export type Kind = { kind: string; name: string };

// Kinds that only say how a function is driven: skipped for its name when it has another kind.
const DRIVE_ONLY = new Set(['electric-motor', 'remote-control', 'function-selector']);

// The part a reference names: "p354 3736" is part 354.
export const partOf = (ref: string) => Number(/^p(\d+)\b/.exec(ref.trim())?.[1] ?? NaN);
// A listed part and what it is measured against: "p143 3031 against p148 3031" is [143, 148].
export const measured = (ref: string): [number, number] => [partOf(ref), Number(/ against p(\d+)\b/.exec(ref)?.[1] ?? -1)];

// A function's short name: a curated "name"; else its first kind's name, skipping the kinds that
// only say how it is driven where it has another, with the kind's detail after a colon
// ("turntable: superstructure" gives "Turntable: superstructure").
export function functionName(fn: Fn, kinds: Kind[]): string {
  if (fn.name) return fn.name;
  const entries = fn.mechanisms.map((m) => {
    const colon = m.indexOf(':');
    return colon < 0 ? { kind: m.trim(), detail: '' } : { kind: m.slice(0, colon).trim(), detail: m.slice(colon + 1).trim() };
  });
  const chosen = entries.find((e) => !DRIVE_ONLY.has(e.kind)) ?? entries[0];
  if (!chosen) return fn.does.split(/[:,.]/)[0];
  const kindName = kinds.find((k) => k.kind === chosen.kind)?.name ?? chosen.kind.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
  return chosen.detail ? `${kindName}: ${chosen.detail}` : kindName;
}

// Why the panel can't play a function yet in this stage (null: it can). Stage 2 plays first steps,
// held parts, the model lifted and controls worked together; the air waits for stage 3.
function laterStage(fn: Fn, controls: number[]): string | null {
  if (!controls.length || controls.some((c) => !(c >= 0))) return 'no control';
  if (fn.air) return 'air';
  return null;
}

// The parts a function holds still while its first control turns: a list, or by control (the
// 42000's two rear wheels, each held while the other turns).
function heldFor(fn: Fn): number[] {
  if (!fn.held) return [];
  if (Array.isArray(fn.held)) return fn.held.map(partOf);
  const first = [fn.control ?? []].flat()[0];
  return (first !== undefined ? fn.held[first] ?? [] : []).map(partOf);
}

// The panels of a set's models, by model file (as data/sets has it: "models/956-Auto Chassis.mpd").
// A set with no function listed or greyed has no panel.
// `played`: the panel test's record (null: none), or 'all' to list every function the panel can play
// in this stage, as the test itself does, to make the record.
export function panelsOf(set: string, record: SetRecord, viewer: ViewerRecord, holds: Hold[], kinds: Kind[], played: PanelRecord | null | 'all'): Map<string, Panel> {
  const panels = new Map<string, Panel>();
  const results = record.generated?.functions ?? [];
  const verdicts = new Map((viewer?.functions ?? []).map((f) => [f.function, f.verdict]));
  record.curated.functions.forEach((fn, i) => {
    const n = i + 1;
    const model = fn.model ?? record.curated.model;
    if (!panels.has(model)) panels.set(model, { set, rows: [], cannot: [], trial: [] });
    const panel = panels.get(model)!;
    const name = functionName(fn, kinds);
    const result = results[i]?.result;
    if (fn.skip) return; // not checked (an electrical function, a part left out): neither listed nor greyed
    const held = holds.some((h) => h.set === set && h.function === n);
    const verdict = verdicts.get(n);
    const why = result !== 'works' ? `the check finds it ${result === 'partly' ? 'works only partly' : result === 'no' ? "doesn't work" : 'not checked'}` : held ? 'held: the viewer does not show it yet' : verdict !== 'shown' ? 'the viewer does not show it yet' : null;
    if (why) {
      panel.cannot.push({ n, name, does: fn.does, why });
      return;
    }
    const controls = (Array.isArray(fn.control) ? fn.control : fn.control ? [fn.control] : []).map(partOf);
    // A function with no control has nothing for Play to work: no row, and it is not greyed either.
    // So a rigid row (a function whose mechanisms are all "rigid…", checked by pushing the parts it
    // says stay: see rigidRow in scripts/check-functions.ts) that works and is shown is not on the
    // card at all, and has no record in data/panel; one that doesn't work or isn't shown is greyed
    // with its reason, as any other function.
    if (laterStage(fn, controls)) return;
    const [a, b] = results[i]?.turned?.[0] ?? [0, 0];
    const way = Math.abs(a) < 0.01 && Math.abs(b) >= 0.01 ? Math.sign(b) : Math.abs(b) < 0.01 && Math.abs(a) >= 0.01 ? Math.sign(a) : 0;
    const row: PanelRow = { n, name, does: fn.does, control: controls[0], ...(way ? { way } : {}), others: Array.isArray(fn.control) ? fn.control.slice(1) : [], moves: (fn.moves ?? []).map(measured), stays: (fn.stays ?? []).map(measured) };
    if (fn.first?.length) row.first = fn.first.map((f) => ({ control: partOf(f.control), ...(f.by !== undefined ? { by: f.by } : {}), ...(f.place !== undefined ? { place: partOf(f.place) } : {}), ...(f.slide ? { slide: true } : {}) }));
    const frozen = heldFor(fn);
    if (frozen.length) row.held = frozen;
    if (fn.lifted) row.lifted = true;
    if (fn.together && controls.length > 1) {
      row.together = controls;
      row.others = [];
    }
    if (played === 'all') return void panel.rows.push(row);
    const tried = played?.functions.find((f) => f.function === n);
    if (tried?.verdict === 'plays') return void panel.rows.push(row);
    panel.trial.push(row);
    if (tried) panel.cannot.push({ n, name, does: fn.does, why: `it does not play in the viewer yet: ${tried.reason ?? 'no reason given'}` });
  });
  return panels;
}

// A train layout's panel (the Run row, ruled 2026-12-10): from its own record (data/trains/<set>.json),
// whose run function scripts/train-layouts.ts writes with the wheel the lap check turns and the way
// that runs the train forward, its motor car in front. Play keeps that wheel turning as Ctrl-click
// does; the rods and wheels that turn with the train are part of the run, no rows of their own. A
// run is listed when its check found it works, it is not held, and the panel's test for trains
// (scripts/train-fps.ts, its record in data/panel/trains/<set>.json) found it plays; one that
// doesn't work, or is held, is greyed with the reason. Switches, the monorail's stop, doors,
// couplings and hooks are left out for now.
export type TrainRecord = { curated: { model: string; functions: { kind: string; does: string; control?: string; way?: number; push?: boolean }[] }; generated?: { functions?: { result?: string }[] } };
export function trainPanel(set: string, record: TrainRecord, holds: Hold[], played: PanelRecord | null | 'all'): Panel {
  const panel: Panel = { set, rows: [], cannot: [], trial: [] };
  const results = record.generated?.functions ?? [];
  record.curated.functions.forEach((fn, i) => {
    const n = i + 1;
    if (fn.kind !== 'run' || !fn.control) return;
    const name = 'Run';
    const result = results[i]?.result;
    const held = holds.some((h) => h.set === set && h.function === n);
    const why = result !== 'works' ? `the check finds it ${result === 'partly' ? 'works only partly' : result === 'no' ? "doesn't work" : 'not checked'}` : held ? 'held: the viewer does not show it yet' : null;
    if (why) return void panel.cannot.push({ n, name, does: fn.does, why });
    const row: PanelRow = { n, name, does: fn.does, control: partOf(fn.control), way: fn.way ?? 1, others: [], moves: [], stays: [] };
    if (played === 'all') return void panel.rows.push(row);
    const tried = played?.functions.find((f) => f.function === n);
    if (tried?.verdict === 'plays') return void panel.rows.push(row);
    panel.trial.push(row);
    if (tried) panel.cannot.push({ n, name, does: fn.does, why: `it does not play in the viewer yet: ${tried.reason ?? 'no reason given'}` });
  });
  return panel;
}

// A model's name as the kept files have it (see keptFileName in collisions.ts, kept the same).
export const panelName = (model: string) =>
  model
    .replace(/^.*[\\/]/, '')
    .replace(/\.(ldr|mpd|io)$/i, '')
    .replace(/[^A-Za-z0-9 ._()-]/g, '_');

// Why each listed-but-not-yet-playable function waits, for the counts in a report.
export function stageOf(fn: Fn): string | null {
  const controls = (Array.isArray(fn.control) ? fn.control : fn.control ? [fn.control] : []).map(partOf);
  return laterStage(fn, controls);
}
