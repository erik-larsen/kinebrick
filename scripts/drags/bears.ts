// Whether a model stands on the wheels its list calls free wheels, for the locomotion test (locomote.ts):
// asked where the viewer finds no tread on the ground.
import { GROUND_TOLERANCE } from '../../src/inference/treads.ts';

// How far each of `wheels` (a part each) is above the lowest point of its model, in LDU, by the lowest of the
// parts that turn with it (its tyre). `lowest`: how low each part's shape reaches (LDraw y, which points down;
// null for a part with no shape); `body` and `frame`: the body each part is in and its model in the file, as
// two models in one file may stand at different heights.
export function gapsUnder(wheels: number[], lowest: (number | null)[], body: number[], frame: number[]) {
  const reach = (of: (part: number) => boolean) => Math.max(...lowest.map((y, i) => (y !== null && of(i) ? y : -Infinity)));
  return wheels.map((part) => ({ part, gap: reach((i) => frame[i] === frame[part]) - reach((i) => body[i] === body[part]) }));
}

// A wheel bears on the ground where it reaches as low as its model does, to within what a tyre may be off it.
export const bears = (gap: number) => gap <= GROUND_TOLERANCE;

// The parts of a set's free wheels, by its list ("p59 3650c"), and whether it lists tracks.
export function listedWheels(functions: { mechanisms?: string[]; skip?: string; control?: string | string[] }[]) {
  const lists = (kind: RegExp) => functions.filter((f) => !f.skip && (f.mechanisms ?? []).some((m) => kind.test(m)));
  const wheels = lists(/^free-wheels/).flatMap((f) => [f.control ?? []].flat()).flatMap((c) => /^p(\d+)/.exec(c)?.[1] ?? []).map(Number);
  return { wheels, tracks: lists(/^(crawler-tracks|tracks)/).length > 0 };
}
