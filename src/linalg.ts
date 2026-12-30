// The linear algebra the solver runs on: null spaces, orthonormal bases, Gram matrices, the
// symmetric eigen-solve, the tiers' least squares (leastTurning) and the damped solution that
// closes the loops. Plain loops on plain arrays: on a big model these take most of a step.
// Nothing here knows about parts, bodies or joints.

// A row of the equations: coefficients for the motion vector, all equal to zero.
export type Row = number[];

// Numbers smaller than this count as zero when solving the equations.
export const EPSILON = 1e-9;
// When solving for the free motions, an equation counts as already implied by the others if
// what's left of it after elimination is smaller than this. It must be well above how far
// apart closeLoops leaves a loop's joints: a planar linkage moves only because some of its
// joints' equations repeat each other, and a tiny misalignment would make them look
// independent, jamming it.
export const RANK_TOLERANCE = 1e-6;
// Taking a pivot row (its largest entry 1) from another row this many times or fewer changes no place of
// it by more than rounding does: the entry that says so is what rounding left where a row came to 0, as
// most rows do that others already imply, and is put to 0 instead. 7 in 10 of a big model's row
// updates were such, each filling its row with more of them (the null spaces of the 8110 Unimog U400,
// 2,281 rows of 734 places: 60 ms each, and 19 without; the 9396 Helicopter's 24 and 7).
// KINEBRICK_NULL_NOISE=0 is the old way.
export const ROUNDED = Number((typeof process !== 'undefined' ? process.env?.KINEBRICK_NULL_NOISE : undefined) ?? 1e-14);
// A tier's motions count as costing nothing (see leastTurning) below this, as a fraction of the
// most a free motion of unit size costs there, both squared (the eigenvalues of the tier's Gram
// matrix); and the free ones must be set apart from the rest by at least as much (see freeCut).
// Derived from double precision's 2⁻⁵², in cost units (decision 191 of 2026-11-18): a cut or gap g
// leaves free motions that cost up to √g of the scale, and lets rounding (about 2⁻⁵² of the
// scale) through at up to 2⁻⁵²/g, turning the free directions or scaling a costly one's share.
// The sum √g + 2⁻⁵²/g is least at g = (2 × 2⁻⁵²)^(2/3) = 2⁻³⁴. (It was 10⁻¹⁰, picked. Taken as 2⁻²⁶,
// in costs squared, it left motions costing 2⁻¹³ free: the 8880's gear ratio of 2.25 came out
// 2.251.)
const TIER_TOLERANCE = 2 ** -34;
// A tier counts as costing nothing at all (see leastTurning) if its costs are at most this, as a
// fraction of the most a motion of unit size turns the joints (both squared): a hundred-millionth
// of a radian for each unit of motion is what's left of rounding, not a motion of the tier. At a
// ten-billionth, the 42110 Land Rover Defender's steering, which its free motions turn about a
// billionth, was kept still in closing the loops by sliding the car tens of LDU sideways on its
// tyres, to undo a turn of a ten-thousandth of a radian. With an offset (closing the loops, the springs,
// the way home by kept poses) so is each direction of a tier that costs no more: the 42056 Porsche's
// still parts, which its free motions moved by at most 3e-5 a unit, were spared 4e-10 a unit of rolling
// the car, and it rolled 98 LDU to mend a gap of a millionth of an LDU.
const NOISE = 1e-16;
// How many rounds of reweighting a sparse tier gets (see leastTurning).
const SPARSE_ROUNDS = 30;
// A sparse tier's least sum of sizes is often not one point but many (two friction joints that
// could each slip as much), and reweighting picked one by its path, so by rounding. Each round's
// least squares gets a least-norm term of RIDGE of its scale (decision 191 of 2026-11-18), which
// makes its answer one point: it moves the answer by about RIDGE and lets rounding through at
// most about 2⁻⁵² ÷ RIDGE, both measured on the same Gram matrix, and the sum of the two is least
// where they're equal, at 2⁻²⁶.
const RIDGE = 2 ** -26;

// Of eigenvalues of a tier's problem (`unit` its scale), the most that counts as free: every one
// at most `tiny`, and every one above them but nearer than TIER_TOLERANCE × unit to the largest so
// far, so that rounding can't move a direction from one side to the other (see TIER_TOLERANCE).
export function freeCut(values: number[], tiny: number, unit: number, tolerance = TIER_TOLERANCE): number {
  let cut = tiny;
  let largest = 0;
  for (const x of [...values].sort((a, b) => a - b)) {
    if (x <= tiny) largest = Math.max(largest, x);
    else if (x - largest < tolerance * unit) cut = largest = x;
    else break;
  }
  return cut;
}

// Of orthonormal motions, the smallest mix that turns at rate 1 (by `rate`), or null if none
// of them turns at all, its size measured by the length of `size` of it: the mix a minimizing
// aᵀ G a with Σ a_k rate_k = 1, where G holds each pair of motions' sizes multiplied together,
// is a = G⁻¹ rates / (ratesᵀ G⁻¹ rates).
export function smallestTurning(motions: number[][], rate: (m: number[]) => number, size: (m: number[]) => number[]): number[] | null {
  const rates = motions.map(rate);
  const sizes = motions.map(size);
  // The same both ways round, so each pair is worked out once.
  const gram = sizes.map(() => new Array<number>(sizes.length).fill(0));
  sizes.forEach((a, i) => {
    for (let j = i; j < sizes.length; j++) gram[i][j] = gram[j][i] = a.reduce((sum, x, k) => sum + x * sizes[j][k], 0);
  });
  // How fast joints turn in the motions at all. Motions are made to unit size, and moving a body
  // far from the model's origin counts for more and more (its speed there), so a car driven far
  // off has motions in which every joint turns slowly: whether this joint turns is judged
  // against that.
  const scale = Math.max(...gram.map((row, i) => row[i]));
  if (!(scale > 0) || rates.reduce((sum, r) => sum + r * r, 0) < EPSILON * scale) return null;
  const mix = solveSymmetric(gram, rates, EPSILON * scale);
  const turns = mix.reduce((sum, a, k) => sum + a * rates[k], 0);
  if (Math.abs(turns) < EPSILON) return null;
  return combine(motions, mix.map((a) => a / turns));
}

// Of orthonormal motions, the mix that turns the joint at rate 1 (by `rate`) and, tier by tier,
// moves each tier as little as it can (see Kinematics.leastTiers): least squares in the first
// tier, then among the mixes that cost no more there, least squares in the next, and so on. Null
// if none turns the joint (judged as smallestTurning judges it, by the joints' tier).
//
// The mixes a with Σ a_k rate_k = 1 are a0 + N y: a0 along the rates, N's columns (orthonormal)
// across them. For each tier, C its components applied to each motion, the y making
// |C (a0 + N y)|² least is found from the eigenvectors of (C N)ᵀ(C N); those with eigenvalues
// that are next to nothing cost nothing there, and are what's left free for the next tier.
export interface Tier {
  cost: (m: number[]) => number[]; // what the tier moves, for a motion
  sparse?: boolean; // least sum of sizes rather than of squares (see leastTurning)
  bodies?: number; // its first 3 × bodies components are bodies' turning, which `stillness` may hold still
  stillness?: number; // a body this tier leaves turning less than this fraction of the most is held still (see Options.stillness in kinematics.ts)
  joints?: boolean; // every joint's turning: what judges whether a motion turns the joint at all
  sum?: LeastSum; // TRIAL: the least sum of sizes, worked out here (see leastSum)
}

// TRIAL: a tier's least sum of sizes: from the answer the later tiers would give without it ('today'), and from its own
// least squares ('equal') only where the first start's figures leave room for a sum smaller by `margin`.
export interface LeastSum {
  start?: 'today' | 'equal'; // the start to take, once chosen
  rounds: number;
  margin: number;
  known: { live: number[]; equal: Float64Array; start: 'today' | 'equal'; sizes: Float64Array }[]; // this step's problems already worked out: the frame's still motions are asked for twice
  took: Map<number[], { start: 'today' | 'equal'; today?: number; equal?: number; bound?: number; rounds: number; second: boolean; m: number; c: number }>; // what each answer came from
}
const SUM_FLOOR = 0.0001; // of the largest size: the least a size counts as, in its weight
const PLAIN_PIVOT = 1e-6; // of the largest: a problem whose pivots are all above this needs no search for free directions
const SUM_LEAK = 1e-6; // a round's bound counts only where its weighted sizes are this near to across every free direction
const SUM_LEAST = 1e-5; // a sum this near its lower bound is the least there is

// Each motion's costs in a tier (`costs`, one list for each motion) mixed by the amounts `v`: C v.
function applyCosts(costs: number[][], v: number[]): number[] {
  const c = costs[0].length;
  const out = new Array(c).fill(0);
  for (let i = 0; i < costs.length; i++) {
    const vi = v[i];
    if (vi === 0) continue;
    const s = costs[i];
    for (let j = 0; j < c; j++) out[j] += vi * s[j];
  }
  return out;
}

// The eigenvalues and eigenvectors of a symmetric matrix, scaled to its largest entry first:
// symmetricEigen's cut-offs are absolute, and a tier's costs may be small. Null if it's all 0.
function scaledEigen(matrix: number[][]) {
  const unit = Math.max(...matrix.map((row, i) => row[i]));
  if (!(unit > 0)) return null;
  const scaled = symmetricEigen(matrix.map((row) => row.map((x) => x / unit)));
  return { values: scaled.values.map((x) => x * unit), vectors: scaled.vectors, unit };
}

