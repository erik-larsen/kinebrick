// The viewer: loads the test car, works out its mechanism, shows it, and lets you drag it.

import {
  Box3,
  Color,
  DirectionalLight,
  GridHelper,
  Group,
  HemisphereLight,
  Matrix4,
  CatmullRomCurve3,
  CurvePath,
  LineCurve3,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  TubeGeometry,
  Object3D,
  PerspectiveCamera,
  Quaternion,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import GUI, { Controller } from 'lil-gui';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { LDrawLoader } from 'three/addons/loaders/LDrawLoader.js';
import { LDrawConditionalLineMaterial } from 'three/addons/materials/LDrawConditionalLineMaterial.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { DrivePins, pinsForDrive } from './airPins.ts';
import type { AirDrive } from './airDrive.ts';
import { airDone, AirPlay } from './airPlay.ts';
import airPairingsJson from '../data/air-pairings.json' with { type: 'json' };
import obstaclesJson from '../data/obstacles.json' with { type: 'json' };
import type { AirPairing } from './inference/air.ts';
import { Appearance } from './appearance.ts';
import { readAutospin, writeAutospin } from './autospin.ts';
import { placements } from './placed.ts';
import { alongTheGround, readFrom } from './along-the-ground.ts';
import { Collisions, connectedPairs, extentOf, INSET, keptTouching, LAYOUT_INSET, LAYOUT_NEAR, layoutPairs, NEAR, packedFileName, pairNumber, PartMesh, partMeshes, shapesFrom, touchingFrom, underIt } from './collisions.ts';
import { isLayout, Track, trainOnTrack } from './track.ts';
import { keptPairs, keyFor, storedPairs, storePairs } from './keptPairs.ts';
import { pointDirections, pushDirections, pushStep } from './push.ts';
import { keptPivots } from './keptPivots.ts';
import { freedKey, keptPressPins, pinsKey } from './keptPins.ts';
import { pivotsKey } from './pivotsKey.ts';
import { ConnectionTable, libraryConnections, markFlexible, normalizePartName } from './connections.ts';
import { DEFAULT_RPM, InteractionSetup, NO_HELPER, setUpInteraction, type Valve, WENT_WRONG } from './interaction.ts';
import { leverAngleNow } from './valves.ts';
import { makeJointAxes } from './jointAxes.ts';
import { DEFAULT_SCRUB, experiments, Kinematics, MAX_SCRUB, SCRUB_MARGIN } from './kinematics.ts';
import { modelSettings, parseModel, PathPoint, PlacedPart } from './ldr.ts';
import { findLoosePins } from './loosePins.ts';
import { holdAgain, inferMechanism, Joint, jointLeftOpen, libraryName, likeParts, Mechanism, meshedOtherwise, meshNames, motorRunPart, movePaths, neverStops, pathsBack, Pivots, turnsWithAWheel } from './mechanism.ts';
import { KeptReadings, readingAsked, readingBack, readingKey, rowsToRead } from './readings.ts';
import { type RingPlace, type RingRow, withRings } from './rings-ahead.ts';
import { ShapesNoted, tellShapes } from './shapes-told.ts';
import { NextSlide } from './next-slide.ts';
import { pinOf } from './inference/pins.ts';
import { BentShape } from './bentShapes.ts';
import { Hoses } from './hoses.ts';
import { carrierCylinders, pathCarrier } from './shapeCarrier.ts';
import { onlyAgainstWorm } from './inference/friction.ts';
import { asksForPins, goesOnPlay, pinsForShift } from './pinSearch.ts';
import { Outlines } from './outlines.ts';
import { Instancing, STAND_IN_LAYER } from './instancing.ts';
import { linksOf, ridersOf } from './loop-links.ts';
import { LoopPath } from './paths.ts';
import { Catch, catchesOff, catchShiftDue, catchShifts, findCatches, findSliders, findSticks, Slider, sliderMovedTo, sliderPosition, slidesReadAs, slideDirection, Stick, stickEnd, leverAt, stickPositionNow, stickPositions, positionToward } from './shift.ts';
import { keepFile, keptFile, LDRAW_LIBRARY, libraryReader } from './library.ts';
import { applyErrata, type Errata, setOfFile } from './errata.ts';
import * as firstSteps from './first-steps.ts';
import { furthest, goAlone, screwWay } from './glide.ts';
import { driveOf, leaveSteps, noteLever, ownStep, RowWait, type StepDone, toPutBack } from './row-settings.ts';
import { frozenParts, keepFrozen, type Stood, stoodOver } from './kept-over.ts';
import { turnedBefore } from './turned-before.ts';
import { hungOn, waysAsBuilt } from './way-as-built.ts';
import { partsOf, RowsAt, rowParts, wentAlong } from './hint.ts';
import { mechanismsPanel, playable } from './mechanisms-panel.ts';
import { HANG_RELEASE, hangOn, restingPairs, restingStop, weightStop } from './weigh.ts';
import { type Panel, type PanelRow, panelName, type RowControl } from './panel-rows.ts';
import { areWheels, controlsInTurn, homeAgain, type InTurn, reachOf, type Stops } from './row-controls.ts';
import { loadSet, packedSizes, setOfModel } from 'virtual:panels';
import { drawnDirectly, packModel, REMOVED_FILE, shapeName } from './pack.ts';
import { loadedLines } from './loadedLines.ts';
import { studioModel, studioParts } from './studio.ts';
import { type Obstacle, obstacleParts } from './obstacles.ts';
import { whereSlid } from './slide.ts';
import { staysPut } from './stays-put.ts';
import { thumbnail } from './thumbnail.ts';
import { flipSwitch, showSwitch, switchForms, switchMarks, TRAIN, TRAIN_SETS, trainText } from './trains.ts';
import connectionsUrl from '../data/connections.json?url';
import libraryConnectionsUrl from '../data/library-connections.json?url';
import omrConnectionsUrl from '../packed/omr-connections.json?url';
import rolesUrl from '../data/roles.json?url';
import coloursUrl from '../packed/colours.ldr?url';
import primitivesUrl from '../packed/primitives.json?url';
import titlesUrl from '../packed/titles.json?url';
import packedModels from '../packed/models.json';
import notMovingYet from '../data/not-moving-yet.json';
import workingSets from '../data/working-sets.json';
import { viewKey, Views } from './views.ts';
import carrierFile from '../data/carriers.json';
import { applyCarriers, type Carriers, setOfName } from './carriers.ts';
import { type Click, Couplings } from './couplings.ts';
import { magnetsOf } from './inference/trains.ts';
import { worldCylinders } from './inference/shared.ts';
import { applyJoins, type Joins, joinSetOf } from './joins.ts';
import { type Kind, noteThrown, type PageError, PageErrors, throwOn, type UnderWay } from './page-errors.ts';
// Each set's joins made by hand (src/joins.ts), by file name.
const joinFiles = import.meta.glob('../data/joins/*.json', { eager: true, import: 'default' }) as Record<string, Joins>;
// Each set's errata (src/errata.ts), by file name.
const errataFiles = import.meta.glob('../data/errata/*.json', { eager: true, import: 'default' }) as Record<string, Errata>;

// The test models in models/, and their names in the picker. Any other model in models/ (the
// real LEGO sets) comes after them, under its file name.
const NAMED_MODELS: [string, string][] = [
  ['simple-car', 'Simple car'],
  ['geared-car', 'Geared car'],
  ['gear-train', 'Gear train'],
  ['right-angle', 'Right-angle drive'],
  ['differential', 'Differential'],
  ['steering-car', 'Steering car'],
  ['steering-car-solid', 'Steering car, solid rear axle'],
  ['ackermann-car', 'Ackermann car'],
  ['worm-drive', 'Worm drive'],
  ['gearbox', 'Two-speed gearbox'],
  ['single-piston-engine', 'Single-cylinder engine'],
  ['four-bar', 'Four-bar linkage'],
  ['gear-linkage-wall', 'Geared linkage'],
  ['rack-and-pinion', 'Rack and pinion'],
  ['linear-actuator', 'Linear actuator'],
];
// How the picker opens each test model and working set, as the README's links do: the part it
// keeps turning (and how fast), the parts it turns first (a car's steering), and any view.
const OPENINGS: Record<string, string> = {
  'simple-car': 'autospin=12',
  'geared-car': 'autospin=13&rpm=24',
  'gear-train': 'autospin=6',
  'right-angle': 'autospin=5',
  'differential': 'autospin=11&rpm=39',
  'steering-car': 'turn=21,38.4&autospin=27,cw',
  'steering-car-solid': 'turn=16,-45.7&autospin=22,cw',
  'ackermann-car': 'turn=51,-160.6&autospin=55,cw',
  'worm-drive': 'autospin=13&rpm=120',
  'gearbox': 'autospin=13',
  'single-piston-engine': 'autospin=7,cw&rpm=200',
  'four-bar': 'turn=3,-8.7&autospin=3',
  'gear-linkage-wall': 'autospin=7',
  'rack-and-pinion': 'autospin=11&rpm=42',
  'linear-actuator': 'autospin=12&rpm=160',
  '852-Helicopter': 'rpm=135&autospin=143',
  '854-Go Kart': 'rpm=54&turn=155,60&autospin=323',
  '855-Mobile Crane': 'rpm=79&autospin=313,cw',
  '952-Tractor': 'turn=68,141.6&autospin=252',
  '956-Auto Chassis': 'turn=354,-67.2&autospin=453',
  '856-Bulldozer': 'autospin=51,cw',
  '950-Fork Lift': 'turn=178,101.2&autospin=188,cw&rpm=28',
  '858-Auto Engines-2-Cycle Engine': 'rpm=100&autospin=20',
  '858-Auto Engines-Boxer Engine': 'rpm=100&autospin=91',
  '858-Auto Engines-Inline Engine': 'rpm=100&autospin=43',
  '858-Auto Engines-V-6 Engine': 'rpm=100&autospin=133',
  '8448-Super Car-V8 engine': 'rpm=100&autospin=89,cw&option=focus',
};
const MODELS: [string, string][] = [
  ...NAMED_MODELS,
  ...Object.keys(packedModels)
    .filter((file) => !NAMED_MODELS.some(([named]) => named === file))
    .map((file): [string, string] => [file, file]),
];
const params = new URLSearchParams(window.location.search);
const modelParam = params.get('model');
const MODEL = MODELS.some(([file]) => file === modelParam) ? modelParam! : MODELS[0][0];
// A model opened from your own computer, by its file name, e.g. ?file=my-car.mpd, in place of
// one of Kinebrick's own: the browser keeps the file (see library.ts), so only this browser has it.
const FILE = params.get('file') ?? TRAIN; // or a train set (see trains.ts), opened the same way
// The LDraw library such a model's parts come from, if not the usual one (LDRAW_LIBRARY), e.g.
// ?library=/ldraw/ for the one in ldraw/, served by npm run dev.
const LIBRARY = params.get('library') ?? LDRAW_LIBRARY;
// Views for checking the mechanism, off unless the address turns them on, e.g.
// ?model=gearbox&option=bodycolours,axes,contacts
//   bodycolours  each body in its own colour, instead of the parts' LEGO colours
//   axes         each joint's axis
//   contacts     a dot where each pair of gears' teeth meet
//   focus        drivetrain focus: only the parts the last drag or spin moved drawn solid
//   warnings     the warnings on the model: in red, a loose part's outline, and a ⚠ pinned to
//                each loose part. Off otherwise: none of these is drawn. The red flash of two
//                parts a drag stopped at, the green outline of a part kept turning and the cyan
//                one of a frozen part come with `hints` (decision 695).
//                An address written before the options were joined still works: `symbols`
//                and `status` both mean `warnings`
//   hints        Tech Hints (named Hints until 23 December 2026; an address made before then works as it did)
//   noplayhints  Play Hints off. On, the pointer on a part, with no button pressed, shows the names
//                of the Mechanisms card's rows that move it, and on a row of the card lights what the row works
//                (see hint.ts)
//   debug        the mechanism, its kinematics and the interaction's setup on window.kinebrick,
//                to drive from the browser's console
//   nosprings    the springs off: a shock absorber stays where a drag leaves it. On, they bring the
//                shock absorbers back when a drag is let go (decision 755, stage 1; the Springs tick
//                too), on by default (the orchestrator's word of 2026-12-21; the gate's frame measure
//                decides whether it stays so). option=springs, which turned them on before, is still
//                taken in an address and does nothing
//   weight       the parts that hang by their weight (the lists' `hangs`: a bucket, a fork, a basket)
//                hang (decision 755, stage 2; the Weight tick too, shown where the model has any): settled
//                as loaded and at Reset, and as what carries them moves. Off by default until the gate
//                reads its frame measure; Play on such a row of the Mechanisms card turns it on for the row
//   onebyone     each part drawn by its own objects, as before the parts were drawn in batches
//                (see instancing.ts): to compare the two
// Whether the conditional lines are drawn in batches too (instancing.ts's second stage).
const INSTANCED_CONDITIONAL_LINES = true;
// The free-parts rule (see Options.freeParts in kinematics.ts): "wheels" unless ?freeparts=off (or all) asks otherwise.
const FREE_PARTS: { freeParts?: 'off' | 'wheels' | 'all' } = ['off', 'wheels', 'all'].includes(params.get('freeparts') ?? '') ? { freeParts: params.get('freeparts') as 'off' | 'wheels' | 'all' } : {};
const OPTIONS = params.getAll('option').join(',').split(',').map((o) => (o === 'symbols' || o === 'status' ? 'warnings' : o));
// The feel of decision 632 (src/feel.ts): the pull's lag, a coast on release and the motor's ramp.
// On, since Erik judged it good (decision 695); never under the browser's reduced-motion setting,
// and option=plain turns it off. option=feel, which turned it on before, is still taken in an
// address and does nothing. The drag scripts and the viewer sweep open the viewer with
// option=plain, so every stored verdict is made without it.
const FEEL = !OPTIONS.includes('plain') && !(typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches);
// Whether the Play Hints option is on unless chosen otherwise (Erik, 2026-12-21: on). The address
// says only what isn't as here: option=noplayhints turns it off, or, were it off, option=playhints on.
// option=plain, which the drag scripts and the viewer sweep open the viewer with, starts without it.
const PLAY_HINTS = true;
const PLAY_HINTS_OPTION = PLAY_HINTS ? 'noplayhints' : 'playhints';
// ?holds has a drag that turns a joint choose its motion by holds, as before least motion (see
// leastTurning in kinematics.ts).
if (params.has('holds')) experiments.leastMotion = false;
// ?passes has a drag close a step's loops by the least motion by size, as before one problem (see
// closeLoops in kinematics.ts).
if (params.has('passes')) experiments.oneProblem = false;
// How fast Ctrl-click spins a part, in whole revolutions per minute, e.g. ?rpm=60.
// (Where the address leaves it out: DEFAULT_RPM, or TRAIN_RPM for a train on its track.)
const RPM = whole(params.get('rpm'));
// The default speed for a train on its track (see trainOnTrack in track.ts): Erik's of 10 December
// 2026, so that a train runs its lap at a pace worth watching where 15 rpm crept.
const TRAIN_RPM = 100;
// The fastest the speed's box and buttons set it.
const MAX_RPM = 300;
// The Mechanisms card's first steps in pieces (ruled 2026-12-09, see src/pieces.ts): a turn in
// pieces of FIRST_STEP_SLICE radians (MAX_TURN_STEP, one solver step), a frame drawn once
// FIRST_STEP_SLICE_MS of them have gone by. Whole, the 42070's steering's first step was one task
// of 6.9 s, and the 42082's outriggers' one of 12.7 s.
const FIRST_STEP_SLICE = 0.035;
const FIRST_STEP_SLICE_MS = 50;
// What such a step moves at once, and what a row puts back before it starts, is drawn on its way there,
// where a part goes further than GLIDE_FROM LDU (see src/glide.ts): for GLIDE_MS a LDU, to so long (ms) at most.
const STEP_GLIDE_MS = 250;
const BACK_GLIDE_MS = 500;
const GLIDE_MS = 10;
const GLIDE_FROM = 8;
// A motor's first frames each go no further than a frame of 60 a second does. What its start takes to
// work out made the frame after it go 0.1 s on: the 42053's upper body turned 72 to 124 LDU in one frame
// as its row began, against 20 a frame then.
const SOFT_FRAMES = 3;
// What the panel says between the model's first frame and the moment it can be played with (see
// "Show first, play second" in start), and then for a moment.
const PLAY_SOON = 'Working out how it moves… Look round it meanwhile: it can be played with once this goes';
const PLAY_NOW = 'Ready to play: drag a part';

// Every error that nobody caught, from here on (see src/page-errors.ts). What was under the hand says so beside it, and a
// row of the Mechanisms card under its name; what moved by itself, and a part kept turning with no row, in the summary.
const pageErrors = new PageErrors();
pageErrors.listen(window, ({ doing, row }: PageError) => {
  if (!(['springs', 'weight', 'air'].includes(doing) || (doing === 'motor' && row === null))) return;
  const summary = document.getElementById('summary')!;
  summary.textContent = WENT_WRONG;
  setTimeout(() => summary.textContent === WENT_WRONG && (summary.textContent = ''), 6000);
});
// How long one slice of building the collision test's search trees in idle time takes at most, in
// ms (see prepareCollisions): half a frame at 60 a second, so the view keeps turning smoothly.
const PREPARE_SLICE = 8;
// How many of the card's rows have their reading made ahead at a time (see readRowsAhead). With RINGS_AHEAD
// fewer than are kept (KEPT_READINGS), so that a gearbox's own readings are not all pushed out. No set has more than
// four such rows.
const ROWS_AHEAD = 6;
// And how many places of the driving rings (see rings-ahead.ts), in the rows' order.
const RINGS_AHEAD = 12;
// The most a motor or a first step waits for the helper's reading of a shift (see shiftReads), in ms: then the page
// makes it itself. The helper may have a question about pins and another reading before it, 1 to 3 s each.
const SHIFT_WAITS_MOST = 10_000;
// What the row says meanwhile, in its own line of the card.
const SHIFT_WAITS = 'Working out how it now moves…';
// How far tyres may scrub sideways, as a percentage of how far they roll, e.g. ?scrub=10, if
// not the model's own (see modelSettings in ldr.ts).
const SCRUB_PARAM = percent(params.get('scrub'));
// ?lifted=1: the model lifted off the ground, as held in the hand (see Options.lifted in
// kinematics.ts). Set with the "Lift off the ground" option too.
const LIFTED = params.get('lifted') === '1';
// Whether the model is lifted because a row of the Mechanisms card asked for it, not by the user's
// own tick of "Lift off the ground": then it is the row's, and a model picked next opens on the
// ground (Erik's report of 2026-12-12: the 42063's lifted rows left the 42071 he opened next lifted,
// and its free wheels turned one wheel only).
let liftedByRow = false;
// The air (decision 513; on by default since decision 574): each pneumatic cylinder that its air
// holds with the valves' levers where they stand is held so, and a valve's lever down or up drives
// the cylinders its place feeds (see AirPlay). The set's pairings of hoseless ports are not read
// here: a port they pair reads as fed by no lever, which leaves its cylinder to the hand (decision 578). airheld=off turns it off.
const AIR_HELD = params.get('airheld') !== 'off';
// A part kept turning from the start, by its place in the model file (counting from 0, as
// the model's parts come, submodels flattened), counter-clockwise as seen from where the
// camera starts, or with ",cw" clockwise: e.g. ?autospin=271 or ?autospin=271,cw. Ctrl-click
// keeps it up to date, so the address shares the animation. With ",paused" last it is chosen
// and outlined but waits, as after the pause button: ?autospin=271,paused. One that a row of the
// Mechanisms card plays has the row's speed: ?autospin=271,200rpm (see autospin.ts).
const AUTOSPIN = readAutospin(params.get('autospin'));
// The view the camera starts in, as the Views card names it, in lower case without spaces:
// ?view=train, ?view=train2 or ?view=minifig3 (see views.ts). Choosing a view keeps it up to date.
const VIEW = params.get('view') ?? '';
// Parts to point at, outlined in magenta whether they can move or not, by their places in the
// model file: ?show=182,183. For a link that says "this part".
const SHOW = (params.get('show') ?? '').split(',').filter((p) => /^\d+$/.test(p)).map(Number);
// Parts turned from the start, each by its place in the model file and how many degrees,
// counter-clockwise as seen from where the camera starts (negative: clockwise), in the order
// given, as a drag would turn them, before Auto spin starts: e.g. ?turn=12,30&turn=271,-45.
// Dragging a part like a knob keeps it up to date, so the address shares the pose.
const TURNS = params.getAll('turn').flatMap((t) => {
  const m = /^(\d+),(-?[\d.]+)$/.exec(t);
  return m && Number.isFinite(Number(m[2])) ? [{ part: Number(m[1]), degrees: Number(m[2]) }] : [];
});
// The friction pins that turn freely, by their places in the model file, as a grab of a part
// they held freed them (see freePins): e.g. ?free=1086,1087. Kept in the address so that a link
// plays its turns back as they were made.
const FREE = (params.get('free') ?? '').split(',').filter((p) => /^\d+$/.test(p)).map(Number);
// The parts asked to slide on their axles, by their places in the model file, as a press with
// Shift asked for them (see slideOnAxle): e.g. ?slide=2643. Kept in the address as FREE is.
const SLIDE = (params.get('slide') ?? '').split(',').filter((p) => /^\d+$/.test(p)).map(Number);

// The address's query, from params, with commas left as they are (option=bodycolours,axes),
// rather than written %2C.
function address(): string {
  return '?' + params.toString().replaceAll('%2C', ',');
}

// A percentage from 0 to 100 from text, or null if it isn't one.
function percent(text: string | null): number | null {
  const n = Number(text);
  return text && Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
}

// How thick a string is drawn: its radius, in LDU.
const STRING_RADIUS = 1;
// How thick a rubber band is drawn: its radius, in LDU.
const BAND_RADIUS = 1.5;

// A whole number of at least 1 from text, or null if it isn't one.
function whole(text: string | null): number | null {
  const n = Number(text);
  return text && Number.isInteger(n) && n >= 1 ? n : null;
}

// The files the viewer loads. Vite bundles them, so they're found both in development and on
// the published site. The packed files (made by npm run pack) hold each model with every LDraw
// part it uses, so the viewer needs no LDraw parts library.
const modelUrls: Record<string, string> = import.meta.glob('../models/*.{ldr,mpd}', { query: '?url', import: 'default', eager: true });
const packedUrls: Record<string, string> = import.meta.glob('../packed/*.mpd', { query: '?url', import: 'default', eager: true });
// A set packed from the OMR's own file (scripts/pack-models.ts) has that file, corrected, in packed/omr/.
// Both by packedFileName, as the build can't take every sign in a file's name.
const omrUrls: Record<string, string> = import.meta.glob('../packed/omr/*.mpd', { query: '?url', import: 'default', eager: true });
const MODEL_URL = modelUrls[`../models/${MODEL}.ldr`] ?? modelUrls[`../models/${MODEL}.mpd`] ?? omrUrls[`../packed/omr/${packedFileName(MODEL)}.mpd`];
const PACKED_URL = packedUrls[`../packed/${packedFileName(MODEL)}.mpd`];
// Whether the model is a set packed from the OMR's own file, not one of the models in models/.
const FROM_OMR = !modelUrls[`../models/${MODEL}.ldr`] && !modelUrls[`../models/${MODEL}.mpd`] && !!omrUrls[`../packed/omr/${packedFileName(MODEL)}.mpd`];

// ---------------------------------------------------------------------------
// Scene

const renderer = new WebGLRenderer({ antialias: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new Scene();
scene.background = new Color(0xe4e8ee);
// The dark theme, which the viewer opens in: the background black. The moon button on the title
// card switches to the light theme and back, and the browser remembers the choice (where it
// may), so it holds from model to model.
const LIGHT_BACKGROUND = 0xe4e8ee;
const DARK_BACKGROUND = 0x000000;
// The ground grid's lines are multiplied by this: as they are on the light background, and
// dimmed on the black one, where they would otherwise outshine the model.
const gridTint = new Color(0xffffff);
const themeButton = document.getElementById('theme')!;
function setDarkTheme(dark: boolean) {
  scene.background = new Color(dark ? DARK_BACKGROUND : LIGHT_BACKGROUND);
  gridTint.set(dark ? 0x383838 : 0xffffff);
  document.documentElement.classList.toggle('light', !dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#000000' : '#e4e8ee');
  themeButton.setAttribute('aria-pressed', String(dark));
}
function storedTheme(): string | null {
  try {
    return localStorage.getItem('kinebrick-theme');
  } catch {
    return null;
  }
}
// Light unless the dark theme was chosen (the moon button, kept in this browser; decision 695). A
// thumbnail is always drawn light.
setDarkTheme(storedTheme() === 'dark' && !params.has('thumb'));
themeButton.addEventListener('click', () => {
  const dark = themeButton.getAttribute('aria-pressed') !== 'true';
  setDarkTheme(dark);
  try {
    localStorage.setItem('kinebrick-theme', dark ? 'dark' : 'light');
  } catch {
    // No storage (a private window): the theme holds until the page is left.
  }
});
scene.add(new HemisphereLight(0xffffff, 0x777777, 2.5));
const sun = new DirectionalLight(0xffffff, 2);
sun.position.set(100, 200, 150);
scene.add(sun);

const camera = new PerspectiveCamera(35, window.innerWidth / window.innerHeight, 1, 10000);
// Somewhere sensible to start, looking at the middle, until frameCamera points it at the model.
camera.position.set(450, 350, 550);
// The camera draws everything but the parts' own objects that a batch draws for them (see
// instancing.ts).
camera.layers.enableAll();
camera.layers.disable(STAND_IN_LAYER);
const controls = new OrbitControls(camera, renderer.domElement);

// LDraw's y axis points down; flipping this group turns the model the right way up.
// Everything in it is in LDraw coordinates.
const ldrawSpace = new Group();
ldrawSpace.rotation.x = Math.PI;
scene.add(ldrawSpace);
// Every place in the scene is worked out once a frame, before the batches copy the parts' places
// (see beforeDraw), not again by each of the drawings the outlines make.
scene.matrixWorldAutoUpdate = false;

// Outlines are drawn after the scene; badges are HTML laid over it.
const outlines = new Outlines(renderer, scene, camera);
const badgeRenderer = new CSS2DRenderer();
badgeRenderer.setSize(window.innerWidth, window.innerHeight);
badgeRenderer.domElement.className = 'badges';
document.body.appendChild(badgeRenderer.domElement);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  outlines.setSize(window.innerWidth, window.innerHeight);
  badgeRenderer.setSize(window.innerWidth, window.innerHeight);
});

// Called every frame with the seconds since the last one, once the model has loaded.
let onFrame = (_seconds: number) => {};
// Called every frame just before it is drawn, with every place in the scene up to date.
let beforeDraw = () => {};
let lastFrame = performance.now();
// The frames drawn each second, shown on the FPS card (made with the Options card, below) and
// counted afresh every half second. The card, opened, also shows two numbers over the last 10
// seconds: the average, and the "1% low", the rate of the slowest hundredth of the frames, which
// shows stutter that an average hides.
let showFps = (_fps: number, _average: number, _low: number) => {};
const FPS_SECONDS = 10;
const fpsFrames: number[] = []; // how long each frame of the last 10 seconds took, in ms
let fpsFramesMs = 0; // their sum
let fpsNow = { frames: 0, ms: 0 }; // the half second being counted
let fpsFrame = performance.now();
// Whether the page was hidden at some time since the last frame: a frame across that is the tab
// coming back, not a slow frame, and is left out. Every other frame counts, however long: left out
// when it took a second or more, as it was, a drag taking seconds a step left only the fast frames
// in, and the card read 60 (decision 239 of 2026-11-19, Erik's 9397).
let hiddenSinceFrame = document.hidden;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenSinceFrame = true;
});

