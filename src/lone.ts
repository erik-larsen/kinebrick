// Lone joints (decision 632: the speed-and-feel plan's stage 2): a turning or sliding joint whose
// side away from the ground ties to nothing but through it. Taken out of the tie graph (below), it
// leaves its two bodies apart, and one side, the far side, holds no frame and no tyre on the
// ground. A drag of such a joint moves the far side and nothing else: its working set is the far
// side's columns, with no ring (see Kinematics.loneGrab). A far side of one body turns about the
// joint or slides along it as one: a set of one column.
//
// The tie graph: a node for each body and one for the ground, and an edge for each of
// - every joint, of any kind (a slide the air holds is its joint);
// - each gear mesh (spur, bevel, crown, worm, rack), between its gears' bodies;
// - each coupling (universal joint, CV joint, train coupling);
// - each loop (chain, track, rubber band): every wheel's body and mount, to the first wheel's body;
// - each string: its drum and mount, its start, its pulleys and their mounts, its end and its hook;
// - each resting body, to each body it may rest on;
// - each screw (a linear actuator), its input to its piston;
// - each stepper, its wheel to its pawl and the pawl to its carriers; each kicker, its arm to its
//   wheel; each pin wheel, to the ground (the paddle that strikes it is found as it turns);
// - each pair of train wheels on rails, to the ground (the track);
// - each frame to the ground, and each tyre on the ground (Kinematics.contactTreads) to the ground.
// A lone joint is a bridge of that graph; a bridge is in every tree that spans the graph, so it is a
// joint of the solver's tree too, and its far side is its child's subtree there.

import type { Mechanism } from './mechanism.ts';

// The tie graph's edges (see above): node n is the ground; each edge's joint, or -1.
export function tieGraph(mech: Mechanism, frames: number[], treadBodies: number[]): { from: number[]; to: number[]; jointOf: number[] } {
  const n = mech.bodies.length;
  const ground = n;
  const from: number[] = [];
  const to: number[] = [];
  const jointOf: number[] = []; // each edge's joint, or -1
  const tie = (a: number | undefined | null, b: number | undefined | null, joint = -1) => {
    if (a === undefined || a === null || b === undefined || b === null || a < 0 || b < 0 || a === b) return;
    from.push(a);
    to.push(b);
    jointOf.push(joint);
  };
  mech.joints.forEach((j, k) => tie(j.bodyA, j.bodyB, k));
  for (const m of mech.meshes) tie(mech.gears[m.gearA].body, mech.gears[m.gearB].body);
  for (const c of mech.couplings) tie(c.bodyA, c.bodyB);
  for (const loop of mech.loops) {
    const first = loop.wheels[0]?.body;
    for (const w of loop.wheels) {
      tie(first, w.body);
      tie(first, w.mount);
    }
  }
  for (const s of mech.strings) {
    const bodies = [s.drum?.body, s.drum?.mount, s.start?.body, ...s.pulleys.flatMap((p) => [p.body, p.mount]), s.end.body, s.hook?.body];
    for (const b of bodies) tie(bodies[0] ?? s.end.body, b);
  }
  for (const { ends } of mech.cables ?? []) for (const e of ends) for (const b of [e.body, e.mount]) tie(ends[0].body, b);
  for (const r of mech.rests) for (const on of r.on) tie(r.body, on.body);
  for (const c of mech.caught ?? []) for (const rod of c.rods) tie(c.arm, rod);
  for (const s of mech.screws) tie(s.input, s.piston);
  for (const s of mech.steppers ?? []) {
    tie(s.wheel, s.pawl);
    for (const c of s.carriers) tie(s.pawl, c);
  }
  for (const k of mech.kickers ?? []) tie(k.arm, k.wheel);
  for (const p of mech.pinWheels ?? []) tie(p.wheel, ground);
  for (const r of mech.riders ?? []) tie(r.body, ground);
  for (const f of frames) tie(f, ground);
  for (const b of treadBodies) tie(b, ground);
  return { from, to, jointOf };
}