// `tolerance`: below what a tier's motions count as costing nothing (see TIER_TOLERANCE).
export function leastTurning(motions: number[][], rate: (m: number[]) => number, tiers: Tier[], offset: number[] | null = null, target = 1, tolerance = TIER_TOLERANCE): number[] | null {
  const k = motions.length;
  if (k === 0) return null;
  const rates = motions.map(rate);
  // Each tier's costs, worked out once: the least sum works through the later tiers twice, and its own sizes are the last tier's.
  const known = new Map<Tier['cost'], number[][]>();
  const costsOf = (tier: Tier) => {
    if (!tiers.some((t) => t.sum)) return motions.map(tier.cost); // TRIAL: today's order as it is, for the times
    let costs = known.get(tier.cost);
    if (!costs) known.set(tier.cost, (costs = motions.map(tier.cost)));
    return costs;
  };
  const last = costsOf(tiers.find((t) => t.joints)!);
  // How much the motions turn the joints, which says which tiers' costs are only rounding (see
  // NOISE). For a correction (with an offset), at least as much as a motion of unit size: its
  // free motions may barely turn a joint (a truck sliding on its tyres, which may scrub), and
  // judged against them, the rounding in a tier nothing moves (its steering) chose a mix
  // thousands of times the correction, flinging the 42041 Race Truck hundreds of LDU.
  const scale = Math.max(offset ? 1 : 0, ...last.map((s) => s.reduce((sum, x) => sum + x * x, 0)));
  const rr = rates.reduce((sum, r) => sum + r * r, 0);
  // With an offset (one problem for each step, see closeLoops), the motion chosen is the offset
  // plus a mix, the mix turning the joint at what's left of `target`, and each tier costing
  // what offset and mix move it by together. A mix that needn't turn the joint (a target of 0)
  // may be chosen from motions none of which turn it.
  const still = offset !== null && target === 0;
  if (!(scale > 0) || (rr < EPSILON * scale && !still)) return null;
  const want = target - (offset ? rate(offset) : 0);
  let a = rr < EPSILON * scale ? new Array(k).fill(0) : rates.map((r) => (r * want) / rr);
  let free = rr < EPSILON * scale ? motions.map((_, i) => motions.map((_, j) => (i === j ? 1 : 0))) : orthonormalize(nullSpace([rates], k));
  // Moves the tier as little as it can, of the mixes still free: updates a and free. `costs` are
  // each motion's components in the tier, `among` (K, if given) their dot products, motion
  // with motion, and `base` the offset's components, if there's one.
  const keepStill = (tier: Tier, costs = costsOf(tier), among?: number[][], base: number[] | null = offset ? tier.cost(offset) : null) => {
    if (free.length === 0) return;
    const c = costs[0].length;
    if (c === 0) return;
    const tierScale = among ? Math.max(...among.map((row, i) => row[i])) : Math.max(...costs.map((s) => s.reduce((sum, x) => sum + x * x, 0)));
    // A tier whose costs are only rounding, next to how much the motions turn the joints, has
    // nothing to keep still: scaled up, its rounding would choose the motion (a loose truck's
    // steering, which nothing steers, swinging its wheels round wildly).
    if (!(tierScale > NOISE * scale)) return;
    // C a, and C N (one column per free direction).
    const apply = (v: number[]) => applyCosts(costs, v);
    const m = free.length;
    const tiny = Math.max(tolerance * tierScale, offset ? NOISE * scale : 0);
    const eigen = scaledEigen;
    if (!tier.sparse && c < m) {
      // Fewer components than free directions (most tiers on a big model): C N has rank at most
      // c, so the problem is solved from (C N)(C N)ᵀ, c by c, rather than (C N)ᵀ(C N), m by m.
      // Each of its eigenvectors u that costs something (eigenvalue s² above tiny) is the
      // direction v = (C N)ᵀ u / s of the free ones, which moves the tier by s u: y takes out
      // as much of C a along u as it can. What's left free is the rest, those taken out.
      const b = apply(a);
      if (base) base.forEach((x, j) => (b[j] += x));
      const columns = free.map(apply);
      const outer = Array.from({ length: c }, (_, i) => Array.from({ length: c }, (_, j) => columns.reduce((sum, col) => sum + col[i] * col[j], 0)));
      const solved = eigen(outer);
      if (!solved) return;
      const y = new Array(m).fill(0);
      const costly: number[][] = [];
      const cut = freeCut(solved.values, tiny, solved.unit, tolerance);
      solved.vectors.forEach((u, e) => {
        if (solved.values[e] <= cut) return;
        const s = Math.sqrt(solved.values[e]);
        const v = columns.map((col) => dot(col, u) / s);
        const amount = -dot(u, b) / s;
        for (let i = 0; i < m; i++) y[i] += amount * v[i];
        costly.push(v);
      });
      a = a.map((x, i) => x + free.reduce((sum, f, j) => sum + y[j] * f[i], 0));
      free = withoutDirections(free, orthonormalize(costly));
      return;
    }
    if (!tier.sparse) among ??= gramOf(costs, costs);
    // Only needed without K.
    const b = among ? [] : apply(a);
    if (base && !among) base.forEach((x, j) => (b[j] += x));
    const columns = among ? [] : free.map(apply);
    // With K, the offset's part: each motion's dot product with it, in the tier.
    const h = among && base ? costs.map((s) => dot(s, base)) : null;
    // The y making Σ w_j (b + C N y)_j² least, the eigenvectors of the unweighted problem that
    // cost nothing being left free.
    const solve = (w: number[] | null) => {
      let gram: number[][];
      let g: number[];
      if (among) {
        // (C N)ᵀ(C N) = Nᵀ K N, and (C N)ᵀ C a = Nᵀ K a: a tier with thousands of components,
        // and only hundreds of motions, is far quicker so.
        const kn = free.map((f) => among.map((row) => dot(row, f)));
        gram = gramOf(free, kn);
        g = kn.map((x) => dot(x, a));
        if (h) free.forEach((f, i) => (g[i] += dot(f, h)));
      } else {
        const weighed = w ? columns.map((x) => x.map((xi, j) => w[j] * xi)) : columns;
        gram = gramOf(weighed, columns);
        g = weighed.map((x) => dot(x, b));
        // Reweighted: the least-norm term (see RIDGE), so that the round has one answer.
        if (w) {
          const ridge = RIDGE * Math.max(0, ...gram.map((row, i) => row[i]));
          gram.forEach((row, i) => (row[i] += ridge));
          // Every direction counts in such a round (no eigenvalue is below the ridge), so its answer is
          // that of plain equations, solved by Cholesky's method: the eigenvalues of the 8110 Unimog's
          // 304 directions, round after round, took two thirds of choosing a drag's held joints.
          const solved = choleskySolve(gram, g.map((x) => -x));
          if (solved) return { y: solved, left: [] };
        }
      }
      const solved = eigen(gram);
      if (!solved) return { y: new Array(m).fill(0), left: w ? [] : free.slice() };
      const { values, vectors } = solved;
      const y = new Array(m).fill(0);
      const left: number[][] = [];
      // A reweighted round's least-norm term (see RIDGE) leaves no eigenvalue below it, so every
      // direction counts there (it was cut at 10⁻¹² of the largest, picked).
      const cut = w ? -Infinity : freeCut(values, tiny, solved.unit, tolerance);
      vectors.forEach((v, e) => {
        if (values[e] <= cut) {
          if (!w) left.push(combine(free, v));
          return;
        }
        const amount = -v.reduce((sum, vi, i) => sum + vi * g[i], 0) / values[e];
        for (let i = 0; i < m; i++) y[i] += amount * v[i];
      });
      return { y, left };
    };
    let { y, left } = solve(null);
    // Sparse: the least sum of sizes, by iteratively reweighted least squares: each round weighs
    // each component by 1 over its size in the round before, so the ones that can come to
    // nothing do, as static friction holds as many joints as it can rather than letting each
    // slip a little.
    // Not where the least squares already leaves the tier costing nothing (to TIER_TOLERANCE of its
    // scale): there every size is rounding, each round weighs by 1 over rounding, and the least-norm
    // term pulled the answer back towards the mix it started from (the free-parts rule's tier on the
    // 8856 Whirlwind Rescue, whose plate's joints the least squares kept still and the rounds turned
    // 0.33 for each radian of the wheel).
    const left0 = tier.sparse ? b.map((x, j) => x + columns.reduce((sum, col, f) => sum + col[j] * y[f], 0)) : [];
    if (tier.sparse && left0.reduce((sum, x) => sum + x * x, 0) > tiny) {
      for (let round = 0; round < SPARSE_ROUNDS; round++) {
        const r = b.map((x, j) => x + columns.reduce((sum, col, f) => sum + col[j] * y[f], 0));
        const biggest = Math.max(...r.map(Math.abs));
        if (!(biggest > 0)) break;
        const floor = 1e-8 * biggest;
        const next = solve(r.map((x) => 1 / Math.max(Math.abs(x), floor))).y;
        const change = Math.hypot(...next.map((x, i) => x - y[i]));
        y = next;
        if (change < 1e-9 * Math.max(1, Math.hypot(...y))) break;
      }
    }
    a = a.map((x, i) => x + free.reduce((sum, f, j) => sum + y[j] * f[i], 0));
    free = orthonormalize(left);
  };
  let sumTook: any = null;
  // TRIAL: see LeastSum.
  const leastSum = (tier: Tier, later: Tier[]) => {
    const how = tier.sum!;
    const costs = costsOf(tier);
    const c = costs[0].length;
    if (c === 0) return;
    const tierScale = Math.max(...costs.map((s) => s.reduce((sum, x) => sum + x * x, 0)));
    if (!(tierScale > NOISE * scale)) return;
    const tiny = tolerance * tierScale;
    const base = offset ? tier.cost(offset) : null;
    const sizesOf = (v: number[]) => applyCosts(costs, v).map((x, j) => x + (base ? base[j] : 0));
    const b = sizesOf(a);
    const m = free.length;
    // Only the sizes that some direction changes, close together: the work goes over these alone.
    const wide = free.map((f) => applyCosts(costs, f));
    const live = Array.from({ length: c }, (_, j) => j).filter((j) => wide.some((x) => x[j] !== 0));
    const lives = live.length;
    const columns = wide.map((x) => Float64Array.from(live, (j) => x[j]));
    const here = Float64Array.from(live, (j) => b[j]);
    const isLive = new Set(live);
    const others = b.filter((_, j) => !isLive.has(j)).map(Math.abs); // the sizes no direction changes
    const othersSum = others.reduce((sum, x) => sum + x, 0);
    const othersMost = Math.max(0, ...others);
    // The directions that change a size (of length 1 there), and those that change none.
    const costly: number[][] = []; // in the free directions
    const rows: Float64Array[] = []; // the sizes each changes
    const left: number[][] = [];
    const narrow = lives < m;
    let whole: number[][] = [];
    let plain: number[][] | null = null; // the directions' dot products, where they are taken as they are
    if (narrow) {
      const solved = scaledEigen(gramOfTight(live.map((_, q) => Float64Array.from(columns, (col) => col[q]))));
      if (!solved) return;
      const cut = freeCut(solved.values, tiny, solved.unit, tolerance);
      solved.vectors.forEach((u, e) => {
        if (solved.values[e] <= cut) return;
        costly.push(columns.map((col) => dotTight(col, u) / solved.values[e]));
        rows.push(Float64Array.from(u));
      });
    } else if (leastPivot((whole = gramOfTight(columns))) > PLAIN_PIVOT) {
      // Every direction changes the sizes, and by far more than the cut: the directions as they are will do.
      plain = whole;
      for (let f = 0; f < m; f++) {
        costly.push(Array.from({ length: m }, (_, i) => (i === f ? 1 : 0)));
        rows.push(columns[f]);
      }
    } else {
      const solved = scaledEigen(whole);
      if (!solved) return;
      const cut = freeCut(solved.values, tiny, solved.unit, tolerance);
      solved.vectors.forEach((v, e) => {
        if (solved.values[e] <= cut) {
          left.push(combine(free, v));
          return;
        }
        const s = Math.sqrt(solved.values[e]);
        costly.push(v.map((x) => x / s));
        const row = new Float64Array(lives);
        for (let f = 0; f < m; f++) addTight(row, columns[f], v[f] / s);
        rows.push(row);
      });
    }
    if (!rows.length) return;
    // Rounds of least squares, each weighing a size by 1 over what it was. Each round's answer also says how small
    // the sum can be at all: its weighted sizes, scaled to at most 1, are across every free direction.
    let count = 0;
    let worstLeak = 0;
    let unused = 0; // rounds whose bound did not count
    // Joints that always turn in step (each its own part of one other's turn): the sums need only one of each such group, with all their weights.
    const first: number[] = []; // each group's first size
    const groupOf = new Int32Array(lives);
    const share = new Float64Array(lives); // of its group's first
    const seen = new Map<number, number[]>();
    let [likely, most0] = [0, 0];
    for (let q = 0; q < lives; q++) {
      // The place of its largest entry, over the directions and what it starts from.
      [likely, most0] = [-1, Math.abs(here[q])];
      for (let e = 0; e < rows.length; e++) if (Math.abs(rows[e][q]) > most0 * (1 + 1e-9)) [likely, most0] = [e, Math.abs(rows[e][q])];
      const lead = likely < 0 ? here[q] : rows[likely][q];
      const others = seen.get(likely) ?? [];
      const found = others.find((g) => {
        const p = first[g];
        const f = lead / (likely < 0 ? here[p] : rows[likely][p]);
        const cut = 1e-11 * most0;
        if (Math.abs(here[q] - f * here[p]) > cut) return false;
        for (let e = 0; e < rows.length; e++) if (Math.abs(rows[e][q] - f * rows[e][p]) > cut) return false;
        share[q] = f;
        return true;
      });
      if (found !== undefined) groupOf[q] = found;
      else {
        groupOf[q] = first.length;
        share[q] = 1;
        others.push(first.length);
        seen.set(likely, others);
        first.push(q);
      }
    }
    const few = rows.map((row) => Float64Array.from(first, (q) => row[q]));
    const fewHere = Float64Array.from(first, (q) => here[q]);
    const lengths = rows.map((row) => Math.sqrt(dotTight(row, row)) || 1);
    const total = (r: Float64Array) => r.reduce((sum, x) => sum + Math.abs(x), othersSum);
    const mixed = (y: number[]) => {
      const r = here.slice();
      rows.forEach((row, e) => addTight(r, row, y[e]));
      return r;
    };
    const FULL = process.env.KINEBRICK_SUM_FULL === '1'; // every round of both starts, to compare with the first trial
    const FEW = 5; // rounds a step takes once the start is settled
    const work = (r: Float64Array, rounds: number, settled: (sum: number, bound: number) => boolean) => {
      let y: number[] | null = null;
      let sum = total(r);
      let bound = othersSum; // what no free direction changes is there in any case
      const sums: number[] = [sum];
      for (let k = 0; k < rounds; k++) {
        const most = r.reduce((q, x) => Math.max(q, Math.abs(x)), othersMost);
        if (!(most > 0)) break;
        const w = r.map((x) => 1 / (Math.abs(x) / most + SUM_FLOOR));
        const weights = new Float64Array(first.length);
        for (let q = 0; q < lives; q++) weights[groupOf[q]] += share[q] * share[q] * w[q];
        const roots = weights.map(Math.sqrt);
        const pulled = fewHere.map((x, q) => x * weights[q]);
        const next = choleskySolve(gramOfTight(few.map((row) => {
          const out = new Float64Array(first.length);
          for (let q = 0; q < first.length; q++) out[q] = row[q] * roots[q];
          return out;
        })), few.map((row) => -dotTight(row, pulled)));
        if (!next) break;
        count++;
        r = mixed(next);
        y = next;
        const now = total(r);
        let [pull, strongest] = [0, 0];
        for (let q = 0; q < lives; q++) {
          pull += w[q] * r[q] * r[q];
          strongest = Math.max(strongest, w[q] * Math.abs(r[q]));
        }
        // That holds only as far as the weighted sizes really are across the directions, which rounding may spoil.
        const leak = Math.max(...rows.map((row, e) => {
          let sum = 0;
          for (let q = 0; q < lives; q++) sum += row[q] * w[q] * r[q];
          return Math.abs(sum) / lengths[e];
        })) / (strongest || 1);
        worstLeak = Math.max(worstLeak, leak);
        if (leak <= SUM_LEAK) bound = Math.max(bound, (strongest > 0 ? pull / strongest : 0) + othersSum);
        else unused++;
        if (process.env.KINEBRICK_SUM_SHOW) console.error('SUM', how.start ?? 'choose', k, 'm', rows.length, 'live', lives, 'groups', first.length, sum.toFixed(6), '->', now.toFixed(6), 'bound', bound.toFixed(6));
        sum = now;
        sums.push(now);
        if (FULL) continue;
        if (bound >= (1 - SUM_LEAST) * sum) break;
        if (k + 1 >= FEW && settled(sum, bound)) break;
      }
      return { y, r, sum, bound, sums };
    };
    const equalStart = () => {
      const back = rows.map((row) => -dotTight(row, here));
      return mixed(plain ? choleskySolve(plain, back)! : back);
    };
    const todayStart = () => {
      const was = { a, free };
      for (const t of later) if (free.length) oneTier(t);
      const r = sizesOf(a);
      ({ a, free } = was);
      return Float64Array.from(live, (j) => r[j]);
    };
    // The first round of the trial's count is the start itself.
    // The least squares' own answer is the same for the same motions, however they are written.
    const e0 = equalStart();
    const near = 1e-9 * e0.reduce((q, x) => Math.max(q, Math.abs(x)), 0);
    const before = FULL ? undefined : how.known.find((q) => q.live.length === lives && q.live.every((j, i) => j === live[i]) && q.equal.every((x, i) => Math.abs(x - e0[i]) <= near));
    let today: ReturnType<typeof work> | null = null;
    let equal: ReturnType<typeof work> | null = null;
    let start: 'today' | 'equal';
    let tieTook = {};
    if (before) {
      start = before.start;
      const once = work(before.sizes, 1, () => true);
      if (start === 'today') today = once;
      else equal = once;
    } else {
      // TRIAL, KINEBRICK_SUM_TIE=1: both starts to their end, and of two answers with sums within a hundredth of each other the one with the smaller squares.
      const tie = process.env.KINEBRICK_SUM_TIE === '1' && !how.start;
      if (how.start !== 'equal') today = work(todayStart(), how.rounds - 1, (sum, bound) => bound >= (tie ? 0.995 : how.margin) * sum);
      if (how.start !== 'today' && (FULL || tie || !today || !(today.bound >= how.margin * today.sum))) equal = work(e0, how.rounds - 1, (sum, bound) => tie ? bound >= 0.995 * sum : !today || sum < how.margin * today.sum || bound >= how.margin * today.sum);
      start = how.start ?? (equal && equal.sum < how.margin * today!.sum ? 'equal' : 'today');
      if (today && equal) {
        const squares = (r: Float64Array) => r.reduce((q, x) => q + x * x, 0);
        const [t, e] = [squares(today.r), squares(equal.r)];
        const apart = today.r.reduce((q, x, i) => Math.max(q, Math.abs(x - equal!.r[i])), 0) / today.r.reduce((q, x) => Math.max(q, Math.abs(x)), 1e-12);
        const tied = Math.abs(today.sum - equal.sum) <= 0.01 * Math.min(today.sum, equal.sum);
        tieTook = { tied, squaresToday: t, squaresEqual: e, apart };
        if (tie && tied) start = e < 0.999 * t ? 'equal' : 'today';
      }
    }
    const best = (start === 'equal' ? equal : today)!;
    if (!before && best.y) how.known.push({ live, equal: e0, start, sizes: best.r });
    sumTook = { start, today: today?.sum, equal: equal?.sum, bound: today?.bound, rounds: count, second: !!equal, m: rows.length, c, groups: first.length, leak: worstLeak, unused, again: !!before, ...tieTook, sure: today ? today.bound >= how.margin * today.sum : false, ...(FULL ? { sumsToday: today?.sums, sumsEqual: equal?.sums } : {}) };
    if (!best.y) return;
    const move = combine(costly, best.y);
    a = a.map((x, i) => x + free.reduce((sum, f, j) => sum + move[j] * f[i], 0));
    free = narrow ? withoutDirections(free, orthonormalize(costly)) : orthonormalize(left);
  };
  function oneTier(tier: Tier): void {
    const stillness = tier.stillness ?? 0;
    if (!(stillness > 0 && tier.bodies)) return keepStill(tier);
    // Stillness: the bodies this tier leaves turning only a little are held still first (as
    // still as they can be), and the tier solved again, until it leaves none more of them.
    const n = tier.bodies;
    const start = { a, free };
    const held = new Set<number>();
    const costs = costsOf(tier);
    const among = gramOf(costs, costs);
    const base = offset ? tier.cost(offset) : null;
    // K of the held bodies' components, added to as each is held.
    const heldAmong = Array.from({ length: k }, () => new Array(k).fill(0));
    for (let round = 0; round < 6; round++) {
      ({ a, free } = start);
      if (held.size) {
        const list = [...held];
        const heldCosts = costs.map((all) => list.flatMap((b) => [all[3 * b], all[3 * b + 1], all[3 * b + 2]]));
        keepStill({ cost: () => [] }, heldCosts, heldAmong, base && list.flatMap((b) => [base[3 * b], base[3 * b + 1], base[3 * b + 2]]));
      }
      keepStill(tier, costs, among, base);
      const turned = Array.from({ length: n }, (_, b) => Math.hypot(...[0, 1, 2].map((d) => a.reduce((sum, x, i) => sum + x * costs[i][3 * b + d], base ? base[3 * b + d] : 0))));
      const most = Math.max(0, ...turned);
      const more = turned.flatMap((t, b) => (!held.has(b) && t > 1e-12 * most && t < stillness * most ? [b] : []));
      if (more.length === 0) break;
      for (const b of more) held.add(b);
      const moreCosts = costs.map((all) => more.flatMap((b) => [all[3 * b], all[3 * b + 1], all[3 * b + 2]]));
      gramOf(moreCosts, moreCosts).forEach((row, i) => row.forEach((x, l) => (heldAmong[i][l] += x)));
    }
  }
  for (const [at, tier] of tiers.entries()) {
    if (free.length === 0) break;
    if (tier.sum) leastSum(tier, tiers.slice(at + 1));
    else oneTier(tier);
  }
  const mix = combine(motions, a);
  const answer = offset ? mix.map((x, i) => x + offset[i]) : mix;
  if (sumTook) tiers.find((t) => t.sum)!.sum!.took.set(answer, sumTook);
  return answer;
}

