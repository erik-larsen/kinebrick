// What moves a part while another control turns, on the page (a measure, for the 8880's function 7 then 8): each of the
// solver's calls that moved `part` against the frame by 0.02 LDU or more itself, not through a call inside it, with the calls it
// was made from, and how the loops stood. Nothing of the solver is changed. `own`: the part whose joint the earlier row turns;
// what moves `part` as that one is turned is left out. window.armTrace() gives the lines since it was last asked.
export const armTrace = (part: number, own: number) => `(() => {
  const k = window.kinebrick;
  const proto = Object.getPrototypeOf(k.kin);
  const names = ['turnJoint', 'turnJointPlain', 'turnJointAsked', 'turnBackOnTrail', 'springsBackOnTrail', 'settleStep', 'turnInPieces', 'turnJointNearOrigin', 'advance', 'closeLoops', 'closeQuietly', 'closeFirmRows', 'move', 'settle', 'restore', 'restoreStepState', 'letGoAfterDrag', 'holdWhatTheDragDoesntNeed', 'playPastJump', 'jointMotion'];
  const at = (kin) => {
    const b = k.mech.bodyOf[${part}];
    const [f, p] = [kin.poses[0].elements, kin.poses[b].elements];
    const d = [p[12] - f[12], p[13] - f[13], p[14] - f[14]];
    return [0, 1, 2].map((c) => d[0] * f[4 * c] + d[1] * f[4 * c + 1] + d[2] * f[4 * c + 2]);
  };
  const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const stack = [];
  let lines = new Map();
  let last = null;
  let count = 0;
  const note = (by, words) => {
    const c = lines.get(words) ?? { n: 0, sum: 0, most: 0, first: Math.round(performance.now()) };
    c.n++; c.sum += by; c.most = Math.max(c.most, by);
    lines.set(words, c);
  };
  const ownJoint = (kin) => kin.parentLink(k.mech.bodyOf[${own}])?.joint ?? -1;
  for (const name of names) {
    const f = proto[name];
    if (typeof f !== 'function') continue;
    proto[name] = function (...a) {
      if (this !== k.kin) return f.apply(this, a);
      const before = at(this);
      if (!stack.length && last && far(last, before) >= 0.02) note(far(last, before), 'outside the solver\\'s calls');
      const turning = this.drag.turning?.joint ?? -1;
      const self = { name, inside: 0 };
      let gaps = '';
      if (name === 'closeLoops' && turning !== ownJoint(this)) {
        const open = this.openGaps().open;
        const stands = this.closingStands;
        gaps = ' | open ' + [...open].sort((x, y) => y[1].gap.length() - x[1].gap.length()).slice(0, 3).map(([j, g]) => 'j' + j + ' ' + g.gap.length().toExponential(1) + (stands?.has(j) ? ' stands' : '')).join(', ') + '; most ' + this.loopOpening().most.toExponential(1) + '; stands ' + (stands ? stands.size : 'none') + '; drag standing ' + (this.drag.standing ? this.drag.standing.size + ' of ' + [...this.drag.standing.keys()].slice(0, 4).join(' ') : 'none') + '; opened by j' + this.openedBy;
      }
      self.gaps = gaps || (stack.length ? stack[stack.length - 1].gaps : ''); // a move within a close says how that close found the loops
      stack.push(self);
      let result;
      try {
        return (result = f.apply(this, a));
      } finally {
        stack.pop();
        const now = at(this);
        const by = far(before, now);
        if (stack.length) stack[stack.length - 1].inside += by; else last = now;
        if (by - self.inside >= 0.02 && turning !== ownJoint(this)) {
          // Each close in words of its own, the first 40: how the loops stood is what is asked.
          const words = [...stack.map((s) => s.name), name].join(' > ') + ' (turning j' + turning + ', keep ' + (name === 'closeLoops' ? a[0] : name === 'advance' ? a[2] : '-') + ')' + (self.gaps && count++ < 40 ? self.gaps : '');
          note(by - self.inside, words);
        }
      }
    };
  }
  window.armTrace = () => {
    const out = [...lines].sort((a, b) => a[1].first - b[1].first).map(([w, c]) => c.n + 'x sum ' + c.sum.toFixed(2) + ' most ' + c.most.toFixed(2) + ' from ' + c.first + ' ms: ' + w);
    lines = new Map(); count = 0;
    return out;
  };
})()`;
