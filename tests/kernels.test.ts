import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadModel } from '../scripts/load-model.ts';
import { BodyRow, combine, dotsWith, EPSILON, inBasis, gramOf, kernelSpy, mixes, ROUNDED, nullSpace, orthonormalize, RANK_TOLERANCE, Row, rowsTimes, supportOf } from '../src/linalg.ts';

// The solver's kernels made cheaper with the same arithmetic (decision 263 of 2026-11-20): each new
// kernel gives the very numbers the old one gave, to the last bit (Object.is, so +0 and −0 differ
// and NaN equals NaN). The old kernels are kept here, as they were, and both are run on inputs
// taken from a real step of three big models (caught with kernelSpy), and on random ones.

// The kernels as they were before 2026-11-20.
function oldDot(x: number[], z: number[]): number {
  let sum = 0;
  for (let j = 0; j < x.length; j++) sum += x[j] * z[j];
  return sum;
}
function oldGramOf(rows: number[][], columns: number[][]): number[][] {
  return rows.map((x) => columns.map((z) => oldDot(x, z)));
}
function oldDotsWith(rows: number[][], vectors: number[][]): number[][] {
  return rows.map((row) => vectors.map((z) => z.reduce((sum, x, c) => sum + x * row[c], 0)));
}
function oldCombine(vectors: number[][], amounts: number[]): number[] {
  const out = new Array(vectors[0]?.length ?? 0).fill(0);
  for (let i = 0; i < vectors.length; i++) {
    const v = vectors[i];
    const a = amounts[i];
    for (let j = 0; j < v.length; j++) out[j] += a * v[j];
  }
  return out;
}

function oldOrthonormalize(vectors: number[][], tiny = EPSILON): number[][] {
  const result: number[][] = [];
  for (const v of vectors) {
    const u = v.slice();
    const n = u.length;
    for (const b of result) {
      let d = 0;
      for (let i = 0; i < n; i++) d += u[i] * b[i];
      for (let i = 0; i < n; i++) u[i] -= d * b[i];
    }
    let len = 0;
    for (let i = 0; i < n; i++) len += u[i] * u[i];
    len = Math.sqrt(len);
    if (len > tiny) {
      for (let i = 0; i < n; i++) u[i] /= len;
      result.push(u);
    }
  }
  return result;
}

// (But for ROUNDED, of 2026-12-26: `noise` 0 is the elimination as it was.)
function oldNullSpace(rows: Row[], n: number, noise = ROUNDED): number[][] {
  const a = rows.map((r) => Float64Array.from(r));
  const pivotColumns: number[] = [];
  const used = new Array(n).fill(false);
  // Rows found to have nothing left above RANK_TOLERANCE (rows that depend on others), until
  // they next change: the search everywhere left (below) skips them, as they can't be chosen. A
  // row's entries left only get fewer, as columns are used, so it stays tiny until taking a
  // pivot row from it changes it. Without this, a big model's search went over its dependent rows
  // again for every pivot, and took most of a step.
  const tiny = new Set<Float64Array>();
  for (let r = 0; r < a.length; r++) {
    // Pivot on an entry that's the largest in both its row and its column ("rook pivoting"),
    // for accuracy: picking only down a column lets rounding errors grow until an equation
    // implied by the others looks independent. If that finds nothing, look everywhere left.
    const largestInRow = (i: number) => {
      let best = -1;
      for (let k = 0; k < n; k++) if (!used[k] && (best < 0 || Math.abs(a[i][k]) > Math.abs(a[i][best]))) best = k;
      return best;
    };
    const largestInColumn = (k: number) => {
      let best = r;
      for (let i = r + 1; i < a.length; i++) if (Math.abs(a[i][k]) > Math.abs(a[best][k])) best = i;
      return best;
    };
    let best = r;
    let c = largestInRow(r);
    if (c < 0) break;
    for (;;) {
      const i = largestInColumn(c);
      const k = largestInRow(i);
      const done = Math.abs(a[i][k]) <= Math.abs(a[i][c]);
      best = i;
      if (done) break;
      c = k;
    }
    if (Math.abs(a[best][c]) < RANK_TOLERANCE) {
      for (let i = r; i < a.length; i++) {
        if (tiny.has(a[i])) continue;
        const k = largestInRow(i);
        if (Math.abs(a[i][k]) < RANK_TOLERANCE) tiny.add(a[i]);
        if (Math.abs(a[i][k]) > Math.abs(a[best][c])) [best, c] = [i, k];
      }
      if (Math.abs(a[best][c]) < RANK_TOLERANCE) break;
    }
    used[c] = true;
    [a[r], a[best]] = [a[best], a[r]];
    const row = a[r];
    const pivot = row[c];
    // The pivot row's nonzero entries: the only columns taking it from another row changes.
    const nonzero: number[] = [];
    for (let k = 0; k < n; k++) {
      if (row[k] === 0) continue;
      row[k] /= pivot;
      nonzero.push(k);
    }
    for (let i = 0; i < a.length; i++) {
      const other = a[i];
      if (i === r || other[c] === 0) continue;
      const factor = other[c];
      if (Math.abs(factor) < noise) {
        other[c] = 0;
        continue;
      }
      for (const k of nonzero) other[k] -= factor * row[k];
      tiny.delete(other);
    }
    pivotColumns.push(c);
  }
  const basis: number[][] = [];
  for (let free = 0; free < n; free++) {
    if (used[free]) continue;
    const x = new Array(n).fill(0);
    x[free] = 1;
    pivotColumns.forEach((pc, row) => {
      x[pc] = -a[row][free];
    });
    basis.push(x);
  }
  return basis;
}