// leastTurning for one problem's closing of the loops (see Kinematics.closeLoops): an offset
// given, and a target of 0. The motions, the tiers' costs of each motion and their eigen-solves
// don't depend on the offset, which enters only in what the mix must turn and in each tier's
// costs of the offset itself: they're worked out here once, and the function returned gives
// leastTurning(motions, rate, tiers, offset, 0) for any offset, to the last bit, from them alone.
// Null if a tier is sparse or has stillness: what those choose depends on the offset.
export function preparedTurning(motions: number[][], rate: (m: number[]) => number, tiers: Tier[]): ((offset: number[]) => number[] | null) | null {
  if (tiers.some((t) => t.sparse || ((t.stillness ?? 0) > 0 && t.bodies))) return null;
  const k = motions.length;
  if (k === 0) return () => null;
  const rates = motions.map(rate);
  const last = motions.map(tiers.find((t) => t.joints)!.cost);
  const scale = Math.max(1, ...last.map((s) => s.reduce((sum, x) => sum + x * x, 0)));
  const rr = rates.reduce((sum, r) => sum + r * r, 0);
  if (!(scale > 0)) return () => null;
  const none = rr < EPSILON * scale;
  let free = none ? motions.map((_, i) => motions.map((_, j) => (i === j ? 1 : 0))) : orthonormalize(nullSpace([rates], k));
  // What each tier takes out of the mix, in order: its costs of each motion, the free directions
  // it chose among, and the directions it chose with what they cost (as leastTurning's keepStill).
  type Step =
    | { tier: Tier; costs: number[][]; free: number[][]; outer: { u: number[]; s: number; v: number[] }[] }
    | { tier: Tier; costs: number[][]; free: number[][]; kn: number[][]; kept: { v: number[]; value: number }[] };
  const steps: Step[] = [];
  for (const tier of tiers) {
    if (free.length === 0) break;
    const costs = motions.map(tier.cost);
    const c = costs[0].length;
    if (c === 0) continue;
    const tierScale = Math.max(...costs.map((s) => s.reduce((sum, x) => sum + x * x, 0)));
    if (!(tierScale > NOISE * scale)) continue;
    const m = free.length;
    const tiny = Math.max(TIER_TOLERANCE * tierScale, NOISE * scale);
    if (c < m) {
      const columns = free.map((f) => applyCosts(costs, f));
      const outer = Array.from({ length: c }, (_, i) => Array.from({ length: c }, (_, j) => columns.reduce((sum, col) => sum + col[i] * col[j], 0)));
      const solved = scaledEigen(outer);
      if (!solved) continue;
      const chosen: { u: number[]; s: number; v: number[] }[] = [];
      const cut = freeCut(solved.values, tiny, solved.unit);
      solved.vectors.forEach((u, e) => {
        if (solved.values[e] <= cut) return;
        const s = Math.sqrt(solved.values[e]);
        chosen.push({ u, s, v: columns.map((col) => dot(col, u) / s) });
      });
      steps.push({ tier, costs, free, outer: chosen });
      free = withoutDirections(free, orthonormalize(chosen.map((x) => x.v)));
      continue;
    }
    const among = gramOf(costs, costs);
    const kn = free.map((f) => among.map((row) => dot(row, f)));
    const solved = scaledEigen(gramOf(free, kn));
    const kept: { v: number[]; value: number }[] = [];
    const left: number[][] = [];
    if (!solved) left.push(...free.slice());
    else {
      const cut = freeCut(solved.values, tiny, solved.unit);
      solved.vectors.forEach((v, e) => {
        if (solved.values[e] <= cut) left.push(combine(free, v));
        else kept.push({ v, value: solved.values[e] });
      });
    }
    steps.push({ tier, costs, free, kn, kept });
    free = orthonormalize(left);
  }
  return (offset: number[]) => {
    const want = 0 - rate(offset);
    let a = none ? new Array(k).fill(0) : rates.map((r) => (r * want) / rr);
    for (const step of steps) {
      const base = step.tier.cost(offset);
      const m = step.free.length;
      const y = new Array(m).fill(0);
      if ('outer' in step) {
        const b = applyCosts(step.costs, a);
        base.forEach((x, j) => (b[j] += x));
        for (const { u, s, v } of step.outer) {
          const amount = -dot(u, b) / s;
          for (let i = 0; i < m; i++) y[i] += amount * v[i];
        }
      } else {
        const h = step.costs.map((s) => dot(s, base));
        const g = step.kn.map((x) => dot(x, a));
        step.free.forEach((f, i) => (g[i] += dot(f, h)));
        for (const { v, value } of step.kept) {
          const amount = -v.reduce((sum, vi, i) => sum + vi * g[i], 0) / value;
          for (let i = 0; i < m; i++) y[i] += amount * v[i];
        }
      }
      const f = step.free;
      a = a.map((x, i) => x + f.reduce((sum, fj, j) => sum + y[j] * fj[i], 0));
    }
    const mix = combine(motions, a);
    return mix.map((x, i) => x + offset[i]);
  };
}

