// What the Play button's motor does over time, counted: controls of the Mechanisms card set going as the card sets
// them, in Node, with the page's own motor code (src/interaction.ts), its solver and the model's real contacts, on
// stand-ins for the page. No browser runs, and nothing is timed: the clock goes on by one frame's length a frame.
//
//   npx tsx scripts/count-plays.ts --out counts.json [--tree <folder>] [--rows 42022/1,42037/4] [--frames 17,20,25,33]
//                                  [--rpm 15,60] [--seconds 10] [--share 1/4]
//   npx tsx scripts/count-plays.ts --compare <before.json> <after.json>
//
// --tree plays the code of another checkout, which must have its own node_modules, ldraw and omr: every head is
// counted by this one script. Both ways first, each frame length and each speed (15 turns a minute is the page's own).
// For each Play it writes:
//   stop: the frame at which the motor stopped for good, and what the page says then;
//   short: strokes of under SHORT degrees between two turns back, which a person sees as trembling;
//   jumps: frames that carried the control more than JUMP degrees further than its motor turns in one;
//   first and last: where it turned back at first and at last, each way, so that a swing that dies away shows.
// A stroke goes from one turn back to the next as the motor itself takes them, inside a frame too: read at the frames'
// ends, whole swings taken within one long frame at 60 turns a minute looked like strokes of half a degree.
//
// Not as on the page: the tyres' scrub is not raised where a control needs it, and frames are of one length.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SHORT = 1;
const JUMP = 5;
const DEGREES = 180 / Math.PI;

// The controls that come to ends in their Play, or did badly there once (set/function, or set/function/control
// where the function lists several).
const ROWS = `9394/4 8257/4 8844/1 42122/3 8012/1 9392/5 42038/4 42054/11 8002/2 42124/1 42105/1 8257/3 8448/5 42110/7
  42054/14 42125/4 42129/8 42077/7 8245/8 42077/4 42108/3 42000/6 42108/1 42037/4 42069/7 42129/6 42096/5 42022/1
  42056/6 42115/7 8275/5`.split(/\s+/);

export type Play = {
  row: string; part: number; way: number; ms: number; rpm: number; frames: number;
  stop: { frame: number; why: string | null } | null;
  strokes: number; short: number; shortest: number | null; jumps: number[];
  first: [number | null, number | null]; last: [number | null, number | null]; // the turn back up, and down
  open: number; // the most its loops stood open, in LDU
};
const keyOf = (p: Play) => `${p.row} p${p.part} ${p.way > 0 ? 'up' : 'down'} first, ${p.rpm} rpm, ${p.ms} ms`;
const swing = ([up, down]: Play['first']) => (up === null || down === null ? null : up - down);
// Its last swing under half its first: it dies away.
const dies = (p: Play) => (swing(p.first) ?? 0) > 2 * SHORT && (swing(p.last) ?? Infinity) < swing(p.first)! / 2;

// The strokes and ends of a Play, from where it turned back, one after another.
export function strokesOf(turns: number[]): Pick<Play, 'strokes' | 'short' | 'shortest' | 'first' | 'last'> {
  const strokes = turns.slice(1).map((at, i) => at - turns[i]);
  const up = turns.filter((_, i) => (i ? strokes[i - 1] > 0 : strokes[0] < 0));
  const down = turns.filter((_, i) => (i ? strokes[i - 1] < 0 : strokes[0] > 0));
  const lengths = strokes.map(Math.abs);
  return {
    strokes: strokes.length,
    short: lengths.filter((x) => x < SHORT).length,
    shortest: lengths.length ? Math.min(...lengths) : null,
    first: [up[0] ?? null, down[0] ?? null],
    last: [up.at(-1) ?? null, down.at(-1) ?? null],
  };
}

// What `after` does worse than `before`, and better, by the same Plays.
export function compare(before: Play[], after: Play[]): { worse: string[]; better: string[]; both: number } {
  const was = new Map(before.map((p) => [keyOf(p), p]));
  const worse: string[] = [];
  const better: string[] = [];
  let both = 0;
  for (const p of after) {
    const b = was.get(keyOf(p));
    if (!b) continue;
    both++;
    const say = (more: boolean, what: string) => (more ? worse : better).push(`${keyOf(p)}: ${what}`);
    if (!!b.stop !== !!p.stop) say(!!p.stop, p.stop ? `stops at frame ${p.stop.frame} (${p.stop.why})` : `no longer stops (it did at frame ${b.stop!.frame})`);
    if (b.short !== p.short) say(p.short > b.short, `${b.short} -> ${p.short} strokes under ${SHORT} degree`);
    if (b.jumps.length !== p.jumps.length) say(p.jumps.length > b.jumps.length, `${b.jumps.length} -> ${p.jumps.length} jumps`);
    if (dies(b) !== dies(p)) say(dies(p), dies(p) ? 'its swing dies away' : 'its swing no longer dies away');
  }
  return { worse, better, both };
}

