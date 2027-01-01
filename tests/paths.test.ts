import { existsSync, readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ConnectionTable, libraryConnections } from '../src/connections.ts';
import { Kinematics } from '../src/kinematics.ts';
import { linkKind, parseLdr, parseModel } from '../src/ldr.ts';
import { isRope } from '../src/inference/ropes.ts';
import { inferMechanism, type Mechanism } from '../src/mechanism.ts';
import { linksOf, ridersOf } from '../src/loop-links.ts';
import { LoopPath, loopLinks, stringLayout } from '../src/paths.ts';
import { touchingOf } from './touching.ts';

const table: ConnectionTable = JSON.parse(readFileSync('data/connections.json', 'utf-8'));
const roles: Record<string, string> = JSON.parse(readFileSync('data/roles.json', 'utf-8'));

// A rubber band round two axles through a Technic brick, on circles of radius 8 and 16, drawn
// (as LDCad draws a band) with shapes; `way` is how the band goes round the second: the same
// way as the first, or crossed.
const band = (way: string) => `0 FILE Belt.ldr
1 16 0 0 0 1 0 0 0 1 0 0 0 1 3701.dat
1 16 -20 10 0 0 0 -1 0 1 0 1 0 0 3705.dat
1 16 20 10 0 0 0 -1 0 1 0 1 0 0 3705.dat
1 16 0 0 0 1 0 0 0 1 0 0 0 1 Band.ldr
0 NOFILE
0 FILE Band.ldr
0 !LDCAD CONTENT [type=path] [looped=true] [displayKind=mm]
0 !LDCAD PATH_POINT [type=circle] [posOri=-20 10 30 1 0 0 0 1 0 0 0 1] [cirR=8] [cirDir=xyCW]
0 !LDCAD PATH_POINT [type=circle] [posOri=20 10 30 1 0 0 0 1 0 0 0 1] [cirR=16] [cirDir=${way}]
0 !LDCAD PATH_SKIN [donPart=ldcRubberBandSqSeg.dat]
2 16 -20 2 30 20 -6 30
0 NOFILE
`;

// A chain as LDCad draws one: a path submodel round two circles of radius 20, 100 LDU apart,
// with a link on each, placed 50 LDU along z.
const MPD = `0 FILE Chained.ldr
1 16 0 0 50 1 0 0 0 1 0 0 0 1 Chain.ldr
0 NOFILE
0 FILE Chain.ldr
0 !LDCAD CONTENT [type=path] [addFallBack=default] [looped=true] [displayKind=links]
0 !LDCAD PATH_POINT [type=circle] [posOri=0 0 0 1 0 0 0 1 0 0 0 1] [cirR=20] [cirDir=xyCW]
0 !LDCAD PATH_POINT [type=circle] [posOri=0 -100 0 1 0 0 0 1 0 0 0 1] [cirR=20] [cirDir=xyCW]
0 !LDCAD PATH_SKIN [donCol=16] [donPart=3711.dat] [segSize=16]
1 16 20 -50 0 1 0 0 0 1 0 0 0 1 3711.dat
1 16 -20 -50 0 1 0 0 0 1 0 0 0 1 3711.dat
0 NOFILE
`;

// A string tied to a Technic brick at both ends, looped round a circle where nothing turns (as
// 42064 Ocean Explorer's ropes go round a pin): no drum to wind it, no pulley to run over.
const TIED = `0 FILE Tied.ldr
1 16 0 0 0 1 0 0 0 1 0 0 0 1 3701.dat
1 16 0 0 0 1 0 0 0 1 0 0 0 1 Rope.ldr
0 NOFILE
0 FILE Rope.ldr
0 !LDCAD CONTENT [type=path] [looped=false] [displayKind=mm]
0 !LDCAD PATH_POINT [type=bezier] [posOri=-20 -24 0 1 0 0 0 1 0 0 0 1] [cirR=4] [cirDir=xyCW]
0 !LDCAD PATH_POINT [type=circle] [posOri=0 -60 0 1 0 0 0 1 0 0 0 1] [cirR=8] [cirDir=xyCW]
0 !LDCAD PATH_POINT [type=bezier] [posOri=20 -24 0 1 0 0 0 1 0 0 0 1] [cirR=4] [cirDir=xyCW]
0 !LDCAD PATH_SKIN [donPart=ldcLQRopeSeg.dat]
2 16 -20 -24 0 20 -24 0
0 NOFILE
`;