// A vector with its parts along each of some orthonormal vectors taken out.
export function without(vector: number[], orthonormal: number[][]): number[] {
  const u = vector.slice();
  for (const p of orthonormal) {
    let d = 0;
    for (let i = 0; i < u.length; i++) d += u[i] * p[i];
    for (let i = 0; i < u.length; i++) u[i] -= d * p[i];
  }
  return u;
}

// What's left of an orthonormal basis once some directions are taken out, as an orthonormal
// basis: `taken` are orthonormal, in the basis's own coordinates. Householder reflections take
// each of them to one of the first axes in turn (as in a QR factorization), the basis reflected
// with them; the rest of the reflected basis spans what's left. Far less work than finding
// what's left by an eigen-solve, when few are taken.
export function withoutDirections(basis: number[][], taken: number[][]): number[][] {
  const m = basis.length;
  const rows = basis.map((r) => r.slice());
  const t = taken.map((v) => v.slice());
  for (let e = 0; e < t.length; e++) {
    // The reflection I − 2 h hᵀ / hᵀh, in coordinates e on, taking t[e] to ±axis e.
    const h = new Array(m).fill(0);
    let norm = 0;
    for (let i = e; i < m; i++) {
      h[i] = t[e][i];
      norm += h[i] * h[i];
    }
    h[e] += t[e][e] >= 0 ? Math.sqrt(norm) : -Math.sqrt(norm);
    const hh = dot(h, h);
    if (!(hh > 0)) continue;
    for (let f = e + 1; f < t.length; f++) {
      const s = (2 * dot(h, t[f])) / hh;
      for (let i = e; i < m; i++) t[f][i] -= s * h[i];
    }
    // The basis times the reflection: each vector j less 2 h_j / hᵀh of Σ h_i basis_i.
    const bh = combine(rows, h);
    for (let j = e; j < m; j++) {
      if (h[j] === 0) continue;
      const s = (2 * h[j]) / hh;
      const row = rows[j];
      for (let x = 0; x < row.length; x++) row[x] -= s * bh[x];
    }
  }
  return rows.slice(t.length);
}

