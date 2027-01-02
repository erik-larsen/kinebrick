// The first step of a drag made faster without another answer (2026-12-24): the 8110 Unimog's rear wheel,
// pressed and rolled a step, took 3.1 and 9.8 s, and now takes 1.9 and 5.6 (each the mean of two, by turns, on a busy machine), and stands where it stood.
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { choleskySolve, symmetricEigen } from '../src/linalg.ts';
import { loadPinsAsDrawn } from './pins-as-drawn.ts';

// The eigen-solve as it was, its matrix kept row after row.
function oldSymmetricEigen(matrix: number[][]): { values: number[]; vectors: number[][] } {
  const n = matrix.length;
  const v = new Float64Array(n * n); // ends with the eigenvectors as its columns
  matrix.forEach((row, i) => v.set(row, i * n));
  const d = new Float64Array(n); // the eigenvalues
  const e = new Float64Array(n);
  if (n === 0) return { values: [], vectors: [] };

  // Householder: v becomes the product of the reflections, d and e the diagonal and the
  // entries next to it.
  for (let j = 0; j < n; j++) d[j] = v[(n - 1) * n + j];
  for (let i = n - 1; i > 0; i--) {
    let scale = 0;
    let h = 0;
    for (let k = 0; k < i; k++) scale += Math.abs(d[k]);
    if (scale === 0) {
      e[i] = d[i - 1];
      for (let j = 0; j < i; j++) {
        d[j] = v[(i - 1) * n + j];
        v[i * n + j] = 0;
        v[j * n + i] = 0;
      }
    } else {
      for (let k = 0; k < i; k++) {
        d[k] /= scale;
        h += d[k] * d[k];
      }
      let f = d[i - 1];
      let g = Math.sqrt(h);
      if (f > 0) g = -g;
      e[i] = scale * g;
      h -= f * g;
      d[i - 1] = f - g;
      for (let j = 0; j < i; j++) e[j] = 0;
      for (let j = 0; j < i; j++) {
        f = d[j];
        v[j * n + i] = f;
        g = e[j] + v[j * n + j] * f;
        for (let k = j + 1; k <= i - 1; k++) {
          g += v[k * n + j] * d[k];
          e[k] += v[k * n + j] * f;
        }
        e[j] = g;
      }
      f = 0;
      for (let j = 0; j < i; j++) {
        e[j] /= h;
        f += e[j] * d[j];
      }
      const hh = f / (h + h);
      for (let j = 0; j < i; j++) e[j] -= hh * d[j];
      for (let j = 0; j < i; j++) {
        f = d[j];
        g = e[j];
        for (let k = j; k <= i - 1; k++) v[k * n + j] -= f * e[k] + g * d[k];
        d[j] = v[(i - 1) * n + j];
        v[i * n + j] = 0;
      }
    }
    d[i] = h;
  }
  for (let i = 0; i < n - 1; i++) {
    v[(n - 1) * n + i] = v[i * n + i];
    v[i * n + i] = 1;
    const h = d[i + 1];
    if (h !== 0) {
      for (let k = 0; k <= i; k++) d[k] = v[k * n + i + 1] / h;
      for (let j = 0; j <= i; j++) {
        let g = 0;
        for (let k = 0; k <= i; k++) g += v[k * n + i + 1] * v[k * n + j];
        for (let k = 0; k <= i; k++) v[k * n + j] -= g * d[k];
      }
    }
    for (let k = 0; k <= i; k++) v[k * n + i + 1] = 0;
  }
  for (let j = 0; j < n; j++) {
    d[j] = v[(n - 1) * n + j];
    v[(n - 1) * n + j] = 0;
  }
  v[(n - 1) * n + n - 1] = 1;
  e[0] = 0;

  // QL with implicit shifts on the tridiagonal matrix, the rotations applied to v as well.
  for (let i = 1; i < n; i++) e[i - 1] = e[i];
  e[n - 1] = 0;
  let f = 0;
  let tst1 = 0;
  const eps = 2 ** -52;
  for (let l = 0; l < n; l++) {
    tst1 = Math.max(tst1, Math.abs(d[l]) + Math.abs(e[l]));
    let m = l;
    while (m < n - 1 && Math.abs(e[m]) > eps * tst1) m++;
    if (m > l) {
      for (let iteration = 0; iteration < 60; iteration++) {
        let g = d[l];
        let p = (d[l + 1] - g) / (2 * e[l]);
        let r = Math.hypot(p, 1);
        if (p < 0) r = -r;
        d[l] = e[l] / (p + r);
        d[l + 1] = e[l] * (p + r);
        const dl1 = d[l + 1];
        let h = g - d[l];
        for (let i = l + 2; i < n; i++) d[i] -= h;
        f += h;
        p = d[m];
        let c = 1;
        let c2 = c;
        let c3 = c;
        const el1 = e[l + 1];
        let s = 0;
        let s2 = 0;
        for (let i = m - 1; i >= l; i--) {
          c3 = c2;
          c2 = c;
          s2 = s;
          g = c * e[i];
          h = c * p;
          r = Math.hypot(p, e[i]);
          e[i + 1] = s * r;
          s = e[i] / r;
          c = p / r;
          p = c * d[i] - s * g;
          d[i + 1] = h + s * (c * g + s * d[i]);
          for (let k = 0; k < n; k++) {
            const vk = k * n;
            h = v[vk + i + 1];
            v[vk + i + 1] = s * v[vk + i] + c * h;
            v[vk + i] = c * v[vk + i] - s * h;
          }
        }
        p = (-s * s2 * c3 * el1 * e[l]) / dl1;
        e[l] = s * p;
        d[l] = c * p;
        if (!(Math.abs(e[l]) > eps * tst1)) break;
      }
    }
    d[l] += f;
    e[l] = 0;
  }
  return {
    values: Array.from(d),
    vectors: Array.from({ length: n }, (_, col) => Array.from({ length: n }, (_, k) => v[k * n + col])),
  };
}

