# [Kinebrick Play](https://erik-larsen.github.io/kinebrick/)
*Animate LEGO automatically from the parts themselves, with no hand-made animations.*

![LEGO set 956, Auto Chassis, from 1978, steered halfway to full lock with its rear axle kept turning at 10 rpm: the red, yellow and blue chassis drives round in a circle, its front wheels turned, its four-cylinder engine's pistons running and its rear tyres skidding round the bend](media/auto-chassis.webp)

A web [viewer](https://erik-larsen.github.io/kinebrick/?model=956-Auto+Chassis&turn=354,-93.9&autospin=451&rpm=21) that enables LEGO [models](https://erik-larsen.github.io/kinebrick/?model=852-Helicopter&autospin=143&rpm=186) to [move](https://erik-larsen.github.io/kinebrick/?model=855-Mobile+Crane&autospin=313,cw&rpm=98) as they were [designed](https://erik-larsen.github.io/kinebrick/?model=8448-Super+Car-V8+engine&autospin=115,cw&rpm=171&option=focus). Open any model (.ldr, .mpd, .io) and drag its parts or set it moving continuously.

Kinebrick is also documenting all functions of LDraw Official Model Repository (OMR) models and correcting mistakes in these files.  See the [Mechanism catalog](docs/mechanisms/README.md) and [Per-set data](ARCHITECTURE.md#per-set-data) for further details.

The project is currently working its way through Technic models.  Long term goal is to be able to handle every Lego set with movement of any sort.


## How it works

To see how to build and run Kinebrick locally and get development details, see [DEVELOPER.md](DEVELOPER.md). For a deeper technical dive, see [ARCHITECTURE.md](ARCHITECTURE.md).

Kinebrick is built using other projects.  See [Credits](#credits) and [Data sources and licenses](#data-sources-and-licenses).  A list of [related projects](#related-projects) is also available.


## Models

### Official Models

A sampling of working sets from the [LDraw Official Model Repository](https://library.ldraw.org/omr), from older to newer.

<table>
<tr>
<td align="center" valign="top" width="33%"><a href="https://erik-larsen.github.io/kinebrick/?model=852-Helicopter&rpm=135&autospin=143"><img src="media/thumbs/852-helicopter.webp" width="260" alt="852 Helicopter"></a><br><b><a href="https://erik-larsen.github.io/kinebrick/?model=852-Helicopter&rpm=135&autospin=143">852 Helicopter</a></b><details><summary>Details</summary><i>1977</i><br>A crank drives both rotors; the pilots’ levers slide the swashplate up and down, pitching the blades.</details></td>
<td align="center" valign="top" width="33%"><a href="https://erik-larsen.github.io/kinebrick/?model=854-Go+Kart&rpm=54&turn=155,60&autospin=323"><img src="media/thumbs/854-go-kart.webp" width="260" alt="854 Go-Kart"></a><br><b><a href="https://erik-larsen.github.io/kinebrick/?model=854-Go+Kart&rpm=54&turn=155,60&autospin=323">854 Go-Kart</a></b><details><summary>Details</summary><i>1978</i><br>Steers on turntables through a universal joint; rolling it runs its one-cylinder engine.</details></td>
<td align="center" valign="top" width="33%"><a href="https://erik-larsen.github.io/kinebrick/?model=855-Mobile+Crane&rpm=79&autospin=313,cw"><img src="media/thumbs/855-mobile-crane.webp" width="260" alt="855 Mobile Crane"></a><br><b><a href="https://erik-larsen.github.io/kinebrick/?model=855-Mobile+Crane&rpm=79&autospin=313,cw">855 Mobile Crane</a></b><details><summary>Details</summary><i>1978</i><br>The cab slews, the boom luffs, the outriggers slide out, and the winch winds the hook up on its string.</details></td>
</tr>
<tr>
<td align="center" valign="top" width="33%"><a href="https://erik-larsen.github.io/kinebrick/?model=952-Tractor&turn=68,141.6&autospin=252"><img src="media/thumbs/952-tractor.webp" width="260" alt="952 Tractor"></a><br><b><a href="https://erik-larsen.github.io/kinebrick/?model=952-Tractor&turn=68,141.6&autospin=252">952 Tractor</a></b><details><summary>Details</summary><i>1978</i><br>Big driving rear wheels, steering through a universal joint, and a hitch raised by a lever.</details></td>
<td align="center" valign="top" width="33%"><a href="https://erik-larsen.github.io/kinebrick/?model=956-Auto+Chassis&turn=354,-67.2&autospin=453"><img src="media/thumbs/956-auto-chassis.webp" width="260" alt="956 Auto Chassis"></a><br><b><a href="https://erik-larsen.github.io/kinebrick/?model=956-Auto+Chassis&turn=354,-67.2&autospin=453">956 Auto Chassis</a></b><details><summary>Details</summary><i>1978</i><br>Rolling it runs a four-cylinder engine; rack and tie-rod steering.</details></td>
<td align="center" valign="top" width="33%"><a href="https://erik-larsen.github.io/kinebrick/?model=856-Bulldozer&autospin=51,cw"><img src="media/thumbs/856-bulldozer.webp" width="260" alt="856 Bulldozer"></a><br><b><a href="https://erik-larsen.github.io/kinebrick/?model=856-Bulldozer&autospin=51,cw">856 Bulldozer</a></b><details><summary>Details</summary><i>1979</i><br>Runs on two chain tracks, and turns by skidding them.</details></td>
</tr>
<tr>
<td align="center" valign="top" width="33%"><a href="https://erik-larsen.github.io/kinebrick/?model=950-Fork+Lift&turn=178,101.2&autospin=188,cw&rpm=28"><img src="media/thumbs/950-fork-lift.webp" width="260" alt="950 Fork-Lift Truck"></a><br><b><a href="https://erik-larsen.github.io/kinebrick/?model=950-Fork+Lift&turn=178,101.2&autospin=188,cw&rpm=28">950 Fork-Lift Truck</a></b><details><summary>Details</summary><i>1979</i><br>A crank runs the forks up the mast on racks; it steers through a crown gear.</details></td>
<td align="center" valign="top" width="33%"><a href="https://erik-larsen.github.io/kinebrick/?model=858-Auto+Engines-2-Cycle+Engine&rpm=100&autospin=20"><img src="media/thumbs/858-auto-engines-2-cycle-engine.webp" width="260" alt="858 2-Cycle Engine"></a><br><b><a href="https://erik-larsen.github.io/kinebrick/?model=858-Auto+Engines-2-Cycle+Engine&rpm=100&autospin=20">858 2-Cycle Engine</a></b><details><summary>Details</summary><i>1980</i><br>One piston, run by a hand wheel on a rubber band.</details></td>
<td align="center" valign="top" width="33%"><a href="https://erik-larsen.github.io/kinebrick/?model=858-Auto+Engines-Boxer+Engine&rpm=100&autospin=91"><img src="media/thumbs/858-auto-engines-boxer-engine.webp" width="260" alt="858 Boxer Engine"></a><br><b><a href="https://erik-larsen.github.io/kinebrick/?model=858-Auto+Engines-Boxer+Engine&rpm=100&autospin=91">858 Boxer Engine</a></b><details><summary>Details</summary><i>1980</i><br>Six pistons, three a side; rubber bands turn its fan.</details></td>
</tr>
<tr>
<td align="center" valign="top" width="33%"><a href="https://erik-larsen.github.io/kinebrick/?model=858-Auto+Engines-Inline+Engine&rpm=100&autospin=43"><img src="media/thumbs/858-auto-engines-inline-engine.webp" width="260" alt="858 Inline Engine"></a><br><b><a href="https://erik-larsen.github.io/kinebrick/?model=858-Auto+Engines-Inline+Engine&rpm=100&autospin=43">858 Inline Engine</a></b><details><summary>Details</summary><i>1980</i><br>Three pistons, and a camshaft whose pins lift push rods that tip the valves.</details></td>
<td align="center" valign="top" width="33%"><a href="https://erik-larsen.github.io/kinebrick/?model=858-Auto+Engines-V-6+Engine&rpm=100&autospin=133"><img src="media/thumbs/858-auto-engines-v-6-engine.webp" width="260" alt="858 V-6 Engine"></a><br><b><a href="https://erik-larsen.github.io/kinebrick/?model=858-Auto+Engines-V-6+Engine&rpm=100&autospin=133">858 V-6 Engine</a></b><details><summary>Details</summary><i>1980</i><br>Six pistons in two banks in a V; rubber bands turn its fan.</details></td>
<td align="center" valign="top" width="33%"><a href="https://erik-larsen.github.io/kinebrick/?model=8448-Super+Car-V8+engine&rpm=100&autospin=89,cw&option=focus"><img src="media/thumbs/8448-super-car-v8-engine.webp" width="260" alt="8448 V8 engine"></a><br><b><a href="https://erik-larsen.github.io/kinebrick/?model=8448-Super+Car-V8+engine&rpm=100&autospin=89,cw&option=focus">8448 V8 engine</a></b><details><summary>Details</summary><i>1999</i><br>Eight pistons in two banks on a flat-plane crankshaft.</details></td>
</tr>
<tr>
<td align="center" valign="top" width="33%"><a href="https://erik-larsen.github.io/kinebrick/?model=8880-Super+Car&autospin=1401&turn=894,167.3"><img src="media/thumbs/8880-super-car.webp" width="260" alt="8880 Super Car"></a><br><b><a href="https://erik-larsen.github.io/kinebrick/?model=8880-Super+Car&autospin=1401&turn=894,167.3">8880 Super Car</a></b> · WIP<details><summary>Details</summary><i>1994</i><br>Four-wheel drive through three differentials, four-wheel steering, a four-speed gearbox and a V8.</details></td>
<td align="center" valign="top" width="33%"><a href="https://erik-larsen.github.io/kinebrick/?model=8448-Super%20Car"><img src="media/thumbs/8448-super-car.webp" width="260" alt="8448 Super Street Sensation"></a><br><b><a href="https://erik-larsen.github.io/kinebrick/?model=8448-Super%20Car">8448 Super Street Sensation</a></b> · WIP<details><summary>Details</summary><i>1999</i><br>1290 parts. It loads, but doesn’t move as it should yet.</details></td>
</tr>
</table>

### Your own model

Load your own models with **Open a model file…** at the top of the model menu, or drop an LDraw file (`.ldr`, or `.mpd` with submodels) or a BrickLink Studio file (`.io`) anywhere on the page. Kinebrick fetches the parts it uses from [its copy of the LDraw parts library](https://github.com/erik-larsen/ldraw) and works out the mechanism as it does for its own models.

Your file stays in your browser; nothing is uploaded. The browser keeps it so the page can reload with it (the address names it, as `file=`), so a link to it only works in that browser. On your own computer, with `npm run dev` running, `file=` can also name a file in the checkout that the browser doesn't keep, such as `?file=omr/8081-1+Extreme+Cruiser.mpd`.

### Limitations

Kinebrick knows the moving parts of its own models and the most common ones in the OMR's Technic sets, but not every part yet. The panel lists any part it has no connection data for (marked ⚠, as loose parts are); any moving part it can't move yet, such as shock absorbers, pneumatics and some gears and tyres, with what it doesn't do ("doesn't mesh", "doesn't roll"); and any file the parts library hasn't got, which isn't drawn: usually a part LDraw hasn't made official yet, which the model file didn't bring along.

## Viewer

Everything happens in the 3D view: drag parts with the mouse or a finger. A part only moves the ways its mechanism allows, and everything connected follows. With [Hints](#options) on, pressing a part shows how it can move, with an arc for turning or an arrow for pushing. Dragging empty space turns the camera.

| Do this | And |
|---|---|
| Hover over a part | A label gives its number, name, role and body, and with [Hints](#options) on it glows yellow, the rest of its body faintly (a link of a track or chain with its whole loop). A drag, a freeze or a spin on any link of a track acts on the track. Not while you're turning, panning or zooming the view. |
| Drag a part that spins on an axle (a gear, a crank, a wheel) | It turns like a knob, following the pointer round its axle. |
| Drag any other part (a frame, a piston, a rack, a linkage's middle beam) | It's pushed along the way it can move: a car rolls, a piston turns its crank (except at dead centre, top and bottom of its stroke). |
| Drag a gearbox's driving ring | It clicks into the nearest gear. |
| Drag a gear lever (the 8880 Super Car's, by its knob) | It clicks into the place in its gate nearest the pointer, sliding the driving ring it moves into that gear; in the middle, neutral. One that slides the shaft it rides on (the 956 Auto Chassis's) clicks it from one gear to the other. |
| Ctrl-click a part that spins on an axle | It keeps turning on its own, like a motor, counter-clockwise as you look at it, at the **Spin speed** set on the title card (whole rpm, 15 unless set). When it gets as far as it can go (it runs into something, or a slide or rack reaches its end), it turns back, so a crane's hook goes up and down for as long as you leave it. Ctrl-click it again to reverse, a third time to stop. The controls at the lower right of the title card work it too. The box holds the spin speed: type a speed in it, or click **−** or **+** either side to change it by 10. **Pause** makes the part wait and becomes **Play**, which makes it go on (it stays the part chosen), and **Reverse** turns it the other way; both are grey until a part is kept turning. One part turns at a time, and the camera follows the model while it turns. The address keeps it too ([Auto spin](#options)), so a link to the page shares the animation. |
| Ctrl-click any other part (a frame, a rack, a piston) | It keeps moving the way a drag would push it, starting away from you, at a tenth of the model's size that way each second, and turns back where it can go no further, so a rack runs to and fro and a car keeps rolling. Ctrl-click it again to reverse, a third time to stop, as for a part that spins. |
| Drag a part that can't move at all (a door on friction hinges) | If friction pins hold it, Kinebrick lets the fewest of them turn that the part needs to move, and says how many; then drag it again. Those pins can turn until **Reset**. Kinebrick reads a model with every friction pin holding its parts rigid, as glue would, since most of them are there to hold the model together; it reads them all as able to turn only if nothing could move otherwise. |
| Hold Shift and drag a part fixed to a frame that can roll (a car's door) | A plain drag pushes the car; with Shift held, Kinebrick lets the friction pins turn that hold the part to the frame, as above. If more than friction pins hold it, it says so. A touch screen has no Shift, so there such parts stay held. |
| Hold Shift and press a part that a drag turns along with more (a crane's cab door, which turns the cab) | Friction pins may hold it in that bigger body. With Shift held, Kinebrick lets turn those that hold it there; drag it again and it moves on its own. If more than friction pins hold it, or nothing but its joints, it says so. A plain drag is as before. |
| Hold Shift and press a part that no friction pin holds, where it could slide on its axle (a lock bar, a wheel) | It can slide along its axle: drag it along. Shift on it again takes that back, and it turns on its axle as before. Reset takes back every slide too. |
| Alt-click (Option-click on a Mac) a part | Its body is frozen until you Alt-click it again, or click **Unfreeze all** in the Options panel. Useful where a mechanism can move more than one way: freeze a differential's input, and turning one output turns the other the opposite way. A frozen part that turns on an axle doesn't turn against what that axle turns in: a gear on an axle that turns in another part, frozen, stops the axle too, and a frozen wheel on a steered knuckle stops rolling but still steers. |
| Click **Reset**, the last button on the title card | The model goes back as it was loaded, any motor stops, every friction pin holds again, and the camera goes back to where it started. |
| Click the moon on the title card, left of the GitHub mark | The background, light as the page opens, turns black (the dark theme). Click it again for light. The browser remembers your choice. |

Parts a drag doesn't need stay put: pushing a car leaves its steering alone. Motion stops where parts would collide, at the end of a slide or rack, or at the ground, and with [Hints](#options) on the parts in the way flash red. A part that can't move at all says why (jammed, a worm driven from its gear, no wheels, too much [tyre scrub](#options)). Gears a drag brings together mesh from then on; gears it draws apart stop. With Hints on, outlines show status: cyan frozen, green kept turning; magenta marks what the address points at, and with Warnings on, red a loose part. The **Stats** card, at the top right, shows the model's counts, any warnings, and how far each body has moved and each wheel has rolled.

### Options

| Option | In the address | What it does |
|---|---|---|
| **Body colours** | `option=bodycolours` | Each body in its own colour instead of the parts' LEGO colours, the frame grey. |
| **Joint axes** | `option=axes` | Each joint's axis as a thin pink rod. |
| **Gear contacts** | `option=contacts` | A pink dot where each pair of gears' teeth meet. |
| **Drivetrain focus** | `option=focus` | Only what a drag or a part kept turning moves draws solid, everything else see-through, so turning a car's steering wheel shows just its steering (the wheel, its column and universal joints, the rack, tie rods and wheels) and rolling it just its wheels and drivetrain. A part counts if it moves against the frame, so a car's frame and what it carries stay see-through as it rolls. Until the next drag or spin moves something, the last one's stay solid; Reset shows everything again. |
| **Warnings** | Off unless `option=warnings` | The warnings drawn on the model. A part with a steady red outline and a ⚠ pinned to it is loose: it is attached to nothing as Kinebrick reads the model, so it only rides along with the body it touches, or with the part nearest to it. Unticked, none of this is drawn; the Warnings list in the Stats card still names the loose parts. The red flash of two parts that would have run into each other comes with [Hints](#options). An address with the older `option=symbols` or `option=status` still works: both mean `option=warnings`. |
| **Hints** | Off unless `option=hints` | What the pointer is on glows yellow, the rest of its body faintly (a link of a track or chain with its whole loop), and what a drag of it carries glows faintly too; pressing a part shows how it can move, an arc for turning, an arrow for pushing or sliding; a frozen part has a cyan outline, a part kept turning a green one, and two parts that would have run into each other flash red. Unticked, nothing is drawn but the model in its own colours: no glow, no arc or arrow, no outline for these. The pointer's look, the hover label, the messages in the panel and the other options are the same either way. |
| **Spin speed** | `rpm=60` | How fast Ctrl-click turns a part, in whole revolutions per minute. It's 15 unless set, and switching model goes back to 15. It is set on the title card, not in the Options panel: in the box, from 1 to 300, or by 10 with the buttons either side of it. |
| **Auto spin** | `autospin=271`, or `autospin=271,cw` | A part kept turning from the moment the page opens, as if Ctrl-clicked, by its place in the model file: the number the hover label gives it (counting from 0, submodels flattened). It turns counter-clockwise as seen from where the camera starts, or with `,cw` clockwise; a part kept moving rather than turning starts away from where the camera starts, or with `,cw` towards it. Ctrl-click, Reverse and Stop keep it up to date, so copying the address shares the animation. Switching model drops it. With `,paused` last (`autospin=271,paused`) the part is chosen and outlined but waits, as after the pause button; pausing keeps the address up to date. |
| **Turned parts** | `turn=155,60`, again for each part: `turn=155,60&turn=12,-30` | Parts turned as the page opens, each as if dragged, by its place in the model file (as for Auto spin) and how many degrees, counter-clockwise as seen from where the camera starts, or clockwise if negative, one after another before Auto spin starts. Dragging a part like a knob keeps it up to date, so copying the address shares how you've set the model (a car's steering, say); Reset clears it. Switching model drops it. |
| **Shown parts** | `show=182,183` | Parts outlined in magenta from the moment the page opens, whether they can move or not, each by its place in the model file (as for Auto spin). The camera starts close to them. For a link that points at a part: "this beam is pinned at both ends". |
| **Turning friction pins** | `free=1086,1087` | Friction pins that can turn from the moment the page opens, each by its place in the model file (as for Auto spin), as if a drag of a part they held had let them turn. Such a drag keeps it up to date, so a link plays back the turns of a part only they held; Reset clears it. Switching model drops it. |
| **Tyre scrub** | `scrub=10` | How far tyres may slide sideways, as a percentage of how far they roll. It's 10% unless the model says otherwise ([Settings in a model file](#settings-in-a-model-file)), and switching model goes back to the new model's own. More lets a car whose steering is far from every wheel turning round one centre roll at bigger steering angles; too much would let a car with no steering at all turn. A motion that needs more raises it, to what it needs and 2 points over, up to 30%. |
| **Lift off the ground** | `lifted=1` | The model held up in the hand. No tyre touches the ground and the frame stays where it is, so the wheels turn freely: dragging a car's wheel turns that wheel and what it drives, and never rolls the car. Freeze a differential's input (Alt-click), and turning one wheel turns the other the opposite way, which on the ground would need the car to pivot on the spot. Parts frozen stay frozen when it's ticked or unticked. |
| **Pushes keep pivots still** | On unless `pushstill=off` | Pushing a part that hangs on a hinge, along the way the hinge lets it go, moves only what that hinge moves: the pivots its arm hangs from stay where they are, as friction holds them. Pushing a loader's bucket along its travel tips the bucket and leaves the loader's turntable and steering alone. A push that starts across that way moves the pivots, as before, so pushing a crane's boom sideways still turns the crane. Not in the Options panel. |
| **Pushes stop at slides' ends only where they must** | On unless `pushends=off` | A push step that would take a slide (a cylinder, a shock absorber) past an end of its travel holds that slide for the step and takes the step again, as long as the part pushed still goes the way it went. Pushing a backhoe's boom up, with the stick's cylinder built fully in, raises the boom and leaves the stick's cylinder in, where before the push did not move. A slide the push itself drives to its end still stops it there. Not in the Options panel. |
| **Pushes leave slides at their ends** | On unless `pushends=off` | A push whose step would take a slide (a cylinder, a shock absorber) further past the end of its travel it already rests at holds that slide at its end for the step and takes the step again, where the part pushed still goes the way it went. Pushing a backhoe's boom up, with the stick's cylinder built fully in, raises the boom and leaves the stick alone, where before the push did not move. Not in the Options panel. |
| **The air held** | On unless `airheld=off` | A pneumatic cylinder is held where it stands by the air in it, as long as its valve's lever stands in the middle: a drag of it, or of what it moves, says so. A valve's lever turned down or up (by a drag, which clicks it into its place) drives the cylinders its place feeds, out or in, at 20 LDU a second, until each reaches its end or is blocked; back in the middle, they hold where they are. A valve fed through another (the 8110's crane valves, behind the red lever by its gearbox) drives only while that one gives it air. The pump need not be worked: pressure is not modelled. |

For example, `?model=8448-Super%20Car-V8%20engine&option=bodycolours,axes&rpm=60` opens the V8 with body colours and joint axes on, spinning at 60 rpm.

#### Settings in a model file

A model file can carry Kinebrick's own settings as LDraw meta-commands, which other LDraw programs skip. `0 !KINEBRICK SCRUB [percent=16]` in its main file sets its tyre scrub (the 854 Go-Kart has it: its front wheels turn alike, and at full lock its tyres scrub more than 10%). `0 !KINEBRICK SLIDE [part=3737.dat] [at=0 -147.6 -108.5] [dir=0 0 -1] [positions=0,20]` lets a part slide, with whatever turns on it, between those click positions, in LDU that way from where it's built (the 956 Auto Chassis's input shaft, which its gear lever slides from one gear to the other). A real LEGO set's lines are kept in its file in [data/sets/](data/sets/README.md), by its name in `models/`, rather than edited into its model file: `npm run data` puts them there, so a fresh copy from the OMR gets them too.


## Credits
- **[Roland Melkert's LDCad](https://www.melkert.net/LDCad)** provides the [shadow library](https://github.com/RolandMelkert/LDCadShadowLibrary) to specify the location of each part's studs, holes and axles, and its path data specifies where a chain, track or string runs.
- **[LDraw's](https://www.ldraw.org)** parts library gives every part its shape, and its [Official Model Repository](https://library.ldraw.org/omr) provides official LEGO sets.
- **[LSynth](https://wiki.ldraw.org/wiki/LSynth)** draws the flexible hoses, cables and ropes in many OMR models, and Kinebrick reads its ropes as winch strings.
- **[Three.js's LDraw loader](https://threejs.org/examples/#webgl_loader_ldraw)** renders models in the browser.


## Related Projects

| Project | What it does | How Kinebrick differs |
|---|---|---|
| [Kinebrick Studio](https://youtube.com/@fhareide) | Desktop LDraw editor by fhareide, written in Rust, that solves motion as you build: chains, strings and shock absorbers, gears and mechanisms you can drive while building, and a simulation mode with forces. Mainly aimed at GBCs, and about to go public in beta. | Runs in a browser with nothing to install, and is a viewer, not an editor. No forces yet. |
| [SR 3D Builder](https://wiki.ldraw.org/wiki/Sr3d) | Windows LEGO CAD that could animate gears, hinges and pistons. Discontinued, and its own website is gone, so this links to the LDraw wiki. | Runs in a browser, and is a viewer, not a CAD program. |
| [LDCad](https://www.melkert.net/LDCad) | LEGO CAD whose animations are written by hand in Lua for each model. | Works out how a model moves from its parts, with nothing written by hand. Kinebrick uses LDCad's shadow library for its connection points. |
| [TechnicBrickPower gear calculator](https://www.eurobricks.com/forum/forums/topic/186656-new-technic-gear-ratio-calculator-tool) | Web tool that finds the gear trains in an LDraw file and shows their ratios. | Covers the whole mechanism, not only gears (axles, pins, pistons, steering, wheels on the ground), and moves it live as you drag. |
| [yoff/LegoTechnicSimulation](https://github.com/yoff/LegoTechnicSimulation) | Python tool that finds bodies, joints and gear meshes in an LDraw file and exports them to Blender or MuJoCo. | Closest in approach: both find connection points from LDraw primitives. Kinebrick solves and animates in the browser instead of exporting to another program. LTS code can't be reused directly: it's Python and has no license. |

## Data sources and licenses

| Source | Used for | License |
|---|---|---|
| [LDraw parts library](https://library.ldraw.org) | Part shapes and connection primitives; the packed models in `packed/` include the parts they use, and models you open yourself fetch theirs from [a copy published beside Kinebrick](https://github.com/erik-larsen/ldraw) | CC BY 4.0 |
| [three.js](https://threejs.org) | Rendering and LDraw loading | MIT |
| [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) | Fast tests of whether two parts' shapes overlap | MIT |
| [LDCad shadow library](https://github.com/RolandMelkert/LDCadShadowLibrary) | Connection points in the [connection table](ARCHITECTURE.md#the-connection-table) | CC BY-SA 4.0 |
| [LDraw Official Model Repository](https://library.ldraw.org/omr) | The real LEGO sets in `models/`: 852 Helicopter by Allard van Efferen; 854 Go-Kart by Stefan Frenz; 855 Mobile Crane and 856 Bulldozer by Marc Giraudet; 950 Fork-Lift Truck by Merlijn Wissink; 952 Tractor by Nathan Perry; 956 Auto Chassis by N. W. Perry; the 858 Auto Engines' four engines by Takeshi Takahashi; 8880 Super Car, and 8448 Super Street Sensation and its V8 engine, by Orion Pobursky | CC BY 2.0 (CCAL 2.0) |

## License

The code is [MIT](LICENSE). The connection table is derived from the LDCad shadow library, so it is shared under the same license, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The real LEGO set models are from the LDraw Official Model Repository, by the authors listed above, under [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/).