// Every number of two results the same, by Object.is; the first that isn't, else null.
function firstDifference(a: unknown, b: unknown, at = ''): string | null {
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return `${at}: length ${a.length} against ${b.length}`;
    for (let i = 0; i < a.length; i++) {
      const d = firstDifference(a[i], b[i], `${at}[${i}]`);
      if (d) return d;
    }
    return null;
  }
  return Object.is(a, b) ? null : `${at}: ${String(a)} against ${String(b)}`;
}

type Call = { kernel: string; args: unknown[] };
const copy = (x: unknown): unknown => (Array.isArray(x) ? x.map(copy) : x);
const oldMixes = (vectors: number[][], amountsList: number[][]) => amountsList.map((amounts) => oldCombine(vectors, amounts));
const kernels: Record<string, { old: (...args: never[]) => unknown; now: (...args: never[]) => unknown }> = {
  gramOf: { old: oldGramOf, now: gramOf },
  combine: { old: oldCombine, now: combine },
  mixes: { old: oldMixes, now: mixes },
  orthonormalize: { old: oldOrthonormalize, now: orthonormalize },
  nullSpace: { old: oldNullSpace, now: nullSpace },
  dotsWith: { old: oldDotsWith, now: dotsWith },
};

// The calls of each kernel in one turn of a control by a step, as a drag makes it: up to `most`
// of each, the first ones and then every so often, copied as they were given. And every null space,
// worked there and then on the very rows it was given (which carry the places inBasis wrote, a copy
// not), against the old elimination: the first that differs, in `live`.
async function callsInAStep(model: string, part: number, most = 30, live: { differ: string | null; count: number } = { differ: null, count: 0 }): Promise<Call[]> {
  const { mech, kin } = await loadModel(model, true);
  const body = mech.bodyOf[part];
  const link = kin.parentLink(body)!;
  const seen: Record<string, number> = {};
  const calls: Call[] = [];
  const spy = (kernel: string, args: unknown[]) => {
    if (kernel === 'nullSpace') {
      kernelSpy.on = null;
      const [rows, n] = args as [Row[], number];
      const d = firstDifference(nullSpace(rows, n), oldNullSpace(rows.map(copy) as Row[], n));
      kernelSpy.on = spy;
      live.count++;
      if (d !== null && live.differ === null) live.differ = d;
    }
    const n = (seen[kernel] = (seen[kernel] ?? 0) + 1);
    if (n <= most / 2 || (n % 7 === 0 && calls.filter((c) => c.kernel === kernel).length < most)) calls.push({ kernel, args: args.map(copy) });
  };
  kernelSpy.on = spy;
  try {
    kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(link.joint) !== null, link.joint);
    kin.turnJoint(link.joint, 0.035, () => true);
    kin.letGoAfterDrag();
  } finally {
    kernelSpy.on = null;
  }
  return calls;
}

function sameOnAll(calls: Call[]) {
  for (const { kernel, args } of calls) {
    const { old, now } = kernels[kernel];
    const d = firstDifference((now as (...a: unknown[]) => unknown)(...args.map(copy)), (old as (...a: unknown[]) => unknown)(...args.map(copy)));
    expect(d, `${kernel}`).toBeNull();
  }
}