let seed = 1;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5;
// C Cᵀ of a random C, `rank` wide: the kind of matrix a tier's costs make.
const gram = (n: number, rank: number, size = 1) => {
  const c = Array.from({ length: n }, () => Array.from({ length: rank }, () => size * random()));
  return c.map((x) => c.map((y) => x.reduce((sum, v, k) => sum + v * y[k], 0)));
};

describe('the kernels of the first step', () => {
  it('the eigen-solve down its columns gives the numbers it gave row after row, to the last bit', () => {
    const matrices = [[], [[0]], [[3]], [[NaN, 1], [1, 2]], ...[2, 3, 7, 20, 60].flatMap((n) => [gram(n, n), gram(n, Math.ceil(n / 2)), gram(n, n, 1e-9)])];
    // Mostly 0 off the diagonal, which takes the way for a column with nothing in it.
    matrices.push(gram(30, 30).map((row, i) => row.map((x, j) => (Math.abs(i - j) > 1 ? 0 : x))));
    for (const m of matrices) {
      const before = m.map((row) => row.slice());
      const [a, b] = [symmetricEigen(m), oldSymmetricEigen(m)];
      expect(a.values.length).toBe(m.length);
      expect(a.values.every((x, i) => Object.is(x, b.values[i]))).toBe(true);
      expect(a.vectors.every((v, e) => v.length === m.length && v.every((x, i) => Object.is(x, b.vectors[e][i])))).toBe(true);
      expect(m).toEqual(before);
    }
  });

  it("Cholesky's method solves what its eigenvalues allow, and says where it can't", () => {
    for (const n of [1, 2, 9, 40]) {
      const a = gram(n, n + 3);
      a.forEach((row, i) => (row[i] += 0.01));
      const b = Array.from({ length: n }, random);
      const x = choleskySolve(a, b)!;
      a.forEach((row, i) => expect(row.reduce((sum, v, k) => sum + v * x[k], 0)).toBeCloseTo(b[i], 10));
    }
    expect(choleskySolve([], [])).toEqual([]);
    expect(choleskySolve([[1, 2], [2, 1]], [1, 1])).toBeNull();
    expect(choleskySolve([[0]], [1])).toBeNull();
    expect(choleskySolve([[NaN]], [1])).toBeNull();
  });
});

const FILE = 'omr/8110-1 Mercedes-Benz Unimog U 400.mpd';
describe.skipIf(!existsSync(FILE))("the 8110's rear wheel, pressed and rolled a step", () => {
  it('asks nothing twice and nothing in vain', { timeout: 120_000 }, async () => {
    const { mech, kin } = await loadPinsAsDrawn(FILE);
    const wheel = mech.bodyOf[648];
    const { joint } = kin.parentLink(wheel)!;
    const inside = kin as unknown as { playMotion: (...a: unknown[]) => unknown; scrubTrial: boolean; scrubNeeded: number | null };
    const play = inside.playMotion.bind(kin);
    let inTrial = 0;
    inside.playMotion = (...a) => {
      if (inside.scrubTrial && inside.scrubNeeded !== null) inTrial++;
      return play(...a);
    };
    const before = { ...kin.searchStats };
    kin.holdWhatTheDragDoesntNeed(wheel, () => kin.jointMotion(joint) !== null, joint);
    // It searched six times: again for more scrub each time the roll could not go (it needs 0.61, and 0.3 is the
    // most the page allows), and again with nothing held; then four. What the differentials turn is now known to
    // turn with the wheels (see rolledBodies), so only the steering is held, its input (p1080) and what hangs on
    // it, and the roll goes at the second search. (Before the loose pins were held in a drag only the input stayed
    // held, and one more answer was used again.)
    // Two answers are used again: the second where a model that stands on its springs looks whether the way left with
    // their slides held turns anything wildly (see holdWhatTheDragDoesntNeed): it is the way just found, not searched afresh.
    expect(kin.searchStats.worked - before.worked).toBe(2);
    expect(kin.searchStats.reused - before.reused).toBe(2);
    expect(kin.turnJoint(joint, 0.035)).toBeCloseTo(0.035, 9);
    // Of the joints held, four let go for the scrub (470 to 473: see letGoForScrub), each tried without a motion on
    // play, and nine more so that the loops close (see closeLoops): held, they left them 0.015 LDU open.
    expect([...kin.drag.firstHeld].filter((j) => !kin.drag.heldJoints.has(j))).toEqual([195, 198, 373, 375, 376, 463, 465, 467, 468, 470, 471, 472, 473]);
    expect(kin.loopOpening().most).toBeLessThan(1e-9);
    expect(inTrial).toBe(0);
  });
});