// What a test may watch: each call of the kernels below, with what it was given, so that a test
// can run an old kernel and the new one on the same real inputs (tests/kernels.test.ts).
export const kernelSpy: { on: ((kernel: string, args: unknown[]) => void) | null } = { on: null };

// The mix of `vectors` with these amounts. A product with an exact 0 is passed over, an amount of
// 0 or an entry of 0: each sum starts at +0, and adding ±0 (0 times a finite number) to +0 or to
// any other number leaves it as it was, so the sums are the same to the last bit (see sparseDot).
// Not where the amount or the vector holds something not finite (0 times it is not 0): every
// product is made then, as before. A motion's vector is mostly 0 (98% on the 9397 Logging Truck).
export function combine(vectors: number[][], amounts: number[]): number[] {
  kernelSpy.on?.('combine', [vectors, amounts]);
  const out = new Array(vectors[0]?.length ?? 0).fill(0);
  for (let i = 0; i < vectors.length; i++) {
    const v = vectors[i];
    const a = amounts[i];
    if (!Number.isFinite(a)) {
      for (let j = 0; j < v.length; j++) out[j] += a * v[j];
      continue;
    }
    if (a === 0 && allFinite(v)) continue;
    for (let j = 0; j < v.length; j++) {
      const x = v[j];
      // x of ±0, times a finite a, adds ±0: no change (see above). Not so if x is not finite.
      if (x !== 0) out[j] += a * x;
    }
  }
  return out;
}

// Each list of amounts' mix of the same `vectors`: what combine gives for each, to the last bit,
// with the vectors checked once for anything not finite and their places that are not 0 found once
// (see nonzeros), rather than for each mix. A null space's vectors mixing a list of motions are
// mostly 0, and so are the motions (chooseMotion's, 1,700 mixes a step of the 9397 Logging Truck).
export function mixes(vectors: number[][], amountsList: number[][]): number[][] {
  kernelSpy.on?.('mixes', [vectors, amountsList]);
  const places = vectors.map(nonzeros);
  if (places.some((p) => p === null)) return amountsList.map((amounts) => combine(vectors, amounts));
  const n = vectors[0]?.length ?? 0;
  return amountsList.map((amounts) => {
    const out = new Array(n).fill(0);
    for (let i = 0; i < vectors.length; i++) {
      const v = vectors[i];
      const a = amounts[i];
      if (!Number.isFinite(a)) {
        for (let j = 0; j < v.length; j++) out[j] += a * v[j];
        continue;
      }
      if (a === 0) continue;
      for (const j of places[i]!) out[j] += a * v[j];
    }
    return out;
  });
}

// Each row's dot product with each vector, z · row, summed in order: the same numbers as dot, to
// the last bit, over each row's places that are not 0 only, found once (see sparseDot). The
// vectors are checked once for anything not finite; if one holds any, or a row does, it's as
// before, every product made.
export function dotsWith(rows: number[][], vectors: number[][]): number[][] {
  kernelSpy.on?.('dotsWith', [rows, vectors]);
  const finite = vectors.every(allFinite);
  return rows.map((row) => {
    const places = finite ? nonzeros(row) : null;
    return vectors.map((z) => {
      if (!places) return dot(z, row);
      let sum = 0;
      for (let i = 0; i < places.length; i++) sum += z[places[i]] * row[places[i]];
      return sum;
    });
  });
}

export function allFinite(v: number[]): boolean {
  for (let j = 0; j < v.length; j++) if (!Number.isFinite(v[j])) return false;
  return true;
}

// The x with  a · x = b  for a small symmetric a, ignoring directions with eigenvalues below
// `tiny` (least squares, if a is singular).
export function solveSymmetric(a: number[][], b: number[], tiny: number): number[] {
  if (a.length === 0) return [];
  const { values, vectors } = symmetricEigen(a);
  const x = new Array(a.length).fill(0);
  vectors.forEach((v, e) => {
    if (values[e] <= tiny) return;
    const amount = v.reduce((sum, vi, i) => sum + vi * b[i], 0) / values[e];
    v.forEach((vi, i) => (x[i] += amount * vi));
  });
  return x;
}

// The x with  a · x = b  for a symmetric a whose eigenvalues are all above 0, by Cholesky's method
// (a = L Lᵀ); null if a pivot comes to 0 or less, or to nothing finite. L is kept row after row.
export function choleskySolve(a: number[][], b: number[]): number[] | null {
  const n = a.length;
  const l = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    const row = a[i];
    const at = i * n;
    for (let j = 0; j <= i; j++) {
      const other = j * n;
      let sum = row[j];
      for (let k = 0; k < j; k++) sum -= l[at + k] * l[other + k];
      if (j < i) l[at + j] = sum / l[other + j];
      else if (sum > 0 && Number.isFinite(sum)) l[at + i] = Math.sqrt(sum);
      else return null;
    }
  }
  const x = b.slice();
  for (let i = 0; i < n; i++) {
    let sum = x[i];
    for (let k = 0; k < i; k++) sum -= l[i * n + k] * x[k];
    x[i] = sum / l[i * n + i];
  }
  for (let i = n - 1; i >= 0; i--) {
    x[i] /= l[i * n + i];
    for (let k = 0; k < i; k++) x[k] -= l[i * n + k] * x[i];
  }
  return x;
}

// The dot products of each of `rows` with each of `columns`, x · z, summed in order: the same
// numbers as dot gives, to the last bit, but over only the places where both are not 0 (see
// sparseDot), and for a Gram matrix of a list with itself, from one half (x · z and z · x are
// the same sums of the same products, x_j z_j = z_j x_j). On a big model these take much of a
// step: the costs of a tier of least motion, three for each body a motion turns, are mostly 0
// (the 9397 Logging Truck's 426 bodies, 2026-11-20). A vector holding something not finite (0
// times it is not 0) has its products made as before, every one.
export function gramOf(rows: number[][], columns: number[][]): number[][] {
  kernelSpy.on?.('gramOf', [rows, columns]);
  const same = columns === rows;
  const ofRows = rows.map(nonzeros);
  const ofColumns = same ? ofRows : columns.map(nonzeros);
  const out = rows.map(() => new Array<number>(columns.length));
  for (let i = 0; i < rows.length; i++) {
    for (let j = same ? i : 0; j < columns.length; j++) {
      const [a, b] = [ofRows[i], ofColumns[j]];
      out[i][j] = a && b ? sparseDot(rows[i], a, columns[j], b) : dot(rows[i], columns[j]);
      if (same) out[j][i] = out[i][j];
    }
  }
  return out;
}

// The least pivot of Cholesky's method on a matrix of dot products, as a fraction of its largest entry; 0 where it is not positive.
function leastPivot(a: number[][]): number {
  const n = a.length;
  const low = a.map((_, i) => new Float64Array(i + 1));
  const unit = a.reduce((q, row, i) => Math.max(q, row[i]), 0);
  let least = Infinity;
  for (let i = 0; i < n; i++) {
    const x = low[i];
    for (let j = 0; j <= i; j++) {
      const y = low[j];
      let sum = a[i][j];
      for (let k = 0; k < j; k++) sum -= x[k] * y[k];
      if (j < i) x[j] = sum / y[j];
      else {
        if (!(sum > 0)) return 0;
        least = Math.min(least, sum);
        x[i] = Math.sqrt(sum);
      }
    }
  }
  return unit > 0 ? least / unit : 0;
}

function dotTight(x: ArrayLike<number>, y: ArrayLike<number>): number {
  let sum = 0;
  for (let k = 0; k < x.length; k++) sum += x[k] * y[k];
  return sum;
}

function addTight(to: Float64Array, x: Float64Array, times: number): void {
  for (let k = 0; k < to.length; k++) to[k] += times * x[k];
}

// The dot products of rows with each other, two rows by four at a time, in strips the processor's memory holds.
function gramOfTight(rows: Float64Array[]): number[][] {
  const n = rows.length;
  const c = n ? rows[0].length : 0;
  const out = rows.map(() => new Array<number>(n).fill(0));
  const STRIP = 256;
  for (let from = 0; from < c; from += STRIP) {
    const to = Math.min(c, from + STRIP);
    let i = 0;
    for (; i + 1 < n; i += 2) {
      const [x, y, X, Y] = [rows[i], rows[i + 1], out[i], out[i + 1]];
      let j = i;
      for (; j + 3 < n; j += 4) {
        const [p, q, r, s] = [rows[j], rows[j + 1], rows[j + 2], rows[j + 3]];
        let [a, b, d, e, f, g, h, l] = [0, 0, 0, 0, 0, 0, 0, 0];
        for (let k = from; k < to; k++) {
          const v = x[k];
          const w = y[k];
          a += v * p[k];
          b += v * q[k];
          d += v * r[k];
          e += v * s[k];
          f += w * p[k];
          g += w * q[k];
          h += w * r[k];
          l += w * s[k];
        }
        X[j] += a;
        X[j + 1] += b;
        X[j + 2] += d;
        X[j + 3] += e;
        Y[j] += f;
        Y[j + 1] += g;
        Y[j + 2] += h;
        Y[j + 3] += l;
      }
      for (; j < n; j++) {
        const p = rows[j];
        let [a, f] = [0, 0];
        for (let k = from; k < to; k++) {
          a += x[k] * p[k];
          f += y[k] * p[k];
        }
        X[j] += a;
        Y[j] += f;
      }
    }
    if (i < n) for (let k = from; k < to; k++) out[i][i] += rows[i][k] * rows[i][k];
  }
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) out[j][i] = out[i][j];
  return out;
}