// Each lone joint (not a ball), with the bodies on its far side.
export function loneJoints(mech: Mechanism, frames: number[], treadBodies: number[]): Map<number, number[]> {
  const n = mech.bodies.length;
  const ground = n;
  const { from, to, jointOf } = tieGraph(mech, frames, treadBodies);
  const edgesOf: number[][] = Array.from({ length: n + 1 }, () => []);
  from.forEach((a, e) => {
    edgesOf[a].push(e);
    edgesOf[to[e]].push(e);
  });
  // Bridges, by a depth-first walk from the ground (Tarjan's low points), without recursion. A body
  // the walk from the ground doesn't reach (a part tied to nothing) is walked from itself.
  const order = new Array<number>(n + 1).fill(-1);
  const low = new Array<number>(n + 1).fill(0);
  const last = new Array<number>(n + 1).fill(0); // the highest order in each body's subtree
  let count = 0;
  const lone = new Map<number, number[]>();
  const byOrder: number[] = [];
  const bridges: { joint: number; child: number; rooted: boolean }[] = [];
  for (const start of [ground, ...Array.from({ length: n }, (_, b) => b)]) {
    if (order[start] >= 0) continue;
    const rooted = start === ground;
    const stack: { node: number; via: number; next: number }[] = [{ node: start, via: -1, next: 0 }];
    order[start] = low[start] = count++;
    byOrder.push(start);
    while (stack.length) {
      const top = stack[stack.length - 1];
      const edges = edgesOf[top.node];
      if (top.next < edges.length) {
        const e = edges[top.next++];
        if (e === top.via) continue;
        const other = from[e] === top.node ? to[e] : from[e];
        if (order[other] < 0) {
          order[other] = low[other] = count++;
          byOrder.push(other);
          stack.push({ node: other, via: e, next: 0 });
        } else low[top.node] = Math.min(low[top.node], order[other]);
        continue;
      }
      stack.pop();
      last[top.node] = count - 1;
      if (!stack.length) continue;
      const parent = stack[stack.length - 1].node;
      low[parent] = Math.min(low[parent], low[top.node]);
      if (low[top.node] > order[parent] && jointOf[top.via] >= 0) bridges.push({ joint: jointOf[top.via], child: top.node, rooted });
    }
  }
  for (const { joint, child, rooted } of bridges) {
    // Walked from the ground, the child's subtree is the side without it. In a part of the model
    // the ground doesn't reach (tied to nothing), neither side is the far one: not lone.
    if (!rooted) continue;
    if (mech.joints[joint].kind === 'ball') continue;
    lone.set(joint, byOrder.slice(order[child], last[child] + 1));
  }
  return lone;
}

// A joint in a small closed linkage that hangs on a frame (decision 642, A): the tie graph's blocks
// (its biconnected parts), walked from the ground, each entered through one body, its head. Where the
// head is a frame (not the ground), the block and all that hangs below it tie to the rest of the
// model through the head alone: that is the far side, and no row ties one of its columns to a column
// outside it (decision 393's tree paths), so a drag of a joint in the block goes on the far side's
// columns, its loops closed on them, as a lone joint's drag does (see Kinematics.loneGrab). Each such
// joint (not a ball, not in a block of two bodies: those are lone), with its far side, the block's
// own bodies and whether the block ties by joints alone.
export function hangingJoints(mech: Mechanism, frames: number[], treadBodies: number[]): Map<number, { far: number[]; block: number; jointsOnly: boolean }> {
  const n = mech.bodies.length;
  const ground = n;
  const { from, to, jointOf } = tieGraph(mech, frames, treadBodies);
  const edgesOf: number[][] = Array.from({ length: n + 1 }, () => []);
  from.forEach((a, e) => {
    edgesOf[a].push(e);
    edgesOf[to[e]].push(e);
  });
  const order = new Array<number>(n + 1).fill(-1);
  const low = new Array<number>(n + 1).fill(0);
  const last = new Array<number>(n + 1).fill(0);
  const byOrder: number[] = [];
  const out = new Map<number, { far: number[]; block: number; jointsOnly: boolean }>();
  const frameSet = new Set(frames);
  let count = 0;
  const edgeStack: number[] = [];
  const stack: { node: number; via: number; next: number }[] = [{ node: ground, via: -1, next: 0 }];
  order[ground] = low[ground] = count++;
  byOrder.push(ground);
  const blocks: { head: number; child: number; edges: number[] }[] = [];
  while (stack.length) {
    const top = stack[stack.length - 1];
    const edges = edgesOf[top.node];
    if (top.next < edges.length) {
      const e = edges[top.next++];
      if (e === top.via) continue;
      const other = from[e] === top.node ? to[e] : from[e];
      if (order[other] < 0) {
        order[other] = low[other] = count++;
        byOrder.push(other);
        edgeStack.push(e);
        stack.push({ node: other, via: e, next: 0 });
      } else if (order[other] < order[top.node]) {
        low[top.node] = Math.min(low[top.node], order[other]);
        edgeStack.push(e);
      }
      continue;
    }
    stack.pop();
    last[top.node] = count - 1;
    if (!stack.length) continue;
    const parent = stack[stack.length - 1].node;
    low[parent] = Math.min(low[parent], low[top.node]);
    if (low[top.node] >= order[parent]) {
      const edges: number[] = [];
      while (edgeStack.length) {
        const e = edgeStack.pop()!;
        edges.push(e);
        if (e === top.via) break;
      }
      blocks.push({ head: parent, child: top.node, edges });
    }
  }
  for (const b of blocks) {
    if (b.head === ground || !frameSet.has(b.head)) continue;
    const bodies = new Set(b.edges.flatMap((e) => [from[e], to[e]]));
    if (bodies.size < 3) continue;
    const far = byOrder.slice(order[b.child], last[b.child] + 1);
    const jointsOnly = b.edges.every((e) => jointOf[e] >= 0);
    for (const e of b.edges) {
      const j = jointOf[e];
      if (j >= 0 && mech.joints[j].kind !== 'ball') out.set(j, { far, block: bodies.size, jointsOnly });
    }
  }
  return out;
}
