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
// several worked one at a time (not "together"): Play works the first, then each further one that has
// something more to show (see row-controls.ts). Stage 2 plays, besides, a function that needs first steps, held parts or the model
// lifted, and one whose controls are worked together. Stage 3 (ruled 2026-12-09) plays one that
// needs the air: Play works its valve to one end, waits for the air, then to the other (see
// startAir in interaction.ts). Functions with the same control and the same play share one row,
// named for all of them (the 8285's two functions on one valve lever), as one Play does them all;
// for now only among the air rows (the orchestrator rules on the stage 1 and 2 rows it would join).
// The functions Kinebrick can't work (for their result, a hold or the sweep's
// verdict) are kept apart, for the panel to list greyed with Warnings on. A function worked by its motor
// is shown by its Play, where the hand does not show it (see shown-by.ts).

import { byItsMotor, type MotorMark, shownBy } from './shown-by.ts';

// How far the check turns a control each way where nothing stops it, in radians (its REACH).
const REACH = 1.5;
const REACHED = REACH - 1e-6;

// How fast a row's Play turns its control, in turns a minute, from how fast the check found that the
// control moves each listed part (LDU a radian; `slides`: the slides alone). At one speed for all, a
// part geared far down took minutes to its end (the 42054's boom), and a listed part moved too
// slowly to be seen. The faster of two speeds: the slowest listed part at SLOW_GOES, though none slides
// faster than SLIDES_MOST; and the fastest at FAST_GOES. Never slower than the motor's usual speed, nor
// faster than PLAY_MOST. A part under PLAYS_LOOSE only shakes in its gears' play: it is left out.
const USUAL_RPM = 15; // DEFAULT_RPM in interaction.ts
const PLAY_MOST = 200;
const SLOW_GOES = 5; // LDU a second
const FAST_GOES = 20;
const SLIDES_MOST = 40;
const PLAYS_LOOSE = 0.02; // LDU a radian
export function playSpeed(rates: number[], slides: number[]): number {
  const seen = rates.filter((r) => r > PLAYS_LOOSE);
  if (!seen.length) return USUAL_RPM;
  const bySlowest = Math.min(SLOW_GOES / Math.min(...seen), SLIDES_MOST / Math.max(...slides));
  const byFastest = FAST_GOES / Math.max(...seen);
  const radians = Math.max(bySlowest, byFastest); // a second
  return Math.round(Math.min(PLAY_MOST, Math.max(USUAL_RPM, (radians * 60) / (2 * Math.PI))));
}

// How far a control may go one way and still be taken not to go that way, in radians (LDU for a slide), where it
// goes at least PLAY_SHARE times as far the other way: it is built at that end of its travel, and what is left is
// the play between its parts. The check finds an end to the least step (join 764), and the 42078's container doors,
// built shut, go 0.02 further in: worked that way too, a door stood there as the next row put its lock bar home, the
// bar then stood in the trailer, and no row could move. Of the 78 controls that had one way until then and lost it so,
// 73 go 0.01 to 0.03 the other way, some a ninth as far as their own; from 0.04 on, most went both ways before too.
const PLAY = 0.03;
const PLAY_SHARE = 4;

// How far the check turned a control each way, with such a way taken for none.
export function withoutPlay(turned: number[]): number[] {
  const most = Math.max(...turned.map(Math.abs));
  return turned.map((t) => (Math.abs(t) <= PLAY + 1e-9 && PLAY_SHARE * Math.abs(t) <= most ? 0 : t));
}

// One control of a row whose function lists several, worked one at a time.
export type RowControl = {
  part: number;
  ref: string; // as the list names it: "p342 3739"
  way?: number; // as PanelRow.way
  // How far the check turned it each way: the least (0 or less) and the most (0 or more), in radians, or
  // LDU for a slide.
  reach: [number, number];
  // The ways nothing stopped the check, which turned it only as far as it tries (the least, the most): Play
  // goes on that way until it stops (see row-controls.ts).
  open?: [boolean, boolean];
  pushed?: boolean; // as PanelRow.pushed
  endless?: boolean; // as PanelRow.endless
  rpm?: number; // as PanelRow.rpm
  held?: number[]; // the parts frozen while it is worked
  // What it is there to show, each with the part it is measured against: the listed parts the check's
  // record says it moves; where the function lists none, itself.
  shows: [number, number][];
};

