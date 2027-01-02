// Which friction pins to free so that a part a drag holds can move: the viewer's answer (see
// pinWorker.ts), in a function of its own so that a test can ask it as the viewer does.

import { motorOutput, pinsToFree, type Mechanism } from './mechanism.ts';
import { freeWithEveryPin, heldPins, onlyAgainstWorm, pinsByTrial } from './inference/friction.ts';
import { Kinematics } from './kinematics.ts';
import { goesByPushOnly, pushGoes } from './push.ts';
import { Vector3 } from 'three';
import { withCleanUp } from './page-errors.ts';

// Whether `part` can move in `mech`: it isn't part of a frame, and the joint it turns on has a
// motion, exact or, as a drag holds it, on play (see Kinematics.dragMoves); a part a drag would
// push, by the point `at` (on it as built), unless its hinge is stuck there (see
// Kinematics.hingeStuck). With the model lifted off the ground if `lifted` (as the function, or the
// viewer's option, has it). A motor is taken by its output, as pinsToFree takes it. With `exact`,
// only an exact motion counts (see pinsForDrag). `air`, where the page reads the air (see
// airHeldAsBuilt): the cylinders' slides its air holds in that build, held so (see
// Kinematics.holdByAir), as the page holds them: a pin that frees a part only where the air would
// let it go frees nothing (the 8049's arm, two pins freed one by one and still held by its post's
// cylinder). `held`: the parts held still meanwhile (see pinsForDrag).
export function canMove(mech: Mechanism, part: number, at: Vector3, lifted = false, exact = false, air?: (mech: Mechanism) => number[], held: number[] = []): boolean {
  const kin = new Kinematics(mech, { lifted });
  kin.frozen = new Set(held.map((p) => mech.bodyOf[p]));
  if (air) kin.holdByAir(air(mech));
  const body = mech.roles[part] === 'motor' ? motorOutput(mech, part) : mech.bodyOf[part];
  const link = kin.parentLink(body);
  if (kin.frames.includes(body) || !link || kin.hingeStuck(body, pressPoints(at))) return false;
  return kin.jointMotion(link.joint, false) !== null || kin.dragMoves(body, !exact);
}

// Whether Play can work `part` on play as the model is read (see Kinematics.dragMoves): then only the pins
// named for it are freed (see pinsToFree), and none are looked for by trying, as in the function check
// (decision 139 of 2026-11-17). Looked for, one was found for controls that go without: the 8844's p128,
// which got its pin p100 freed. A control that goes only against a worm is not worked so.
export function goesOnPlay(mech: Mechanism, kin: Kinematics, part: number): boolean {
  const [holds, before] = [kin.drag, kin.snapshot()];
  kin.letGoAfterDrag();
  return withCleanUp(
    () => !onlyAgainstWorm(mech, kin, part) && kin.dragMoves(kin.whole(mech.bodyOf[part]), true),
    () => kin.restore(before),
    () => {
      kin.drag = holds;
    },
  );
}

// Whether Play on a row looks for the friction pins that hold its control: where that does not go as the model
// is read (`goesAsRead`). For a spring row, whose control is pushed, only where it can't move on play either
// (`onPlay`, see goesOnPlay), as in the function check (see checkSpring): the 42111's rear axle, whose two pins
// (p93, p96) its own row needs freed, gives its springs the same result with and without them.
export const asksForPins = (row: { control: number; spring?: boolean }, goesAsRead: (part: number) => boolean, onPlay: (part: number) => boolean): boolean => !goesAsRead(row.control) && !(row.spring && onPlay(row.control));

// The points a press may grab the part by: `at`, and 4 LDU from it along each axis. A point the
// part's motion doesn't move (on the line it turns about) counts its hinge as stuck there, and no
// pins were found: asked at the part's middle (npm run pins, the Shift press), which on a gear or an
// axle lies on that line, the 42106's p2085 got none, where a press on its teeth gets p2093, and the
// 42076's p935, whose line of turning as read (not its own joint's axis: what it turns on moves too)
// passes through its middle, got none where a press beside it moves it as built (decision 666).
// Four points not on one line all stand still only if the part doesn't move at all.
const PRESS_SPREAD = 4;
function pressPoints(at: Vector3): Vector3[] {
  return [at, ...[new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)].map((d) => at.clone().addScaledVector(d, PRESS_SPREAD))];
}

// How far apart the axes of two stiff joints in a row must point to count as crossing, in degrees
// (see partToFreeFor).
const CROSSING = 20;