describe('paths', () => {
  // The 8110's winch rope is skinned with a plain cylinder, as others' rubber bands are.
  it('takes a path for a rope where its submodel says so', () => {
    const plain = TIED.replace('ldcLQRopeSeg.dat', '4-4cyli.dat').replace('2 16 -20', '1 16 0 0 0 1 0 0 0 1 0 0 0 1 3701.dat\n2 16 -20');
    const named = plain.replace('0 !LDCAD CONTENT', '0 !KEYWORDS flexible, string, rope\n0 !LDCAD CONTENT');
    const rope = (text: string) => isRope(parseLdr(text).find((p) => p.path)!.path!, { 'ldclqropeseg.dat': 'rope' });
    expect(rope(named)).toBe(true);
    expect(rope(plain)).toBe(false);
  });
  it("reads a path LDCad drew, its circles placed where its submodel puts them, and knows its links", () => {
    const parts = parseLdr(MPD);
    expect(parts).toHaveLength(2);
    const path = parts[0].path!;
    expect(parts[1].path).toBe(path);
    expect(path.looped).toBe(true);
    expect(path.skin).toBe('3711.dat');
    expect(path.points.map((p) => [p.circle, p.center.toArray(), p.axis.toArray(), p.radius, p.turn])).toEqual([
      [true, [0, 0, 50], [0, 0, 1], 20, 1],
      [true, [0, -100, 50], [0, 0, 1], 20, 1],
    ]);
  });

  it('knows the links LDCad put in a subpart of the path are its links too (the 42131 Cat D11 Bulldozer\'s tracks)', () => {
    const sub = MPD.replace(
      '1 16 20 -50 0 1 0 0 0 1 0 0 0 1 3711.dat\n1 16 -20 -50 0 1 0 0 0 1 0 0 0 1 3711.dat\n0 NOFILE\n',
      '1 16 0 0 0 1 0 0 0 1 0 0 0 1 Chain_subPart1.ldr\n0 NOFILE\n0 FILE Chain_subPart1.ldr\n1 16 20 -50 0 1 0 0 0 1 0 0 0 1 3711.dat\n1 16 -20 -50 0 1 0 0 0 1 0 0 0 1 3711.dat\n0 NOFILE\n',
    );
    const { parts, paths } = parseModel(sub);
    expect(paths).toHaveLength(1);
    expect(parts.map((p) => p.path)).toEqual([paths[0], paths[0]]);
  });

  it("knows a path's caps are parts in their own right, not its links (a cable's plug, or the receiver it comes out of)", () => {
    const cable = `0 FILE Cabled.ldr
1 16 0 0 0 1 0 0 0 1 0 0 0 1 Cable.ldr
0 NOFILE
0 FILE Cable.ldr
0 !LDCAD CONTENT [type=path] [looped=false] [displayKind=mm]
0 !LDCAD PATH_POINT [type=bezier] [posOri=0 10 40 1 0 0 0 0 1 0 -1 0] [cirR=20] [cirDir=xyCW]
0 !LDCAD PATH_POINT [type=bezier] [posOri=-30 40 40 1 0 0 0 0 1 0 -1 0] [cirR=20] [cirDir=xyCW]
0 !LDCAD PATH_SKIN [donPart=u9190.dat]
0 !LDCAD PATH_CAP [group=start] [posOri=0 0 0 1 0 0 0 1 0 0 0 1] [part=58123.dat]
1 71 0 0 0 1 0 0 0 1 0 0 0 1 58123.dat
1 0 0 10 40 1 0 0 0 1 0 0 0 1 u9190.dat
0 NOFILE
`;
    const parts = parseLdr(cable);
    expect(parts.map((p) => [p.name, !!p.path])).toEqual([
      ['58123.dat', false],
      ['u9190.dat', true],
    ]);
  });

  it("takes a part for a link where the path's cap has the name of what the path is drawn with (the 42131's function motors' cables)", () => {
    const cable = `0 FILE Cabled.ldr
1 16 0 0 0 1 0 0 0 1 0 0 0 1 Cable.ldr
0 NOFILE
0 FILE Cable.ldr
0 !LDCAD CONTENT [type=path] [looped=false] [displayKind=mm]
0 !LDCAD PATH_POINT [type=bezier] [posOri=0 10 40 1 0 0 0 0 1 0 -1 0] [cirR=20] [cirDir=xyCW]
0 !LDCAD PATH_POINT [type=bezier] [posOri=-30 40 40 1 0 0 0 0 1 0 -1 0] [cirR=20] [cirDir=xyCW]
0 !LDCAD PATH_SKIN [donPart=u9218.dat]
0 !LDCAD PATH_CAP [group=start] [posOri=0 0 0 1 0 0 0 1 0 0 0 1] [part=u9218.dat]
0 !LDCAD PATH_CAP [group=end] [posOri=0 0 0 1 0 0 0 1 0 0 0 1] [part=58123.dat]
1 0 0 0 0 1 0 0 0 4 0 0 0 1 u9218.dat
1 71 0 0 0 1 0 0 0 1 0 0 0 1 58123.dat
1 16 0 0 0 1 0 0 0 1 0 0 0 1 Cable_subPart1.ldr
0 NOFILE
0 FILE Cable_subPart1.ldr
1 0 0 10 40 1 0 0 0 1 0 0 0 1 u9218.dat
0 NOFILE
`;
    const { parts, paths } = parseModel(cable);
    expect(paths).toHaveLength(1);
    expect(parts.map((p) => [p.name, p.path === paths[0]])).toEqual([
      ['u9218.dat', true],
      ['58123.dat', false],
      ['u9218.dat', true],
    ]);
  });

  it('goes round the circles and along the straight runs between them', () => {
    const path = new LoopPath(parseLdr(MPD)[0].path!.points);
    expect(path.length).toBeCloseTo(2 * Math.PI * 20 + 2 * 100, 6);
    // Every point of it is on a circle, or on a run 20 LDU either side of the line between them.
    for (let s = 0; s < path.length; s += 7) {
      const p = new Vector3().setFromMatrixPosition(path.frameAt(s));
      expect(p.z).toBeCloseTo(50, 9);
      const onRun = p.y < 0 && p.y > -100 && Math.abs(Math.abs(p.x) - 20) < 1e-6;
      const onCircle = [0, -100].some((y) => Math.abs(new Vector3(p.x, p.y - y, 0).length() - 20) < 1e-6);
      expect(onRun || onCircle).toBe(true);
    }
  });

  it('moves its links along it, each keeping its place on the path', () => {
    const parts = parseLdr(MPD);
    const place = loopLinks(parts[0].path!, parts.map((p) => p.matrix));
    const at = (s: number) => place(s).map((m) => new Vector3().setFromMatrixPosition(m));
    // Half way round, the two links have swapped places.
    const half = at(2 * Math.PI * 10 + 100);
    expect(half[0].distanceTo(new Vector3(-20, -50, 50))).toBeLessThan(1e-6);
    expect(half[1].distanceTo(new Vector3(20, -50, 50))).toBeLessThan(1e-6);
  });

  // A chain's or track's links, its submodel placed by a main file: the path that LDCad gives a submodel is only read where
  // another file places it.
  const BELT = 'omr/42055-1 Bucket Wheel Excavator.mpd';
  const partsIn = (file: string, submodel: string) => {
    const text = readFileSync(file, 'utf-8').replace(/\r/g, '');
    return parseLdr(`0 FILE main.ldr\n1 16 0 0 0 1 0 0 0 1 0 0 0 1 ${submodel}\n${text.slice(text.indexOf(`0 FILE ${submodel}\n`))}`);
  };
  const linksIn = (file: string, submodel: string) => partsIn(file, submodel).filter((p) => p.path);

  // `open`: how wide (LDU) a joint may come open, where the widest as built is: 6.3 and 0.8 in the 42055's first two tracks, each
  // with a seam; 0.4 in the 42107's chain, which leans; and 0.1 in the 8838's, which sags, and the 8259's tracks, which bulge.
  it.skipIf(!existsSync('omr')).each([
    [BELT, '42055 - technicChainTread38Closed-1.ldr', 44, 7.3],
    [BELT, '42055 - technicChainTread38Closed-2.ldr', 50, 1.8],
    [BELT, '42055 - technicChainTread38Closed-3.ldr', 66, 1.8],
    ['omr/42107-1 Ducati Panigale V4 R.mpd', '42107 - technicChainClosed-1.ldr', 35, 1.4],
    ['omr/8838-1 Shock Cycle.mpd', '8838 - technicChainClosed-3.ldr', 30, 1.1],
    ['omr/8259-1 Mini Bulldozer.mpd', '8259 - technicChainTread17Closed-1.ldr', 26, 1.1],
  ])('the links stay hinged to each other as they run: %s, %s', (file, submodel, links, open) => {
    const parts = linksIn(file, submodel);
    expect(parts).toHaveLength(links);
    expect(!!parts[0].path!.byHand).toBe(submodel.endsWith('38Closed-3.ldr')); // the others have LDCad's path
    const built = parts.map((p) => p.matrix);
    const place = loopLinks(parts[0].path!, built);
    const reach = linkKind(parts[0].name)!.pin.z;
    const holes = (now: Matrix4[]) => now.map((m) => new Vector3().setFromMatrixPosition(m));
    // By each link's direction alone: the file draws the 42055's crawler's links a fifth longer than they are.
    const pins = (now: Matrix4[]) => now.map((m) => new Vector3().setFromMatrixPosition(m).addScaledVector(new Vector3().setFromMatrixColumn(m, 2).normalize(), reach));
    // Standing, each is where the file has it; and which takes each one's pin is the nearest there.
    place(0).forEach((m, i) => m.elements.forEach((x, k) => expect(x).toBeCloseTo(built[i].elements[k], 6)));
    const next = pins(built).map((p) => holes(built).reduce((best, h, i, all) => (h.distanceTo(p) < all[best].distanceTo(p) ? i : best), 0));
    for (let travel = -660; travel <= 660; travel += 11) {
      const now = place(travel);
      const at = holes(now);
      expect(Math.max(...pins(now).map((p, i) => p.distanceTo(at[next[i]])))).toBeLessThan(open);
    }
  });

  it.skipIf(!existsSync(BELT))("what is joined to one link alone rides on it: the 42055's 11 beams, each on two pins, three of them beside their holes", () => {
    const parts = partsIn(BELT, '42055 - technicChainTread38Closed-3.ldr');
    const links = parts.flatMap((p, i) => (p.path ? [i] : []));
    const loose = parts.flatMap((p, i) => (p.path ? [] : [i]));
    const library = libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8')));
    const riders = ridersOf(parts, [{ links }], loose, library);
    expect([...riders.keys()].sort((a, b) => a - b).map((link) => links.indexOf(link))).toEqual([...Array(11).keys()].map((i) => 2 + 6 * i));
    for (const on of riders.values()) expect(on.map((i) => parts[i].name).sort()).toEqual(['32002.dat', '32002.dat', '32316.dat']);
    // Not a part that is joined to something else as well, which the reading doesn't call loose.
    const beam = riders.get(links[2])![0];
    expect([...ridersOf(parts, [{ links }], loose.filter((i) => i !== beam), library).values()].flat()).not.toContain(beam);
  });

  const TRACKS = 'omr/42069-1 Extreme Adventure.mpd';
  it.skipIf(!existsSync(TRACKS))("the 42069's rubber pads ride on every second link, though its file has names of its own for both", () => {
    const parts = partsIn(TRACKS, '42069 - technicChainTread38Closed-1.ldr');
    const links = parts.flatMap((p, i) => (p.path ? [i] : []));
    const loose = parts.flatMap((p, i) => (p.path ? [] : [i]));
    expect([links.length, loose.length]).toEqual([25, 13]);
    const riders = ridersOf(parts, [{ links }], loose, libraryConnections(JSON.parse(readFileSync('data/library-connections.json', 'utf-8'))));
    expect([...riders.keys()].map((link) => links.indexOf(link)).sort((a, b) => a - b)).toEqual([...Array(13).keys()].map((i) => 2 * i));
    for (const on of riders.values()) expect(on.map((i) => parts[i].name)).toEqual(['42069 - 24375.dat']);
  });

  it('goes through a point that is no circle, where it is the path of links', () => {
    const points = parseLdr(MPD)[0].path!.points;
    const bent = [points[0], { ...points[1], circle: false }];
    const nearest = (path: LoopPath) => new Vector3().setFromMatrixPosition(path.frameAt(path.nearest(points[1].center))).distanceTo(points[1].center);
    expect([nearest(new LoopPath(bent, true)), nearest(new LoopPath(bent))].map(Math.round)).toEqual([0, 20]);
  });

  it.skipIf(!existsSync(BELT))("only a loop's links may lie out of one plane: a band round the circles of the 42055's belt has no path", () => {
    expect(() => new LoopPath(linksIn(BELT, '42055 - technicChainTread38Closed-3.ldr')[0].path!.points)).toThrow('not in one plane');
  });

  it('a string says where no straight run fits between two pulleys', () => {
    const z = new Vector3(0, 0, 1);
    const over = (x: number, y: number) => stringLayout([{ center: new Vector3(), radius: 20, turn: 1 }, { center: new Vector3(x, y, 0), radius: 5, turn: 1 }], z).straight;
    expect([over(60, 0), over(0, 60)]).toEqual([true, true]);
    // Whichever way they lie: along the one axis rounding gave a run of no length.
    expect([over(10, 0), over(0, 10), over(-10, 0), over(6, 8)]).toEqual([false, false, false, false]);
  });

  it('links that can\'t run round stand still together, on what the wheel turns in, and it says why', () => {
    const parts = parseLdr(MPD);
    const path = parts[0].path!;
    const starts = parts.map((p) => p.matrix);
    // The first link was read with the wheel (body 1), which turns in body 2; the second with the frame.
    const joint = (bodyA: number, bodyB: number) => ({ kind: 'revolute', bodyA, bodyB, from: new Vector3(), to: new Vector3(0, 0, 1) });
    const mechOf = (points: typeof path.points, wheels: object[]) =>
      ({ loops: [{ path: { ...path, points }, wheels, links: [0, 1] }], bodyOf: [1, 0], joints: [joint(0, 2), joint(2, 1)] }) as unknown as Mechanism;
    const wheels = [{ body: 1, joint: 1, mount: 2, point: 0 }];
    const askew = path.points.map((p, i) => ({ ...p, center: p.center.clone().add(new Vector3(0, 0, 30 * i)) }));
    for (const [points, on, body, why] of [
      [askew, wheels, 2, /not in one plane/],
      [path.points, [], 0, /no wheel/],
    ] as const) {
      const links = linksOf(mechOf(points, [...on]), 0, starts);
      expect([links.body, links.at(0), links.at(50)]).toEqual([body, starts, starts]);
      expect(links.why).toMatch(why);
    }
    const runs = linksOf(mechOf(path.points, wheels), 0, starts);
    expect([runs.body, runs.why]).toEqual([2, null]);
    expect(runs.at(50)[0].equals(starts[0])).toBe(false);
  });

  it('a rubber band turns its pulleys together, at speeds in the inverse ratio of its circles; crossed, the other way', () => {
    for (const [way, ratio] of [
      ['xyCW', 0.5],
      ['xyCCW', -0.5],
    ] as const) {
      const { parts, paths } = parseModel(band(way));
      const mech = inferMechanism(parts, table, roles, paths);
      expect(mech.loops).toHaveLength(1);
      expect(mech.loops[0].wheels).toHaveLength(2);
      const kin = new Kinematics(mech);
      const [small, big] = mech.loops[0].wheels;
      kin.turnJoint(small.joint, 1);
      const turned = (w: typeof small) => (mech.joints[w.joint].bodyB === w.body ? 1 : -1) * kin.jointAngles[w.joint];
      expect(turned(big) / turned(small)).toBeCloseTo(ratio, 6);
    }
  });

  it('leaves out a string that goes round no wheel, which moves nothing', () => {
    const { parts, paths } = parseModel(TIED);
    expect(paths).toHaveLength(1);
    const mech = inferMechanism(parts, table, roles, paths);
    expect(mech.strings).toHaveLength(0);
    expect(() => new Kinematics(mech)).not.toThrow();
  });
});

