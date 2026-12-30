// How the card's switching test (switch.ts) measures where parts are. Apart from it so that tests can load this
// without a page: placesOf and carrierOf give the text of an expression, which the test has the page work out.
import type { PanelRow } from '../../src/panel-rows.ts';

// Where parts are as the frame sees them, and how far one moved between two readings (as menu.ts counts it).
// Where the part is, not its body's pose: where gears come into mesh the viewer reads the mechanism afresh
// from where it stands (readWhereItIs in main.ts), and every body's pose then starts again from there. By
// the pose, the 952's steering seemed to go back as its harrow was lowered onto its power take-off.
// Each part with the part it is measured against (-1: the frame), as a row's list has them.
export type Seen = [number, number];
export const placesOf = (parts: Seen[]) => `(() => { const k = window.kinebrick; const at = k.matrices(); return ${JSON.stringify(parts)}.map(([p, against]) => (against < 0 ? k.kin.poses[0] : at[against]).clone().invert().multiply(at[p]).elements.slice()); })()`;
export const moved = (a: number[], b: number[]) => Math.max(...a.map((x, k) => Math.abs(x - b[k]) * (k >= 12 ? 1 : 20)));

// The part that `row`'s motor moves (a control of the row, or a part it lists to move) and that carries `part`, the
// nearest first; -1 (the frame) where there is none.
// Play on another row leaves it where the motor brought it (see row-settings.ts), so a control of the row's first
// steps that hangs on it is back at its place once it is back on that part, not on the frame: the 42031's knob p139
// sits on the boom that its row slews, and stood 133 LDU off at gate 762 with its joint back at 0.
export const carrierOf = (row: Pick<PanelRow, 'control' | 'controls' | 'moves' | 'first'>, part: number) => {
  const own = [row.control, ...(row.controls ?? []).map((c) => c.part), ...row.moves.map(([p]) => p)].filter((p) => !(row.first ?? []).some((f) => f.control === p));
  return `(() => { const { kin, mech } = window.kinebrick; for (let l = kin.parentLink(mech.bodyOf[${part}]); l; l = kin.parentLink(l.parent)) { const p = ${JSON.stringify(own)}.find((q) => mech.bodyOf[q] === l.parent); if (p !== undefined) return p; } return -1; })()`;
};

// How far a control is from its place as loaded: the least of its ways from its place on the frame and on what carries
// it (its poses then and now, one against each). Either will do: a control held by the frame and by a part that moved
// may be reached through that part (see Kinematics.parentLink), and has then not left its place on the frame.
export const offPlace = (loaded: number[][], now: number[][]) => Math.min(...loaded.map((pose, k) => moved(pose, now[k])));