renderer.setAnimationLoop(() => {
  const now = performance.now();
  const frame = now - fpsFrame;
  fpsFrame = now;
  const wasHidden = hiddenSinceFrame;
  hiddenSinceFrame = document.hidden;
  if (!wasHidden) {
    fpsNow.frames++;
    fpsNow.ms += frame;
    fpsFrames.push(frame);
    fpsFramesMs += frame;
    // The last 10 seconds, but never less than the latest frame (one frame may be longer).
    while (fpsFrames.length > 1 && fpsFramesMs - fpsFrames[0] >= FPS_SECONDS * 1000) fpsFramesMs -= fpsFrames.shift()!;
  }
  if (fpsNow.ms >= 500) {
    // The slowest hundredth of the frames (one frame at least), and the rate they run at.
    const slowest = [...fpsFrames].sort((x, y) => y - x).slice(0, Math.max(1, Math.round(fpsFrames.length / 100)));
    const slowestMs = slowest.reduce((sum, ms) => sum + ms, 0);
    showFps(Math.round((fpsNow.frames * 1000) / fpsNow.ms), Math.round((fpsFrames.length * 1000) / fpsFramesMs), Math.round((slowest.length * 1000) / slowestMs));
    fpsNow = { frames: 0, ms: 0 };
  }
  const draw = () => {
    lastFrame = now;
    controls.update();
    scene.updateMatrixWorld();
    beforeDraw();
    outlines.render();
    badgeRenderer.render(scene, camera);
  };
  try {
    onFrame(Math.min((now - lastFrame) / 1000, 0.1)); // a hidden tab pauses frames; don't jump
  } catch (err) {
    throwOn(err, draw); // drawn all the same: the picture stood still for as long as it threw
  }
  draw();
});

// ---------------------------------------------------------------------------
// Part titles ("Technic Brick 1 x 4 with Holes"), from packed/titles.json, or for a model opened
// from your own computer, from its parts' files (start() sets them).

let titles: Promise<Record<string, string>> = FILE ? Promise.resolve({}) : fetch(titlesUrl).then((r) => r.json());

function partTitle(name: string): Promise<string> {
  return titles.then((t) => t[name] ?? '');
}

// ---------------------------------------------------------------------------
// Loading

// Lets the page show what's changed (the summary's progress) before a long step.
function shown(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve));
    setTimeout(resolve, 100); // a page out of sight gets no frames
  });
}

// three.js's LDraw loader means to build each kind of part once and copy it wherever the model
// places it, but asked for the same part many times at once (as it is, for a whole model), it
// starts building it each time, before the first build is there to copy: the 8880 Super Car's
// 140 kinds of part were built 1411 times over, most of its loading time. So the first request
// for a part builds it, and the rest wait for it and take copies, from the loader's own cache.
function buildEachPartOnce(loader: LDrawLoader) {
  const cache = (loader as unknown as { partsCache: { loadModel(name: string): Promise<Group> } }).partsCache;
  const loadModel = cache.loadModel.bind(cache);
  const first = new Map<string, Promise<Group>>();
  cache.loadModel = (name) => {
    const key = name.toLowerCase();
    const building = first.get(key);
    if (building) return building.catch(() => null).then(() => loadModel(name));
    const promise = loadModel(name);
    first.set(key, promise);
    return promise;
  };
}

// A string's shape, as LDCad drew it, isn't shown: the string is drawn afresh as it runs (see
// showStrings), in the colour of its shape's first piece. Building the rest would be wasted,
// and slow: a crane's string is 3725 short pieces, and smoothing their shading took seconds.
// So for each of these shapes (by its file's name in the packed model), the loader builds only
// the first piece.
function firstPieceOnly(loader: LDrawLoader, files: string[]) {
  type Info = { fileName: string | null; subobjects: unknown[] };
  const cache = (loader as unknown as { partsCache: { processIntoMesh(info: Info): Promise<Group> } }).partsCache;
  const build = cache.processIntoMesh.bind(cache);
  const names = new Set(files.map((f) => f.toLowerCase()));
  cache.processIntoMesh = (info) => {
    if (info.fileName && names.has(info.fileName.toLowerCase())) info.subobjects = info.subobjects.slice(0, 1);
    return build(info);
  };
}

// A preview build of a branch (see .github/workflows/pages.yml) names the branch beside the
// heading, in italics, with the commit and date it was built from as its tooltip, and in the
// page's title, so a preview is never mistaken for the release. (The workflow writes the title
// too, for a branch without this code.)
const PREVIEW: string | undefined = import.meta.env.VITE_PREVIEW;
if (PREVIEW) {
  const [branch, built] = PREVIEW.split(' @ ');
  if (!document.title.includes(branch)) document.title += ` · ${branch}`;
  document.getElementById('title')!.append(Object.assign(document.createElement('i'), { textContent: `${branch} branch`, title: `Built from ${built}` }));
}