describe('the solver kernels, made cheaper, give the same numbers', () => {
  it('on random vectors, mostly 0, with −0, tiny and huge numbers, and with ∞ and NaN', () => {
    // A seeded generator, so the test is the same each run.
    let seed = 12345;
    const random = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const value = (): number => {
      const r = random();
      if (r < 0.6) return 0;
      if (r < 0.65) return -0;
      if (r < 0.7) return 5e-324 * (random() < 0.5 ? -1 : 1);
      if (r < 0.75) return 1e300 * (random() - 0.5);
      return random() * 2 - 1;
    };
    const vectors = (k: number, n: number) => Array.from({ length: k }, () => Array.from({ length: n }, value));
    const calls: Call[] = [];
    for (let t = 0; t < 40; t++) {
      const k = 1 + Math.floor(random() * 12);
      const n = Math.floor(random() * 30);
      const a = vectors(k, n);
      calls.push({ kernel: 'gramOf', args: [a, vectors(1 + Math.floor(random() * 8), n)] });
      calls.push({ kernel: 'combine', args: [a, Array.from({ length: k }, value)] });
      calls.push({ kernel: 'dotsWith', args: [vectors(1 + Math.floor(random() * 6), n), vectors(k, n)] });
      calls.push({ kernel: 'orthonormalize', args: [vectors(k, n), EPSILON] });
      // Rows that repeat each other (a sum of two others), as a linkage's equations do.
      const rows = vectors(1 + Math.floor(random() * 8), n).map((r) => r.map((x) => (Number.isFinite(x) && Math.abs(x) < 1e100 ? x : 0)));
      if (rows.length > 2) rows.push(rows[0].map((x, j) => x + rows[1][j]));
      calls.push({ kernel: 'nullSpace', args: [rows, n] });
      calls.push({ kernel: 'mixes', args: [a, Array.from({ length: 1 + Math.floor(random() * 5) }, () => Array.from({ length: k }, value))] });
    }
    // A basis's rows times z (rowsTimes), as they were: over the row's places that are not 0. With ∞ in a
    // basis or in z, and with z both sparser and fuller than the rows.
    for (let t2 = 0; t2 < 30; t2++) {
      const n = 1 + Math.floor(random() * 25);
      const basis = vectors(1 + Math.floor(random() * 10), n);
      if (t2 % 7 === 3) basis[0][n - 1] = Infinity;
      const z = Array.from({ length: n }, () => (random() < 0.8 ? 0 : value()));
      if (t2 % 5 === 4) z[0] = -Infinity;
      const support = supportOf(basis);
      const old = basis.map((row, i) => {
        let sum = 0;
        for (const c of support[i]) sum += row[c] * z[c];
        return sum;
      });
      const list = basis.map((_, i) => i).reverse();
      expect(firstDifference(rowsTimes(basis, list, z), list.map((i) => old[i]))).toBeNull();
    }
    // A Gram matrix of a list with itself, as the solver asks it (the same array twice).
    const a = vectors(9, 20);
    expect(firstDifference(gramOf(a, a), oldGramOf(a, a))).toBeNull();
    // Not finite: made as before.
    const odd = vectors(4, 6);
    odd[1][2] = Infinity;
    odd[2][3] = NaN;
    calls.push({ kernel: 'gramOf', args: [odd, odd.map((r) => r.slice())] }, { kernel: 'combine', args: [odd, [0, 0, 1, 0]] }, { kernel: 'mixes', args: [odd, [[0, 0, 1, 0], [1, -0, 0, 2]]] }, { kernel: 'mixes', args: [vectors(3, 5), [[Infinity, 0, 1], [NaN, 0, 0]]] });
    expect(firstDifference(gramOf(odd, odd), oldGramOf(odd, odd))).toBeNull();
    sameOnAll(calls);
  });

  // ROUNDED: what rounding left of a row that others imply is put to 0, not carried through the elimination.
  it('a null space without its rounding noise is the one with it: as many motions, in the same span', () => {
    let seed = 777;
    const random = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    let noisy = 0;
    for (let t2 = 0; t2 < 30; t2++) {
      const n = 60;
      const own = Array.from({ length: 35 }, () => {
        const row = new Array<number>(n).fill(0);
        for (let e = 0; e < 5; e++) row[Math.floor(random() * n)] = (random() - 0.5) * (random() < 0.3 ? 200 : 2);
        return row;
      });
      // Three rows in four are mixes of others, as a loop's joints repeat each other.
      const mixed = Array.from({ length: 105 }, () => {
        const [a, b, c] = [0, 1, 2].map(() => own[Math.floor(random() * own.length)]);
        const [f, g, h] = [random(), random(), random()];
        return a.map((x, i) => f * x + g * b[i] - h * c[i]);
      });
      const rows = [...mixed, ...own];
      const now = nullSpace(rows, n);
      const before = oldNullSpace(rows, n, 0);
      if (firstDifference(now, before) !== null) noisy++;
      expect(now.length).toBe(before.length);
      const span = orthonormalize(before);
      for (const z of orthonormalize(now)) {
        const inside = span.reduce((sum, s) => sum + oldDot(s, z) ** 2, 0);
        expect(Math.abs(1 - inside)).toBeLessThan(1e-12);
        for (const row of rows) expect(Math.abs(oldDot(row, z))).toBeLessThan(1e-9);
      }
    }
    expect(noisy).toBeGreaterThan(0); // (else the noise rule had nothing to do here)
  });

  it('a row kept as its places (BodyRow) reads as the list it was written as, and inBasis gives the same numbers', () => {
    // Rows written as the connections write them: adds, subtractions and settings at places,
    // some of them again, with −0, tiny and huge numbers; the same done to a list of every number.
    let seed = 777;
    const random = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const value = () => { const r = random(); return r < 0.1 ? 0 : r < 0.2 ? -0 : r < 0.25 ? 5e-324 : r < 0.3 ? -1e300 : random() * 2 - 1; };
    for (let t2 = 0; t2 < 60; t2++) {
      const n = 6 * (1 + Math.floor(random() * 8));
      const rows: BodyRow[] = [];
      const lists: number[][] = [];
      for (let r = 0; r < 5; r++) {
        const row = new BodyRow(n);
        const list = new Array(n).fill(0);
        for (let w = 0; w < 12; w++) {
          const i = Math.floor(random() * n);
          const v = value();
          const how = random();
          if (how < 0.45) { row.add(i, v); list[i] += v; } else if (how < 0.9) { row.sub(i, v); list[i] -= v; } else { row.set(i, v); list[i] = v; }
        }
        // Every number not 0 the same; a 0 of either sign is read as 0 (inBasis passes it).
        for (let i = 0; i < n; i++) if (list[i] !== 0 || row.get(i) !== 0) expect(Object.is(row.get(i), list[i]), `place ${i}`).toBe(true);
        rows.push(row);
        lists.push(list);
      }
      // Made entry by entry from two rows, as the chains and strings make theirs.
      const both = BodyRow.elementwise(n, [rows[0], rows[1]], ([x, y]) => x - y);
      const bothList = lists[0].map((x, k) => x - lists[1][k]);
      for (let i = 0; i < n; i++) if (bothList[i] !== 0 || both.get(i) !== 0) expect(Object.is(both.get(i), bothList[i])).toBe(true);
      // A basis mostly 0 (as a tree's is): inBasis of the rows and of the lists.
      const q = 1 + Math.floor(random() * 10);
      const basis = Array.from({ length: n }, () => Array.from({ length: q }, () => (random() < 0.7 ? 0 : random() * 2 - 1)));
      expect(firstDifference(inBasis(rows, basis), inBasis(lists, basis))).toBeNull();
      // A motion's dot product, as the slides' rates are read.
      const z = Array.from({ length: n }, () => random() * 2 - 1);
      let old = 0;
      for (let c = 0; c < n; c++) if (lists[2][c] !== 0) old += lists[2][c] * z[c];
      expect(Object.is(rows[2].dotDense(z), old)).toBe(true);
    }
  });

  it('the null space on rows as big and as sparse as a step\'s, with ties, rows that repeat others and −0', () => {
    let seed = 4242;
    const random = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    // Entries from a few values, so that many are as large as each other (ties for the pivot), and some
    // of any size.
    const value = (): number => {
      const r = random();
      if (r < 0.3) return [1, -1, 0.5, -0.5, 2][Math.floor(random() * 5)];
      if (r < 0.35) return -0;
      if (r < 0.37) return 1e-12 * (random() - 0.5);
      return random() * 2 - 1;
    };
    const calls: Call[] = [];
    for (let t = 0; t < 40; t++) {
      const n = 5 + Math.floor(random() * 120);
      const count = 1 + Math.floor(random() * 200);
      const share = 0.01 + random() * 0.08;
      const rows = Array.from({ length: count }, () => Array.from({ length: n }, () => (random() < share ? value() : 0)));
      // Rows that repeat others (a sum, a multiple, a copy), as the equations of a loop do.
      for (let d = 0; d < 1 + Math.floor(random() * 10) && count > 2; d++) {
        const [i, j] = [Math.floor(random() * count), Math.floor(random() * count)];
        const how = random();
        rows.push(rows[i].map((x, k) => (how < 0.4 ? x + rows[j][k] : how < 0.7 ? 3 * x : x)));
      }
      // No NaN: the rook pivoting never ends on one, in the present elimination as in this (a NaN is
      // never as large as itself, so the search goes on round it).
      calls.push({ kernel: 'nullSpace', args: [rows, n] });
    }
    sameOnAll(calls);
  });

  // Rows made by inBasis come with their places (decision 287), and nullSpace goes over those only:
  // the same numbers. Bodies' rows of a few places, a basis of a few places in each of its rows, values
  // drawn from a few so that sums cancel to 0 (a place written that holds 0) and pivots tie, and rows
  // that repeat others.
  it('the null space on rows inBasis made, gone over at their places only', () => {
    let seed = 777;
    const random = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const pick = () => [1, -1, 0.5, -0.5, 2, 0.25][Math.floor(random() * 6)];
    for (let t = 0; t < 30; t++) {
      const bodies = 3 + Math.floor(random() * 40);
      const n = 6 * bodies;
      const q = 3 + Math.floor(random() * Math.min(n, 150));
      const basis = Array.from({ length: n }, () => Array.from({ length: q }, () => (random() < 0.08 ? (random() < 0.5 ? pick() : random() - 0.5) : 0)));
      const rows: BodyRow[] = [];
      for (let i = 0; i < 1 + Math.floor(random() * 120); i++) {
        const row = new BodyRow(n);
        for (let e = 0; e < 1 + Math.floor(random() * 6); e++) row.add(Math.floor(random() * n), random() < 0.6 ? pick() : random() - 0.5);
        rows.push(row);
      }
      for (let d = 0; d < 3 && rows.length > 2; d++) rows.push(BodyRow.elementwise(n, [rows[d], rows[d + 1]], ([x, y]) => x - 2 * y));
      const made = inBasis(rows, basis);
      const d = firstDifference(nullSpace(made, q), oldNullSpace(made.map(copy) as Row[], q));
      expect(d, `case ${t}`).toBeNull();
    }
  });

  // KINEBRICK_CHECK_PLACES=1 (decision 290): a row written into after inBasis made it, at a place it
  // didn't write, is caught, where nullSpace would trust its places and leave that out.
  it('the places check catches a row written into after inBasis', () => {
    const basis = [[1, 0, 0], [0, 0, 1], [0, 1, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
    const row = new BodyRow(6);
    row.add(0, 2);
    const [made] = inBasis([row], basis);
    const was = process.env.KINEBRICK_CHECK_PLACES;
    process.env.KINEBRICK_CHECK_PLACES = '1';
    try {
      expect(() => nullSpace([made], 3)).not.toThrow();
      made[2] = 5;
      expect(() => nullSpace([made], 3)).toThrow(/leave out place 2/);
    } finally {
      if (was === undefined) delete process.env.KINEBRICK_CHECK_PLACES;
      else process.env.KINEBRICK_CHECK_PLACES = was;
    }
  });

  const models: [string, string, number][] = [
    ['the 9397 Logging Truck, its steering', 'omr/9397-1 Logging Truck.mpd', 1000],
    ['the 8110 Unimog, its steering', 'omr/8110-1 Mercedes-Benz Unimog U 400.mpd', 1504],
    ["the 8110 Unimog, its slewing motor (function 8's holds)", 'omr/8110-1 Mercedes-Benz Unimog U 400.mpd', 60],
    ['the 42083 Bugatti Chiron, its steering', 'omr/42083-1 Bugatti Chiron.mpd', 2742],
    ["the 42100 Liebherr R 9800, its bucket's motor", 'omr/42100-1 Liebherr R 9800.mpd', 3237],
  ];
  for (const [what, model, part] of models) {
    it.skipIf(!existsSync(model))(`on what a step of ${what} gives them`, async () => {
      const live = { differ: null as string | null, count: 0 };
      const calls = await callsInAStep(model, part, 30, live);
      for (const kernel of Object.keys(kernels)) expect(calls.some((c) => c.kernel === kernel), kernel).toBe(true);
      sameOnAll(calls);
      expect(live.count).toBeGreaterThan(0);
      expect(live.differ, 'a null space worked on its own rows').toBeNull();
    }, 300_000);
  }
});