// The places where a vector is not 0, in order; null if it holds something not finite.
function nonzeros(x: number[]): Int32Array | null {
  let n = 0;
  for (let j = 0; j < x.length; j++) {
    if (!Number.isFinite(x[j])) return null;
    if (x[j] !== 0) n++;
  }
  const out = new Int32Array(n);
  for (let j = 0, k = 0; j < x.length; j++) if (x[j] !== 0) out[k++] = j;
  return out;
}

// x · z over the places where one of them is not 0 (`a` and `b`, from nonzeros: the shorter is
// gone over), in order: the same sum as dot's. dot adds x_j z_j at every place; where either is 0
// (and both are finite) that product is ±0, and adding ±0 changes no sum: dot's sum starts at +0,
// adding ±0 to +0 gives +0 (to nearest, +0 + −0 = +0), and adding it to any other number gives that
// number. So the sum is never −0 to begin with, and the products left out never change it. A
// product at a place in the list may still be ±0 (the other is 0 there): it changes nothing either.
function sparseDot(x: number[], a: Int32Array, z: number[], b: Int32Array): number {
  const at = a.length <= b.length ? a : b;
  let sum = 0;
  for (let i = 0; i < at.length; i++) {
    const p = at[i];
    sum += x[p] * z[p];
  }
  return sum;
}

export function dot(x: number[], z: number[]): number {
  let sum = 0;
  for (let j = 0; j < x.length; j++) sum += x[j] * z[j];
  return sum;
}