// A winch as the OMR's files draw one with LSynth: an axle through a Technic brick, and a rope of
// LSynth string segments (LS60), 1.5 LDU apart, wound twice round the axle 6 LDU from its middle,
// then down 60 LDU to a hook (a bush, attached to nothing) tied to its end; and beside it a hose of
// LSynth's flex-system hose segments (LS51).
const segment = (x: number, y: number, z: number, part: string) => `1 0 ${x.toFixed(3)} ${y.toFixed(3)} ${z} 1 0 0 0 1 0 0 0 1 ${part}`;
const rope: string[] = [];
for (let a = 5 * Math.PI; a > Math.PI; a -= 1.5 / 6) rope.push(segment(-20 + 6 * Math.cos(a), 10 + 6 * Math.sin(a), 30, '9391 - LS60.dat'));
for (let y = 10; y <= 70; y += 1.5) rope.push(segment(-26, y, 30, '9391 - LS60.dat'));
const hose = Array.from({ length: 20 }, (_, i) => segment(40, -10 - 1.5 * i, 0, '9391 - LS51.dat'));
const WINCH = `1 16 0 0 0 1 0 0 0 1 0 0 0 1 3701.dat
1 16 -20 10 0 0 0 -1 0 1 0 1 0 0 3705.dat
${rope.join('\n')}
1 16 -26 74 30 1 0 0 0 1 0 0 0 1 3713.dat
${hose.join('\n')}
`;

