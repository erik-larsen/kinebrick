// What Play does over time, counted: rows of the Mechanisms card played as the card plays them, in Node, with the
// page's own motor code, its solver and the model's real contacts, on stand-ins for the page. No browser runs, and
// nothing is timed: the clock goes on by one frame's length a frame.
//
//   npx tsx scripts/count-plays.ts --out counts.json [--tree <folder>] [--rows 42022/1,42037/4] [--frames 17,20,25,33]
//                                  [--rpm own,60] [--seconds 10] [--plain] [--share 1/4]
//   npx tsx scripts/count-plays.ts --compare <before.json> <after.json>
//
// --tree plays the code of another checkout, which must have its own node_modules, ldraw and omr: every head is
// counted by this one script. --rpm own: the row's own speed on the card, 15 turns a minute where it has none. Each
// row is played both ways first, but for a control the card gives a way.
// For each Play it writes:
//   stop: the frame at which it stopped for good, and what the page says then;
//   short: strokes of under SHORT degrees between two turns back, which a person sees as trembling;
//   jumps: frames that carried the control more than JUMP degrees further than its motor turns in one;
//   turns: where it turned back, one after another, by control, in degrees of the control's joint from as built (LDU
//     for a slide); first and last: the first and the last of them each way, so that a swing that dies away shows.
// A stroke goes from one turn back to the next as the motor itself takes them, inside a frame too: read at the frames'
// ends, whole swings taken within one long frame at 60 turns a minute looked like strokes of half a degree.
//
// THE PAGE'S SET-UP, what is taken from it and where it stands there. Check it here first when a figure surprises: two
// harnesses without parts of it gave faults on 29 December 2026 that the page does not have.
//   the row: panelsOf (src/panel-rows.ts), as the site builds the card's: its control, way, speed, `endless`, `pushed`,
//     `together`, the model lifted, the parts held (startHeld in src/first-steps.ts) and the pins freed (`shift`);
//   several controls: played in turn, one round each, as playInTurn in src/main.ts, by controlsInTurn, homeAgain and
//     reachOf (src/row-controls.ts); a first control that shows all there is plays on by itself;
//   the motor: setUpInteraction (src/interaction.ts) with `feel` on, so that it runs up to speed (FEEL in src/main.ts).
//     The Play test (scripts/drags/panel.ts) opens the page with option=plain, which turns that off, and plays a row of
//     several controls at 15 turns a minute and any other at 60 or its own speed where that is more: to hold a count
//     against its records, give --plain and the row's speed there;
//   what stops a part: blockedBy in src/main.ts: a part met, else an end of travel, else the ground; with grazes;
//   the contacts (`new Collisions` in src/main.ts): the parts' shapes without hoses and paths, connected pairs and those
//     face to face left out, `like`, `ignored`, `turning`, what stands in the way (data/obstacles.json), and the kept
//     list of parts that touch, or nearly, as built (data/collisions). Without that list the 42037's rear arm met a
//     contact at -8.5 degrees that it has not.
// LEFT OUT, so that a row which needs it differs from the page:
//   frames are of one length, none is slow: the page cuts a frame's work after 30 ms, and rests after one of a second;
//   the tyres' scrub is not raised where a control needs it (allowScrub): such a row stops here and says so;
//   rings that a catch shifts do not shift (shiftDue, onDragEnded), and a catch and its ring count as parts that meet;
//   springs, hanging loads (`hangs`) and air do nothing by themselves.
// NOT PLAYED, with the reason in place of a Play: rows with first steps, air or springs, and controls whose pins the page
// would search for. A function that is not on the card is played as a Ctrl-click on its first control plays it, on and
// on, and its Plays say `card: false`: the page's card has nothing to compare them with.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SHORT = 1;
const JUMP = 5;
const DEGREES = 180 / Math.PI;

// Rows that come to ends in their Play, or did badly there once (set/function).
const ROWS = `8094/2 8094/1 9394/4 8257/4 8844/1 42122/3 8012/1 9392/5 42038/4 42054/11 8002/2 42124/1 42105/1 8257/3 8448/5 42110/7
  42054/14 42125/4 42129/8 42077/7 8245/8 42077/4 42108/3 42000/6 42108/1 42037/4 42069/7 42129/6 42096/5 42022/1
  42056/6 42115/7 8275/5`.split(/\s+/);

