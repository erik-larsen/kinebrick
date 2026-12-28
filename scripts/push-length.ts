// How far (LDU) the function check pushes a control at least, before it gives the push up.
export const PUSH_FAR = 200;
// How many times the way the pushed point goes round its axis a push may take at most: where what the
// control turns in moves along, the point goes further than its own turn takes.
const PUSH_SPARE = 2;

// How far a push goes at most (LDU) that turns a control by `reach` (radians) about an axis `radius`
// from the pushed point. Signed by the orchestrator (decision 424, 2026-12-26): "a push's length limit
// follows the pushed point's distance from its axis; the old 200 LDU ended long levers and upper bodies early
// and called it stuck". The 8851's cab, pushed about 242 LDU from its turntable's middle, ended at 0.8
// radian, and goes right round.
export function pushLength(reach: number, radius: number): number {
  return Math.max(PUSH_FAR, PUSH_SPARE * Math.abs(reach) * radius);
}
