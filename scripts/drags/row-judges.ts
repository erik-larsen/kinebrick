// The verdicts of the sweep's (sweep.ts) three kinds of row that have no turn to judge: the spring rows, the rows of
// hanging parts and the rigid rows. A figure that is no number passes every comparison, so a part without a place is
// asked for first: such a row is not decided, and its reason names the part.
import { MOVED } from './by-hand.ts';
import { noNumberWords } from './motor-run.ts';

export const PLAY_CAP = 2; // LDU: a rigid row's part moved on play only is noted under this, counted from it (decision 732)
// A spring row: the slack on the check's share, the most a part may be left off (LDU), and how long one round may take.
const SPRING_SLACK = 0.05;
const SPRING_BACK = 0.5;
export const SPRING_ROUND_MS = 60_000;
// A hangs row: the most a hanging part may tilt from where it hung (degrees), and how far what carries it must turn for that to
// prove anything (degrees; both as the check's HANG_TILT and HANG_PROVED).
const HANGS_TILT = 5;
export const HANGS_CARRIED = 10;

export interface RowVerdict { verdict: 'shown' | 'not shown' | 'not decided'; why?: string }
const verdictOf = (kind: string, noNumber: string[], said: string[], notes: string[] = []): RowVerdict => {
  const why = [...noNumberWords([...new Set(noNumber)]), ...(said.length ? [`${kind}: ${said.join('; ')}`] : []), ...notes];
  return { verdict: noNumber.length ? 'not decided' : said.length ? 'not shown' : 'shown', ...(why.length ? { why: why.join('; ') } : {}) };
};
const round = (x: number) => Math.round(x * 100) / 100;

// `shocks`: how much of its travel each shock absorber was pushed, and the check's share of it; `back`: the furthest a part was
// left from where it stood (LDU), of the parts that have a place; `noNumber`: those that have none.
export function judgeSpring(r: { rounds: number; shocks: { ref: string; most: number; check: number | undefined }[]; atRest: boolean; back: number; noNumber: string[] }): RowVerdict {
  const said: string[] = [];
  if (r.rounds < 1) said.push(`the row did not go round once in ${SPRING_ROUND_MS / 1000} s`);
  for (const { ref, most, check } of r.shocks) {
    const want = Math.min(0.5, (check ?? 0.5) - SPRING_SLACK);
    if (most < want - 1e-6) said.push(`${ref} was pushed ${Math.round(most * 100)}% of its travel, where the check pushed it ${Math.round((check ?? 0) * 100)}%`);
  }
  if (!r.atRest) said.push('not every spring was at rest');
  if (r.back > SPRING_BACK) said.push(`a part was left ${round(r.back)} LDU from where it stood`);
  const noNumber = [...r.noNumber, ...r.shocks.filter((s) => !Number.isFinite(s.most)).map((s) => s.ref)];
  if (!noNumber.length && !Number.isFinite(r.back)) noNumber.push('a part');
  return verdictOf('a spring row', noNumber, said);
}

// `tilt`: the furthest a hanging part tilted, `carried`: the furthest that what carries them turned (degrees), each over the
// readings that were numbers; `noNumber`: the parts of those bodies that had a reading which was none.
export function judgeHangs(r: { tilt: number; carried: number; atRest: boolean; noNumber: string[] }): RowVerdict {
  const said: string[] = [];
  if (r.carried < HANGS_CARRIED) said.push(`what carries the hanging parts turned only ${round(r.carried)} degrees`);
  if (r.tilt > HANGS_TILT) said.push(`a hanging part tilted ${round(r.tilt)} degrees`);
  if (!r.atRest) said.push('the hanging parts did not come to rest');
  const noNumber = [...r.noNumber];
  if (!noNumber.length && ![r.tilt, r.carried].every(Number.isFinite)) noNumber.push('a hanging part');
  return verdictOf('a hangs row', noNumber, said);
}

// `strokes`: how far each part listed to stay went in each stroke by the hand (LDU), and how much of it was play.
export function judgeRigid(parts: { part: string; seen: boolean; strokes: { ldu: number; onPlay?: number }[] }[]): RowVerdict {
  const [said, played, noNumber]: string[][] = [[], [], []];
  for (const { part, seen, strokes } of parts) {
    if (strokes.some((x) => !Number.isFinite(x.ldu))) noNumber.push(part);
    const sound = strokes.filter((x) => Number.isFinite(x.ldu));
    // A stroke that went on play (the hand's last resort, Kinematics.loopPlay: a loop's clearance)
    // is not counted, as the check's push takes exact motion only: the 852's skids, locked by braces
    // pinned 1.1 LDU off as built, went 0.7 to 1.2 LDU so and no further. Play is a clearance,
    // not a way to move: PLAY_CAP LDU or more on play counts as a motion by hand (decision 732).
    const most = Math.max(0, ...sound.filter((x) => !x.onPlay).map((x) => x.ldu));
    const onPlayMost = Math.max(0, ...sound.filter((x) => x.onPlay).map((x) => x.ldu));
    if (!seen || !strokes.length) said.push(`${part} could not be seen`);
    else if (most >= MOVED) said.push(`${part} moved ${most} LDU by hand`);
    else if (onPlayMost >= PLAY_CAP) said.push(`${part} moved ${onPlayMost} LDU by hand on play`);
    if (onPlayMost >= MOVED && onPlayMost < PLAY_CAP) played.push(`${part} ${onPlayMost} LDU`);
  }
  return verdictOf('a rigid row', noNumber, said, played.length ? [`moved on play only, not counted: ${played.join('; ')}`] : []);
}
