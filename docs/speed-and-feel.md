# Faster to load, faster to play, and a natural feel: a plan

Written 2026-12-07 for the orchestrator's review, at `preview` 6a88b7b. It comes from a session of Erik's outside the project's own sessions (Claude Fable 5.2), with the measures that session made. It changes nothing under `src/`. It proposes: the orchestrator decides the order, the owners, and what becomes a decision in [plan.md](plan.md).

## The goals

Erik's, of 7 December:

1. **A noticeably faster loading and playing experience.**
2. **A more natural feeling play experience.** He had underestimated how natural some momentum on a door's swing feels. Even a cheat, easing in and out, would beat today's instant start and stop.  Cursor should be in one of three states: 1) normal pointer: cursor is over nothing, or over a part which is not actionable 2) open hand pointer: cursor is over a movable part/assembly 3) closed hand pointer: drag in progress over an movable part/assembly

Both are about the viewer. Neither asks for a function's result to change.

## What prompted it

The play mode of BrickReseller's 3D instructions (`brickreseller.com/sets/42204/3d`) opens doors, bonnets and boots at a steady 60 frames a second, and they swing and settle. Erik's rule for it: **we study it and build nothing from it. Anything Kinebrick gains here is its own work.** The site's footer reserves all rights.

What it does differently, as behaviour (read from its page, not copied):

- **It moves only what was found beforehand.** A server works out each set's movable bodies, joints, gear ties and ends of travel once; the page is given them ready.
- **It has no collision test while a part is dragged.** A door stops at a stored smallest and largest angle.
- **It asks no question of the whole model.** No frame, no tyres on the ground, no choice among motions.
- **Its gears are exact, not simulated.** Its own position-based solver (XPBD) handles the pull of the pointer, damping, momentum and ends of travel; ratios are passed along the train exactly, and joints in the tree are put back exactly after each step.
- **The pull is soft and the release coasts.** The part closes most of the gap to the pointer each frame, keeps a damped speed when let go, and takes its speed at release from the last few frames.

So its speed comes mostly from how little it computes, and its feel from a thin layer of damping and momentum over motion that is otherwise exact. Neither needs its solver. Kinebrick's solver answers questions that page never asks (closed loops, gearboxes that shift, tyres, strings, play), and stays the authority here.

## What was measured

A drag of a simple hinge, in the solver alone, with no browser: `scripts/perf/hinge.ts` (new, on `claude/hinge-bench`). Each drag is a curated function's first control, worked as the viewer's turn drag works it: the holds chosen once, then steps of 0.035 rad with the limit test and the collision test after each. At `preview` 6a88b7b, in a Linux VM on this Mac (4 cores, Node 22), machine idle:

| Drag | Parts / bodies | Grab (ms) | Median step (ms) | Slowest step (ms) | Collision test | Finding the motion | Closing loops |
|---|---|---|---|---|---|---|---|
| 956 armrest (f7), opening | 621 / 37 | 16 | 2.7 | 38 | 6% | 30% | 36% |
| 956 armrest, closing | | 4.5 | 1.2 | 7.1 | 13% | 36% | 21% |
| 8862 bonnet (f11), closing | 663 / 92 | 5.0 | 2.9 | 45 | 22% | 38% | 15% |
| 8448 rear deck (f9), opening | 1,298 / 121 | 67 | 14 | 189 | 32% | 43% | 9% |
| 8448 rear deck, closing | | 17 | 6.5 | 21 | 42% | 36% | 8% |

The shares are of the steps after the first. On `main` 23a1967f the bonnet and the rear deck were within a fifth of these. The armrest ran first here, so its opening carries the process's warm-up: on `main`, run later, it took 1.4 ms a step opening and 0.9 closing. For contrast, on `main`: the 956 rolled with its engine running 6 to 7 ms a step, the 8865 rolled 32 to 35 ms.

What it says:

- **A hinge pays for its model, not for itself.** The armrest and the rear deck are each one joint with nothing geared to it, and the rear deck's step costs five times as much or more.
- **A quick swing outruns the frame on a model of a thousand parts.** A quarter turn in half a second is about 1.5 steps a frame: 10 to 21 ms on the 8448 before anything is drawn.
- **The grab hitches.** Choosing the holds takes up to 67 ms and the first step up to 189 ms: on the 8448, up to fifteen frames before the part first moves.
- **There is no one culprit.** The collision test and finding the motion share a step about evenly, and loop closing takes a tenth to a third on a joint that has no loop.
- **Three of seven hinges could not be timed at all.** The 8880's seat backs and rear hatch and the 855's shutters have no joint as built: friction pins hold them, and the viewer's pin search frees them first. That wait was not measured.

Not measured: anything in a browser (drawing, the pointer's lag, loading), and any set from the OMR (the checkout had no `omr/` or `ldraw/`). Decision 406's frames are of the motor on two large models, not of a drag.

## What this plan does not do

- **No physics engine, and no solver of a second kind.** XPBD and MuJoCo stay where the plan has them, with phase 5. A position-based solver would earn its place for parts that hang or spring (a hook on its rope, a shock absorber), which is not this work.
- **No result changes.** Stages 1 and 2 must give the same poses and the same stops. Stages 3 and 4 live in the viewer and the check never sees them.
- **No gravity, no springs.** A door does not fall shut.
- **No merging of a body's parts into one mesh**, which BrickReseller does. Decision 381 weighed it and chose instancing: fewer calls, no copied vertices, and nothing to rebuild when a shift or a freed pin changes the bodies. The solver, the placing of parts and the collision test already work by body.
- **Nothing from BrickReseller's code or data.**

## The work

Five stages. Stages 1 and 2 make a drag cheap; 3 and 4 make it feel right; 5 makes the model open sooner. Three lanes can run side by side, since they touch different files:

| Lane | Stages | Files | Suggested owner |
|---|---|---|---|
| Solver | 2 | `src/kinematics.ts` | The solver owner |
| Collisions | 1 | `src/collisions.ts`, `src/collisionWorker.ts`, a new script | A worker |
| Feel | 3, then 4 | `src/interaction.ts`, `src/appearance.ts`, a new `src/feel.ts` | A worker |
| Measures and loading | 0, 5 | `scripts/perf/`, `src/main.ts` | The orchestrator, then a worker |

This departs in one way from the order agreed with Erik in chat (ends of travel and the fast path, then momentum, then loading): the feel lane starts at once, beside the others. It is a separate file and owner, it is cheap, and his note of 7 December weights it.

### Stage 0. Measures that are missing

Before any change, so that each stage has a before and an after.

1. **A drag in the browser.** A script beside `scripts/perf/frames.ts` that drags a hinge through a fixed stroke at a fixed pointer speed and records, for each frame: the gap between frames, the time in the solver, the collision test and the drawing, and **the lag** (the angle the pointer asks for less the angle shown). Two numbers come out for a drag: its worst frame gap and its mean lag. Also the time from the press to the first frame in which the part moves.
2. **Loading, split.** For a model's first opening and its second: download, packing (an opened file), building the shapes, the first collision pass, the mechanism, the first frame drawn, and the first moment a drag is accepted. `frames.ts` has `loadSeconds` as one number today.
3. **The pin search's wait**, for a part held by friction pins: from the press to the part's first move. The three hinges above are the first cases.
4. **How many joints are lone.** A count over the 186 sets of the joints, and of the curated controls, that stage 2 would call lone (defined there). It says how much of real play the fast path covers.
5. **A fixed list of drags** for all of the above: the five rows of the table, a door each of the 42110, the 42115 and the 42056, a free wheel, a geared train, and one large model's steering as the hard case.

### Stage 1. Ends of travel kept for a joint

**The idea.** Where a part swings on one joint past parts that do not move, the angles at which it runs into them are a property of the model. They can be found once and kept, and the collision test left out of the steps in between.

**What is kept.** For a joint, its *clear range*: the stretch of its angle, about where it was built, in which the collision test finds nothing with every other body where it was built; and the pair of parts that ends it each way, for the red flash. Found by sweeping the joint both ways in steps a quarter of a turn step.

**When it holds.** A range is good only while what the part swings past has not moved. With the range are kept the bodies whose boxes meet the box swept by the moving side. The range is used while those bodies stand as built against the joint's own mount, and otherwise the test runs as today.

**How it is used.** Inside the range, less one turn step at each end, a step skips the collision test. Within a step of an end, the test runs as today, so the stop itself is today's stop.

**Where it is kept.**
- For Kinebrick's own models: a kept file for each, filed and keyed as `data/collisions/` is, made by a script.
- For any other model: worked out by the collision helper once the first pass has its answer, off the page's own thread, and kept in the browser's Cache Storage under the same key. Until it is there, the test runs as today; nothing waits for it.
- A mechanism read afresh (a shift, a pin freed) drops the ranges of the joints whose bodies changed.

**Proof.** A compare run, as `scripts/perf/compare.ts` was for the collision test's search: the old test worked beside the range at every step of the check's turns on the reference sets, every difference counted, none allowed. The finer sweep can find a thin part that a 0.035 rad step passes over; each such case is named, since it bears on decision 432's question about steps that pass through things.

**What it should buy.** The collision test's share of a hinge's step: a fifth to two fifths on the larger models.

### Stage 2. A fast path for a lone joint

**The idea.** A door on its hinge, with nothing geared to it and in no loop, has one way to move, known without solving anything: its side of the joint turns about the joint's axis.

**A lone joint**, to be made exact by the solver owner's design note: a joint such that no rule ties any body on its far side to a body on its near side, other than the joint itself. No gear, no loop, no tyre on the ground, no string, no resting part across it. This can be told from the mechanism as read, before any step.

**What changes for one.**
- **The grab chooses no holds.** Nothing else needs to move, so everything else stays. This is the 17 to 67 ms.
- **No first full step.** This is the step of up to 189 ms.
- **A step places the far side's bodies** by the turn about the axis, and runs the limit test and the collision test (or stage 1's range). No equations, no null space, no loop closing.