export type Play = {
  row: string; card: boolean; part: number; way: number; ms: number; rpm: number | 'own'; frames: number; error?: string;
  stop: { frame: number; why: string | null } | null;
  turns: [part: number, at: number][][]; // by the control's start
  strokes: number; short: number; shortest: number | null; jumps: number[];
  first: [number | null, number | null]; last: [number | null, number | null]; // the turn back up, and down
  open: number; // the most its loops stood open, in LDU
};
const keyOf = (p: Play) => `${p.row} p${p.part} ${p.way > 0 ? 'up' : 'down'} first, ${p.rpm === 'own' ? 'own speed' : `${p.rpm} rpm`}, ${p.ms} ms`;
const swing = ([up, down]: Play['first']) => (up === null || down === null ? null : up - down);
// Its last swing under half its first: it dies away.
const dies = (p: Play) => (swing(p.first) ?? 0) > 2 * SHORT && (swing(p.last) ?? Infinity) < swing(p.first)! / 2;

// The strokes and ends of a Play, from where it turned back, one after another, in each of its starts; the ends are the
// first control's.
export function strokesOf(starts: Play['turns']): Pick<Play, 'strokes' | 'short' | 'shortest' | 'first' | 'last'> {
  const lengths: number[] = [];
  const up: number[] = [];
  const down: number[] = [];
  for (const turns of starts) {
    const strokes = turns.slice(1).map(([, at], i) => at - turns[i][1]);
    lengths.push(...strokes.map(Math.abs));
    if (strokes.length && turns[0][0] === starts[0]?.[0]?.[0]) turns.forEach(([, at], i) => ((i ? strokes[i - 1] > 0 : strokes[0] < 0) ? up : down).push(at));
  }
  return {
    strokes: lengths.length,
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
const inWords = (p: Play) => p.error ? `${p.row}: NOT PLAYED: ${p.error}` :
  `${keyOf(p)}${p.card ? '' : ' (not on the card)'}: ${p.strokes} strokes, ${p.short} short (least ${one(p.shortest)}), ${p.jumps.length} jumps${p.jumps.length ? ` (${p.jumps.map(one).join(' ')})` : ''}, turns ${p.first.map(one).join('/')} then ${p.last.map(one).join('/')}${dies(p) ? ' DIES AWAY' : ''}${p.stop ? ` STOPS at frame ${p.stop.frame}: ${p.stop.why}` : ''}, open ${p.open.toFixed(3)}`;

export async function count(tree: string, rows: string[], frames: number[], rpms: Play['rpm'][], seconds: number, done: (p: Play) => void, ways = [1, -1], feel = true) {
  if (process.cwd() !== tree) process.chdir(tree);
  const from = <T>(path: string): Promise<T> => import(pathToFileURL(join(tree, path)).href);
  const three = await from<typeof import('three')>('node_modules/three/build/three.module.js');
  const { loadModel } = await from<typeof import('./load-model.ts')>('scripts/load-model.ts');
  const { partShapes } = await from<typeof import('./part-shapes.ts')>('scripts/part-shapes.ts');
  const { Collisions, connectedPairs, keptFileName, pairNumber } = await from<typeof import('../src/collisions.ts')>('src/collisions.ts');
  const { likeParts, motorRunPart, neverStops, turnsWithAWheel } = await from<typeof import('../src/mechanism.ts')>('src/mechanism.ts');
  const { Kinematics } = await from<typeof import('../src/kinematics.ts')>('src/kinematics.ts');
  const { DEFAULT_RPM, setUpInteraction } = await from<typeof import('../src/interaction.ts')>('src/interaction.ts');
  const { panelsOf } = await from<typeof import('../src/panel-rows.ts')>('src/panel-rows.ts');
  const { controlsInTurn, homeAgain, reachOf } = await from<typeof import('../src/row-controls.ts')>('src/row-controls.ts');
  const { obstacleParts } = await from<typeof import('../src/obstacles.ts')>('src/obstacles.ts');
  type M4 = InstanceType<typeof three.Matrix4>;
  type RowControl = import('../src/panel-rows.ts').RowControl;

  let now = 0;
  performance.now = () => now;
  const nothing = () => {};
  const element = () => ({ addEventListener: nothing, style: {}, offsetWidth: 0, offsetHeight: 0, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) });
  Object.assign(globalThis, { document: { getElementById: element }, window: { addEventListener: nothing, innerWidth: 800, innerHeight: 600 } });

  // As movedOn and apart in main.ts: how far one place is from another, in LDU, and in LDU or degrees, whichever is more.
  const middle = (m: M4) => new three.Vector3().setFromMatrixPosition(m);
  const movedOn = (a: M4, b: M4) => middle(a).distanceTo(middle(b));
  const apart = (a: M4, b: M4) => {
    const turn = new three.Quaternion().setFromRotationMatrix(a.clone().invert().multiply(b));
    return Math.max(movedOn(a, b), 2 * Math.acos(Math.min(1, Math.abs(turn.w))) * DEGREES);
  };

  const json = (file: string) => JSON.parse(readFileSync(file, 'utf-8'));
  const kinds = json('data/mechanisms.json').kinds;
  const files = readdirSync('data/sets');
  let loaded = { model: '', read: null as any, shapes: null as any };
  for (const name of rows) {
    const [wanted, number] = name.split('/');
    const set = [wanted, `${wanted}-1`].find((s) => files.includes(`${s}.json`));
    const none: Play = { row: name, card: true, part: -1, way: 1, ms: 0, rpm: 'own', frames: 0, stop: null, turns: [], strokes: 0, short: 0, shortest: null, jumps: [], first: [null, null], last: [null, null], open: 0 };
    try {
      if (!set) throw new Error('no such set');
      const record = json(`data/sets/${set}.json`);
      const fn = record.curated.functions[Number(number) - 1];
      const model: string = fn.model ?? record.curated.model;
      const viewerRecord = existsSync(`data/viewer/${set}.json`) ? json(`data/viewer/${set}.json`) : null;
      const row = panelsOf(set, record, viewerRecord, [], kinds, 'all').get(model)?.rows.find((r) => r.n === Number(number));
      if (fn.first?.length || fn.air || fn.springBack) throw new Error('it has first steps, air or springs');
      const part = row?.control ?? Number(/^p(\d+)/.exec([fn.control].flat()[0])![1]);
      if (loaded.model !== model) {
        const read = await loadModel(model, true);
        loaded = { model, read, shapes: await partShapes(model, read.text, read.parts) };
      }
      const { read: whole, shapes } = loaded;
      const { mech, parts } = { parts: whole.parts, ...whole.read(whole.parts, new Set(row?.shift ?? [])) };
      const near: [number, number][] = json(`data/collisions/${keptFileName(model)}.json`).near;
      const given = (row?.controls ?? (row?.way ? [{ way: row.way }] : [])).every((c) => c.way) && (row?.controls || row?.way);
      for (const rpm of rpms) for (const ms of frames) for (const way of given ? ways.slice(0, 1) : ways) {
        const kin = new Kinematics(mech, { lifted: !!(row ? row.lifted : fn.lifted) });
        const matrices = parts.map((p: any) => p.matrix);
        const placed = (poses = kin.poses): M4[] => matrices.map((m: M4, i: number) => poses[mech.bodyOf[i]].clone().multiply(m));
        const built = placed();
        const connected = connectedPairs(mech);
        const stands = obstacleParts(json('data/obstacles.json')[model.replace(/^.*[\\/]/, '').replace(/\.(ldr|mpd|io)$/i, '')] ?? [], parts) ?? new Map();
        const collisions = new Collisions(parts.map((p: any, i: number) => (p.path || p.flexible || mech.roles[i] === 'air hose' ? [] : shapes[i].shape)), mech.bodyOf, connected, built, true, stands);
        collisions.like = likeParts(mech, parts.map((p: any, i: number) => ({ name: p.name, matrix: built[i] })));
        for (const key of collisions.faceToFace(mech, built).keys()) connected.add(key);
        collisions.ignored = neverStops(mech);
        collisions.turning = turnsWithAWheel(mech, matrices);
        collisions.setNear(collisions.candidates(mech.bodyOf, connected, built), new Set(near.map(([a, b]) => pairNumber(a, b, parts.length))), built, built);
        collisions.prepare(1e9);
        const blockedBy = () => {
          const at = placed();
          const pair = collisions.check(at, kin.movedBy);
          const limit = pair ? null : kin.atLimit();
          const met = pair ?? (limit || kin.groundY === null ? null : collisions.belowGround(at, (i) => kin.groundOf(mech.bodyOf[i]), placed(kin.startPoses)));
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
          placed().forEach((m, i) => drawn.children[i].matrix.copy(m));
          ldrawSpace.updateMatrixWorld(true);
        };
        place();
        const play: Play = { ...none, card: !!row, part, way: row?.way ?? way, ms, rpm, frames: Math.round((seconds * 1000) / ms), turns: [], jumps: [] };
        // The control being turned, and where its joint stands: in degrees, or LDU.
        let turning = part;
        const at = () => {
          const link = kin.parentLink(mech.bodyOf[turning]);
          return link ? kin.jointAngles[link.joint] * (mech.joints[link.joint].kind === 'slide' ? 1 : DEGREES) : 0;
        };
        const setup = {
          renderer: { domElement: element() }, camera: new three.PerspectiveCamera(), controls: { addEventListener: nothing },
          ldrawSpace, model: drawn, partNames: parts.map((p: any) => p.name), mech, kin,
          appearance: { update: nothing, flashBlocked: nothing }, partTitle: async (title: string) => title,
          onMoved: () => { place(); moved(); }, onFreezeChanged: nothing, onTurned: nothing, onDragEnded: nothing, onMotionStarted: nothing,
          // Called as the motor turns back, among others.
          onMotorChanged: () => void (going && interaction.motorRunning() && play.turns.at(-1)!.push([turning, at()])),
          feel, allowScrub: () => null, scrubLimit: 0, blockedBy,
          slideOf: () => null, stickOf: () => null, shiftStick: nothing, shift: nothing,
          pinsToFree: async () => [], pinsToShift: async () => ({ pins: [], why: null }), freePins: nothing,
        };
        let going = false; // (not yet while startMotor sets it off)
        const interaction = setUpInteraction(setup as any);
        const seenFrom = new three.Vector3(900, 700, 1100);
        let held: number[] = [];
        const hold = (now: number[]) => {
          for (const p of [...held.filter((p) => !now.includes(p)), ...now.filter((p) => !held.includes(p))]) kin.toggleFreeze(mech.bodyOf[p]);
          held = now;
        };
        const start = (control: number, own: number | undefined, begin: () => string | null): string | null => {
          going = false;
          turning = motorRunPart(mech, control);
          if (row && !kin.parentLink(mech.bodyOf[turning])) return 'the page would search for the pins that hold it';
          interaction.setMotorRpm(rpm === 'own' ? (own ?? DEFAULT_RPM) : rpm);
          play.turns.push([]);
          const why = begin();
          going = true;
          return why;
        };
        const seen = (p: number, against: number) => {
          const where = (i: number) => kin.poses[mech.bodyOf[i]].clone().multiply(matrices[i]);
          return where(against < 0 ? mech.bodies[0].parts[0] : against).invert().multiply(where(p));
        };
        const together = row?.together ?? [];
        let moved = nothing;
        let why: string | null = null;
        hold(row?.held ?? []);
        if (!row) why = start(part, undefined, () => interaction.startMotor(part, seenFrom, way < 0));
        else if (!row.controls) why = start(part, row.rpm, () => interaction.startMotor(part, seenFrom, false, undefined, false, row.way ?? way, together.length > 1 ? together : [], row.pushed === true, row.endless === true));
        else {
          const inTurn = controlsInTurn(row.controls, seen, apart);
          let shown = homeAgain(row.controls[0].shows, seen, apart, movedOn);
          let alone = false;
          const work = (c: RowControl): string | null =>
            start(c.part, c.rpm, () => {
              const mine = (shown = homeAgain(c.shows, seen, apart, movedOn));
              const link = kin.parentLink(mech.bodyOf[turning])!;
              const slides = mech.joints[link.joint].kind === 'slide';
              return interaction.startMotor(c.part, seenFrom, false, undefined, false, c.way ?? way, [], c.pushed === true, c.endless === true, { reach: reachOf(c, slides), home: c.open && !slides ? () => mine.home() : undefined, done: next, paddle: row.paddle === true });
            });
          const next = () => {
            if (alone) return;
            inTurn.ended(0);
            const c = inTurn.next();
            hold(c.held ?? []);
            const no = work(c);
            if (no) why = no;
          };
          moved = () => {
            if (alone || !interaction.turningOnce()) return;
            inTurn.look();
            shown.look();
            if (inTurn.firstShowsAll()) {
              alone = true;
              interaction.dropRound();
            }
          };
          why = work(row.controls[0]);
        }
        if (why) play.stop = { frame: 0, why };
        for (let frame = 1; frame <= play.frames && !play.stop; frame++) {
          const [was, control] = [at(), turning];
          now += ms;
          interaction.runMotor(ms / 1000);
          await new Promise((r) => setImmediate(r));
          const went = at() - was;
          const asked = ((rpm === 'own' ? (row?.controls?.find((c) => c.part === control)?.rpm ?? row?.rpm ?? DEFAULT_RPM) : rpm) * 6 * ms) / 1000;
          if (control === turning && Math.abs(went) > asked + JUMP) play.jumps.push(went);
          play.open = Math.max(play.open, kin.loopOpening().most);
          if (why || !interaction.motorRunning()) play.stop = { frame, why: why ?? String(interaction.motorEnded()) };
        }
        done(Object.assign(play, strokesOf(play.turns)));
      }
    } catch (error) {
      done({ ...none, error: String((error as Error).message ?? error) });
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
    await count(resolve(given('--tree', fileURLToPath(new URL('..', import.meta.url)))), rows, numbers('--frames', '17,20,25,33'), given('--rpm', 'own,60').split(',').map((x) => (x === 'own' ? x : Number(x))), Number(given('--seconds', '10')), (p) => {
      plays.push(p);
      writeFileSync(file, `${JSON.stringify(plays, null, 1)}\n`); // each as it comes: a run cut short keeps what it has
      console.log(inWords(p));
    }, [1, -1], !args.includes('--plain'));
    console.log(`${plays.length} Plays: ${plays.filter((p) => p.stop).length} stop, ${plays.filter((p) => p.short).length} with short strokes, ${plays.filter((p) => p.jumps.length).length} with jumps, ${plays.filter(dies).length} die away, ${plays.filter((p) => p.error).length} rows not played`);
  }
}