// The part whose pins a press on `part` at `at` frees: the part itself, but for a limb on a click
// hinge. pinsToFree frees the pins of the joint the part's body hangs on. A click hinge is two
// stiff joints in a row with crossing axes: the bend, where the hinge's halves turn in the toothed
// ring, and the twist, where the limb's toothed pin turns in its socket about the limb's own
// length. The 8012 Super Battle Droid's thighs, shins and feet hang on the twist, with the ring
// alone between the twist and the bend. A hand on a limb means the bend: a point on the limb lies
// on or near the line it twists about, and far from the line it bends about (the 8012's six limbs:
// within 10 LDU of the twist, 89 to 90 LDU from the bend). So where the part's body hangs on a
// stiff turning joint, and the body above it is a link with just two joints, both stiff and
// turning, whose axes cross, and one of the two is a click joint, the press frees, of the two, the
// joint whose axis lies farther from `at`: for the upper one, the pins pinsToFree names for a part
// of the link. Only where one is a click joint (the ruling of 17 December 2026): the 18
// other places with two crossing stiff joints in a row (friction pins: the 42109's panels, the
// 42043's stick, the 9393's rocker) stay as they were. The twist is turned by a hand on the ring,
// by the card's row, or by the press with Shift (pinsForShift), which doesn't come here.
export function partToFreeFor(allFree: Mechanism, part: number, at: Vector3): number {
  if (allFree.roles[part] === 'motor') return part;
  const kin = new Kinematics(allFree);
  const body = allFree.bodyOf[part];
  const own = kin.parentLink(body);
  if (!own) return part;
  const upper = kin.parentLink(own.parent);
  if (!upper) return part;
  const [lower, above] = [allFree.joints[own.joint], allFree.joints[upper.joint]];
  if (!lower.stiff || !above.stiff || lower.kind !== 'revolute' || above.kind !== 'revolute') return part;
  if (allFree.joints.filter((j) => j.bodyA === own.parent || j.bodyB === own.parent).length !== 2) return part;
  // The connections behind a joint: those between its two bodies.
  const behind = (j: { bodyA: number; bodyB: number }) => allFree.connections.filter((c) => [allFree.bodyOf[c.male], allFree.bodyOf[c.female]].every((b) => b === j.bodyA || b === j.bodyB) && allFree.bodyOf[c.male] !== allFree.bodyOf[c.female]);
  if (![lower, above].some((j) => behind(j).some((c) => c.click))) return part;
  const axis = (j: { from: Vector3; to: Vector3 }) => j.to.clone().sub(j.from).normalize();
  const angle = (Math.acos(Math.min(1, Math.abs(axis(lower).dot(axis(above))))) * 180) / Math.PI;
  if (angle <= CROSSING) return part;
  // How far `at` lies from a joint's axis.
  const lever = (j: { from: Vector3; to: Vector3 }) => at.clone().sub(j.from).cross(axis(j)).length();
  if (lever(above) <= lever(lower)) return part;
  const c = behind(lower)[0];
  return allFree.bodyOf[c.male] === own.parent ? c.male : c.female;
}

// The pins to free, besides `freed`, so that `part` can move, grabbed at `at` (on it as built): those pinsToFree names in `allFree`
// (the model built with every friction pin free; for a limb on a click hinge, those of its bend: see partToFreeFor), or where they don't let it move, and `search`
// says so, those the trial search finds (see pinsByTrial) in the model as read. `build` builds
// the model as read with a set of pins freed. None if freeing pins wouldn't let it move, or if the
// part sits in the frame even with every pin free (see freeWithEveryPin).
// With `exact`, for a drag that went on play and stopped short (see the viewer's turnOwed), only
// pins that give it an exact motion count, tried as the others are, the trial search too if
// `search`: freeing pins after which it still moves only on play gains it nothing, and the drag
// keeps what it turned (the 8272 Snowmobile's ski arm, turned 0.28 rad on play, its shock near the
// end of its travel: each drag freed one more pin, went back to its start, and ended there).
// `held`: the parts frozen in the page, as a row's held ones are while its control is worked, held still
// here too, as the function check holds them, or the part would go by moving them: the 8273's front
// knob, its rear knob held, was given a pin that let nothing go, as without that it slews the crane.
export function pinsForDrag(build: (freed: Set<number>) => Mechanism, allFree: Mechanism, part: number, at: Vector3, freed: Set<number>, search: boolean, lifted = false, exact = false, air?: (mech: Mechanism) => number[], held: number[] = []): number[] {
  if (!freeWithEveryPin(allFree, part)) return [];
  const pins = pinsToFree(allFree, partToFreeFor(allFree, part, at), held).filter((p) => !freed.has(p));
  if (!search && !exact) return pins;
  if (pins.length && canMove(build(new Set([...freed, ...pins])), part, at, lifted, exact, air, held)) return pins;
  if (!search) return [];
  const read = build(freed);
  const candidates = heldPins(read, part, freed);
  const free = (more: Set<number>) => build(new Set([...freed, ...more]));
  let byPush = false;
  const found = pinsByTrial(candidates, (more) => {
    const mech = free(more);
    if (canMove(mech, part, at, lifted, exact, air, held)) return true;
    byPush ||= !exact && pushed(mech, part, at, lifted, goesByPushOnly, air, held);
    return false;
  });
  // The last resort: pins with which only a push moves it, where none does as read.
  if (found.length || !byPush || pushed(read, part, at, lifted, pushGoes, air, held)) return found;
  return pinsByTrial(candidates, (more) => pushed(free(more), part, at, lifted, goesByPushOnly, air, held));
}

