// The model's state as another control than `own`'s begins to turn, and the turns it is asked from there, for each such drag in which `part`
// moved against the frame by 0.05 LDU or more (a measure, for a test of the 8880's function 7 then 8 to start from the page's own state).
// Nothing of the solver is changed. window.armStates() gives them as JSON since it was last asked: angles and roots as far as they are not as built.
export const armStates = (part: number, own: number) => `(() => {
  const k = window.kinebrick;
  const proto = Object.getPrototypeOf(k.kin);
  const at = (kin) => {
    const [f, p] = [kin.poses[0].elements, kin.poses[k.mech.bodyOf[${part}]].elements];
    const d = [p[12] - f[12], p[13] - f[13], p[14] - f[14]];
    return [0, 1, 2].map((c) => d[0] * f[4 * c] + d[1] * f[4 * c + 1] + d[2] * f[4 * c + 2]);
  };
  const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  let states = []; let now = null;
  const end = (kin) => { if (now) { now.moved = far(now.at, at(kin)); if (now.most >= 0.05 || now.moved >= 0.05) states.push(now); now = null; } };
  const hold = proto.holdWhatTheDragDoesntNeed;
  proto.holdWhatTheDragDoesntNeed = function (...a) {
    if (this !== k.kin) return hold.apply(this, a);
    end(this);
    const own = this.parentLink(k.mech.bodyOf[${own}])?.joint ?? -1;
    const joint = a[2] ?? -1;
    if (joint >= 0 && joint !== own) {
      const s = this.snapshot();
      const loops = this.loopOpening();
      now = { ms: Math.round(performance.now()), joint, grabbed: a[0], openedBy: this.openedBy, open: loops.most, openAt: loops.joint, at: at(this), most: 0, turns: [], lifted: !!this.options.lifted, scrub: this.scrub, keepsPoses: this.keepsPoses,
        angles: s.jointAngles.flatMap((x, j) => (x === 0 ? [] : [[j, x]])), roots: [...s.roots].map(([b, m]) => [b, [...m.elements]]) };
    }
    return hold.apply(this, a);
  };
  const turn = proto.turnJoint;
  let deep = 0;
  proto.turnJoint = function (joint, angle, allowed, maxStep) {
    if (this !== k.kin || !now || joint !== now.joint || deep) return turn.call(this, joint, angle, allowed, maxStep);
    const [tries, full] = [this.triesLeft, this.inFull];
    deep++;
    let went = null;
    try {
      return (went = turn.call(this, joint, angle, allowed, maxStep));
    } finally {
      deep--;
      const moved = far(now.at, at(this));
      now.most = Math.max(now.most, moved);
      if (now.turns.length < 40) now.turns.push([angle, maxStep ?? null, tries, full, went, +moved.toFixed(5)]);
    }
  };
  window.armStates = () => {
    end(k.kin);
    const out = states.slice(0, 3).map((s) => JSON.stringify(s));
    states = [];
    return out;
  };
})()`;
