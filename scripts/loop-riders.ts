// The parts that a chain's, track's or belt's links carry: the 42055's long belt has a small beam on two pins on every sixth link.
// They have to go round with their link (see loopFaults in loop-joints.ts). Found wanted on 1 January 2027: the links ran, and the
// beams stayed on the bodies they had been read into, one turning with the belt's end wheel and ten standing on the boom.

import { Matrix4, Quaternion, Vector3 } from 'three';
import { findConnections } from '../src/inference/fits.ts';
import { worldCylinders } from '../src/inference/shared.ts';
import { linkKind } from '../src/ldr.ts';
import { readParts } from './load-model.ts';

// A part and the link that carries it, both by their numbers in the model. `near`: nothing joins it to a link, and it goes with
// the one it stands on as its like stand on theirs (three of the 42055's eleven beams).
export interface Rider {
  part: number;
  link: number;
  near?: true;
}
// A loop by its links and the circles of its path, in the model's coordinates.
export interface LoopOfLinks {
  links: number[];
  circles: { center: Vector3; axis: Vector3 }[];
}

const LOAD = 12; // more parts than this joined together are no load of a link: the link hangs on the model there
const REACH = 60; // LDU: how far from its link's own place a part may stand and still be taken to belong to it
const ALIKE = 4; // so many parts that stand alike on their links are no chance
const TURNED = Math.PI / 3; // links that lie this far round from each other are on no one straight run
const ON_AXLE = 6; // LDU: a part this near a circle's axle is the wheel there

// `beside`: the parts each part is joined to.
export function ridersOf(loop: LoopOfLinks, allLinks: Set<number>, names: string[], places: Matrix4[], beside: Set<number>[]): Rider[] {
  if (!loop.links.length) return []; // a band drawn without parts of its own
  const origin = (p: number) => new Vector3().setFromMatrixPosition(places[p]);
  const wheel = (p: number) => loop.circles.some(({ center, axis }) => {
    const d = origin(p).sub(center);
    return d.addScaledVector(axis, -d.dot(axis)).length() < ON_AXLE;
  });
  // All that hangs on a part by way of others than links and wheels, or null where that is the model.
  const group = (first: number): number[] | null => {
    const found = new Set([first]);
    const todo = [first];
    while (todo.length) for (const q of beside[todo.pop()!]) if (!allLinks.has(q) && !found.has(q) && !wheel(q)) {
      if (found.size === LOAD) return null;
      found.add(q);
      todo.push(q);
    }
    return [...found];
  };
  const riders: Rider[] = [];
  const taken = new Set<number>();
  for (const link of loop.links) for (const first of beside[link]) {
    if (allLinks.has(first) || taken.has(first) || wheel(first)) continue;
    for (const part of group(first) ?? []) if (!taken.has(part)) {
      taken.add(part);
      riders.push({ part, link });
    }
  }
  // Their like, joined to no link: the same parts together and nothing else, each on the link where it stands as the first does.
  const key = (parts: number[]) => parts.map((p) => names[p]).sort().join();
  const like = new Map<string, { part: number; held: Vector3 }>();
  for (const link of loop.links) {
    const load = riders.filter((r) => r.link === link).map((r) => r.part);
    const part = load.reduce((a, b) => (beside[b].size > beside[a]?.size ? b : a), load[0]);
    if (load.length && !like.has(key(load))) like.set(key(load), { part, held: origin(part).applyMatrix4(places[link].clone().invert()) });
  }
  const kinds = new Set([...like.values()].map(({ part }) => names[part]));
  names.forEach((name, p) => {
    if (!kinds.has(name) || taken.has(p) || allLinks.has(p)) return;
    const load = group(p);
    const as = load && like.get(key(load));
    if (!load || !as || names[as.part] !== name || load.some((q) => [...beside[q]].some((x) => allLinks.has(x)))) return;
    const far = (link: number) => as.held.clone().applyMatrix4(places[link]).distanceTo(origin(p));
    const link = loop.links.reduce((a, b) => (far(b) < far(a) ? b : a));
    if (far(link) > 30) return; // one that stands elsewhere in the model
    for (const part of load) {
      taken.add(part);
      riders.push({ part, link, near: true });
    }
  });
  const alone = (p: number) => !beside[p].size && !taken.has(p) && !allLinks.has(p) && !wheel(p);
  // A link of another kind in the chain (the 8835's 44th): it belongs to the one whose pin it hangs on.
  const pin = linkKind(names[loop.links[0]])?.pin;
  if (pin) names.forEach((name, p) => {
    if (!alone(p) || !linkKind(name)) return;
    const far = (link: number) => pin.clone().applyMatrix4(places[link]).distanceTo(origin(p));
    const link = loop.links.reduce((a, b) => (far(b) < far(a) ? b : a));
    if (far(link) > 4) return;
    taken.add(p);
    riders.push({ part: p, link, near: true });
  });
  // Parts of one kind joined to nothing that stand alike on their links, a link for each: they belong to them (the 42069's 52
  // rubber pads, which its file has under a name of its own that no table of connections knows). Alike on links that lie in
  // different directions: along a straight run, what stands beside the chain on the model does so too (the 8868's air hoses).
  const alike: { name: string; on: Matrix4; these: Rider[] }[] = [];
  const turned = (a: number, b: number) => new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(places[a])).angleTo(new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(places[b])));
  const same = (a: Matrix4, b: Matrix4) => a.elements.every((x, i) => Math.abs(x - b.elements[i]) < (i < 12 ? 0.1 : 1));
  names.forEach((name, p) => {
    if (!alone(p)) return;
    for (const link of loop.links) {
      if (origin(link).distanceTo(origin(p)) > REACH) continue;
      const on = places[link].clone().invert().multiply(places[p]);
      const group = alike.find((g) => g.name === name && same(g.on, on));
      if (group) group.these.push({ part: p, link, near: true });
      else alike.push({ name, on, these: [{ part: p, link, near: true }] });
    }
  });
  for (const { these } of alike.sort((a, b) => b.these.length - a.these.length)) {
    const left = these.filter((x) => !taken.has(x.part));
    if (left.length < ALIKE || !left.some((x) => turned(x.link, left[0].link) > TURNED)) continue;
    for (const x of left) taken.add(x.part);
    riders.push(...left);
  }
  return riders;
}

// Those of a model file's loops, each loop's in its place, and where the file has its parts. Read once for a file: a test opens the same one many times.
const known = new Map<string, { riders: Rider[][]; places: Matrix4[] }>();
export function loopRiders(file: string, loops: LoopOfLinks[]) {
  const before = known.get(file);
  if (before) return before;
  const { parts, table } = readParts(file, file.startsWith('omr/'));
  const beside = parts.map(() => new Set<number>());
  for (const { male, female } of findConnections(worldCylinders(parts, table), true, new Set())) {
    beside[male].add(female);
    beside[female].add(male);
  }
  const links = new Set(loops.flatMap((l) => l.links));
  const places = parts.map((p) => p.matrix);
  const read = { riders: loops.map((l) => ridersOf(l, links, parts.map((p) => p.name), places, beside)), places };
  known.set(file, read);
  return read;
}
