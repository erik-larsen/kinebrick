// A steering function that is checked with the model lifted off the ground is also run with the
// model standing on it, and what came out is stored beside the lifted figures, in `floor`. It is
// a report only: no result, count, ratchet or menu reads it (the orchestrator's ruling of
// 28 December 2026, after the 9392's steering was found not to turn at all on its wheels).
// Each such row is lifted because its list holds still a wheel that the floor would turn (decision
// 89): on the floor its `stays` are therefore left out.

const STEERING = ['rack-steering', 'linkage-steering', 'multi-axle-steering', 'fork-steering', 'articulated-steering', 'swivel-axle-steering'];
// As in check-functions.ts: a part left further away than this (LDU) is not back.
const BACK = 0.5;
// A way that turns less than this share of the lifted one's is said to go less far.
const LESS_FAR = 0.95;

interface Row {
  mechanisms?: string[];
  control?: unknown;
  lifted?: boolean;
  skip?: string;
}

// What is kept of the run on the floor.
export interface OnFloor {
  result: string;
  turned?: [number, number][]; // for each control, how far each way turned it (radians, or LDU for a slide)
  back?: [number, number][][]; // for each control, each way: the furthest a part is left after there and back (LDU, degrees)
  torn?: [number, number][][]; // `back` again, against the part's frame
  stop?: unknown[][]; // for each control, each way: what stopped it
  cause?: string;
  detail?: string;
  seconds?: number;
}

// Whether a function's row is also run on the floor.
export function alsoOnFloor(fn: Row): boolean {
  return fn.lifted === true && !fn.skip && !!fn.control && !!fn.mechanisms?.some((m) => STEERING.includes(m.split(':')[0]));
}

// The row as it is run on the floor.
export function floorRow<T extends object>(fn: T): T {
  const row = { ...fn } as T & { lifted?: boolean; stays?: string[] };
  delete row.lifted;
  delete row.stays;
  return row;
}

// Of what the check found there, what is kept.
export function keepOnFloor(c: OnFloor): OnFloor {
  const { result, turned, back, torn, stop, cause, detail, seconds } = c;
  return { result, ...(turned ? { turned } : {}), ...(back ? { back } : {}), ...(torn ? { torn } : {}), ...(stop ? { stop } : {}), ...(cause ? { cause } : {}), ...(detail ? { detail } : {}), ...(seconds !== undefined ? { seconds } : {}) };
}

// The line the check prints: the turn and the way home, lifted and on the floor, and what is worse there.
export function floorLine(lifted: OnFloor, floor: OnFloor): string {
  const ways = (c: OnFloor) => (c.turned ?? []).map((t) => t.join('/')).join(', ') || 'not turned';
  const left = (c: OnFloor) => Math.max(0, ...(c.back ?? []).flat().map(([ldu]) => ldu));
  const worse: string[] = [];
  if (floor.result !== lifted.result) worse.push(`${lifted.result} lifted`);
  if ((lifted.turned ?? []).some((t, i) => t.some((far, w) => Math.abs(floor.turned?.[i]?.[w] ?? 0) < LESS_FAR * Math.abs(far)))) worse.push('goes less far');
  if (left(floor) > BACK && left(lifted) <= BACK) worse.push('does not come home');
  return `${floor.result}, turned ${ways(floor)} (lifted ${ways(lifted)}), left ${left(floor)} LDU from home (lifted ${left(lifted)})${worse.length ? `: ${worse.join('; ')}` : ''}`;
}