export type PanelRow = {
  n: number; // its place in the set's list of functions, from 1
  name: string;
  does: string;
  control: number; // the part Play keeps moving
  // The way its joint turns first (1 or -1), where the check could turn it only that way from the
  // model as built (it is built at one end of its travel); else none (counter-clockwise as seen).
  way?: number;
  others: string[]; // the function's other controls, worked one at a time ("p342 3739"), for the tooltip
  // Where there are several, worked one at a time: all of them, the first (`control`) among them. Play works
  // each in turn that has something to show (see row-controls.ts).
  controls?: RowControl[];
  // The parts the list says move and stay, each with the part it is measured against (-1: the frame).
  // Where the function has several controls worked one at a time, the row plays the first, and
  // `moves` holds the parts that control moves, by the check's record (its movedBy): the 8012's
  // twelve leg joints are one function of twelve controls, each moving one joint, and its row, which
  // turns one, was held to all twelve (21 rows read "a listed part did not move" so on 21 December
  // 2026). And of those, only the parts that no other control moves faster (the record's rates): the
  // 42000's two pushrod rockers each move their own side's shock absorber at 108 LDU a radian and
  // the other side's at 15, which the row then moved 0.9 to 1.3 against the bar of 1. All the listed
  // parts where the record does not say, or says the first control moves none.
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
  // A free-wheels function's wheels, where it lists several (its controls, the first among them): Play
  // turns, with the first, each that the model's own motion does not roll (see the card's start in
  // main.ts): every one with the model lifted, else those off the ground.
  wheels?: number[];
  // Stage 3: the function needs the air; Play works its valve (see startAir in interaction.ts).
  air?: boolean;
  // The functions of its model with the same control and the same play, this one among them, by
  // their place in the list, where there are two or more (ruled 2026-12-10): each its own row with
  // its own name and record, sharing one play state on the card (Play on one shows them all
  // playing, Pause on one pauses all, and they count as one row playing).
  group?: number[];
  // The friction pins Play frees before the motor, as a press with Shift on its control frees them:
  // the check's `shiftPressed` (the function came out better so than as read). A control welded by
  // its pins into a body that turns as read is moved by that body's joint: the 42082's cab door
  // p3789, held to the superstructure by its links' pins, slewed the superstructure and never moved
  // against the cab. Named, not searched for: the search on a cold helper took the 42082 longer
  // than the panel test waits, and the door stood still in the first of its two runs.
  // Where the check pressed no Shift, the pins it freed for the function's drags (its record's
  // `freedFor`), as the sweep's drag asks for them: the 42004's backhoe boom pivots on the friction
  // pin p153, read rigid, so its crank, links and boom made a locked triangle, and Play turned the
  // knob in the loop's play only (p159 1.1 LDU, where the drag, its pin freed, moved it 20.5). Where
  // the check pressed Shift, its `shiftPressed` alone, as before: the function came out so.
  shift?: number[];
  // The check worked the control by a push, as the viewer's pointer would (its record's `pushed`):
  // Play keeps the push, and `way` gives only the push's direction, not a turn of the joint (ruled
  // 2026-12-10: the 8832's swing arm p58, pushed one way by the check, went 0 when its joint was turned).
  pushed?: boolean;
  // Its control is a paddle, by its check's record: the end of its pull stepped a wheel (see letGoPaddle in interaction.ts).
  paddle?: boolean;
  // The check's record gives no end for its control (each control of a `together` row): turned its
  // whole reach both ways, nothing stopped it (no limit, dead point or collision). A part kept
  // turning takes a frame in pieces only where it has an end to meet (see MOTOR_PIECE in
  // src/interaction.ts); a row with no record of its turn is taken as one that has.
  endless?: boolean;
  // How fast Play turns its control, in turns a minute, where that is not the usual speed (see
  // playSpeed). None for an air, spring or pushed row, whose control is not turned at the motor's
  // speed, nor for a control that is the only part its row lists or that the check brought to an end both ways.
  rpm?: number;
  // A spring row (the list's springBack; decision 755, stage 1): each control pushed until its shock
  // absorbers have gone half their travel or met their end, let go, and the springs bring it back,
  // then the next control, and round again (see startSpring in src/interaction.ts). It needs the
  // Springs option.
  spring?: boolean;
  // A hangs row (the list's `hangs`; decision 755, stage 2): its control is played as any other's, with
  // the hanging parts weighing. Play turns the Weight option on for it.
  hangs?: boolean;
  // Worked by its motor, and shown by Play but not by hand (see shown-by.ts): the card says so.
  byPlay?: true;
};
// `hand`: the function works, by hand, but does not play on the card yet (the orchestrator's ruling of
// 2026-12-12: every function of the list not skipped is on the card, one that does not play marked so).
export type PanelGrey = { n: number; name: string; does: string; why: string; hand?: boolean };
// `trial`: the functions the panel could play in this stage that its test hasn't found play (no
// record, or "does not play"), listed only for the test itself (option=paneltest).
// `hangs`: the parts of the model that hang by their weight, every function's `hangs` together,
// whether its row is listed or not (the Weight option: see hangingParts in src/main.ts).
// `drivePins`: the friction pins the check freed so that a valve's lever could drive a cylinder, by the
// cylinder's part, every function's together, listed or not (its record's `freedFor`; see DrivePins).
export type Panel = { set: string; rows: PanelRow[]; cannot: PanelGrey[]; trial: PanelRow[]; hangs?: number[]; drivePins?: Record<number, number[]> };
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
  springBack?: boolean;
  hangs?: string[];
  byMotor?: MotorMark; // see shown-by.ts
  model?: string;
  skip?: string;
};
type Checked = { result?: string; turned?: [number, number][]; stop?: (string | null)[][]; shiftPressed?: number[]; freedFor?: { pin: string; for: string }[]; pushed?: boolean[]; stepAsked?: [number, number][]; movedBy?: string[][]; rates?: Record<string, [number, number]>[]; collisionStops?: number[][] };
// `found`: what the check found of a held function (see scripts/holds.ts).
export type SetRecord = { curated: { model: string; functions: Fn[] }; generated?: { functions?: (Checked & { found?: Checked })[] } };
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
// held parts, the model lifted and controls worked together; stage 3 the air.
function laterStage(fn: Fn, controls: number[]): string | null {
  if (!controls.length || controls.some((c) => !(c >= 0))) return 'no control';
  return null;
}

