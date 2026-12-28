// Tyres and tracks on the ground.

import { Vector3 } from 'three';
import type { Kinematics } from '../kinematics.ts';
import { BodyRow, addPointVelocity, DOWN, type Equations } from './equations.ts';

export function tyres(solver: Kinematics, eq: Equations) {
  const { n, add, slip } = eq;
  // A tyre on the ground rolls without slipping: the point touching the ground doesn't move
  // along the way the tyre rolls, nor up or down. Sideways it may scrub a little, and up or
  // down it may move a very little, which freeMotions sees to, from the rows in `slip`.
  // Tyres on one body (a solid axle, with no differential between its wheels) roll without
  // slipping on average, but each may skid along the way it rolls: going round a corner, the
  // inside one travels less than the outside one, though both turn alike, so one skids back
  // and the other forward, as on a real car.
  // (Each tyre's forward is taken with its axis turned to point the way the body's first
  // tyre's does: tyres either side of a car face opposite ways.)
  // A track (a tyre whose `track` is set, see trackTreads) skids sideways freely where it
  // touches the ground, under its wheels and at the ends of its run, as a tracked vehicle does to
  // turn, but its middle scrubs sideways only as a tyre does: the average of its contacts'
  // sideways speeds is a scrub row, like a tyre's (see below).
  const rolling = new Map<number, { axis: Vector3; rows: BodyRow[] }>(); // for each body, its tyres' rows
  const tracks = new Map<number, { axis: Vector3; rows: BodyRow[] }>(); // for each track, its sideways rows
  const riderBodies = new Set((solver.mech.riders ?? []).map((r) => r.body));
  // Whether a steered tyre pivots on the ground (see below): only for a drag that works the
  // steering (see dragSteers).
  const pivots = solver.contactTreads.length > 0 && solver.dragSteers();
  // (On a track, every train wheel is on its rail: a wheelset of two wheels turning apart,
  // a 4.5V wheel block's, has its rider on one of them.)
  const onRailsOf = (i: number) => {
    const tread = solver.mech.treads[i];
    return riderBodies.has(tread.body) || (solver.mech.track !== undefined && ['train wheel', 'train motor'].includes(solver.mech.roles[tread.part]));
  };
  // How many tyres on the ground each upright joint carries (see uprightJoint), for the far tyres below:
  // asked when a first tyre is.
  // Whether the drag rolls the model (see dragRolls), asked when a first tyre is.
  let rolls: boolean | undefined;
  let unitSizes: Map<number, number> | null = null;
  const unitSize = (joint: number) => {
    if (!unitSizes) {
      unitSizes = new Map();
      for (const k of solver.contactTreads) {
        if (solver.mech.treads[k].track !== undefined) continue;
        const u = solver.uprightJoint(k);
        if (u) unitSizes.set(u.joint, (unitSizes.get(u.joint) ?? 0) + 1);
      }
    }
    return unitSizes.get(joint) ?? 0;
  };
  for (const i of solver.contactTreads) {
    // A hanging tyre bears only in a drag that rolls the model (see Kinematics.bearsNow).
    if (solver.hangingBears.length && solver.hangingBears.includes(i) && !(rolls ??= solver.dragRolls())) continue;
    const p = solver.contactPoint(i);
    if (!p) continue;
    const tread = solver.mech.treads[i];
    const pose = solver.poses[tread.body];
    const axis = tread.axis.clone().transformDirection(pose);
    const first = tread.track === undefined ? rolling.get(tread.body)?.axis : tracks.get(tread.track)?.axis;
    if (first && axis.dot(first) < 0) axis.negate();
    const forward = new Vector3().crossVectors(DOWN, axis).normalize();
    const sideways = new Vector3().crossVectors(forward, DOWN).normalize();
    const along = (point: Vector3, dir: Vector3, body = tread.body) => {
      const row = new BodyRow(n);
      for (let k = 0; k < 3; k++) addPointVelocity(row, body, point, k, dir.getComponent(k));
      return row;
    };
    // A steered tyre pivots on the ground about the upright axis its wheel steers on, as a parked
    // car's does, for a drag that works the steering: its contact, carried round that axis as part of the wheel, isn't counted as
    // scrubbing sideways or lifting (see steeringPivot). What the steering joint's turning moves
    // the contact by is taken out of those rows.
    const pivot = pivots ? solver.steeringPivot(i, p, forward) : null;
    const pivoting = (row: BodyRow, dir: Vector3, by = pivot, at = p) => {
      if (!by) return row;
      const j = solver.mech.joints[by.joint];
      const c = new Vector3().crossVectors(by.axis, at.clone().sub(by.at)).dot(dir);
      // The joint's other side: the wheel's may be either of its two bodies.
      const other = j.bodyA === by.body ? j.bodyB : j.bodyA;
      for (let k = 0; k < 3; k++) {
        row.sub(6 * by.body + k, c * by.axis.getComponent(k));
        row.add(6 * other + k, c * by.axis.getComponent(k));
      }
      return row;
    };
    if (!rolling.has(tread.body)) rolling.set(tread.body, { axis, rows: [] });
    // (A track rolls at its path's radius, nearer the axle than where it touches; see Tread.)
    const hub = solver.onAxis(tread.body, tread.center.clone().applyMatrix4(pose), axis);
    const rollAt = tread.rollRadius === undefined ? p : hub.clone().lerp(p, tread.rollRadius / tread.radius);
    // A train motor's wheels are part of it and can't turn: it slides along the rails.
    // An end of a track's run rolls as the rim of the wheel that drives the run does, at the
    // radius it drives it at, below its axle: that's how fast the run moves (see Tread.roll).
    //
    // A track on a steered unit (on an upright joint, see uprightJoint, that the steering turns:
    // one of its steering bodies turns on it, see steeringBodies; not an excavator's undercarriage,
    // which hangs on its slewing ring from the frame), for a drag that works the steering, may slide along its run by as much as the steering carries it, as a steered tyre's
    // contact within PIVOT_REACH of its kingpin may (decision 417): what the steering joint's
    // turning moves the run by is taken out of its rolling rows, however far ahead or behind the
    // joint the contact is. Steered where it stands, with Ackermann, the 42069 Extreme Adventure's
    // front units need their runs to travel a little differently (1.8 LDU over the knob's turn),
    // which its drive line, closed through the engine to the rear tracks standing still, doesn't
    // allow; rolling exactly, the solver took that up by pitching the units on their terrain
    // pivots, and the lift at their runs' ends stopped the steering at 0.63 rad. A known limit: so
    // steered, the front sprockets stand still and the tracks slide over the floor, where the built
    // model rolls them and the play of its drive line's gears takes up the difference. Gear play
    // would be the true mend; it isn't built (gears have no clearance, see loopBudgets).
    const upright = tread.track !== undefined && pivots ? solver.uprightJoint(i) : null;
    const carried = upright && solver.drag.steering?.has(upright.body) ? upright : null;
    if (tread.roll) {
      const r = tread.roll;
      const wheelPose = solver.poses[r.body];
      const wheelAxis = axis.clone();
      const wheelHub = solver.onAxis(r.body, r.center.clone().applyMatrix4(wheelPose), wheelAxis);
      const under = DOWN.clone().addScaledVector(wheelAxis, -DOWN.dot(wheelAxis)).normalize();
      const rim = wheelHub.addScaledVector(under, r.radius);
      if (!rolling.has(r.body)) rolling.set(r.body, { axis, rows: [] });
      rolling.get(r.body)!.rows.push(pivoting(along(rim, forward, r.body), forward, carried, rim));
    } else if (!tread.fixed) rolling.get(tread.body)!.rows.push(pivoting(along(rollAt, forward), forward, carried, rollAt));
    const onRails = onRailsOf(i);
    if (tread.track !== undefined) {
      if (!tracks.has(tread.track)) tracks.set(tread.track, { axis, rows: [] });
      tracks.get(tread.track)!.rows.push(pivoting(along(p, sideways), sideways));
    }
    if (onRails) {
      // A train wheel neither lifts off its rail nor sinks into it, exactly; its flanges keep
      // it across the track (the riders' rows below, for the axle as a whole). Its gap, for
      // closing the loops: how far it stands off where it started, above the rail heads under it
      // (the layout sets the trains on the rail heads; a file may stand a locomotive's wheels a
      // little apart in height, and each rides at its own). Up or down a ramp, it goes up or
      // down with it: the row holds its height as the rail heads' changes along the track.
      // (How fast it goes along is measured at its axle's middle, which travels along the track,
      // as the point it touches the rail at, rolling, doesn't; and the same for both wheels of
      // an axle, which stand at the same place along the track, though round a curve the outer
      // goes faster.)
      const under = solver.railUnder(i, p, solver.poses[0]);
      if (under) {
        const rider = solver.mech.riders?.find((r) => r.body === tread.body);
        // (Its hub on its own axis, the option or not, as its contact point above: a wheel a file
        // draws a hair off its pin, turning, would lift its hub and the rail hold it, so that
        // nothing rolls: the 4541's, 0.25 LDU off, and the 4546's, 0.01. Decision 482.)
        const onIts = solver.onAxis(tread.body, tread.center.clone().applyMatrix4(pose), axis, true);
        const middle = rider ? rider.center.clone().applyMatrix4(pose) : onIts;
        const row = along(onIts, DOWN);
        const ahead = along(middle, under.t);
        for (const [k, v] of ahead.entries()) row.sub(k, under.rise * v);
        // (On a slope its hub stands its radius from the rail square to it, so higher above it
        // than on the level: else it would sink into the rail, 0.8 LDU for a monorail wheel on a
        // ramp's steepest part.)
        add(row, under.y + solver.railOffsets[i] - railLift(tread.radius, under.rise) - (solver.railPoint(i) ?? p).y);
      } else add(along(p, DOWN), solver.contactHeights[i] - p.y);
    } else if (slip) {
      if (tread.track === undefined) {
        slip.sideways.push(pivoting(along(p, sideways), sideways));
        // Whether it's far (see Slip.far): in the model that stands still for the parked motions, on an
        // upright joint it trails by more than PARKED_REACH, one that swings a unit (two tyres on the ground or more:
        // a trailer, an articulated frame's half; not a steering knuckle, which the tree may reach through a
        // steering arm's pin, as the 42129's, 60 LDU behind its tyre) and that the drag doesn't work (see dragWorks),
        // in a drag that rolls the model (see dragRolls).
        const ground = solver.groundBody();
        const upright = solver.frameOf[tread.body] === solver.frameOf[ground > 0 ? ground : 0] ? solver.uprightJoint(i) : null;
        const up = upright && unitSize(upright.joint) >= 2 && (rolls ??= solver.dragRolls()) && !solver.dragWorks(upright.joint, upright.body) ? upright : null;
        const off = up ? p.clone().sub(up.at) : null;
        if (up && off) off.addScaledVector(up.axis, -off.dot(up.axis));
        (slip.far ??= []).push(!!off && Math.abs(off.dot(forward)) > solver.parkedReach);
      }
      slip.travel.push(along(hub, forward));
      slip.lift.push(pivoting(along(p, DOWN), DOWN));
      const rise = new BodyRow(n);
      for (let k = 0; k < 3; k++) {
        addPointVelocity(rise, solver.frameOf[tread.body], hub, k, DOWN.getComponent(k));
        addPointVelocity(rise, tread.body, hub, k, -DOWN.getComponent(k));
      }
      slip.rise.push(rise);
    } else {
      add(pivoting(along(p, DOWN), DOWN));
    }
  }
  // A slider on the ground (see Kinematics.slidersDown) goes neither up nor down, as a tyre doesn't, and slides
  // any way along it.
  if (solver.contactTreads.length)
    for (const s of solver.slidersDown) {
      const row = new BodyRow(n);
      const p = solver.sliderPoint(s);
      for (let k = 0; k < 3; k++) addPointVelocity(row, s.body, p, k, DOWN.getComponent(k));
      if (slip) slip.lift.push(row);
      else add(row);
    }
  // A model that stands on one axle alone keeps its balance: it doesn't tip about it (see Kinematics.balances).
  for (const i of solver.balances) {
    const { body, axis } = solver.mech.treads[i];
    const row = new BodyRow(n);
    const about = axis.clone().transformDirection(solver.poses[body]);
    for (let k = 0; k < 3; k++) row.add(6 * solver.frameOf[body] + k, about.getComponent(k));
    add(row);
  }
  const averageOf = (tyres: BodyRow[]) => {
    const average = new BodyRow(n);
    // Each row's places, in the rows' order (where a row has none, it added 0).
    for (const row of tyres) for (const [k, v] of row.entries()) average.add(k, v / tyres.length);
    return average;
  };
  for (const { rows: tyres } of rolling.values()) if (tyres.length) add(averageOf(tyres));
  // A track's middle scrubs sideways as a tyre does, within the same allowance (see leastScrub),
  // and the steering's carry of it doesn't count (see steeringPivot): a track unit steered about
  // a pivot off its run's middle scrubs, as a real one does (decision 369: held exactly, the
  // 42069 Extreme Adventure's front units, steered 80 LDU inboard of their tracks and standing on
  // both ends of their runs, whose middle is 1.25 LDU off the line they steer about, stopped at
  // 0.3 rad with the frame tipping). Like a tyre's, it's a row only where slip is asked for.
  if (slip) for (const { rows: tyres } of tracks.values()) if (tyres.length) slip.sideways.push(averageOf(tyres));
}

// How much higher a wheel's lowest point stands above a rail sloping `rise` (LDU down for each
// LDU along) than on the level: its hub stands its radius from the rail square to it.
export function railLift(radius: number, rise: number): number {
  return radius * (Math.sqrt(1 + rise * rise) - 1);
}
