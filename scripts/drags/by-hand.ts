// The sweep's judgement of a function by the hand (part B), where the viewer's turn (part A) can't
// judge it. From the figures of a sweep's record alone, so that stored records can be judged again
// (sweep.ts --judge).

export const MOVED = 1; // LDU or degrees, as the check's MOVED
// Two rules of the sweep's judgement (ordered on 2026-11-25), each named in the record where it decided:
// - RATE_RULE: where the check's rate for a listed part predicts less than MOVED degrees for the
//   turn made (a slow gearing, as the 42054's function 3 at 0.008), the part counts as moved when it
//   turned at least half of that prediction. In A, and by hand too (24 December 2026: the 42055's
//   function 3, whose part turned 0.99 degrees by hand).
// - TENTH_RULE, by hand: a part listed to stay counts as moved by hand only if it moved at least a
//   tenth as far as the least-moved listed part (each part's motion its larger figure, LDU or degrees).
// - OTHER_WAY, by hand (27 December 2026): one hand on one part may work two functions, one for each way it
//   goes (the 8855's stick: elevators fore and aft, ailerons sideways), and a hand a little aslant works both
//   a little. A function so marked in its list (`otherWay`, signed) names the other one; a part listed to stay is
//   then pardoned where the other lists it to move, and only while it goes less far than the function's own parts.
export const OTHER_WAY = 'other way: a part listed to stay that the same hand moves the other way';
export const RATE_RULE = 'rate: under 1 degree predicted by the check\'s rate, half of it counts as moved';
export const TENTH_RULE = 'tenth: a part listed to stay counts as moved by hand only at a tenth of the least-moved listed part';

// A travel so short that the booklet's picture is asked (decision 252): each way by the viewer's turn, in radians, or
// at most by the hand. A control that the hand turned by under MOVED slid, and is judged by its slide, in LDU: 20 is
// one stud (the orchestrator's ruling of 29 December 2026, decision 424). Judged by its degrees, the 42069's tray,
// drawn 144 LDU out of the car, had gone 0.
export const SHORT = 0.2;
export const SHORT_SLIDE = 20;
export function handTravel([ldu, degrees]: [number, number]): { short: boolean; went: string; limit: string } {
  if (degrees < MOVED) return { short: ldu <= SHORT_SLIDE, went: `${ldu} LDU`, limit: `${SHORT_SLIDE} LDU` };
  return { short: degrees <= (SHORT * 180) / Math.PI, went: `${degrees} degrees`, limit: `${SHORT} rad` };
}

const BY_HAND = "judged by hand: the viewer's turn does not turn this control";
const NONE_BY_HAND = 'B: no listed part moved by hand';

type Figures = [number, number]; // how far a part went: LDU, degrees
type Rates = Record<string, Figures>[] | undefined; // the check's, for each control (see check-functions.ts)

const size = (x: Figures | undefined) => Math.max(x?.[0] ?? 0, x?.[1] ?? 0);

// RATE_RULE: why a part that turned `degrees` counts as moved though that is under MOVED, its control
// having turned `control` degrees; null if it doesn't.
export function slowlyMoved(ref: string, rate: Figures | undefined, control: number, degrees: number): string | null {
  const predicted = rate ? Math.abs(rate[0]) * Math.abs(control) : 0;
  if (!(predicted > 0) || predicted >= MOVED || degrees < predicted / 2) return null;
  return `${RATE_RULE}: ${ref} turned ${degrees} degrees, ${Number(predicted.toFixed(2))} predicted (rate ${rate![0]}, turn ${Number(((Math.abs(control) * Math.PI) / 180).toFixed(2))})`;
}

