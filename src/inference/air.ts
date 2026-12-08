// Pneumatics, the reading only (decision 460, B1): the air lines a model's hoses make between its
// valves, cylinders, pumps and junctions. Nothing is driven by them yet (B2 couples a valve's
// place to its cylinders' slides).
//
// The parts, by role (data/roles.json): "air valve" (a valve's casing; its lever, "valve lever",
// a piece of its own: the complete valves are read as their pieces), "air cylinder", "air pump",
// "air junction" (a T-piece, a hose connector, a distribution block, an air tank: every port of
// it on one line), and "air hose" (the tube's skins and parts). Their ports are their nozzles:
// male connection points round all along and of a tube's bore (radius 4, the radius of a tube
// end's female point, 71533k01's).
//
// A hose joins two ports. A hose drawn as a path (LDCad's, its skin an air hose) joins the ports
// its two ends stand on: an end on a nozzle's axis (ALIGN_TOLERANCE) and no further past it than a
// tube end's socket is deep (its female point's length): the path is drawn to the end of the
// tube, which sits over the nozzle. A hose drawn as parts (its tube ends) joins the ports its
// ends fit, as the reading's own connections have them, the tube ends of one submodel being one
// hose. A hose end on no port is a near miss, kept with how far it is from the nearest nozzle, so
// that a hose drawn a little off its port is seen, not dropped. Each such end is listed once, with
// its nearest port and the distance, for a reader: it never makes a line, whatever the distance.
//
// What a hose rides with (`rides`, decision 460, B1's gate): the port its first end read on a port
// is on, its body being the hose's; a hose with no end on a port rides with the frame (-1 here).
// Never with the part nearest it: a hose so welded to a gear turned with the gear. A tube end on a
// port rides with that port's part (it fits it). Only in a model
// with a valve; elsewhere hoses are decoration as before (see decorations in rideAlong.ts).
//
// A valve's middle nozzle is its inlet; the two either side are its outlets. Each outlet's line is
// what its hoses and junctions reach: the cylinders' ports (each as extending or retracting its
// cylinder, by where the port lies along the cylinder's slide: the port nearer the rod's end
// retracts it; a cylinder with one port does both) and the pumps.

import { Vector3 } from 'three';
import type { ConnectionTable } from '../connections.ts';
import type { PlacedPart, PlacedPath } from '../ldr.ts';
import { AIR_CYLINDERS } from './airCylinders.ts';
import { ALIGN_TOLERANCE, type WorldCylinder } from './shared.ts';
import blocksJson from '../../data/air-blocks.json' with { type: 'json' };

// The 1984 distribution blocks (data/air-blocks.json, decision 566): what each of their nozzles
// carries, by the nozzle's place in the part.
const BLOCKS = (blocksJson as unknown as { blocks: Record<string, { nozzles: Record<'pump' | 'pressure' | 'suction', number[]> }> }).blocks;

export interface AirEnd {
  part: number; // the cylinder or pump
  stroke: 'extend' | 'retract' | 'both' | 'pump'; // what air at this port does to it
}

export interface AirLine {
  valve: number; // the valve's casing
  outlet: number; // 0 or 1: the outlet, 0 the one lower in the casing's own coordinates (x, then y, then z)
  ends: AirEnd[];
}

// One cylinder port's hose followed back (decision 523, B2b's tracing, read only): from the port,
// along its hose and through any junctions, to what feeds it: a valve's nozzle or a pump. Nothing
// is driven by it yet.
export interface AirTrace {
  cylinder: number; // the cylinder's part
  port: 'base' | 'rod' | 'only'; // the cylinder's port: at its base (air there extends it), at the rod's end (retracts it), or its one port (an old cylinder's, which does both)
  stroke: 'extend' | 'retract' | 'both'; // what air at this port does
  valve?: number; // the valve's casing the hose leads back to
  nozzle?: 'outlet 0' | 'outlet 1' | 'inlet'; // which of the valve's nozzles (outlets as in AirLine)
  pump?: number; // or the pump it leads back to
  via: number[]; // the junctions on the way, nearest the cylinder first
  why?: string; // where it leads to no valve or pump: why not
  offBy?: number; // LDU a hose end on the way lies outside its nozzle's zone, joined within HOSE_REACH (the most, if several)
  paired?: string; // read from the set's pairing, not a hose (see pairTraces): its source
  nozzleNotRead?: true; // paired at the valve's level only: which outlet feeds this port is not read from a page
}