// The eigenvalues and eigenvectors of a symmetric matrix: Householder reflections bring it to
// tridiagonal form, and the QL method with implicit shifts finds that one's (tred2 and tql2 from
// EISPACK). Plain loops on flat typed arrays, column after column, v[j * n + i] for v[i][j], as the
// inner loops go down the columns: the same numbers as row after row, a fifth to a quarter sooner at
// 300 motions. On a big model this is much of a step's work, and Jacobi's method, which this replaced, took ten times as long on the
// 8110 Unimog's 646 motions.
export function symmetricEigen(matrix: number[][]): { values: number[]; vectors: number[][] } {
  const n = matrix.length;
  const v = new Float64Array(n * n); // ends with the eigenvectors, one after another
  matrix.forEach((row, i) => row.forEach((x, j) => (v[j * n + i] = x)));
  const d = new Float64Array(n); // the eigenvalues
  const e = new Float64Array(n);
  if (n === 0) return { values: [], vectors: [] };

  // Householder: v becomes the product of the reflections, d and e the diagonal and the
  // entries next to it.
  for (let j = 0; j < n; j++) d[j] = v[j * n + n - 1];
  for (let i = n - 1; i > 0; i--) {
    let scale = 0;
    let h = 0;
    for (let k = 0; k < i; k++) scale += Math.abs(d[k]);
    if (scale === 0) {
      e[i] = d[i - 1];
      for (let j = 0; j < i; j++) {
        d[j] = v[j * n + i - 1];
        v[j * n + i] = 0;
        v[i * n + j] = 0;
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
        v[i * n + j] = f;
        g = e[j] + v[j * n + j] * f;
        for (let k = j + 1; k <= i - 1; k++) {
          g += v[j * n + k] * d[k];
          e[k] += v[j * n + k] * f;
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
        for (let k = j; k <= i - 1; k++) v[j * n + k] -= f * e[k] + g * d[k];
        d[j] = v[j * n + i - 1];
        v[j * n + i] = 0;
      }
    }
    d[i] = h;
  }
  for (let i = 0; i < n - 1; i++) {
    v[i * n + n - 1] = v[i * n + i];
    v[i * n + i] = 1;
    const h = d[i + 1];
    if (h !== 0) {
      for (let k = 0; k <= i; k++) d[k] = v[(i + 1) * n + k] / h;
      for (let j = 0; j <= i; j++) {
        let g = 0;
        for (let k = 0; k <= i; k++) g += v[(i + 1) * n + k] * v[j * n + k];
        for (let k = 0; k <= i; k++) v[j * n + k] -= g * d[k];
      }
    }
    for (let k = 0; k <= i; k++) v[(i + 1) * n + k] = 0;
  }
  for (let j = 0; j < n; j++) {
    d[j] = v[j * n + n - 1];
    v[j * n + n - 1] = 0;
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
          const at = i * n;
          const next = at + n;
          for (let k = 0; k < n; k++) {
            h = v[next + k];
            v[next + k] = s * v[at + k] + c * h;
            v[at + k] = c * v[at + k] - s * h;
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
    vectors: Array.from({ length: n }, (_, col) => Array.from(v.subarray(col * n, (col + 1) * n))),
  };
}

// The smallest x with  rows · x = values, or if they can't all hold (a model whose positions
// are rounded off can't always close its loops exactly), close to the smallest that comes
// closest: the x minimizing |rows · x - values|² + δ|x|², with δ tiny, which keeps rows that
// nearly repeat others (two joints in a loop that each keep the same body from tipping) from
// asking for huge motions. Each row is scaled to length 1 first, so that where rows can't all
// hold, rows about turning count as much as rows about moving (in LDU, whose numbers run
// larger); weighed by their raw sizes, a single-cylinder engine's piston tips a little further
// out of line with every step. Solved by QR on the rows themselves, rather than on rows · rowsᵀ,
// which would square their rounding errors (see leastSquares). `order` is the order to take
// x's places in (see leastSquares), all of them, by default in turn. `weights`, if given, says
// how much more some rows count than others, after scaling (see DRIVE_WEIGHT).
export function dampedSolution(rows: Row[], values: number[], order?: number[], weights?: number[]): number[] | null {
  if (rows.length === 0) return null;
  const n = rows[0].length;
  // Each row scaled to length 1, so that rows of turning and of moving count alike. Rows next
  // to nothing long are left out: the tree already keeps them (their length is rounding).
  // Plain loops below: the same sums and products, in the same order, without a function call
  // for each entry (a big model's rows are long, and this runs in every round of a step).
  const lengths = rows.map((row) => {
    let sum = 0;
    for (let j = 0; j < row.length; j++) sum += row[j] * row[j];
    return Math.sqrt(sum);
  });
  const longest = Math.max(...lengths);
  const kept = rows.flatMap((_, i) => (lengths[i] > 1e-9 * longest ? [i] : []));
  if (kept.length === 0) return null;
  const weight = (i: number) => (weights?.[i] ?? 1) / lengths[i];
  return leastSquares(
    kept.map((i) => {
      const w = weight(i);
      const row = rows[i];
      const out = new Array<number>(row.length);
      for (let j = 0; j < row.length; j++) out[j] = row[j] * w;
      return out;
    }),
    kept.map((i) => values[i] * weight(i)),
    Math.sqrt(1e-13),
    order ?? Array.from({ length: n }, (_, i) => i),
  );
}

// The x minimizing |a · x - b|² + (damping · |x|)², by QR: Givens rotations, taking in a row
// at a time (the damping first, as rows of their own), each rotated against the rows taken in
// so far, place by place in `order`, until it's either all zero or the first with something
// in its place. Rows in the tree's coordinates are mostly zeros: a row about one joint moves
// only that joint's bodies, and so has something only in the places of their joints, and of
// those they turn on, back to the root. Taken deepest first (see treeBasis), roots last, the
// rows stay that way as they're rotated, and only what's not zero is worked on: far less work
// than reflecting whole columns (Householder), and as accurate.
export function leastSquares(a: number[][], b: number[], damping: number, order: number[]): number[] {
  const k = order.length;
  // The rows taken in so far: row p has p as its first place, in `order`'s positions.
  const r: Float64Array[] = Array.from({ length: k }, (_, p) => {
    const row = new Float64Array(k);
    row[p] = damping;
    return row;
  });
  const used: number[][] = Array.from({ length: k }, (_, p) => [p]); // the positions where each isn't zero, in order
  const rb = new Float64Array(k);
  const position = new Int32Array(k);
  order.forEach((place, p) => (position[place] = p));
  // The positions in either of two ordered lists, in order.
  const union = (x: number[], y: number[]) => {
    const out: number[] = [];
    let i = 0;
    let j = 0;
    while (i < x.length && j < y.length) {
      if (x[i] < y[j]) out.push(x[i++]);
      else if (x[i] > y[j]) out.push(y[j++]);
      else {
        out.push(x[i++]);
        j++;
      }
    }
    while (i < x.length) out.push(x[i++]);
    while (j < y.length) out.push(y[j++]);
    return out;
  };
  const w = new Float64Array(k);
  a.forEach((row, i) => {
    let nonzero: number[] = [];
    for (let place = 0; place < row.length; place++) {
      if (row[place] === 0) continue;
      w[position[place]] = row[place];
      nonzero.push(position[place]);
    }
    nonzero.sort((x, y) => x - y);
    let wb = b[i];
    while (nonzero.length) {
      const p = nonzero[0];
      if (w[p] === 0) {
        nonzero.shift();
        continue;
      }
      // Rotate row p and this one so that this one's p becomes zero.
      const rp = r[p];
      const h = Math.hypot(rp[p], w[p]);
      const c = rp[p] / h;
      const s = w[p] / h;
      const both = union(used[p], nonzero);
      for (const q of both) {
        const x = rp[q];
        const y = w[q];
        rp[q] = c * x + s * y;
        w[q] = c * y - s * x;
      }
      const x = rb[p];
      rb[p] = c * x + s * wb;
      wb = c * wb - s * x;
      w[p] = 0;
      used[p] = both;
      nonzero = both.slice(1);
    }
    for (const q of nonzero) w[q] = 0;
  });
  // Back substitution.
  const y = new Float64Array(k);
  for (let p = k - 1; p >= 0; p--) {
    let sum = rb[p];
    for (const q of used[p]) if (q > p) sum -= r[p][q] * y[q];
    y[p] = sum / r[p][p];
  }
  const x = new Array(k).fill(0);
  order.forEach((place, p) => (x[place] = y[p]));
  return x;
}

// A row of the equations on the bodies' motions (6 numbers for each body), kept as its places and
// values rather than as a list of every number: a row is about two bodies or so, of hundreds (a
// big model's rows were lists of 2,500 numbers, nearly all 0, made and gone over in every round
// of a step). It is written as a list was: add, sub and set do what row[i] += v, row[i] -= v and
// row[i] = v did, starting from 0. A place not written reads 0. Those reading it (inBasis, and
// buildEquations' rows on held bodies only) go over its places in order and pass 0s, as they
// passed them in a list: so they see the same numbers, to the last bit. (A place that comes to
// 0, of either sign, is passed either way; and a 0, of either sign, added to a number that is not
// 0 changes nothing, so where a list started at +0 and this starts at nothing makes no difference
// to any number that is not 0.)
export class BodyRow {
  private readonly at = new Map<number, number>();
  constructor(readonly n: number) {}
  add(i: number, v: number) {
    this.at.set(i, (this.at.get(i) ?? 0) + v);
  }
  sub(i: number, v: number) {
    this.at.set(i, (this.at.get(i) ?? 0) - v);
  }
  set(i: number, v: number) {
    this.at.set(i, v);
  }
  get(i: number): number {
    return this.at.get(i) ?? 0;
  }
  // The places written, in order, and their values.
  entries(): [number, number][] {
    return [...this.at].sort((x, y) => x[0] - y[0]);
  }
  // A row made entry by entry from rows (a list's rows.map((x, k) => x - other[k]) and the like):
  // f of their values at each place any of them has, in order, with 0 where one has none. Where
  // none has a place, a list got f of 0s, which for the sums and differences these are is 0.
  static elementwise(n: number, rows: BodyRow[], f: (values: number[]) => number): BodyRow {
    const places = new Set<number>();
    for (const row of rows) for (const i of row.at.keys()) places.add(i);
    const out = new BodyRow(n);
    for (const i of [...places].sort((x, y) => x - y)) out.set(i, f(rows.map((row) => row.get(i))));
    return out;
  }
  // Its dot product with a motion vector, over its places in order, passing 0s, as
  // for (c...) if (row[c] !== 0) rate += row[c] * motion[c] went over a list: the same sum.
  dotDense(z: number[]): number {
    let sum = 0;
    for (const [i, v] of this.entries()) if (v !== 0) sum += v * z[i];
    return sum;
  }
  // As a list of every number (for what still wants one).
  dense(): number[] {
    const out = new Array<number>(this.n).fill(0);
    for (const [i, v] of this.at) out[i] = v;
    return out;
  }
}

// Equation rows (on motion vectors) as rows on coordinates in a basis (see treeBasis).
export function inBasis(rows: (Row | BodyRow)[], basis: number[][]): Row[] {
  const q = basis[0]?.length ?? 0;
  const support = supportOf(basis);
  if (written.length < q) written = new Int32Array(q);
  return rows.map((row) => {
    const out = new Array(q).fill(0);
    // The places written (see placesOf): every other one holds the +0 it started with. A place is
    // noted the first time this row writes it: `written` holds, for each place, the last row that did.
    const places: number[] = [];
    if (++rowCount === 2 ** 31 - 1) {
      written.fill(0);
      rowCount = 1;
    }
    const me = rowCount;
    // Its places in order, as the list's were gone over: the same sums. (Written out twice, for a row
    // kept as its places and one as a list, rather than in a function made for each row.)
    if (row instanceof BodyRow) {
      for (const [i, x] of row.entries()) {
        if (x === 0) continue;
        const b = basis[i];
        const at = support[i];
        for (let a = 0; a < at.length; a++) {
          const c = at[a];
          out[c] += x * b[c];
          if (written[c] === me) continue;
          written[c] = me;
          places.push(c);
        }
      }
    } else {
      for (let i = 0; i < row.length; i++) {
        const x = row[i];
        if (x === 0) continue;
        const b = basis[i];
        const at = support[i];
        for (let a = 0; a < at.length; a++) {
          const c = at[a];
          out[c] += x * b[c];
          if (written[c] === me) continue;
          written[c] = me;
          places.push(c);
        }
      }
    }
    placesOf.set(out, places);
    return out;
  });
}
// For each place, the last row inBasis wrote it in (see inBasis): one list for every call, where each
// row had a list of marks of its own, made and dropped (the 42083's steps on the working set took 8%
// longer for those, decision 290).
let written = new Int32Array(0);
let rowCount = 0;

// The places of a row inBasis made that may not be 0, for nullSpace to go over those only: every other
// place holds +0. Kept beside the row, for as long as the row is; a row changed after inBasis made it
// must not be given to nullSpace (none is: the rows are made for it, or read). KINEBRICK_CHECK_PLACES=1
// checks that it holds: nullSpace goes over every place of such a row as well, and throws on one that
// isn't +0 and isn't among its places (see checkPlaces).
const placesOf = new WeakMap<Row, number[]>();

// A row inBasis made: its places that may not be 0 (see placesOf), in order, low to high, as dot
// goes over a row; null for a row inBasis didn't make. Its dot product with a vector holding only
// finite numbers, summed over these only, is dot's to the last bit (the products left out are ±0,
// see sparseDot).
export function sortedPlaces(row: Row): Int32Array | null {
  const places = placesOf.get(row);
  return places ? Int32Array.from(places).sort() : null;
}
const checkingPlaces = () => typeof process !== 'undefined' && process.env?.KINEBRICK_CHECK_PLACES === '1';

// The motion vector with these coordinates in a basis (see treeBasis).
export function fromBasis(z: number[], basis: number[][]): number[] {
  const support = supportOf(basis);
  return basis.map((b, i) => {
    let sum = 0;
    for (const c of support[i]) sum += b[c] * z[c];
    return sum;
  });
}

// For each row of a basis, the columns where it isn't 0: a big model's tree basis is mostly 0s
// (a joint moves only the bodies beyond it), so going over only these makes the sums above many
// times faster, and leaves them just as they were.
const supports = new WeakMap<number[][], Int32Array[]>();
export function supportOf(basis: number[][]): Int32Array[] {
  let support = supports.get(basis);
  if (!support) {
    support = basis.map((row) => {
      let count = 0;
      for (let c = 0; c < row.length; c++) if (row[c] !== 0) count++;
      const places = new Int32Array(count);
      for (let c = 0, k = 0; c < row.length; c++) if (row[c] !== 0) places[k++] = c;
      return places;
    });
    supports.set(basis, support);
  }
  return support;
}

// Whether every row of a basis holds only finite numbers, worked out once a basis (as supportOf).
const finiteBases = new WeakMap<number[][], boolean>();
function basisFinite(basis: number[][]): boolean {
  let finite = finiteBases.get(basis);
  if (finite === undefined) {
    finite = basis.every(allFinite);
    finiteBases.set(basis, finite);
  }
  return finite;
}

// Rows `list` of a basis times z: for each, the sum over the row's places that are not 0 (supportOf),
// in order, of row_c z_c. Where z has fewer places that are not 0, the sum goes over those: the same
// sum to the last bit, the products left out on either side being ±0 (see sparseDot), as long as
// both hold only finite numbers (z is checked here, a basis once).
export function rowsTimes(basis: number[][], list: ArrayLike<number>, z: number[]): number[] {
  const support = supportOf(basis);
  const zPlaces = basisFinite(basis) ? nonzeros(z) : null;
  const out = new Array<number>(list.length);
  for (let l = 0; l < list.length; l++) {
    const i = list[l];
    const row = basis[i];
    const own = support[i];
    let sum = 0;
    if (zPlaces && zPlaces.length < own.length) {
      for (let p = 0; p < zPlaces.length; p++) sum += row[zPlaces[p]] * z[zPlaces[p]];
    } else {
      for (let p = 0; p < own.length; p++) sum += row[own[p]] * z[own[p]];
    }
    out[l] = sum;
  }
  return out;
}

// The same vectors made orthonormal (unit length, at right angles to each other), by
// Gram-Schmidt. Plain loops: this runs many times a step.
//
// Each vector found is kept with its places that are not 0, and each new one is taken against it
// over those places only: the same numbers to the last bit. Its dot product with the new one (a
// sum from +0) leaves out only products with a 0 (see sparseDot); the new one's entries less d times
// it leave out only subtractions of ±0, which change nothing but a −0 (−0 − −0 = +0): the new one's
// places holding −0 are listed, and there each subtraction is made. A new one holding anything
// not finite, or coming to (an overflow), is made as before from there on. Its length is summed
// over every place, as before.
export function orthonormalize(vectors: number[][], tiny = EPSILON): number[][] {
  kernelSpy.on?.('orthonormalize', [vectors, tiny]);
  const result: number[][] = [];
  const places: (Int32Array | null)[] = [];
  for (const v of vectors) {
    const n = v.length;
    // Worked as before (every product and subtraction) once it holds anything not finite.
    let plain = false;
    // Its places that hold −0: there a subtraction of ±0 can make +0 (−0 − −0), so each is made.
    let zeros: number[] = [];
    for (let i = 0; i < n; i++) {
      const x = v[i];
      if (!Number.isFinite(x)) {
        plain = true;
        break;
      }
      if (x === 0 && 1 / x < 0) zeros.push(i);
    }
    const u = v.slice();
    for (let r = 0; r < result.length; r++) {
      const b = result[r];
      const at = places[r];
      if (plain || !at) {
        let d = 0;
        for (let i = 0; i < n; i++) d += u[i] * b[i];
        for (let i = 0; i < n; i++) u[i] -= d * b[i];
        continue;
      }
      let d = 0;
      for (let p = 0; p < at.length; p++) d += u[at[p]] * b[at[p]];
      if (!Number.isFinite(d)) {
        for (let i = 0; i < n; i++) u[i] -= d * b[i];
        plain = true;
        continue;
      }
      for (let p = 0; p < at.length; p++) {
        const i = at[p];
        u[i] -= d * b[i];
        if (!Number.isFinite(u[i])) plain = true;
      }
      // Where b is 0 the subtraction is of ±0: it changes only a −0, so only those are made. No
      // new −0 comes (x − x is +0, +0 − ±0 is +0), so the list only gets shorter.
      if (zeros.length) {
        for (const i of zeros) if (b[i] === 0) u[i] -= d * b[i];
        zeros = zeros.filter((i) => u[i] === 0 && 1 / u[i] < 0);
      }
    }
    let len = 0;
    for (let i = 0; i < n; i++) len += u[i] * u[i];
    len = Math.sqrt(len);
    if (len > tiny) {
      for (let i = 0; i < n; i++) u[i] /= len;
      result.push(u);
      places.push(nonzeros(u));
    }
  }
  return result;
}

// Thrown where the rows of a null space hold a value that is not finite (NaN or ±∞), or come to one:
// no sum makes sense of it, and on a NaN the rook pivoting never settled (a NaN is never as large as
// itself). The step that met it is refused (see Kinematics.refuseNotFinite; decision 280).
export class NotFinite extends Error {}

// With KINEBRICK_CHECK_PLACES=1: that every place of a row inBasis made holds +0 but its places (see
// placesOf), else an error naming the first that doesn't. Off, nullSpace trusts them.
function checkPlaces(r: Row, known: number[], n: number) {
  const listed = new Set(known);
  for (let k = 0; k < n; k++) {
    if (listed.has(k) || Object.is(r[k], 0)) continue;
    throw new Error(`a row's places, noted as inBasis made it, leave out place ${k}, which holds ${r[k]}: the row was written into after inBasis`);
  }
}

// The solutions x of  rows · x = 0,  as a list of independent vectors (Gauss-Jordan elimination).
// Plain loops on typed arrays: this runs many times a step. Each row's places that may not be 0, and
// each column's rows that may not be 0 there, are kept, so that the searches and the elimination go
// over those only: a step's rows have a few places each out of hundreds (decision 277). A row inBasis
// made comes with its places (see placesOf), and isn't gone over whole. The pivots, and every sum,
// are those of the plain elimination (the test keeps it, oldNullSpace).
export function nullSpace(rows: Row[], n: number, cut = RANK_TOLERANCE): number[][] {
  kernelSpy.on?.('nullSpace', [rows, n]);
  // Each row as a line: its numbers; its places that may not be 0 (all those that aren't, and some
  // that came to 0), with a mark for each, so that the search for a row's largest goes over these only;
  // where it stands among the rows; and whether it was found to have nothing left above
  // RANK_TOLERANCE (a row that depends on others), until it next changes: the search everywhere left
  // (below) skips it, as it can't be chosen. A row's entries left only get fewer, as columns are used,
  // so it stays tiny until taking a pivot row from it changes it. Without this, a big model's search
  // went over its dependent rows again for every pivot, and took most of a step. Taking a pivot row
  // from a row changes only the pivot row's places, which are added.
  const checking = checkingPlaces();
  const lines = rows.map((r, i) => {
    const x = new Float64Array(n);
    const list: number[] = [];
    const mark = new Uint8Array(n);
    const known = placesOf.get(r);
    if (known && checking) checkPlaces(r, known, n);
    if (known) {
      // Every other place holds +0 (see inBasis), as the copy would.
      for (const k of known) {
        const v = r[k];
        x[k] = v;
        if (v === 0) continue;
        if (!Number.isFinite(v)) throw new NotFinite(`a null space's row holds ${v}`);
        list.push(k);
        mark[k] = 1;
      }
    } else {
      for (let k = 0; k < n; k++) {
        const v = r[k];
        x[k] = v;
        if (v === 0) continue;
        if (!Number.isFinite(v)) throw new NotFinite(`a null space's row holds ${v}`);
        list.push(k);
        mark[k] = 1;
      }
    }
    return { x, list, mark, at: i, tiny: false };
  });
  type Line = (typeof lines)[number];
  const pivotColumns: number[] = [];
  const used = new Uint8Array(n);
  // The first column not used yet: a row's largest is looked for from it, in the order and with the
  // comparisons it always was (going over every column and passing the used ones).
  let first = 0;
  // Each column's lines that may not be 0 there: those whose places list it, each once (its mark),
  // listed still when its entry there comes to 0.
  const inColumn: Line[][] = Array.from({ length: n }, () => []);
  for (const line of lines) for (const k of line.list) inColumn[k].push(line);
  for (let r = 0; r < lines.length; r++) {
    // Pivot on an entry that's the largest in both its row and its column ("rook pivoting"),
    // for accuracy: picking only down a column lets rounding errors grow until an equation
    // implied by the others looks independent. If that finds nothing, look everywhere left.
    // The first column left, unless a later one is larger (strictly): of the largest, the first. The
    // same as going over every column left in order: a 0 is never larger than anything, and NaN
    // neither, so only the row's places that may not be 0 can take over from the first column left,
    // and of two as large the earlier wins whichever order they come in.
    while (first < n && used[first]) first++;
    const largestInRow = (i: number) => {
      if (first >= n) return -1;
      const { x, list } = lines[i];
      let best = first;
      for (const k of list) {
        if (used[k] || k === best) continue;
        const v = Math.abs(x[k]);
        const w = Math.abs(x[best]);
        if (v > w || (v === w && k < best)) best = k;
      }
      return best;
    };
    // Of the rows from r on, the first with the largest entry in column k: r, unless a later row's
    // is larger (strictly). The same as going down every row in order: a 0 is never larger than
    // anything, nor NaN, so only the rows listed in the column can take over from r, and of two as
    // large the earlier wins whichever order they come in.
    const largestInColumn = (k: number) => {
      let best = r;
      let most = Math.abs(lines[r].x[k]);
      for (const line of inColumn[k]) {
        const i = line.at;
        if (i <= r) continue;
        const v = Math.abs(line.x[k]);
        if (v > most || (v === most && best !== r && i < best)) [best, most] = [i, v];
      }
      return best;
    };
    let best = r;
    let c = largestInRow(r);
    if (c < 0) break;
    for (;;) {
      const i = largestInColumn(c);
      const k = largestInRow(i);
      const done = Math.abs(lines[i].x[k]) <= Math.abs(lines[i].x[c]);
      // Neither larger nor not: a NaN, come of sums too large for a number (finite rows can overflow).
      if (!done && !(Math.abs(lines[i].x[k]) > Math.abs(lines[i].x[c]))) throw new NotFinite('a null space came to NaN');
      best = i;
      if (done) break;
      c = k;
    }
    if (Math.abs(lines[best].x[c]) < cut) {
      for (let i = r; i < lines.length; i++) {
        if (lines[i].tiny) continue;
        const k = largestInRow(i);
        if (Math.abs(lines[i].x[k]) < cut) lines[i].tiny = true;
        if (Math.abs(lines[i].x[k]) > Math.abs(lines[best].x[c])) [best, c] = [i, k];
      }
      if (Math.abs(lines[best].x[c]) < cut) break;
    }
    used[c] = 1;
    [lines[r], lines[best]] = [lines[best], lines[r]];
    lines[r].at = r;
    lines[best].at = best;
    const pivotLine = lines[r];
    const row = pivotLine.x;
    const pivot = row[c];
    // The pivot row's nonzero entries: the only columns taking it from another row changes.
    // (Found among its places that may not be 0, the order of no matter: each is worked on its own.)
    const nonzero: number[] = [];
    for (const k of pivotLine.list) {
      if (row[k] === 0) continue;
      row[k] /= pivot;
      nonzero.push(k);
    }
    // The other rows with an entry in the pivot column: those listed in it (each row is worked on
    // its own, so in whatever order). A place a row gains lists it in that column too; never in
    // column c itself, where every row taken is listed already.
    for (const line of inColumn[c]) {
      const other = line.x;
      if (line === pivotLine || other[c] === 0) continue;
      const factor = other[c];
      if (Math.abs(factor) < ROUNDED) {
        other[c] = 0;
        continue;
      }
      const { mark, list } = line;
      for (const k of nonzero) {
        other[k] -= factor * row[k];
        if (mark[k]) continue;
        mark[k] = 1;
        list.push(k);
        inColumn[k].push(line);
      }
      line.tiny = false;
    }
    pivotColumns.push(c);
  }
  const basis: number[][] = [];
  for (let free = 0; free < n; free++) {
    if (used[free]) continue;
    const x = new Array(n).fill(0);
    x[free] = 1;
    pivotColumns.forEach((pc, row) => {
      x[pc] = -lines[row].x[free];
    });
    basis.push(x);
  }
  return basis;
}
