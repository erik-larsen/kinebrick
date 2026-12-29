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
//   stop(): no more; gives for each pair the largest figure (LDU or degrees, as motionOf in drag.ts) and in
//     how many frames it was 1 or more; null if no motor started.
// `watch(pairs, controls)`: how far each of these parts turns on its own joint too, for turned() to give after
//   stop(): [part, the furthest from where it began, in radians], whole turns and all, which a pose can't tell.
export const EACH_FRAME = `(() => {
  const w = window;
  if (w.kbEach) return;
  const k = w.kinebrick;
  let frame = -1, pairs = [], turns = [], waiting = false, watched = null, reading = null;
  // Each part from its body's pose: the places of all the parts (matrices) take too long for each frame, and
  // are asked for only where the mechanism has been read afresh.
  const places = (all) => {
    const poseOf = (part) => k.kin.poses[k.mech.bodyOf[part]].clone();
    if (reading?.kin !== k.kin) {
      all ??= k.matrices();
      reading = { kin: k.kin, inBody: new Map(pairs.flat().map((part) => [part, poseOf(part).invert().multiply(all[part])])) };
    }
    return new Map(pairs.flat().map((part) => [part, poseOf(part).multiply(reading.inBody.get(part))]));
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
  const look = () => {
    lookAtTurns();
    const at = places();
    pairs.forEach(([part, ref], i) => {
      const before = watched[i].before;
      const turn = before.clone().invert().multiply(against(at, part, ref)).elements;
      const degrees = (Math.acos(Math.max(-1, Math.min(1, (turn[0] + turn[5] + turn[10] - 1) / 2))) * 180) / Math.PI;
      const [now, kept] = [at.get(part).elements, at.get(ref).clone().multiply(before).elements];
      const went = Math.max(degrees, Math.hypot(now[12] - kept[12], now[13] - kept[13], now[14] - kept[14]));
      watched[i].most = Math.max(watched[i].most, went);
      if (went >= 1) watched[i].frames++;
    });
  };
  const started = () => {
    if (!waiting) return;
    waiting = false;
    // Freed pins may have left the part measured against in another body than the frame (see kbFrame in drag.ts).
    const first = k.mech.bodyOf.indexOf(0);
    pairs = pairs.map(([part, ref]) => [part, ref === frame && k.mech.bodyOf[ref] !== 0 ? first : ref]);
    w.placesAtStart = k.matrices();
    const at = places(w.placesAtStart);
    watched = pairs.map(([part, ref]) => ({ before: against(at, part, ref), most: 0, frames: 0 }));
    lookAtTurns();
    w.kbFrames.onFrame = look;
  };
  for (const name of ['startMotor', 'startAir', 'startSpring']) {
    const start = k.interaction[name];
    k.interaction[name] = (...args) => {
      started();
      return start(...args);
    };
  }
  w.kbEach = {
    watch: (list, controls = []) => {
      turns = controls.map((part) => ({ part, kin: null, angle: 0, at: 0, most: 0 }));
      frame = k.mech.bodyOf.indexOf(0);
      pairs = list.map(([part, ref]) => [part, ref < 0 ? frame : ref]);
      [waiting, watched, reading, w.placesAtStart, w.kbFrames.onFrame] = [true, null, null, null, null];
    },
    stop: () => {
      if (watched) look();
      const out = watched && watched.map((x) => [x.most, x.frames]);
      [waiting, watched, w.kbFrames.onFrame] = [false, null, null];
      return out;
    },
    turned: () => turns.filter((t) => t.kin).map((t) => [t.part, t.most]),
  };
})()`;
