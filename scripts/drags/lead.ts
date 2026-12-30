// The pointer led round a wheel's hub, as a hand turns a knob, for the locomotion test's second way (b).
import { Matrix4, Vector3 } from 'three';

// What the hand needs of the page: where the hub is drawn now, in pixels (null where it can't be said), to put the
// pointer somewhere, to wait until the page has worked off that move, however slow it is, and how far the wheel has
// turned (radians, null where it can't be said). `takenIn` says false where the page had not done so within its own limit.
export interface Page {
  hub(): Promise<[number, number] | null>;
  moveTo(x: number, y: number): Promise<void>;
  takenIn(): Promise<boolean>;
  turned(): Promise<number | null>;
}

// What came of it: how many moves the page did not take in within its limit; the most the wheel turned at one move, as a
// multiple of what the pointer was led; and whether it ever turned back, though the pointer was led one way only.
export interface Led {
  late: number;
  most: number;
  turnedBack: boolean;
}
const BACK = 0.1; // of what the pointer is led in a move: less than that is no turning back

// Leads the pointer round a wheel's hub for `turns` turns in `moves` moves, `radius` pixels from it, from the angle
// `from` (radians) on. The hub rolls on as the wheel turns, and the hand goes on from where the pointer stands about it by
// then: a move is the same small angle each time. Led round a circle that travels with the hub instead, the pointer was
// carried along as well, and the page rightly took that way for turning too: the farther the hub had rolled, the more the
// next move turned the wheel, and the farther it rolled. Led two turns, 141 wheels of 171 turned more than 15 radians,
// one 105, and the 42099's now and then turned back, where a pixel decided which way round half a turn was.
// Each move waits until the page has taken in the one before. Led by the clock instead, one move a frame, the
// pointer went on while the page was still at work: a page that searched for the pins that hold a wheel took no
// notice of the moves made meanwhile. What was measured then was the computer's speed.
export async function leadRound(page: Page, start: { centre: [number, number]; from: number; radius: number }, turns: number, moves: number): Promise<Led> {
  const led: Led = { late: 0, most: 0, turnedBack: false };
  const step = (turns * 2 * Math.PI) / moves;
  let [x, y] = [start.centre[0] + start.radius * Math.cos(start.from), start.centre[1] + start.radius * Math.sin(start.from)];
  let way = 0; // which way the wheel turned first
  await page.takenIn(); // what the press itself set going
  let before = await page.turned();
  for (let i = 1; i <= moves; i++) {
    const [hx, hy] = (await page.hub()) ?? start.centre;
    const angle = Math.atan2(y - hy, x - hx) + step;
    [x, y] = [hx + start.radius * Math.cos(angle), hy + start.radius * Math.sin(angle)];
    await page.moveTo(x, y);
    if (!(await page.takenIn())) led.late++;
    const now = await page.turned();
    if (now !== null && before !== null) {
      const share = (now - before) / Math.abs(step);
      led.most = Math.max(led.most, Math.abs(share));
      if (Math.abs(share) > BACK) {
        way ||= Math.sign(share);
        if (Math.sign(share) !== way) led.turnedBack = true;
      }
    }
    before = now;
  }
  return led;
}

type Point = [number, number, number];
// Where the camera is and what it looks at, in the scene's own space, whose y is up.
export interface View {
  eye: Point;
  target: Point;
}

// The view gone round the upright through a wheel's `middle` by as much as the wheel's axle went round on the ground, from
// `was` to `axle`: the wheel is seen from the same side, and drawn where it was. `by`: how far, in radians.
export function roundWith(view: View, middle: Point, was: Point, axle: Point): View & { by: number } {
  const by = Math.atan2(was[0] * axle[2] - was[2] * axle[0], was[0] * axle[0] + was[2] * axle[2]);
  const round = ([x, y, z]: Point): Point => {
    const [dx, dz] = [x - middle[0], z - middle[2]];
    return [middle[0] + dx * Math.cos(by) - dz * Math.sin(by), y, middle[2] + dx * Math.sin(by) + dz * Math.cos(by)];
  };
  return { eye: round(view.eye), target: round(view.target), by };
}

// Where a wheel's middle is and how its axle stands, in the ground's own coordinates (LDU, y down).
export interface Place {
  middle: [number, number, number];
  axle: [number, number, number];
}

// Where a model's parts are at one moment of a run: each part's place, and the matrix (sixteen numbers) of the body the
// model stands on.
export interface Stand {
  at: number[][];
  frame: number[];
}
// A part left behind somewhere on the way of a run.
export interface Left {
  part: number;
  off: number; // how far it was from where the model would have carried it, and
  way: number; // how far the model would have carried it (LDU), both where the first was the greatest share of the second
}

// The parts left behind anywhere on the way: off by more than half of the way that the body the model stands on would have
// carried them by then. A part that stays where it was is off by all of that way, however the model goes round and wherever
// it ends; seen at the end alone, a model that has gone a full circle stands beside it as it did before.
// Only once the model would have carried the part WAY_TOLD: the most any part of the 186 sets was off then was 0.23 of the
// way (30 December 2026). Before that, an engine's connecting rod, which goes to and fro by 18 LDU as the wheels turn it, is
// off by as much as 0.8 of the little way the model has gone.
const WAY_TOLD = 80;
export function leftOnTheWay(before: Stand, run: Stand[]): Left[] {
  const back = new Matrix4().fromArray(before.frame).invert();
  const carries = run.map((now) => new Matrix4().fromArray(now.frame).multiply(back));
  return before.at.flatMap((place, part) => {
    const from = new Vector3(...place);
    let most: Left = { part, off: 0, way: 1 };
    run.forEach((now, k) => {
      const carried = from.clone().applyMatrix4(carries[k]);
      const [off, way] = [carried.distanceTo(new Vector3(...now.at[part])), carried.distanceTo(from)];
      if (way >= WAY_TOLD && off / way > most.off / most.way) most = { part, off, way };
    });
    return most.off > most.way / 2 ? [most] : [];
  });
}

// How far a wheel was driven over the ground, forwards less backwards, along the way it stood to roll at each
// place; and how far round it went meanwhile, in degrees. A tracked model whose one track is turned goes in a
// circle, and from where it began to where it ended may be no way at all, however far it was driven.
export function driven(places: Place[]): { drove: number; round: number } {
  let [drove, round] = [0, 0];
  for (let i = 1; i < places.length; i++) {
    const [a, b] = [places[i - 1], places[i]];
    // The way it rolls, level with the ground and across its axle, halfway between the two places.
    const [x, z] = [a.axle[0] + b.axle[0], a.axle[2] + b.axle[2]];
    const long = Math.hypot(x, z);
    if (long < 1e-9) continue;
    drove += ((b.middle[0] - a.middle[0]) * z - (b.middle[2] - a.middle[2]) * x) / long;
    round += Math.atan2(a.axle[0] * b.axle[2] - a.axle[2] * b.axle[0], a.axle[0] * b.axle[0] + a.axle[2] * b.axle[2]);
  }
  return { drove: Math.abs(drove), round: Math.abs((180 * round) / Math.PI) };
}