// Whether a push of `part` by `at` moves it, by the test `goes` (see push.ts), asked as canMove asks.
function pushed(mech: Mechanism, part: number, at: Vector3, lifted: boolean, goes: typeof pushGoes, air?: (mech: Mechanism) => number[], held: number[] = []): boolean {
  const kin = new Kinematics(mech, { lifted });
  kin.frozen = new Set(held.map((p) => mech.bodyOf[p]));
  if (air) kin.holdByAir(air(mech));
  return mech.roles[part] !== 'motor' && goes(kin, mech.bodyOf[part], at);
}

// The pins to free, besides `freed`, for a part that goes only by turning a worm from its gear's side, which
// locks (see onlyAgainstWorm): those pinsToFree names, if with them it goes with the worm still. Never by the
// trial search: none if it names none, and the part is then locked by its worm, as before. The function check
// frees them so too: the 8289's side gear p794 raises the ladder once the pins of its folding links can turn.
export function pinsBehindWorm(build: (freed: Set<number>) => Mechanism, allFree: Mechanism, part: number, at: Vector3, freed: Set<number>, lifted = false, air?: (mech: Mechanism) => number[], held: number[] = []): number[] {
  const pins = pinsToFree(allFree, part, held).filter((p) => !freed.has(p));
  if (!pins.length) return [];
  const mech = build(new Set([...freed, ...pins]));
  const kin = new Kinematics(mech, { lifted });
  kin.frozen = new Set(held.map((p) => mech.bodyOf[p]));
  return canMove(mech, part, at, lifted, false, air, held) && !onlyAgainstWorm(mech, kin, part) ? pins : [];
}

// The friction pins a press with Shift frees (decision 173 of 2026-11-17): those that hold `part`
// in its body as read (`read`), where that body comes apart with every friction pin free
// (`allFree`): pinsToFree's, from that build. The 42082 Rough Terrain Crane's cab door: friction
// pins fuse it to the cab, so a drag of it slews the whole superstructure; with every pin free it's
// a body of its own on its hinge, and its two hinge pins are named. With `why`, and no pins, what
// holds it instead: 'more' if it sits in the frame even with every pin free, or no pin would let it
// move (see freeWithEveryPin); 'joints' if nothing but its joints holds it in its body (the body is
// the same with every pin free). A motor is taken by its output, as pinsToFree takes it.
export function pinsForShift(read: Mechanism, allFree: Mechanism, part: number): { pins: number[]; why: 'more' | 'joints' | null } {
  if (!freeWithEveryPin(allFree, part)) return { pins: [], why: 'more' };
  if (!heldInBodyByPins(read, allFree, part)) return { pins: [], why: 'joints' };
  const pins = pinsToFree(allFree, part);
  return { pins, why: pins.length ? null : 'more' };
}

// Whether friction pins hold `part` in its body as read: some part of that body is on another body
// with every friction pin free (see pinsForShift).
export function heldInBodyByPins(read: Mechanism, allFree: Mechanism, part: number): boolean {
  const body = read.roles[part] === 'motor' ? motorOutput(read, part) : read.bodyOf[part];
  const free = allFree.roles[part] === 'motor' ? motorOutput(allFree, part) : allFree.bodyOf[part];
  return read.bodyOf.some((b, i) => b === body && allFree.bodyOf[i] !== free);
}
