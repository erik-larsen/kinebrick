// The functions whose listed parts move only a little, by the check's records (data/sets).
//
// The check calls a listed part moved from 1 LDU or 1 degree on (MOVED in check-functions.ts). A part that twitches
// and then stands, as the 42131's ripper does, passes that. So the check turns a control on until at least one listed
// part has gone FAR, or the control meets an end, three turns at most (the orchestrator, 30 December 2026). The verdict
// does not change by it. Told of each function that works:
// - "moved little": no listed part went FAR, and some way of a control met no end. Read at every gate like a
//   "worse:" line: it is little by nature, or slow by its gearing (then the list says so, see LittleMark), or a real
//   stop, or a list that names the wrong part.
//   A function whose list is signed so keeps its shorter turn in an ordinary check, as its slowness is explained and
//   its rate is still checked; the run counts and names these. With --whole-way they are turned on like the others, so
//   that a signed mark can't go stale unseen: at each gate, and before a mark is signed or looked at again.
// - "stayed under": a listed part that stayed under FAR where another went further. A list to read, no more: a
//   link that follows a little is right; the part that the row says moves is a lead.
export const FAR = 5; // LDU or degrees
export type Went = [number, number]; // the farthest a part got from where it started: LDU, degrees
export const wentFar = ([ldu, degrees]: Went): boolean => ldu >= FAR || degrees >= FAR;

// In the list (`movesLittle`): the function moves its parts little by nature, or slowly by its gearing. A session
// proposes it, and it counts once signed. It takes the line away, and the longer turn but for --whole-way; the record
// keeps what was found, and says where the turn was kept short (`shortByMark`).
type Words = { by: string; date: string; words: string };
export type LittleMark = { proposed?: Words; signedOff?: Words };

type Fn = { does?: string; movesLittle?: LittleMark };
type Checked = { result?: string; went?: Record<string, Went>; movedLittle?: true; shortByMark?: true; turned?: [number, number][]; found?: Checked };

const inWords = ([ldu, degrees]: Went) => `${ldu} LDU, ${degrees} degrees`;
const size = ([ldu, degrees]: Went) => Math.max(ldu, degrees);

// The lines for a set: what moved little, the marks that are not needed, the parts that stayed under FAR beside
// others, and what kept its shorter turn by a mark: of these a check without --whole-way can't say whether the mark is needed.
export function littleLines(set: string, functions: Fn[], checked: Checked[]): { little: string[]; needless: string[]; under: string[]; short: string[] } {
  const lines = { little: [] as string[], needless: [] as string[], under: [] as string[], short: [] as string[] };
  functions.forEach((fn, i) => {
    const c = checked[i]?.found ?? checked[i];
    const what = `${set} function ${i + 1} (${(fn.does ?? '').slice(0, 60)})`;
    // Also where a stop then lowered its result (an endless part's, see withCollisions in check-functions.ts).
    if (c?.shortByMark) lines.short.push(what);
    if (c?.result !== 'works') return;
    const marked = !!fn.movesLittle?.signedOff;
    const far = Object.entries(c.went ?? {}).sort((a, b) => size(b[1]) - size(a[1]));
    if (c.movedLittle && !marked) lines.little.push(`${what}: ${far[0][0]} went farthest, ${inWords(far[0][1])}; the control turned ${(c.turned ?? []).map((w) => w.join(' and ')).join(', ')}`);
    if (marked && !c.movedLittle) lines.needless.push(`${what}: its list says that it moves little, and it does not`);
    if (!c.movedLittle && far.length && wentFar(far[0][1])) for (const [ref, went] of far) if (!wentFar(went)) lines.under.push(`${what}: ${ref} went ${inWords(went)}, where ${far[0][0]} went ${inWords(far[0][1])}`);
  });
  return lines;
}
