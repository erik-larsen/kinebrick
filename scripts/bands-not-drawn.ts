// Which rubber bands the viewer can't draw round what they are hooked round. A band (a loop with no links of its own) is
// drawn afresh at every pose, round where its circles are then (showBands in src/main.ts). Where they make no path, as they
// have left one plane, it is left as it was last drawn while its wheels go on; where they make none as built, its pieces
// stay as LDCad drew them, each on the body it was read with. For every model of a set:
//
//   npx tsx scripts/bands-not-drawn.ts 42064-1
//
// For one that makes no path as built, how far what it is hooked round moves apart as each row is worked ("pegs": the most
// that one of its circles' middles goes from its place against what the first circle is on): only there does a band left as
// its file draws it look wrong.
//
// Each band as the model is loaded, and then at every tenth of a radian as each row's control is turned each way as far as
// its check turned it (40 steps at most). A line for each band, and one of JSON for the set, after "JSON ". Nothing is
// stored. From the model as loaded: a row whose lever must be set first may move no band here and one on the page, and a
// control that slides is named as not tried.

import { existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import type { Kinematics } from '../src/kinematics.ts';
import { type Mechanism, motorRunPart } from '../src/mechanism.ts';
import { LoopPath } from '../src/paths.ts';
import { loadModel, readParts } from './load-model.ts';
import { modelsOf } from './unread-tracks.ts';

const STEP = 0.1;
const MOST_STEPS = 40;
const json = (file: string) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : null);
const working: string[] = json('data/working-sets.json') ?? [];
const round = (x: number) => Math.round(x * 1000) / 1000;
const partsOf = (words: string) => [...words.matchAll(/\bp(\d+)\b/g)].map((m) => Number(m[1]));

// Why a band can't be drawn where its circles are now, as showBands places them; null where it can.
function why(mech: Mechanism, kin: Kinematics, band: number): string | null {
  const { path, carriers } = mech.loops[band];
  const points = path.points.map((p, k) => {
    const pose = kin.poses[carriers[k]];
    return { ...p, center: p.center.clone().applyMatrix4(pose), axis: p.axis.clone().transformDirection(pose) };
  });
  try {
    new LoopPath(points);
    return null;
  } catch (err) {
    return (err as Error).message;
  }
}

// How far a band's circles have moved against the first one's body, in LDU: the most of any.
function pegsMoved(mech: Mechanism, kin: Kinematics, band: number): number {
  const { path, carriers } = mech.loops[band];
  const back = kin.poses[carriers[0]].clone().invert();
  return Math.max(...path.points.map((p, k) => p.center.clone().applyMatrix4(back.clone().multiply(kin.poses[carriers[k]])).distanceTo(p.center)));
}

for (const set of process.argv.slice(2)) {
  const { curated, generated } = json(`data/sets/${set}.json`);
  const played = new Map<number, string>((json(`data/panel/${set}.json`)?.functions ?? []).map((f: any) => [f.function, f.verdict]));
  const found: object[] = [];
  for (const model of new Set(modelsOf(curated))) {
    if (!existsSync(model)) {
      console.log(`${set}: ${model} is not here`);
      found.push({ model, missing: true });
      continue;
    }
    const omr = model.startsWith('omr/');
    if (!readParts(model, omr).paths.some((p) => p.looped)) continue; // most models have no band: their mechanism isn't read
    const { mech, kin } = await loadModel(model, omr);
    const bands = mech.loops.flatMap((loop, k) => (loop.links.length ? [] : [k]));
    if (!bands.length) continue;
    const lost = new Map<number, object[]>(bands.map((k) => [k, []]));
    const asBuilt = new Map(bands.map((k) => [k, why(mech, kin, k)]));
    const pegs = new Map<number, Map<string, number>>(bands.map((k) => [k, new Map()]));
    const notTried: string[] = [];
    curated.functions.forEach((fn: any, i: number) => {
      if ((fn.model ?? curated.model) !== model || fn.skip) return;
      const row = { function: i + 1, card: played.get(i + 1) ?? null };
      [fn.control ?? []].flat().flatMap(partsOf).forEach((part: number, c: number) => {
        const body = mech.bodyOf[motorRunPart(mech, part)]; // for a motor, the part that it turns
        const link = body === undefined ? null : kin.parentLink(body);
        if (!link || mech.joints[link.joint].kind !== 'revolute') return void notTried.push(`function ${i + 1}, p${part}: it turns on no joint`);
        for (const far of generated?.functions?.[i]?.turned?.[c] ?? [1.5, -1.5]) {
          if (!far) continue;
          const stood = kin.snapshot();
          const seen = new Set<number>();
          let at = 0;
          try {
            kin.holdWhatTheDragDoesntNeed(body, () => kin.jointMotion(link.joint) !== null, link.joint);
            for (let n = 0; n < MOST_STEPS && Math.abs(at) < Math.abs(far) - 1e-6; n++) {
              const asked = Math.sign(far) * Math.min(STEP, Math.abs(far) - Math.abs(at));
              const went = kin.turnJoint(link.joint, asked);
              at += went;
              for (const k of bands) {
                if (asBuilt.get(k)) {
                  const row = `function ${i + 1}, p${part}`;
                  pegs.get(k)!.set(row, Math.max(pegs.get(k)!.get(row) ?? 0, round(pegsMoved(mech, kin, k))));
                }
                const words = seen.has(k) || asBuilt.get(k) ? null : why(mech, kin, k);
                if (!words) continue;
                seen.add(k);
                lost.get(k)!.push({ ...row, control: part, at: round(at), why: words });
              }
              if (Math.abs(went) < Math.abs(asked) / 2) break;
            }
          } catch (err) {
            notTried.push(`function ${i + 1}, p${part}: ${(err as Error).message}`);
          }
          kin.letGoAfterDrag();
          kin.restore(stood);
        }
      });
    });
    for (const k of bands) {
      const loop = mech.loops[k];
      const entry = { model, loop: k, skin: loop.path.skin, circles: loop.path.points.length, wheels: loop.wheels.length, asBuilt: asBuilt.get(k), lost: lost.get(k), pegs: Object.fromEntries([...pegs.get(k)!].filter(([, moved]) => moved > 0.1)), bodies: new Set(loop.carriers).size, menu: working.includes(basename(model).replace(/\.[^.]+$/, '')) };
      found.push(entry);
      console.log(`${set} band ${k}: ${entry.circles} circles on ${entry.wheels} wheels: ${entry.asBuilt ? `NOT DRAWN as built: ${entry.asBuilt}; hooked to ${entry.bodies} bodies, which move apart (LDU): ${JSON.stringify(entry.pegs)}` : entry.lost!.length ? `NOT DRAWN ON: ${JSON.stringify(entry.lost)}` : 'drawn'}; in the menu: ${entry.menu}`);
    }
    if (notTried.length) found.push({ model, notTried });
    for (const words of notTried) console.log(`${set}: not tried: ${words}`);
  }
  console.log(`JSON ${JSON.stringify({ set, bands: found })}`);
}
