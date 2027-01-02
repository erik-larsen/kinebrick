// How far the parts that a row lists to stay go in any one frame of its Play, kept by the page itself.
//
// The Play test (panel.ts) reads the parts about every 370 ms, some 22 frames apart, and so misses a
// part that swings out and is back a few frames later: the 956's gear lever went round with the shaft it
// hangs on, 5.5 degrees in three frames, and the row's verdict hung on when its first sample fell.
//
// A script for the page, given to page.evaluate after FRAME_HOOK (drag.ts), as a string: the page lacks
// esbuild's __name. It puts window.kbEach there:
//   watch(pairs): from the start of the next motor (or air, or spring) on, at each frame drawn, how far each
//     part of `pairs` is from where it stood at that start, against the other part of its pair (the
//     frame of the model if -1). Where every part stood is kept in window.placesAtStart.
//   begin(): starts now, for a motor started otherwise than by the page's own Play (the sweep's Ctrl-click).
//   stop(): no more; gives for each pair the largest figure (LDU or degrees, as motionOf in drag.ts) and in
//     how many frames it was 1 or more, then the largest of each (LDU, degrees), and in how many frames its place was
//     no number, which no figure counts; null if no motor started.
//   lost(): a part of each body, listed or not, whose place was no number in any frame, after stop() as well, until done():
//     one of `pairs` where the body has one.
//     So the output of a motor is asked too, which the page names only once the motor runs.
// `watch(pairs, controls)`: how far each of these parts turns on its own joint too, for turned() to give after
//   stop(): [part, the furthest from where it began, in radians], whole turns and all, which a pose can't tell.
// `watch(pairs, controls, pushed)`: where each pushed control turns back too, for ends() to give at any time, after
//   stop() as well, until done(): [part, the places it turned back at, the furthest it has come since], in
//   radians from where it stood when its own motor first started (see push-rounds.ts). `pushed`: [part, how far
//   back it must come to count]. Measured by its pose, as a joint of a loose pin's reads 0: against what it turns
//   in (Kinematics.housing), or, where it does not turn in that, what the first joint above it that turns turns in,
//   as the check does (its aim joint: the 42069's track units). Only while its own motor runs: the 42021's two
//   suspension arms (function 2) move each other, and each came to other ends in the other's turn than in its own.
export const EACH_FRAME = `(() => {
  const w = window;
  if (w.kbEach) return;
  const k = w.kinebrick;
  let frame = -1, inFrame = [], pairs = [], turns = [], waiting = false, watched = null, reading = null, pushed = [], playing = null, lost = new Set();
  // Each part from its body's pose: the places of all the parts (matrices) take too long for each frame, and
  // are asked for only where the mechanism has been read afresh.
  const needed = () => [...pairs.flat(), ...pushed.flatMap((c) => (c.against ? [c.part, ...c.against.map((a) => a.part)] : []))];
  const places = (all) => {
    const poseOf = (part) => k.kin.poses[k.mech.bodyOf[part]].clone();
    if (reading?.kin !== k.kin) {
      all ??= k.matrices();
      reading = { kin: k.kin, inBody: new Map(needed().map((part) => [part, poseOf(part).invert().multiply(all[part])])) };
    }
    return new Map(needed().map((part) => [part, poseOf(part).multiply(reading.inBody.get(part))]));
  };
  const against = (at, part, ref) => at.get(ref).clone().invert().multiply(at.get(part));
  // (A mechanism read afresh counts its joints' angles from there.)
  const lookAtTurns = () => {
    for (const t of turns) {
      const link = k.kin.parentLink?.(k.mech.bodyOf[t.part]);
      if (!link) continue;
      const angle = k.kin.jointAngles[link.joint];
      if (t.kin === k.kin) t.at += angle - t.angle;
      [t.kin, t.angle, t.most] = [k.kin, angle, Math.max(t.most, Math.abs(t.at))];
    }
  };
  // A motor starts, on a control of its own turn: the turn before is over. A control that can go only one way came to
  // one end in it, and home is its other.
  const begins = (part) => {
    lookForLost();
    for (const a of playing?.against ?? []) {
      if (a.way && a.ends.length % 2) a.ends.push(a.way > 0 ? a.most : a.least);
      a.way = 0;
    }
    const c = (playing = pushed.find((c) => c.part === part) ?? null);
    for (const a of c?.against ?? []) a.most = a.least = a.at;
    if (!c || c.against) return;
    // For the first time: what it is measured against, and where it stands.
    const bodies = [];
    for (let body = k.mech.bodyOf[part]; k.kin.parentLink(body); body = k.kin.parentLink(body).parent) bodies.push(k.kin.housing(body));
    c.against = [...new Set(bodies)].map((body) => ({ part: k.mech.bodyOf.indexOf(body), axis: null, at: 0, way: 0, most: 0, least: 0, ends: [] }));
    reading = null;
    const at = places();
    for (const a of c.against) a.start = against(at, part, a.part).invert();
  };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (a) => a.map((x) => x / Math.hypot(...a));
  // How far it has turned from its start, about the line it first turned about, whole turns and all.
  const turnOf = (a, now) => {
    const m = a.start.clone().multiply(now).elements;
    if (!a.axis) {
      const twice = [m[6] - m[9], m[8] - m[2], m[1] - m[4]];
      if (Math.hypot(...twice) < 0.01) return 0;
      a.axis = unit(twice);
      a.across = unit(cross(a.axis, Math.abs(a.axis[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    }
    const [x, y, z] = a.across;
    const to = [m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z];
    const angle = Math.atan2(dot(a.axis, cross(a.across, to)), dot(a.across, to));
    return angle + 2 * Math.PI * Math.round((a.at - angle) / (2 * Math.PI));
  };
  const lookAtEnds = () => {
    if (!pushed.some((c) => c.against)) return;
    const at = places();
    for (const c of pushed) for (const a of c.against ?? []) {
      const now = against(at, c.part, a.part);
      // A frame without a place tells no angle, and would leave it none for good: lost() names the part.
      if (!now.elements.every(Number.isFinite)) continue;
      a.at = turnOf(a, now);
      if (c !== playing) continue;
      [a.most, a.least] = [Math.max(a.most, a.at), Math.min(a.least, a.at)];
      const turnedBack = a.way >= 0 && a.most - a.at > c.back ? -1 : a.way <= 0 && a.at - a.least > c.back ? 1 : 0;
      if (!turnedBack) continue;
      if (a.way) a.ends.push(a.way > 0 ? a.most : a.least);
      [a.way, a.most, a.least] = [turnedBack, a.at, a.at];
    }
  };
  const lookForLost = () => {
    k.kin.poses.forEach((pose, body) => {
      if (pose.elements.every(Number.isFinite)) return;
      const part = pairs.find(([part]) => k.mech.bodyOf[part] === body)?.[0] ?? k.mech.bodyOf.indexOf(body);
      if (part >= 0) lost.add(part);
    });
  };
  // At each frame after stop(), while pushed controls play their rounds.
  const lookAtRounds = () => {
    lookForLost();
    lookAtEnds();
  };
  // Pins freed after the start may take the part measured against out of the frame: a part that is still in it goes on for
  // it, from where that one stood then.
  const keepToFrame = () => {
    if (!inFrame.length || k.mech.bodyOf[inFrame[0]] === 0) return;
    const left = inFrame[0];
    inFrame = inFrame.filter((part) => k.mech.bodyOf[part] === 0);
    if (!inFrame.length) return;
    reading = null;
    pairs.forEach(([part, ref], i) => {
      if (ref !== left || !watched[i].ofFrame) return;
      pairs[i] = [part, inFrame[0]];
      watched[i].before = w.placesAtStart[inFrame[0]].clone().invert().multiply(w.placesAtStart[part]);
    });
  };
  const look = () => {
    keepToFrame();
    lookAtTurns();
    lookAtEnds();
    const at = places();
    pairs.forEach(([part, ref], i) => {
      const before = watched[i].before;
      const turn = before.clone().invert().multiply(against(at, part, ref)).elements;
      const degrees = (Math.acos(Math.max(-1, Math.min(1, (turn[0] + turn[5] + turn[10] - 1) / 2))) * 180) / Math.PI;
      const [now, kept] = [at.get(part).elements, at.get(ref).clone().multiply(before).elements];
      const ldu = Math.hypot(now[12] - kept[12], now[13] - kept[13], now[14] - kept[14]);
      const went = Math.max(degrees, ldu);
      if (!Number.isFinite(went)) return void watched[i].noNumber++;
      [watched[i].ldu, watched[i].degrees] = [Math.max(watched[i].ldu, ldu), Math.max(watched[i].degrees, degrees)];
      watched[i].most = Math.max(watched[i].most, went);
      if (went >= 1) watched[i].frames++;
    });
    lookForLost();
  };
  const started = () => {
    if (!waiting) return;
    waiting = false;
    // Freed pins may have left the part measured against in another body than the frame (see kbFrame in drag.ts).
    inFrame = k.mech.bodyOf.flatMap((body, part) => (body === 0 ? [part] : []));
    const ofFrame = pairs.map(([, ref]) => ref === frame);
    pairs = pairs.map(([part, ref], i) => [part, ofFrame[i] ? inFrame[0] : ref]);
    w.placesAtStart = k.matrices();
    const at = places(w.placesAtStart);
    watched = pairs.map(([part, ref], i) => ({ before: against(at, part, ref), ofFrame: ofFrame[i], most: 0, ldu: 0, degrees: 0, frames: 0, noNumber: 0 }));
    lookAtTurns();
    w.kbFrames.onFrame = look;
  };
  for (const name of ['startMotor', 'startAir', 'startSpring']) {
    const start = k.interaction[name];
    k.interaction[name] = (...args) => {
      started();
      begins(args[0]);
      return start(...args);
    };
  }
  w.kbEach = {
    watch: (list, controls = [], ends = []) => {
      [pushed, playing] = [ends.map(([part, back]) => ({ part, back, against: null })), null];
      turns = controls.map((part) => ({ part, kin: null, angle: 0, at: 0, most: 0 }));
      frame = k.mech.bodyOf.indexOf(0);
      pairs = list.map(([part, ref]) => [part, ref < 0 ? frame : ref]);
      [waiting, watched, reading, w.placesAtStart, w.kbFrames.onFrame, lost] = [true, null, null, null, null, new Set()];
    },
    begin: started,
    stop: () => {
      if (watched) look();
      const out = watched && watched.map((x) => [x.most, x.frames, x.ldu, x.degrees, x.noNumber]);
      [waiting, watched, w.kbFrames.onFrame] = [false, null, pushed.length ? lookAtRounds : null];
      return out;
    },
    lost: () => [...lost],
    ends: () => pushed.map((c) => {
      const a = c.against?.find((a) => a.way || a.ends.length);
      return [c.part, a?.ends ?? [], a?.way ? (a.way > 0 ? a.most : a.least) : 0];
    }),
    done: () => { w.kbFrames.onFrame = null; },
    turned: () => turns.filter((t) => t.kin).map((t) => [t.part, t.most]),
  };
})()`;