// A control the viewer's turn does not turn (decision 329, and the orchestrator's of 2026-11-25):
// turnPart turns only a part that turns like a knob, so a lid, a lever, a backrest or a crank goes 0
// each way in A with no collision stopping it, though the hand (B) moves it. Each control is judged by
// itself (24 December 2026): by the turn where the turn takes it, else by the hand. Until then the
// hand judged only where the turn took none of them, so the 42077's function 4, two of whose four
// controls the turn takes, was not shown though a hand moves every part it lists. The function is
// shown if the listed parts were each moved so, and none listed to stay; the record says so. Where the
// turn takes every control, A judges, as before. Records swept before B measured the parts listed to
// stay (staysMoved) can't be judged so where the list has stays: they keep their verdict and say why
// (byHandOpen), for a new sweep.
// A motor that the last guard cut off shows nothing by what it moved (motorGuard, see motor-run.ts).
// `functions`: the set's list, for the function that `otherWay` names.
export function judgedByHand(fn: any, given: Record<string, any>, rates: Rates, functions: any[] = []): Record<string, any> {
  const refs = (list: string[] | undefined): string[] => list ?? [];
  const controls: string[] = [fn.control ?? []].flat();
  const [moves, stays] = [refs(fn.moves), refs(fn.stays)];
  if (given.verdict !== 'not shown' || !Array.isArray(given.A) || !Array.isArray(given.B) || fn.together) return given;
  // A first step stopped short: whatever the hand moves after it, the model was not set up as the function asks.
  if (given.firstShort) return given;
  const Bs = controls.map((ref) => (given.B as any[]).find((b) => b.control === ref && b.seen && !b.motorGuard));
  // The listed parts the hand moved on control k, with RATE_RULE: only where the hand turned the control
  // itself by MOVED degrees, or every part of a control that sticks at once would pass for a slow one (the 8855's stick,
  // which went 0.3 degrees).
  const slow: string[] = [];
  const byHand = (k: number): string[] =>
    moves.filter((m) => {
      if ((Bs[k]?.moved ?? []).includes(m)) return true;
      if (!(Bs[k]?.controlWent?.[1] >= MOVED)) return false;
      const why = slowlyMoved(m, rates?.[k]?.[m], Bs[k]?.controlWent?.[1] ?? 0, Bs[k]?.went?.[m]?.[1] ?? 0);
      if (why) slow.push(why);
      return why !== null;
    });
  let line = given;
  const words = (l: Record<string, any>) => String(l.why ?? '').split('; ').filter(Boolean);
  // B asks that the hand move some listed part: a slow one counts.
  if (words(line).includes(NONE_BY_HAND) && controls.some((_, k) => byHand(k).length)) {
    const why = words(line).filter((w) => w !== NONE_BY_HAND);
    const { why: _, ...rest } = line;
    const fails = why.some((w) => w.startsWith('A: ') || w.startsWith('B: '));
    line = { ...rest, verdict: fails ? 'not shown' : 'shown', ...(why.length ? { why: why.join('; ') } : {}), decidedBy: [...new Set([...(line.decidedBy ?? []), ...slow])] };
    if (!fails) return line;
  }
  const As = controls.map((ref) => (line.A as any[]).filter((a) => a.control === ref));
  const handOnly = controls.map((_, k) => {
    const c = Bs[k]?.controlWent ?? [0, 0];
    return As[k].length > 0 && As[k].every((a) => Math.abs(a.went) < 0.01 && !a.stops.length) && (c[0] >= MOVED || c[1] >= MOVED);
  });
  const turned = controls.map((_, k) => As[k].some((a) => Math.abs(a.went) >= 0.01));
  if (!handOnly.some(Boolean) || !controls.every((_, k) => handOnly[k] || turned[k])) return line;
  const hands = Bs.filter((_, k) => handOnly[k]);
  const turns = As.filter((_, k) => !handOnly[k]).flat();
  const how = turns.length ? `judged by each control: by hand ${controls.filter((_, k) => handOnly[k]).join(', ')}, which the viewer's turn does not turn; by the turn the others` : BY_HAND;
  if (stays.length && hands.some((b) => !Array.isArray(b.staysMoved))) return { ...line, byHandOpen: `${how}, but the parts listed to stay were not measured by hand in this record: sweep it again` };
  const moved = new Set(controls.flatMap((_, k) => (handOnly[k] ? byHand(k) : [])));
  for (const [k, ref] of controls.entries()) {
    if (handOnly[k]) continue;
    for (const a of (line.A as any[]).filter((x) => x.control === ref)) {
      for (const m of moves) if (size(a.moved?.[m]) >= MOVED || slowlyMoved(m, rates?.[k]?.[m], (a.went * 180) / Math.PI, a.moved?.[m]?.[1] ?? 0)) moved.add(m);
    }
  }
  // TENTH_RULE: a stay counts as moved by hand only at a tenth of the least-moved listed part.
  const mostOf = (key: 'went' | 'staysWent', ref: string) => Math.max(0, ...hands.map((b) => size(b[key]?.[ref])), ...(key === 'went' ? turns.map((a) => size(a.moved?.[ref])) : []));
  const least = moves.length ? Math.min(...moves.map((m) => mostOf('went', m))) : 0;
  // OTHER_WAY: the furthest any of the function's own parts went by hand, in LDU and in degrees, each against its
  // like. The furthest of them and not the least: a rod may slide far and hardly turn (the 8855's p371, 17 LDU and 0.9 degrees).
  const furthest = (key: 'went' | 'staysWent', refs: string[]): Figures => [0, 1].map((u) => Math.max(0, ...hands.flatMap((b) => refs.map((r) => b[key]?.[r]?.[u] ?? 0)))) as Figures;
  const own = furthest('went', moves);
  const others: string[] = fn.otherWay ? refs(functions[fn.otherWay.function - 1]?.moves) : [];
  const pardoned: Record<string, Figures> = {};
  const staysMoved = new Set<string>(stays.filter((s) => turns.some((a) => size(a.moved?.[s]) >= MOVED)));
  const decidedBy: string[] = [...(line.decidedBy ?? []).filter((d: string) => !d.startsWith(TENTH_RULE) && !d.startsWith(OTHER_WAY)), ...slow.filter((d) => !(line.decidedBy ?? []).includes(d))];
  for (const s of stays) {
    const went = mostOf('staysWent', s);
    if (went < MOVED) continue;
    if (moves.length && went < least / 10) decidedBy.push(`${TENTH_RULE}: ${s} moved ${went}, the least-moved listed part ${least}`);
    // (Under MOVED in one of the two is no motion in it, as everywhere here.)
    else if (others.includes(s) && furthest('staysWent', [s]).every((x, u) => x < MOVED || x < own[u])) {
      pardoned[s] = furthest('staysWent', [s]);
      decidedBy.push(`${OTHER_WAY}: ${s} went ${pardoned[s].join(' LDU, ')} degrees, the function's own parts up to ${own.join(' LDU, ')} degrees (function ${fn.otherWay.function})`);
    } else staysMoved.add(s);
  }
  const notMoved = moves.filter((m) => !moved.has(m));
  const rest = words(line).filter((w) => !w.startsWith('A: ') && !w.startsWith('by hand: ') && !w.endsWith('listed to stay moved'));
  const shown = !rest.some((w) => w.startsWith('B: ')) && notMoved.length === 0 && staysMoved.size === 0;
  const why = [...(notMoved.length ? [`by hand: ${notMoved.join(', ')} not moved`] : []), ...(staysMoved.size ? [`by hand: ${[...staysMoved].join(', ')} listed to stay moved`] : []), ...rest].join('; ');
  const { why: _, decidedBy: __, pardoned: ___, ...out } = line;
  return { ...out, verdict: shown ? 'shown' : 'not shown', ...(why ? { why } : {}), ...(decidedBy.length ? { decidedBy: [...new Set(decidedBy)] } : {}), ...(Object.keys(pardoned).length ? { pardoned } : {}), judgedByHand: how };
}