async function start() {
  const summary = document.getElementById('summary')!;
  const collisionNote = document.getElementById('collision-note')!;

  const roles: Record<string, string> = await (await fetch(rolesUrl)).json();
  const loader = new LDrawLoader();
  loader.setConditionalLineMaterial(LDrawConditionalLineMaterial);
  loader.smoothNormals = true;

  // The model's file, which of the files it places are LDraw primitives (drawn shapes) and which
  // parts are read as their pieces, as the packer found, its connection table, and the packed
  // model, loaded. One of Kinebrick's own models comes packed (npm run pack); one opened from
  // your own computer is packed here and now, with the parts it uses fetched from the library.
  let modelText: string;
  let packed: { primitives: string[]; pieces: Record<string, string[]>; unprinted?: string[] } | undefined;
  let table: ConnectionTable;
  let load: (onProgress: (event: ProgressEvent) => void) => Promise<Group>;
  let missingFiles: string[] = [];
  // A part on its own, packed and loaded as the model is, placed at its origin in a colour (a
  // switch's other form, see switchForms in trains.ts). For a file the viewer packs itself.
  let loadPart: ((name: string, color: number | string) => Promise<Object3D>) | null = null;
  // Whether the model is read as Kinebrick reads its set (one of its own, or a set's file beside
  // the page, with its errata), so that the set's record's part numbers hold: not a file you opened.
  let readAsSet = true;
  if (FILE) {
    // A file this browser doesn't keep is looked for beside the page, where npm run dev serves
    // the sets' own files, e.g. ?file=omr/8081-1+Extreme+Cruiser.mpd.
    // A set's own file, fetched, is read with its errata (src/errata.ts), as the check reads it;
    // with option=proposed, those not yet signed off too. A file you opened yourself is never
    // corrected. (The part-number check is the check's: here the pieces of split parts that the
    // numbers count aren't known before the model is packed.)
    // (A train set's file is the viewer's own: see trains.ts.)
    const own = FILE === TRAIN ? await trainText(FILE) : await keptFile(FILE);
    // (Each part of its path is encoded: a name with a # in it, as the 42125's has, would be cut there.)
    const fetched = own === null ? await fetch(FILE.split('/').map(encodeURIComponent).join('/')).then((r) => (r.ok ? r.text() : null), () => null) : null;
    const kept = own ?? fetched;
    readAsSet = own === null;
    if (kept === null) throw new Error(`${FILE} isn't kept in this browser: open it again with "Open a model file…" above`);
    const set = fetched !== null ? setOfFile(FILE) : null;
    const corrected = applyErrata(kept, set ? errataFiles[`../data/errata/${set}.json`] : null, OPTIONS.includes('proposed'), null);
    if (corrected.applied.length) console.info(`Errata applied to ${set}: ${corrected.applied.join(', ')}`);
    if (corrected.refused.length) console.warn(`Errata refused for ${set}: ${corrected.refused.join('; ')}`);
    modelText = corrected.text;
    const [colours, primitiveList, library] = await Promise.all([
      fetch(coloursUrl).then((r) => r.text()),
      fetch(primitivesUrl).then((r) => r.json()),
      fetch(libraryConnectionsUrl).then((r) => r.json()),
    ]);
    const primitiveSet = new Set<string>(primitiveList);
    const fromLibrary = libraryReader(LIBRARY, primitiveSet, (count) => (summary.textContent = `Fetching parts from the LDraw library: ${count}…`));
    // A part the library hasn't got may be one of Studio's own, written into a Studio file.
    const studio = studioParts(/\.io$/i.test(FILE) ? ((await keptFile(`${FILE} parts`)) ?? '') : '');
    const readFile = async (name: string) => (await fromLibrary(name)) ?? studio.get(name.toLowerCase()) ?? null;
    table = libraryConnections(library);
    // Such a part made only of parts Kinebrick knows (a tile and its sticker) is read as them.
    const stickers = new Set(table.stickers ?? []);
    const known = (piece: string) => table.parts[piece] !== undefined || stickers.has(piece);
    const pieces = (text: string) => text.split(/\r?\n/).flatMap((line) => (/^\s*1\s/.test(line) ? [normalizePartName(line.trim().split(/\s+/).slice(14).join(' '))] : []));
    const split = [...studio].filter(([name, text]) => !known(name) && pieces(text).length > 0 && pieces(text).every(known)).map(([name]) => [name, 'split']);
    const result = await packModel(FILE.replace(/\.(ldr|mpd|io)$/i, ''), modelText, colours.trimEnd(), readFile, (name) => drawnDirectly(name, primitiveSet), { ...roles, ...Object.fromEntries(split) });
    summary.textContent = 'Loading…';
    packed = result;
    titles = Promise.resolve(result.titles);
    missingFiles = result.missing;
    load = () => new Promise((resolve, reject) => loader.parse(result.text, resolve, reject));
    loadPart = async (name, color) => {
      const one = await packModel('part', `0 FILE part.ldr\n1 ${color} 0 0 0 1 0 0 0 1 0 0 0 1 ${name}\n`, colours.trimEnd(), readFile, (n) => drawnDirectly(n, primitiveSet), roles);
      return new Promise<Object3D>((resolve, reject) => loader.parse(one.text, resolve, reject));
    };
  } else {
    modelText = await modelFile(MODEL_URL);
    packed = (packedModels as Record<string, { primitives: string[]; pieces: Record<string, string[]>; unprinted?: string[] }>)[MODEL];
    // A set packed from the OMR's own file is read with the table of the whole library, as its file
    // is read above and by every check and test: data/connections.json holds only the parts of the
    // models in models/ (scripts/build-connections.ts), and a set read with it lost the connections
    // of every other part (the 42074: 8 bodies where 44, and each row of its card answered "This
    // part can't move"; Erik, 2026-12-11, decision 739). The whole table cut down to what the
    // packed sets' readings look up (packed/omr-connections.json, see scripts/omr-table.ts): 0.3 MB
    // where the whole is 6.9, and each set read with it as with the whole (tests/omr-table.test.ts).
    table = FROM_OMR ? libraryConnections(await (await fetch(omrConnectionsUrl)).json()) : await (await fetch(connectionsUrl)).json();
    load = (onProgress) => loader.loadAsync(PACKED_URL, onProgress);
  }
  const primitives = new Set(packed?.primitives ?? []);
  const { parts: startParts, shapes: drawnShapes, paths } = parseModel(modelText, (name) => primitives.has(name), (name) => packed?.pieces[name] ?? null);
  markFlexible(startParts, table);
  // The carriers of a set's parts with no connection data (see carriers.ts), by the OMR file's
  // part numbers: a set's file beside the page, or one packed from the OMR's file.
  const carrierSet = FILE ? (readAsSet ? setOfFile(FILE) : null) : FROM_OMR ? setOfName(MODEL) : null;
  const carrierRefused = applyCarriers(startParts, carrierSet ? (carrierFile as Carriers)[carrierSet] : null);
  if (carrierRefused.length) console.warn(`Carriers refused for ${carrierSet}: ${carrierRefused.join('; ')}`);
  // And the joins made by hand of a set's model (see joins.ts), not of a file you opened.
  const joinSet = readAsSet ? joinSetOf(FILE ?? MODEL) : null;
  const joins = joinSet ? joinFiles[`../data/joins/${joinSet}.json`] ?? null : null;
  const joinsRefused = applyJoins(startParts, joins, OPTIONS.includes('proposed'));
  if (joinsRefused.length) console.warn(`Joins refused for ${joinSet}: ${joinsRefused.join('; ')}`);
  // The pins the rule for stuck actuators frees, as kept for this model (see keptPivots.ts), if
  // its kept file's key matches: else the rule is worked out as the model is read.
  const pivotsName = FILE ? FILE.replace(/^.*[\\/]/, '').replace(/\.(ldr|mpd|io)$/i, '') : MODEL;
  const keptPins = await keptPivots(pivotsName, pivotsKey(startParts, table, roles));
  // The pins a press on a part frees, and the rule's pins with them, as kept for this model (see
  // keptPins.ts), if its kept file's key matches: else the helper finds them (see pinsToFree).
  const keptPress = await keptPressPins(pivotsName, pinsKey(startParts, table, roles));
  // The Mechanisms card's rows, for a set's model, or a train layout's (its Run row, kept as
  // "trains/<model>": see trainPanel in panel-rows.ts) (see mechanisms-panel.ts).
  const panelKey = FILE !== null && FILE === TRAIN ? `trains/${panelName(pivotsName)}` : readAsSet ? panelName(pivotsName) : null;
  const panelSet = panelKey !== null ? setOfModel[panelKey] : undefined;
  const mechanisms: Panel | null = panelSet && panelKey !== null ? ((await loadSet[panelSet]()).default[panelKey] ?? null) : null;
  // The rule's pins for a reading of the parts as built with the pins `freed`, where kept.
  const keptFor = (freed: Set<number>) => (freed.size ? (keptPress?.pivots[freedKey(freed)] ?? null) : keptPins);
  // The mechanism is worked out once the parts' shapes are loaded (below), for what its loose
  // parts touch as built (see touchingFrom, decision 259 of 2026-11-20). A model with a string
  // (a path that isn't looped, with circles: a crane's rope) is also worked out here, before
  // loading, as it was, for its strings alone: so the loader needn't build the pieces of a
  // string's shape that won't be shown (see showStrings).
  const ropes = paths.some((path) => !path.looped && path.points.some((p) => p.circle));
  if (ropes) {
    summary.textContent = 'Working out how it moves…';
    await shown();
  }
  const copyPoint = (p: PathPoint) => ({ ...p, center: p.center.clone(), axis: p.axis.clone() });
  const stringPaths = ropes ? inferMechanism(startParts.map((p) => ({ ...p })), table, roles, paths.map((path) => ({ ...path, points: path.points.map(copyPoint) })), new Set(FREE.filter((p) => p < startParts.length)), false, keptFor(new Set(FREE.filter((p) => p < startParts.length)))).strings.map((s) => s.path.points[0].center.toArray().join()) : [];

  // Loading, with how much has come of how much. The whole is the file's size as the site was built: a file sent
  // compressed gives its compressed length.
  const megabytes = (bytes: number) => (bytes / 1e6).toFixed(1);
  buildEachPartOnce(loader);
  firstPieceOnly(loader, drawnShapes.filter((shape) => shape.path && stringPaths.includes(shape.path.points[0].center.toArray().join())).map((shape) => shapeName(shape.submodel)));
  summary.textContent = 'Loading…';
  const whole = packedSizes[packedFileName(MODEL)];
  const model = await load((e) => (summary.textContent = `Loading… ${megabytes(e.loaded)}${whole ? ` of ${megabytes(whole)}` : ''} MB`));
  // Hidden until the camera is pointed at it (frameCamera, below): the page shows how loading is
  // going in between, and would show the model from wherever the camera happened to be.
  model.visible = false;
  ldrawSpace.add(model);

  // The packed model's lines are the parts, then the shapes submodels draw without parts (see
  // scripts/pack-models.ts); a part an erratum removed is drawn as REMOVED_FILE. A shape moves
  // with the body of a part from the same submodel, or else the frame; but a rubber band's, kept
  // as drawn where it can't be drawn afresh (see showBands), with the first thing it's hooked
  // round (the 855 Mobile Crane's, on its cab, slews with it).
  const lines = [...startParts.map((p) => ({ name: p.removed ? REMOVED_FILE : p.name, color: p.color, matrix: p.matrix })), ...drawnShapes.map((s) => ({ name: shapeName(s.submodel), color: s.color, matrix: s.matrix }))];
  const lineObjects = loadedLines(model, lines, loader);
  const partObjects: Object3D[] = lineObjects.slice(0, startParts.length);
  const shapeObjects: Object3D[] = lineObjects.slice(startParts.length);
  // A shape lies flat on the part it's drawn on (a sticker, a quarter of an LDU above the
  // surface), where the depth buffer can't tell the two apart: its faces are pulled a hair
  // towards the camera, so it's drawn on top rather than flickering.
  // (One copy for each material, so that shapes of one colour can be drawn together.)
  const offsetCopies = new Map<Material, Material>();
  for (const obj of shapeObjects) {
    obj.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const offset = (m: Material) => {
        let copy = offsetCopies.get(m);
        if (!copy) offsetCopies.set(m, (copy = Object.assign(m.clone(), { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })));
        return copy;
      };
      o.material = Array.isArray(o.material) ? o.material.map(offset) : offset(o.material);
    });
  }
  shapeObjects.forEach((obj) => obj.updateMatrix());
  // The parts and shapes drawn in batches, one for each shape and material (see instancing.ts),
  // unless option=onebyone. The conditional lines too, through their changed shader.
  const instancing = OPTIONS.includes('onebyone') ? null : new Instancing(model, INSTANCED_CONDITIONAL_LINES);
  if (instancing) {
    scene.add(instancing.root);
    beforeDraw = () => instancing.sync(outlines.outlined());
  }
  const loadedShapeMatrices = shapeObjects.map((obj) => obj.matrix.clone());
  partObjects.forEach((obj, i) => {
    if (!startParts[i].removed && normalizePartName(obj.name) !== startParts[i].name) {
      throw new Error(`Part ${i}: loader has ${obj.name}, model has ${startParts[i].name}`);
    }
    obj.userData.partIndex = i;
    obj.updateMatrix();
  });
  const loadedMatrices = partObjects.map((obj) => obj.matrix.clone());

  // Collision checks: each part's meshes in the part's own coordinates. A path's parts (a
  // chain's links) aren't checked: they only show where it runs. The copies of a part in one
  // colour, which the loader drew from the same meshes, share one list, made from the first
  // copy, as the check's do (scripts/part-shapes.ts, decision 235): its collision shape and box
  // tree are then built once (see shapeOf), where the 42100's 3,998 parts of 181 kinds built
  // 5,033 trees of 5.9 million triangles (decision 670). The list is made by partMeshes, as the
  // check's is, so the two are the same to the last bit (decision 672).
  // Nor a cable's pieces (993), which bend out of the way.
  model.updateMatrixWorld(true);
  const shapeLists = new Map<string, PartMesh[]>();
  const shapes: PartMesh[][] = partObjects.map((obj, i) => {
    if (startParts[i].path || startParts[i].flexible || roles[startParts[i].name] === 'cable') return [];
    const meshes: Mesh[] = [];
    obj.traverse((child) => {
      if ((child as Mesh).isMesh) meshes.push(child as Mesh);
    });
    const key = `${startParts[i].color} ${startParts[i].name} ${meshes.map((mesh) => mesh.geometry.uuid).join(' ')}`;
    const known = shapeLists.get(key);
    if (known) return known;
    const list = partMeshes(obj);
    shapeLists.set(key, list);
    return list;
  });

  // Show first, play second (decision 640): the model drawn as built, and the camera free, as soon
  // as its shapes are in; the mechanism and the setting up after, while the panel says the model
  // can be looked at but not yet played with. The pointer stays the normal pointer until then (the
  // pointer's handlers come with the interaction, at the end). Once it can be played with, the
  // camera is pointed as it always was (the model may have settled on its tyres meanwhile) unless
  // the user has moved it, and the grid goes onto the ground the mechanism found.
  // A link that points at parts (see SHOW) starts close to them, seen from the usual side.
  const aimAt = (parts: number[]) => {
    const pointedAt = parts.filter((part) => part < partObjects.length).map((part) => partObjects[part]);
    if (!pointedAt.length) return;
    const box = new Box3();
    // The model may not have been drawn yet, so its parts' places in the scene are worked out here.
    for (const object of pointedAt) object.updateWorldMatrix(true, true);
    for (const object of pointedAt) box.expandByObject(object);
    // A part that an erratum removed has nothing drawn: the view goes to where it was.
    for (const object of pointedAt) box.expandByPoint(object.getWorldPosition(new Vector3()));
    const centre = box.getCenter(new Vector3());
    const reach = Math.max(box.getSize(new Vector3()).length() * 3, 300);
    controls.target.copy(centre);
    camera.position.copy(centre).add(new Vector3(0.9, 0.7, 1.1).normalize().multiplyScalar(reach));
    controls.update();
  };
  const aimAtShown = () => aimAt(SHOW);
  const firstGrid = frameCamera(model, null);
  aimAtShown();
  model.visible = true;
  const shownCamera = { position: camera.position.clone(), target: controls.target.clone() };

  // The mechanism, worked out from the parts as placed and what its loose parts touch as built.
  summary.textContent = PLAY_SOON;
  await shown();
  // From the model's kept first collision pass where its key matches (see keptPairs.ts): its near
  // pairs are the touches, by the same test, and nothing need be tested (decision 274's open point).
  // On a train layout, by the layout's inset and near, so a file kept with the Technic values
  // never serves it (see isLayout).
  const layout = isLayout(startParts, roles);
  const keptKey = await keyFor(startParts, layout ? LAYOUT_INSET : INSET, layout ? LAYOUT_NEAR : NEAR);
  const keptName = FILE ? FILE.replace(/^.*[\\/]/, '').replace(/\.(ldr|mpd|io)$/i, '') : MODEL;
  const keptPass = await keptPairs(keptName, keptKey);
  const touching = keptPass?.all ? keptTouching(keptPass.near) : touchingFrom(shapes, startParts.map((p) => p.matrix), layout);
  // The parts' shapes, for a rope drawn with no wind round a drum (decision 466, see ropes.ts).
  const ownShapes = new ShapesNoted(shapesFrom(shapes));
  touching.shapes = ownShapes;
  // The parts asked to slide on their axles (decision 206 of 2026-11-18; see slidesAsked), until
  // Reset; the address keeps them (see SLIDE). The kept pins are for the model as loaded, with none
  // asked to slide (see isLoaded).
  const slid = new Set(SLIDE.filter((p) => p < startParts.length));
  let mech = inferMechanism(startParts, table, roles, paths, new Set(FREE.filter((p) => p < startParts.length)), false, slid.size ? null : keptFor(new Set(FREE.filter((p) => p < startParts.length))), slid, touching);
  const loadedMech = mech; // the model as loaded, whatever is read after
  // Its meshes as built, which last in a model in use while the teeth are in each other (see findMeshes).
  const builtMeshes = meshNames(mech.gears, mech.meshes);
  // Those that last where the parts were last read: as built, or with those in force as the model was read where
  // it stood (see readWhereItIs), which has a gear that a lever has since brought into mesh.
  let lasting = builtMeshes;
  const lastingNow = () => new Set([...builtMeshes, ...meshNames(mech.gears, mech.meshes)]);
  // The strings the loader was told of are the mechanism's (see stringPaths): else a rope's shape
  // would be drawn in part, or built whole for nothing.
  // A rope read from its ends (see ropes.ts) is found only now, with the shapes: it is drawn whole.
  // So is one whose holes are found with the shapes (the 8074's), which the loader may have been told of.
  const startOf = (s: (typeof mech.strings)[number]) => s.path.points[0].center.toArray().join();
  const strung = mech.strings.filter((s) => !s.pieces || stringPaths.includes(startOf(s))).map(startOf);
  if (strung.length !== stringPaths.length || strung.some((k) => !stringPaths.includes(k))) console.warn('The strings found before loading are not the mechanism\'s: a rope may be drawn wrong.');
  // The paths as the file drew them, for Reset: working the mechanism out afresh moves them with
  // the parts they run round (see movePaths).
  const startPaths = paths.map((path) => path.points.map(copyPoint));
  // A path's drawn shape (a flexible axle, a hose, a cable) whose submodel places no part follows the
  // part one of its ends sits in (see shapeCarrier.ts), not the part nearest where it is placed: the 42026's flexible
  // axles followed a front wheel's part and turned with it. Not a string's (it is drawn as the
  // mechanism's string goes) nor a band's (carried by its first wheel, below).
  const stringPathsNow = new Set(mech.strings.map((st) => st.path.points[0].center.toArray().join()));
  const cylinders = paths.some((path) => !path.looped) ? carrierCylinders(startParts, table) : [];
  shapeObjects.forEach((obj, i) => {
    const shape = drawnShapes[i];
    const band = mech.loops.find((loop) => !loop.links.length && loop.path === shape.path);
    // Only where its submodel places no part: one that does follows its own first part (a hose's cap).
    const placesParts = startParts.some((p) => p.within?.includes(shape.submodel));
    const ends = shape.path && !shape.path.looped && !stringPathsNow.has(shape.path.points[0].center.toArray().join()) && !placesParts ? pathCarrier(shape.path, cylinders, (p) => startParts[p].within?.includes(shape.submodel) ?? false) : -1;
    obj.userData.nearPart = band ? mech.bodies[band.carriers[0]].parts[0] : ends >= 0 ? ends : shape.nearPart;
  });
  // The hoses, which bend between the parts that hold their ends (see hoses.ts): with each part where it is
  // drawn as loaded, which may differ from the file's place in the last digits.
  const hoses = new Hoses(
    startParts.map((p, i) => ({ ...p, matrix: loadedMatrices[i] })),
    cylinders,
    new Set(mech.strings.flatMap((s) => s.pieces ?? [s.path])),
    drawnShapes.map((shape, i) => ({ ...shape, nearPart: shapeObjects[i].userData.nearPart })),
  );
  // The copies drawn of the shapes that have been bent (see bentShapes.ts), by the shape's number.
  const bentShapes = new Map<number, BentShape>();

  // The friction pins freed so far, so that a part they held can move (see pinsToFree), until
  // Reset. The helper beside the page (pinWorker.ts) finds them, from the model built with every
  // friction pin free, which on a big model takes seconds; it's started once the model shows. If
  // the browser can't start it, parts held by friction pins stay held. The address keeps them
  // (see FREE).
  const freed = new Set(FREE.filter((p) => p < startParts.length));
  // Pins freed before that hold again where their parts now stand, until they are freed again or
  // Reset: those a row of the Mechanisms card freed, once another row plays (see holdPins). The
  // mechanism is still read with them free, and their joints are then held fast (see holdAgain in
  // mechanism.ts). `rowPins`: the pins rows freed that can still turn (see RowSet.pins).
  const holding = new Set<number>();
  // What the rule for stuck actuators found in the readings of the parts as loaded, by the pins freed (see Pivots).
  // Not where the address asks a part to slide: such a reading isn't the model's as loaded (see isLoaded).
  const loadedPivots = new Map<string, Pivots>();
  if (mech.pivots && !slid.size) loadedPivots.set(freedKey(freed), mech.pivots);
  // The friction pins the model as loaded leaves to turn, stiffly (see onePinLinks), turn in every later
  // reading too. The rule looks for triangles of hinges, and a pin freed elsewhere can open one: with p105
  // freed for the 42032's fork, the pins of its bucket's lever held, and the bucket's row jammed.
  const turnsAsLoaded = mech.connections.filter((c) => c.freed && !freed.has(pinOf(c))).map(pinOf);
  const rowPins = new Map<number, number>();
  let handRpm = () => {}; // the box's speed for a part set turning by hand (set below)
  let rowPlaying = () => -1; // the card's row whose motor runs or is being started, or -1 (set below)
  // The mechanisms read so far, by what each was read from (see readings.ts), so that a catch's
  // position or a first step's place visited before is not read again, nor a row's freed pins at
  // each Play: 0.3 to 1.0 s of every click on seven rows of 0.5 to 1.1 s (29 December 2026). Their
  // keys hold the pins freed and the parts asked to slide, so those of before a Reset are right after
  // it, and serve when the same pins are freed again. Dropped when a slide is asked or taken back, and
  // that must stay: a push or a drag changes a mechanism with an asked slide while it lasts (see
  // letGoOwnSlides in slide.ts, which lets its spring go), and a row stopped by Reset puts it back only
  // at the next frame, so such a mechanism used again could be found changed.
  const keptReadings = new KeptReadings();
  // The couplings a click on a magnet has opened and made, until Reset (see src/couplings.ts).
  const couplings = new Couplings(mech.track ? magnetsOf(mech.roles, worldCylinders(startParts, table)) : []);
  const showFreed = () => {
    if (freed.size) params.set('free', [...freed].sort((a, b) => a - b).join(','));
    else params.delete('free');
    history.replaceState(null, '', address());
  };
  let pinWorker: Worker | null = null;
  let helperMayStart = false; // once the first collision pass has its answer (see startPinWorker)
  let helperReady = false; // told to get ready for questions about pins (see readRowsAhead)
  let asked = 0;
  const answers = new Map<number, (pins: number[], why?: 'more' | 'joints' | 'helper' | null) => void>();
  // Started once the first collision pass has its answer (see read), so the two helpers don't
  // share the machine (on the 42114, each made the other's work twice as slow), or at once if a
  // drag asks for pins before then.
  function startPinWorker() {
    if (pinWorker) return;
    try {
      pinWorker = new Worker(new URL('./pinWorker.ts', import.meta.url), { type: 'module' });
    } catch {
      silentFault('no helper', 'the helper for pins and readings could not be started');
      return;
    }
    pinWorker.onmessage = (e: MessageEvent) => {
      // The helper asks what loose parts touch as built (see pinWorker.ts): from the shapes here, in
      // slices as the collision test's trees are built (see prepareCollisions), so the page stays live.
      if (e.data.need) {
        const { need, shapes: asked, retry } = e.data;
        const worker = pinWorker;
        const built = startParts.map((p) => p.matrix);
        const slice = () => {
          if (!worker || pinWorker !== worker) return;
          if (touching.prepare && !touching.prepare(built, need, PREPARE_SLICE)) setTimeout(slice, 0);
          else worker.postMessage({ touches: [...touching(built, need, true)], shapes: asked && tellShapes(asked, ownShapes, shapes), retry });
        };
        slice();
        return;
      }
      // A reading made ahead (see readAhead). Null: the page reads it itself when it needs it.
      if (e.data.key !== undefined) {
        aside.delete(e.data.key);
        if (e.data.answer) keptReadings.keep(e.data.key, readingBack(e.data.answer, paths));
        else cannotCome.add(e.data.key);
        if (shiftWait?.key === e.data.key) endShiftWait();
        setTimeout(readRowsAhead, 0);
        return;
      }
      if (e.data.ready) {
        aside.delete(READY_ASKED);
        setTimeout(readRowsAhead, 0);
        return;
      }
      if (e.data.ringPlaces) {
        aside.delete(RINGS_ASKED);
        ringPlaces = (e.data.ringPlaces as RingPlace[]).slice(0, RINGS_AHEAD);
        ringsLeft = ringPlaces.slice();
        ringsOfRowFirst(rowPressed);
        setTimeout(readRowsAhead, 0);
        return;
      }
      answers.get(e.data.ask)?.(e.data.pins, e.data.why);
      answers.delete(e.data.ask);
      setTimeout(readRowsAhead, 0);
    };
    pinWorker.onerror = (e) => {
      silentFault('no helper', `the helper for pins and readings failed${e.message ? `: ${e.message}` : ''}`);
      pinWorker = null;
      helperReady = false;
      aside.clear();
      endShiftWait();
      for (const answer of answers.values()) answer([], 'helper');
      answers.clear();
    };
    // What the parts touch as built, told at once where the kept collision pass has it; else the helper asks.
    const touches = touching.prepare ? [] : [...touching(startParts.map((p) => p.matrix), startParts.map((_, i) => i), true)];
    pinWorker.postMessage({ model: { text: modelText, primitives: [...primitives], pieces: packed?.pieces ?? {}, table, roles, carriers: carrierSet ? (carrierFile as Carriers)[carrierSet] ?? null : null, joins, proposed: OPTIONS.includes('proposed'), touches, shapes: tellShapes(ownShapes.noted(), ownShapes, shapes) } });
  }
  // A press's own question (searched, not only exact, with nothing freed or slid yet, the air as
  // built, not lifted) is answered from the kept file where it names the part (see keptPins.ts):
  // the helper's own answer, found by npm run pins, at once, and an empty one too: the helper asks
  // at a press's points beside the one given (see canMove), so its answer is a press's wherever
  // on the part it presses (decision 666; the guard of decision 663, which asked the helper again
  // for an empty answer, is taken out). With parts frozen (a row's held ones, or by hand), the helper is
  // asked, and told which: the kept answers were found with nothing held (see pinsForDrag).
  // A part that goes only by turning a worm from its gear's side gets the pins that let it go with the worm still
  // (see pinsBehindWorm): no kept answer, which was found by whether the part moves at all.
  const pinsToFree = (part: number, search = true, at?: Vector3, exact = false) => {
    if (search && !exact && againstWorm(part)) return askPins(part, search, at, exact, true);
    const kept = search && !exact && !kin.frozenBodies().length && !freed.size && !slid.size && !lifted && AIR_HELD ? keptPress?.parts[part] : undefined;
    return kept ? Promise.resolve(kept.slice()) : askPins(part, search, at, exact);
  };
  // Whether a part goes only by turning a worm from its gear's side, which locks, whatever a drag holds now.
  const againstWorm = (part: number) => {
    const holds = kin.drag;
    kin.letGoAfterDrag();
    try {
      return onlyAgainstWorm(mech, kin, part);
    } finally {
      kin.drag = holds;
    }
  };
  // A question about pins was answered with none as its helper failed: the line of the row that plays says so (see `start`).
  let helperFailed = false;
  const unanswered = (why: 'more' | 'joints' | 'helper' | null | undefined) => void (helperFailed ||= why === 'helper');
  const askPins = (part: number, search: boolean, at: Vector3 | undefined, exact: boolean, worm = false) =>
    new Promise<number[]>((resolve) => {
      startPinWorker();
      if (!pinWorker) return unanswered('helper'), resolve([]);
      asked++;
      answers.set(asked, (pins, why) => (unanswered(why), resolve(pins.filter((pin) => !freed.has(pin)))));
      pinWorker.postMessage({ ask: asked, part, freed: [...freed], search, lifted, at: at ? [at.x, at.y, at.z] : undefined, exact, worm, air: AIR_HELD, held: frozenParts({ mech, kin }, cardSet.frozen) });
    });
  // Whether Play works a row's control as the model is read: it hangs on a joint, needs not turn a worm from
  // its gear's side, and has an exact motion. Else the pins that hold it are asked for first, as the function
  // check does: the 8110's stabiliser legs, whose gear p2102 turns on its axle, but whose links friction pins
  // hold. Not for a motor, whose own start asks (see startMotor), one that goes with the scrub Play may allow,
  // or one that the air in a cylinder holds.
  const goesAsRead = (part: number) => {
    const link = kin.parentLink(bodyAt(motorRunPart(mech, part)));
    if (!link || againstWorm(part)) return false;
    if (motorRunPart(mech, part) !== part) return true;
    const holds = kin.drag;
    kin.letGoAfterDrag();
    try {
      const goes = () => kin.jointMotion(link.joint, false) !== null;
      if (goes()) return true;
      const needed = kin.scrubNeeded;
      return (needed !== null && needed <= MAX_SCRUB / 100) || kin.airWhy(goes).length > 0;
    } finally {
      kin.drag = holds;
    }
  };
  // The pins freed for a row's control that does not go as read: looked for by trying only where it can't
  // move on play either (see goesOnPlay).
  const pinsForPlay = (part: number) => pinsToFree(part, !goesOnPlay(mech, kin, part));
  // The pins a press with Shift frees (see pinsForShift), and if none, why. Once a part asked to
  // slide has moved (see afterSlide), the helper's model, as loaded, is not the one in view: the
  // 42078's door, which its lock bar held, is free of it only now. Then they are found here,
  // from the model with every friction pin free as the parts now are.
  const pinsToShift = (part: number) =>
    slidMoved
      ? Promise.resolve(((answer) => ({ pins: answer.pins.filter((pin) => !freed.has(pin)), why: answer.why }))(pinsForShift(mech, inferMechanism(parts, table, roles, paths, new Set(), true, null, new Set(), touching, lasting), part)))
      : new Promise<{ pins: number[]; why: 'more' | 'joints' | 'helper' | null }>((resolve) => {
      startPinWorker();
      if (!pinWorker) return unanswered('helper'), resolve({ pins: [], why: 'helper' });
      asked++;
      answers.set(asked, (pins, why) => (unanswered(why), resolve({ pins: pins.filter((pin) => !freed.has(pin)), why: why ?? null })));
      pinWorker.postMessage({ ask: asked, part, freed: [...freed], shift: true });
    });
  // Frees friction pins, working the mechanism out afresh from the parts as built, as a shift
  // does (see readAsBuilt), so everything stays where it now is.
  // `row`: the row of the Mechanisms card they are freed for, whose pins hold again when another row
  // plays; -1, by hand.
  const freePins = (pins: number[], row = -1) => {
    for (const pin of pins) {
      if (row < 0) rowPins.delete(pin);
      else if (!freed.has(pin)) rowPins.set(pin, row);
      freed.add(pin);
      holding.delete(pin);
    }
    showFreed();
    readAsBuilt(new Map());
  };
  // Lets friction pins that rows freed hold again where their parts now stand (see `holding`).
  const holdPins = (pins: number[]) => {
    if (!pins.length) return;
    for (const pin of pins) {
      freed.delete(pin);
      rowPins.delete(pin);
      holding.add(pin);
    }
    showFreed();
    readAsBuilt(new Map());
  };
  // A slip clutch slipping (decision 755, stage 4; see src/slip.ts): its parts freed as a friction
  // pin is, the mechanism worked out afresh, until Reset. Not kept in the address: it slipped at an
  // end the part kept turning met.
  const freeClutches = (parts: number[]) => {
    for (const p of parts) freed.add(p);
    // (The reading this needs was read ahead, see readAhead.)
    readAsBuilt(new Map());
  };
  // Has the helper read the model as freeClutches will, with those clutches freed too, while the part
  // kept turning is on its way to its end; kept for it when it comes (see readAside in readings.ts). So
  // too with the pins that Play on a row of the card will free (see readRowsAhead). The reading's key, and
  // whether it was asked for now: not if it is kept or on its way already.
  const aside = new Set<string>(); // the keys of the readings asked for that haven't come
  const cannotCome = new Set<string>(); // and of those that the helper could not send: the page makes them itself
  const readAhead = (more: number[]): { key: string; asked: boolean } => askReading(parts, readFree(more), keptForFree(more));
  const askReading = (placed: PlacedPart[], free: Set<number>, given: number[] | Pivots | null): { key: string; asked: boolean } => {
    const key = keyOfReading(placed, free, given);
    if (keptReadings.has(key) || aside.has(key) || cannotCome.has(key)) return { key, asked: false };
    startPinWorker();
    if (!pinWorker) return { key, asked: false };
    aside.add(key);
    pinWorker.postMessage({ reading: readingAsked(placed, paths, free, slid, given, lasting), key });
    return { key, asked: true };
  };
  // A shift's reading being made beside the page, which a motor or a first step waits for (see shiftReads): its key, and
  // since when. `shiftWaited`: how long each took since a row was last played, in ms, for the Play test.
  // `motor`: a motor waits, not a first step nor a row's start; `then`: what goes on once it is over (see pinsReads).
  let shiftWait: { key: string; since: number; motor: boolean; then?: () => void } | null = null;
  let shiftWaited: number[] = [];
  // What is wrong and throws nothing: kept with the errors (see src/page-errors.ts), and told in the console the first time.
  let underWay: () => Partial<UnderWay> = () => ({}); // set once the model can be played with
  const silentFault = (kind: Exclude<Kind, 'thrown'>, words: string, part: number | null = null) => {
    if (pageErrors.found(kind, words, { ...underWay(), part })) console.warn(`kinebrick, ${kind}: ${words}`);
  };
  // The bands and strings that can't be drawn where they now are: drawn at every frame, each is told once until it can be
  // again, or the mechanism is read afresh.
  const undrawn = new Set<string>();
  const drawnWell = (name: string, why: string | null, part: number | null) => {
    if (!why) return void undrawn.delete(name);
    if (!undrawn.has(name)) silentFault('not drawn', `${name}: ${why}`, part);
    undrawn.add(name);
  };
  let rowSays: (text: string | null) => void = () => {}; // the row last played, its line: null, what it said before
  const endShiftWait = () => {
    if (!shiftWait) return;
    const { since, then } = shiftWait;
    shiftWaited.push(performance.now() - since);
    shiftWait = null;
    rowSays(null);
    then?.();
  };
  // Whether the shift that is now due must wait for its reading: asked for here, if it is neither kept nor on its way.
  // Not where the reading would ask for a slide too (see next-slide.ts), nor before the helper runs: the page reads then.
  const shiftReads = (): boolean => {
    if (shiftWait) {
      if (performance.now() - shiftWait.since > SHIFT_WAITS_MOST) endShiftWait();
      return shiftWait !== null;
    }
    if (!helperMayStart || !pinWorker || nextSlide.asksNow()) return false;
    const moves = shiftMoves(partsNow());
    if (!moves.size) return false;
    const placed = placedAfter(moves);
    const { key } = askReading(placed, readFree(), keptForFree([], placed));
    if (!aside.has(key)) return false;
    shiftWait = { key, since: performance.now(), motor: interaction.motorRunning() };
    rowSays(SHIFT_WAITS);
    return true;
  };
  // The same for the pins that a row frees before it plays: where the reading that needs is asked for here or still on its
  // way, the row starts once it is there. Read in the click's own frame, the page stood still for it: 3 to 7 s on a slow
  // machine, in the row played first after the model opened (the 42083's function 9). Null: nothing to wait for.
  const pinsReads = (pins: number[]): Promise<void> | null => {
    if (!pins.length || !helperMayStart || !pinWorker || nextSlide.asksNow()) return null;
    const { key } = readAhead(pins);
    if (!aside.has(key)) return null;
    endShiftWait();
    return new Promise((resolve) => {
      const wait = (shiftWait = { key, since: performance.now(), motor: false, then: resolve });
      rowSays(SHIFT_WAITS);
      setTimeout(() => shiftWait === wait && endShiftWait(), SHIFT_WAITS_MOST);
    });
  };
  let slipReading = ''; // the key of the one a slip clutch waits for, among them
  // The readings that Play on the card's rows will need, made ahead by the helper one after another, so that
  // a first click needn't wait for its own: 0.3 to 1.0 s of it on seven rows (29 December 2026). Planned
  // afresh at each reading of the parts as loaded, as each row's differs with the pins free by then. Asked
  // for one at a time, and none while a question about pins waits, as the helper answers in turn.
  let rowsAhead: number[][] | null = null; // the pins of each still to ask for; null: not planned yet
  // And the readings that the rows' driving rings will need as their catches shift them (see rings-ahead.ts): first those of
  // the row last played, which may be waiting for one; the others once the helper is ready for questions.
  let ringPlaces: RingPlace[] | null = null; // worked out once, by the helper, of the model as loaded
  const RINGS_ASKED = 'rings'; // stands in `aside` till that answer comes
  const READY_ASKED = 'ready'; // and this till the helper is ready for questions
  let loadedSliders: Slider[] = [];
  let ringsLeft: RingPlace[] = []; // those still to ask for
  let rowPressed = -1; // the card's row last played
  const ringsOfRowFirst = (row: number) => {
    rowPressed = row;
    ringsLeft = [...ringsLeft.filter((r) => r.rows.includes(row)), ...ringsLeft.filter((r) => !r.rows.includes(row))];
  };
  function readRowsAhead() {
    if (!helperMayStart || aside.size || answers.size) return;
    // Rings only as Play on a row reads them: with no pin freed, nothing slid, and the parts' meshes and paths as loaded.
    const forRings = mechanisms !== null && pinWorker !== null && !freed.size && !holding.size && !slid.size && lasting === builtMeshes;
    if (forRings && !ringPlaces && isLoaded(parts)) {
      loadedSliders = sliders;
      const rows: RingRow[] = catches.length ? playable(mechanisms!, OPTIONS.includes('paneltest')).map(({ n, control, controls, way, first, moves, shift }) => ({ n, control, controls, way, first, moves, shift })) : [];
      if (!rows.length) ringPlaces = [];
      else {
        // The mechanism as read here: some 10 ms to send, where a reading of its own took the helper 2 to 3 s.
        try {
          pinWorker!.postMessage({ rings: rows, read: { mech, paths }, slides: modelSettings(modelText).slides });
          aside.add(RINGS_ASKED);
          return;
        } catch (error) {
          console.warn('The mechanism could not be sent for the places of its rings', error);
          ringPlaces = [];
        }
      }
    }
    // Asks for the next of them; false where none is left. One known already: the next, in a task of its own.
    const askRings = () => {
      const next = ringsLeft.shift();
      if (next && !askReading(withRings({ parts: startParts, table, sliders: loadedSliders }, next.rings), readFree(), loadedPivots.get('') ?? null).asked) setTimeout(readRowsAhead, 0);
      return next !== undefined;
    };
    if (forRings && ringsLeft[0]?.rows.includes(rowPressed) && askRings()) return;
    if (mechanisms && !slid.size && isLoaded(parts)) {
      rowsAhead ??= rowsToRead(playable(mechanisms, OPTIONS.includes('paneltest')), new Set([...freed, ...holding])).slice(0, ROWS_AHEAD);
      const pins = rowsAhead.shift();
      if (pins) {
        if (!readAhead(pins).asked) setTimeout(readRowsAhead, 0); // known already: the next, in a task of its own
        return;
      }
    }
    // Then the helper gets ready for questions about pins (see pinWorker.ts).
    if (pinWorker && !helperReady) {
      pinWorker.postMessage({ ready: true });
      helperReady = true;
      // Nothing is sent behind it: a row played meanwhile would wait for that too.
      aside.add(READY_ASKED);
      return;
    }
    if (forRings) askRings();
  }
  // Whether a part asked to slide has moved along its slide since the model was loaded.
  let slidMoved = false;
  const showSlid = () => {
    if (slid.size) params.set('slide', [...slid].sort((a, b) => a - b).join(','));
    else params.delete('slide');
    history.replaceState(null, '', address());
  };
  // A row's next slide, asked for in the reading that the step before it makes (see next-slide.ts).
  const nextSlide = new NextSlide(
    slid,
    () => mech,
    (part) => firstSteps.turnToUpright(viewerApi, part) === null,
    () => readAsBuilt(new Map()),
    () => {
      keptReadings.clear();
      showSlid();
    },
  );
  // Asks for a part to slide on its axle, working the mechanism out afresh as built: whether it
  // can (else it stays as it was). A pin is pulled out of its holes only where a list's first step
  // asks (`pull`): Shift on a pin stays what it was, and does not take the model apart.
  const slideOnAxle = (part: number, pull = false) => {
    nextSlide.begin(part);
    if (mech.slid?.includes(part)) return true;
    slid.add(part);
    keptReadings.clear();
    readAsBuilt(new Map());
    if (mech.slid?.includes(part) && (pull || !mech.pulled?.includes(part))) {
      showSlid();
      return true;
    }
    slid.delete(part);
    keptReadings.clear();
    readAsBuilt(new Map());
    return false;
  };
  // Takes back a slide asked for (decision 305 of 2026-11-21): the part comes out of the parts asked
  // to slide, and of the address, and the mechanism is worked out afresh as it now stands, so the
  // part turns on its axle again. Shift on a wheel or gear that no pin holds asks it to slide, and
  // it then turned no more until Reset; Shift again now takes that back. Whether it was asked.
  const unslideOnAxle = (part: number) => {
    if (!slid.has(part)) return false;
    slid.delete(part);
    keptReadings.clear();
    // Its body's parts back where they were built, if the slide moved them (the 42078's roof gear,
    // slid out of its mesh, turned freely after): each the move that takes it from where it is read
    // now to its place as built, as the frame sees it (see readAsBuilt's asBuilt).
    const moves = new Map<number, Matrix4>();
    const back = kin.poses[0].clone().invert();
    const body = mech.bodyOf[part];
    for (const i of mech.bodies[body].parts) {
      const toBuilt = startParts[i].matrix.clone().multiply(parts[i].matrix.clone().invert());
      if (toBuilt.equals(new Matrix4())) continue;
      const onFrame = back.clone().multiply(kin.poses[mech.bodyOf[i]]);
      moves.set(i, onFrame.clone().multiply(toBuilt).multiply(onFrame.clone().invert()));
    }
    readAsBuilt(moves);
    showSlid();
    return true;
  };
  // After a drag, a part asked to slide that has moved along its slide is read where it now is
  // against the body it slides on (see readAsBuilt), so that an axle it took out of a hole no
  // longer holds what the hole is in (the 42078's door, once its lock bar is lifted).
  // `stays`: a part a first step slid that is no longer asked to slide from there (decision 709; see
  // staysWhereSlid): the 8837's knob, pulled up and then turned, turns on its axle where it stands. Unlike
  // unslideOnAxle, nothing goes back to where it was built. The pointer's Shift asks for none.
  const afterSlide = (stays = -1) => {
    const { moves, posedAs } = whereSlid(mech, kin);
    if (stays >= 0) {
      slid.delete(stays);
      keptReadings.clear();
      showSlid();
    } else if (!moves.size) return;
    if (moves.size) slidMoved = true;
    readAsBuilt(moves, posedAs);
  };

  // The mechanism, and everything worked out from it. read() sets these, at the start and
  // again after each shift, when the mechanism is worked out afresh from where the parts are.
  let parts = startParts;
  // How far tyres may scrub sideways, in percent: the model's own allowance, unless the address
  // says otherwise.
  const modelScrub = modelSettings(modelText).scrub ?? DEFAULT_SCRUB * 100;
  let scrub = SCRUB_PARAM ?? modelScrub;
  // Whether the model is lifted off the ground (see LIFTED).
  let lifted = LIFTED;
  mech.loosePins ??= findLoosePins(mech, startParts, shapes);
  let kin = new Kinematics(mech, { lifted, ...FREE_PARTS });
  // For each joint, the turns it made before the mechanism was read afresh from where the parts stood
  // (see turned-before.ts): empty where it is read as loaded.
  let before: number[] = [];
  let steeringGiven: number[] | null = null; // the steering bodies' parts `kin` was given (see read)
  kin.scrub = scrub / 100;
  // The air at work (see AirPlay): the levers' places set the drive, held and driven each frame.
  // The set's pairings of hoseless ports (data/air-pairings.json, by the model's name), so that the
  // viewer drives what the check drives (decision 578).
  const airPairings = ((airPairingsJson as Record<string, AirPairing[]>)[FILE ? FILE.replace(/^.*[\\/]/, '').replace(/\.(ldr|mpd|io)$/i, '') : MODEL] ?? []) as AirPairing[];
  // What stands in the model's way, by its set's list (data/obstacles.json, by the model's name too).
  const obstacles = obstacleParts((obstaclesJson as Record<string, Obstacle[]>)[FILE ? FILE.replace(/^.*[\\/]/, '').replace(/\.(ldr|mpd|io)$/i, '') : MODEL] ?? [], startParts) ?? new Map<number, Matrix4>();
  let airPlay: AirPlay | null = AIR_HELD ? new AirPlay(mech, parts, airPairings) : null;
  airPlay?.set(kin);
  let sliders: Slider[] = [];
  // Where the parts were read last against the model file's own coordinates (see readFrom): its slides are given in those.
  const asRead = new Matrix4();
  let sticks: Stick[] = [];
  let catches: Catch[] = [];
  let placeLinks: (ReturnType<typeof linksOf> | null)[] = [];
  // The parts that ride on a link (see ridersOf), as the model file has them, and each one's place on its link.
  let riders: Map<number, number[]> | null = null;
  let onLinks: { loop: number; k: number; part: number; place: Matrix4 }[] = [];
  let axes = new Group();
  axes.visible = OPTIONS.includes('axes');
  ldrawSpace.add(axes);
  const contacts = new Group();
  contacts.visible = OPTIONS.includes('contacts');
  ldrawSpace.add(contacts);
  badgeRenderer.domElement.hidden = !OPTIONS.includes('warnings');
  const appearance = new Appearance(partObjects, mech, outlines);
  appearance.shownParts = new Set(SHOW);
  appearance.showBodyColours = OPTIONS.includes('bodycolours');
  appearance.evenGlow = FEEL; // the glow of decision 632 (see Appearance.evenGlow)
  // option=hints: the label that names what the pointer is on, its glow and that of what a drag
  // carries, the arrow or arc of a drag, and the frozen, kept-turning and collision outlines (see
  // Appearance.hints); off unless chosen, so that nothing but the model in its own colours is drawn (decision 695).
  appearance.hints = OPTIONS.includes('hints');
  appearance.playHints = OPTIONS.includes(PLAY_HINTS_OPTION) !== PLAY_HINTS && !OPTIONS.includes('plain');
  appearance.drawWarnings = OPTIONS.includes('warnings');
  // Drivetrain focus (see OPTIONS): the bodies the motion going on (a drag, or a part kept
  // turning or moving) has moved against the frame, and where each was against the frame as it
  // started. Until it's moved one, the last motion's stay in focus.
  let focusOn = OPTIONS.includes('focus');
  let focusStart: Matrix4[] | null = null;
  let focusMoved = new Set<number>();
  const againstFrame = (body: number) => kin.poses[0].clone().invert().multiply(kin.poses[body]);
  const startFocus = () => {
    focusStart = mech.bodies.map((_, body) => againstFrame(body));
    focusMoved = new Set();
  };
  const clearFocus = () => {
    focusStart = null;
    appearance.focusBodies = null;
    appearance.update();
  };
  function trackFocus() {
    if (!focusOn || !focusStart) return;
    let more = false;
    for (let body = 1; body < mech.bodies.length; body++) {
      if (focusMoved.has(body)) continue;
      const now = againstFrame(body).elements;
      if (focusStart[body].elements.some((x, k) => Math.abs(x - now[k]) > 1e-4)) {
        focusMoved.add(body);
        more = true;
      }
    }
    if (!more) return;
    appearance.focusBodies = new Set(focusMoved);
    appearance.update();
  }
  // The body a part is worked by (see Kinematics.whole).
  const bodyAt = (part: number) => kin.whole(mech.bodyOf[part]);
  const partMatrices = () => partObjects.map((obj, i) => kin.poses[mech.bodyOf[i]].clone().multiply(obj.userData.startMatrix));
  // The same, for the test at each step of a drag (blockedBy): only the parts of bodies that moved
  // since the last call are placed again (see placements).
  const placeMoved = placements();
  let collisions: Collisions | null = null;
  // The collision test's search trees, built in slices of the page's idle time after the next
  // frame (see Collisions.prepare), each time the pairs it watches are set: a press that comes
  // first builds what it needs as before.
  const prepareCollisions = () => {
    const c = collisions;
    const slice = () => {
      // The body under the pointer first, where it's one a drag would move (see src/cursor.ts).
      const hovered = setup.appearance.hoveredPart;
      const first = hovered >= 0 && renderer.domElement.style.cursor === 'grab' ? mech.bodyOf[hovered] : -1;
      if (c && collisions === c && !c.waiting && !c.prepare(PREPARE_SLICE, first)) setTimeout(slice, 0);
    };
    requestAnimationFrame(() => setTimeout(slice, 0));
  };
  // Loose parts that stay where they stand on the ground, whatever the model does, each with where
  // that is: which ones, see stays-put.ts. Found once the pairs that touch as built are all known
  // (a kept file; see keptPairs.ts).
  // What stands in the model's way is among them from the start, by its set's list (see obstacles.ts).
  const standing = new Map<number, Matrix4>(obstacles);

  // The loose pieces that stand, as the model now stands: their parts, each where it was built.
  // Where it now is was after the settle had moved its parts: the 42059's ramp beams, read as
  // bodies of their own on its pins, stood 6.2 LDU from where they were built.
  function findStanding(near: [number, number][]) {
    standing.clear();
    for (const [i, built] of obstacles) standing.set(i, built);
    if (!collisions || kin.groundY === null || !mech.loose.length) return;
    const now = partMatrices();
    const onGround = (i: number) => collisions!.meetsGround(i, now[i], kin.groundY!);
    for (const i of staysPut(mech, startParts, near, onGround).flat()) standing.set(i, startParts[i].matrix.clone());
  }

  // Works out the mechanism from parts placed as given (unless it's known already), with
  // partObjects already there.
  const isLoaded = (placed: PlacedPart[]) => !slid.size && placed.every((p, i) => p === startParts[i]);
  // The pins a reading has free: those freed, and those that hold again (see read).
  // With `more` pins freed too, for a reading made ahead.
  const readFree = (more: number[] = []) => (freed.size || holding.size || more.length ? new Set([...freed, ...holding, ...more, ...turnsAsLoaded]) : freed);
  // The kept pins of such a reading are kept by the pins freed alone.
  const keptForFree = (more: number[] = [], placed = parts) => {
    const pins = new Set([...freed, ...holding, ...more]);
    return isLoaded(placed) ? keptFor(pins) : (loadedPivots.get(freedKey(pins)) ?? null);
  };
  // The key a reading of the parts so placed is kept by, with the pins `free` freed, the kept pins it is given and the
  // meshes that last.
  const keyOfReading = (placed: PlacedPart[], free: Set<number>, given: number[] | Pivots | null) => `${isLoaded(placed) ? 'loaded;' : ''}${readingKey(placed, paths, free, slid, given)};m${[...lasting].filter((name) => !builtMeshes.has(name)).sort().join(',')}`;
  // `shifted` and `geared`: see Collisions.watch.
  function read(placed: PlacedPart[], known?: Mechanism, shifted: Set<number> | null = null, geared: [number, Set<number>][] = []) {
    const wasMech = mech;
    endShiftWait();
    parts = placed;
    if (placed === startParts) lasting = builtMeshes;
    // The model's kept pins (see keptFor) are given for the parts as loaded, and after a shift what that reading found
    // (see Pivots): a reading of the parts as loaded is its own.
    const asLoaded = isLoaded(placed);
    // The pins that hold again are read as free, as they were when their parts turned, then held fast.
    const free = readFree();
    const given = keptForFree();
    const key = keyOfReading(parts, free, given);
    if (known && placed === startParts) keptReadings.keepFirst(key, known);
    mech = known ?? keptReadings.mechanism(key, () => inferMechanism(parts, table, roles, paths, free, false, given, slid, touching, lasting));
    if (asLoaded && mech.pivots) loadedPivots.set(freedKey([...freed, ...holding]), mech.pivots);
    if (holding.size) mech = holdAgain(mech, holding);
    mech = couplings.applied(mech, placed);
    rowsAhead = null;
    // Back as loaded, what was dropped or pushed out since is asked for again.
    if (asLoaded && ringPlaces) {
      ringsLeft = ringPlaces.slice();
      ringsOfRowFirst(rowPressed);
    }
    setTimeout(readRowsAhead, 0);
    // Read afresh from the model moved, the solver keeps the steering bodies it had as built (see
    // Kinematics.steeringParts); read as built, it finds its own.
    const steering = kin && placed !== startParts ? kin.steeringParts() : null;
    // What is frozen stays frozen too, except at Reset, which puts everything back.
    const frozenIn = kin && placed !== startParts && kin.frozenBodies().length ? { mech: wasMech, kin } : null;
    before = [];
    // Each loose part's box as placed, from its shape: a tread resting on one isn't settled (see
    // Mechanism.looseBoxes).
    // The part's matrix is its parts' first (decomposed so): three.js makes a part's matrix afresh
    // from them as its world matrix is brought up to date, and readAsBuilt sets only the matrix, to
    // the part as built. Made afresh from where it was drawn, a loose part's place as built became
    // where the drag had taken it, and every later pose carried it on from there: on the 7740, two
    // couplings freed after a drag of a car round its oval left the cars' 32 loose parts (doors,
    // lamps, the bogies' 2344s) behind, as far off as the train had gone (Erik, 2026-12-11).
    if (mech.loose.length) mech.looseBoxes = mech.loose.flatMap((i) => {
      const obj = partObjects[i];
      obj.matrix.decompose(obj.position, obj.quaternion, obj.scale);
      obj.updateMatrixWorld(true);
      const inverse = obj.matrixWorld.clone().invert();
      const box = new Box3();
      obj.traverse((o) => {
        const g = (o as Mesh).geometry;
        if (!g) return;
        g.computeBoundingBox();
        box.union(g.boundingBox!.clone().applyMatrix4(inverse.clone().multiply(o.matrixWorld)));
      });
      if (box.isEmpty()) return [];
      box.applyMatrix4(placed[i].matrix);
      // A detached assembly's part: how low its shape reaches, from its points (a box overstates a
      // tilted part's), for the floor (see Kinematics.findGround); as the scripts read it (looseBoxes).
      if (!(mech.detached ?? []).includes(i)) return [{ part: i, min: box.min, max: box.max }];
      let lowest = -Infinity;
      const p = new Vector3();
      obj.traverse((o) => {
        const g = (o as Mesh).geometry;
        if (!g || !(o as Mesh).isMesh) return;
        const to = placed[i].matrix.clone().multiply(inverse.clone().multiply(o.matrixWorld));
        const position = g.getAttribute('position');
        for (let k = 0; k < position.count; k++) lowest = Math.max(lowest, p.fromBufferAttribute(position, k).applyMatrix4(to).y);
      });
      return [{ part: i, min: box.min, max: box.max, ...(Number.isFinite(lowest) ? { lowest } : {}) }];
    });
    mech.loosePins ??= findLoosePins(mech, placed, shapes);
    kin = new Kinematics(mech, { lifted, ...FREE_PARTS });
    if (steering) kin.keepSteeringParts(steering);
    if (frozenIn) keepFrozen(frozenIn, { mech, kin }, cardSet.frozen);
    steeringGiven = steering;
    kin.scrub = scrub / 100;
    airPlay = AIR_HELD ? new AirPlay(mech, parts, airPairings) : null;
    airPlay?.set(kin);
    if (placed === startParts) asRead.identity();
    sliders = findSliders(parts, mech, table, slidesReadAs(modelSettings(modelText).slides, asRead));
    sticks = findSticks(parts, roles, sliders);
    catches = findCatches(parts, sliders, mech.roles, catches);
    partObjects.forEach((obj) => (obj.userData.startMatrix = obj.matrix.clone()));
    shapeObjects.forEach((obj) => (obj.userData.startMatrix = obj.matrix.clone()));
    hoses.read(mech.bodyOf);
    // Where each chain's or track's links go as it moves round (see paths.ts).
    placeLinks = mech.loops.map((loop, l) => {
      if (!loop.links.length) return null; // a rubber band: see showBands
      const placed = linksOf(mech, l, partObjects.map((obj) => obj.userData.startMatrix));
      if (placed.why) silentFault('not drawn', `the loop of ${loop.links.length} links from p${loop.links[0]} ${parts[loop.links[0]].name} stands still: ${placed.why}`, loop.links[0]);
      return placed;
    });
    riders ??= ridersOf(startParts, mech.loops, mech.loose, table);
    onLinks = mech.loops.flatMap((loop, l) =>
      loop.links.flatMap((link, k) => {
        const from = partObjects[link].userData.startMatrix.clone().invert();
        return (riders!.get(link) ?? []).map((part) => ({ loop: l, k, part, place: from.clone().multiply(partObjects[part].userData.startMatrix) }));
      }),
    );
    undrawn.clear();
    for (const { path, links, unhooked } of mech.loops) {
      if (unhooked) silentFault('no hook', `what hangs on the chain from p${links[0]} ${path.skin} is not carried along: ${unhooked}`, links[0] ?? null);
    }

    appearance.setMechanism(mech, (body) => kin.whole(body));
    focusStart = null; // the bodies have changed
    if (frozenIn) showFrozen();
    appearance.update();

    const showAxes = axes.visible;
    ldrawSpace.remove(axes);
    axes = makeJointAxes(mech.joints);
    axes.visible = showAxes;
    ldrawSpace.add(axes);
    // A dot where each pair of meshing gears touch. It stays put relative to what the gears'
    // axles are mounted in.
    contacts.clear();
    for (const m of mech.meshes) {
      const a = mech.gears[m.gearA];
      const b = mech.gears[m.gearB];
      const dot = new Mesh(new SphereGeometry(3, 16, 8), meshMaterial);
      if (m.kind === 'rack') dot.position.copy(a.center).addScaledVector(b.face!, -a.radius);
      // A ring's inward teeth touch its gear beyond the gear, at the ring's pitch radius.
      else if (m.kind === 'internal') {
        const out = b.center.clone().sub(a.center);
        dot.position.copy(a.center).addScaledVector(out.addScaledVector(a.axis, -out.dot(a.axis)).normalize(), a.radius);
      }
      else dot.position.copy(a.center).lerp(b.center, a.radius / (a.radius + b.radius));
      dot.renderOrder = 10;
      dot.updateMatrix();
      dot.userData.body = kin.parentLink(a.body)?.parent ?? a.body;
      dot.userData.startMatrix = dot.matrix.clone();
      contacts.add(dot);
    }

    const connected = connectedPairs(mech);
    // Nor a changeover catch and the driving ring its fork sits in: the fork is in the ring's
    // groove, and the ring slides only when the drag ends (see meshAfresh), so in between the
    // fork presses into it. Tested, the pair stopped the 42112's selector lever 2 degrees out.
    for (const c of catches) for (const ring of c.ring.riders ?? [c.ring.part]) connected.add(c.part < ring ? `${c.part},${ring}` : `${ring},${c.part}`);
    if (collisions) {
      collisions.ignored = neverStops(mech);
      collisions.turning = turnsWithAWheel(mech, partObjects.map((obj) => obj.userData.startMatrix as Matrix4));
      // Nor two parts that turn face to face on one joint (see Collisions.faceToFace).
      for (const key of collisions.faceToFace(mech, partMatrices()).keys()) connected.add(key);
      // (A train layout's cars, worked out afresh: see layoutPairs.)
      if (mech.track) collisions.setLoose(layoutPairs(mech));
      collisions.watch(mech.bodyOf, connected, partMatrices(), mech.bodyOf.map((body) => kin.whole(body)), null, shifted, geared);
      prepareCollisions();
    } else {
      // The pairs of parts that already touch as built are found beside the page (see
      // collisionWorker.ts), so the model can be turned at once; a drag goes without the collision
      // stop until they're known.
      const placedAt = partMatrices();
      // (On a train layout, the pairs on two cars, or with the track and its scenery, or on a car's
      // running gear, are pulled in further, and may be built further apart: see layoutPairs.)
      // A pneumatic hose's parts are not tested, as a path's pieces aren't: a hose bends (see
      // collisionsNow in check-functions.ts).
      collisions = new Collisions(shapes.map((s, i) => (mech.roles[i] === 'air hose' ? [] : s)), mech.bodyOf, connected, placedAt, true, obstacles, INSET, NEAR, mech.track ? layoutPairs(mech) : undefined);
      collisions.like = likeParts(mech, startParts.map((p, i) => ({ name: p.name, matrix: placedAt[i] })));
      for (const key of collisions.faceToFace(mech, placedAt).keys()) connected.add(key);
      // A loose part never stops a motion (see Collisions.ignored).
      collisions.ignored = neverStops(mech);
      collisions.turning = turnsWithAWheel(mech, partObjects.map((obj) => obj.userData.startMatrix as Matrix4));
      const tested = collisions.candidates(mech.bodyOf, connected, placedAt);
      const n = shapes.length;
      const done = (near: [number, number][]) => {
        collisions!.setNear(tested, new Set(near.map(([a, b]) => pairNumber(a, b, n))), placedAt, partMatrices());
        prepareCollisions();
        collisionNote.textContent = '';
        helperMayStart = true;
        startPinWorker();
        setTimeout(readRowsAhead, 0);
      };
      collisionNote.textContent = 'Finding the parts that touch as built: until then, a drag or a motor isn\u2019t stopped where parts meet.';
      // The pairs tested beside the page, or on it if no helper can be started. With `wide`, a
      // train layout's pairs (see Collisions.isLoose), with their shapes and distance.
      const testBeside = (pairs: [number, number][], wide = false): Promise<[number, number][]> =>
        new Promise((resolve) => {
          if (!pairs.length) return resolve([]);
          const onPage = () => resolve(pairs.filter(([a, b]) => collisions!.nearNow(a, b, placedAt)));
          try {
            const worker = new Worker(new URL('./collisionWorker.ts', import.meta.url), { type: 'module' });
            worker.onmessage = (e: MessageEvent) => {
              if (OPTIONS.includes('debug')) console.log('collision pass beside the page', e.data.took, `${pairs.length} pairs tested, ${e.data.near.length} near`);
              worker.terminate();
              resolve(e.data.near);
            };
            worker.onerror = (e) => {
              silentFault('no helper', `the helper for the collision pass failed, and the page tests the pairs itself${e.message ? `: ${e.message}` : ''}`);
              worker.terminate();
              onPage();
            };
            // Only the parts some pair names are sent, their arrays handed over rather than copied.
            const arrays = collisions!.shapeArrays(new Set(pairs.flat()), wide);
            const transfer = arrays.flatMap((s) => s.meshes.flatMap((m) => [m.position.buffer, ...(m.index ? [m.index.buffer] : [])]));
            worker.postMessage({ shapes: arrays, pairs, matrices: placedAt.map((m) => m.toArray()), near: wide ? LAYOUT_NEAR : NEAR }, transfer);
          } catch {
            silentFault('no helper', 'the helper for the collision pass could not be started, and the page tests the pairs itself');
            onPage();
          }
        });
      // A kept result first (see keptPairs.ts): the model's own file, else this browser's store;
      // the pairs neither covers are tested, and what's found is stored for next time. Not on a
      // train layout, whose pairs are compared as its mechanism has them (see layoutPairs): each
      // pair is tested, those compared as the layout's apart from the rest.
      (async () => {
        const key = await keyFor(startParts, INSET, NEAR);
        const name = FILE ? FILE.replace(/^.*[\\/]/, '').replace(/\.(ldr|mpd|io)$/i, '') : MODEL;
        const known = mech.track ? null : ((await keptPairs(name, key)) ?? (await storedPairs(key)));
        const nearKnown = new Set((known?.near ?? []).map(([a, b]) => pairNumber(a, b, n)));
        const testedKnown = new Set((known?.tested ?? []).map(([a, b]) => pairNumber(a, b, n)));
        const covered = ([a, b]: [number, number]) => known?.all || testedKnown.has(pairNumber(a, b, n));
        const untested = tested.filter((p) => !covered(p));
        const found = mech.track
          ? (await Promise.all([testBeside(untested.filter(([a, b]) => !collisions!.isLoose(a, b))), testBeside(untested.filter(([a, b]) => collisions!.isLoose(a, b)), true)])).flat()
          : await testBeside(untested);
        if (OPTIONS.includes('debug')) console.log(`collision pass: ${known ? (known.all ? 'kept file' : 'this browser\u2019s store') : 'nothing kept'}, ${tested.length - untested.length} pairs known, ${untested.length} tested`);
        done([...tested.filter((p) => covered(p) && nearKnown.has(pairNumber(p[0], p[1], n))), ...found]);
        // Every pair that touches as built, whatever bodies it's on, is known only from a kept file.
        if (known?.all) findStanding(known.near);
        if (untested.length && !known?.all && !mech.track) storePairs(key, { all: false, tested: [...(known?.tested ?? []), ...untested], near: [...(known?.near ?? []), ...found] });
      })();
    }

    // The counts go in the Stats card; the summary line is only for what's going on while loading.
    summary.textContent = '';
    document.getElementById('counts')!.textContent =
      `${parts.length} parts · ${mech.bodies.length} bodies · ${mech.joints.length} joints` +
      (mech.meshes.length ? ` · ${mech.meshes.length} gear meshes` : '');
    setup.mech = mech;
    setup.kin = kin;
    showFrozen();
  }

  // Each part where its model stands at the start, settled onto its footing (see
  // Kinematics.settleFooting): what the floor test takes as built. Kept for the solver it was made for.
  let settledFor: Kinematics | null = null;
  let settled: Matrix4[] = [];
  function settledStart(): Matrix4[] {
    if (settledFor !== kin) {
      settled = partObjects.map((obj, i) => kin.startPoses[mech.bodyOf[i]].clone().multiply(obj.userData.startMatrix));
      settledFor = kin;
    }
    return settled;
  }

  // The parts that hang by their weight (decision 755, stage 2; see Panel.hangs), and, for the solver
  // now in use, what lets a weight step stand: null where the Weight option is off, none hang, or the
  // pairs that touch as built are still being found (see collisions.waiting).
  const hangingParts = mechanisms?.hangs ?? [];
  let hangs: { kin: Kinematics; allowed: () => boolean } | null = null;
  const hangShapes = () => shapes.map((s, i) => (mech.roles[i] === 'air hose' ? [] : s));
  const weigh = () => {
    if (!settings.weight || !hangingParts.length) {
      kin.weights = new Map();
      hangs = null;
      return false;
    }
    if (!kin.weights.size) hangOn(kin, parts, shapes, hangingParts);
    return true;
  };
  function weightAllowed(): (() => boolean) | null {
    if (!weigh() || collisions!.waiting) return null;
    if (hangs?.kin !== kin) {
      // The collision test as for a drag, and the pairs that touch as built, which it leaves out.
      const group = [...kin.weightBodies()].flatMap((b) => mech.bodies[b].parts);
      const mine = new Set(group);
      const loose = neverStops(mech);
      const meshes = hangShapes();
      const start = settledStart();
      const near = collisions!.candidates(mech.bodyOf, connectedPairs(mech), start).filter(([a, b]) => (mine.has(a) || mine.has(b)) && !loose.has(a) && !loose.has(b) && collisions!.nearNow(a, b, start));
      const resting = restingPairs(near, meshes, start);
      const place = placements();
      const starts = partObjects.map((obj) => obj.userData.startMatrix as Matrix4);
      hangs = { kin, allowed: () => restingStop(resting, meshes, place(kin.poses, mech.bodyOf, starts), group) === null && setup.blockedBy() === null };
    }
    return hangs!.allowed;
  }
  // The hanging parts brought to where they hang at once: before the model is first drawn in play, and
  // at Reset. Nothing else moves meanwhile, so its own test of what they meet looks at them alone, and
  // needs no pairs found beside the page (see weightStop).
  function settleHanging() {
    if (!weigh()) return;
    const group = kin.weightBodies();
    const members = [...group].flatMap((b) => mech.bodies[b].parts);
    const starts = partObjects.map((obj) => obj.userData.startMatrix as Matrix4);
    const place = placements();
    const stop = weightStop(mech, parts, hangShapes(), settledStart(), null, neverStops(mech), group);
    const t0 = performance.now();
    const went = kin.weightSettle(HANG_RELEASE, () => stop(place(kin.poses, mech.bodyOf, starts), members) === null);
    if (OPTIONS.includes('debug')) console.log(`hanging parts settled: ${went.steps} steps, ${went.drop.toFixed(2)} LDU, ${Math.round(performance.now() - t0)} ms`);
  }

  // Where a part is by its body.
  const placeByBody = (part: number) => standing.get(part) ?? kin.poses[mech.bodyOf[part]].clone().multiply(partObjects[part].userData.startMatrix);

  // Moves every part and joint axis to where the kinematics says its body is.
  function showPoses() {
    // A hose whose ends have moved against each other, bent between them; its pieces are left out below.
    hoses.show(
      placeByBody,
      (piece, place) => {
        const obj = partObjects[piece];
        obj.matrix.copy(place);
        obj.matrix.decompose(obj.position, obj.quaternion, obj.scale);
      },
      (shape, place, frames, hose) => {
        let bent = bentShapes.get(shape);
        if (!bent) {
          bentShapes.set(shape, (bent = new BentShape(shapeObjects[shape], loadedShapeMatrices[shape], hose.line)));
          ldrawSpace.add(bent.object);
        }
        if (frames) bent.bend(frames);
        bent.place(place);
      },
    );
    // A bent shape's copy is drawn, and the shape itself, which follows its body, is not.
    bentShapes.forEach((bent, shape) => {
      bent.object.visible = hoses.bentShapes.has(shape);
      shapeObjects[shape].visible = !bent.object.visible;
    });
    for (const obj of [...partObjects, ...shapeObjects, ...axes.children, ...contacts.children]) {
      if (hoses.bent.has(obj.userData.partIndex)) continue;
      const near = obj.userData.nearPart;
      const body =
        obj.userData.partIndex !== undefined ? mech.bodyOf[obj.userData.partIndex] : near !== undefined ? (near >= 0 ? mech.bodyOf[near] : 0) : obj.userData.body;
      const stands = obj.userData.partIndex !== undefined ? standing.get(obj.userData.partIndex) : undefined;
      if (stands) obj.matrix.copy(stands);
      else obj.matrix.multiplyMatrices(kin.poses[body], obj.userData.startMatrix);
      obj.matrix.decompose(obj.position, obj.quaternion, obj.scale);
    }
    // A chain's or track's links go round it as far as it has moved, carried by what its first
    // wheel turns in, or stand still together (see linksOf).
    mech.loops.forEach((loop, l) => {
      const place = placeLinks[l];
      if (!place) return;
      const placements = place.at(kin.loopTravel(l));
      // And what rides on a link goes with it.
      for (const rider of onLinks) {
        if (rider.loop !== l) continue;
        const obj = partObjects[rider.part];
        obj.matrix.multiplyMatrices(kin.poses[place.body], placements[rider.k]).multiply(rider.place);
        obj.matrix.decompose(obj.position, obj.quaternion, obj.scale);
      }
      loop.links.forEach((part, k) => {
        const obj = partObjects[part];
        obj.matrix.multiplyMatrices(kin.poses[place.body], placements[k]);
        obj.matrix.decompose(obj.position, obj.quaternion, obj.scale);
      });
    });
    showStrings();
    showBands();
    trackFocus();
    updateReadout(mech, kin);
  }

  // A string runs where its hook now hangs, so it's drawn afresh each time, as a thin tube along
  // its layout (see stringLayout), rather than as the pieces LDCad drew it with for where the
  // hook hung in the model file, which are hidden.
  const strings: Mesh[] = [];
  function showStrings() {
    mech.strings.forEach((s, i) => {
      if (!strings[i]) {
        const drawn = shapeObjects.filter((_, k) => (s.pieces ?? [s.path]).includes(drawnShapes[k].path!));
        drawn.forEach((obj) => (obj.visible = false));
        let material: Material = new MeshStandardMaterial({ color: 0x333333 });
        drawn[0]?.traverse((child) => {
          if ((child as Mesh).isMesh) material = (child as Mesh).material as Material;
        });
        strings[i] = new Mesh(undefined, material);
        ldrawSpace.add(strings[i]);
      }
      const { points, straight } = kin.stringDrawn(i);
      drawnWell(`string ${i}`, straight ? null : 'no straight run between two pulleys', partOn(s.start?.body));
      const path = new CurvePath<Vector3>();
      for (let k = 1; k < points.length; k++) path.add(new LineCurve3(points[k - 1], points[k]));
      strings[i].geometry.dispose();
      strings[i].geometry = new TubeGeometry(path, 2 * points.length, STRING_RADIUS, 6, false);
    });
  }

  // Each part where it now is, as the frame sees it: in the model's own coordinates, as the
  // model file's settings are (where the 956 Auto Chassis's input shaft slides), however far the
  // model has moved since it loaded.
  function partsNow(): PlacedPart[] {
    const back = kin.poses[0].clone().invert();
    return parts.map((p, i) => ({ ...p, matrix: back.clone().multiply(kin.poses[mech.bodyOf[i]]).multiply(p.matrix) }));
  }

  // The point the camera follows while a part is kept turning (see frameMiddleNow), on the body the
  // model stands on (LDraw coordinates, as built for that body), and where it is now (in the world,
  // or in LDraw coordinates if not `world`).
  let followedMiddle = new Vector3();
  const followedBody = () => kin.standingBody(0);
  const followedNow = (world: boolean) => {
    const at = followedMiddle.clone().applyMatrix4(kin.poses[followedBody()]);
    return world ? ldrawSpace.localToWorld(at) : at;
  };

  // Works the mechanism out afresh from where everything now is, as the frame sees it (parts
  // placed as given, see partsNow), then stands it back where the frame is: so what was worked
  // out as the model stood when it loaded still holds, however far it has moved since (which way
  // a part turns as seen from the camera, where the frame's middle is for the camera to follow).
  // Shifting the 956 Auto Chassis's gear lever once it had driven off threw its input shaft back
  // to where the model file has it, and left the camera behind.
  function readWhereItIs(now: PlacedPart[], shifted = new Set<number>(), geared: [number, Set<number>][] = []) {
    // Drawn where everything now is, which is what the parts' places are taken from below: a first step that
    // slides in one go is not drawn, and the 8837's knob, pulled up, stayed drawn down, then went 16 LDU too low.
    showPoses();
    const [was, turns, places] = [mech, kin.jointAngles.map((a, j) => a + (before[j] ?? 0)), kin.poses.map((pose) => kin.poses[0].clone().invert().multiply(pose))];
    const frame = kin.poses[0].clone();
    // As the frame sees it, or where the frame has tipped since it settled, as it stands on the floor (see readFrom).
    const { moved, stands } = readFrom(frame, kin.settlingOf(0), kin.groundY !== null);
    const back = (stands ? moved : frame).clone().invert();
    // The point the camera follows (see followedNow), where it is before the reading: a body the
    // model stands on that isn't the frame is read afresh where it now is, as every body is, so the
    // point is found again on it after (the frame's own point carries over as it is, but where the frame is read tipped).
    const followed = stands || followedBody() !== 0 ? followedNow(false) : null;
    if (stands) {
      now = now.map((p) => ({ ...p, matrix: stands.clone().multiply(p.matrix) }));
      for (const place of places) place.premultiply(stands);
      asRead.premultiply(stands);
    }
    movePaths(paths, parts, mech.bodyOf, kin.poses.map((pose) => back.clone().multiply(pose)));
    // (A bent hose's pieces as their bodies have them, not as they are drawn.)
    for (const piece of hoses.bent) partObjects[piece].matrix.copy(placeByBody(piece));
    for (const obj of [...partObjects, ...shapeObjects]) obj.matrix.premultiply(back);
    const partsBefore = parts;
    if (collisions) collisions.keepNearAsLoaded = true;
    lasting = lastingNow();
    read(now, undefined, shifted, geared);
    before = turnedBefore(mech, was, turns, (body) => places[body]);
    if (stoodAt) stoodAt = stoodOver(stoodAt, partsBefore, mech, parts, before);
    kin.carry(moved);
    collisions?.passWhereItOverlaps(partMatrices());
    if (followed && (stands || followedBody() !== 0)) followedMiddle = followed.applyMatrix4(kin.poses[followedBody()].clone().invert());
    showPoses();
  }

  // A rubber band (a loop with no links of its own) stretches between what it's hooked round,
  // so it's drawn afresh each time, as a thin closed tube round where its circles are now (see
  // Loop.carriers), rather than as the pieces LDCad drew it with for where they were in the model
  // file, which are hidden. A band whose circles don't lie in one plane keeps its pieces.
  const bands: Mesh[] = [];
  const partOn = (body: number | undefined) => (body === undefined || !mech.bodyOf.includes(body) ? null : mech.bodyOf.indexOf(body));
  function showBands() {
    mech.loops.forEach((loop, i) => {
      if (loop.links.length) return;
      const points = loop.path.points.map((p, k) => {
        const pose = kin.poses[loop.carriers[k]];
        return { ...p, center: p.center.clone().applyMatrix4(pose), axis: p.axis.clone().transformDirection(pose) };
      });
      let path: LoopPath;
      try {
        path = new LoopPath(points);
      } catch (err) {
        drawnWell(`rubber band ${i}`, (err as Error).message, partOn(loop.carriers[0]));
        return;
      }
      drawnWell(`rubber band ${i}`, null, null);
      if (!bands[i]) {
        const drawn = shapeObjects.filter((_, k) => drawnShapes[k].path === loop.path);
        drawn.forEach((obj) => (obj.visible = false));
        let material: Material = new MeshStandardMaterial({ color: 0x333333 });
        drawn[0]?.traverse((child) => {
          if ((child as Mesh).isMesh) material = (child as Mesh).material as Material;
        });
        bands[i] = new Mesh(undefined, material);
        ldrawSpace.add(bands[i]);
      }
      const n = Math.max(24, Math.ceil(path.length / 2));
      const round = Array.from({ length: n }, (_, k) => new Vector3().setFromMatrixPosition(path.frameAt((k * path.length) / n)));
      bands[i].geometry.dispose();
      bands[i].geometry = new TubeGeometry(new CatmullRomCurve3(round, true), n, BAND_RADIUS, 6, true);
    });
  }

  // Whether a paddle has clicked a pin wheel on since the model was loaded or Reset: from then on the
  // wheel's pins stand in each other's places (see Collisions.watchAgain).
  let clicked = false;
  const watchWheels = () => {
    const bodies = new Set((mech.pinWheels ?? []).flatMap((w) => [w.wheel, ...w.lobeBodies]));
    collisions?.watchAgain(new Set(mech.bodyOf.flatMap((body, part) => (bodies.has(body) ? [part] : []))), partMatrices());
  };

  // The model posed as it stood when it was read as `was`, which may have had other bodies (pins freed or
  // locked since): each body as the one its parts were in then stood, each joint with the turns it had made.
  // `posedAs`: see readAsBuilt.
  function poseAsBefore(was: Mechanism, poses: Matrix4[], jointAngles: number[], posedAs = new Map<number, number>()) {
    kin.poseAsRead(was, poses, jointAngles, posedAs);
    // The reading took the parts as built: the 42083's paddle stopped for good after its first gear.
    if (clicked) watchWheels();
    collisions?.passWhereItOverlaps(partMatrices());
    // The air holds each cylinder where it now stands. read() set the air with the parts as built, so with the
    // 8464's boom raised it held the boom's cylinders at their length as built, and no turn went anywhere.
    airPlay?.again();
    airPlay?.set(kin);
  }

  // Works the mechanism out afresh from the parts as they were built (as it was last worked
  // out), with only the moves a shift makes (for each part it moves, a move as the frame sees it,
  // see partsNow), then poses it as the one it replaces: so everything else stays where it now
  // is, and is read as it was built. Read where it now was, the 956 Auto Chassis's steering
  // column, steered, came apart at its universal joints, whose crosses turn with one shaft only.
  // `posedAs`: parts whose bodies are posed as another body was, by that body (see afterSlide).
  function readAsBuilt(moves: Map<number, Matrix4>, posedAs = new Map<number, number>()) {
    const asBuilt = moveAsBuilt();
    const placed = placedAfter(moves, asBuilt);
    partObjects.forEach((obj, i) => {
      obj.matrix.copy(obj.userData.startMatrix);
      if (moves.has(i)) obj.matrix.premultiply(asBuilt(i, moves.get(i)!));
    });
    for (const obj of shapeObjects) obj.matrix.copy(obj.userData.startMatrix);
    const [was, wasKin, wasBefore] = [mech, kin, before];
    read(placed, undefined, new Set(moves.keys()));
    before = turnedBefore(mech, was, was.joints.map((_, j) => wasBefore[j] ?? 0));
    poseAsBefore(was, wasKin.poses, wasKin.jointAngles, posedAs);
    showPoses();
  }

  // A move as the frame sees it, made to a part as it was built: the same move, as the part's body sees it.
  function moveAsBuilt() {
    const back = kin.poses[0].clone().invert();
    return (i: number, by: Matrix4) => {
      const body = back.clone().multiply(kin.poses[mech.bodyOf[i]]);
      return body.clone().invert().multiply(by).multiply(body);
    };
  }
  // The parts as readAsBuilt reads them after those moves.
  function placedAfter(moves: Map<number, Matrix4>, asBuilt = moveAsBuilt()): PlacedPart[] {
    return parts.map((p, i) => (moves.has(i) ? { ...p, matrix: asBuilt(i, moves.get(i)!).multiply(p.matrix) } : p));
  }

  // Slides a part (a driving ring) to one of its click-in positions, then works the mechanism
  // out afresh (see readAsBuilt).
  function shift(part: number, position: number) {
    const slider = sliderOf(part)!;
    const now = partsNow();
    const moved = sliderMovedTo(now, table, slider, position);
    const by = moved.clone().multiply(now[slider.part].matrix.clone().invert());
    readAsBuilt(new Map((slider.riders ?? [slider.part]).map((i) => [i, by])));
  }

  // The slider a part slides with: it's the slider, or rides on one (a gear lever on the shaft
  // it slides).
  const sliderOf = (part: number) => sliders.find((sl) => sl.part === part || sl.riders?.includes(part));

  // Clicks a gear lever into one of its gate positions, sliding the driving rings it moves with
  // it, then works the mechanism out afresh (see readAsBuilt).
  function shiftStick(part: number, position: number) {
    const stick = sticks.find((st) => mech.bodyOf[st.part] === mech.bodyOf[part])!;
    const now = partsNow();
    const target = stickPositions(now, table, stick)[position];
    const moves = new Map<number, Matrix4>();
    for (const slider of stick.rings) moves.set(slider.part, sliderMovedTo(now, table, slider, target.rings.get(slider.part)!).multiply(now[slider.part].matrix.clone().invert()));
    for (const i of mech.bodies[mech.bodyOf[stick.part]].parts) moves.set(i, target.turn.clone());
    readAsBuilt(moves);
  }

  // Where a gear lever's stick ends in each of its gate positions, and which it's in now, or
  // null if the part isn't a gear lever or fixed to one (its knob).
  function stickOf(part: number) {
    const stick = sticks.find((st) => mech.bodyOf[st.part] === mech.bodyOf[part]);
    if (!stick) return null;
    const now = partsNow();
    const positions = stickPositions(now, table, stick);
    return { ends: positions.map((p) => stickEnd(leverAt(now, stick, p)).applyMatrix4(kin.poses[0])), position: stickPositionNow(now, table, stick, positions) };
  }

  // Works the mechanism out afresh from where everything now is, if gears now mesh that didn't
  // when it was last worked out, or no longer do (the 952 Tractor's harrow, lowered onto its
  // power take-off), or a changeover catch has swung its driving ring's fork nearer another of
  // the ring's click-in positions, sliding the ring there. After a function's first step also if it
  // left a joint open, as the check does (see jointLeftOpen): not after every drag, where each fresh
  // reading would take the last gap for the model's own and the next would come on top of it.
  function meshAfresh(firstStep = false) {
    // A catch's ring slid is read as a shift is, as built (see readAsBuilt); gears that now mesh,
    // or no longer do, only where they now are.
    const moves = shiftMoves(partsNow());
    if (moves.size) readAsBuilt(moves);
    const geared = meshedOtherwise(mech, kin.poses, lastingNow());
    if (geared.length || (firstStep && jointLeftOpen(mech, kin.poses))) readWhereItIs(partsNow(), new Set(moves.keys()), geared);
  }

  // A model's own slide in the coordinates of its file, where the parts were read tipped (see asRead).
  function asBuilt(slider: Slider): Slider {
    if (!slider.origin || !slider.dir) return slider;
    const back = asRead.clone().invert();
    return { ...slider, origin: slider.origin.clone().applyMatrix4(back), dir: slider.dir.clone().transformDirection(back) };
  }

  // The moves of the rings that the catches now hold at another click-in place, with the parts `now` there.
  function shiftMoves(now: PlacedPart[]): Map<number, Matrix4> {
    const moves = new Map<number, Matrix4>();
    for (const [ring, to] of catchShifts(now, table, catches)) {
      const slider = sliderOf(ring)!;
      const by = sliderMovedTo(now, table, slider, to).multiply(now[ring].matrix.clone().invert());
      for (const i of slider.riders ?? [ring]) moves.set(i, by);
    }
    return moves;
  }

  // Where a sliding part is and how it slides, or null if it doesn't.
  function slideOf(part: number) {
    const slider = sliderOf(part);
    if (!slider) return null;
    const now = partsNow();
    return {
      at: new Vector3().setFromMatrixPosition(now[slider.part].matrix).applyMatrix4(kin.poses[0]),
      dir: slideDirection(now, table, slider).transformDirection(kin.poses[0]),
      position: sliderPosition(now, table, slider),
      built: sliderPosition(startParts, table, asBuilt(slider)),
      positions: slider.positions,
    };
  }

  const meshMaterial = new MeshBasicMaterial({ color: 0xe0218a, depthTest: false });

  // The options panel, upper right. Each option is kept in the address, so switching model
  // keeps it.
  const cards = document.getElementById('cards')!;
  // The FPS card (the last of the cards, see their order below): the frames drawn each second in its title, open or closed, and
  // inside it the average and the 1% low over the last 10 seconds (see index.html).
  const fpsCard = new GUI({ title: 'FPS:', container: cards });
  fpsCard.domElement.classList.add('fps');
  fpsCard.$children.append(document.getElementById('fps')!);
  fpsCard.close();
  const fpsAverage = document.getElementById('fps-average')!;
  const fpsLow = document.getElementById('fps-low')!;
  showFps = (fps, average, low) => {
    fpsCard.title(`FPS: ${fps}`);
    fpsAverage.textContent = String(average);
    fpsLow.textContent = String(low);
  };
  const gui = new GUI({ title: 'Options', container: cards });
  gui.close();
  // For a set's model, the Mechanisms card, the first of the cards (see mechanisms-panel.ts), filled once the
  // model can be played with (below); open, but closed where the cards go to the bottom.
  // (Only where it has a row to play: with option=paneltest, any it could play, for the panel's test.)
  const cardRows = mechanisms ? playable(mechanisms, OPTIONS.includes('paneltest')) : [];
  const rowsAt = cardRows.length ? new RowsAt(cardRows) : undefined;
  const mechanismsCard = cardRows.length ? new GUI({ title: 'Mechanisms', container: cards }) : null;
  mechanismsCard?.domElement.classList.add('mechanisms-card');
  let showMechanisms = (_reset?: boolean) => {}; // `reset`: a row that waits to start is let go (see mechanismsPanel)
  let cardMoved = () => {}; // notes what a row of several controls has moved (see playInTurn)
  let playing: InTurn | null = null; // the row of several controls playing, if one is
  let undoCardSettings = () => {}; // puts back what the Mechanisms card set (see cardSet), at Reset
  let resetModel = (_stay = false) => {}; // the model back as loaded, the camera where it is (see reset)
  // Under it, the Stats card: the model's counts and the readout (see index.html). Both cards
  // start closed.
  const statsCard = new GUI({ title: 'Stats', container: cards });
  statsCard.domElement.classList.add('stats'); // as wide as what's in it while it's open (see index.html)
  // The cards' order, top to bottom (Erik, 2026-12-10): Mechanisms, Options, Stats, FPS; and a
  // minifig's Views card after FPS (the orchestrator's ruling of 2026-12-10), a train's under
  // Mechanisms (below).
  if (mechanismsCard) cards.prepend(mechanismsCard.domElement);
  cards.append(fpsCard.domElement);
  statsCard.$children.append(document.getElementById('stats')!);
  statsCard.close();
  statsCard.onOpenClose((card) => {
    showReadoutFade();
    showReadout(!card._closed);
  });
  // After FPS (a train's: see below), the Views card, where a model has a minifig or a train: the camera at a minifig's
  // eyes, or at the front of a train, or the viewer's own (Default). See views.ts.
  const views = new Views(mech, partObjects, await Promise.all(startParts.map((p) => partTitle(p.name))), camera, controls);
  const viewsCard = new GUI({ title: 'Views', container: cards });
  viewsCard.$children.append(document.getElementById('views')!);
  viewsCard.hide(); // shown with the model, in its first view (below)
  // For a train on its track, the Views card right under the Mechanisms card, or first where it
  // has none (Erik, 2026-12-11): Mechanisms, Views, Options, Stats, FPS.
  if (trainOnTrack(mech)) {
    if (mechanismsCard) mechanismsCard.domElement.after(viewsCard.domElement);
    else cards.prepend(viewsCard.domElement);
  }
  views.onChange = (name) => {
    if (name) params.set('view', viewKey(name));
    else params.delete('view');
    history.replaceState(null, '', address());
    // In a train's view, the keys that drive it (see the keydown handler below), said for a while.
    if (/^Train\b/.test(name)) {
      const keys = '↑ go · ↓ stop, or back · Space: the switch ahead · Esc: leave the view';
      summary.textContent = keys;
      setTimeout(() => summary.textContent === keys && (summary.textContent = ''), 6000);
    }
  };
  // Where the cards at the upper right would cover the card at the upper left (on a phone),
  // they go to the bottom, side by side (see #cards.bottom in index.html). Options tells: it's
  // as wide as a closed card, where Stats, open, can be wider.
  const panel = document.getElementById('panel')!;
  const placeCards = () => {
    cards.classList.remove('bottom');
    const covers = gui.domElement.getBoundingClientRect().left < panel.getBoundingClientRect().right + 8;
    cards.classList.toggle('bottom', covers);
  };
  placeCards();
  // (At the bottom, an equal share each of the cards shown: a hidden Views card takes none.)
  const countCards = () => cards.style.setProperty('--cards', String([...cards.children].filter((card) => (card as HTMLElement).style.display !== 'none').length));
  countCards();
  if (cards.classList.contains('bottom')) mechanismsCard?.close();
  window.addEventListener('resize', placeCards);
  new ResizeObserver(placeCards).observe(panel);
  const settings = {
    bodyColours: appearance.showBodyColours,
    axes: axes.visible,
    contacts: contacts.visible,
    focus: focusOn,
    warnings: appearance.drawWarnings,
    hints: appearance.hints,
    playHints: appearance.playHints,
    springs: !OPTIONS.includes('nosprings'),
    weight: OPTIONS.includes('weight'),
    scrub,
    lifted,
  };
  const keepOption = (name: string, on: boolean) => {
    const options = new Set(OPTIONS.filter((o) => o));
    if (on) options.add(name);
    else options.delete(name);
    OPTIONS.splice(0, OPTIONS.length, ...options);
    if (options.size) params.set('option', [...options].join(','));
    else params.delete('option');
    history.replaceState(null, '', address());
  };
  gui.add(settings, 'bodyColours').name('Body colours').onChange((on: boolean) => {
    appearance.showBodyColours = on;
    appearance.update();
    keepOption('bodycolours', on);
  });
  gui.add(settings, 'axes').name('Joint axes').onChange((on: boolean) => {
    axes.visible = on;
    keepOption('axes', on);
  });
  gui.add(settings, 'contacts').name('Gear contacts').onChange((on: boolean) => {
    contacts.visible = on;
    keepOption('contacts', on);
  });
  gui.add(settings, 'focus').name('Drivetrain focus').onChange((on: boolean) => {
    focusOn = on;
    if (!on) clearFocus();
    keepOption('focus', on);
  });
  gui.add(settings, 'warnings').name('Warnings').onChange((on: boolean) => {
    appearance.drawWarnings = on;
    badgeRenderer.domElement.hidden = !on;
    appearance.update();
    showMechanisms();
    keepOption('warnings', on);
  });
  gui.add(settings, 'hints').name('Tech Hints').onChange((on: boolean) => {
    appearance.hints = on;
    appearance.update();
    showMechanisms();
    keepOption('hints', on);
  });
  gui.add(settings, 'playHints').name('Play Hints').onChange((on: boolean) => {
    appearance.playHints = on;
    keepOption(PLAY_HINTS_OPTION, on !== PLAY_HINTS);
  });
  gui.add(settings, 'springs').name('Springs').onChange((on: boolean) => keepOption('nosprings', !on));
  // Only where something hangs. Turned on by a row of the card (see prepareRow), it is not kept in the address.
  let rowWeighs = false;
  const weightControl = hangingParts.length ? gui.add(settings, 'weight').name('Weight').onChange((on: boolean) => rowWeighs || keepOption('weight', on)) : null;

  // Frozen parts get a cyan outline, and "Unfreeze all" (in the options panel,
  // added below) shows while any are frozen.
  let unfreezeButton: Controller | undefined;
  let showMotor = () => {}; // shows the motor's buttons, once they're made (below)
  let setScrub = (_percent: number) => {}; // sets how far tyres may scrub, once the Options panel is made (below)
  let keepTurn = (_part: number, _angle: number) => {}; // keeps a part's turn (radians, counter-clockwise) in the address, once that's set up (below)
  function showFrozen() {
    appearance.frozenBodies = new Set(kin.frozenBodies());
    appearance.update();
    unfreezeButton?.show(appearance.frozenBodies.size > 0);
    updateReadout(mech, kin);
  }

  const setup: InteractionSetup = {
    renderer,
    camera,
    controls,
    ldrawSpace,
    model,
    partNames: startParts.map((p) => p.name),
    places: partMatrices,
    mech,
    kin,
    appearance,
    partTitle,
    rowsAt,
    onMoved: () => {
      showPoses();
      cardMoved();
    },
    onFreezeChanged: showFrozen,
    onMotorChanged: () => showMotor(),
    inView: () => views.inView(),
    rowPlayed: () => playingRow?.n ?? null,
    onHandMotor: () => handRpm(),
    onTurned: (part, angle) => {
      const sense = interaction.turnSense(part, startCamera.position);
      if (sense !== null) keepTurn(part, angle * sense);
    },
    onDragEnded: (firstStep, stays) => {
      // The air's drive read afresh where the drag left the levers (see AirPlay.again): a drive the
      // page's frames began during the drag, under its holds, stopped where it stood.
      airPlay?.again();
      nextSlide.during(() => {
        meshAfresh(firstStep);
        if (slid.size) afterSlide(stays);
      });
    },
    onClicked: () => {
      clicked = true;
      showPoses();
      watchWheels();
    },
    // Asked after each step of a part kept turning, with the parts placed as partsNow places them.
    shiftDue: () => {
      const back = kin.poses[0].clone().invert();
      return catchShiftDue(parts, (i) => back.clone().multiply(kin.poses[mech.bodyOf[i]]).multiply(parts[i].matrix), table, catches);
    },
    shiftReads,
    onMotionStarted: () => {
      airThrew = false;
      startFocus();
      softStart = SOFT_FRAMES;
    },
    // A motion the tyres' scrub rules out (a car that can't roll with its steering turned so
    // far) has the Tyre scrub option raised to what it needs and SCRUB_MARGIN over, whole
    // percent, as long as that's within MAX_SCRUB.
    allowScrub: (needed) => {
      const raised = Math.min(MAX_SCRUB, Math.ceil(needed * 100 + SCRUB_MARGIN));
      if (raised < needed * 100 || raised <= scrub) return null;
      setScrub(raised);
      return raised;
    },
    scrubLimit: MAX_SCRUB,
    airDriving: () => !!airPlay?.driving(),
    blockedBy: () => {
      const start = partObjects.map((obj) => obj.userData.startMatrix);
      const now = placeMoved(kin.poses, mech.bodyOf, start);
      const pair = collisions!.check(now, kin.movedBy);
      // Whether something is met is asked first, and an end of travel only then, but the ground is a part met too,
      // for the solver as in the check: what only hangs gives way there (see mayStand). It was told of parts alone,
      // and the 8859's hitch lever stopped at -0.08 radian where a hanging part of it touched the ground.
      const limit = pair ? null : kin.atLimit();
      // (On a train layout, the ground is the table under the track.)
      const met = pair ?? (limit || kin.groundY === null ? null : collisions!.belowGround(now, mech.track ? () => collisions!.table(start) : (i) => kin.groundOf(mech.bodyOf[i]), settledStart()));
      kin.met = () => met;
      // And a contact a turn only brushes is let by (see Kinematics.brushesPast).
      kin.grazes ??= {
        ...collisions!.grazes(() => placeMoved(kin.poses, mech.bodyOf, partObjects.map((obj) => obj.userData.startMatrix)), () => kin.movedBy),
        stands: () => setup.blockedBy() === null,
      };
      return met ?? limit;
    },
    slideOf,
    stickOf,
    feel: FEEL,
    startHintHelper: () => new Worker(new URL('./hintWorker.ts', import.meta.url), { type: 'module' }),
    steeringGiven: () => steeringGiven,
    builtAt: (part) => new Vector3().setFromMatrixPosition(partObjects[part].userData.startMatrix),
    springs: () => settings.springs,
    weight: weightAllowed,
    clicks: (part: number) => !!sliderOf(part) || sticks.some((st) => mech.bodyOf[st.part] === mech.bodyOf[part]),
    shiftStick,
    shift,
    pinsToFree,
    againstWorm,
    pinsToShift,
    freePins: (pins: number[], forMotor = false) => freePins(pins, forMotor ? rowPlaying() : -1),
    freeClutches,
    readAhead: (clutches) => void (slipReading = readAhead(clutches).key),
    readingAhead: () => aside.has(slipReading),
    slideOnAxle,
    slidOut: () => afterSlide(),
    unslideOnAxle,
  };
  summary.textContent = 'Setting up… Look round it meanwhile: it can be played with once this goes';
  await shown();
  read(startParts, mech);
  // Which way each part's joint turns as built, for the card's first steps: from this first reading, or where the address
  // frees pins or slides parts, from one without them, made when first asked.
  const hungAsRead = FREE.length || SLIDE.length ? null : hungOn(mech, kin);
  const wayAsBuilt = waysAsBuilt(startParts, () => {
    if (hungAsRead) return hungAsRead;
    const built = inferMechanism(startParts.map((p) => ({ ...p })), table, roles, paths.map((path) => ({ ...path, points: path.points.map(copyPoint) })), new Set(), false, keptFor(new Set()), new Set(), touching);
    return hungOn(built, new Kinematics(built));
  });
  const placed = [...new Set(startParts.map((p) => libraryName(p.name, table)))];
  // A part the file brings under its own name, read as the library's, keeps its title under both.
  titles = titles.then((t) => {
    for (const p of startParts) t[libraryName(p.name, table)] ??= t[p.name];
    return t;
  });
  // A linear actuator's input (47157) is listed for the motor it also comes on, whose output it
  // holds still; on an actuator it turns.
  const inputs = new Set(mech.screws.flatMap((screw) => mech.bodies[screw.input].parts.map((i) => libraryName(startParts[i].name, table))));
  const stuck = placed.filter((name) => name in notMovingYet && !inputs.has(name));
  showWarnings(startParts.map((p) => p.name), mech.loose, unconnected(startParts, table, roles), stuck, missingFiles, packed?.unprinted ?? [], (mech.airCylinders ?? []).filter((a) => a.past));
  // The camera as it was always first pointed, unless the user has moved it while the model was
  // being read (see aimAtShown); the grid on the ground either way. Unmoved within a millionth of an
  // LDU: the camera's controls work its place out afresh each frame, which changes its last digits
  // (2.3e-13 LDU on the 42039, in 169 places of 200 tried), so an exact test always found it moved
  // and the camera kept the framing the model was first shown with, whatever had moved since.
  const unmoved = (a: Vector3, b: Vector3) => a.distanceTo(b) < 1e-6;
  const untouched = unmoved(camera.position, shownCamera.position) && unmoved(controls.target, shownCamera.target);
  scene.remove(firstGrid);
  const grid = frameCamera(model, kin.groundY, untouched);
  if (untouched) aimAtShown();
  // Where the camera starts, for Reset (the camera follows the model while a part turns).
  const startCamera = { position: camera.position.clone(), target: controls.target.clone() };
  // The view the address asks for (?view=), where the model has it.
  const startView = views.names.find((name) => viewKey(name) === VIEW);
  if (startView) views.choose(startView);
  viewsCard.show(views.names.length > 0);
  countCards();
  // A train set's switches: which way each is set, and a click flips it.
  const marks = switchMarks(mech);
  ldrawSpace.add(marks);
  Track.onSwitched = (part) => showSwitch(mech, marks, part);
  setup.flipSwitch = (part) => {
    const said = flipSwitch(mech, marks, part);
    if (said && summary.textContent?.startsWith('The train stopped at a stop track')) summary.textContent = '';
    return said;
  };
  // A click on a magnet between two cars lets it go, or couples it to one near enough (see
  // src/couplings.ts): the mechanism with its couplings so, posed as the train now stands, with the
  // same parts frozen. Everything stays where it is, but for the magnets' holders, which swing to
  // face each other as the two couple.
  const coupleHint = { uncouple: 'click to uncouple', couple: 'click to couple', nothing: 'uncoupled' };
  setup.magnetHint = (part) => {
    const click = couplings.click(mech, parts, kin.poses, part);
    return click && coupleHint[click.does];
  };
  const doToMagnets = (click: Exclude<Click, { does: 'nothing' }>) => {
    const frozen = kin.frozenBodies().map((body) => mech.bodies[body].parts[0]);
    if (click.does === 'uncouple') couplings.open(click.a, click.b);
    else couplings.close(mech, parts, kin.poses, click.a, click.b, click.meeting);
    readAsBuilt(new Map());
    for (const p of frozen) if (!kin.isFrozen(mech.bodyOf[p])) kin.toggleFreeze(mech.bodyOf[p]);
    if (click.does === 'couple') {
      kin.poseAs(kin.poses.map((p, i) => (click.meeting.swings.find((s) => s.body === i)?.turn.clone() ?? new Matrix4()).multiply(p)), [...kin.jointAngles]);
      kin.drawTogether();
      showPoses();
    }
    interaction.motionsChanged();
    showFrozen();
  };
  const carsNow = (part: number) => {
    const n = couplings.carsWith(mech, parts, part);
    return `${n} car${n === 1 ? '' : 's'}`;
  };
  setup.clickMagnet = (part) => {
    const click = couplings.click(mech, parts, kin.poses, part);
    if (!click) return null;
    if (click.does === 'nothing') return 'No other magnet is near enough to couple: bring the cars together, and they couple by themselves';
    doToMagnets(click);
    return click.does === 'uncouple' ? `Uncoupled: ${carsNow(click.a)} and ${carsNow(click.b)} · click again to couple` : `Coupled: ${carsNow(click.a)} · click again to uncouple`;
  };
  // Two free magnets that have come together as the train went couple by themselves, as real ones do.
  if (couplings.magnets.length > 1) setup.coupleWhatMet = () => {
    const met = couplings.meets(mech, parts, kin.poses);
    if (!met) return null;
    doToMagnets({ does: 'couple', ...met });
    return `Coupled: ${carsNow(met.a)}`;
  };
  // Their blades drawn the way each is set, once the other forms are loaded.
  // (Their parts fetched say so on the summary line, cleared once they're in.)
  // Each monorail motor's extent in its own coordinates, made when first wanted: whether a stop/go
  // piece's lever lies under it (see Track.stopReached).
  const motorExtents = new Map<number, Box3>();
  if (loadPart && mech.track?.switches.length)
    switchForms(mech, startParts, partObjects, loadPart)
      .catch((err) => console.warn('switch forms', err))
      .finally(() => summary.textContent?.startsWith('Fetching parts') && (summary.textContent = ''));
  const interaction = setUpInteraction(setup);
  // Driving from a train's view (gap 7 of decision 451): in a view a click looks round, so the keys
  // drive. Up starts the train the way the view looks; Down stops it, or, stopped, starts it back
  // (the view turns round with it, see views.ts); Space throws the switch the train comes to next.
  // Not while a box is being typed in or the model menu is open.
  const say = (text: string) => {
    summary.textContent = text;
    setTimeout(() => summary.textContent === text && (summary.textContent = ''), 3000);
  };
  setup.say = say;
  window.addEventListener('keydown', (e) => {
    if (!['ArrowUp', 'ArrowDown', ' '].includes(e.key) || (e.target as Element).closest?.('input, select, textarea, #model')) return;
    const train = views.driving();
    if (!train) return;
    e.preventDefault();
    if (e.key === ' ') {
      const part = train.switchAhead();
      say(part === null ? 'No switch ahead of the train' : (setup.flipSwitch?.(part) ?? 'No switch ahead of the train'));
      return;
    }
    // A train paused at a stop track (see Track.stopReached) goes on with Up, as Play starts it.
    if (interaction.motorRunning() && interaction.motorPaused()) {
      if (e.key === 'ArrowUp') {
        interaction.pauseMotor(false);
        say('The train goes on · ↓ to stop');
      } else {
        interaction.stopMotor();
        say('The train stopped');
      }
      return;
    }
    const running = interaction.motorRunning();
    if (running) {
      if (e.key === 'ArrowDown') {
        interaction.stopMotor();
        say('The train stopped');
      }
      return;
    }
    // The leading wheel kept going so that the train goes the way wanted, seen from a point beside
    // and behind it. Turned, a wheel turning about `axis` carries its middle along axis × up, and it
    // turns counter-clockwise as seen from that side of its axle where that goes the way wanted;
    // kept moving as a push instead (see startPush in interaction.ts), it goes away from the point,
    // so the point is behind it too. Each kind reads only its own part of the point's place.
    const way = e.key === 'ArrowUp' ? 1 : -1;
    const side = Math.sign(train.axis.clone().cross(new Vector3(0, 1, 0)).dot(train.ahead)) * way || 1;
    const from = train.middle.clone().addScaledVector(train.axis, 100 * side).addScaledVector(train.ahead, -100 * way);
    const why = interaction.startMotor(train.part, from, false);
    say(why ?? (way > 0 ? 'The train goes ahead · ↓ to stop' : 'The train goes back · ↓ to stop'));
  });
  // Said plainly, for a moment, now that it can be played with (see PLAY_SOON).
  summary.textContent = PLAY_NOW;
  setTimeout(() => summary.textContent === PLAY_NOW && (summary.textContent = ''), 3000);
  // The viewer as scripts and the Mechanisms card's first steps (src/first-steps.ts) work it; on
  // the page as window.kinebrick with option=debug.
  const viewerApi = { turnedHome: new Set<number>(), hoses, errors: pageErrors.list, get mech() { return mech; }, get kin() { return kin; }, get parts() { return startParts; }, instancing: () => instancing?.counts() ?? null, syncDrawing: () => instancing?.sync(outlines.outlined()), matrices: partMatrices, drawn: () => partObjects.map((obj) => obj.matrix.clone()), noChild: () => partObjects.flatMap((obj, i) => (obj.userData.noChild ? [{ part: i, name: obj.name, why: obj.userData.noChild }] : [])), setup, interaction, collisions: () => collisions, catchOf: (ring: number) => catches.find((c) => c.ring.part === ring || (c.ring.riders ?? []).includes(ring))?.part ?? null, catchShiftsNow: () => [...catchShifts(partsNow(), table, catches)], catchesOff: () => catchesOff(partsNow(), startParts, table, catches), pushStep, pointDirections, pushDirections, get airPlay() { return airPlay; }, turnsBefore: (joint: number) => before[joint] ?? 0, wayAsBuilt, placeToward: (ring: number, target: number) => { const slider = sliders.find((x) => x.part === ring); return slider ? positionToward(partsNow(), table, slider, target) : null; }, freeDrivePins: () => freeDrivePins(), firstSteps, cardTurn: () => playing?.account() ?? null, shiftWaits: () => ({ waited: shiftWaited, waiting: shiftWait ? performance.now() - shiftWait.since : 0 }), views };
  if (OPTIONS.includes('debug')) (window as unknown as { kinebrick: unknown }).kinebrick = viewerApi;
  // The speed of a part kept moving (Ctrl-click), in whole rpm, kept in the address too. It is
  // on the title card: a box to type it in, and a button either side that changes it by 10,
  // never below 1 or above MAX_RPM.
  // A row of the Mechanisms card has a speed of its own (see PanelRow.rpm), which the box shows from its
  // Play on (`rowRpm`), until the person sets one: that one is theirs, and every row's and part's from
  // then on (`rpmChosen`; an address's rpm is one, but for the one a set's own opening has).
  const rpmBox = document.getElementById('rpm') as HTMLInputElement;
  const defaultRpm = trainOnTrack(mech) ? TRAIN_RPM : DEFAULT_RPM;
  const openingRpm = RPM ?? defaultRpm;
  let rpm = openingRpm;
  let rpmChosen = params.has('rpm') && new URLSearchParams(OPENINGS[MODEL]).get('rpm') !== params.get('rpm');
  const showRpm = (value: number) => {
    rpm = value;
    rpmBox.value = String(rpm);
    interaction.setMotorRpm(rpm);
  };
  showRpm(rpm);
  const rowRpm = (part: number, way: number | undefined, value: number | undefined) => {
    if (rpmChosen) return;
    // A part that is pushed along (see startPush in interaction.ts) goes at the usual speed.
    const turned = way !== undefined || kin.turnsLikeAKnob(bodyAt(motorRunPart(mech, part)));
    showRpm((turned ? value : undefined) ?? defaultRpm);
  };
  // A part set turning by hand after a row has the usual speed again.
  handRpm = () => !rpmChosen && showRpm(openingRpm);
  const setRpm = (value: number) => {
    rpmChosen = true;
    showRpm(Math.min(MAX_RPM, Math.max(1, Math.round(value))));
    if (rpm === defaultRpm) params.delete('rpm');
    else params.set('rpm', String(rpm));
    showMotor(); // and the address
  };
  // A box left empty, or with something that is no number, goes back to the speed it had.
  rpmBox.onchange = () => setRpm(Number(rpmBox.value) || rpm);
  (document.getElementById('slower') as HTMLButtonElement).onclick = () => setRpm(rpm - 10);
  (document.getElementById('faster') as HTMLButtonElement).onclick = () => setRpm(rpm + 10);
  // How far tyres may scrub sideways, in percent, kept in the address if not the model's own.
  // Set with the slider, or raised when a motion needs more than it allows (see allowScrub).
  const scrubControl = gui.add(settings, 'scrub', 0, MAX_SCRUB, 1).name('Tyre scrub (%)').onFinishChange((value: number) => setScrub(value));
  setScrub = (value) => {
    scrub = Math.max(0, Math.round(value));
    settings.scrub = scrub;
    scrubControl.updateDisplay();
    kin.scrub = scrub / 100;
    interaction.motionsChanged();
    if (scrub === modelScrub) params.delete('scrub');
    else params.set('scrub', String(scrub));
    history.replaceState(null, '', address());
  };
  // The model lifted off the ground, or set down on it again (see LIFTED): the solver is made
  // afresh with it so, posed as the model now is, with the same parts frozen. Kept in the address.
  let rowLifts = false; // the control set by a row (see prepareRow), not by hand
  const liftedControl = gui.add(settings, 'lifted').name('Lift off the ground').onChange((on: boolean) => {
    liftedByRow = on && rowLifts;
    lifted = on;
    const was = kin;
    kin = new Kinematics(mech, { lifted, ...FREE_PARTS });
    steeringGiven = null;
    kin.scrub = scrub / 100;
    kin.poseAs(was.poses, was.jointAngles);
    kin.holdByAir(was.airHeldSlides());
    for (const body of was.frozenBodies()) kin.toggleFreeze(body);
    setup.kin = kin;
    interaction.motionsChanged();
    showPoses();
    showFrozen();
    if (on) params.set('lifted', '1');
    else params.delete('lifted');
    history.replaceState(null, '', address());
  });
  // While a part is kept turning, the camera follows the model: it moves by however far the
  // model's middle moved, carried by the body the model stands on (see Kinematics.standingBody: the
  // frame, or the ground body where it has one), so the model stays in view while you still orbit
  // and zoom around it. Not the frame where it stands on a ground body: the frame is then what
  // slews on it (the 8837's superstructure), and its middle circles the turntable's axis, so the
  // camera swung round and the standing undercarriage wandered across the screen. A ground body
  // that drives (the 42100's tracks) is followed as the frame was.
  followedMiddle = ldrawSpace.worldToLocal(new Box3().setFromObject(model).getCenter(new Vector3())); // LDraw coordinates
  const frameMiddleNow = () => followedNow(true);
  // The camera moved by `moved` with the model's middle, and the grid kept under the model, moved in
  // whole grid squares so it looks endless and its lines still slide past.
  const follow = (moved: Vector3) => {
    camera.position.add(moved);
    controls.target.add(moved);
    const { cell, home } = grid.userData;
    grid.position.x = home.x + Math.round((controls.target.x - home.x) / cell) * cell;
    grid.position.z = home.z + Math.round((controls.target.z - home.z) / cell) * cell;
  };
  // A cylinder a lever's place drives that friction pins hold still (the 8464's boom cylinders,
  // fused to the frame by p131 and p143): its pins freed as its drive starts, as the check frees them
  // for a lever function: those the check's record names, else found by trial (see DrivePins).
  const drivePins = new DrivePins(mechanisms?.drivePins);
  const freeDrivePins = () => {
    const build = (more: Set<number>) => inferMechanism(startParts.map((p) => ({ ...p })), table, roles, paths.map((path) => ({ ...path, points: path.points.map(copyPoint) })), more, false, null, slid, touching);
    const stuck = (d: AirDrive) => kin.slideDriveMotion([{ joint: d.joint, way: d.way }]) === null;
    // Looked at again once pins are freed, before the air drives: what is still stuck then is searched for.
    while (airPlay) {
      const air: AirPlay = airPlay;
      const search = (cylinder: number) => pinsForDrive(build, startParts, air.traces, air.places(kin), cylinder, freed, kin.options.lifted);
      const pins = drivePins.toFree(air.set(kin), (cylinder) => air.wayOf(cylinder), stuck, freed, holding, search);
      if (!pins.length) return;
      freePins(pins, interaction.motorRunning() ? rowPlaying() : -1);
    }
  };
  // What the row now playing has moved so far, by part, since a reading of the mechanism makes the
  // bodies afresh: looked at every ROW_LOOK_MS, against where each body was when it started. For the row's
  // name at the pointer (Play Hints), and to light the row's parts (Tech Hints, once a mouse or pen has been
  // on a row). A body counts from ROW_MOVED on, in LDU, or radians for its turn: the 42043's slip clutch
  // shifts 2963 parts by some thousandths, which nobody sees, and turns 86.
  const ROW_LOOK_MS = 250;
  const ROW_MOVED = 0.1;
  let rowHovered = false;
  let playingRow: PanelRow | null = null;
  underWay = () => ({ doing: interaction.dragBusy() ? 'drag' : interaction.motorPart() >= 0 ? 'motor' : 'other', row: playingRow?.n ?? null });
  let watched: { row: PanelRow; kin: Kinematics; from: Matrix4[]; next: number } | null = null;
  const rowMoved = new Map<number, Set<number>>(); // by the row's place in the list
  const watchRow = () => {
    const lights = rowHovered && appearance.hints;
    if (!playingRow || !(lights || appearance.playHints)) return;
    const now = performance.now();
    if (watched?.row !== playingRow || watched.kin !== kin) watched = { row: playingRow, kin, from: kin.poses.map((pose) => pose.clone()), next: now + ROW_LOOK_MS };
    if (now < watched.next) return;
    watched.next = now + ROW_LOOK_MS;
    const moved = wentAlong(kin, bodyAt(playingRow.controls ? interaction.motorPart() : playingRow.control), watched.from, ROW_MOVED);
    if (!moved.size) return;
    const seen = partsOf(mech, moved);
    if (appearance.playHints) rowsAt?.add(playingRow, seen);
    if (!lights) return;
    const parts = rowMoved.get(playingRow.n) ?? rowParts(mech, playingRow);
    for (const part of seen) parts.add(part);
    rowMoved.set(playingRow.n, parts);
  };
  let softStart = 0;
  // Where a step of the air throws, the model is put back, and the air does no more until something else is set moving.
  let airThrew = false;
  const airStep = (air: AirPlay, seconds: number) => {
    try {
      return air.frameOrBack(kin, seconds, () => setup.blockedBy() === null);
    } catch (err) {
      noteThrown(err, { doing: 'air', row: playingRow?.n ?? null });
      airThrew = true;
      throwOn(err, showPoses);
    }
  };
  onFrame = (seconds) => {
    if (airPlay && !interaction.dragBusy()) freeDrivePins();
    // The air's drive: a cylinder a lever's place feeds runs on, a step each frame, until it stops.
    // An air row paused on the Mechanisms card stops the air too, where it is (see startAir).
    const airPaused = interaction.airRow() && interaction.motorPaused();
    if (airPlay && !interaction.dragBusy() && !airPaused && !airThrew && airStep(airPlay, seconds) > 0) {
      interaction.motionsChanged();
      showPoses();
    }
    // The camera to the chosen view (see the Views card), after the parts have moved.
    if (interaction.motorRunning()) {
      const before = frameMiddleNow();
      interaction.runMotor(softStart > 0 ? Math.min(seconds, 1 / 60) : seconds);
      softStart--;
      watchRow();
      // A monorail's motor come to a stop/go piece set to stop is switched off there (its lever
      // under the motor, where the motor is now): paused, still the part chosen, so that Play
      // starts it again once the piece is set to go.
      if (!interaction.motorPaused() && mech.track?.stops.some((t) => t.stop)) {
        const meets = (piece: number, lever: Vector3) => {
          const at = lever.clone().applyMatrix4(kin.poses[0].clone().multiply(startParts[piece].matrix));
          return mech.roles.some((r, i) => {
            if (r !== 'monorail motor') return false;
            let extent = motorExtents.get(i);
            if (!extent) motorExtents.set(i, (extent = extentOf(shapes[i])));
            return underIt(extent, at.clone().applyMatrix4(kin.poses[mech.bodyOf[i]].clone().multiply(startParts[i].matrix).invert()));
          });
        };
        if (mech.track.stopReached(meets) !== null) {
          interaction.pauseMotor(true);
          summary.textContent = 'The train stopped at a stop track: click the track to set it to go, then start the train again';
        }
      }
      follow(frameMiddleNow().sub(before));
    }
    interaction.weighFrame();
    views.update();
  };
  settleHanging();
  showPoses();

  // Back to the model as loaded, shifted back too, with nothing turning, and the camera and
  // grid back where they started.
  const reset = () => {
    views.choose('');
    resetModel();
    showMechanisms(true);
    camera.position.copy(startCamera.position);
    controls.target.copy(startCamera.target);
    controls.update();
  };
  // The model back as loaded, with nothing turning and what the Mechanisms card set put back; the
  // camera left where it is (Reset puts it back too). Where `stay`, the model stays where it now
  // stands on the ground (see alongTheGround), and what is left of its middle's move (a model that
  // had tipped, now upright as loaded) the camera follows, as it follows the model while a part is
  // kept turning, so the model's middle stays where it was on the screen. Play on another row of the
  // Mechanisms card puts the model back as loaded (decision 716): it went back to where it loaded
  // while the camera stayed where it had followed the model to, and the model went off the screen
  // (Erik's reports of 2026-12-12: the 42039's V8's row rolled the car 690 LDU, and Play on its
  // steering's row put it at the screen's edge; the 42063's fork steering tipped the motorbike,
  // the camera following its middle 170 LDU, and Play on its swing arm's row stood it up again
  // where it loaded).
  resetModel = (stay = false) => {
    const was = stay ? kin.poses[kin.standingBody(0)].clone() : null;
    const middleWas = followedNow(true);
    interaction.stopMotor();
    undoCardSettings();
    playing = null;
    clearFocus();
    turns.length = 0;
    showTurns();
    partObjects.forEach((obj, i) => {
      obj.matrix.copy(loadedMatrices[i]);
      obj.matrix.decompose(obj.position, obj.quaternion, obj.scale);
    });
    shapeObjects.forEach((obj, i) => {
      obj.matrix.copy(loadedShapeMatrices[i]);
      obj.matrix.decompose(obj.position, obj.quaternion, obj.scale);
    });
    pathsBack(paths, startPaths);
    freed.clear();
    holding.clear();
    rowPins.clear();
    // A cylinder's pins, freed as its drive started, are put back with the rest: tried afresh at its next drive
    // (the 8464's boom, played a second time after Reset, stood still: waits of 17 ms).
    drivePins.clear();
    showFreed();
    slid.clear();
    nextSlide.forget();
    slidMoved = false;
    showSlid();
    couplings.clear();
    if (collisions) collisions.keepNearAsLoaded = false;
    clicked = false;
    read(startParts);
    if (was) {
      kin.carry(alongTheGround(was, kin.poses[kin.standingBody(0)]));
      collisions?.passWhereItOverlaps(partMatrices());
      follow(followedNow(true).sub(middleWas));
    } else grid.position.copy(grid.userData.home);
    settleHanging();
    showPoses();
  };
  const unfreezeAll = () => {
    kin.unfreezeAll();
    showFrozen();
  };
  // The title card's three buttons. Pause and Reverse are greyed until a part is kept turning
  // (Ctrl-click). Pause makes it wait and becomes Play, which makes it go on: the part stays
  // the one chosen. Reset always works.
  const pauseButton = document.getElementById('pause') as HTMLButtonElement;
  const reverseButton = document.getElementById('reverse') as HTMLButtonElement;
  const resetButton = document.getElementById('reset') as HTMLButtonElement;
  pauseButton.onclick = () => interaction.pauseMotor(!interaction.motorPaused());
  reverseButton.onclick = () => interaction.reverseMotor();
  resetButton.onclick = reset;
  showMotor = () => {
    const chosen = interaction.motorRunning();
    const paused = interaction.motorPaused();
    if (shiftWait?.motor && !chosen) endShiftWait(); // stopped while it waited
    // While a part is kept turning, the play hints are off (see Appearance.playing).
    appearance.playing = chosen && !paused;
    pauseButton.disabled = !chosen;
    reverseButton.disabled = !chosen;
    // With no part chosen the button is greyed out and shows its play mark: nothing is moving.
    pauseButton.classList.toggle('paused', paused || !chosen);
    const pauseTitle = !chosen ? 'Play (Ctrl-click a part to keep it moving)' : paused ? 'Play' : 'Pause';
    pauseButton.title = pauseTitle;
    pauseButton.setAttribute('aria-label', pauseTitle);
    const reverseTitle = chosen ? 'Reverse' : 'Reverse (Ctrl-click a part to keep it moving)';
    reverseButton.title = reverseTitle;
    reverseButton.setAttribute('aria-label', reverseTitle);
    // Kept in the address, so it can be shared (see AUTOSPIN).
    if (interaction.motorRunning()) {
      const clockwise = interaction.motorClockwiseFrom(startCamera.position);
      params.set('autospin', writeAutospin({ part: interaction.motorPart()!, clockwise, rpm: !rpmChosen && rpm !== RPM ? rpm : undefined, paused }));
    } else {
      params.delete('autospin');
    }
    history.replaceState(null, '', address());
    showMechanisms();
  };
  // What the Mechanisms card's Play sets before the motor (stage 2, decision 699), left so until
  // Reset puts it back: the model lifted, parts frozen, a row's first steps done (once until Reset).
  // `row`: the row that set them. Play on another row first puts back what this row set, and only
  // that (see row-settings.ts): what its motor moved stays where it is.
  // `steps`: the first steps done since the model was last as loaded, for that.
  // `undone`: how many times Reset (or Play on another row) has put them back; first steps begun
  // before the latest stop there, and their row does not start.
  const cardSet = { row: -1, lifted: false, weight: false, frozen: [] as number[], prepared: new Set<number>(), steps: [] as StepDone[], undone: 0, asked: -1 };
  // Ends the first steps, or the putting back, under way: at once, so that a way home tried unseen (see goesHomeSteps in
  // first-steps.ts) does not put the model back to where it stood over what Reset or another row has done since.
  let endSteps = () => {};
  // `asked`: the start the row's Play asked for (see askMotor), so its motor and not one a hand started.
  rowPlaying = () => (interaction.lastAsked() === cardSet.asked ? cardSet.row : -1);
  const rowWait = new RowWait(); // what the row last played still does before its motor
  // The model as it stood on the ground when a row lifted it: where it cannot stand as the lifted row
  // left it (see prepareRow), it is set down so.
  let stoodAt: Stood | null = null;
  // How far off the ground, in LDU, a wheel the model stands on may be when it is set down. Steering
  // alone moves a front wheel by up to 2.1 (the 42037), which the car settles by as it goes; a hitch or a
  // pivoting track unit by 7 to 98 (the 42069, 42038 and 851), which would tip the whole model at once.
  const TYRES_AT_GROUND = 4;
  // The parts a row holds while its control is worked, frozen; those it held for the control before, let go.
  const holdForRow = (parts: number[]) => {
    const bodies = new Set(parts.map((part) => bodyAt(part)));
    const letGo = cardSet.frozen.filter((part) => !bodies.has(bodyAt(part)));
    for (const part of letGo) if (kin.isFrozen(bodyAt(part))) kin.toggleFreeze(bodyAt(part));
    cardSet.frozen = cardSet.frozen.filter((part) => !letGo.includes(part));
    for (const part of parts) {
      if (kin.isFrozen(bodyAt(part))) continue;
      kin.toggleFreeze(bodyAt(part));
      cardSet.frozen.push(part);
    }
    if (letGo.length || parts.length) showFrozen();
  };
  // A row's lift and held parts at once; its first steps then, as the sweep does them (see
  // first-steps.ts): a promise where there are steps (false where Reset or another row came first),
  // else null.
  // Where a step the earlier row set cannot be put back (it meets something, a ring will not shift
  // from where the mechanism stands), the promise gives the row's note instead, and the row does not
  // start: the card does not fall back on a reset without saying so.
  const placedNow = () => placeMoved(kin.poses, mech.bodyOf, partObjects.map((obj) => obj.userData.startMatrix));
  // Each part's box, by its own axes, once asked for (see furthest in glide.ts).
  let boxesKept: Box3[] | null = null;
  const partBoxes = () => (boxesKept ??= shapes.map((meshes) => {
    const box = new Box3();
    for (const { geometry, matrix } of meshes) {
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      box.union(geometry.boundingBox!.clone().applyMatrix4(matrix));
    }
    return box;
  }));
  // `tell` shows the row's note while the row waits for the air after its first steps (see airDone).
  const prepareRow = (row: PanelRow, tell: (text: string, progress?: boolean) => void): Promise<boolean | string> | null => {
    // Play pressed again on the row while it does its first steps: this press waits for the same steps.
    const going = cardSet.row === row.n ? rowWait.of(row.n, cardSet.undone) : null;
    if (going) return going;
    let fellBack: Matrix4[] | null = null; // where the parts stood before the model was set down as it was lifted
    const back = toPutBack({ ...cardSet, pins: rowPins }, row);
    if (cardSet.row !== row.n) {
      // The earlier row's first steps, if they still run, stop here.
      endSteps();
      firstSteps.forgetTurnedHome(viewerApi);
      leaveSteps(cardSet.steps, (part) => firstSteps.standsAsBuilt(viewerApi, part));
      cardSet.undone++;
      nextSlide.takeBack();
      for (const part of back.unfreeze) if (kin.isFrozen(bodyAt(part))) kin.toggleFreeze(bodyAt(part));
      if (back.unfreeze.length) showFrozen();
      cardSet.frozen = [];
      let cannotStand = false;
      if (back.unlift) {
        if (lifted) {
          liftedControl.setValue(false);
          // Set down with its joints as they stand. A model held in the hand can be left as it cannot
          // stand: a hitch lowered below its wheels, a suspension hanging (the 851's hitch row left
          // the harrow's p298 below the ground, and every step of the row played next was refused:
          // "the control did not move" for 15 rows after a lifted row in gate 754's card test). Then
          // it is set down as it stood when the row lifted it, which puts back what moved while it
          // was lifted; and where that cannot be done either, the row says so and does not start.
          // The same where a wheel it stands on is off the ground (the 851's harrow has two of its own,
          // raised with the hitch): the first step would tip the whole tractor to bring them down.
          const stands = () => setup.blockedBy() === null && kin.standsOnItsTyres(TYRES_AT_GROUND);
          if (!stands()) {
            if (stoodAt) {
              fellBack = placedNow();
              poseAsBefore(stoodAt.mech, stoodAt.poses, stoodAt.angles);
              stoodAt = null;
              showPoses();
              // Gears that came into mesh while it was lifted are out of it again, or the other way round.
              const geared = meshedOtherwise(mech, kin.poses, lastingNow());
              if (geared.length) readWhereItIs(partsNow(), new Set(), geared);
            }
            cannotStand = !stands();
          }
        }
        cardSet.lifted = false;
        stoodAt = null;
      }
      // The Weight tick the earlier row set comes off, its parts staying where they hang, unless this
      // row's parts hang too.
      if (cardSet.weight && !row.hangs) {
        if (settings.weight) {
          rowWeighs = true;
          weightControl?.setValue(false);
          rowWeighs = false;
        }
        cardSet.weight = false;
      }
      cardSet.prepared.clear();
      if (cannotStand) {
        cardSet.row = -1;
        return Promise.resolve('The model cannot stand on the ground as the row played before left it: Reset puts the model back');
      }
    }
    cardSet.row = row.n;
    if (row.lifted && !lifted) {
      stoodAt = { mech, poses: kin.poses.map((pose) => pose.clone()), angles: [...kin.jointAngles], before: [...before] };
      rowLifts = true;
      liftedControl.setValue(true);
      rowLifts = false;
      cardSet.lifted = true;
    }
    if (row.hangs && !settings.weight && weightControl) {
      rowWeighs = true;
      weightControl.setValue(true);
      rowWeighs = false;
      cardSet.weight = true;
      settleHanging();
      showPoses();
    }
    holdForRow(row.held ?? []);
    const first = row.first?.length && !cardSet.prepared.has(row.n) ? row.first : [];
    // The pins only the earlier row needed hold again, once its first steps are undone (they may turn
    // on them) and before this row's own; a pin this row's list frees too is this row's from here.
    const holdBack = () => {
      holdPins(back.hold.filter((pin) => rowPins.has(pin)));
      for (const pin of row.shift ?? []) if (rowPins.has(pin)) rowPins.set(pin, row.n);
    };
    if (!back.undo.length) holdBack();
    // Whether a valve's lever drives a cylinder as the levers stand. A row whose first steps are done still
    // waits for the air they set going, where Play is pressed again meanwhile.
    const airDrives = () => !!airPlay && airPlay.set(kin).length > 0;
    const airGoes = !first.length && !!row.first?.length && airDrives();
    if (!fellBack && !back.undo.length && !first.length && !airGoes) return null;
    if (first.length) cardSet.prepared.add(row.n);
    const controls = [row.control, ...(row.together ?? [])];
    // A frame drawn, and the page free to answer, before each step and before the Play: a step
    // can take seconds on a large model, and the note ("Doing its first steps…") shows meanwhile.
    const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
    const undone = cardSet.undone;
    // The parts drawn on their way from where they stood to where they stand now, for `most` ms at most.
    const glide = async (from: Matrix4[], most: number) => {
      const to = placedNow();
      const far = furthest(from, to, partBoxes());
      if (far < GLIDE_FROM) return;
      const ms = Math.min(most, far * GLIDE_MS);
      const stand = kin.poses;
      const ways = mech.bodies.map((body, b) => (body.parts.length ? screwWay(from[body.parts[0]].clone().multiply(partObjects[body.parts[0]].userData.startMatrix.clone().invert()), stand[b]) : () => stand[b]));
      const alone = goAlone(from, to, mech.bodies.map((body) => body.parts)).filter((i) => !standing.has(i)).map((i) => [i, screwWay(from[i], to[i])] as const);
      const begun = performance.now();
      for (let t = 0; t < 1; t = (performance.now() - begun) / ms) {
        const gone = t * t * (3 - 2 * t);
        kin.poses = ways.map((way) => way(gone));
        for (const [i, way] of alone) standing.set(i, way(gone));
        showPoses();
        for (const [i] of alone) standing.delete(i);
        kin.poses = stand;
        await nextFrame();
        if (cardSet.undone !== undone) return; // Reset or another row has posed the model since
      }
      showPoses();
    };
    // A step's pieces (see src/pieces.ts), a frame apart once FIRST_STEP_SLICE_MS of work has gone
    // by since the last frame; stopped, its holds let go, where Reset or Play on another row has
    // put the model back since the steps began (decision 716). Whether it ran to its end.
    const runInFrames = async (steps: Generator<void, unknown>): Promise<boolean> => {
      endSteps = () => void steps.return(undefined);
      let since = performance.now();
      let seen = placedNow();
      for (;;) {
        if (steps.next().done) {
          await glide(seen, STEP_GLIDE_MS);
          return cardSet.undone === undone;
        }
        // While it waits for a reading (see shiftReads) it asks once a frame, and not over and over.
        if (!shiftWait && performance.now() - since < FIRST_STEP_SLICE_MS) continue;
        await glide(seen, STEP_GLIDE_MS);
        if (cardSet.undone === undone) seen = placedNow();
        await nextFrame();
        if (cardSet.undone !== undone) {
          steps.return(undefined);
          return false;
        }
        since = performance.now();
      }
    };
    // A part slid on its axle back where it was built: turned back to its angle as loaded first where
    // it can't go as it stands (see uprightSteps in first-steps.ts), and asked to slide again, where its
    // step had left it read where it stood (afterSlide). Drawn on its way, as its slide out is. Whether it went.
    // And the holes it goes back into stand in line first (see holesInLineSteps). `keptBy`: what kept it, for the note.
    let keptBy = '';
    const goesHome = async (steps: Generator<void, string | null>): Promise<boolean> => {
      let kept: string | null = '';
      const all = (function* () { kept = yield* steps; })();
      const ran = await runInFrames(all);
      keptBy = kept ?? '';
      return ran && kept === null;
    };
    const unslide = async ({ control: part, by, worked, held }: StepDone): Promise<boolean> => {
      if (!(await runInFrames(firstSteps.uprightSteps(viewerApi, part, FIRST_STEP_SLICE, by === undefined ? by : -by)))) return false;
      if (!(await goesHome(firstSteps.holesInLineSteps(viewerApi, loadedMech, part, worked ?? [], held ?? [], FIRST_STEP_SLICE)))) return false;
      if (!slid.has(part) && !slideOnAxle(part)) return false;
      const out = placedNow();
      if (!unslideOnAxle(part)) return false;
      await glide(out, STEP_GLIDE_MS);
      return cardSet.undone === undone;
    };
    // The earlier row's first steps that this row does not set itself, undone one after another:
    // each control back to its place as loaded.
    const putBack = async (i: number): Promise<boolean | string> => {
      const done = back.undo[i];
      if (!done) return true;
      await nextFrame();
      if (cardSet.undone !== undone) return false;
      // It cannot go back: the row says so and does not start, and the card forgets which row set
      // what is left, so that the next Play, of any row, tries again.
      const cannot = () => {
        cardSet.row = -1;
        return `p${done.control}, which the row played before had set, cannot go back to its place from here${keptBy}: Reset puts the model back`;
      };
      if (done.slide) {
        if (!(await unslide(done))) return cardSet.undone === undone ? cannot() : false;
      } else {
        // One that this row works itself is played from where it stands: the 8289's gear p794, which raised the
        // ladder before it slewed, lowers it only as far as the ladder has room now.
        const own = controls.includes(done.control);
        const home = await goesHome(firstSteps.goesHomeSteps(viewerApi, done.control, own ? [] : (done.worked ?? []), done.held ?? [], FIRST_STEP_SLICE));
        if (cardSet.undone !== undone) return false;
        if (!home && !own) return cannot();
        // Noted as turned home by the page (see turnedHome), as the test of the pairs of rows would take it for a fault.
        if (home && done.lever) viewerApi.turnedHome.add(done.control);
      }
      cardSet.steps = cardSet.steps.filter((s) => s.control !== done.control);
      return putBack(i + 1);
    };
    // A first step of this row that stopped short, or did not come about: the row says which step and
    // where, and does not start (it would work another function than its own), and the next Play, of any
    // row, tries again.
    const cannotStep = (part: number, does: string, how: string) => {
      cardSet.row = -1;
      return `p${part}, which this row ${does} first, ${how}: Reset puts the model back`;
    };
    const cannotSlide = (part: number, how: string) => cannotStep(part, 'slides', how);
    const stoppedWhere = ({ met }: firstSteps.StepWent) => (!met ? '' : met[0] === met[1] ? `, stopped where p${met[0]} meets the ground` : `, stopped where p${met[0]} meets p${met[1]}`);
    const step = async (i: number): Promise<boolean | string> => {
      await nextFrame();
      if (cardSet.undone !== undone) return false;
      const f = first[i];
      if (!f) return true;
      // A step is counted from its control's place as loaded (see stepOffset in first-steps.ts): a
      // part the card slid before goes back where it was built first.
      const before = cardSet.steps.find((s) => s.control === f.control);
      if (f.slide && before?.slide) {
        const went = await unslide(before);
        if (cardSet.undone !== undone) return false;
        if (!went) return cannotSlide(f.control, `cannot go back to its place first${keptBy}`);
      }
      // The row's own control, which its motor turned on since (see leaveSteps): passed over where what the step did still
      // stands, and done again where another row has worked the control in between.
      const own = !f.slide && !setup.slideOf(f.control) && controls.includes(f.control);
      const standsAt = () => firstSteps.standsAsBuilt(viewerApi, f.control);
      const by = own ? ownStep(f.by ?? 0, before, standsAt(), firstSteps.BACK_TURN) : (f.by ?? 0);
      if (by === null) {
        before!.stood = standsAt();
        return step(i + 1);
      }
      const done: StepDone = before ?? { control: f.control, slide: !!f.slide };
      done.own = own;
      done.tell = tell;
      if (!before) cardSet.steps.push(done);
      [done.worked, done.held] = [[...controls, ...(row.controls ?? []).map((c) => c.part)], row.held ?? []];
      // Turned by a first step, and not by a row's motor: it is turned back whatever its way.
      const turned = before !== undefined && before.by === undefined;
      delete done.by;
      // The next step's slide is asked for in this one's reading, but for a part the card has slid before:
      // that goes back to its place first.
      const next = first[i + 1];
      nextSlide.wants(next?.slide && !cardSet.steps.some((s) => s.control === next.control && s.slide) ? next.control : -1);
      if (f.slide) {
        // Tilted by a row's motor or by hand, and never slid: upright first, all the same, where it must be.
        if (!(await runInFrames(firstSteps.uprightSteps(viewerApi, f.control, FIRST_STEP_SLICE, turned ? undefined : f.by)))) return false;
        const slid = firstSteps.slideFirstSteps(viewerApi, f.control, f.by ?? 0, controls);
        let gone: firstSteps.StepWent | null = null;
        const all = (function* () { gone = yield* slid; })();
        if (!(await runInFrames(all))) return false;
        const slide = gone as firstSteps.StepWent | null;
        if (slide) done.by = Math.sign(f.by ?? 0) * slide.went;
        if (!slide) return cannotSlide(f.control, 'cannot slide from here');
        if (slide.went < slide.asked - firstSteps.SLIDE_SHORT) return cannotSlide(f.control, `went ${Math.round(slide.went)} of ${slide.asked} LDU${stoppedWhere(slide)}`);
      } else {
        // A control friction pins hold, with no joint of its own: a user presses Shift on it first.
        if (firstSteps.heldByPins(viewerApi, f.control)) {
          const { pins } = await pinsToShift(f.control);
          if (cardSet.undone !== undone) return false;
          if (pins.length) freePins(pins, row.n);
        } else if (againstWorm(f.control)) {
          // One that goes only against its worm: as the check does (the 8289's ladder, raised before it slews).
          const pins = await pinsToFree(f.control);
          if (cardSet.undone !== undone) return false;
          if (pins.length) freePins(pins, row.n);
        }
        const worked = firstSteps.shiftOrTurnFirstSteps(viewerApi, f.control, by, f.place ?? null, FIRST_STEP_SLICE);
        let gone: firstSteps.StepWent | null = null;
        const all = (function* () { gone = yield* worked; })();
        if (!(await runInFrames(all))) return false;
        const turn = gone as firstSteps.StepWent | null;
        if (turn && firstSteps.stoppedShort(turn)) {
          const degrees = (radians: number) => Math.round((Math.max(0, radians) * 180) / Math.PI);
          const ring = !!setup.slideOf(f.control);
          return cannotStep(f.control, ring ? 'sets' : 'turns', ring ? 'did not go to its place' : `went ${degrees(turn.went)} of ${degrees(turn.asked)} degrees${stoppedWhere(turn)}`);
        }
        if (own) done.stood = standsAt();
      }
      nextSlide.wants(-1);
      return step(i + 1);
    };
    const work = (fellBack ? glide(fellBack, BACK_GLIDE_MS) : Promise.resolve()).then(() => putBack(0)).then(async (went): Promise<boolean | string> => {
      if (went !== true) return went;
      if (back.undo.length) holdBack();
      let done = await step(0);
      if (done === true && row.first?.length) {
        // The air read afresh where the steps left the levers (see onDragEnded): a drive that a frame
        // began during a step, under its holds, may have stopped where it stood.
        if (first.length) airPlay?.again();
        done = await airDone(airDrives, nextFrame, () => cardSet.undone !== undone, tell);
      }
      // The row does not start (where another row or Reset stopped it, they have done this).
      if (done !== true && cardSet.undone === undone) nextSlide.takeBack();
      return done;
    });
    return rowWait.keep(row.n, undone, work);
  };
  // The valve a control works, for an air row (see startAir in interaction.ts): the valve lever
  // whose angle a small turn of the control's joint changes most, and by how much for each radian
  // of the control's; the model put back after. The control itself, where it is a lever (its ratio
  // then 1 or -1), or a part that turns one (the 42080's gears that turn its valves).
  const airValveOf = (part: number): Valve | null => {
    const link = kin.parentLink(bodyAt(part));
    if (!airPlay || !link) return null;
    const levers = airPlay.levers;
    const angleOf = (i: number) => leverAngleNow(levers[i], parts, mech, (b) => kin.poses[b]);
    const before = levers.map((_, i) => angleOf(i));
    const snap = kin.snapshot();
    let found: { i: number; ratio: number } | null = null;
    for (const way of [1, -1]) {
      kin.holdWhatTheDragDoesntNeed(bodyAt(part), () => kin.jointMotion(link.joint) !== null, link.joint);
      const went = kin.turnJoint(link.joint, way * 0.05);
      kin.letGoAfterDrag();
      if (Math.abs(went) > 1e-6) {
        const turned = levers.map((_, i) => angleOf(i) - before[i]);
        const i = turned.reduce((best, t, k) => (Math.abs(t) > Math.abs(turned[best]) ? k : best), 0);
        if (Math.abs(turned[i]) > 1e-6) found = { i, ratio: turned[i] / went };
      }
      kin.restore(snap);
      if (found) break;
    }
    if (!found) return null;
    const lever = levers[found.i];
    return { angle: () => angleOf(found!.i), places: lever.places, ratio: found.ratio };
  };
  undoCardSettings = () => {
    endSteps();
    if (cardSet.lifted && lifted) liftedControl.setValue(false);
    if (cardSet.weight && settings.weight) {
      rowWeighs = true;
      weightControl!.setValue(false);
      rowWeighs = false;
    }
    cardSet.weight = false;
    for (const part of cardSet.frozen) if (kin.isFrozen(bodyAt(part))) kin.toggleFreeze(bodyAt(part));
    if (cardSet.frozen.length) showFrozen();
    cardSet.row = -1;
    cardSet.lifted = false;
    cardSet.frozen = [];
    cardSet.prepared.clear();
    cardSet.steps = [];
    stoodAt = null;
    firstSteps.forgetTurnedHome(viewerApi);
    cardSet.undone++;
  };
  // A row of several controls (see row-controls.ts), each worked there and back, in turn: the row's note
  // says which.
  // A part's place as seen from another (-1: the frame's first part, which stays its own part where the
  // mechanism is read afresh), and how far one place is from another, in LDU or degrees.
  const placeSeen = (part: number, against: number) => {
    const at = (i: number) => kin.poses[mech.bodyOf[i]].clone().multiply(partObjects[i].userData.startMatrix);
    return at(against < 0 ? mech.bodies[0].parts[0] : against).invert().multiply(at(part));
  };
  const movedOn = (a: Matrix4, b: Matrix4) => new Vector3().setFromMatrixPosition(a).distanceTo(new Vector3().setFromMatrixPosition(b));
  const apart = (a: Matrix4, b: Matrix4) => {
    const turn = new Quaternion().setFromRotationMatrix(a.clone().invert().multiply(b));
    return Math.max(movedOn(a, b), (2 * Math.acos(Math.min(1, Math.abs(turn.w))) * 180) / Math.PI);
  };
  // The rows whose controls are wheels, by their parts' titles: their note says "Wheel 1 of 4", another's "1 of 2".
  const wheelRows = new Set<number>();
  for (const row of [...(mechanisms?.rows ?? []), ...(mechanisms?.trial ?? [])]) {
    if (row.controls) Promise.all(row.controls.map((c) => partTitle(startParts[c.part].name))).then((all) => areWheels(all) && wheelRows.add(row.n));
  }
  const playInTurn = (row: PanelRow, controls: RowControl[], together: number[], tell: (text: string, progress?: boolean, tip?: string) => void, next: (text: string, on: boolean, tip?: string) => void): string | null => {
    const inTurn = (playing = controlsInTurn(controls, placeSeen, apart));
    const note = () => `${wheelRows.has(row.n) ? 'Wheel ' : ''}${inTurn.note()}`;
    const tip = () => controls[inTurn.place() - 1].ref;
    // Where a control stands: a motor's, the part it turns, as its housing stands still.
    const standsAt = (c: RowControl) => placeSeen(motorRunPart(mech, c.part), -1);
    let began = standsAt(controls[0]);
    let shown = homeAgain(controls[0].shows, placeSeen, apart, movedOn);
    const work = (c: RowControl): string | null => {
      rowRpm(c.part, c.way, c.rpm);
      began = standsAt(c);
      const seen = (shown = homeAgain(c.shows, placeSeen, apart, movedOn));
      const link = kin.parentLink(bodyAt(motorRunPart(mech, c.part)));
      const slides = !link || mech.joints[link.joint].kind === 'slide';
      const home = c.open && !slides ? () => seen.home() : undefined;
      return interaction.startMotor(c.part, startCamera.position, false, tell, false, c.way, c.part === row.control ? together : [], c.pushed === true, c.endless === true, { reach: reachOf(c, slides), home, done, paddle: row.paddle === true });
    };
    const done = (stops: Stops) => {
      if (playing !== inTurn) return;
      inTurn.ended(apart(began, standsAt(controls[inTurn.place() - 1])), stops);
      const c = inTurn.next();
      holdForRow(c.held ?? []);
      const why = (text: string | null) => {
        if (text === null) return;
        interaction.stopMotor();
        next(text, text.endsWith('…'));
      };
      if (inTurn.allStill()) return why('Stopped: it ran into something, both ways');
      next(note(), true, tip());
      if (goesAsRead(c.part)) return why(work(c));
      // Friction pins hold it: they are freed first, as for a row's first control.
      why('Finding the pins that hold it…');
      const ask = interaction.askMotor();
      pinsForPlay(c.part).then((pins) => {
        if (!interaction.stillAsked(ask)) return;
        if (pins.length) freePins(pins, row.n);
        next(note(), true, tip());
        why(work(c));
      });
    };
    cardMoved = () => {
      if (playing !== inTurn || !interaction.turningOnce()) return;
      inTurn.look();
      shown.look();
      // The first control shows all there is: it plays on, as a row of one control does.
      if (inTurn.firstShowsAll()) {
        playing = null;
        interaction.dropRound();
        tell('');
      }
    };
    const why = work(controls[0]);
    if (why === null) tell(note(), true, tip());
    return why;
  };
  // With Tech Hints on, the row of the card under the pointer lights the parts its list names, or,
  // once it has played, all that it moved (see watchRow). Not while a mechanism plays.
  const lightRow = (row: PanelRow | null) => {
    if (row) rowHovered = true;
    const lit = row && appearance.hints && !appearance.playing ? (rowMoved.get(row.n) ?? rowParts(mech, row)) : null;
    if (lit === appearance.rowParts) return;
    appearance.rowParts = lit;
    appearance.update();
  };
  if (mechanismsCard && mechanisms) {
    showMechanisms = mechanismsPanel(mechanismsCard.$children, mechanisms, {
      // A control that friction pins hold to the frame (a door, a bonnet, a posable seat) has
      // them freed first, as a press frees them (see freeIfHeld in interaction.ts); then it plays.
      start: (row, tellRow, nextRow) => {
        playing = null;
        // The row before says nothing more: the card has cleared its line.
        rowSays = () => {};
        endShiftWait();
        ringsOfRowFirst(row.n);
        shiftWaited = [];
        // What the row's line says, for after a wait for a shift's reading (see shiftReads): not told while it waits.
        let said: Parameters<typeof tellRow> = [''];
        // And where it stops or can't start once the helper for the pins has failed, that too.
        helperFailed = false;
        const tell: typeof tellRow = (...now) => {
          if (helperFailed && now[0] && !now[1]) now = [`${now[0]}. ${NO_HELPER}`, ...now.slice(1)] as typeof now;
          said = now;
          if (!shiftWait) tellRow(...now);
        };
        const next: typeof nextRow = (text, on, tip) => {
          said = [text, on, tip];
          nextRow(text, on, tip);
        };
        rowSays = (text) => (text === null ? tellRow(...said) : tellRow(text, true));
        // The row's held parts are frozen again first, where freeing pins let them go (see startHeld).
        const go = () => {
          const why = firstSteps.startHeld(viewerApi, row.held ?? [], cardSet.frozen, begin);
          if (row.held?.length) showFrozen();
          cardSet.asked = interaction.lastAsked();
          return why;
        };
        const begin = () => {
          rowRpm(row.control, row.way, row.rpm);
          // A free-wheels row's other wheels turn with the first where the model's own motion rolls none
          // of them: lifted (see PanelRow.wheels). On the ground the first wheel alone is turned, as before,
          // and the rolling turns the wheels in contact: turning with it the wheels that do not touch
          // jammed the 9394 (three wheels, "the control did not move", decision 742's gate), so the
          // 42044's front wheel, 1.18 LDU above the ground, stands still again until that is mended.
          // Only a wheel with a tyre (a tread): wheels with none (the 42071's 57520s) roll on nothing, and the
          // model is held; turned all together they jammed it, where the first alone plays.
          const tread = (part: number) => mech.treads.findIndex((t) => kin.whole(t.body) === bodyAt(part));
          const unrolled = (part: number) => tread(part) >= 0 && lifted;
          const together = row.together ?? (row.wheels ? [row.wheels[0], ...row.wheels.slice(1).filter(unrolled)] : []);
          // Wheels together, two of them across one differential: its drive is turned in their place, its
          // way that of the wheels' (see driveOf), so that in a corner they turn as the differential lets
          // them, and the steering stays as set.
          // (The list's own together rows only, as the check: not a free-wheels row's wheels.)
          const drive = !row.air && row.together ? driveOf(kin, row.together.map(bodyAt)) : null;
          if (drive) return interaction.startMotor(mech.bodies[drive.body].parts[0], startCamera.position, false, tell, false, row.way === undefined ? undefined : row.way * Math.sign(drive.rate), [], false, row.endless === true);
          // A spring row (see PanelRow.spring): its controls pushed and let go in turn, the springs
          // bringing them back; only with the Springs option.
          if (row.spring) return settings.springs ? interaction.startSpring([row.control, ...row.others.map((ref) => Number(/^p(\d+)/.exec(String(ref))?.[1]))].filter((p) => Number.isInteger(p)), row.moves.map(([part]) => part)) : 'The springs are off: tick Springs in the options to play this row';
          if (row.controls) return playInTurn(row, row.controls, together.length > 1 ? together : [], tell, next);
          if (!row.air) return interaction.startMotor(row.control, startCamera.position, false, tell, false, row.way, together.length > 1 ? together : [], row.pushed === true, row.endless === true);
          const valve = airValveOf(row.control);
          if (!valve) return 'No valve found that this control works';
          noteLever(cardSet.steps, row.control);
          return interaction.startAir(row.control, valve);
        };
        const later = (promise: Promise<unknown>, text: string) => {
          promise.then((ready) => {
            // What the row before had set could not be put back: the row says so, and does not start.
            if (typeof ready === 'string') return tell(ready);
            if (ready === false || !interaction.stillAsked(ask)) return;
            tell('');
            const why = go();
            if (why && !interaction.motorRunning()) tell(why);
          });
          said = [text];
          return text;
        };
        const steps = prepareRow(row, tell);
        // Reset, or Play on another row, while this one waits (see later): it does not start. Asked
        // after prepareRow, which may put the model back (Reset) for it.
        const ask = interaction.askMotor();
        // A row whose check pressed Shift on its control has the pins that press freed (`shift`)
        // freed first, after any first steps, as a user presses Shift on it.
        const shiftPins = () => (row.shift ?? []).filter((pin) => !freed.has(pin));
        const shift = () => {
          const pins = shiftPins();
          if (pins.length) freePins(pins, row.n);
        };
        // Once their reading is there, where it is still being made (see pinsReads); false where the row was stopped meanwhile.
        const shiftSoon = async (): Promise<boolean> => {
          await pinsReads(shiftPins());
          if (!interaction.stillAsked(ask)) {
            tell('');
            return false;
          }
          shift();
          return true;
        };
        if (steps) return later(row.shift ? steps.then((ready): unknown => (typeof ready === 'string' ? ready : ready === false || !interaction.stillAsked(ask) ? false : shiftSoon())) : steps, row.first?.length ? 'Doing its first steps…' : 'Putting back what the row before had set…');
        const wait = pinsReads(shiftPins());
        if (!wait) shift();
        // A motor is worked by its output (see motorRunPart), which hangs on a joint though the motor sits in the
        // frame: nothing is asked for it here, and where pins do hold its output, startMotor asks. (Asked for the
        // motor, the helper read the 42043 Arocs 8 times, for a pin its output doesn't need freed.)
        const asks = () => asksForPins(row, goesAsRead, (part) => goesOnPlay(mech, kin, part));
        const freeHeld = () => pinsForPlay(row.control).then((pins) => (!interaction.stillAsked(ask) ? false : pins.length && freePins(pins, row.n)));
        if (wait) {
          return later(wait.then((): unknown => {
            if (!interaction.stillAsked(ask)) {
              tell('');
              return false;
            }
            shift();
            if (!asks()) return true;
            tell('Finding the pins that hold it…', true);
            return freeHeld();
          }), SHIFT_WAITS);
        }
        if (!asks()) return go();
        return later(freeHeld(), 'Finding the pins that hold it…');
      },
      pause: (paused) => interaction.pauseMotor(paused),
      stop: () => interaction.stopMotor(),
      running: () => interaction.motorRunning(),
      ended: () => interaction.motorEnded(),
      paused: () => interaction.motorPaused(),
      motorPart: () => interaction.motorPart(),
      aim: aimAt,
      hover: lightRow,
      playing: (row) => (playingRow = row),
      warnings: () => appearance.drawWarnings,
      techHints: () => appearance.hints,
    }, OPTIONS.includes('paneltest'));
  }
  showMotor();
  // The parts turned (see TURNS), in the order they were turned, each by how many degrees (one
  // after another turned again adding up). Kept as turns rather than where each part is, so they
  // still add up after the mechanism is worked out afresh (see meshAfresh).
  const turns: { part: number; degrees: number }[] = [];
  const showTurns = () => {
    params.delete('turn');
    for (const { part, degrees } of turns) params.append('turn', `${part},${degrees}`);
    history.replaceState(null, '', address());
  };
  keepTurn = (part: number, angle: number) => {
    const last = turns[turns.length - 1];
    if (last?.part === part) turns.pop();
    const degrees = Math.round(((last?.part === part ? last.degrees : 0) + (angle * 180) / Math.PI) * 10) / 10;
    if (degrees !== 0) turns.push({ part, degrees });
    showTurns();
  };
  for (const { part, degrees } of TURNS) {
    if (part >= startParts.length) continue;
    const turned = interaction.turnPart(part, (degrees * Math.PI) / 180, startCamera.position);
    if (Math.abs(turned) > 1e-9) keepTurn(part, turned);
    meshAfresh();
  }
  if (AUTOSPIN && AUTOSPIN.part < startParts.length) {
    // At its row's speed, as the one who shared the address saw it.
    if (AUTOSPIN.rpm && !rpmChosen) showRpm(Math.min(MAX_RPM, Math.max(1, AUTOSPIN.rpm)));
    interaction.startMotor(AUTOSPIN.part, startCamera.position, AUTOSPIN.clockwise);
    if (AUTOSPIN.paused && interaction.motorRunning()) interaction.pauseMotor(true);
  }
  unfreezeButton = gui.add({ unfreezeAll }, 'unfreezeAll').name('Unfreeze all');
  showFrozen();
}

