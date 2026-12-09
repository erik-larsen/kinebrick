// The rows of the Mechanisms panel (decisions 697 and 699): for a LEGO set's model, the functions
// of its instructions that Kinebrick can work, each with a short name, what it does, and the part
// that works it. Made from the set's record (data/sets/<set>.json), its viewer sweep's record
// (data/viewer/<set>.json), the holds (data/holds.json) and the kinds of mechanism
// (data/mechanisms.json), when the site is built or served (see vite.config.ts), so the page never
// loads the whole record.
//
// A function is listed when its check found it works, it is not held, and the viewer's sweep shows
// it, and when the panel can play it yet. Stage 1 plays a function worked by one control, or by
// several worked one at a time (not "together"): Play works the first, the others named in its
// tooltip. A function that needs first steps, a held part, the model lifted, or the air is left out
// until its stage. The functions Kinebrick can't work (for their result, a hold or the sweep's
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
};
export type PanelGrey = { n: number; name: string; does: string; why: string };
export type Panel = { set: string; rows: PanelRow[]; cannot: PanelGrey[] };

type Fn = {
  does: string;
  mechanisms: string[];
  name?: string;
  control?: string | string[];
  moves?: string[];
  stays?: string[];
  first?: unknown[];
  held?: unknown;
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

// Why the panel can't play a function yet in this stage (null: it can).
function laterStage(fn: Fn, controls: number[]): string | null {
  if (!controls.length || controls.some((c) => !(c >= 0))) return 'no control';
  if (fn.first?.length) return 'first steps';
  if (fn.held) return 'held parts';
  if (fn.lifted) return 'lifted';
  if (fn.air) return 'air';
  if (fn.together && controls.length > 1) return 'together';
  return null;
}

// The panels of a set's models, by model file (as data/sets has it: "models/956-Auto Chassis.mpd").
// A set with no function listed or greyed has no panel.
export function panelsOf(set: string, record: SetRecord, viewer: ViewerRecord, holds: Hold[], kinds: Kind[]): Map<string, Panel> {
  const panels = new Map<string, Panel>();
  const results = record.generated?.functions ?? [];
  const verdicts = new Map((viewer?.functions ?? []).map((f) => [f.function, f.verdict]));
  record.curated.functions.forEach((fn, i) => {
    const n = i + 1;
    const model = fn.model ?? record.curated.model;
    if (!panels.has(model)) panels.set(model, { set, rows: [], cannot: [] });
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
    if (laterStage(fn, controls)) return;
    const [a, b] = results[i]?.turned?.[0] ?? [0, 0];
    const way = Math.abs(a) < 0.01 && Math.abs(b) >= 0.01 ? Math.sign(b) : Math.abs(b) < 0.01 && Math.abs(a) >= 0.01 ? Math.sign(a) : 0;
    panel.rows.push({ n, name, does: fn.does, control: controls[0], ...(way ? { way } : {}), others: Array.isArray(fn.control) ? fn.control.slice(1) : [], moves: (fn.moves ?? []).map(measured), stays: (fn.stays ?? []).map(measured) });
  });
  return panels;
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
