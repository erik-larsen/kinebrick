// Which switches between two rows of a card the pairs' run plays (`--pairs` in switch.ts): from every row that leaves
// something standing to every other row that is not of its group. A row leaves something where it sets something before
// its motor (first steps, a lift, frozen parts, pins that Shift frees), or where it steers, or where it is an air row: it
// leaves its valve's lever worked, and the next row's pump drove its cylinder on until Play on another row turned that
// lever home (17 pairs of packed models, 31 December 2026). The runners' report counts the same switches (viewer.ts in
// scripts/runner/), so the rule stands here, once.

import type { PanelRow, SetRecord } from '../../src/panel-rows.ts';

// Whether the set's list says of function n that it steers.
export function steers(record: SetRecord, n: number): boolean {
  const fn = record.curated.functions[n - 1];
  return /steer/i.test(JSON.stringify([fn?.does, fn?.mechanisms]));
}

// The switches, each as the places in `rows` of the row before and the row after. `steering` holds the functions that steer.
export function pairsOf(rows: PanelRow[], steering: Set<number>): [number, number][] {
  const leaves = (r: PanelRow) => !!(r.first?.length || r.lifted || r.held?.length || r.shift?.length || r.air) || steering.has(r.n);
  const pairs: [number, number][] = [];
  rows.forEach((from, k) => {
    if (!leaves(from)) return;
    rows.forEach((to, j) => {
      if (j !== k && !from.group?.includes(to.n)) pairs.push([k, j]);
    });
  });
  return pairs;
}
