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

// Whether a motor works function n, by its list: its control ("p0 22169"), or the first of them, is one by data/roles.json.
export function motorWorks(record: SetRecord, n: number, roles: Record<string, string>): boolean {
  const control = [record.curated.functions[n - 1]?.control].flat()[0];
  return roles[`${/^p\d+ (\S+)/.exec(String(control))?.[1]}.dat`] === 'motor';
}

// The switches, each as the places in `rows` of the row before and the row after. `steering` holds the functions that
// steer, and `motored` those that a motor works. A steering that a motor works is left at two places, so its pairs are
// played twice: at its first end, and (`back`) at its other end after a round or more, as only there does what the motor
// moved on its way back show (the 42124's front springs, squeezed so, came home in the next row).
export function pairsOf(rows: PanelRow[], steering: Set<number>, motored: Set<number>): [from: number, to: number, back: boolean][] {
  const leaves = (r: PanelRow) => !!(r.first?.length || r.lifted || r.held?.length || r.shift?.length || r.air) || steering.has(r.n);
  // (Not one whose controls all turn on without end, as the tracks of the 42131: it has no other end.)
  const ends = (r: PanelRow) => !r.controls?.every((c) => c.endless && c.open?.every((way) => way));
  const pairs: [number, number, boolean][] = [];
  rows.forEach((from, k) => {
    if (!leaves(from)) return;
    rows.forEach((to, j) => {
      if (j === k || from.group?.includes(to.n)) return;
      pairs.push([k, j, false]);
      if (steering.has(from.n) && motored.has(from.n) && ends(from)) pairs.push([k, j, true]);
    });
  });
  return pairs;
}