**What must stay true.** The same poses as today's path to rounding, the same stops, and the same code for the check and the viewer. Anything that makes the joint not lone (a pin freed, a shift, a freeze, a hold by the user) puts the drag back on today's path at once.

**Proof.** A compare mode that works each step both ways and gives the largest difference in any pose; the check by name of the sets with a lone curated control; then the full check with the ratchet. A fixture: a model with a lone hinge beside a geared one, each asserted to take its own path.

**What it should buy.** With stage 1, a lone hinge's step is the placing of a few bodies. Aims, on this Mac, for the 8448's rear deck: a median step under 1 ms where 6.5 to 14, and a grab under one frame where 17 to 67 ms.

**After it, measured again:** the same drags on joints that are not lone (a wheel that turns a train). If their steps still hold a frame back, that is the working set's and the solver owner's next question, outside this plan.

**The pin search** (stage 0's third measure). If the wait is long, the answer for each body ("which pins must go for this to move") can be kept for a model as the kept pivots are. Decided after it is measured.

### Stage 3. Easing and coasting, in the viewer only

The cheat Erik named, and likely most of the gain in feel. One new file, `src/feel.ts`, pure functions of time and angle with tests of their own; `src/interaction.ts` calls it. The solver is not touched: every motion is still made of `turnJoint`'s and `pushStep`'s steps, so every pose is one the mechanism allows.

1. **Coast on release.** At the pointer's release a turned joint keeps turning: it starts at the speed it had over the last tenth of a second (the joint's own turned angle over that time, not the pointer's last move, which jitters), and the speed decays to nothing. It is driven as the motor drives a part, a step or more a frame within a time budget, with the drag's holds kept until it rests. A pushed part coasts the same way along the way it was going.
2. **How long, by kind of joint.** Three kinds to start with, each a decay time held in one named constant, each with a test that says what it is for (the gate's rule 6):
   - a part with ends of travel (a door, a lid, a lever), or one whose friction pins were freed: short, settling in a fifth of a second;
   - a part that turns without end, with nothing geared to it (a lifted wheel, a propeller): long, seconds;
   - a part that turns a train of gears: between the two.
3. **No coast** where a release already means something: a lever with places, a stepper, a pawl, a shift, a worm or screw that locks, a drag that ended at an end of travel.
4. **A soft stop at an end.** A coast that will reach an end of travel (stage 1's range, where there is one) slows into it and stops there, with no flash. A drag that reaches an end stops and flashes as today.
5. **A light smoothing of the pull.** The turn owed follows the pointer through a short lag, closing most of the gap each frame, so a jittery pointer gives a steady turn. Short enough that the part still feels held, not towed: this is the constant most in need of Erik's eye.
6. **The motor ramps.** A part kept turning comes up to speed over a few tenths of a second and runs down the same way when stopped.
7. **Only where it keeps up.** A coast's steps are the solver's. Where a step takes longer than a frame allows (as `motorSteps` already times), the part stops as today and does not chug on.
8. **The glow shows what will move.** Play is about moving a piece of the model, not a part of it (Erik, 7 December). Today the part under the pointer glows brightly and the rest of its body faintly (`src/appearance.ts`), and nothing says what a drag would carry with it: on a gear, its axle glows and the train it drives does not.
   - **The body glows evenly**, as one thing. The part under the pointer keeps only what a click needs it for (the readout's line, Ctrl-click's motor, Alt-click's freeze).
   - **What the drag would carry glows more faintly:** every body that moves with this one.
   - **Where that comes from.** For a lone joint (stage 2), it is the joint's far side, known without a solve. For any other, it is the bodies the drag's first step moved, which the working set already has: shown from the grab on, and kept for that body until the mechanism is read again, so a second hover shows it at once. Not worked out on every hover: on a large model that is a full step.
   - **A track's or chain's links** go on glowing as one loop, as now.
   - Later, if the kept sets prove worth having before a first drag: worked out in idle time for the bodies under and near the pointer. Not in this stage.

**Switches.** Behind `option=feel` until Erik has judged it on the preview site, then on unless `option=plain`. The browser's reduced-motion setting turns it off.

**The scripts.** The drag scripts and the viewer's sweep open the viewer with it off, so every stored verdict is made as before. One new drag script proves the coast: a flicked wheel is still turning a second later and at rest after ten; a door let go mid-swing rests within half a second; a lever with places does not coast.

**Proof.** The type check and tests; `feel.ts`'s own tests (the decay reaches rest; a speed below a floor is rest; an end is reached and not passed); the sweep with it off, no verdict changed. For the glow: picking names the same part at every point as before, and a test that a lone hinge's glow is its far side's bodies and no other. The feel itself is Erik's to judge, set against the page with the option off.

### Stage 4. Weight, from the motion the solver already has

Only if stage 3 leaves something wanting. The three kinds of stage 3 are a guess at what a real model's weight and friction would do. The solver can say more: a step's motion gives, for each body, how fast it goes for a unit of the dragged joint's turning.

- **How heavy a motion is:** the sum over the bodies of a body's parts (each part one unit of mass, as the MuJoCo spike took 2.5 g a part) times the square of its speed in that motion.
- **How much it rubs:** a count of the joints that turn in it.
- **Used for two things only:** the coast's decay time grows with the first over the second, so a flywheel-like train runs on and an engine dragged along by a wheel stops soon; and the pull's lag grows a little with the first, with a cap, so a crane's boom feels heavier than a door.

It is one number for each drag, worked out from a motion the step already has. It is not dynamics: nothing accelerates under a force, and nothing moves that the user did not start. Gravity and springs stay with phases 4 and 5.

### Stage 5. Opening a model sooner

Measured first (stage 0's second measure); the order below is a guess until then. What is known from the code and the plan's records:

- The mechanism waits for the parts' shapes, since what a loose part touches decides its body (decision 259), and the model stays hidden until the mechanism is made and the camera is pointed at it.
- The first collision pass already runs in a helper, and a drag goes without the test until it answers.
- Every surveyed model brings a kept first collision pass and kept pivots (191 and 190 files in `data/collisions/` and `data/pivots/`). A file the user opens has neither, and pays for both at every opening.
- ARCHITECTURE's step 8 says the viewer still reads its shapes copy by copy, where the check reads each part and colour once (decision 235: on the 42100, 4 s where 42). To be confirmed on `preview`.
- The headless reading of the four models measured above took 2 to 12 s with their shapes. Its split was not taken.

The candidates:

1. **Shapes read once for each part and colour in the viewer**, as in the check.
2. **Show first, play second.** The model drawn and the camera free as soon as the shapes are in; the mechanism after, with the panel saying when the model can be played with.
3. **The first collision pass and the touches kept in the browser** for a model with no kept file, under the key the kept files use. A second opening of the same file then skips the pass.
4. **The mechanism as built kept**, in a file for a surveyed model and in the browser for any other, under a key that also holds the code's digest, the roles and the connection table, so that a change to any of them makes it afresh. Only if the measure shows the reading itself is a large share.
5. **More of the surveyed sets packed for the site**, as Kinebrick's own 52 models are, if they are to open there. It trades the site's size for every visitor's first opening, so it is Erik's to decide.

The aims are set once the split is measured. A first guess, to be corrected: a second opening of a model of 1,500 parts is ready to play in under two seconds on this Mac.

## The gate, for each stage

The plan's own gate holds for stages 1 and 2: the type check, the tests, the check by name, the full check with the ratchet, a fixture that fails without the change, and no new constant without a test. Beyond it:

| Stage | Proved by | Measured by |
|---|---|---|
| 1 | The compare run: no stop differs | `hinge.ts`, the browser drag measure |
| 2 | Compare mode: no pose differs beyond rounding | The same |
| 3 | `feel.ts`'s tests; the sweep unchanged with it off | Erik, on the preview site |
| 4 | As 3 | As 3 |
| 5 | Every model's mechanism the same to the last bit (`npm run digest`), kept or made afresh | The load split, first opening and second |

## The aims in one place

| | Today | Aim |
|---|---|---|
| A lone hinge's step, 8448 rear deck | 6.5 to 14 ms | Under 1 ms |
| Its grab | 17 to 67 ms, first step to 189 ms | Under one frame |
| A quarter turn in half a second, 1,300 parts | Does not hold 60 frames a second | Holds it, lag under one frame |
| A door let go mid-swing | Stops dead | Settles within half a second |
| A wheel flicked | Stops dead | Runs down over seconds |
| Second opening of a 1,500 part model | Not measured | Set after stage 0 |

## Open questions

For the orchestrator:

1. **Same code for the check and the viewer in stages 1 and 2**, as the working set was built (decision 266), or the viewer alone at first? This plan assumes the same code, with the compare runs as its proof.
2. **Where a clear range ends**, whether to keep today's stop exactly or to take the finer sweep's, where the two differ. It is decision 432's question from another side.
3. **How the lone test sits with the working set.** A lone joint's set is one column; the fast path may be a special case of it and not a second path.
4. **Whether the coast needs the drag's holds kept**, or can let go and coast on the motor's own.

For Erik:

5. **The decay times and the pull's lag**, by eye.
6. **Whether a click on a hinge should swing it** to its other end. BrickReseller does it; it is not in this plan.
7. **How strong the two glows are**, and whether the part under the pointer should still stand out at all.
8. **More sets packed for the site** (stage 5, candidate 5).

## Has anyone else built a position-based solver for LEGO?

None was found in a web search on 7 December. That is not proof there is none.

- **Sim Studio** (`github.com/WorketeWorks/SimStudio-LEGO-Technic-Physics-Simulator`, MIT): a browser editor and simulator for Technic mechanisms. Its solver is Rapier, a general rigid-body engine, not a position-based one of its own.
- **BrickSim** (Carnegie Mellon, arXiv 2603.16853): bricks snapping together and falling apart, for robots, on PhysX with its own model of the snap fit. No gears or wheels yet.
- **LegoTechnicSimulation** and **TechnicBrickPower**, already in CLAUDE.md: export to Blender or MuJoCo, and gear ratios only.
- General XPBD libraries for three.js exist (`markeasting/THREE-XPBD`); none is about LEGO.

So BrickReseller's is the only one found that is written for LEGO, and it is a hybrid: its gears do not go through it.

## To run the measures again

```bash
npx tsx scripts/perf/hinge.ts
```

```bash
npx tsx scripts/perf/hinge.ts 8448-1:9 956-1:7 --steps 60
```

A set and its function's number from 1; only Kinebrick's own models, whose packed files give the shapes.