// The model file's text (packed/omr/ or models/), read beside the packed file the loader draws: its
// lines are what the loader's parts are matched with (see loadedLines). An answer that is not the
// model (an error page, an empty body: no line of a part) is asked for again, from the server, after
// each wait, then the page says so. Taken as it came, it gave no lines at all, and Erik's 8032 once
// stopped with "The loader made 67 parts and shapes, of which 0 match the model's lines; from
// 3795.dat on, none do" (2026-12-12): the 8032's packed file has 67 lines, the first 3795.dat.
async function modelFile(url: string, waits = [500, 1500]): Promise<string> {
  let why = '';
  for (let attempt = 0; ; attempt++) {
    try {
      const answer = await fetch(url, attempt ? { cache: 'reload' } : undefined);
      const text = await answer.text();
      if (answer.ok && /^\s*1\s/m.test(text)) return text;
      why = answer.ok ? 'it has no parts' : `the site answered ${answer.status}`;
    } catch (err) {
      why = (err as Error).message;
    }
    if (attempt >= waits.length) throw new Error(`Couldn't read the model's file after ${attempt + 1} tries (${why}); loading the page again may work`);
    await new Promise((resolve) => setTimeout(resolve, waits[attempt]));
  }
}

// Point the camera at the model from above and to one side, and put a grid on the ground
// (or under the model, if nothing touches the ground).
// Returns the grid.
function frameCamera(model: Object3D, groundY: number | null, aim = true): GridHelper {
  // The scene's world matrices are only brought up to date as a frame is drawn, and none may have been
  // yet (a page loading in a hidden tab): without this the model would be measured upside down.
  model.updateWorldMatrix(true, true);
  const box = new Box3().setFromObject(model);
  const center = box.getCenter(new Vector3());
  const size = box.getSize(new Vector3()).length();
  if (aim) {
    controls.target.copy(center);
    camera.position.copy(center).add(new Vector3(0.9, 0.7, 1.1).multiplyScalar(size));
  }
  const grid = new GridHelper(size * 6, 60, 0x9aa3b0, 0xc4cad3);
  grid.material.color = gridTint; // dimmed with the dark theme (see setDarkTheme)
  grid.userData.cell = (size * 6) / 60;
  grid.userData.home = grid.position.clone(); // where it starts, under the camera's target
  // The scene is the right way up, so LDraw's y is flipped.
  grid.position.set(center.x, groundY !== null ? -groundY : box.min.y, center.z);
  scene.add(grid);
  return grid;
}