const read = (file: string): Play[] => JSON.parse(readFileSync(file, 'utf-8'));
const one = (x: number | null) => (x === null ? '-' : x.toFixed(1));
const inWords = (p: Play) =>
  `${keyOf(p)}: ${p.strokes} strokes, ${p.short} short (least ${one(p.shortest)}), ${p.jumps.length} jumps${p.jumps.length ? ` (${p.jumps.map(one).join(' ')})` : ''}, turns ${p.first.map(one).join('/')} then ${p.last.map(one).join('/')}${dies(p) ? ' DIES AWAY' : ''}${p.stop ? ` STOPS at frame ${p.stop.frame}: ${p.stop.why}` : ''}, open ${p.open.toFixed(3)}`;

export async function count(tree: string, rows: string[], frames: number[], rpms: number[], seconds: number, done: (p: Play) => void, ways = [1, -1]) {
  if (process.cwd() !== tree) process.chdir(tree);
  const from = <T>(path: string): Promise<T> => import(pathToFileURL(join(tree, path)).href);
  const three = await from<typeof import('three')>('node_modules/three/build/three.module.js');
  const { loadModel } = await from<typeof import('./load-model.ts')>('scripts/load-model.ts');
  const { partShapes } = await from<typeof import('./part-shapes.ts')>('scripts/part-shapes.ts');
  const { Collisions, connectedPairs, keptFileName, pairNumber } = await from<typeof import('../src/collisions.ts')>('src/collisions.ts');
  const { likeParts, neverStops, turnsWithAWheel } = await from<typeof import('../src/mechanism.ts')>('src/mechanism.ts');
  const { Kinematics } = await from<typeof import('../src/kinematics.ts')>('src/kinematics.ts');
  const { setUpInteraction } = await from<typeof import('../src/interaction.ts')>('src/interaction.ts');

  let now = 0;
  performance.now = () => now;
  const nothing = () => {};
  const element = () => ({ addEventListener: nothing, style: {}, offsetWidth: 0, offsetHeight: 0, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) });
  Object.assign(globalThis, { document: { getElementById: element }, window: { addEventListener: nothing, innerWidth: 800, innerHeight: 600 } });

  const files = readdirSync('data/sets');
  let loaded = { model: '', read: null as any, shapes: null as any };
  for (const row of rows) {
    const [set, number, which] = row.split('/');
    const file = files.find((f) => f === `${set}.json` || f === `${set}-1.json`);
    if (!file) throw new Error(`${row}: no such set`);
    const { curated } = JSON.parse(readFileSync(join('data/sets', file), 'utf-8'));
    const fn = curated.functions[Number(number) - 1];
    if (fn.first || fn.frees) throw new Error(`${row}: its first steps or freed pins are not done here`);
    const part = Number(/^p(\d+)/.exec([fn.control].flat()[Number(which ?? 1) - 1])![1]);
    const model: string = fn.model ?? curated.model;
    if (loaded.model !== model) {
      const whole = await loadModel(model, true);
      loaded = { model, read: whole, shapes: await partShapes(model, whole.text, whole.parts) };
    }
    const { read: whole, shapes } = loaded;
    const { mech } = whole.read(whole.parts, new Set());
    const { parts } = whole;
    const near: [number, number][] = JSON.parse(readFileSync(`data/collisions/${keptFileName(model)}.json`, 'utf-8')).near;
    for (const rpm of rpms) for (const ms of frames) for (const way of ways) {
      const kin = new Kinematics(mech, { lifted: !!fn.lifted });
      const placed = () => parts.map((p: any, i: number) => kin.poses[mech.bodyOf[i]].clone().multiply(p.matrix));
      const built = placed();
      const connected = connectedPairs(mech);
      const collisions = new Collisions(parts.map((p: any, i: number) => (p.path || p.flexible || mech.roles[i] === 'air hose' ? [] : shapes[i].shape)), mech.bodyOf, connected, built, true);
      collisions.like = likeParts(mech, parts.map((p: any, i: number) => ({ name: p.name, matrix: built[i] })));
      for (const key of collisions.faceToFace(mech, built).keys()) connected.add(key);
      collisions.ignored = neverStops(mech);
      collisions.turning = turnsWithAWheel(mech, parts.map((p: any) => p.matrix));
      collisions.setNear(collisions.candidates(mech.bodyOf, connected, built), new Set(near.map(([a, b]) => pairNumber(a, b, parts.length))), built, built);
      collisions.prepare(1e9);
      // As main.ts's blockedBy: a part met, then an end of travel, then the ground.
      const blockedBy = () => {
        const at = placed();
        const pair = collisions.check(at, kin.movedBy);
        const limit = pair ? null : kin.atLimit();
        const met = pair ?? (limit || kin.groundY === null ? null : collisions.belowGround(at, (i) => kin.groundOf(mech.bodyOf[i]), built));
        kin.met = () => met;
        kin.grazes ??= { ...collisions.grazes(placed, () => kin.movedBy), stands: () => blockedBy() === null };
        return met ?? limit;
      };
      const ldrawSpace = new three.Group();
      ldrawSpace.rotation.x = Math.PI;
      const drawn = new three.Group();
      for (const _ of parts) {
        const object = new three.Group().add(new three.Mesh(new three.BoxGeometry(1, 1, 1)));
        object.matrixAutoUpdate = false;
        drawn.add(object);
      }
      ldrawSpace.add(drawn);
      const place = () => {
        placed().forEach((m: any, i: number) => drawn.children[i].matrix.copy(m));
        ldrawSpace.updateMatrixWorld(true);
      };
      place();
      const turns: number[] = [];
      let joint = -1;
      const at = () => kin.jointAngles[joint] * DEGREES;
      const setup = {
        renderer: { domElement: element() }, camera: new three.PerspectiveCamera(), controls: { addEventListener: nothing },
        ldrawSpace, model: drawn, partNames: parts.map((p: any) => p.name), mech, kin,
        appearance: { update: nothing, flashBlocked: nothing }, partTitle: async (name: string) => name,
        onMoved: place, onFreezeChanged: nothing, onTurned: nothing, onDragEnded: nothing, onMotionStarted: nothing,
        // Called as the motor turns back, among others.
        onMotorChanged: () => void (joint >= 0 && interaction.motorRunning() && turns.push(at())),
        feel: true, allowScrub: () => null, scrubLimit: 0, blockedBy,
        slideOf: () => null, stickOf: () => null, shiftStick: nothing, shift: nothing,
        pinsToFree: async () => [], pinsToShift: async () => ({ pins: [], why: null }), freePins: nothing,
      };
      const interaction = setUpInteraction(setup as any);
      interaction.setMotorRpm(rpm);
      const said = interaction.startMotor(part, new three.Vector3(900, 700, 1100), false, undefined, false, way, [], false, fn.endless === true);
      joint = kin.parentLink(mech.bodyOf[part])?.joint ?? -1;
      const play: Play = { row, part, way, ms, rpm, frames: Math.round((seconds * 1000) / ms), stop: null, strokes: 0, short: 0, shortest: null, jumps: [], first: [null, null], last: [null, null], open: 0 };
      if (said) play.stop = { frame: 0, why: said };
      let was = joint < 0 ? 0 : at();
      for (let frame = 1; frame <= play.frames && !play.stop; frame++) {
        now += ms;
        interaction.runMotor(ms / 1000);
        await new Promise((r) => setImmediate(r));
        const went = at() - was;
        was += went;
        if (Math.abs(went) > (rpm * 6 * ms) / 1000 + JUMP) play.jumps.push(went);
        play.open = Math.max(play.open, kin.loopOpening().most);
        if (!interaction.motorRunning()) play.stop = { frame, why: String(interaction.motorEnded()) };
      }
      done(Object.assign(play, strokesOf(turns)));
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const given = (name: string, usual: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : usual);
  if (args[0] === '--compare') {
    const { worse, better, both } = compare(read(args[1]), read(args[2]));
    for (const [what, lines] of [['worse', worse], ['better', better]] as const) console.log(`${lines.length} ${what}\n${lines.map((l) => `  ${l}`).join('\n')}`);
    console.log(`${both} Plays in both`);
  } else {
    const out = given('--out', '');
    if (!out) throw new Error('--out <file> is needed');
    const file = resolve(out);
    const [share, of] = given('--share', '1/1').split('/').map(Number);
    const rows = given('--rows', ROWS.join()).split(',').filter((_, i) => i % of === share - 1);
    const numbers = (name: string, usual: string) => given(name, usual).split(',').map(Number);
    const plays: Play[] = [];
    await count(resolve(given('--tree', fileURLToPath(new URL('..', import.meta.url)))), rows, numbers('--frames', '17,20,25,33'), numbers('--rpm', '15,60'), Number(given('--seconds', '10')), (p) => {
      plays.push(p);
      writeFileSync(file, `${JSON.stringify(plays, null, 1)}\n`); // each as it comes: a run cut short keeps what it has
      console.log(inWords(p));
    });
    console.log(`${plays.length} Plays: ${plays.filter((p) => p.stop).length} stop, ${plays.filter((p) => p.short).length} with short strokes, ${plays.filter((p) => p.jumps.length).length} with jumps, ${plays.filter(dies).length} die away`);
  }
}
