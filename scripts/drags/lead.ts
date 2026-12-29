// The pointer led round a wheel's hub, as a hand turns a knob, for the locomotion test's second way (b).

// What the hand needs of the page: where the hub is drawn now, in pixels (null where it can't be said), to put the
// pointer somewhere, and to wait until the page has worked off that move, however slow it is. `takenIn` says false
// where the page had not done so within its own limit.
export interface Page {
  hub(): Promise<[number, number] | null>;
  moveTo(x: number, y: number): Promise<void>;
  takenIn(): Promise<boolean>;
}

// Leads the pointer `turns` times round the hub in `moves` moves, `radius` pixels from it, from the angle `from`
// (radians) on. The hub rolls on as the wheel turns, so each move is made round where it is drawn by then.
// Each move waits until the page has taken in the one before. Led by the clock instead, one move a frame, the
// pointer went on while the page was still at work: a page that searched for the pins that hold a wheel took no
// notice of the moves made meanwhile, and a hub that was still to roll was led round where it no longer was. What
// was measured then was the computer's speed. Gives how many moves were not taken in within the page's limit.
export async function leadRound(page: Page, start: { centre: [number, number]; from: number; radius: number }, turns: number, moves: number): Promise<number> {
  await page.takenIn(); // what the press itself set going
  let late = 0;
  for (let i = 1; i <= moves; i++) {
    const angle = start.from + (turns * 2 * Math.PI * i) / moves;
    const [x, y] = (await page.hub()) ?? start.centre;
    await page.moveTo(x + start.radius * Math.cos(angle), y + start.radius * Math.sin(angle));
    if (!(await page.takenIn())) late++;
  }
  return late;
}

// Where a wheel's middle is and how its axle stands, in the ground's own coordinates (LDU, y down).
export interface Place {
  middle: [number, number, number];
  axle: [number, number, number];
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