// The parts Kinebrick knows no connection points for, so they can't connect to anything (by
// file name, each once), other than decoration, which needs none.
function unconnected(parts: PlacedPart[], table: ConnectionTable, roles: Record<string, string>): string[] {
  const names = new Set(parts.filter((p) => !p.path).map((p) => libraryName(p.name, table)));
  return [...names].filter((name) => !table.parts[name]?.length && roles[name] !== 'decoration' && roles[name] !== 'air hose' && !table.stickers?.includes(name));
}

// Lists, if there are any, the parts that aren't attached to the rest of the model (outlined red
// and marked ⚠ with the Warnings option on), the parts Kinebrick can't connect, the moving parts it can't move yet (from
// data/not-moving-yet.json, each with what it doesn't do), the files that couldn't be found,
// so aren't drawn, the parts drawn without their print (see plainPart in src/pack.ts), and each pneumatic piston built past its cylinder's stroke (decision 514: its
// slide's end is where it is built; an erratum candidate): under Warnings, which counts each kind,
// and opens to the list.
async function showWarnings(names: string[], loose: number[], unconnected: string[], stuck: string[], missing: string[], unprinted: string[], past: { cylinder: number; piston: number; past?: number }[] = []) {
  const warnings = document.getElementById('warnings') as HTMLDetailsElement;
  const warning = document.getElementById('warning')!;
  const list = async (parts: string[], count: number, note: (name: string) => string = () => '') => {
    const shown = await Promise.all(parts.slice(0, count).map(async (name) => `${name.replace(/\.dat$/, '')} ${await partTitle(name)}`.trim() + note(name)));
    return shown.join(', ') + (parts.length > count ? `, and ${parts.length - count} more` : '');
  };
  const lines: string[] = [];
  if (loose.length) {
    const what = loose.length === 1 ? "1 part isn't" : `${loose.length} parts aren't`;
    lines.push(`${what} attached to the rest of the model (marked ⚠): ${await list(loose.map((i) => names[i]), 3)}`);
  }
  if (unconnected.length) {
    const what = unconnected.length === 1 ? 'a part' : `${unconnected.length} parts`;
    lines.push(`Kinebrick doesn't know how ${what} can connect: ${await list(unconnected, 8)}`);
  }
  if (stuck.length) {
    const reasons: Record<string, string> = notMovingYet;
    lines.push(`Some parts don't move as they should yet: ${await list(stuck, 8, (name) => ` (${reasons[name]})`)}`);
  }
  if (missing.length) {
    const what = missing.length === 1 ? "1 file isn't" : `${missing.length} files aren't`;
    lines.push(`${what} in the LDraw library or the model file, so not drawn: ${missing.slice(0, 8).join(', ')}${missing.length > 8 ? `, and ${missing.length - 8} more` : ''}`);
  }
  if (unprinted.length) {
    const what = unprinted.length === 1 ? "1 part isn't" : `${unprinted.length} parts aren't`;
    lines.push(`${what} in the LDraw library or the model file: ${await list(unprinted, 8, () => ' (drawn without its print)')}`);
  }
  for (const a of past) lines.push(`A pneumatic piston is built ${Math.round(a.past! * 100) / 100} LDU past its cylinder's stroke: ${await list([names[a.piston]], 1)} in ${await list([names[a.cylinder]], 1)}`);
  if (!lines.length) return;
  warning.replaceChildren(...lines.map((line) => Object.assign(document.createElement('p'), { textContent: line })));
  const counts = [
    [loose.length, 'loose'],
    [unconnected.length, 'unknown'],
    [stuck.length, 'not moving yet'],
    [missing.length, 'missing'],
    [unprinted.length, 'without print'],
    [past.length, 'past its stroke'],
  ].filter(([count]) => count);
  warnings.querySelector('summary')!.textContent = `Warnings: ${counts.map(([count, what]) => `${count} ${what}`).join(' · ')}`;
  warnings.hidden = false;
}

