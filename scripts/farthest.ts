// Which part the check names where it names the one that went farthest: a part left out of place (`strayed`), and
// the tyre that a row pivoted (`pivoted`).
//
// Parts of one rigid piece turn by the same angle, so several are often farthest at once, and the last digits, which
// differ from one chip to another, chose which was named. So the lowest-numbered of those within TIE of the farthest
// is named. The limit is safe: in none of the 19 functions that named a part left out of place on 27 December 2026
// did a part lie between TIE and TIE_BAND of the farthest. Where one ever does, the check stores it with the
// function (`nearTie`), and tests/farthest.test.ts fails. Tyres do come nearer to each other without a tie: in 27
// pivoting rows, 19 pairs were equal to 1e-11, two within 0.0001 (the 952's, the 42043's), and the next truly
// differ: by 0.0023 LDU (the 8840's), 0.0062 (the 8850's) and 0.0098 (the 8832's), which a band up to 0.01 would
// have failed on. So theirs is TYRE_BAND.
// Accepted by the orchestrator (decision 424), 27 December 2026, on that count, and the tyres' band with it.
export const TIE = 0.001;
export const TIE_BAND = 0.01;
export const TYRE_BAND = 0.002;

// `far`: how far each went, by its number (LDU or degrees), at least one. The named one, and those in the band.
export function farthestOf(far: [number, number][], upTo = TIE_BAND): { named: number; band: number[] } {
  const most = Math.max(...far.map(([, by]) => by));
  const within = (limit: number) => far.filter(([, by]) => by >= most - limit).map(([i]) => i);
  const tied = within(TIE);
  return { named: Math.min(...tied), band: within(upTo).filter((i) => !tied.includes(i)) };
}