describe('paths LSynth drew', () => {
  it('reads a run of segments as a path; a rope goes round the circles it turns round, a hose only shows where it runs', () => {
    const parts = parseLdr(WINCH);
    const rope = parts[2].path!;
    expect(parts.filter((p) => p.path === rope)).toHaveLength(parts.filter((p) => p.name.endsWith('ls60.dat')).length);
    expect(rope.looped).toBe(false);
    const [drum, ...rest] = rope.points;
    expect(drum.circle).toBe(true);
    expect(drum.center.x).toBeCloseTo(-20, 0);
    expect(drum.center.y).toBeCloseTo(10, 0);
    expect(drum.radius).toBeCloseTo(6, 0);
    expect(Math.abs(drum.axis.z)).toBeCloseTo(1, 3);
    expect(rest.map((p) => p.circle)).toEqual([false]); // then down to where it's tied
    const hose = parts.find((p) => p.name.endsWith('ls51.dat'))!.path!;
    expect(hose.points.some((p) => p.circle)).toBe(false);
    expect(parts.filter((p) => p.path === hose)).toHaveLength(20);
  });

  it('a winch wound with an LSynth rope raises the hook tied to its end as far as the drum turns it, straight up', () => {
    const { parts, paths } = parseModel(WINCH);
    const mech = inferMechanism(parts, table, roles, paths);
    expect(mech.loose).toEqual([]);
    expect(mech.strings).toHaveLength(1);
    const [s] = mech.strings;
    expect(s.drum).not.toBeNull();
    expect(s.hook?.body).toBe(s.end.body);
    expect(mech.bodyOf[parts.findIndex((p) => p.name === '3713.dat')]).toBe(s.end.body);
    const kin = new Kinematics(mech);
    const hook = () => s.end.at.clone().applyMatrix4(kin.poses[s.end.body]);
    const before = hook();
    kin.turnJoint(s.drum!.joint, 1);
    const moved = hook().sub(before);
    expect(Math.abs(moved.y)).toBeCloseTo(s.path.points[0].radius, 1);
    expect(Math.hypot(moved.x, moved.z)).toBeCloseTo(0, 3);
  });
});