// ---------------------------------------------------------------------------
// The model picker: Kinebrick's own models, and a model of your own, opened from your computer
// (picked, or dropped on the page). The browser keeps the file and the page reloads with it.

// The menu cascades: a button with the open model's name opens a list of Open a model file and
// three groups, each of which opens its own list beside it. The official sets that are green on
// the status page (every checked function works, the frame bar met: data/working-sets.json, written
// with the status page by scripts/green.ts) are under Working sets; the other sets under Work in
// progress sets; and Kinebrick's own test models under Test models.
const modelButton = document.getElementById('modelButton') as HTMLButtonElement;
const modelMenu = document.getElementById('modelMenu') as HTMLDivElement;
modelButton.textContent = `${TRAIN_SETS.find(([file]) => file === FILE)?.[1] || FILE || MODELS.find(([file]) => file === MODEL)?.[1] || MODEL} ▾`;
const menuItem = (label: string, pick: () => void) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.setAttribute('role', 'menuitem');
  b.textContent = label;
  b.addEventListener('click', pick);
  return b;
};
const showMenu = (open: boolean) => {
  modelMenu.hidden = !open;
  modelButton.setAttribute('aria-expanded', String(open));
  if (!open) showGroup(null);
};
// Opens one group's list (or none), closing the others.
const groups: { button: HTMLButtonElement; sub: HTMLDivElement }[] = [];
const showGroup = (which: HTMLDivElement | null) => {
  for (const g of groups) {
    g.sub.hidden = g.sub !== which;
    g.button.setAttribute('aria-expanded', String(g.sub === which));
  }
};
modelMenu.append(menuItem('Open a model file…', () => {
  showMenu(false);
  filePicker.click();
}));
const isTest = (file: string) => NAMED_MODELS.some(([named]) => named === file);
const lists: [string, (file: string) => boolean][] = [
  ['Working sets', (file) => !isTest(file) && workingSets.includes(file)],
  ['Work in progress sets', (file) => !isTest(file) && !workingSets.includes(file)],
  ['Test models', isTest],
  ['Trains', () => false],
];
for (const [label, belongs] of lists) {
  const models = label === 'Trains' ? TRAIN_SETS : MODELS.filter(([file]) => belongs(file));
  if (models.length === 0) continue;
  const group = document.createElement('div');
  group.className = 'group';
  const sub = document.createElement('div');
  sub.className = 'sub';
  sub.setAttribute('role', 'menu');
  sub.hidden = true;
  const button = menuItem('', () => showGroup(sub.hidden ? sub : null));
  button.setAttribute('aria-haspopup', 'menu');
  button.append(label, Object.assign(document.createElement('span'), { textContent: '▸' }));
  // A mouse opens a group by pointing at it; a finger, by tapping it.
  group.addEventListener('mouseenter', () => {
    if (window.matchMedia('(hover: hover)').matches) showGroup(sub);
  });
  for (const [file, name] of models) {
    const item = menuItem(name, () => (label === 'Trains' ? openModel((p) => p.set('train', file)) : chooseModel(file)));
    if (FILE ? file === FILE : file === MODEL) item.setAttribute('aria-current', 'true');
    sub.append(item);
  }
  groups.push({ button, sub });
  group.append(button, sub);
  modelMenu.append(group);
}
modelButton.addEventListener('click', () => showMenu(Boolean(modelMenu.hidden)));
// A press anywhere else, or Escape, closes it.
document.addEventListener('pointerdown', (e) => {
  if (!modelMenu.hidden && !(e.target as Element).closest('#model')) showMenu(false);
});
document.getElementById('model')!.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  showMenu(false);
  modelButton.focus();
});
const filePicker = document.getElementById('file') as HTMLInputElement;