// The parts a function holds still while its control `k` turns: a list, or by control (the
// 42000's two rear wheels, each held while the other turns).
function heldFor(fn: Fn, k = 0): number[] {
  if (!fn.held) return [];
  if (Array.isArray(fn.held)) return fn.held.map(partOf);
  const control = [fn.control ?? []].flat()[k];
  return (control !== undefined ? fn.held[control] ?? [] : []).map(partOf);
}

// The panels of a set's models, by model file (as data/sets has it: "models/956-Auto Chassis.mpd").
// A set with no function listed or greyed has no panel.
// `played`: the panel test's record (null: none), or 'all' to list every function the panel can play
// in this stage, as the test itself does, to make the record.
export function panelsOf(set: string, record: SetRecord, viewer: ViewerRecord, holds: Hold[], kinds: Kind[], played: PanelRecord | null | 'all'): Map<string, Panel> {
  const panels = new Map<string, Panel>();
  const stored = record.generated?.functions ?? [];
  // A function worked by its motor is played by the Play test held or not, by what the check found of it.
  const results: Checked[] = stored.map((r, i) => (byItsMotor(record.curated.functions[i]) && r?.found) || r);
  const verdicts = new Map((viewer?.functions ?? []).map((f) => [f.function, f.verdict]));
  // The rows of each model by their control and play, for the groups that share a play state.
  const groups = new Map<string, PanelRow[]>();
  record.curated.functions.forEach((fn, i) => {
    const n = i + 1;
    const model = fn.model ?? record.curated.model;
    if (!panels.has(model)) panels.set(model, { set, rows: [], cannot: [], trial: [] });
    const panel = panels.get(model)!;
    // What hangs by its weight in the model (decision 755, stage 2): every function's, listed on the card or not.
    if (fn.hangs?.length) panel.hangs = [...new Set([...(panel.hangs ?? []), ...fn.hangs.map(partOf)])];
    for (const f of results[i]?.freedFor ?? []) {
      if (!f.for.includes(', driven at ')) continue;
      const pins = ((panel.drivePins ??= {})[partOf(f.for)] ??= []);
      if (!pins.includes(partOf(f.pin))) pins.push(partOf(f.pin));
    }
    // An air row's name skips the pump, which only says where its air comes from (the 8049's two
    // functions on the trailer's pump were both "Pneumatic pump").
    const pumpless = fn.air ? fn.mechanisms.filter((k) => !k.startsWith('pneumatic-pump')) : fn.mechanisms;
    const name = functionName(pumpless.length ? { ...fn, mechanisms: pumpless } : fn, kinds);
    const result = stored[i]?.result;
    if (fn.skip) return; // not checked (an electrical function, a part left out): neither listed nor greyed
    const held = holds.some((h) => h.set === set && h.function === n);
    const verdict = verdicts.get(n);
    const why = result !== 'works' ? `the check finds it ${result === 'partly' ? 'works only partly' : result === 'no' ? "doesn't work" : 'not checked'}` : held ? 'held: the viewer does not show it yet' : !byItsMotor(fn) && !shownBy(fn, verdict, undefined) ? 'the viewer does not show it yet' : null;
    if (why) panel.cannot.push({ n, name, does: fn.does, why });
    // The Play test plays a motor's row though the card greys it: its Play is what shows it (see shown-by.ts).
    if (why && !(byItsMotor(fn) && results[i]?.result === 'works')) return;
    const controls = (Array.isArray(fn.control) ? fn.control : fn.control ? [fn.control] : []).map(partOf);
    // A function with no control has nothing for Play to work: no row, and it is not greyed either.
    // So a rigid row (a function whose mechanisms are all "rigid…", checked by pushing the parts it
    // says stay: see rigidRow in scripts/check-functions.ts) that works and is shown is not on the
    // card at all, and has no record in data/panel; one that doesn't work or isn't shown is greyed
    // with its reason, as any other function.
    if (laterStage(fn, controls)) return;
    const turnedOf = (k: number) => {
      const turned = results[i]?.turned?.[k];
      return turned && withoutPlay(turned);
    };
    const wayOf = (k: number) => {
      const [a, b] = turnedOf(k) ?? [0, 0];
      return Math.abs(a) < 0.01 && Math.abs(b) >= 0.01 ? Math.sign(b) : Math.abs(b) < 0.01 && Math.abs(a) >= 0.01 ? Math.sign(a) : 0;
    };
    const way = wayOf(0);
    const byFirst = !fn.together && controls.length > 1 ? (results[i]?.movedBy?.[0] ?? []) : [];
    // How fast a control moves a listed part, by the record: its slide in LDU a radian of the
    // control, or its turn as a point 20 LDU out goes, whichever is more.
    const rate = (k: number, m: string) => Math.max(...(results[i]?.rates?.[k]?.[m] ?? [0, 0]).map((r, turnOrSlide) => Math.abs(r) * (turnOrSlide === 0 ? 20 : 1)));
    const most = (m: string) => Math.max(...controls.map((_, k) => rate(k, m)));
    const listed = byFirst.length ? (fn.moves ?? []).filter((m) => byFirst.includes(m) && rate(0, m) >= most(m) * (1 - 1e-6)) : [];
    const row: PanelRow = { n, name, does: fn.does, control: controls[0], ...(way ? { way } : {}), others: Array.isArray(fn.control) ? fn.control.slice(1) : [], moves: (listed.length ? listed : (fn.moves ?? [])).map(measured), stays: (fn.stays ?? []).map(measured) };
    if (fn.first?.length) row.first = fn.first.map((f) => ({ control: partOf(f.control), ...(f.by !== undefined ? { by: f.by } : {}), ...(f.place !== undefined ? { place: partOf(f.place) } : {}), ...(f.slide ? { slide: true } : {}) }));
    const frozen = heldFor(fn);
    if (frozen.length) row.held = frozen;
    if (fn.lifted) row.lifted = true;
    if (results[i]?.shiftPressed?.length) row.shift = results[i].shiftPressed;
    else if (results[i]?.freedFor?.length) row.shift = [...new Set(results[i].freedFor!.map((f) => Number(/^p(\d+)/.exec(f.pin)?.[1])).filter((p) => Number.isInteger(p)))];
    // Pushed on the card where the check pushed it. (Until 27 December 2026 not where the control met a part at
    // once: then such pushes did not start. Now those rows play pushed, and the 42075 fn7 only pushed.) Not a
    // paddle: the click at the end of its pull is a turned joint's (see letGoPaddle in interaction.ts), and
    // pushed, the 42056's (fn3) shifted nothing.
    const isPushed = (k: number) => !!results[i]?.pushed?.[k] && !results[i].stepAsked;
    if (isPushed(0)) row.pushed = true;
    if (results[i]?.stepAsked) row.paddle = true;
    if (fn.together && controls.length > 1) {
      row.together = controls;
      row.others = [];
    } else if (controls.length > 1 && fn.mechanisms.some((m) => m.split(':')[0] === 'free-wheels')) {
      // A free-wheels function's wheels (Erik's reports of 2026-12-12: the 42044's front wheel, off the
      // ground, stood still while the jet rolled; lifted, the 42071 turned one wheel of four).
      row.wheels = controls;
      row.others = [];
    }
    if (fn.air) row.air = true;
    const turnedAll = (k: number) => (results[i]?.turned?.[k] ?? []).length === 2 && results[i]!.turned![k].every((t) => Math.abs(t) >= REACHED);
    // A `together` row's controls are turned as one, and the record holds what it holds for them.
    const working = row.together ? (results[i]?.turned ?? [[]]).map((_, k) => k) : [0];
    const isEndless = (k: number) => turnedAll(k) && !results[i]?.stop?.[k]?.some((halt) => halt) && !results[i]?.collisionStops?.some((stop) => stop[0] === k);
    if (working.every(isEndless)) row.endless = true;
    // How fast control `k` is played, from the parts it moves by the record.
    const pace = (k: number): { rpm?: number } => {
      if (fn.air || fn.springBack || isPushed(k)) return {};
      const parts = (fn.moves ?? []).filter((m) => partOf(m) !== controls[k] && results[i]?.rates?.[k]?.[m]);
      if (!parts.length) return {};
      const rates = parts.map((m) => rate(k, m));
      // A control the check brought to an end both ways goes from one to the other in 2 s as it is.
      const ends = results[i]?.stop?.[k] ?? [];
      // A differential shares a turn between its two sides as the holds have it, so its slower side says
      // nothing of a gearing (the 42129's other wheel turns 0.3 degrees a radian): the fastest alone.
      const fastest = fn.mechanisms.some((m) => m.startsWith('differential')) ? [Math.max(...rates)] : rates;
      const rpm = playSpeed(fastest, parts.map((m) => Math.abs(results[i]!.rates![k][m][1])));
      return rpm !== USUAL_RPM && !(ends[0] && ends[1]) ? { rpm } : {};
    };
    Object.assign(row, pace(0));
    if (Array.isArray(fn.control) && controls.length > 1 && !fn.together && !fn.air && !fn.springBack) {
      const refs = fn.control;
      row.controls = controls.map((part, k) => {
        const turned = turnedOf(k) ?? [-REACH, REACH];
        const moves = fn.moves?.length ? (results[i]?.movedBy?.[k] ?? fn.moves).map(measured) : [[part, -1] as [number, number]];
        const holds = heldFor(fn, k);
        const stopped = (way: number) => turned.some((t, w) => Math.sign(t) === way && results[i]?.stop?.[k]?.[w]) || (results[i]?.collisionStops ?? []).some((stop) => stop[0] === k && stop[1] === way);
        const open = [-1, 1].map((way) => turned.some((t) => t * way >= REACHED) && !stopped(way)) as [boolean, boolean];
        return { part, ref: refs[k], ...(wayOf(k) ? { way: wayOf(k) } : {}), reach: [Math.min(0, ...turned), Math.max(0, ...turned)], ...(open.some((o) => o) ? { open } : {}), ...(isPushed(k) ? { pushed: true } : {}), ...(isEndless(k) ? { endless: true } : {}), ...pace(k), ...(holds.length ? { held: holds } : {}), shows: moves };
      });
    }
    if (fn.springBack) {
      row.spring = true;
      delete row.endless;
    }
    if (fn.hangs?.length) row.hangs = true;
    const key = JSON.stringify([model, row.control, row.way, row.pushed, row.first, row.held, row.lifted, row.together, row.air, row.spring, row.controls?.map((c) => c.part), ...(row.hangs ? ['hangs'] : [])]);
    groups.set(key, [...(groups.get(key) ?? []), row]);
    if (played === 'all') return void panel.rows.push(row);
    if (why) return void panel.trial.push(row);
    const tried = played?.functions.find((f) => f.function === n);
    if (shownBy(fn, verdict, tried?.verdict) === 'by Play') row.byPlay = true;
    if (tried?.verdict === 'plays') return void panel.rows.push(row);
    panel.trial.push(row);
    const byHand = shownBy(fn, verdict, undefined) !== null;
    panel.cannot.push({ n, name, does: fn.does, why: `${byHand ? '' : 'it does not go by hand, and '}${tried ? `it does not play in the viewer yet: ${tried.reason ?? 'no reason given'}` : 'its Play is not tested yet'}`, ...(byHand ? { hand: true } : {}) });
  });
  for (const group of groups.values()) if (group.length > 1) for (const row of group) row.group = group.map((r) => r.n);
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