// A chain placed link by link, as older models place one: 18 Technic chain links (3711) round two
// 16 tooth gears on axles 80 LDU apart through a Technic brick, each link's end on the pin of the
// one before, 8 links to a turn; `drop` links are left out, from the 8th (as a forklift's chain
// is left a link short, both its ends hooked to the carriage).
function handChain(drop = 0): string {
  const r = 8 / Math.sin(Math.PI / 8); // where the pins go round each gear
  const pins: [number, number][] = [];
  for (let k = 0; k < 5; k++) pins.push([-40 + 16 * k, 10 - r]); // along the top
  for (let j = 0; j < 4; j++) pins.push([40 + r * Math.sin((j * Math.PI) / 4), 10 - r * Math.cos((j * Math.PI) / 4)]); // round the right gear
  for (let k = 0; k < 5; k++) pins.push([40 - 16 * k, 10 + r]); // along the bottom
  for (let j = 0; j < 4; j++) pins.push([-40 - r * Math.sin((j * Math.PI) / 4), 10 + r * Math.cos((j * Math.PI) / 4)]); // round the left gear
  // Each link along z to the next pin, its pin across the chain, along the gears' axes (x).
  const links = pins.map(([x, y], i) => {
    const [nx, ny] = pins[(i + 1) % pins.length];
    const [dx, dy] = [(nx - x) / 16, (ny - y) / 16];
    return `1 0 ${x.toFixed(4)} ${y.toFixed(4)} 30 0 ${dy.toFixed(6)} ${dx.toFixed(6)} 0 ${(-dx).toFixed(6)} ${dy.toFixed(6)} 1 0 0 3711.dat`;
  });
  // Out of order in the file, as a model's may be.
  const order = links.map((_, i) => (i * 5) % links.length).filter((i) => i < 7 || i >= 7 + drop);
  return `1 16 0 0 0 1 0 0 0 1 0 0 0 1 3702.dat
1 16 -40 10 0 0 0 -1 0 1 0 1 0 0 3705.dat
1 16 40 10 0 0 0 -1 0 1 0 1 0 0 3705.dat
1 16 -40 10 30 1 0 0 0 1 0 0 0 1 4019.dat
1 16 40 10 30 1 0 0 0 1 0 0 0 1 4019.dat
${order.map((i) => links[i]).join('\n')}
`;
}