// Switching model keeps the options, except tyre scrub, turned parts, spinning, spin speed and
// the view, and a lift a card's row asked for: the next model has its own.
function openModel(set: (params: URLSearchParams) => void) {
  for (const name of ['model', 'file', 'train', 'scrub', 'turn', 'free', 'autospin', 'show', 'rpm', 'view']) params.delete(name);
  // Nor a lift a row of the card asked for: it was that row's (see liftedByRow).
  if (liftedByRow) params.delete('lifted');
  set(params);
  window.location.search = address();
}

function chooseModel(file: string) {
  openModel((p) => {
    // The views the model being left opened with (the V8 engine's drivetrain focus) were its
    // own: not kept for the next one, as views turned on in the Options are.
    const own = new URLSearchParams(OPENINGS[MODEL] ?? '').getAll('option').join(',').split(',');
    const kept = p.getAll('option').join(',').split(',').filter((o) => o && !own.includes(o));
    p.delete('option');
    if (kept.length) p.set('option', kept.join(','));
    p.set('model', file);
    for (const [name, value] of new URLSearchParams(OPENINGS[file] ?? '')) p.append(name, value);
  });
}

async function openFile(file: File | undefined) {
  if (!file) return;
  try {
    if (!/\.(ldr|mpd|io)$/i.test(file.name)) throw new Error('Kinebrick opens LDraw models (.ldr or .mpd files) and BrickLink Studio files (.io)');
    // A Studio file is kept as the LDraw model inside it (see studio.ts), under its own name, and
    // the parts written into it beside it.
    if (/\.io$/i.test(file.name)) {
      const { model, parts } = await studioModel(await file.arrayBuffer());
      await keepFile(file.name, model);
      await keepFile(`${file.name} parts`, parts);
    } else await keepFile(file.name, await file.text());
    openModel((p) => p.set('file', file.name));
  } catch (err) {
    document.getElementById('summary')!.textContent = `Can't open ${file.name}: ${(err as Error).message}`;
  }
}
filePicker.addEventListener('change', () => openFile(filePicker.files?.[0]));
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  openFile(e.dataTransfer?.files[0]);
});