// A cylinder port and the valve that feeds it, kept in a set's data where the model file draws no
// hose there (decision 525, the set's curated.airPairings): read from a page of the booklet, or from
// the file's own hose names; `nozzle` null where only which valve works which cylinder is read.
export interface AirPairing {
  cylinder: string; // "p3204 2947a", as the function lists name parts
  port: 'base' | 'rod' | 'only' | 'any'; // the cylinder's port, or 'any' for both of a two-port cylinder
  valve: string; // the valve's casing, "p1949 4694c04"
  nozzle: 'outlet 0' | 'outlet 1' | null; // which of its outlets, or null: not read
  source: string; // the page (and link), or the file's hose names
}

// The traces with each port that no hose reaches given its valve from the set's pairings: a hose
// the file draws is never overridden, and a pairing whose parts are not the model's (by number and
// name) is left out. Read only, as the traces are.
export function pairTraces(traces: AirTrace[], pairings: AirPairing[] | undefined, parts: PlacedPart[]): AirTrace[] {
  if (!pairings?.length) return traces;
  const partOf = (ref: string) => {
    const m = /^p(\d+)\s+(\S+)/.exec(ref);
    const n = m ? Number(m[1]) : -1;
    return m && parts[n] && parts[n].name.toLowerCase().replace(/\.dat$/, '') === m[2].toLowerCase().replace(/\.dat$/, '') ? n : -1;
  };
  return traces.map((t) => {
    if (t.valve !== undefined || t.pump !== undefined) return t;
    const p = pairings.find((x) => partOf(x.cylinder) === t.cylinder && (x.port === t.port || x.port === 'any'));
    const valve = p ? partOf(p.valve) : -1;
    if (!p || valve < 0) return t;
    const { why: _why, ...rest } = t;
    return { ...rest, valve, ...(p.nozzle ? { nozzle: p.nozzle } : { nozzleNotRead: true as const }), paired: p.source };
  });
}

export interface AirMiss {
  hose: string; // the path's skin, or the hose's submodel
  part: number; // the nearest port's part
  distance: number; // LDU from that port's nozzle, off its axis or past its tip
}

const PORT_ROLES = new Set(['air valve', 'air cylinder', 'air pump', 'air junction']);

// How far outside the zone a hose end may lie and still join its nozzle (decision 525 (a)), in LDU.
// The zone: within ALIGN_TOLERANCE of the nozzle's axis and no further past its tip than a tube
// end's socket is deep; outside it, an end lies hypot(off the axis - ALIGN_TOLERANCE, past - depth)
// away. Hoses placed by hand in OMR files end a little off their nozzles: in the ten pneumatic sets
// (170 hose ends, 138 joined within the zone) three ends lie 0.78 (the 8110's p2628, rod port),
// 1.56 and 1.72 LDU outside it (the 8285's p51, base and rod), each off the axis by 1.8 to 2.7 LDU,
// and the nearest other end lies 19.2 LDU outside (the 8851's, at a T-piece). An end joins within
// the reach only where no second nozzle lies within it and no other end claims the nozzle from
// nearer; how far outside it lies is kept, so that the file's fault stays seen.
export const HOSE_REACH = 4;