// A model in models/, read as the viewer reads it, with what the packer found.
const packed: Record<string, { primitives: string[]; pieces: Record<string, string[]> }> = JSON.parse(readFileSync('packed/models.json', 'utf-8'));
const touchings = new Map(await Promise.all(['8835-Forklift', '8844-Helicopter'].map(async (name) => [name, await touchingOf(`models/${name}.mpd`)] as const)));
function model(name: string) {
  const { primitives, pieces } = packed[name] ?? { primitives: [], pieces: {} };
  const { parts, paths } = parseModel(readFileSync(`models/${name}.mpd`, 'utf-8'), (n) => primitives.includes(n), (n) => pieces[n] ?? null);
  return { parts, mech: inferMechanism(parts, table, roles, paths, new Set(), false, null, new Set(), touchings.get(name)!) };
}

describe('chains placed link by link', () => {
  it('reads the links as a looped chain, round a circle at each gear, as far round as the chain goes in a turn', () => {
    const { parts, paths } = parseModel(handChain());
    expect(paths).toHaveLength(1);
    const [chain] = paths;
    expect(chain.looped).toBe(true);
    expect(chain.byHand).toBe(true);
    expect(parts.filter((p) => p.path === chain)).toHaveLength(18);
    const circles = [...chain.points].sort((a, b) => a.center.x - b.center.x);
    expect(circles.map((c) => [c.circle, Math.round(c.center.x), Math.round(c.center.y), Math.round(c.center.z)])).toEqual([
      [true, -40, 10, 30],
      [true, 40, 10, 30],
    ]);
    // 8 links of 16 LDU to a turn.
    for (const c of circles) expect(c.radius).toBeCloseTo((8 * 16) / (2 * Math.PI), 3);
  });

  it('turns the gears together', () => {
    const { parts, paths } = parseModel(handChain());
    const mech = inferMechanism(parts, table, roles, paths);
    expect(mech.loops).toHaveLength(1);
    expect(mech.loops[0].wheels).toHaveLength(2);
    const kin = new Kinematics(mech);
    const [a, b] = mech.loops[0].wheels;
    kin.turnJoint(a.joint, 1);
    const turned = (w: typeof a) => (mech.joints[w.joint].bodyB === w.body ? 1 : -1) * kin.jointAngles[w.joint];
    expect(turned(b) / turned(a)).toBeCloseTo(1, 6);
  });

  it('closes a chain left a link short, as a forklift carriage hooked to both its ends closes it, but not one left open further', () => {
    expect(parseModel(handChain(1)).paths.map((p) => p.looped)).toEqual([true]);
    expect(parseModel(handChain(3)).paths).toEqual([]);
  });

  it('runs a chain left a link short, with nothing hooked to it, right round, its gap with it', () => {
    const { parts, paths } = parseModel(handChain(1));
    const built = parts.filter((p) => p.path === paths[0]).map((p) => p.matrix);
    const place = loopLinks(paths[0], built);
    const round = new LoopPath(paths[0].points).length;
    place(round).forEach((m, i) => m.elements.forEach((x, k) => expect(x).toBeCloseTo(built[i].elements[k], 6)));
    const holes = (now: Matrix4[]) => now.map((m) => new Vector3().setFromMatrixPosition(m));
    // Each link keeps its neighbours, wherever the chain has run to.
    const near = holes(built).map((p, i, all) => all.flatMap((q, k) => (k !== i && q.distanceTo(p) < 20 ? [k] : [])));
    for (let travel = 0; travel < round; travel += 7) {
      const at = holes(place(travel));
      near.forEach((its, i) => its.forEach((k) => expect(at[i].distanceTo(at[k])).toBeLessThan(20)));
    }
  });

  it("the 8835 Forklift's chain turns its top sprocket with the bottom one, which the crank drives", () => {
    const { parts, mech } = model('8835-Forklift');
    expect(mech.loops).toHaveLength(1);
    const [chain] = mech.loops;
    expect(chain.links.every((i) => parts[i].name === '3711.dat')).toBe(true);
    expect(chain.links).toHaveLength(43);
    // The sprockets: the 16 tooth gears on the mast's top axle (p71) and bottom axle (p75).
    expect(chain.wheels.map((w) => w.body).sort()).toEqual([mech.bodyOf[71], mech.bodyOf[75]].sort());
    const kin = new Kinematics(mech);
    const [a, b] = chain.wheels;
    kin.turnJoint(a.joint, 1);
    const turned = (w: typeof a) => (mech.joints[w.joint].bodyB === w.body ? 1 : -1) * kin.jointAngles[w.joint];
    expect(turned(b) / turned(a)).toBeCloseTo(1, 6);
  });

  // The forks take it from -117 to 150 LDU on the page (Play to both ends, 1 January 2027).
  it("the 8835's chain stays on its fork carriage, which both its ends lean out to, and on its sprockets, over all of the forks' way", () => {
    const { parts, mech } = model('8835-Forklift');
    const { path, links, hooks } = mech.loops[0];
    expect(hooks).toHaveLength(1);
    const built = links.map((i) => parts[i].matrix);
    const place = loopLinks(path, built, true);
    const hole = (m: Matrix4) => new Vector3().setFromMatrixPosition(m);
    const pin = (m: Matrix4) => new Vector3(0, 0, 16).applyMatrix4(m);
    const nearest = (list: Vector3[], p: Vector3) => list.reduce((best, q, i) => (q.distanceTo(p) < list[best].distanceTo(p) ? i : best), 0);
    place(0).forEach((m, i) => m.elements.forEach((x, k) => expect(x).toBeCloseTo(built[i].elements[k], 6)));
    const [lastPin, firstHole] = path.ends!;
    const first = nearest(built.map(hole), firstHole);
    const last = nearest(built.map(pin), lastPin);
    expect([hole(built[first]).distanceTo(firstHole), pin(built[last]).distanceTo(lastPin)].map(Math.round)).toEqual([0, 0]);
    const next = built.map((m, i) => (i === last ? -1 : nearest(built.map(hole), pin(m))));
    // How far off its sprocket's circle the furthest link above the top one, or below the bottom one, is.
    const [top, bottom] = [...path.points].sort((a, b) => a.center.y - b.center.y);
    const beyond = (at: Vector3[], c: typeof top, way: number) => at.filter((p) => way * (p.y - c.center.y) > 0 && p.x > c.center.x - c.radius).map((p) => Math.abs(Math.hypot(p.x - c.center.x, p.y - c.center.y) - c.radius));
    for (let travel = -150; travel <= 150; travel += 5) {
      const now = place(travel);
      const up = hole(now[first]).y - firstHole.y;
      expect(Math.abs(up)).toBeCloseTo(Math.abs(travel), 1);
      if (up > 117 || up < -150) continue; // y is down
      expect(hole(now[first]).distanceTo(firstHole.clone().setY(firstHole.y + up))).toBeLessThan(0.1);
      expect(pin(now[last]).distanceTo(lastPin.clone().setY(lastPin.y + up))).toBeLessThan(0.5);
      expect(Math.max(...beyond(now.map(hole), top, -1), ...beyond(now.map(hole), bottom, 1))).toBeLessThan(5);
      now.forEach((m, i) => i !== last && expect(pin(m).distanceTo(hole(now[next[i]]))).toBeLessThan(3));
    }
  });

  it("the 8844 Helicopter's landing gear chain is found, on the front axle's sprocket and, 5 LDU off, on the rear leg's own 24 tooth gear: its other end goes round a gear the model places twice (see docs/ldraw-errata.md), within a tooth's depth of the real one", () => {
    const { mech } = model('8844-Helicopter');
    // The chain, and the tail rotor's rubber band.
    expect(mech.loops).toHaveLength(2);
    expect(mech.loops[0].links).toHaveLength(25);
    // The rear leg's axle (p15, with its 24 tooth gear p17) and the front axle (p8, with its 16 tooth gear p10).
    expect(mech.loops[0].wheels.map((w) => w.body)).toEqual([mech.bodyOf[15], mech.bodyOf[8]]);
  });

  it("the 8844 Helicopter's rubber band, corrected to a path, goes round the tail's belt wheel and the half bush on the tail rotor's axle", () => {
    const { mech } = model('8844-Helicopter');
    // The rotor's axle (p131, with its half bush p136) and the belt wheel's (p132, with the wheel p133).
    expect(mech.loops[1].wheels.map((w) => w.body)).toEqual([mech.bodyOf[131], mech.bodyOf[132]]);
    expect(mech.bodyOf[136]).toBe(mech.bodyOf[131]);
    expect(mech.bodyOf[133]).toBe(mech.bodyOf[132]);
  });
});