// ---------------------------------------------------------------------------
// Readout: how far the frame has moved and how far each joint has turned, so the motion can
// be checked by eye. For a wheel, the expected turn is distance ÷ tyre radius.

// Fades the readout's right edge while some of it is hidden to the right, short of the
// scrollbars (see index.html).
function showReadoutFade() {
  const readout = document.getElementById('readout')!;
  const box = document.getElementById('readoutBox')!;
  box.classList.toggle('more', readout.scrollLeft + readout.clientWidth < readout.scrollWidth - 1);
  box.style.setProperty('--bar-v', `${readout.offsetWidth - readout.clientWidth}px`);
  box.style.setProperty('--bar-h', `${readout.offsetHeight - readout.clientHeight}px`);
}
document.getElementById('readout')!.addEventListener('scroll', showReadoutFade);

// The readout is worked out only while the Stats card shows it (it starts closed), and a car's
// turning circle only once the model has stood still for READOUT_STILL ms: the turning circle
// takes the free motions worked out afresh, as long as a solver step on a car (300 ms on the 9397
// Logging Truck, 2026-11-20), and a drag or Auto spin paid it on every move.
const READOUT_STILL = 300;
let readoutShown = false;
let readoutOf: { mech: Mechanism; kin: Kinematics } | null = null;
const turningCircle: { at: ReturnType<typeof setTimeout> | null; line: string } = { at: null, line: '' };
function showReadout(shown: boolean) {
  readoutShown = shown;
  if (shown && readoutOf) updateReadout(readoutOf.mech, readoutOf.kin);
}

// `still`: true when the turning circle has just been worked out, so it isn't asked for again.
function updateReadout(mech: Mechanism, kin: Kinematics, still = false) {
  if (readoutOf?.kin !== kin) turningCircle.line = '';
  readoutOf = { mech, kin };
  if (!readoutShown) return;
  const readout = document.getElementById('readout')!;
  const lines: string[] = [];
  if (kin.groundY !== null) {
    const moved = new Vector3(0, 0, 0).applyMatrix4(kin.poses[0]).length();
    lines.push(`frame moved ${moved.toFixed(1)} LDU${turningCircle.line}`);
    if (turningCircle.at !== null) clearTimeout(turningCircle.at);
    turningCircle.at = still ? null : setTimeout(() => {
      turningCircle.at = null;
      if (!readoutShown || readoutOf?.kin !== kin) return;
      const radius = kin.frameTurningRadius();
      const line = radius === Infinity ? ', driving straight' : radius !== null ? `, turning circle radius ${radius.toFixed(0)} LDU` : '';
      if (line === turningCircle.line) return;
      turningCircle.line = line;
      updateReadout(mech, kin, true);
    }, READOUT_STILL);
  }
  // One line per body that turns on a joint like a knob: how far it has turned relative to
  // what it's mounted on (the frame, unless it says otherwise). Parts that turn and travel at
  // once (a connecting rod) are left out: their turn follows from the rest.
  mech.bodies.forEach((body, b) => {
    if (!kin.turnsLikeAKnob(b)) return;
    const turn = turnOnAxis(mech, kin, b);
    if (!turn) return;
    const degrees = (turn.radians * 180) / Math.PI;
    let name = body.name;
    const gear = mech.gears.find((g) => g.body === b);
    if (gear && !gear.worm && !name.startsWith('wheels') && !name.startsWith('differential')) name += ` (${gear.teeth} teeth)`;
    let line = `${name} turned ${degrees.toFixed(1)}°`;
    if (turn.mount !== 0) line += ` in ${mech.bodies[turn.mount].name}`;
    if (kin.isFrozen(b)) line += ' (frozen)';
    // A wheel on the ground: its turn should match how far it rolled ÷ its radius.
    const t = mech.treads.findIndex((tr) => tr.body === b && !tr.roll);
    if (t >= 0 && kin.groundY !== null) {
      const rolled = Math.abs(kin.treadTravel[t]);
      const radius = mech.treads[t].rollRadius ?? mech.treads[t].radius; // a track rolls at its path's radius
      const expected = ((rolled / radius) * 180) / Math.PI;
      line += ` (rolled ${rolled.toFixed(1)} ÷ ${radius.toFixed(1)} = ±${expected.toFixed(1)}°)`;
      // How far it has scrubbed sideways (see Kinematics.scrub), once it's noticeable, and how
      // fast it's scrubbing, as a share of how fast it rolls.
      if (kin.treadScrub[t] >= 0.05) line += `, scrubbed ${kin.treadScrub[t].toFixed(1)} sideways, ${(kin.treadScrubRate[t] * 100).toFixed(1)}% of its roll`;
    }
    lines.push(line);
  });
  // One line per slide joint: how far its part has slid (a piston in its cylinder).
  mech.joints.forEach((joint, index) => {
    if (joint.kind !== 'slide') return;
    let line = `${mech.bodies[joint.bodyB].name} moved ${kin.slideOffset(index).toFixed(1)} LDU`;
    if (joint.bodyA !== 0) line += ` in ${mech.bodies[joint.bodyA].name}`;
    lines.push(line);
  });
  readout.textContent = lines.join('\n');
  showReadoutFade();
}

// How far a body has turned about its axle, and the body that's measured against. Bodies on
// the same line of axles add up: a differential's housing turns on an output axle, which
// turns in the frame, so the housing's turn is measured against the frame.
function turnOnAxis(mech: Mechanism, kin: Kinematics, body: number): { radians: number; mount: number } | null {
  let link = kin.parentLink(body);
  if (!link) return null;
  const axis = kin.jointAxisNow(link.joint);
  let radians = 0;
  let current = body;
  while (link) {
    const joint = mech.joints[link.joint];
    const here = kin.jointAxisNow(link.joint);
    const sameLine = Math.abs(here.dir.dot(axis.dir)) > 0.999 && new Vector3().subVectors(here.point, axis.point).cross(axis.dir).length() < 0.5;
    if (!sameLine) break;
    // The joint angle is bodyB's turn relative to bodyA about the joint's own direction.
    const sign = (joint.bodyB === current ? 1 : -1) * Math.sign(here.dir.dot(axis.dir));
    radians += sign * kin.jointAngles[link.joint];
    current = link.parent;
    link = kin.parentLink(current);
  }
  return { radians, mount: current };
}

start()
  .then(() => {
    // Opened with ?thumb (by npm run thumbs), the page takes a picture of the model.
    if (params.has('thumb')) (window as unknown as { kinebrickThumbnail: Promise<string> }).kinebrickThumbnail = thumbnail(renderer.domElement, camera, ldrawSpace);
  })
  .catch((err) => {
    // With a way to try again: a fetch may fail only for a moment (see libraryReader).
    const summary = document.getElementById('summary')!;
    summary.textContent = 'Error: ' + err.message + ' ';
    summary.append(Object.assign(document.createElement('button'), { textContent: 'Try again', onclick: () => window.location.reload() }));
    console.error(err);
  });