export function findAirLines(
  parts: PlacedPart[],
  roles: string[],
  roleList: Record<string, string>,
  table: ConnectionTable,
  cyls: WorldCylinder[],
  paths: PlacedPath[],
  pistonOf: Map<number, number> = new Map(),
): { lines: AirLine[]; misses: AirMiss[]; rides: Map<number, number>; traces: AirTrace[]; junctionRides: Map<number, number>; gates: AirGate[]; sources: AirSource[] } {
  // A tube end's bore: its radius, and how deep its socket is.
  const tubeEnd = (table.parts['71533k01.dat'] ?? []).find((c) => c.gender === 'F');
  if (!tubeEnd) return { lines: [], misses: [], rides: new Map(), traces: [], junctionRides: new Map(), gates: [], sources: [] };
  const bore = tubeEnd.secs[0].radius;
  const depth = tubeEnd.secs.reduce((s, x) => s + x.length, 0);
  const lengthOf = (c: WorldCylinder) => c.secs.reduce((s, x) => s + x.length, 0);

  // The ports: each nozzle, as a segment along its axis.
  const ports = cyls
    .filter((c) => PORT_ROLES.has(roles[c.part]) && c.gender === 'M' && c.secs.every((s) => s.shape === 'R') && c.secs.some((s) => Math.abs(s.radius - bore) < 0.5))
    .map((c, id) => ({ id, part: c.part, a: c.start.clone(), b: c.start.clone().addScaledVector(c.dir, lengthOf(c)), dir: c.dir.clone() }));
  if (!ports.length) return { lines: [], misses: [], rides: new Map(), traces: [], junctionRides: new Map(), gates: [], sources: [] };

  // Where a point lies against a nozzle: off its axis, and past it (0 within it).
  const against = (p: Vector3, q: (typeof ports)[number]) => {
    const t = p.clone().sub(q.a).dot(q.dir);
    const off = p.clone().sub(q.a).addScaledVector(q.dir, -t).length();
    const L = q.a.distanceTo(q.b);
    return { off, past: t < 0 ? -t : t > L ? t - L : 0 };
  };
  const onPort = (p: Vector3) => ports.find((q) => {
    const { off, past } = against(p, q);
    return off <= ALIGN_TOLERANCE && past <= depth;
  });
  const nearest = (p: Vector3) => {
    let best = { port: ports[0], distance: Infinity };
    for (const q of ports) {
      const { off, past } = against(p, q);
      const d = Math.hypot(off, past);
      if (d < best.distance) best = { port: q, distance: d };
    }
    return best;
  };

  // The hoses, each as the two ports it joins (or the misses of its ends).
  const hoses: [number, number][] = [];
  const misses: AirMiss[] = [];
  // A path's caps (its tube ends, parts of its submodel that are no links of it: LDCad's
  // PATH_CAP), by the submodel the path's links are in.
  const where = (p: PlacedPart) => `${p.submodel ?? ''}#${(p.within ?? []).join('/')}`;
  const pathAt = new Map<PlacedPath, string>();
  parts.forEach((p) => p.path && !pathAt.has(p.path) && pathAt.set(p.path, where(p)));
  const capsAt = new Map<string, number[]>();
  parts.forEach((p, i) => {
    if (p.path || roles[i] !== 'air hose') return;
    capsAt.set(where(p), [...(capsAt.get(where(p)) ?? []), i]);
  });
  // A cap's ends: its bore's two end points (on its nozzle, if it is on one).
  const capEnds = (i: number) => cyls.filter((c) => c.part === i && c.gender === 'F').flatMap((c) => [c.start.clone(), c.start.clone().addScaledVector(c.dir, lengthOf(c))]);
  // Each end on no port listed once: a submodel placed twice over at one place draws its hose twice.
  const missed = new Set<string>();
  const miss = (points: Vector3[], hose: string) => {
    const n = points.map(nearest).reduce((m, x) => (x.distance < m.distance ? x : m));
    const key = points.map((v) => v.toArray().map((x) => Math.round(x * 10) / 10).join(',')).join(';');
    if (!missed.has(key)) misses.push({ hose, part: n.port.part, distance: Math.round(n.distance * 10) / 10 });
    missed.add(key);
  };
  // How far outside a nozzle's zone a point lies (see HOSE_REACH).
  const outside = (p: Vector3, q: (typeof ports)[number]) => {
    const { off, past } = against(p, q);
    return Math.hypot(Math.max(0, off - ALIGN_TOLERANCE), Math.max(0, past - depth));
  };
  // The nozzles ends lie on, and those joined within the reach, with how far outside they lie; the
  // latter are weighed against each other once every hose is read (see below).
  const onExactly = new Set<number>();
  const reached: { port: number; out: number; hose: number; points: Vector3[]; name: string }[] = [];
  let reachNow: { port: number; out: number; points: Vector3[]; name: string }[] = [];
  const hoseEnd = (points: Vector3[], hose: string) => {
    const q = points.map(onPort).find((x) => x);
    if (q) {
      onExactly.add(q.id);
      return q;
    }
    // Within the reach: the nearest nozzle, where it is the only one within the reach.
    const within = ports.map((r) => ({ r, out: Math.min(...points.map((p) => outside(p, r))) })).filter((x) => x.out <= HOSE_REACH).sort((a, b) => a.out - b.out);
    if (within.length === 1) {
      reachNow.push({ port: within[0].r.id, out: within[0].out, points, name: hose });
      return within[0].r;
    }
    miss(points, hose);
    return undefined;
  };
  // A hose joining both its ends, its ends joined within the reach kept for weighing.
  const addHose = (at: ((typeof ports)[number] | undefined)[]) => {
    if (at[0] && at[1]) {
      hoses.push([at[0].id, at[1].id]);
      for (const r of reachNow) reached.push({ ...r, hose: hoses.length - 1 });
    }
    reachNow = [];
  };
  // Each hose's parts, and the port part its first end on a port is on (-1: none).
  const rides = new Map<number, number>();
  const ride = (own: number[], at: ((typeof ports)[number] | undefined)[]) => {
    const port = at.find((x) => x)?.part ?? -1;
    for (const i of own) if (!rides.has(i)) rides.set(i, port);
  };
  const used = new Set<number>();
  for (const path of paths) {
    if (path.looped || path.points.length < 2 || roleList[path.skin.replace(/^.* - /, '')] !== 'air hose') continue;
    // Its caps: of those in its submodel, the one nearest each of its ends (a submodel placed twice
    // has its caps twice over).
    const pathEnds = [path.points[0].center, path.points[path.points.length - 1].center];
    const pool = capsAt.get(pathAt.get(path) ?? '') ?? [];
    const pos = (i: number) => new Vector3().setFromMatrixPosition(parts[i].matrix);
    const caps = pool.length >= 2 ? pathEnds.map((e) => pool.reduce((m, i) => (pos(i).distanceTo(e) < pos(m).distanceTo(e) ? i : m))) : [];
    const ends: Vector3[][] = caps.length === 2 && caps[0] !== caps[1] ? caps.map(capEnds) : pathEnds.map((e) => [e]);
    caps.forEach((c) => used.add(c));
    const at = ends.map((e) => hoseEnd(e, path.skin));
    addHose(at);
    // A tube end (cap) sits on its own port, and fits it: it rides with that port's part, so that
    // the hose's far end does not tie its port's body to the first's.
    if (caps.length === 2 && caps[0] !== caps[1]) caps.forEach((c, k) => at[k] && ride([c], [at[k]]));
    ride([...caps, ...parts.flatMap((p, i) => (p.path === path ? [i] : []))], at);
  }
  // A tube drawn as one part (a pneumatic tube with its end bulges): its two bores' ends.
  parts.forEach((p, i) => {
    if (p.path || used.has(i) || roles[i] !== 'air hose') return;
    const bores = cyls.filter((c) => c.part === i && c.gender === 'F');
    if (bores.length !== 2) return;
    const at = bores.map((c) => hoseEnd([c.start.clone(), c.start.clone().addScaledVector(c.dir, lengthOf(c))], p.name));
    addHose(at);
    ride([i], at);
  });
  // Any other hose part (a path's link, a tube end of no hose read): no end on a port, but for a
  // tube end that sits on a nozzle, which rides with that nozzle's part as a hose's own cap does
  // (decision 611): else it rode with the frame, and its fit on its nozzle tied the nozzle's
  // cylinder to the frame (the 8049's tube ends, 165, once read as air hoses).
  parts.forEach((p, i) => {
    if (!p.path && roles[i] === 'air hose') {
      const on = capEnds(i).map(onPort).find((x) => x);
      if (on) ride([i], [on]);
    }
    if (roles[i] === 'air hose' || (p.path && roleList[p.path.skin.replace(/^.* - /, '')] === 'air hose')) ride([i], []);
  });

  // An end joined within the reach keeps its nozzle only where no end lies on it exactly and no
  // other end within the reach is nearer; else its hose joins nothing and the end is a miss.
  const offBy = new Map<number, number>();
  const dropped = new Set<number>();
  for (const r of reached) {
    if (onExactly.has(r.port) || reached.some((o) => o !== r && o.port === r.port && o.out < r.out)) {
      dropped.add(r.hose);
      miss(r.points, r.name);
    } else offBy.set(r.port, Math.round(r.out * 100) / 100);
  }
  for (const h of [...dropped].sort((a, b) => b - a)) hoses.splice(h, 1);

  // The network: a hose joins its two ports; a junction joins all its own.
  const links = new Map<number, number[]>();
  const link = (x: number, y: number) => {
    links.set(x, [...(links.get(x) ?? []), y]);
    links.set(y, [...(links.get(y) ?? []), x]);
  };
  for (const [x, y] of hoses) link(x, y);
  const byPart = new Map<number, (typeof ports)[number][]>();
  for (const q of ports) byPart.set(q.part, [...(byPart.get(q.part) ?? []), q]);
  // A distribution block's nozzles (data/air-blocks.json) are not one chamber: its non-return valves
  // send the pump's air out of one and draw it in at the other, so its nozzles are not joined, and a
  // line that reaches one takes what that nozzle carries (blockKind).
  const blockKind = new Map<number, 'pump' | 'pressure' | 'suction'>();
  for (const [part, own] of byPart) {
    const block = BLOCKS[parts[part].name.replace(/^.* - /, '')];
    if (!block) continue;
    const inv = parts[part].matrix.clone().invert();
    for (const q of own) {
      const at = q.a.clone().applyMatrix4(inv);
      const kind = (Object.keys(block.nozzles) as ('pump' | 'pressure' | 'suction')[]).find((k) => new Vector3(...block.nozzles[k]).distanceTo(at) < 2);
      if (kind) blockKind.set(q.id, kind);
    }
  }
  for (const [part, own] of byPart) if (roles[part] === 'air junction' && !own.some((q) => blockKind.has(q.id))) for (const q of own.slice(1)) link(own[0].id, q.id);

  // A cylinder port's stroke: the port on the rod's side retracts it, the other extends it. The
  // rod's side: of the female points of the cylinder and of its piston (the nearest part with the
  // role "air piston"), the one farthest from the ports' middle along their line is the rod's tip
  // (a pin hole at its end), the cylinder's own mounting hole lying level with its base port. The
  // piston is the cylinder's own (decision 512, see airCylinders).
  const stroke = (q: (typeof ports)[number]): AirEnd['stroke'] => {
    if (roles[q.part] === 'air pump') return 'pump';
    const own = byPart.get(q.part) ?? [];
    if (own.length !== 2) return 'both';
    const mid = (x: (typeof ports)[number]) => x.a.clone().add(x.b).multiplyScalar(0.5);
    const centre = mid(own[0]).add(mid(own[1])).multiplyScalar(0.5);
    const axis = mid(own[1]).sub(mid(own[0])).normalize();
    const at = (i: number) => new Vector3().setFromMatrixPosition(parts[i].matrix);
    // Its own piston (see airCylinders); for a cylinder none was found for, the piston nearest it.
    let piston = pistonOf.get(q.part) ?? -1;
    if (piston < 0) parts.forEach((_, i) => {
      if (roles[i] === 'air piston' && (piston < 0 || at(i).distanceTo(centre) < at(piston).distanceTo(centre))) piston = i;
    });
    const tips = cyls.filter((c) => (c.part === q.part || c.part === piston) && c.gender === 'F').flatMap((c) => [c.start, c.start.clone().addScaledVector(c.dir, lengthOf(c))]);
    if (!tips.length) return 'both';
    const along = (v: Vector3) => v.clone().sub(centre).dot(axis);
    const tip = tips.reduce((m, v) => (Math.abs(along(v)) > Math.abs(along(m)) ? v : m));
    return Math.sign(along(mid(q))) === Math.sign(along(tip)) ? 'retract' : 'extend';
  };

  // Each valve's nozzles: its inlet and its two outlets.
  const valves: { part: number; inlet: (typeof ports)[number]; outlets: (typeof ports)[number][] }[] = [];
  for (const [part, all] of byPart) {
    if (roles[part] !== 'air valve') continue;
    // Its three nozzles in a row, which point the same way (an old casing has a short stub besides).
    const own = all.filter((q) => all.filter((r) => r.dir.clone().cross(q.dir).length() < 1e-3 && r.dir.dot(q.dir) > 0).length === 3);
    if (own.length !== 3) continue;
    // The outlets: the two nozzles farthest apart (the ends of the row); the inlet the third.
    // The first outlet is the one nearer the row's start as the casing is built.
    const mid = own.map((q) => q.a.clone().add(q.b).multiplyScalar(0.5));
    const pairs: [number, number][] = [[0, 1], [0, 2], [1, 2]];
    const [i, j] = pairs.reduce((m, p) => (mid[p[0]].distanceTo(mid[p[1]]) > mid[m[0]].distanceTo(mid[m[1]]) ? p : m));
    // In the casing's own coordinates, so that outlet 0 is the same nozzle of the part however
    // it is placed: the one at the lower place along the row.
    const inv = parts[part].matrix.clone().invert();
    const local = (k: number) => mid[k].clone().applyMatrix4(inv);
    const key = (k: number) => local(k).toArray().map((v) => Math.round(v * 10) / 10);
    const outlets = [i, j].sort((x, y) => { const [a, b] = [key(x), key(y)]; return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]; }).map((k) => own[k]);
    valves.push({ part, inlet: own[[0, 1, 2].find((k) => k !== i && k !== j)!], outlets });
  }

  // Each valve's outlets and what their lines reach.
  const lines: AirLine[] = [];
  for (const { part, outlets } of valves) {
    outlets.forEach((start, outlet) => {
      const seen = new Set([start.id]);
      const ends: AirEnd[] = [];
      for (let front = [start.id]; front.length; ) {
        const next: number[] = [];
        for (const x of front) for (const y of links.get(x) ?? []) {
          if (seen.has(y)) continue;
          seen.add(y);
          const q = ports[y];
          if (roles[q.part] === 'air junction') next.push(y);
          else if (roles[q.part] === 'air cylinder' || roles[q.part] === 'air pump') ends.push({ part: q.part, stroke: stroke(q) });
        }
        front = next;
      }
      lines.push({ valve: part, outlet, ends });
    });
  }
  // Each cylinder port followed back: through hoses and junctions, to the first valve nozzle or
  // pump it reaches (another cylinder's port on the way is a cylinder fed alongside, not passed
  // through). Base or rod by where the port lies along the cylinder's own axis, from the table of
  // cylinders (airCylinders.ts: the piston goes out along the cylinder's -y, so the port farther
  // that way is at the rod's end); a cylinder not in the table by the stroke its lines give.
  const nozzleOf = new Map<number, { valve: number; nozzle: AirTrace['nozzle'] }>();
  for (const v of valves) {
    nozzleOf.set(v.inlet.id, { valve: v.part, nozzle: 'inlet' });
    v.outlets.forEach((q, k) => nozzleOf.set(q.id, { valve: v.part, nozzle: k === 0 ? 'outlet 0' : 'outlet 1' }));
  }
  const traces: AirTrace[] = [];
  for (const [part, own] of byPart) {
    if (roles[part] !== 'air cylinder' || !own.length || own.length > 2) continue;
    const kind = AIR_CYLINDERS[parts[part].name];
    const inv = parts[part].matrix.clone().invert();
    const localY = (q: (typeof ports)[number]) => q.a.clone().add(q.b).multiplyScalar(0.5).applyMatrix4(inv).y;
    const rodSide = (q: (typeof ports)[number]) => (kind ? localY(q) < localY(own.find((r) => r !== q)!) : stroke(q) === 'retract');
    for (const q of own) {
      const port = own.length === 1 ? 'only' : rodSide(q) ? 'rod' : 'base';
      const trace: AirTrace = { cylinder: part, port, stroke: port === 'only' ? 'both' : port === 'rod' ? 'retract' : 'extend', via: [] };
      // Breadth first, keeping how each port was reached, so that the junctions on the way are known.
      const from = new Map<number, number>([[q.id, -1]]);
      let found = -1;
      for (let front = [q.id]; front.length && found < 0; ) {
        const next: number[] = [];
        for (const x of front) for (const y of links.get(x) ?? []) {
          if (from.has(y) || found >= 0) continue;
          from.set(y, x);
          const r = ports[y];
          if (nozzleOf.has(y) || roles[r.part] === 'air pump') found = y;
          else if (roles[r.part] === 'air junction') next.push(y);
        }
        front = next;
      }
      if (found >= 0) {
        const hit = nozzleOf.get(found);
        if (hit) Object.assign(trace, hit);
        else trace.pump = ports[found].part;
        for (let x = from.get(found)!; x >= 0; x = from.get(x)!) if (roles[ports[x].part] === 'air junction' && !trace.via.includes(ports[x].part)) trace.via.unshift(ports[x].part);
        // How far outside its nozzle's zone a hose end on the way lies, joined within the reach.
        const off = [found, ...(() => { const way: number[] = []; for (let x = from.get(found)!; x >= 0; x = from.get(x)!) way.push(x); return way; })()].map((x) => offBy.get(x) ?? 0);
        if (Math.max(...off) > 0) trace.offBy = Math.max(...off);
      } else if (!(links.get(q.id) ?? []).length) {
        const miss = misses.filter((m) => m.part === part).sort((a, b) => a.distance - b.distance)[0];
        trace.why = miss ? `no hose on this port: the nearest hose end is ${miss.distance} LDU off` : 'no hose on this port in the file';
      } else {
        // What its hoses do reach, for a reader: the parts of the other ports found.
        const reached = [...new Set([...from.keys()].map((y) => ports[y].part).filter((x) => x !== part))];
        trace.why = `its hoses and junctions reach no valve or pump${reached.length ? `, only ${reached.map((x) => `p${x} ${parts[x].name.replace(/\.dat$/i, '')}`).join(', ')}` : ''}`;
      }
      traces.push(trace);
    }
  }

  // What each junction rides with (decision 513): the part at the other end of the hose that
  // leads back toward a valve's outlet, found going out from each outlet, nearest first.
  const junctionRides = new Map<number, number>();
  for (const v of valves) for (const start of v.outlets) {
    const seen = new Set([start.id]);
    for (let front = [start.id]; front.length; ) {
      const next: number[] = [];
      for (const x of front) for (const y of links.get(x) ?? []) {
        if (seen.has(y)) continue;
        seen.add(y);
        const r = ports[y];
        if (roles[r.part] !== 'air junction') continue;
        if (!junctionRides.has(r.part) && ports[x].part !== r.part) junctionRides.set(r.part, ports[x].part);
        next.push(y);
      }
      front = next;
    }
  }

  // What feeds each valve's inlet (decision 564): followed back through hoses and junctions to the
  // first valve nozzle or pump, as a cylinder port is. Where that is another valve's outlet, the
  // valve is gated by it: air reaches it only in that valve's places that give the air to that
  // outlet (the 8110's crane valves behind its fourth valve p826, which sends the compressor's air to
  // the rear mount or the front one).
  const gates: AirGate[] = [];
  for (const v of valves) {
    const seen = new Set([v.inlet.id]);
    let found = -1;
    for (let front = [v.inlet.id]; front.length && found < 0; ) {
      const next: number[] = [];
      for (const x of front) for (const y of links.get(x) ?? []) {
        if (seen.has(y) || found >= 0) continue;
        seen.add(y);
        // Another valve's inlet on the way is fed from the same line (the 8110's crane valves, inlet
        // to inlet through T-pieces): passed by, as the line goes on through the junction.
        const hit = nozzleOf.get(y);
        if ((hit && hit.nozzle !== 'inlet') || roles[ports[y].part] === 'air pump') found = y;
        else if (roles[ports[y].part] === 'air junction') next.push(y);
      }
      front = next;
    }
    const hit = found >= 0 ? nozzleOf.get(found) : undefined;
    if (hit && hit.valve !== v.part && hit.nozzle && hit.nozzle !== 'inlet') gates.push({ valve: v.part, by: hit.valve, nozzle: hit.nozzle });
  }

  // What each valve outlet's line carries from a distribution block (decision 566): followed back
  // through hoses and junctions, past other valves' nozzles, to the first block nozzle or pump; a block's pressure
  // or suction nozzle there is the outlet's source. A valve whose middle nozzle feeds a one-port
  // cylinder (the 8851's) joins it in each place to the outlet that place gives the air to.
  const sources: AirSource[] = [];
  for (const v of valves) v.outlets.forEach((start, k) => {
    const seen = new Set([start.id]);
    let found = -1;
    for (let front = [start.id]; front.length && found < 0; ) {
      const next: number[] = [];
      for (const x of front) for (const y of links.get(x) ?? []) {
        if (seen.has(y) || found >= 0) continue;
        seen.add(y);
        // Other valves' outlets on the way share the line (the 8851's three valves, outlet to
        // outlet through T-pieces): passed by.
        if (blockKind.has(y) || roles[ports[y].part] === 'air pump') found = y;
        else if (roles[ports[y].part] === 'air junction') next.push(y);
      }
      front = next;
    }
    const kind = found >= 0 ? blockKind.get(found) : undefined;
    if (kind === 'pressure' || kind === 'suction') sources.push({ valve: v.part, nozzle: k === 0 ? 'outlet 0' : 'outlet 1', kind, block: ports[found].part });
  });
  return { lines, misses, rides: lines.length ? rides : new Map(), traces, junctionRides, gates, sources };
}

// A valve outlet whose line comes from a distribution block's pressure or suction nozzle (decision 566).
export interface AirSource {
  valve: number;
  nozzle: 'outlet 0' | 'outlet 1';
  kind: 'pressure' | 'suction';
  block: number;
}

// A valve fed through another valve's outlet: `valve` gets air only where `by`'s place gives the
// air to `nozzle` (decision 564).
export interface AirGate {
  valve: number;
  by: number;
  nozzle: 'outlet 0' | 'outlet 1';
}
