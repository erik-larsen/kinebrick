# Errors found in LDraw models of LEGO Technic sets

[Kinebrick Play](https://github.com/erik-larsen/kinebrick) is a web LDraw viewer that works out a Technic model's mechanism from where its parts are placed, then lets you turn its gears and levers. To do that it has to decide, for every pin and axle, which hole it sits in, and for every pair of gears, whether they mesh. A part a few LDU out of place shows up as a part that attaches to nothing, or a gear train that doesn't turn.

This page lists the errors Kinebrick has found that way in the LDraw models it uses, so they can be corrected where the models are published. For each one it gives the exact lines, and the correction Kinebrick uses where it has one. Coordinates are in LDU (1 stud = 20 LDU).

| Set | Model | Author | Published on | Errors | Status |
| --- | --- | --- | --- | --- | --- |
| [852-1](#852-1-helicopter) | Helicopter (1977) | Allard van Efferen | LDraw OMR | 1 | Not corrected |
| [858-1](#858-1-auto-engines-inline-and-v-6-engines) | Auto Engines (1980), Inline and V-6 Engines | Takeshi Takahashi | LDraw forum | 2 | Corrected in Kinebrick |
| [8844-1](#8844-1-helicopter) | Helicopter (1981) | Allard van Efferen | LDraw OMR | 4 | 3 of 4 corrected in Kinebrick |
| [8848-1](#8848-1-power-truck) | Power Truck (1981) | Allard van Efferen | LDraw OMR | 1 | Not corrected |
| [8849-1](#8849-1-tractor) | Tractor (1986) | Stefan Frenz | LDraw OMR | 1 | Corrected in Kinebrick |
| [8854-1](#8854-1-power-crane) | Power Crane (1989) | Stefan Frenz | LDraw OMR | 1 | Not corrected |
| [8880-1](#8880-1-super-car) | Super Car (1994) | Orion Pobursky | LDraw OMR | 4 | Corrected in Kinebrick |
| [42093-1](#42093-1-chevrolet-corvette-zr1) | Chevrolet Corvette ZR1 (2019) | Philippe Hurbain | LDraw OMR | 1 | Not corrected |
| [10001-1](#10001-1-metroliner) | Metroliner (2001) | Zoltán Kéri | LDraw OMR | 3 | Corrected in Kinebrick |
| [950-1](#950-1-fork-lift) | Fork Lift (1979) | Merlijn Wissink | LDraw OMR | 1 | Corrected in Kinebrick |

## 852-1 Helicopter

| | |
| --- | --- |
| Set | 852 Helicopter, 1977 (954 Sky Copter in the US) |
| Model | Reconnaisance Helicopter, `852-1.mpd` (an Official Model) |
| Author | Allard van Efferen (rabbitdesign.nl) |
| Licence | CCAL 2.0 (CC BY 2.0) |
| Original | [LDraw Official Model Repository, set 1181](https://library.ldraw.org/omr/sets/1181) |
| In Kinebrick | Used as published, not corrected: [`models/852-Helicopter.mpd`](../models/852-Helicopter.mpd) |

### The model's name is misspelt (not corrected)

The OMR lists the model as "Reconnaisance Helicopter". "Reconnaissance" has a double s, and the name on the set's box is just Helicopter.

## 858-1 Auto Engines: Inline and V-6 Engines

| | |
| --- | --- |
| Set | 858 Auto Engines, 1980. The set builds four engines, each a model of its own; two of the four files have errors. |
| Models | `858-1 - Auto Engines - Inline Engine.mpd` (the A-model) and `858-1 - Auto Engines - V-6 Engine.mpd` |
| Author | Takeshi Takahashi [RainbowDolphin] |
| Licence | CCAL 2.0 (CC BY 2.0) |
| Original | Posted to the LDraw forum thread [Lego Technic 1980](https://forums.ldraw.org/thread-26887.html): the inline engine on 18 February 2024, the V-6 on 23 February 2024. Not on the OMR. |
| In Kinebrick | Both corrected: [`models/858-Auto Engines-Inline Engine.mpd`](../models/858-Auto%20Engines-Inline%20Engine.mpd) and [`models/858-Auto Engines-V-6 Engine.mpd`](../models/858-Auto%20Engines-V-6%20Engine.mpd) |

### Inline engine: the camshaft is 2 LDU from its hole (corrected in Kinebrick)

The camshaft is placed 62 LDU from the crankshaft instead of 60, 2 LDU off the hole it runs in. The 24 tooth gears (3648a) that drive it from the crankshaft mesh at 60 LDU, the sum of their pitch radii, so at 62 they miss and the camshaft doesn't turn. Kinebrick found this because the engine's gear train wouldn't mesh. Moving the camshaft back 2 LDU puts it in its hole, and its gears mesh.

In `858-1 - Engine housing.ldr`, the line placing `858-1 - Camshaft.ldr`, just after the crankshaft's:

```diff
  1 1 -100 -38 20 1 0 0 0 0 1 0 -1 0 858-1 - Crankshaft.ldr
- 1 1 20 -38 -42 1 0 0 0 0 1 0 -1 0 858-1 - Camshaft.ldr
+ 1 1 20 -38 -40 1 0 0 0 0 1 0 -1 0 858-1 - Camshaft.ldr
```

### V-6 engine: the cylinder banks hang a stud too far in (corrected in Kinebrick)

Each bank of three cylinders (`858-1 - Cylinder block 1.ldr` and `2`) hangs from 1 x 4 Technic bricks (3701), but is placed a stud too far in on them, flush with them. So the banks lean 102° apart instead of about 86°, the crankshaft's gears are built into both banks, and the pistons run into the taps at the cylinders' ends. Kinebrick found this because the crank wouldn't turn: about a sixteenth of a turn either way, parts ran into each other. With each bank a stud further out on those bricks (and the feet under them), nothing overlaps.

That stud is inferred. The instructions' scans (Peeron, 8858-2) and photos of the real engine show how the banks hang, but are too coarse to show it. It's the placement where everything fits, its V is about 90°, as Technicopedia describes the engine, and the crankshaft sits as far from each bank as on the boxer engine.

In `858-1 - Engine housing.ldr`, the banks, each moved and tilted:

```diff
- 1 0 20 0 -60 1 0 0 0 0.777146 0.62932 0 -0.62932 0.777146 858-1 - Cylinder block 1.ldr
- 1 0 220 0 60 1 0 0 0 0.777146 -0.62932 0 0.62932 0.777146 858-1 - Cylinder block 2.ldr
+ 1 0 20 -14.567764 -73.703293 1 0 0 0 0.685165 0.728388 0 -0.728388 0.685165 858-1 - Cylinder block 1.ldr
+ 1 0 220 -14.567764 73.703293 1 0 0 0 0.685165 -0.728388 0 0.728388 0.685165 858-1 - Cylinder block 2.ldr
```

In `858-1 - Cylinder block 1.ldr`, the bricks it hangs from, and its feet, a stud along:

```diff
- 1 1 0 -10 -20 0 0 1 0 1 0 -1 0 0 3701.dat
- 1 1 60 -10 -20 0 0 1 0 1 0 -1 0 0 3701.dat
- 1 1 120 -10 -20 0 0 1 0 1 0 -1 0 0 3701.dat
- 1 1 180 -10 -20 0 0 1 0 1 0 -1 0 0 3701.dat
+ 1 1 0 -10 0 0 0 1 0 1 0 -1 0 0 3701.dat
+ 1 1 60 -10 0 0 0 1 0 1 0 -1 0 0 3701.dat
+ 1 1 120 -10 0 0 0 1 0 1 0 -1 0 0 3701.dat
+ 1 1 180 -10 0 0 0 1 0 1 0 -1 0 0 3701.dat
  ...
- 1 14 60 14 -50 1 0 0 0 1 0 0 0 1 3005.dat
- 1 14 120 14 -50 1 0 0 0 1 0 0 0 1 3005.dat
- 1 14 180 14 -50 1 0 0 0 1 0 0 0 1 3005.dat
- 1 14 110 38 -50 1 0 0 0 1 0 0 0 1 3008.dat
+ 1 14 60 14 -30 1 0 0 0 1 0 0 0 1 3005.dat
+ 1 14 120 14 -30 1 0 0 0 1 0 0 0 1 3005.dat
+ 1 14 180 14 -30 1 0 0 0 1 0 0 0 1 3005.dat
+ 1 14 110 38 -30 1 0 0 0 1 0 0 0 1 3008.dat
```

In `858-1 - Cylinder block 2.ldr`, the same, the other way:

```diff
- 1 1 0 -10 20 0 0 1 0 1 0 -1 0 0 3701.dat
+ 1 1 0 -10 0 0 0 1 0 1 0 -1 0 0 3701.dat
  0 STEP
- 1 1 -60 -10 20 0 0 1 0 1 0 -1 0 0 3701.dat
- 1 4 -120 -10 0 0 0 1 0 1 0 -1 0 0 3700.dat
- 1 4 -180 -10 0 0 0 1 0 1 0 -1 0 0 3700.dat
- 1 4 -150 14 0 1 0 0 0 1 0 0 0 1 3020.dat
+ 1 1 -60 -10 0 0 0 1 0 1 0 -1 0 0 3701.dat
+ 1 4 -120 -10 -20 0 0 1 0 1 0 -1 0 0 3700.dat
+ 1 4 -180 -10 -20 0 0 1 0 1 0 -1 0 0 3700.dat
+ 1 4 -150 14 -20 1 0 0 0 1 0 0 0 1 3020.dat
  ...
- 1 1 -120 -10 40 0 0 1 0 1 0 -1 0 0 3023b.dat
- 1 1 -120 -2 40 0 0 1 0 1 0 -1 0 0 3023b.dat
- 1 1 -120 6 40 0 0 1 0 1 0 -1 0 0 3023b.dat
- 1 14 -120 14 50 1 0 0 0 1 0 0 0 1 3005.dat
- 1 14 -60 14 50 1 0 0 0 1 0 0 0 1 3005.dat
- 1 14 0 14 50 1 0 0 0 1 0 0 0 1 3005.dat
- 1 14 -70 38 50 1 0 0 0 1 0 0 0 1 3008.dat
+ 1 1 -120 -10 20 0 0 1 0 1 0 -1 0 0 3023b.dat
+ 1 1 -120 -2 20 0 0 1 0 1 0 -1 0 0 3023b.dat
+ 1 1 -120 6 20 0 0 1 0 1 0 -1 0 0 3023b.dat
+ 1 14 -120 14 30 1 0 0 0 1 0 0 0 1 3005.dat
+ 1 14 -60 14 30 1 0 0 0 1 0 0 0 1 3005.dat
+ 1 14 0 14 30 1 0 0 0 1 0 0 0 1 3005.dat
+ 1 14 -70 38 30 1 0 0 0 1 0 0 0 1 3008.dat
```

And to follow the banks: in `858-1 - Engine housing.ldr`, the axle through both banks' tops (3708) and its bushes (3713), raised; in `858-1 - Crankshaft.ldr`, the pistons, turned to their cylinders; and in `858-1 - Piston 1.ldr` and `Piston 2.ldr`, the connecting rods (3652), turned to their pistons:

```diff
  858-1 - Engine housing.ldr
- 1 0 130 -106 0 1 0 0 0 1 0 0 0 1 3708.dat
- 1 7 30 -106 0 0 0 -1 0 1 0 1 0 0 3713.dat
- 1 7 230 -106 0 0 0 1 0 1 0 -1 0 0 3713.dat
+ 1 0 130 -111.355287 0 1 0 0 0 1 0 0 0 1 3708.dat
+ 1 7 30 -111.355287 0 0 0 -1 0 1 0 1 0 0 3713.dat
+ 1 7 230 -111.355287 0 0 0 1 0 1 0 -1 0 0 3713.dat
  858-1 - Crankshaft.ldr
- 1 0 50 0 -16 1 0 0 0 -0.544639 -0.838671 0 0.838671 -0.544639 858-1 - Piston 1.ldr
- 1 0 70 0 -16 1 0 0 0 0.793353 -0.608761 0 0.608761 0.793353 858-1 - Piston 2.ldr
- 1 0 110 0 16 -1 0 0 0 0.793353 -0.608761 0 -0.608761 -0.793353 858-1 - Piston 2.ldr
- 1 0 130 0 16 -1 0 0 0 -0.544639 -0.838671 0 -0.838671 0.544639 858-1 - Piston 1.ldr
- 1 0 170 0 -16 1 0 0 0 -0.544639 -0.838671 0 0.838671 -0.544639 858-1 - Piston 1.ldr
- 1 0 190 0 -16 1 0 0 0 0.793353 -0.608761 0 0.608761 0.793353 858-1 - Piston 2.ldr
+ 1 0 50 0 -16 1 0 0 0 -0.497025 -0.867736 0 0.867736 -0.497025 858-1 - Piston 1.ldr
+ 1 0 70 0 -16 1 0 0 0 0.790379 -0.612618 0 0.612618 0.790379 858-1 - Piston 2.ldr
+ 1 0 110 0 16 -1 0 0 0 0.790379 -0.612618 0 -0.612618 -0.790379 858-1 - Piston 2.ldr
+ 1 0 130 0 16 -1 0 0 0 -0.497025 -0.867736 0 -0.867736 0.497025 858-1 - Piston 1.ldr
+ 1 0 170 0 -16 1 0 0 0 -0.497025 -0.867736 0 0.867736 -0.497025 858-1 - Piston 1.ldr
+ 1 0 190 0 -16 1 0 0 0 0.790379 -0.612618 0 0.612618 0.790379 858-1 - Piston 2.ldr
  858-1 - Piston 1.ldr
- 1 7 0 0 60 0 0 1 -0.956305 0.292372 0 -0.292372 -0.956305 0 3652.dat
+ 1 7 0 0 60 0 0 1 -0.972593 0.232515 0 -0.232515 -0.972593 0 3652.dat
  858-1 - Piston 2.ldr
- 1 7 0 0 60 0 0 1 -0.999657 0.0261769 0 -0.0261769 -0.999657 0 3652.dat
+ 1 7 0 0 60 0 0 1 -0.987764 0.155958 0 -0.155958 -0.987764 0 3652.dat
```

## 8844-1 Helicopter

| | |
| --- | --- |
| Set | 8844 Helicopter, 1981 |
| Model | Helicopter, `8844-1.mpd` |
| Author | Allard van Efferen (rabbitdesign.nl) |
| Licence | CCAL 2.0 (CC BY 2.0) |
| Original | [LDraw Official Model Repository, set 1231](https://library.ldraw.org/omr/sets/1231) |
| In Kinebrick | The tail rotor's two shafts and its rubber band corrected, with comments saying how; the chain's gears as published: [`models/8844-Helicopter.mpd`](../models/8844-Helicopter.mpd) |

### The tail drive shaft stands off its two pegs (corrected)

The two connectors 3651 that hold the tail rotor's drive shaft stand 0.86 and 1.06 LDU off the pegs 3749 they sit on, both the same way, so Kinebrick read the rear one on nothing and the shaft swung by its front end. Kinebrick moves the two connectors, the shaft 3737 and its 8 tooth gear 3647 together, 0.918 LDU down and 0.29 back, which leaves each connector 0.10 LDU from its peg, as step 11 of the booklet shows them. The gear was also turned 4 degrees askew on the shaft, and is set square on it. The same four moves are the signed entries [8844-1](#8844-1-tail-shaft-front-connector) below for the OMR's own file.

### The tail's rear shaft misses the front one (corrected)

A universal joint 3712c03 passes the drive from the front shaft to a second shaft 3737 in `8844 - tail-1.ldr`. With the front shaft on its pegs, the joint's front half lies 1.13 LDU off that shaft's line, more than the 1 LDU a connection may be off, so nothing passes on. Kinebrick tips the rear shaft and the five things on it (its connector, the joint, a 16 tooth gear and two bushes) by 0.39 degrees about the peg its connector sits on, which puts the joint on the front shaft's end, as picture 4 of step 11 shows it. For the OMR's own file these are the signed entries from [rear-shaft-itself](#8844-1-rear-shaft-itself) on.

### The tail rotor's rubber band is drawn off its two axles (corrected)

The band from the wheel 4185a to the half bush 4265a on the tail rotor's axle is in `8844 - tail-1.ldr` as an `MLCAD RUBBER_BELT` block of 34 drawn pieces, which Kinebrick does not read as a band. Its two circles stand 3.2 and 1.2 LDU off the two axles. Kinebrick writes it as an LDCad path round the two axles, in the grooves of the wheel and the bush, and the handwheel then turns the tail rotor. For the OMR's own file these are the entries [tail-rotor-band](#8844-1-tail-rotor-band), which adds the path, and [tail-rotor-band-as-drawn](#8844-1-tail-rotor-band-as-drawn), which takes the drawn block out.

### The landing gear chain goes round a second copy of each of its gears (not corrected)

The chain that turns the rear leg from the front axle is placed link by link in `8844 - model.ldr`, and with it a 16 tooth gear (4019) and a 24 tooth gear (3648a) for it to go round. But those two gears are already in the model, on their axles: the 16 tooth gear on the front axle in `8844 - frame-1.ldr` (line 143), and the 24 tooth gear on the rear leg's axle in `8844 - landinggear-1.ldr` (line 180). Each pair overlaps: the second 16 tooth gear is 0.9 LDU from the first, and the second 24 tooth gear 5 LDU from the first, off the rear leg's axle and fixed to a beam instead. The chain goes round these second copies, so at its rear end it misses the gear that should turn the rear leg. Kinebrick found this because it reads the chain round the front axle's gear but finds no wheel at its other end.

Lines 41 and 42, in `8844 - model.ldr`:

```
1 7 0 -46 60 0 0 1 0 1 0 -1 0 0 4019.dat
1 7 0 -66 175 0 0 1 0 1 0 -1 0 0 3648a.dat
```

A correction would take out both lines and lay the chain's rear end round the rear leg's own 24 tooth gear, 5 LDU from where it goes round now. Kinebrick hasn't, since taking out two parts would renumber the parts its notes on the set's functions name. It doesn't need to: a chain placed link by link may be off its gear's axis by a tooth's whole depth (5.6 LDU, see CHAIN_REACH in src/inference/loops.ts), so Kinebrick reads the chain's rear end on the rear leg's own gear, and the landing gear works.

## 8848-1 Power Truck

| | |
| --- | --- |
| Set | 8848 Power Truck, 1981 |
| Model | Power Truck, `8848-1.mpd` |
| Author | Allard van Efferen (rabbitdesign.nl) |
| Licence | CCAL 2.0 (CC BY 2.0) |
| Original | [LDraw Official Model Repository, set 1197](https://library.ldraw.org/omr/sets/1197) |
| In Kinebrick | Used as published, not corrected: [`models/8848-Power Truck.mpd`](../models/8848-Power%20Truck.mpd) |

### One of the tipper body's struts is placed 0.36 LDU off the other (not corrected)

The two struts that lift the tipper body, each a rack pushed by an 8 tooth gear with a toothed toggle joint (4273a) at its top, are the same subfile built twice, `8848 - tipper4-l.ldr` and `8848 - tipper4-r.ldr`, and placed side by side, 100 LDU apart, at the same angle. But they aren't quite in line: the right one is 0.31 LDU off the left in y and 0.18 LDU off in z. So where the left strut's toggle joint fits on the axle under the body, 0.95 LDU from its line, the right one's is 1.30 LDU from it, too far to be on it. Kinebrick found this because the right strut's toggle joint was attached to nothing at its top, while the left one's turned on the axle. Kinebrick now reads both toggle joints as locked to the toothed half bushes beside them on that axle, as in the real set, so it moves the same either way, and the file is used as published.

Lines 78 and 79, in `8848 - main.ldr`. A correction would place the right strut as the left one is, 100 LDU along:

```diff
  1 71 49 -61.049 -62.023 1 0 0 0 0.848048 -0.529919 0 0.529919 0.848048 8848 - tipper4-l.ldr
- 1 71 -51 -61.358 -62.202 1 0 0 0 0.848048 -0.529919 0 0.529919 0.848048 8848 - tipper4-r.ldr
+ 1 71 -51 -61.049 -62.023 1 0 0 0 0.848048 -0.529919 0 0.529919 0.848048 8848 - tipper4-r.ldr
```

## 8849-1 Tractor

| | |
| --- | --- |
| Set | 8849 Tractor, 1986 |
| Model | Tractor, `8849-1.mpd` |
| Author | Stefan Frenz [smf] |
| Licence | CCAL 2.0 (CC BY 2.0) |
| Original | [LDraw Official Model Repository, set 1108](https://library.ldraw.org/omr/sets/1108) |
| In Kinebrick | Corrected, with a comment saying how: [`models/8849-Tractor.mpd`](../models/8849-Tractor.mpd) |

### The hitch's 24 tooth gear is off its shaft (corrected in Kinebrick)

The 24 tooth gear (3648a) the worm turns, to raise the three-point hitch, is placed 2 LDU off the long shaft under the tractor that it should be on. It's turned 15 degrees, as the bevel gear at the shaft's other end is, but about a point 2 LDU from its middle rather than about its middle. So its hole misses the shaft, and it misses the worm too: they mesh at 40 LDU apart, their two pitch radii, and the gear is 42 LDU from the worm. Kinebrick found this because the gear was attached to nothing and the worm didn't mesh. On the shaft, under the worm, it meshes, and the worm turns the shaft.

Line 103, in `8849 - Tractor.ldr`:

```diff
- 1 7 0.518 -12.068 60 0.966 -0.259 0 -0.259 -0.966 0 0 0 -1 3648a.dat
+ 1 7 0 -14 60 0.966 -0.259 0 -0.259 -0.966 0 0 0 -1 3648a.dat
```

## 8854-1 Power Crane

| | |
| --- | --- |
| Set | 8854 Power Crane, 1989 |
| Model | Power Crane, `8854-1.mpd` |
| Author | Stefan Frenz [smf] |
| Licence | CCAL 2.0 (CC BY 2.0) |
| Original | [LDraw Official Model Repository, set 1144](https://library.ldraw.org/omr/sets/1144) |
| In Kinebrick | Used as published, not corrected: [`models/8854-Power Crane.mpd`](../models/8854-Power%20Crane.mpd) |

### The winch's string is drawn with nothing (not corrected)

The winch's string is an LDCad path, `8854 - Rope.ldr`, from the drum along the boom, over the pulley at its tip, round the hook's pulley and back up. But it names the part to draw it with as `8854 - ldcLQRopeSeg.dat`, as if it were one of the model's own subfiles, and there's no such part, in the file or in LDCad. So when LDCad generated the path it drew none of its 274 segments, and says so in the file:

```
0 // The path is approx 541.14 mm (1352.85) and exists out of 274 segments.
0 // warning: 274 of 274 segments are 'empty' please check your (path_skin) configuration.
```

So a viewer that shows the file as it is draws no string, and the hook hangs on nothing. Its 18 points are all bezier points, too, none a circle round the drum or a pulley, so even drawn it wouldn't say what it's wound on. Kinebrick found this because it found no string for the winch. Since 24 December 2026 it reads the string from those 18 points, so the winch lifts the hook, and draws it as it draws every string, as a thin tube where it runs. Other files in the OMR (the 855 Mobile Crane's) name LDCad's own rope segment, `ldcLQRopeSeg.dat`, which LDCad draws into the file itself. A correction would name that and generate the path again in LDCad, with circles round the drum and the pulleys.

## 8880-1 Super Car

| | |
| --- | --- |
| Set | 8880 Super Car, 1994 |
| Model | Super Car, `8880-1.mpd` |
| Author | Orion Pobursky [OrionP] |
| Licence | CCAL 2.0 (CC BY 2.0) |
| Original | [LDraw Official Model Repository, set 908](https://library.ldraw.org/omr/sets/908) |
| In Kinebrick | Corrected, each change with a comment saying how: [`models/8880-Super Car.mpd`](../models/8880-Super%20Car.mpd) |

Kinebrick found all four because parts wouldn't attach or gears wouldn't mesh. The rear steering rack is corrected as the Technicopedia reconstruction of the set builds it (by Koyan, edited by Eric Albrecht, 2015, published on [Bricksafe](https://bricksafe.com)).

### An axle through no holes (corrected in Kinebrick)

A Technic Axle 10 (3737) is placed where it passes through no holes. Kinebrick moves it to where it carries the 8 tooth gear below it and fills the axle joiner.

Line 38, in `8880 - main.ldr`:

```diff
- 1 0 130 -64 30 0 0 -1 0 1 0 1 0 0 3737.dat
+ 1 0 -60 -14 -20 0 0 -1 0 1 0 1 0 0 3737.dat
```

### An assembly a stud too far along its slope (corrected in Kinebrick)

The assembly `8880 - step17sub1.ldr` is placed one stud further along its slope than its mirror twin, `8880 - step17sub2.ldr` on the line before, so its pin is in no hole. Placed to mirror its twin, it fits.

Line 249, in `8880 - main.ldr`:

```diff
  1 0 220 -54 200 0 0 -1 0.168 0.986 0 0.986 -0.168 0 8880 - step17sub2.ldr
- 1 0 -220 -50.633 219.715 0 0 -1 0.168 0.986 0 0.986 -0.168 0 8880 - step17sub1.ldr
+ 1 0 -220 -54 200 0 0 -1 0.168 0.986 0 0.986 -0.168 0 8880 - step17sub1.ldr
```

### A long pin in no hole (corrected in Kinebrick)

A Technic Pin Long with Friction and Slot (6558) is placed in no hole. Moved to mirror its twin on the line before, it fits; its orientation is kept.

Line 8170, in `8880 - step33.ldr`:

```diff
  1 0 90 0 365 -1 0 0 0 0.711 -0.703 0 -0.703 -0.711 6558.dat
- 1 0 -90 6.286 367.222 1 0 0 0 -0.111 0.994 0 -0.994 -0.111 6558.dat
+ 1 0 -90 0 365 1 0 0 0 -0.111 0.994 0 -0.994 -0.111 6558.dat
```

### The rear steering rack is a copy of the front one (corrected in Kinebrick)

The rear steering rack is built by placing the front one's assembly, `8880 - step19.ldr`, again. But in the set the rear racks sit on a 1 x 8 plate (3460), which raises them a plate so the 8 tooth gears above them mesh; without it they don't, and the rear wheels don't steer. Kinebrick's correction places a new assembly, `8880 - step19r.ldr`: the front one with the plate under the racks, the racks (3743) a plate higher, and the steering links (2739a) leaning down to the rear wheels' towballs. The rear wheels then steer the opposite way to the front ones, about half as far.

Line 297, in `8880 - main.ldr`:

```diff
- 1 8 0 -64 430 1 0 0 0 1 0 0 0 1 8880 - step19.ldr
+ 1 8 0 -64 430 1 0 0 0 1 0 0 0 1 8880 - step19r.ldr
```

The new assembly, against `8880 - step19.ldr` (line 912 on):

```diff
- 0 FILE 8880 - step19.ldr
- 0 step19
+ 0 FILE 8880 - step19r.ldr
+ 0 step19r
  0 Author: Orion Pobursky [OrionP]
  0 !LDRAW_ORG Model
  0 !LICENSE Redistributable under CCAL version 2.0 : see CAreadme.txt
  0 !THEME Technic
- 0 Name: 8880 - step19.ldr
+ 0 Name: 8880 - step19r.ldr
  1 7 0 0 0 1 0 0 0 1 0 0 0 1 2719.dat
  1 7 90 0 0 0 -1 0 1 0 0 0 0 1 2736.dat
  1 7 -90 0 0 0 -1 0 1 0 0 0 0 1 2736.dat
  1 7 90 11 0 0 -1 0 0 0 -1 1 0 0 4265b.dat
  1 7 -90 11 0 0 -1 0 0 0 -1 1 0 0 4265b.dat
  0 STEP
+ 1 0 0 -8 0 1 0 0 0 1 0 0 0 1 3460.dat
- 1 7 -40 -8 0 1 0 0 0 1 0 0 0 1 3743.dat
- 1 7 40 -8 0 1 0 0 0 1 0 0 0 1 3743.dat
- 0 // Angle: 1.169
- 1 8 90 -12 0 0 0.02 1 0 1 -0.02 -1 0 0 2739a.dat
- 1 8 -90 -12 0 0 -0.02 -1 0 1 -0.02 1 0 0 2739a.dat
+ 1 7 -40 -16 0 1 0 0 0 1 0 0 0 1 3743.dat
+ 1 7 40 -16 0 1 0 0 0 1 0 0 0 1 3743.dat
+ 0 // Angle: -1.169
+ 1 8 90 -12 0 0 -0.0204 1 0 1 0.0204 -1 0 0 2739a.dat
+ 1 8 -90 -12 0 0 0.0204 -1 0 1 0.0204 1 0 0 2739a.dat
```

## 42093-1 Chevrolet Corvette ZR1

| | |
| --- | --- |
| Set | 42093 Chevrolet Corvette ZR1, 2019 |
| Model | Chevrolet Corvette ZR1, `42093-1.mpd` |
| Author | Philippe Hurbain [Philo] |
| Licence | CCAL 2.0 (CC BY 2.0) |
| Original | [LDraw Official Model Repository, set 927](https://library.ldraw.org/omr/sets/927) |
| In Kinebrick | Used as published, not corrected, read from the OMR's file |

### The shaft that drives the engine has a 12 tooth gear where the set has an 8 tooth one (not corrected)

Pushed along, the car turns its V8: the differential turns a shaft forward, and an 8 tooth gear (10928) at the shaft's front end turns the 8 tooth gear on the crankshaft, a stud above it. In the model the shaft's gear is a 12 tooth double bevel gear (32270) instead. Two 8 tooth gears mesh 20 LDU apart, the sum of their pitch radii, but a 12 tooth gear and an 8 tooth one need 25, so at 20 the 12 tooth gear overlaps the crankshaft's gear by 5 LDU rather than meshing with it. The instructions put an 8 tooth gear on that shaft (step 2), and their parts list has two 8 tooth gears (element 6012451) and three 12 tooth double bevel gears (element 4177431), where the model has one and four. Kinebrick found this because pushing the car turned the differential and the shaft, but not the engine. With the 8 tooth gear in its place, the shaft turns the crankshaft.

Line 3115, in `42093 - corvette.ldr`. A correction would put the 8 tooth gear in its place, in dark bluish grey like the crankshaft's:

```diff
- 1 0 0 0 -80 0 1 0 1 0 0 0 0 -1 32270.dat
+ 1 72 0 0 -80 0 1 0 1 0 0 0 0 -1 10928.dat
```

---

Line numbers are those of the OMR files as downloaded on 20 October 2026. Kinebrick's copies name their subfiles without the spaces around the dash (`8880-step19.ldr`), but are otherwise line for line the same.

Written from the `errors` and `corrected_model` columns of [`models/technic-sets.csv`](../models/technic-sets.csv), as of 31 October 2026.

## 10001-1 Metroliner

| | |
| --- | --- |
| Set | 10001 Metroliner, 2001 (a re-release of the 4558 Metroliner of 1991) |
| Model | `10001-1.mpd` (an Official Model): an oval of 9V track, a platform and the three cars |
| Author | Zoltán Kéri [Zoltank82]; OMR version by Robert Paciorek [bercik] |
| Licence | CCAL 2.0 |
| Original | [LDraw Official Model Repository](https://library.ldraw.org/omr) |
| In Kinebrick | Corrected: [`models/10001-Metroliner.mpd`](../models/10001-Metroliner.mpd) |

### Rotations with their cosines rounded to 1 (corrected)

The main file turns the trains and the eight curved track pieces at 11.25 degrees by matrices whose cosine is written as 1 while the sine is exact, such as train 1's:

```
1 16 560 0 44 1 0 0.259 0 1 0 -0.259 0 1 10001 - TRAIN 1.LDR
```

A matrix like that isn't a rotation: it stretches what it places by 3.4% (2% for the curves). Within the stretched trains, parts a stud or more apart no longer meet: a bogie plate's pin misses its hole in the train base by 1 LDU, and the couplings' pins by more. Kinebrick writes these lines again with the nearest rotation on import (`0 !KINEBRICK SQUARE`, see [ARCHITECTURE.md](../ARCHITECTURE.md#trains)): `0.968058 0 0.250727 0 1 0 -0.250727 0 0.968058` for train 1.

### The couplings sit off their pins and hinges (corrected)

In every car the coupling holder (2920) stands 1 to 3 LDU from the hole in its buffer beam (4022) that its pin turns in, and the magnet casing (2959) 1 to 3 LDU from the holder's hinge fingers, for instance train 1's:

```
1 0 570 -54 0 0 0 -1 0 1 0 1 0 0 2920.DAT
1 0 604 -50 0 0 0 -1 0 1 0 1 0 0 2959.DAT
1 0 604 -50 0 0 0 -1 0 1 0 1 0 0 70023.DAT
```

where the casing and magnet belong at x = 602, 32 LDU from the holder. Kinebrick's copy moves each holder onto its pin and each casing and magnet onto its holder's fingers (by up to 5 LDU), so the couplings connect.

### The dining car's tap stands in its slope (corrected)

The tap in the second car (a 3496 base with a 3278 spout) is placed with its base 8 LDU down inside the inverted slope it stands on, so its anti-studs miss the slope's studs:

```
1 15 110 -134 20 0 0 -1 0 1 0 1 0 0 3496.DAT
1 7 110 -134 20 0 0 -1 0 1 0 1 0 0 3278.DAT
```

Kinebrick's copy has both at y = -142, the base on the studs.

## 950-1 Fork Lift

| | |
| --- | --- |
| Set | 950 Fork Lift, 1979 |
| Model | Fork-Lift Truck, `950-1.mpd` |
| Author | Merlijn Wissink [legolijntje] |
| Licence | CCAL 2.0 (CC BY 2.0) |
| Original | [LDraw Official Model Repository, set 92](https://library.ldraw.org/omr/sets/92) |
| In Kinebrick | Corrected, the change with a comment saying how: [`models/950-Fork Lift.mpd`](../models/950-Fork%20Lift.mpd) |

### The lower axle and its gear are missing (corrected in Kinebrick)

Step 13 of the instructions adds a second Technic Axle 10 (3737) through the mast's upright beams, two holes below the axle at the top of the mast, with an 8 tooth gear (3647) that meshes the 24 tooth gear on the top axle, and puts the handwheel on its other end. The file leaves out the lower axle and its gear, and has the handwheel (3736) and its pin (3673) on the top axle, so its 24 tooth gear meshes with nothing:

```
1 7 -90 -238 -100 0 0 1 0 -1 0 1 0 0 3736.dat
1 7 -100 -238 -130 -1 0 0 0 1 0 0 0 -1 3673.dat
```

Kinebrick's copy moves the handwheel and its pin down 40 LDU onto the lower axle, and adds the axle and its gear at the end of the main model:

```
1 7 -90 -198 -100 0 0 1 0 -1 0 1 0 0 3736.dat
1 7 -100 -198 -130 -1 0 0 0 1 0 0 0 -1 3673.dat
1 0 0 -198 -100 -1 0 0 0 1 0 0 0 -1 3737.dat
1 7 90 -198 -100 0 0 1 0 1 0 -1 0 0 3647.dat
```

The handwheel then turns the top axle a third as fast, through the 8 and 24 tooth gears. The 850 Fork Lift's model has the same lines and the same omission.

## Pins drawn as the wrong kind, told by their colour

Eleven of the OMR's files draw pins with friction as the ones without, all or nearly all of them: a black `3673.dat` where the set has a `2780.dat`, and a blue `32556.dat` where it has a `6558.dat`. LEGO makes the pins without friction in other colours: of our sets' booklets, 104 have a parts list that can be read as text, and none of them lists a black 3673 or a blue 32556. Kinebrick doesn't correct these files line by line: it reads such a pin, in any file, as having the friction of the pin it stands for (data/pins-by-colour.json), and the part keeps the number the file gives it. Without that the 8110 comes apart into 669 bodies on pins that turn; with it, 244.

| Set | Black `3673.dat` | Blue `32556.dat` | The booklet's parts list | Where |
| --- | --- | --- | --- | --- |
| 8110-1 | 315 | 167 | 317 black 2780, 166 blue 6558 | [booklet 4, page 37](https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4660503.pdf#page=37) |
| 8464-1 | 44 | none | no parts list; its steps add up to 48 short black pins with friction, the file's 44 and its 4 `4459.dat` | [pages 4 to 48](https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4163343.pdf#page=4) |
| 9390-1 | 15 | 1 | 15 black 2780, 1 blue 6558 | [booklet 3, page 24](https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6008153.pdf#page=24) |
| 9391-1 | 5 | 9 | 5 black 2780, 9 blue 6558 | [booklet 2, page 30](https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6004568.pdf#page=30) |
| 9392-1 | 3 | 10 | 3 black 2780, 10 blue 6558 | [booklet 1, page 58](https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6002926.pdf#page=58) |
| 9394-1 | 99 | 28 | 99 black 2780, 28 blue 6558 | [booklet 1, page 56](https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6004005.pdf#page=56) |
| 9395-1 | 113 | 53 | 114 black 2780, 53 blue 6558 | [booklet 3, page 35](https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6030672.pdf#page=35) |
| 9396-1 | 174 | 84 | 174 black 2780, 84 blue 6558 | [booklet 2, page 58](https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6015592.pdf#page=58) and [59](https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6015592.pdf#page=59) |
| 9397-1 | 191 | 91 | 191 black 2780, 91 blue 6558 | [booklet 3, page 56](https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6010324.pdf#page=56) |
| 42034-1 | none | 1 | 24 black 2780, 10 blue 6558 (the file's 24 and 9 right ones among them) | [booklet 1, page 51](https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6124828.pdf#page=51) |
| 42079-1 | none | 9 | 79 black 2780, 49 blue 6558 (the file's 77 and 40 right ones among them) | [booklet 1, page 123](https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6245451.pdf#page=123) |

The same files draw blue axle pins with friction (`43093.dat`) as `3749.dat`, and so do the 42022, 42023, 42060, 8272 and 8273. Kinebrick reads both kinds as turning freely, so it changes nothing there. The black `3749.dat` of the 8464 are something else: the booklet draws them light grey, without friction ([page 27](https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4163343.pdf#page=27)).

The 8464's file also places one black `3749.dat` twice, by two identical lines (433 and 444), where [page 27](https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4163343.pdf#page=27) has 2 in all. The spare one changes nothing in how the set is read, so Kinebrick leaves it.

<!-- errata: from data/errata/*.json by npm run errata, not by hand -->

## Corrections Kinebrick applies to the OMR files

The OMR's model files aren't Kinebrick's to edit, so Kinebrick reads a set's file with these corrections (data/errata/<set>.json), in the viewer, the function check and every script alike. A file you open yourself is never corrected. An entry is applied once Erik has signed it off; a proposed one only when asked for (the check's `--proposed`, the viewer's `option=proposed`), to see the set before and after. No part number moves: a moved part keeps its number, a removed part keeps its number too, and an added part is numbered after the model's last part.

| Set | Entry | What it does | Status |
| --- | --- | --- | --- |
| [112-2](#112-2-wheel-+x+z-into-its-bore) | wheel-+x+z-into-its-bore | moves `245c01.dat` (in `112-2 - 0112-66 Lokomotive with Motor.ldr`) to 50 42 60 | Signed off by orchestrator (decision 424), 2026-12-04 |
| [112-2](#112-2-tyre-+x+z-into-its-bore) | tyre-+x+z-into-its-bore | moves `458c01.dat` (in `112-2 - 0112-66 Lokomotive with Motor.ldr`) to 50 42 60 | Signed off by orchestrator (decision 424), 2026-12-04 |
| [112-2](#112-2-tyre--x-z-into-its-bore) | tyre--x-z-into-its-bore | moves `458c01.dat` (in `112-2 - 0112-66 Lokomotive with Motor.ldr`) to -50 42 -60 | Signed off by orchestrator (decision 424), 2026-12-04 |
| [112-2](#112-2-tyre-+x-z-into-its-bore) | tyre-+x-z-into-its-bore | moves `458c01.dat` (in `112-2 - 0112-66 Lokomotive with Motor.ldr`) to 50 42 -60 | Signed off by orchestrator (decision 424), 2026-12-04 |
| [112-2](#112-2-tyre--x+z-into-its-bore) | tyre--x+z-into-its-bore | moves `458c01.dat` (in `112-2 - 0112-66 Lokomotive with Motor.ldr`) to -50 42 60 | Signed off by orchestrator (decision 424), 2026-12-04 |
| [112-2](#112-2-wheel-+x-z-into-its-bore) | wheel-+x-z-into-its-bore | moves `245c01.dat` (in `112-2 - 0112-66 Lokomotive with Motor.ldr`) to 50 42 -60 | Signed off by orchestrator (decision 424), 2026-12-04 |
| [112-2](#112-2-wheel--x-z-into-its-bore) | wheel--x-z-into-its-bore | moves `245c01.dat` (in `112-2 - 0112-66 Lokomotive with Motor.ldr`) to -50 42 -60 | Signed off by orchestrator (decision 424), 2026-12-04 |
| [112-2](#112-2-wheel--x+z-into-its-bore) | wheel--x+z-into-its-bore | moves `245c01.dat` (in `112-2 - 0112-66 Lokomotive with Motor.ldr`) to -50 42 60 | Signed off by orchestrator (decision 424), 2026-12-04 |
| [850-1](#850-1-handwheel-down) | handwheel-down | moves `3736.dat` to -90 -198 -100 | Signed off by Erik, 2026-11-14 |
| [850-1](#850-1-handwheel-pin-down) | handwheel-pin-down | moves `3673.dat` to -100 -198 -130 | Signed off by Erik, 2026-11-14 |
| [850-1](#850-1-lower-axle-and-gear) | lower-axle-and-gear | adds 2 lines to the main model | Signed off by Erik, 2026-11-14 |
| [850-1](#850-1-upper-axle-to-the-gear-side) | upper-axle-to-the-gear-side | moves `3737.dat` to 20 -238 -100 | Signed off by orchestrator (decision 424), 2026-12-18 |
| [4533-1](#4533-1-band-from-wheels-to-blower) | band-from-wheels-to-blower | adds 26 lines to `4533 - snow remover.ldr` | Signed off by orchestrator (decision 424), 2026-12-23 |
| [4543-1](#4543-1-loader-arm-on-its-hinge) | loader-arm-on-its-hinge | moves `4543 - tractor - loader.ldr` (in `4543 - tractor.ldr`) to 76.584 -77 0.09 | Signed off by orchestrator (decision 424), 2026-12-22 |
| [4544-1](#4544-1-first-ramp-plate-on-its-base) | first-ramp-plate-on-its-base | moves `4315.DAT` (in `4544 - train car.ldr`) to -150 -79 -0.05 | Signed off by orchestrator (decision 424), 2026-12-21 |
| [4544-1](#4544-1-first-ramp-tile-on-its-plate) | first-ramp-tile-on-its-plate | moves `2873.DAT` (in `4544 - train car.ldr`) to -160 -99 -0.05 | Signed off by orchestrator (decision 424), 2026-12-21 |
| [4544-1](#4544-1-second-ramp-tile-on-its-plate) | second-ramp-tile-on-its-plate | moves `2873.DAT` (in `4544 - train car.ldr`) to 160 -99 0.1 | Signed off by orchestrator (decision 424), 2026-12-21 |
| [4551-1](#4551-1-rear-pantograph-shoe) | rear-pantograph-shoe | moves `2922A.DAT` (in `4551 - locomotive.ldr`) to 199.97 -273 4.01 | Signed off by orchestrator (decision 424), 2026-12-22 |
| [4551-1](#4551-1-rear-pantograph-upper-hinge-plate) | rear-pantograph-upper-hinge-plate | moves `2923.DAT` (in `4551 - locomotive.ldr`) to 169.97 -243 0.01 | Signed off by orchestrator (decision 424), 2026-12-22 |
| [4551-1](#4551-1-rear-pantograph-lower-hinge-plate) | rear-pantograph-lower-hinge-plate | moves `2923.DAT` (in `4551 - locomotive.ldr`) to 169.97 -235 0.01 | Signed off by orchestrator (decision 424), 2026-12-22 |
| [4551-1](#4551-1-rear-pantograph-foot) | rear-pantograph-foot | moves `4531.DAT` (in `4551 - locomotive.ldr`) to 169.97 -239 0.01 | Signed off by orchestrator (decision 424), 2026-12-22 |
| [4551-1](#4551-1-rear-pantograph-first-jumper-plate) | rear-pantograph-first-jumper-plate | moves `3794A.DAT` (in `4551 - locomotive.ldr`) to 159.97 -223 0.01 | Signed off by orchestrator (decision 424), 2026-12-22 |
| [4551-1](#4551-1-rear-pantograph-second-jumper-plate) | rear-pantograph-second-jumper-plate | moves `3794A.DAT` (in `4551 - locomotive.ldr`) to 179.97 -223 0.01 | Signed off by orchestrator (decision 424), 2026-12-22 |
| [4555-1](#4555-1-gantry-wheel-line-230-on-its-pin) | gantry-wheel-line-230-on-its-pin | moves `2927.dat` (in `4555 - gantry.ldr`) to 146 453 788 | Signed off by orchestrator (decision 424), 2026-12-05 |
| [4555-1](#4555-1-gantry-wheel-line-231-on-its-pin) | gantry-wheel-line-231-on-its-pin | moves `2927.dat` (in `4555 - gantry.ldr`) to 146 453 812 | Signed off by orchestrator (decision 424), 2026-12-05 |
| [4555-1](#4555-1-gantry-wheel-line-234-on-its-pin) | gantry-wheel-line-234-on-its-pin | moves `2927.dat` (in `4555 - gantry.ldr`) to -165 453 813 | Signed off by orchestrator (decision 424), 2026-12-05 |
| [4555-1](#4555-1-gantry-wheel-line-235-on-its-pin) | gantry-wheel-line-235-on-its-pin | moves `2927.dat` (in `4555 - gantry.ldr`) to -165 453 788.999 | Signed off by orchestrator (decision 424), 2026-12-05 |
| [4555-1](#4555-1-gantry-wheel-line-239-on-its-pin) | gantry-wheel-line-239-on-its-pin | moves `2927.dat` (in `4555 - gantry.ldr`) to -165 53 13 | Signed off by orchestrator (decision 424), 2026-12-05 |
| [4555-1](#4555-1-gantry-wheel-line-240-on-its-pin) | gantry-wheel-line-240-on-its-pin | moves `2927.dat` (in `4555 - gantry.ldr`) to -165 53 -11.001 | Signed off by orchestrator (decision 424), 2026-12-05 |
| [4555-1](#4555-1-gantry-wheel-line-242-on-its-pin) | gantry-wheel-line-242-on-its-pin | moves `2927.dat` (in `4555 - gantry.ldr`) to 142 53 -13 | Signed off by orchestrator (decision 424), 2026-12-05 |
| [4555-1](#4555-1-gantry-wheel-line-243-on-its-pin) | gantry-wheel-line-243-on-its-pin | moves `2927.dat` (in `4555 - gantry.ldr`) to 142 53 11.001 | Signed off by orchestrator (decision 424), 2026-12-05 |
| [4565-1](#4565-1-scale-brick-at-30) | scale-brick-at-30 | moves `3002.dat` (in `4565 - station - scales.ldr`) to -30.029 32.087 -10, turned | Signed off by orchestrator (decision 424), 2026-12-21 |
| [4565-1](#4565-1-scale-plate-at-30) | scale-plate-at-30 | moves `3020.dat` (in `4565 - station - scales.ldr`) to -34.689 20.158 -10, turned | Signed off by orchestrator (decision 424), 2026-12-21 |
| [4565-1](#4565-1-scale-pin-in-its-levers) | scale-pin-in-its-levers | moves `4459.dat` (in `4565 - station - scales.ldr`) to -62.83 -11.1 -10, turned | Signed off by orchestrator (decision 424), 2026-12-21 |
| [4565-1](#4565-1-scale-corner-brick-at-30) | scale-corner-brick-at-30 | moves `2357.dat` (in `4565 - station - scales.ldr`) to 3.291 14.374 -20, turned | Signed off by orchestrator (decision 424), 2026-12-21 |
| [4565-1](#4565-1-scale-axle-at-30) | scale-axle-at-30 | moves `3706.dat` (in `4565 - station - scales.ldr`) to -80.151 -21.1 -20, turned | Signed off by orchestrator (decision 424), 2026-12-21 |
| [4565-1](#4565-1-weighbridge-rod-on-its-balls) | weighbridge-rod-on-its-balls | moves `2739a.dat` (in `4565 - station.ldr`) to -60.632 -46.706 289.911, turned | Signed off by orchestrator (decision 424), 2026-12-21 |
| [7722-1](#7722-1-post-wagon-seat-on-its-turntable) | post-wagon-seat-on-its-turntable | moves `4079.dat` (in `7722 - train car 3.ldr`) to 40 -24 0, turned | Signed off by orchestrator (decision 424), 2026-12-21 |
| [7817-1](#7817-1-crane-on-its-turntable) | crane-on-its-turntable | moves `7817 - crane.ldr` (in `7817 - wagon.ldr`) to 0 -96 45.5188 | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8001-1](#8001-1-gear-axle-5-over) | gear-axle-5-over | moves `3705.dat` (in `8001 - backpack.ldr`) to 40 20 10 | Signed off by orchestrator (decision 424), 2026-12-03 |
| [8001-1](#8001-1-bevel-gear-5-over) | bevel-gear-5-over | moves `32269.dat` (in `8001 - backpack.ldr`) to 40 20 40 | Signed off by orchestrator (decision 424), 2026-12-03 |
| [8001-1](#8001-1-gear-24-5-over) | gear-24-5-over | moves `3648b.dat` (in `8001 - backpack.ldr`) to 40 20 -20 | Signed off by orchestrator (decision 424), 2026-12-03 |
| [8012-1](#8012-1-right-thigh-axle-p2428) | right-thigh-axle-p2428 | moves `32062.dat` (in `8012 - rightleg.ldr`) to 0 -395.54 -7.239, turned | Signed off by orchestrator (decision 424), 2026-12-17 |
| [8049-1](#8049-1-hose-lq5-valve-end-cap) | hose-lq5-valve-end-cap | moves `165.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -22 0 0 | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-valve-end-point) | hose-lq5-valve-end-point | moves `-1 0] [prevCPDist=25] [nextCPDist=25] [cirR=20] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]` (in `8049 - pneumaticHoseLQ-5.ldr`) to -22 0 0 | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-valve-end-cap-meta) | hose-lq5-valve-end-cap-meta | moves `0 -1 0] [part=165.dat] [extraLen=8mm] [inlineRef=false]` (in `8049 - pneumaticHoseLQ-5.ldr`) to -22 0 0 | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-1-outside) | hose-lq5-segment-1-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -20.589617 0.172092 3.732182, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-1-bore) | hose-lq5-segment-1-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -20.589617 0.172092 3.732182, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-2-outside) | hose-lq5-segment-2-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -19.270778 0.628494 6.929816, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-2-bore) | hose-lq5-segment-2-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -19.270778 0.628494 6.929816, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-3-outside) | hose-lq5-segment-3-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -17.96935 1.322591 9.824322, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-3-bore) | hose-lq5-segment-3-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -17.96935 1.322591 9.824322, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-4-outside) | hose-lq5-segment-4-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -16.593433 2.269812 12.639284, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-4-bore) | hose-lq5-segment-4-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -16.593433 2.269812 12.639284, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-5-outside) | hose-lq5-segment-5-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -15.14959 3.459643 15.352694, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-5-bore) | hose-lq5-segment-5-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -15.14959 3.459643 15.352694, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-6-outside) | hose-lq5-segment-6-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -13.644725 4.883459 17.941272, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-6-bore) | hose-lq5-segment-6-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -13.644725 4.883459 17.941272, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-7-outside) | hose-lq5-segment-7-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -12.086743 6.527353 20.386688, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-7-bore) | hose-lq5-segment-7-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -12.086743 6.527353 20.386688, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-8-outside) | hose-lq5-segment-8-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -10.487876 8.364521 22.681232, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-8-bore) | hose-lq5-segment-8-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -10.487876 8.364521 22.681232, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-9-outside) | hose-lq5-segment-9-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -8.855991 10.385688 24.807016, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-9-bore) | hose-lq5-segment-9-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -8.855991 10.385688 24.807016, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-10-outside) | hose-lq5-segment-10-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -7.201105 12.572237 26.756376, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-10-bore) | hose-lq5-segment-10-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -7.201105 12.572237 26.756376, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-11-outside) | hose-lq5-segment-11-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -5.535116 14.900423 28.529446, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-11-bore) | hose-lq5-segment-11-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -5.535116 14.900423 28.529446, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-12-outside) | hose-lq5-segment-12-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -3.867393 17.35696 30.118923, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-12-bore) | hose-lq5-segment-12-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -3.867393 17.35696 30.118923, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-13-outside) | hose-lq5-segment-13-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -2.208224 19.927359 31.52005, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-13-bore) | hose-lq5-segment-13-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -2.208224 19.927359 31.52005, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-14-outside) | hose-lq5-segment-14-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -0.568364 22.598732 32.726461, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-14-bore) | hose-lq5-segment-14-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to -0.568364 22.598732 32.726461, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-15-outside) | hose-lq5-segment-15-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to 1.040393 25.359141 33.729297, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-15-bore) | hose-lq5-segment-15-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to 1.040393 25.359141 33.729297, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-16-outside) | hose-lq5-segment-16-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to 2.60416 28.197167 34.514937, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-16-bore) | hose-lq5-segment-16-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to 2.60416 28.197167 34.514937, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-17-outside) | hose-lq5-segment-17-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to 4.105939 31.1 35.063858, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-17-bore) | hose-lq5-segment-17-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to 4.105939 31.1 35.063858, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-18-outside) | hose-lq5-segment-18-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to 5.526745 34.050293 35.35734, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-18-bore) | hose-lq5-segment-18-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to 5.526745 34.050293 35.35734, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-19-outside) | hose-lq5-segment-19-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to 6.839208 37.025354 35.360281, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq5-segment-19-bore) | hose-lq5-segment-19-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-5.ldr`) to 6.839208 37.025354 35.360281, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-valve-end-cap) | hose-lq6-valve-end-cap | moves `165.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 22 0 0 | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-valve-end-point) | hose-lq6-valve-end-point | moves `-1 0] [prevCPDist=25] [nextCPDist=60.5] [cirR=20] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]` (in `8049 - pneumaticHoseLQ-6.ldr`) to 22 0 0 | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-valve-end-cap-meta) | hose-lq6-valve-end-cap-meta | moves `0 -1 0] [part=165.dat] [extraLen=8mm] [inlineRef=false]` (in `8049 - pneumaticHoseLQ-6.ldr`) to 22 0 0 | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-1-outside) | hose-lq6-segment-1-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 21.089153 0.035917 3.747353, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-1-bore) | hose-lq6-segment-1-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 21.089153 0.035917 3.747353, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-2-outside) | hose-lq6-segment-2-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 20.349828 0.133767 6.991943, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-2-bore) | hose-lq6-segment-2-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 20.349828 0.133767 6.991943, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-3-outside) | hose-lq6-segment-3-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 19.713516 0.285856 9.982896, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-3-bore) | hose-lq6-segment-3-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 19.713516 0.285856 9.982896, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-4-outside) | hose-lq6-segment-4-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 19.123049 0.499576 12.967923, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-4-bore) | hose-lq6-segment-4-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 19.123049 0.499576 12.967923, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-5-outside) | hose-lq6-segment-5-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 18.583689 0.782129 15.944067, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-5-bore) | hose-lq6-segment-5-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 18.583689 0.782129 15.944067, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-6-outside) | hose-lq6-segment-6-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 18.099567 1.13924 18.907758, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-6-bore) | hose-lq6-segment-6-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 18.099567 1.13924 18.907758, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-7-outside) | hose-lq6-segment-7-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 17.676537 1.578991 21.854192, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-7-bore) | hose-lq6-segment-7-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 17.676537 1.578991 21.854192, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-8-outside) | hose-lq6-segment-8-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 17.322375 2.112187 24.776754, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-8-bore) | hose-lq6-segment-8-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 17.322375 2.112187 24.776754, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-9-outside) | hose-lq6-segment-9-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 17.04599 2.751084 27.666462, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-9-bore) | hose-lq6-segment-9-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 17.04599 2.751084 27.666462, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-10-outside) | hose-lq6-segment-10-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 16.850141 3.499933 30.515325, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-10-bore) | hose-lq6-segment-10-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 16.850141 3.499933 30.515325, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-11-outside) | hose-lq6-segment-11-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 16.74582 4.374035 33.308497, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-11-bore) | hose-lq6-segment-11-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 16.74582 4.374035 33.308497, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-12-outside) | hose-lq6-segment-12-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 16.743782 5.38869 36.028072, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-12-bore) | hose-lq6-segment-12-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 16.743782 5.38869 36.028072, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-13-outside) | hose-lq6-segment-13-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 16.847013 6.548716 38.656955, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-13-bore) | hose-lq6-segment-13-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 16.847013 6.548716 38.656955, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-14-outside) | hose-lq6-segment-14-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 17.06285 7.865119 41.170838, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-14-bore) | hose-lq6-segment-14-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 17.06285 7.865119 41.170838, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-15-outside) | hose-lq6-segment-15-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 17.397266 9.34752 43.540093, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-15-bore) | hose-lq6-segment-15-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 17.397266 9.34752 43.540093, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-16-outside) | hose-lq6-segment-16-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 17.853541 11.001676 45.730407, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-16-bore) | hose-lq6-segment-16-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 17.853541 11.001676 45.730407, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-17-outside) | hose-lq6-segment-17-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 18.421852 12.816357 47.72104, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-17-bore) | hose-lq6-segment-17-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 18.421852 12.816357 47.72104, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-18-outside) | hose-lq6-segment-18-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 19.095372 14.784092 49.479879, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-18-bore) | hose-lq6-segment-18-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 19.095372 14.784092 49.479879, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-19-outside) | hose-lq6-segment-19-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 19.861962 16.891173 50.983026, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-19-bore) | hose-lq6-segment-19-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 19.861962 16.891173 50.983026, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-20-outside) | hose-lq6-segment-20-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 20.699955 19.109844 52.228395, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-20-bore) | hose-lq6-segment-20-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 20.699955 19.109844 52.228395, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-21-outside) | hose-lq6-segment-21-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 21.588429 21.4139 53.228786, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-21-bore) | hose-lq6-segment-21-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 21.588429 21.4139 53.228786, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-22-outside) | hose-lq6-segment-22-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 22.509191 23.781488 53.998295, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-22-bore) | hose-lq6-segment-22-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 22.509191 23.781488 53.998295, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-23-outside) | hose-lq6-segment-23-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 23.448202 26.197725 54.544963, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-23-bore) | hose-lq6-segment-23-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 23.448202 26.197725 54.544963, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-24-outside) | hose-lq6-segment-24-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 24.390738 28.646532 54.902417, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-24-bore) | hose-lq6-segment-24-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 24.390738 28.646532 54.902417, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-25-outside) | hose-lq6-segment-25-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 25.324986 31.119079 55.09371, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-25-bore) | hose-lq6-segment-25-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 25.324986 31.119079 55.09371, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-26-outside) | hose-lq6-segment-26-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 26.240259 33.611229 55.148274, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-26-bore) | hose-lq6-segment-26-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 26.240259 33.611229 55.148274, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-27-outside) | hose-lq6-segment-27-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 27.124635 36.123542 55.109817, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-27-bore) | hose-lq6-segment-27-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 27.124635 36.123542 55.109817, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-28-outside) | hose-lq6-segment-28-outside | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 27.960589 38.665527 55.032125, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8049-1](#8049-1-hose-lq6-segment-28-bore) | hose-lq6-segment-28-bore | moves `4-4cyli.dat` (in `8049 - pneumaticHoseLQ-6.ldr`) to 27.960589 38.665527 55.032125, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8094-1](#8094-1-chute-pillars-upright) | chute-pillars-upright | moves `8094 - Chute pillar.ldr` (in `8094 - Base.ldr`) to 420 -22 0, turned | Signed off by orchestrator (decision 424), 2026-12-26 |
| [8094-1](#8094-1-chute-onto-the-uprights-axle) | chute-onto-the-uprights-axle | moves `8094 - Chute slope.ldr` (in `8094 - Base.ldr`) to 297.647059 -191.411765 0, turned | Signed off by orchestrator (decision 424), 2026-12-26 |
| [8110-1](#8110-1-crane-shaft-universal-joint-whole) | crane-shaft-universal-joint-whole | adds 2 lines to the main model | Signed off by Erik, 2026-11-19 |
| [8110-1](#8110-1-crane-shaft-ball-in-its-cup) | crane-shaft-ball-in-its-cup | moves `32494.dat` to 20 -60 -460 | Signed off by Erik, 2026-11-19 |
| [8110-1](#8110-1-front-drive-shaft-joint-tilt-half) | front-drive-shaft-joint-tilt-half | moves `62520.dat` to where it was, turned | Signed off by orchestrator (decision 424), 2026-12-15 |
| [8110-1](#8110-1-front-drive-shaft-joint-tilt-axle) | front-drive-shaft-joint-tilt-axle | moves `4519.dat` to 20 43.486 79.848, turned | Signed off by orchestrator (decision 424), 2026-12-15 |
| [8110-1](#8110-1-front-steering-rack-left-leg) | front-steering-rack-left-leg | adds 1 line to the main model | Signed off by orchestrator (decision 424), 2026-12-16 |
| [8110-1](#8110-1-front-left-steering-universal-joint) | front-left-steering-universal-joint | adds 3 lines to the main model | Signed off by orchestrator (decision 424), 2026-12-15 |
| [8110-1](#8110-1-winch-rope-through-the-hook) | winch-rope-through-the-hook | moves `0 1] [prevCPDist=2] [nextCPDist=25] [cirR=20] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]` (in `8110 - ropeLQ-1.ldr`) to -0.425376 85.128068 5, turned | Signed off by orchestrator (decision 424), 2026-12-24 |
| [8258-1](#8258-1-front-drive-gear-4-high) | front-drive-gear-4-high | moves `8258 - m-1k'ka.ldr` (in `8258 - m-1k'k.ldr`) to 20 -20 0 | Signed off by Erik, 2026-11-14 |
| [8258-1](#8258-1-boom-actuator-u-joint-on-the-turntable-axle) | boom-actuator-u-joint-on-the-turntable-axle | moves `62520.dat` (in `8258 - m-1g''''.ldr`) to 0 0 -50, turned | Signed off by Erik, 2026-11-17 |
| [8273-1](#8273-1-slew-gear-train) | slew-gear-train | adds 5 lines to the main model | Signed off by orchestrator (decision 424), 2026-12-08 |
| [8274-1](#8274-1-auger-arm-half-beams-one-hole-p394) | auger-arm-half-beams-one-hole-p394 | moves `43093.dat` (in `8274 - m-1u.ldr`) to 48.150977 10 -1.197545 | Signed off by orchestrator (decision 424), 2026-12-26 |
| [8274-1](#8274-1-auger-arm-half-beams-one-hole-p395) | auger-arm-half-beams-one-hole-p395 | moves `32449.dat` (in `8274 - m-1u.ldr`) to 44.916977 5 -31.022545 | Signed off by orchestrator (decision 424), 2026-12-26 |
| [8274-1](#8274-1-auger-arm-half-beams-one-hole-p396) | auger-arm-half-beams-one-hole-p396 | moves `32449.dat` (in `8274 - m-1u.ldr`) to 44.916977 -5 -31.022545 | Signed off by orchestrator (decision 424), 2026-12-26 |
| [8274-1](#8274-1-auger-arm-half-beams-one-hole-p397) | auger-arm-half-beams-one-hole-p397 | moves `43093.dat` (in `8274 - m-1u.ldr`) to 41.682977 -10 -60.848545 | Signed off by orchestrator (decision 424), 2026-12-26 |
| [8274-1](#8274-1-auger-arm-coupler-p393) | auger-arm-coupler-p393 | moves `32316.dat` (in `8274 - m-1u.ldr`) to 79.064816 20 -26.561366, turned | Signed off by orchestrator (decision 424), 2026-12-26 |
| [8274-1](#8274-1-auger-crank-turned-p307) | auger-crank-turned-p307 | moves `8274 - m-1mhb.ldr` (in `8274 - m-1mh.ldr`) to 0 -20 10, turned | Signed off by orchestrator (decision 424), 2026-12-26 |
| [8274-1](#8274-1-auger-crank-turned-p316) | auger-crank-turned-p316 | moves `32140.dat` (in `8274 - m-1mh.ldr`) to 0 -20 -20, turned | Signed off by orchestrator (decision 424), 2026-12-26 |
| [8274-1](#8274-1-auger-crank-turned-p317) | auger-crank-turned-p317 | moves `3673.dat` (in `8274 - m-1mh.ldr`) to -51.970265 -49.985186 -30, turned | Signed off by orchestrator (decision 424), 2026-12-26 |
| [8274-1](#8274-1-auger-crank-turned-p318) | auger-crank-turned-p318 | moves `43093.dat` (in `8274 - m-1mh.ldr`) to -61.964568 -32.662325 -30, turned | Signed off by orchestrator (decision 424), 2026-12-26 |
| [8274-1](#8274-1-auger-crank-turned-p321) | auger-crank-turned-p321 | moves `3713.dat` (in `8274 - m-1mh.ldr`) to -61.964568 -32.662325 -40, turned | Signed off by orchestrator (decision 424), 2026-12-26 |
| [8274-1](#8274-1-header-wheel-tyre-one-side-turned) | header-wheel-tyre-one-side-turned | moves `59895.dat` (in `8274 - m-1d''n.ldr`) to 0 0 -35, turned | Signed off by orchestrator (decision 424), 2026-12-26 |
| [8274-1](#8274-1-header-wheel-tyre-other-side-turned) | header-wheel-tyre-other-side-turned | moves `59895.dat` (in `8274 - m-1d''n.ldr`) to 0 0 35, turned | Signed off by orchestrator (decision 424), 2026-12-26 |
| [8281-1](#8281-1-rear-pulleys-onto-their-half-pins) | rear-pulleys-onto-their-half-pins | moves `4185.dat` (in `8281 - Sub24.ldr`) to 14 0 0 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [8285-1](#8285-1-gear-on-the-worm-axle) | gear-on-the-worm-axle | moves `3705.dat` (in `8285 - chassis3.ldr`) to 40 40 20 | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8285-1](#8285-1-gear-on-the-worm) | gear-on-the-worm | moves `3648b.dat` (in `8285 - chassis3.ldr`) to 40 40 20 | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8285-1](#8285-1-gear-on-the-worm-half-bush-1) | gear-on-the-worm-half-bush-1 | moves `32123b.dat` (in `8285 - chassis3.ldr`) to 55 40 20 | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8285-1](#8285-1-gear-on-the-worm-half-bush-2) | gear-on-the-worm-half-bush-2 | moves `32123b.dat` (in `8285 - chassis3.ldr`) to 25 40 20 | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8416-1](#8416-1-crank-connector-axle-right) | crank-connector-axle-right | moves `4519.dat` (in `8416 - Car.ldr`) to 40 0 220 | Signed off by orchestrator (decision 424), 2026-12-22 |
| [8416-1](#8416-1-crank-connector-axle-left) | crank-connector-axle-left | moves `4519.dat` (in `8416 - Car.ldr`) to -40 0 220 | Signed off by orchestrator (decision 424), 2026-12-22 |
| [8466-1](#8466-1-steering-shaft-upper) | steering-shaft-upper | moves `8466 - 8466x3.ldr` (in `8466 - 8466x1.ldr`) to -98.085 -160.438 -80, turned | Signed off by orchestrator (decision 424), 2026-12-21 |
| [8466-1](#8466-1-steering-shaft-lower) | steering-shaft-lower | moves `8466 - 8466x4.ldr` (in `8466 - 8466x1.ldr`) to -219.989 0 0, turned | Signed off by orchestrator (decision 424), 2026-12-21 |
| [8466-1](#8466-1-steering-cross-upper) | steering-cross-upper | moves `3326b.dat` (in `8466 - 8466x1.ldr`) to -98.085 -160.438 -80, turned | Signed off by orchestrator (decision 424), 2026-12-21 |
| [8466-1](#8466-1-steering-wheel-turned) | steering-wheel-turned | moves `2741.dat` (in `8466 - 8466m2.ldr`) to 88 -40 -20, turned | Signed off by orchestrator (decision 424), 2026-12-21 |
| [8466-1](#8466-1-steering-axle-turned) | steering-axle-turned | moves `4519.dat` (in `8466 - 8466m2.ldr`) to 60 -40 -20, turned | Signed off by orchestrator (decision 424), 2026-12-21 |
| [8466-1](#8466-1-steering-joint-turned) | steering-joint-turned | moves `3712.dat` (in `8466 - 8466m2.ldr`) to 40 -40 -20, turned | Signed off by orchestrator (decision 424), 2026-12-21 |
| [8466-1](#8466-1-front-hub-right-turned) | front-hub-right-turned | moves `32496.dat` (in `8466 - 8466b.ldr`) to -20 -20 160, turned | Signed off by orchestrator (decision 424), 2026-12-21 |
| [8466-1](#8466-1-gearbox-joiners-inside-two-rings) | gearbox-joiners-inside-two-rings | adds 2 lines to `8466 - 8466l.ldr` | Signed off by orchestrator (decision 424), 2026-12-23 |
| [8466-1](#8466-1-rear-cross-block-on-its-side) | rear-cross-block-on-its-side | moves `8466 - 8466q-2.ldr` (in `8466 - 8466n.ldr`) to 0 10 -10, turned | Signed off by orchestrator (decision 424), 2026-12-23 |
| [8832-1](#8832-1-roll-bar-brace-right-axle-through-its-toggles) | roll-bar-brace-right-axle-through-its-toggles | moves `3706.dat` to 70 -51.125 105.603, turned | Signed off by Erik, 2026-11-16 |
| [8832-1](#8832-1-roll-bar-brace-left-axle-through-its-toggles) | roll-bar-brace-left-axle-through-its-toggles | moves `3706.dat` to -70 -51.125 105.603, turned | Signed off by Erik, 2026-11-16 |
| [8838-1](#8838-1-axle-with-gears) | axle-with-gears | adds 1 line to the main model | Signed off by Erik, 2026-11-14 |
| [8840-1](#8840-1-v2-rod-p118-to-its-piston) | v2-rod-p118-to-its-piston | moves `2852.dat` (in `8840 - step4b.ldr`) to 0 10 0, turned | Signed off by Erik, 2026-11-17 |
| [8840-1](#8840-1-v2-piston-p120-on-its-rod) | v2-piston-p120-on-its-rod | moves `2851.dat` (in `8840 - step4b.ldr`) to 0 -7.586 35.907, turned | Signed off by Erik, 2026-11-17 |
| [8840-1](#8840-1-v2-rod-p117-to-its-piston) | v2-rod-p117-to-its-piston | moves `2852.dat` (in `8840 - step4b.ldr`) to 0 10 0, turned | Signed off by Erik, 2026-11-17 |
| [8840-1](#8840-1-v2-piston-p121-on-its-rod) | v2-piston-p121-on-its-rod | moves `2851.dat` (in `8840 - step4b.ldr`) to 0 -8.044 -35.711, turned | Signed off by Erik, 2026-11-17 |
| [8844-1](#8844-1-tail-shaft-front-connector) | tail-shaft-front-connector | moves `3651.dat` (in `8844 - model.ldr`) to -20 -164.906 240.036 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [8844-1](#8844-1-tail-shaft-rear-connector) | tail-shaft-rear-connector | moves `3651.dat` (in `8844 - model.ldr`) to -20 -169.094 359.963 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [8844-1](#8844-1-tail-shaft-itself) | tail-shaft-itself | moves `3737.dat` (in `8844 - model.ldr`) to -40 -167.374 301.302 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [8844-1](#8844-1-tail-shaft-gear) | tail-shaft-gear | moves `3647.dat` (in `8844 - model.ldr`) to -40 -164.231 211.29, turned | Signed off by orchestrator (decision 424), 2026-12-23 |
| [8844-1](#8844-1-rear-shaft-itself) | rear-shaft-itself | moves `3737.dat` (in `8844 - tail-1.ldr`) to -60 9.73 -9.999, turned | Signed off by orchestrator (decision 424), 2026-12-23 |
| [8844-1](#8844-1-rear-shaft-connector) | rear-shaft-connector | moves `3651.dat` (in `8844 - tail-1.ldr`) to -40 10 30, turned | Signed off by orchestrator (decision 424), 2026-12-23 |
| [8844-1](#8844-1-rear-shaft-joint) | rear-shaft-joint | moves `3712c03.dat` (in `8844 - tail-1.ldr`) to -60 8.92 -129.996, turned | Signed off by orchestrator (decision 424), 2026-12-23 |
| [8844-1](#8844-1-rear-shaft-gear) | rear-shaft-gear | moves `4019.dat` (in `8844 - tail-1.ldr`) to -60 10.337 79.999, turned | Signed off by orchestrator (decision 424), 2026-12-23 |
| [8844-1](#8844-1-rear-shaft-front-bush) | rear-shaft-front-bush | moves `3713.dat` (in `8844 - tail-1.ldr`) to -60 9.865 10, turned | Signed off by orchestrator (decision 424), 2026-12-23 |
| [8844-1](#8844-1-rear-shaft-rear-bush) | rear-shaft-rear-bush | moves `3713.dat` (in `8844 - tail-1.ldr`) to -60 10.135 50, turned | Signed off by orchestrator (decision 424), 2026-12-23 |
| [8844-1](#8844-1-tail-rotor-band) | tail-rotor-band | adds 36 lines to `8844 - tail-1.ldr` | Signed off by orchestrator (decision 424), 2026-12-23 |
| [8844-1](#8844-1-tail-rotor-band-as-drawn) | tail-rotor-band-as-drawn | removes the drawn rubber band (in `8844 - tail-1.ldr`) | Signed off by orchestrator (decision 424), 2026-12-23 |
| [8845-1](#8845-1-tie-bar-on-its-tile) | tie-bar-on-its-tile | moves `3666.dat` (in `8845 - Dune Buggy.ldr`) to 50 7.097 -311.129 | Signed off by orchestrator (decision 424), 2026-12-26 |
| [8845-1](#8845-1-tie-bar-right-end-on-its-arm) | tie-bar-right-end-on-its-arm | moves `4263.dat` (in `8845 - Dune Buggy.ldr`) to 110 -0.781 -312.518 | Signed off by orchestrator (decision 424), 2026-12-26 |
| [8845-1](#8845-1-tie-bar-left-end-on-its-arm) | tie-bar-left-end-on-its-arm | moves `4262.dat` (in `8845 - Dune Buggy.ldr`) to 10 -0.781 -312.518 | Signed off by orchestrator (decision 424), 2026-12-26 |
| [8845-1](#8845-1-rack-on-the-tie-bar) | rack-on-the-tie-bar | moves `3743.dat` (in `8845 - Dune Buggy.ldr`) to 50 -8.66 -313.907 | Signed off by orchestrator (decision 424), 2026-12-26 |
| [8845-1](#8845-1-steering-column-axle-square-in-its-plate) | steering-column-axle-square-in-its-plate | moves `3705.dat` (in `8845 - Dune Buggy.ldr`) to 90 -83.644 -171.519, turned | Signed off by orchestrator (decision 424), 2026-12-26 |
| [8845-1](#8845-1-steering-column-joint-end-on-its-axle) | steering-column-joint-end-on-its-axle | moves `62520.dat` (in `8845 - Dune Buggy.ldr`) to 90 -44.486 -200.973, turned | Signed off by orchestrator (decision 424), 2026-12-26 |
| [8845-1](#8845-1-steering-column-joint-cross) | steering-column-joint-cross | moves `62519.dat` (in `8845 - Dune Buggy.ldr`) to 90 -44.486 -200.973, turned | Signed off by orchestrator (decision 424), 2026-12-26 |
| [8845-1](#8845-1-steering-column-bush) | steering-column-bush | moves `3713.dat` (in `8845 - Dune Buggy.ldr`) to 90 -90.836 -166.109, turned | Signed off by orchestrator (decision 424), 2026-12-26 |
| [8845-1](#8845-1-steering-wheel-on-its-column) | steering-wheel-on-its-column | moves `4185.dat` (in `8845 - Dune Buggy.ldr`) to 90 -111.614 -150.48, turned | Signed off by orchestrator (decision 424), 2026-12-26 |
| [8848-1](#8848-1-front-drive-axle-clear-of-the-differential) | front-drive-axle-clear-of-the-differential | moves `3707.dat` (in `8848 - power_train_front.ldr`) to -8 18 232 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [8850-1](#8850-1-v6-piston-onto-its-rod-241) | v6-piston-onto-its-rod-241 | moves `2851.dat` (in `8850 - Rally Support Truck Engine.ldr`) to 25.534 -14.366 40 | Signed off by orchestrator (decision 424), 2026-12-17 |
| [8850-1](#8850-1-v6-piston-onto-its-rod-245) | v6-piston-onto-its-rod-245 | moves `2851.dat` (in `8850 - Rally Support Truck Engine.ldr`) to -25.207 -14.985 80 | Signed off by orchestrator (decision 424), 2026-12-17 |
| [8850-1](#8850-1-v6-piston-onto-its-rod-246) | v6-piston-onto-its-rod-246 | moves `2851.dat` (in `8850 - Rally Support Truck Engine.ldr`) to 37.855 -24.708 80 | Signed off by orchestrator (decision 424), 2026-12-17 |
| [8850-1](#8850-1-v6-piston-onto-its-rod-249) | v6-piston-onto-its-rod-249 | moves `2851.dat` (in `8850 - Rally Support Truck Engine.ldr`) to -37.356 -25.183 120 | Signed off by orchestrator (decision 424), 2026-12-17 |
| [8850-1](#8850-1-v6-rod-onto-its-bore-242) | v6-rod-onto-its-bore-242 | moves `2852.dat` (in `8850 - Rally Support Truck Engine.ldr`) to -10 4 40, turned | Signed off by orchestrator (decision 424), 2026-12-17 |
| [8850-1](#8850-1-v6-piston-onto-its-rod-242) | v6-piston-onto-its-rod-242 | moves `2851.dat` (in `8850 - Rally Support Truck Engine.ldr`) to -37.356 -25.183 40 | Signed off by orchestrator (decision 424), 2026-12-17 |
| [8850-1](#8850-1-crank-p240-onto-the-axle) | crank-p240-onto-the-axle | moves `2853.dat` (in `8850 - Rally Support Truck Engine.ldr`) to 0 4 40 | Signed off by orchestrator (decision 424), 2026-12-17 |
| [8850-1](#8850-1-crank-p243-onto-the-axle) | crank-p243-onto-the-axle | moves `2854.dat` (in `8850 - Rally Support Truck Engine.ldr`) to 0 4 60 | Signed off by orchestrator (decision 424), 2026-12-17 |
| [8850-1](#8850-1-crank-pin-p244-onto-the-axle) | crank-pin-p244-onto-the-axle | moves `3704.dat` (in `8850 - Rally Support Truck Engine.ldr`) to 10 4 80 | Signed off by orchestrator (decision 424), 2026-12-17 |
| [8850-1](#8850-1-crank-p247-onto-the-axle) | crank-p247-onto-the-axle | moves `2854.dat` (in `8850 - Rally Support Truck Engine.ldr`) to 0 4 100 | Signed off by orchestrator (decision 424), 2026-12-17 |
| [8850-1](#8850-1-crank-p248-onto-the-axle) | crank-p248-onto-the-axle | moves `2853.dat` (in `8850 - Rally Support Truck Engine.ldr`) to 0 4 120, turned | Signed off by orchestrator (decision 424), 2026-12-17 |
| [8850-1](#8850-1-end-axle-p251-onto-the-axle) | end-axle-p251-onto-the-axle | moves `3704.dat` (in `8850 - Rally Support Truck Engine.ldr`) to 0 4 150 | Signed off by orchestrator (decision 424), 2026-12-17 |
| [8850-1](#8850-1-rod-p241-with-its-pin) | rod-p241-with-its-pin | moves `2852.dat` (in `8850 - Rally Support Truck Engine.ldr`) to -10 4 40, turned | Signed off by orchestrator (decision 424), 2026-12-17 |
| [8850-1](#8850-1-rod-p245-with-its-pin) | rod-p245-with-its-pin | moves `2852.dat` (in `8850 - Rally Support Truck Engine.ldr`) to 10 4 80, turned | Signed off by orchestrator (decision 424), 2026-12-17 |
| [8850-1](#8850-1-rod-p246-with-its-pin) | rod-p246-with-its-pin | moves `2852.dat` (in `8850 - Rally Support Truck Engine.ldr`) to 10 4 80, turned | Signed off by orchestrator (decision 424), 2026-12-17 |
| [8850-1](#8850-1-rod-p249-with-its-pin) | rod-p249-with-its-pin | moves `2852.dat` (in `8850 - Rally Support Truck Engine.ldr`) to -10 4 120, turned | Signed off by orchestrator (decision 424), 2026-12-17 |
| [8850-1](#8850-1-rod-p250-with-its-pin) | rod-p250-with-its-pin | moves `2852.dat` (in `8850 - Rally Support Truck Engine.ldr`) to -10 4 120, turned | Signed off by orchestrator (decision 424), 2026-12-17 |
| [8850-1](#8850-1-v6-piston-onto-its-rod-250) | v6-piston-onto-its-rod-250 | moves `2851.dat` (in `8850 - Rally Support Truck Engine.ldr`) to 25.534 -14.366 120 | Signed off by orchestrator (decision 424), 2026-12-17 |
| [8851-1](#8851-1-bucket-link-left-to-lugs) | bucket-link-left-to-lugs | moves `4263.dat` (in `8851 - arm.ldr`) to -356.905443 -18 -146.156246, turned | Signed off by orchestrator (decision 424), 2026-12-05 |
| [8851-1](#8851-1-bucket-link-right-to-lugs) | bucket-link-right-to-lugs | moves `4263.dat` (in `8851 - arm.ldr`) to -356.905443 -56 -146.156246, turned | Signed off by orchestrator (decision 424), 2026-12-05 |
| [8851-1](#8851-1-bucket-on-links-axle) | bucket-on-links-axle | moves `4700.dat` (in `8851 - arm.ldr`) to -293.563 -37 -165.563, turned | Signed off by orchestrator (decision 424), 2026-12-05 |
| [8851-1](#8851-1-bucket-links-axle-to-lugs) | bucket-links-axle-to-lugs | moves `3705.dat` (in `8851 - arm.ldr`) to -377.048885 -36 -168.388523, turned | Signed off by orchestrator (decision 424), 2026-12-05 |
| [8851-1](#8851-1-bucket-links-axle-bush-a) | bucket-links-axle-bush-a | moves `4265a.dat` (in `8851 - arm.ldr`) to -377.048885 -67 -168.388523, turned | Signed off by orchestrator (decision 424), 2026-12-05 |
| [8851-1](#8851-1-bucket-links-axle-bush-b) | bucket-links-axle-bush-b | moves `4265a.dat` (in `8851 - arm.ldr`) to -377.048885 -7 -168.388523, turned | Signed off by orchestrator (decision 424), 2026-12-05 |
| [8859-1](#8859-1-top-link-on-both-axles) | top-link-on-both-axles | moves `3702.dat` to -95 -98.999 140.167, turned | Signed off by orchestrator (decision 424), 2026-12-04 |
| [8868-1](#8868-1-rod-line-1368-on-its-piston) | rod-line-1368-on-its-piston | moves `2852.dat` (in `8868-1 - Motorblock.ldr`) to 10 10 30, turned | Signed off by Erik, 2026-11-18 |
| [8868-1](#8868-1-piston-line-1384-on-its-rod) | piston-line-1384-on-its-rod | moves `2851.dat` (in `8868-1 - Motorblock.ldr`) to -25.908 -7.624 30 | Signed off by Erik, 2026-11-18 |
| [8868-1](#8868-1-rod-line-1372-on-its-piston) | rod-line-1372-on-its-piston | moves `2852.dat` (in `8868-1 - Motorblock.ldr`) to -10 10 70, turned | Signed off by Erik, 2026-11-18 |
| [8868-1](#8868-1-piston-line-1382-on-its-rod) | piston-line-1382-on-its-rod | moves `2851.dat` (in `8868-1 - Motorblock.ldr`) to 25.908 -7.624 70 | Signed off by Erik, 2026-11-18 |
| [8868-1](#8868-1-rod-line-1373-on-its-piston) | rod-line-1373-on-its-piston | moves `2852.dat` (in `8868-1 - Motorblock.ldr`) to -10 10 70, turned | Signed off by Erik, 2026-11-18 |
| [8868-1](#8868-1-piston-line-1385-on-its-rod) | piston-line-1385-on-its-rod | moves `2851.dat` (in `8868-1 - Motorblock.ldr`) to -37.413 -19.129 70 | Signed off by Erik, 2026-11-18 |
| [8868-1](#8868-1-rod-line-1378-on-its-piston) | rod-line-1378-on-its-piston | moves `2852.dat` (in `8868-1 - Motorblock.ldr`) to 10 10 110, turned | Signed off by Erik, 2026-11-18 |
| [8868-1](#8868-1-piston-line-1386-on-its-rod) | piston-line-1386-on-its-rod | moves `2851.dat` (in `8868-1 - Motorblock.ldr`) to -25.908 -7.624 110 | Signed off by Erik, 2026-11-18 |
| [9396-1](#9396-1-left-inner-main-wheel) | left-inner-main-wheel | adds 3 lines to the main model | Signed off by Erik, 2026-11-14 |
| [9396-1](#9396-1-tail-rotor-shaft-lower-axle) | tail-rotor-shaft-lower-axle | moves `4519.dat` (in `9396 - 9396-1.ldr`) to 0 -192.529 962.139, turned | Signed off by orchestrator (decision 424), 2026-12-26 |
| [9396-1](#9396-1-tail-rotor-shaft-joiner) | tail-rotor-shaft-joiner | moves `59443.DAT` (in `9396 - 9396-1.ldr`) to 0 -216.899 979.635, turned | Signed off by orchestrator (decision 424), 2026-12-26 |
| [9396-1](#9396-1-tail-rotor-shaft-lower-bearing) | tail-rotor-shaft-lower-bearing | moves `87408.dat` (in `9396 - 9396-1.ldr`) to 0 -200.653 967.972, turned | Signed off by orchestrator (decision 424), 2026-12-26 |
| [9396-1](#9396-1-tail-rotor-shaft-lower-gear) | tail-rotor-shaft-lower-gear | moves `6589.dat` (in `9396 - 9396-1.ldr`) to 0 -181.969 954.558, turned | Signed off by orchestrator (decision 424), 2026-12-26 |
| [9396-1](#9396-1-tail-rotor-shaft-upper-bearing) | tail-rotor-shaft-upper-bearing | moves `87408.dat` (in `9396 - 9396-1.ldr`) to 0 -275.419 1021.655, turned | Signed off by orchestrator (decision 424), 2026-12-26 |
| [9396-1](#9396-1-tail-rotor-shaft-upper-axle) | tail-rotor-shaft-upper-axle | moves `32209.dat` (in `9396 - 9396-1.ldr`) to 0 -261.61 1011.732, turned | Signed off by orchestrator (decision 424), 2026-12-26 |
| [9396-1](#9396-1-tail-rotor-shaft-upper-gear) | tail-rotor-shaft-upper-gear | moves `32270.dat` (in `9396 - 9396-1.ldr`) to 0 -299.79 1039.15, turned | Signed off by orchestrator (decision 424), 2026-12-26 |
| [9397-1](#9397-1-plough-link-beam-level) | plough-link-beam-level | moves `32316.dat` (in `9397 - 9397B.ldr`) to 0 -83.3547 -529.8725, turned | Signed off by Erik, 2026-11-18 |
| [9397-1](#9397-1-plough-link-pin-in-its-hole) | plough-link-pin-in-its-hole | moves `32556.dat` (in `9397 - 9397B.ldr`) to 0 -43.3514 -529.886 | Signed off by Erik, 2026-11-18 |
| [10194-1](#10194-1-rear-driver-in-line) | rear-driver-in-line | moves `85489A.DAT` (in `10194 - locomotive.ldr`) to -85 -46 49.97 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [10194-1](#10194-1-rear-drivers-traction-band) | rear-drivers-traction-band | moves `85544.DAT` (in `10194 - locomotive.ldr`) to -85 -46 49.47 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [41999-1](#41999-1-shock-absorbers-the-file-lacks) | shock-absorbers-the-file-lacks | adds 16 lines to the main model | Signed off by Erik, 2026-11-15 |
| [41999-1](#41999-1-steering-shaft-on-its-axles-line) | steering-shaft-on-its-axles-line | moves `99008.dat` (in `41999 - step20-2.ldr`) to 0 -6.104 -49.626, turned | Signed off by orchestrator (decision 424), 2026-12-23 |
| [41999-1](#41999-1-steering-shafts-yoke-with-it) | steering-shafts-yoke-with-it | moves `62520.dat` (in `41999 - step20-2.ldr`) to 0 0 0, turned | Signed off by orchestrator (decision 424), 2026-12-23 |
| [41999-1](#41999-1-steering-servo-the-file-lacks) | steering-servo-the-file-lacks | adds 1 line to the main model | Signed off by orchestrator (decision 424), 2026-12-23 |
| [41999-1](#41999-1-xl-motors-the-file-lacks) | xl-motors-the-file-lacks | adds 2 lines to the main model | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42000-1](#42000-1-right-rear-driver-in-its-hub) | right-rear-driver-in-its-hub | moves `32494.dat` (in `42000 - 42000.L3B.ldr`) to 220 -60 640 | Signed off by Erik, 2026-11-18 |
| [42000-1](#42000-1-left-rear-driver-in-its-hub) | left-rear-driver-in-its-hub | moves `32494.dat` (in `42000 - 42000.L3B.ldr`) to -220 -60 640 | Signed off by Erik, 2026-11-18 |
| [42000-1](#42000-1-left-front-rocker-p559) | left-front-rocker-p559 | moves `32056.dat` (in `42000 - 42000.L3B.ldr`) to -60 -85 -260, turned | Signed off by Erik, 2026-11-18 |
| [42000-1](#42000-1-left-front-rocker-p560) | left-front-rocker-p560 | moves `2736.dat` (in `42000 - 42000.L3B.ldr`) to -53.8116 -90 -299.5184, turned | Signed off by Erik, 2026-11-18 |
| [42000-1](#42000-1-left-front-rocker-p561) | left-front-rocker-p561 | moves `32056.dat` (in `42000 - 42000.L3B.ldr`) to -60 -75 -260, turned | Signed off by Erik, 2026-11-18 |
| [42000-1](#42000-1-left-front-rocker-p562) | left-front-rocker-p562 | moves `2780.dat` (in `42000 - 42000.L3B.ldr`) to -40.2408 -90 -256.9058, turned | Signed off by Erik, 2026-11-18 |
| [42000-1](#42000-1-left-front-rocker-p563) | left-front-rocker-p563 | moves `32523.dat` (in `42000 - 42000.L3B.ldr`) to -40.2408 -100 -256.9058, turned | Signed off by Erik, 2026-11-18 |
| [42000-1](#42000-1-left-front-rocker-p564) | left-front-rocker-p564 | moves `87083.dat` (in `42000 - 42000.L3B.ldr`) to -20.4816 -90 -253.8116, turned | Signed off by Erik, 2026-11-18 |
| [42000-1](#42000-1-left-front-rocker-p568) | left-front-rocker-p568 | moves `3713.dat` (in `42000 - 42000.L3B.ldr`) to -20.4816 -60 -253.8116, turned | Signed off by Erik, 2026-11-18 |
| [42000-1](#42000-1-left-front-rocker-p569) | left-front-rocker-p569 | moves `87083.dat` (in `42000 - 42000.L3B.ldr`) to -60 -90 -260, turned | Signed off by Erik, 2026-11-18 |
| [42000-1](#42000-1-left-front-pushrod-p571) | left-front-pushrod-p571 | moves `32293.dat` (in `42000 - 42000.L3B.ldr`) to -53.8116 -102 -299.5184, turned | Signed off by Erik, 2026-11-18 |
| [42000-1](#42000-1-left-front-shock-cylinder-p566) | left-front-shock-cylinder-p566 | moves `4255.dat` (in `42000 - 42000.L3B.ldr`) to -20.4816 -120 -253.8116, turned | Signed off by Erik, 2026-11-18 |
| [42000-1](#42000-1-right-front-rocker-p573) | right-front-rocker-p573 | moves `32056.dat` (in `42000 - 42000.L3B.ldr`) to 60 -85 -260, turned | Signed off by Erik, 2026-11-18 |
| [42000-1](#42000-1-right-front-rocker-p574) | right-front-rocker-p574 | moves `2736.dat` (in `42000 - 42000.L3B.ldr`) to 53.8116 -90 -299.5184, turned | Signed off by Erik, 2026-11-18 |
| [42000-1](#42000-1-right-front-rocker-p575) | right-front-rocker-p575 | moves `32056.dat` (in `42000 - 42000.L3B.ldr`) to 60 -75 -260, turned | Signed off by Erik, 2026-11-18 |
| [42000-1](#42000-1-right-front-rocker-p576) | right-front-rocker-p576 | moves `2780.dat` (in `42000 - 42000.L3B.ldr`) to 40.2408 -90 -256.9058, turned | Signed off by Erik, 2026-11-18 |
| [42000-1](#42000-1-right-front-rocker-p577) | right-front-rocker-p577 | moves `3713.dat` (in `42000 - 42000.L3B.ldr`) to 20.4816 -60 -253.8116, turned | Signed off by Erik, 2026-11-18 |
| [42000-1](#42000-1-right-front-rocker-p578) | right-front-rocker-p578 | moves `87083.dat` (in `42000 - 42000.L3B.ldr`) to 20.4816 -90 -253.8116, turned | Signed off by Erik, 2026-11-18 |
| [42000-1](#42000-1-right-front-rocker-p579) | right-front-rocker-p579 | moves `87083.dat` (in `42000 - 42000.L3B.ldr`) to 60 -90 -260, turned | Signed off by Erik, 2026-11-18 |
| [42000-1](#42000-1-right-front-rocker-p581) | right-front-rocker-p581 | moves `32523.dat` (in `42000 - 42000.L3B.ldr`) to 40.2408 -100 -256.9058, turned | Signed off by Erik, 2026-11-18 |
| [42000-1](#42000-1-right-front-pushrod-p580) | right-front-pushrod-p580 | moves `32293.dat` (in `42000 - 42000.L3B.ldr`) to 53.8116 -102 -299.5184, turned | Signed off by Erik, 2026-11-18 |
| [42000-1](#42000-1-right-front-shock-cylinder-p582) | right-front-shock-cylinder-p582 | moves `4255.dat` (in `42000 - 42000.L3B.ldr`) to 20.4816 -120 -253.8116, turned | Signed off by Erik, 2026-11-18 |
| [42006-1](#42006-1-stick-shaft-driver-into-cup-p395) | stick-shaft-driver-into-cup-p395 | moves `32494.dat` (in `42006 - 42006.L3B.ldr`) to -18.879251 -252.74643 -172.701599, turned | Signed off by orchestrator (decision 424), 2026-12-08 |
| [42006-1](#42006-1-stick-shaft-driver-into-cup-p462) | stick-shaft-driver-into-cup-p462 | moves `3707.dat` (in `42006 - 42006.L3B.ldr`) to -12.035584 -346.72067 -219.036043, turned | Signed off by orchestrator (decision 424), 2026-12-08 |
| [42006-1](#42006-1-stick-shaft-driver-into-cup-p463) | stick-shaft-driver-into-cup-p463 | moves `59443.dat` (in `42006 - 42006.L3B.ldr`) to -6.821299 -418.32082 -254.337827, turned | Signed off by orchestrator (decision 424), 2026-12-08 |
| [42006-1](#42006-1-stick-shaft-driver-into-cup-p464) | stick-shaft-driver-into-cup-p464 | moves `32209.dat` (in `42006 - 42006.L3B.ldr`) to -3.106224 -469.336003 -279.490894, turned | Signed off by orchestrator (decision 424), 2026-12-08 |
| [42006-1](#42006-1-stick-shaft-driver-into-cup-p465) | stick-shaft-driver-into-cup-p465 | moves `62520.dat` (in `42006 - 42006.L3B.ldr`) to 1 -525.721 -307.291, turned | Signed off by orchestrator (decision 424), 2026-12-08 |
| [42006-1](#42006-1-stick-shaft-driver-into-cup-p467) | stick-shaft-driver-into-cup-p467 | moves `62519.dat` (in `42006 - 42006.L3B.ldr`) to 1 -525.721 -307.291, turned | Signed off by orchestrator (decision 424), 2026-12-08 |
| [42006-1](#42006-1-grab-shaft-driver-into-cup-p411) | grab-shaft-driver-into-cup-p411 | moves `32494.dat` (in `42006 - 42006.L3B.ldr`) to 20.831684 -252.187386 -172.803862, turned | Signed off by orchestrator (decision 424), 2026-12-08 |
| [42006-1](#42006-1-grab-shaft-driver-into-cup-p431) | grab-shaft-driver-into-cup-p431 | moves `59443.dat` (in `42006 - 42006.L3B.ldr`) to 12.608817 -317.089059 -227.0737, turned | Signed off by orchestrator (decision 424), 2026-12-08 |
| [42006-1](#42006-1-grab-shaft-driver-into-cup-p432) | grab-shaft-driver-into-cup-p432 | moves `4519.dat` (in `42006 - 42006.L3B.ldr`) to 15.510948 -294.182815 -207.918873, turned | Signed off by orchestrator (decision 424), 2026-12-08 |
| [42006-1](#42006-1-grab-shaft-driver-into-cup-p433) | grab-shaft-driver-into-cup-p433 | moves `32209.dat` (in `42006 - 42006.L3B.ldr`) to 7.094692 -360.611504 -263.465767, turned | Signed off by orchestrator (decision 424), 2026-12-08 |
| [42006-1](#42006-1-grab-shaft-driver-into-cup-p434) | grab-shaft-driver-into-cup-p434 | moves `62520.dat` (in `42006 - 42006.L3B.ldr`) to 1 -408.715 -303.689, turned | Signed off by orchestrator (decision 424), 2026-12-08 |
| [42006-1](#42006-1-grab-shaft-driver-into-cup-p436) | grab-shaft-driver-into-cup-p436 | moves `62519.dat` (in `42006 - 42006.L3B.ldr`) to 1 -408.715 -303.689, turned | Signed off by orchestrator (decision 424), 2026-12-08 |
| [42022-1](#42022-1-right-rear-tyre-is-the-large-one) | right-rear-tyre-is-the-large-one | moves `44309.dat` (in `42022 - Sub 06.ldr`) to where it was | Signed off by orchestrator (decision 424), 2026-12-12 |
| [42038-1](#42038-1-rear-left-tread-on-its-unit) | rear-left-tread-on-its-unit | moves `42038 - technicChainTread38Closed-1.ldr` to -165 161.666 300.4165 | Signed off by Erik, 2026-11-18 |
| [42038-1](#42038-1-rear-right-tread-on-its-unit) | rear-right-tread-on-its-unit | moves `42038 - technicChainTread38Closed-1.ldr` to 165 161.666 300.4155 | Signed off by Erik, 2026-11-18 |
| [42040-1](#42040-1-seats-on-their-pins) | seats-on-their-pins | moves `42040 - seats.ldr` to -160 -211.6552 -70.6371 | Signed off by Erik, 2026-11-15 |
| [42040-1](#42040-1-joiner-on-the-crank) | joiner-on-the-crank | adds 1 line to the main model | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42040-1](#42040-1-left-aileron-axle-on-its-line) | left-aileron-axle-on-its-line | moves `42040 - tailside.ldr` (in `42040 - tail.ldr`) to -40 -0.0117 -320.0106 | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42040-1](#42040-1-right-aileron-axle-on-its-line) | right-aileron-axle-on-its-line | moves `42040 - tailside2.ldr` (in `42040 - tail.ldr`) to 80 -0.0117 -320.0106 | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42040-1](#42040-1-axles-through-the-wing-beams) | axles-through-the-wing-beams | adds 2 lines to the main model | Signed off by orchestrator (decision 424), 2026-12-26 |
| [42040-1](#42040-1-wing-pins-of-the-second-beam) | wing-pins-of-the-second-beam | adds 2 lines to the main model | Signed off by orchestrator (decision 424), 2026-12-26 |
| [42042-1](#42042-1-left-tread-on-its-wheels) | left-tread-on-its-wheels | moves `42042 - technicChainTread38Closed-1.ldr` to -210 -70 60 | Signed off by Erik, 2026-11-18 |
| [42045-1](#42045-1-axle-p39-in-crankshaft) | axle-p39-in-crankshaft | moves `4519.dat` to -20 -43.355 10.695 | Signed off by orchestrator (decision 424), 2026-12-01 |
| [42050-1](#42050-1-wheelie-actuator-bevel-on-its-axis) | wheelie-actuator-bevel-on-its-axis | moves `32270.dat` (in `42050 - linact.ldr`) to -280.431 -6.163 0, turned | Signed off by Erik, 2026-11-17 |
| [42052-1](#42052-1-no-third-link-pin-p586) | no-third-link-pin-p586 | removes `3673.dat` | Signed off by Erik, 2026-11-15 |
| [42055-1](#42055-1-bucket-in-line-1) | bucket-in-line-1 | moves `32073.dat` (in `42055 - diggerbucketring.ldr`) to 40 141.421 141.421, turned | Signed off by orchestrator (decision 424), 2026-12-21 |
| [42055-1](#42055-1-bucket-in-line-2) | bucket-in-line-2 | moves `3713.dat` (in `42055 - diggerbucketring.ldr`) to 20 141.421 141.421, turned | Signed off by orchestrator (decision 424), 2026-12-21 |
| [42055-1](#42055-1-bucket-in-line-3) | bucket-in-line-3 | moves `32054.dat` (in `42055 - diggerbucketring.ldr`) to 20 100 173.205, turned | Signed off by orchestrator (decision 424), 2026-12-21 |
| [42055-1](#42055-1-bucket-in-line-4) | bucket-in-line-4 | moves `43857.dat` (in `42055 - diggerbucketring.ldr`) to 20 109.953 174.174, turned | Signed off by orchestrator (decision 424), 2026-12-21 |
| [42055-1](#42055-1-bucket-in-line-5) | bucket-in-line-5 | moves `6558.dat` (in `42055 - diggerbucketring.ldr`) to 40 119.906 175.142, turned | Signed off by orchestrator (decision 424), 2026-12-21 |
| [42055-1](#42055-1-bucket-in-line-6) | bucket-in-line-6 | moves `11214.dat` (in `42055 - diggerbucketring.ldr`) to 60 100 173.205, turned | Signed off by orchestrator (decision 424), 2026-12-21 |
| [42055-1](#42055-1-bucket-in-line-7) | bucket-in-line-7 | moves `43857.dat` (in `42055 - diggerbucketring.ldr`) to 60 109.953 174.174, turned | Signed off by orchestrator (decision 424), 2026-12-21 |
| [42055-1](#42055-1-bucket-in-line-8) | bucket-in-line-8 | moves `3713.dat` (in `42055 - diggerbucketring.ldr`) to 60 141.421 141.421, turned | Signed off by orchestrator (decision 424), 2026-12-21 |
| [42055-1](#42055-1-bucket-in-line-9) | bucket-in-line-9 | moves `42055 - 24120.dat` (in `42055 - diggerbucketring.ldr`) to 40 130.664 158.282, turned | Signed off by orchestrator (decision 424), 2026-12-21 |
| [42063-1](#42063-1-front-tyre-on-its-rim) | front-tyre-on-its-rim | moves `11957.dat` (in `42063 - frontfork.ldr`) to 40 -20 -140 | Signed off by orchestrator (decision 424), 2026-12-12 |
| [42063-1](#42063-1-rear-tyre-on-its-rim) | rear-tyre-on-its-rim | moves `11957.dat` (in `42063 - bike.ldr`) to 0 27.823 298.023 | Signed off by orchestrator (decision 424), 2026-12-12 |
| [42064-1](#42064-1-hatch-20-high) | hatch-20-high | moves `42064 - hatch.ldr` (in `42064 - ship.ldr`) to 0 -110 -380 | Signed off by Erik, 2026-11-14 |
| [42064-1](#42064-1-tail-bevel-onto-its-mate) | tail-bevel-onto-its-mate | moves `6589.dat` (in `42064 - helico.ldr`) to -17 -40 160 | Signed off by orchestrator (decision 424), 2026-12-08 |
| [42066-1](#42066-1-motor-group-motor) | motor-group-motor | moves `42066 - powerFuncMotorM-LQ-1.ldr` (in `42066 - jet.ldr`) to 20 20 30 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42066-1](#42066-1-motor-group-long-beam) | motor-group-long-beam | moves `32278.dat` (in `42066 - jet.ldr`) to -20 40 60 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42066-1](#42066-1-motor-group-axle-5) | motor-group-axle-5 | moves `32073.dat` (in `42066 - jet.ldr`) to -40 40 160 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42066-1](#42066-1-motor-group-bush) | motor-group-bush | moves `3713.dat` (in `42066 - jet.ldr`) to -40 40 160 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42066-1](#42066-1-motor-group-gear-18948) | motor-group-gear-18948 | moves `18948.dat` (in `42066 - jet.ldr`) to 20 40 160 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42066-1](#42066-1-motor-group-axle-9) | motor-group-axle-9 | moves `60485.dat` (in `42066 - jet.ldr`) to 40 40 200 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42066-1](#42066-1-motor-group-liftarm-32056) | motor-group-liftarm-32056 | moves `32056.dat` (in `42066 - jet.ldr`) to -5 0 200 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42066-1](#42066-1-motor-group-liftarm-32056-2) | motor-group-liftarm-32056-2 | moves `32056.dat` (in `42066 - jet.ldr`) to 5 0 200 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42066-1](#42066-1-motor-group-cross-block-42003) | motor-group-cross-block-42003 | moves `42003.dat` (in `42066 - jet.ldr`) to 20 20 200 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42066-1](#42066-1-motor-group-bush-2) | motor-group-bush-2 | moves `3713.dat` (in `42066 - jet.ldr`) to 40 40 200 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42066-1](#42066-1-motor-group-pin) | motor-group-pin | moves `2780.dat` (in `42066 - jet.ldr`) to 20 20 210 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42066-1](#42066-1-motor-group-long-beam-2) | motor-group-long-beam-2 | moves `32278.dat` (in `42066 - jet.ldr`) to 60 40 60 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42066-1](#42066-1-motor-group-liftarm-60484) | motor-group-liftarm-60484 | moves `60484.dat` (in `42066 - jet.ldr`) to 80 0 60 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42066-1](#42066-1-motor-group-liftarm-32140) | motor-group-liftarm-32140 | moves `32140.dat` (in `42066 - jet.ldr`) to -60 40 160 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42066-1](#42066-1-motor-group-gear-32269) | motor-group-gear-32269 | moves `32269.dat` (in `42066 - jet.ldr`) to 80 40 160 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42066-1](#42066-1-motor-group-gear-32270) | motor-group-gear-32270 | moves `32270.dat` (in `42066 - jet.ldr`) to 80 40 200 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42066-1](#42066-1-motor-group-axle-joiner) | motor-group-axle-joiner | moves `59443.dat` (in `42066 - jet.ldr`) to -50 40 200 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42066-1](#42066-1-motor-group-axle-pin) | motor-group-axle-pin | moves `3749.dat` (in `42066 - jet.ldr`) to -70 40 200 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42066-1](#42066-1-motor-group-beam-7) | motor-group-beam-7 | moves `32524.dat` (in `42066 - jet.ldr`) to -80 40 140 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42066-1](#42066-1-motor-group-crank) | motor-group-crank | moves `42066 - 33299a.dat` (in `42066 - jet.ldr`) to 100 40 160 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42066-1](#42066-1-motor-group-axle-4) | motor-group-axle-4 | moves `3705.dat` (in `42066 - jet.ldr`) to 20 0 210.001 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42066-1](#42066-1-motor-group-liftarm-60483) | motor-group-liftarm-60483 | moves `60483.dat` (in `42066 - jet.ldr`) to 20 0 220.001 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42066-1](#42066-1-motor-group-rim-56908) | motor-group-rim-56908 | moves `56908.dat` (in `42066 - jet.ldr`) to 20 0 250 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42066-1](#42066-1-motor-group-axle-pin-2) | motor-group-axle-pin-2 | moves `3749.dat` (in `42066 - jet.ldr`) to 70 -1.846 145.463 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42066-1](#42066-1-motor-group-link) | motor-group-link | moves `32523.dat` (in `42066 - jet.ldr`) to 80 3.169 164.827 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42066-1](#42066-1-motor-group-link-pin) | motor-group-link-pin | moves `43093.dat` (in `42066 - jet.ldr`) to 100 8.129 184.205 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42068-1](#42068-1-gearbox-axle-pushed-in-to-its-stop) | gearbox-axle-pushed-in-to-its-stop | moves `87083.dat` (in `42068 - gearbox.ldr`) to -20 -40 72 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42069-1](#42069-1-roof-bevel-inside-the-fork) | roof-bevel-inside-the-fork | moves `42069 - 32198.dat` to -17 -290 80 | Signed off by orchestrator (decision 424), 2026-12-04 |
| [42069-1](#42069-1-right-door-spring-leans-on-to-its-pin) | right-door-spring-leans-on-to-its-pin | moves `41838.dat` to -40.00022 -269.99961 60, turned | Signed off by orchestrator (decision 424), 2026-12-25 |
| [42069-1](#42069-1-right-door-spring-cylinder-and-spring) | right-door-spring-cylinder-and-spring | adds 2 lines to the main model | Signed off by orchestrator (decision 424), 2026-12-25 |
| [42069-1](#42069-1-left-door-spring-leans-on-to-its-pin) | left-door-spring-leans-on-to-its-pin | moves `41838.dat` to 40.00022 -269.99961 60, turned | Signed off by orchestrator (decision 424), 2026-12-25 |
| [42069-1](#42069-1-left-door-spring-cylinder-and-spring) | left-door-spring-cylinder-and-spring | adds 2 lines to the main model | Signed off by orchestrator (decision 424), 2026-12-25 |
| [42069-1](#42069-1-winch-string-wound-as-page-56-01) | winch-string-wound-as-page-56-01 | moves `0 1] [prevCPDist=12] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]` (in `42069 - ropeLQ-1.ldr`) to 6.314464 11.313708 -14 | Signed off by orchestrator (decision 424), 2026-12-28 |
| [42069-1](#42069-1-winch-string-wound-as-page-56-02) | winch-string-wound-as-page-56-02 | moves `0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]` (in `42069 - ropeLQ-1.ldr`) to -16.312953 -11.313708 -16 | Signed off by orchestrator (decision 424), 2026-12-28 |
| [42069-1](#42069-1-winch-string-wound-as-page-56-03) | winch-string-wound-as-page-56-03 | moves `0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]` (in `42069 - ropeLQ-1.ldr`) to 6.314464 11.313708 -11 | Signed off by orchestrator (decision 424), 2026-12-28 |
| [42069-1](#42069-1-winch-string-wound-as-page-56-04) | winch-string-wound-as-page-56-04 | moves `0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]` (in `42069 - ropeLQ-1.ldr`) to -16.312953 -11.313708 -13 | Signed off by orchestrator (decision 424), 2026-12-28 |
| [42069-1](#42069-1-winch-string-wound-as-page-56-05) | winch-string-wound-as-page-56-05 | moves `0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]` (in `42069 - ropeLQ-1.ldr`) to 6.314464 11.313708 -8 | Signed off by orchestrator (decision 424), 2026-12-28 |
| [42069-1](#42069-1-winch-string-wound-as-page-56-06) | winch-string-wound-as-page-56-06 | moves `0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]` (in `42069 - ropeLQ-1.ldr`) to -16.312953 -11.313708 -10 | Signed off by orchestrator (decision 424), 2026-12-28 |
| [42069-1](#42069-1-winch-string-wound-as-page-56-07) | winch-string-wound-as-page-56-07 | moves `0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]` (in `42069 - ropeLQ-1.ldr`) to 6.314464 11.313708 -5 | Signed off by orchestrator (decision 424), 2026-12-28 |
| [42069-1](#42069-1-winch-string-wound-as-page-56-08) | winch-string-wound-as-page-56-08 | moves `0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]` (in `42069 - ropeLQ-1.ldr`) to -16.312953 -11.313708 -7 | Signed off by orchestrator (decision 424), 2026-12-28 |
| [42069-1](#42069-1-winch-string-wound-as-page-56-09) | winch-string-wound-as-page-56-09 | moves `0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]` (in `42069 - ropeLQ-1.ldr`) to 6.314464 11.313708 -2 | Signed off by orchestrator (decision 424), 2026-12-28 |
| [42069-1](#42069-1-winch-string-wound-as-page-56-10) | winch-string-wound-as-page-56-10 | moves `0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]` (in `42069 - ropeLQ-1.ldr`) to -16.312953 -11.313708 -4 | Signed off by orchestrator (decision 424), 2026-12-28 |
| [42069-1](#42069-1-winch-string-wound-as-page-56-11) | winch-string-wound-as-page-56-11 | moves `0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]` (in `42069 - ropeLQ-1.ldr`) to 6.314464 11.313708 1 | Signed off by orchestrator (decision 424), 2026-12-28 |
| [42069-1](#42069-1-winch-string-wound-as-page-56-12) | winch-string-wound-as-page-56-12 | moves `0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]` (in `42069 - ropeLQ-1.ldr`) to -16.312953 -11.313708 -1 | Signed off by orchestrator (decision 424), 2026-12-28 |
| [42069-1](#42069-1-winch-string-wound-as-page-56-13) | winch-string-wound-as-page-56-13 | moves `0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]` (in `42069 - ropeLQ-1.ldr`) to 6.314464 11.313708 4 | Signed off by orchestrator (decision 424), 2026-12-28 |
| [42069-1](#42069-1-winch-string-wound-as-page-56-14) | winch-string-wound-as-page-56-14 | moves `0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]` (in `42069 - ropeLQ-1.ldr`) to -16.312953 -11.313708 2 | Signed off by orchestrator (decision 424), 2026-12-28 |
| [42069-1](#42069-1-winch-string-wound-as-page-56-15) | winch-string-wound-as-page-56-15 | moves `0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]` (in `42069 - ropeLQ-1.ldr`) to 6.314464 11.313708 7 | Signed off by orchestrator (decision 424), 2026-12-28 |
| [42069-1](#42069-1-winch-string-wound-as-page-56-16) | winch-string-wound-as-page-56-16 | moves `0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]` (in `42069 - ropeLQ-1.ldr`) to -16.312953 -11.313708 5 | Signed off by orchestrator (decision 424), 2026-12-28 |
| [42069-1](#42069-1-winch-string-wound-as-page-56-17) | winch-string-wound-as-page-56-17 | moves `0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]` (in `42069 - ropeLQ-1.ldr`) to 6.314464 11.313708 10 | Signed off by orchestrator (decision 424), 2026-12-28 |
| [42069-1](#42069-1-winch-string-wound-as-page-56-18) | winch-string-wound-as-page-56-18 | moves `0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]` (in `42069 - ropeLQ-1.ldr`) to -16.312953 -11.313708 8 | Signed off by orchestrator (decision 424), 2026-12-28 |
| [42069-1](#42069-1-winch-string-wound-as-page-56-19) | winch-string-wound-as-page-56-19 | moves `0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]` (in `42069 - ropeLQ-1.ldr`) to 6.314464 11.313708 13 | Signed off by orchestrator (decision 424), 2026-12-28 |
| [42069-1](#42069-1-winch-string-wound-as-page-56-20) | winch-string-wound-as-page-56-20 | moves `0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]` (in `42069 - ropeLQ-1.ldr`) to -16.312953 -11.313708 11 | Signed off by orchestrator (decision 424), 2026-12-28 |
| [42070-1](#42070-1-rear-differential-ring-faces-back) | rear-differential-ring-faces-back | moves `62821.dat` (in `42070 - axle3.ldr`) to 0 0 0, turned | Signed off by Erik, 2026-11-16 |
| [42070-1](#42070-1-rear-differential-spider-gear-with-its-casing) | rear-differential-spider-gear-with-its-casing | moves `6589.dat` (in `42070 - axle3.ldr`) to 0 0 -17, turned | Signed off by Erik, 2026-11-16 |
| [42070-1](#42070-1-xl-motor-on-its-axle) | xl-motor-on-its-axle | moves `42070 - powerFuncMotorXL-LQ-1.ldr` to 0 -256 -390 | Signed off by Erik, 2026-11-21 |
| [42076-1](#42076-1-ramp-joint-end-left-on-actuator-input) | ramp-joint-end-left-on-actuator-input | moves `62520.dat` (in `42076 - hover.ldr`) to -20 -140 -240, turned | Signed off by orchestrator (decision 424), 2026-12-08 |
| [42076-1](#42076-1-ramp-joint-end-right-on-actuator-input) | ramp-joint-end-right-on-actuator-input | moves `62520.dat` (in `42076 - hover.ldr`) to 260 -140 -240, turned | Signed off by orchestrator (decision 424), 2026-12-08 |
| [42077-1](#42077-1-rear-half-shaft-inner-ball-level) | rear-half-shaft-inner-ball-level | moves `32494.dat` (in `42077 - rearaxle.ldr`) to -60 0 0, turned | Signed off by Erik, 2026-11-17 |
| [42078-1](#42078-1-rear-crane-actuator-axle-to-its-connectors) | rear-crane-actuator-axle-to-its-connectors | moves `60485.dat` (in `42078 - craneactu.ldr` as placed in `42078 - crane1.ldr` only) to -0.012 -20 49.983 | Signed off by Erik, 2026-11-17 |
| [42078-1](#42078-1-door-2-has-no-13l-beam) | door-2-has-no-13L-beam | removes `41239.dat` (in `42078 - containerdoor2.ldr`) | Signed off by Erik, 2026-11-19 |
| [42078-1](#42078-1-door-2-has-no-blue-pin-at-y-minus-280) | door-2-has-no-blue-pin-at-y-minus-280 | removes `6558.dat` (in `42078 - containerdoor2.ldr`) | Signed off by Erik, 2026-11-19 |
| [42078-1](#42078-1-door-2-has-no-blue-pin-at-y-minus-400) | door-2-has-no-blue-pin-at-y-minus-400 | removes `6558.dat` (in `42078 - containerdoor2.ldr`) | Signed off by Erik, 2026-11-19 |
| [42078-1](#42078-1-door-2-black-pins-for-its-11l-beam) | door-2-black-pins-for-its-11L-beam | adds 2 lines to the main model | Signed off by Erik, 2026-11-19 |
| [42082-1](#42082-1-gear-p154-on-its-axle) | gear-p154-on-its-axle | moves `24505.dat` (in `42082 - gearbox4.ldr`) to 0 -80 -80 | Signed off by orchestrator (decision 424), 2026-12-01 |
| [42082-1](#42082-1-boom-gear-p3070-on-its-axle) | boom-gear-p3070-on-its-axle | moves `24505.dat` (in `42082 - boom2.ldr`) to 20 -20 -60 | Signed off by orchestrator (decision 424), 2026-12-17 |
| [42082-1](#42082-1-luffing-gear-on-the-red-axle) | luffing-gear-on-the-red-axle | adds 1 line to the main model | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42082-1](#42082-1-boom-foot-on-its-pivot) | boom-foot-on-its-pivot | moves `42082 - boom.ldr` to 0 -980.803 -961.352, turned | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42082-1](#42082-1-outrigger-2-left-gear-by-the-beam) | outrigger-2-left-gear-by-the-beam | moves `6589.dat` (in `42082 - outrigger.ldr` as placed in `the main model` only) to -40 23 20, turned | Signed off by orchestrator (decision 424), 2026-12-24 |
| [42082-1](#42082-1-outrigger-2-right-gear-by-the-beam) | outrigger-2-right-gear-by-the-beam | moves `6589.dat` (in `42082 - outrigger.ldr` as placed in `the main model` only) to 40 23 20, turned | Signed off by orchestrator (decision 424), 2026-12-24 |
| [42082-1](#42082-1-tail-light-1-one-hole-in) | tail-light-1-one-hole-in | moves `42082 - taillight1.ldr` to -180 -219 520, turned | Signed off by orchestrator (decision 424), 2026-12-24 |
| [42082-1](#42082-1-tail-light-2-one-hole-in) | tail-light-2-one-hole-in | moves `42082 - taillight2.ldr` to 180 -219 520, turned | Signed off by orchestrator (decision 424), 2026-12-24 |
| [42083-1](#42083-1-ring-p398-in-its-catch) | ring-p398-in-its-catch | moves `18947.dat` (in `42083 - gearbox.ldr`) to 190 -70 40 | Signed off by orchestrator (decision 424), 2026-12-02 |
| [42083-1](#42083-1-twelve-tooth-gear-beside-the-blue-gear) | twelve-tooth-gear-beside-the-blue-gear | adds 1 line to the main model | Signed off by orchestrator (decision 424), 2026-12-18 |
| [42083-1](#42083-1-clutch-gear-level-with-its-partner) | clutch-gear-level-with-its-partner | moves `18946.dat` (in `42083 - gearbox.ldr`) to 110 -70 90 | Signed off by orchestrator (decision 424), 2026-12-18 |
| [42093-1](#42093-1-no-12-tooth-on-the-engine-shaft) | no-12-tooth-on-the-engine-shaft | removes `32270.dat` (in `42093 - corvette.ldr`) | Signed off by Erik, 2026-11-15 |
| [42093-1](#42093-1-8-tooth-on-the-engine-shaft) | 8-tooth-on-the-engine-shaft | adds 1 line to the main model | Signed off by Erik, 2026-11-15 |
| [42093-1](#42093-1-steering-link-hub-on-its-crank) | steering-link-hub-on-its-crank | moves `22961.dat` (in `42093 - corvette.ldr`) to -2 -20 -460 | Signed off by orchestrator (decision 424), 2026-12-26 |
| [42096-1](#42096-1-rear-half-shafts-outer-balls-in-their-hubs-left) | rear-half-shafts-outer-balls-in-their-hubs-left | moves `32494.dat` (in `42096 - porsche.ldr`) to -155.112 30.881 0 | Signed off by Erik, 2026-11-17 |
| [42096-1](#42096-1-rear-half-shafts-outer-balls-in-their-hubs-right) | rear-half-shafts-outer-balls-in-their-hubs-right | moves `32494.dat` (in `42096 - porsche.ldr`) to 155.112 30.881 0 | Signed off by Erik, 2026-11-17 |
| [42099-1](#42099-1-rear-side-gear-p45-in-line) | rear-side-gear-p45-in-line | moves `6589.dat` (in `42099 - rearaxle.ldr`) to 17 -40 0 | Signed off by Erik, 2026-11-15 |
| [42099-1](#42099-1-rear-side-gear-p46-in-line) | rear-side-gear-p46-in-line | moves `6589.dat` (in `42099 - rearaxle.ldr`) to -17 -40 0 | Signed off by Erik, 2026-11-15 |
| [42100-1](#42100-1-stick-shaft-axle-through-toggle) | stick-shaft-axle-through-toggle | moves `3705.dat` (in `42100 - arm3b.ldr`) to 0 29.698 20.402, turned | Signed off by orchestrator (decision 424), 2026-12-08 |
| [42100-1](#42100-1-bucket-actuator-left-drawn-out) | bucket-actuator-left-drawn-out | removes `92693c01-f2.dat` (in `42100 - arm1.ldr`) | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42100-1](#42100-1-bucket-actuator-left) | bucket-actuator-left | adds 3 lines to `42100 - arm1.ldr` | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42100-1](#42100-1-bucket-actuator-left-gear) | bucket-actuator-left-gear | moves `32270.dat` (in `42100 - arm1.ldr`) to -120 477.663 -539.863, turned | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42100-1](#42100-1-bucket-actuator-right-drawn-out) | bucket-actuator-right-drawn-out | removes `92693c01-f2.dat` (in `42100 - arm1.ldr`) | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42100-1](#42100-1-bucket-actuator-right) | bucket-actuator-right | adds 3 lines to `42100 - arm1.ldr` | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42100-1](#42100-1-bucket-actuator-right-gear) | bucket-actuator-right-gear | moves `32270.dat` (in `42100 - arm1.ldr`) to 120 477.663 -539.863, turned | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42100-1](#42100-1-bucket-actuator-right-gear-on-its-axle) | bucket-actuator-right-gear-on-its-axle | moves `6589.dat` (in `42100 - linac2a.ldr`) to 0 -27 -50, turned | Signed off by orchestrator (decision 424), 2026-12-24 |
| [42109-1](#42109-1-no-pin-p381) | no-pin-p381 | removes `2780.dat` (in `42109 - car.ldr`) | Signed off by Erik, 2026-11-14 |
| [42109-1](#42109-1-no-pin-p382) | no-pin-p382 | removes `2780.dat` (in `42109 - car.ldr`) | Signed off by Erik, 2026-11-14 |
| [42109-1](#42109-1-no-beam-p383) | no-beam-p383 | removes `32526.dat` (in `42109 - car.ldr`) | Signed off by Erik, 2026-11-14 |
| [42110-1](#42110-1-front-driver-at-z-minus-177-on-its-hub-axis) | front-driver-at-z-minus-177-on-its-hub-axis | moves `32494.dat` (in `42110 - frontaxle.ldr`) to -40 -17.188 -177.81 | Signed off by Erik, 2026-11-18 |
| [42110-1](#42110-1-front-driver-at-z-plus-177-on-its-hub-axis) | front-driver-at-z-plus-177-on-its-hub-axis | moves `32494.dat` (in `42110 - frontaxle.ldr`) to -40 -17.188 177.81 | Signed off by Erik, 2026-11-18 |
| [42110-1](#42110-1-forward-ring-extension-against-its-gear) | forward-ring-extension-against-its-gear | moves `35186.dat` (in `42110 - frontgearbox.ldr`) to -30 -80 -60 | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42110-1](#42110-1-rear-hub-at-x-plus-203-as-at-the-front) | rear-hub-at-x-plus-203-as-at-the-front | moves `42110 - 92909.dat` (in `42110 - rearaxle.ldr`) to 207.81 20.812 0 | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42110-1](#42110-1-rear-hub-at-x-minus-203-as-at-the-front) | rear-hub-at-x-minus-203-as-at-the-front | moves `42110 - 92909.dat` (in `42110 - rearaxle.ldr`) to -207.81 20.812 0 | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42110-1](#42110-1-rear-rim-at-x-plus-203-with-its-hub) | rear-rim-at-x-plus-203-with-its-hub | moves `42110 - 49294.dat` (in `42110 - chassis.ldr`) to 207.81 -19.188 -100 | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42110-1](#42110-1-rear-tyre-at-x-plus-203-with-its-hub) | rear-tyre-at-x-plus-203-with-its-hub | moves `56907.dat` (in `42110 - chassis.ldr`) to 207.81 -19.188 -100 | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42110-1](#42110-1-rear-tyre-at-x-minus-203-with-its-hub) | rear-tyre-at-x-minus-203-with-its-hub | moves `56907.dat` (in `42110 - chassis.ldr`) to -207.81 -19.188 -100 | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42110-1](#42110-1-rear-rim-at-x-minus-203-with-its-hub) | rear-rim-at-x-minus-203-with-its-hub | moves `42110 - 49294.dat` (in `42110 - chassis.ldr`) to -207.81 -19.188 -100 | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42111-1](#42111-1-rear-shock-cylinder-on-the-rods-axis) | rear-shock-cylinder-on-the-rods-axis | moves `4255.dat` (in `42111 - rear-shock-assy.ldr`) to 0 9.819 0 | Signed off by Erik, 2026-11-15 |
| [42112-1](#42112-1-drive-shaft-bevel-on-the-shaft) | drive-shaft-bevel-on-the-shaft | moves `18575.dat` to 20 0 184 | Signed off by Erik, 2026-11-17 |
| [42113-1](#42113-1-bevel-gear-on-the-rotor-shaft) | bevel-gear-on-the-rotor-shaft | adds 1 line to the main model | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42113-1](#42113-1-gear-crank-on-its-bearings) | gear-crank-on-its-bearings | moves `42113 - arm1.ldr` to 10 21.213 98.787, turned | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42113-1](#42113-1-gear-crank-rod-kept) | gear-crank-rod-kept | moves `32526.dat` (in `42113 - arm1.ldr`) to -50 3.786 -89.362, turned | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42113-1](#42113-1-gear-crank-rod-pin-kept) | gear-crank-rod-pin-kept | moves `32556.dat` (in `42113 - arm1.ldr`) to -50 3.786 -89.362, turned | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42113-1](#42113-1-right-gear-beam-on-its-axle) | right-gear-beam-on-its-axle | moves `32140.dat` to 100 0 120, turned | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42113-1](#42113-1-right-gear-beam-pin) | right-gear-beam-pin | moves `3673.dat` to 110 28.271 148.28, turned | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42113-1](#42113-1-right-gear-beam-side-pin) | right-gear-beam-side-pin | moves `6628.dat` to 110 28.267 176.556, turned | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42113-1](#42113-1-left-gear-beam-on-its-axle) | left-gear-beam-on-its-axle | moves `32140.dat` to -100 0 120, turned | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42113-1](#42113-1-left-gear-beam-pin) | left-gear-beam-pin | moves `3673.dat` to -110 28.271 148.28, turned | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42113-1](#42113-1-left-gear-beam-side-pin) | left-gear-beam-side-pin | moves `6628.dat` to -110 28.267 176.556, turned | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42113-1](#42113-1-left-gear-leg-as-the-right) | left-gear-leg-as-the-right | moves `42113 - land1.ldr` to -110 40 200, turned | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42113-1](#42113-1-left-gear-link) | left-gear-link | moves `32523.dat` (in `42113 - land1.ldr`) to -10 -36.483 -8.671, turned | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42113-1](#42113-1-right-gear-link) | right-gear-link | moves `32523.dat` (in `42113 - land2.ldr`) to -10 -36.483 -8.671, turned | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42113-1](#42113-1-nose-gear-beam-pin) | nose-gear-beam-pin | moves `3673.dat` (in `42113 - front.ldr`) to -30 -13.109 69.612 | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42113-1](#42113-1-nose-gear-link) | nose-gear-link | moves `32523.dat` (in `42113 - landfront.ldr`) to -10 -35.93 -7.847, turned | Signed off by orchestrator (decision 424), 2026-12-22 |
| [42114-1](#42114-1-front-shaft-axle-a-stud-back) | front-shaft-axle-a-stud-back | moves `99008.dat` (in `42114 - cabin.ldr`) to 0 -20 -210 | Signed off by Erik, 2026-11-25 |
| [42114-1](#42114-1-torque-limiter-placed) | torque-limiter-placed | adds 1 line to the main model | Signed off by orchestrator (decision 424), 2026-12-21 |
| [42121-1](#42121-1-boom-pivot-on-its-shaft) | boom-pivot-on-its-shaft | moves `42121 - arm.ldr` (in `42121 - excavator.ldr`) to 0 -87.752 -24.8 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42131-1](#42131-1-function-gear-onto-the-rings-shaft) | function-gear-onto-the-rings-shaft | moves `42131 - 18575.dat` (in `42131 - gearbox.ldr`) to 40 0 -200 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42131-1](#42131-1-red-bush-onto-the-catch-shaft) | red-bush-onto-the-catch-shaft | moves `3713.dat` (in `42131 - gearbox.ldr`) to 80 0 -200 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42131-1](#42131-1-blade-lift-shaft-in-one-line) | blade-lift-shaft-in-one-line | moves `32073.dat` (in `42131 - bull.ldr`) to 80 -260 640 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42131-1](#42131-1-blade-lift-shaft-gear-in-line) | blade-lift-shaft-gear-in-line | moves `32270.dat` (in `42131 - bull.ldr`) to 80 -300 640 | Signed off by orchestrator (decision 424), 2026-12-23 |
| [42131-1](#42131-1-blade-lift-cross-block-right) | blade-lift-cross-block-right | moves `42003.dat` (in `42131 - bull.ldr`) to 180 -304.036 603.333, turned | Signed off by orchestrator (decision 424), 2026-12-24 |
| [42131-1](#42131-1-blade-lift-cross-block-left) | blade-lift-cross-block-left | moves `42003.dat` (in `42131 - bull.ldr`) to -180 -304.037 603.332, turned | Signed off by orchestrator (decision 424), 2026-12-24 |
| [42131-1](#42131-1-blade-tilt-end-piece-left) | blade-tilt-end-piece-left | moves `42131 - 69819.dat` (in `42131 - blade.ldr`) to -380 -42.245 93.592, turned | Signed off by orchestrator (decision 424), 2026-12-24 |
| [42131-1](#42131-1-blade-tilt-end-piece-axle-left) | blade-tilt-end-piece-axle-left | moves `87083.dat` (in `42131 - blade.ldr`) to -380 -44.042 94.469, turned | Signed off by orchestrator (decision 424), 2026-12-24 |
| [42131-1](#42131-1-blade-tilt-end-piece-bush-left) | blade-tilt-end-piece-bush-left | moves `3713.dat` (in `42131 - blade.ldr`) to -380 -69.208 106.743, turned | Signed off by orchestrator (decision 424), 2026-12-24 |
| [42131-1](#42131-1-blade-tilt-rod-left) | blade-tilt-rod-left | moves `62274c01.dat` (in `42131 - bladesupport1.ldr`) to 2.635 -193.373 -30.11, turned | Signed off by orchestrator (decision 424), 2026-12-24 |
| [42131-1](#42131-1-push-arm-right-along-its-length) | push-arm-right-along-its-length | moves `42131 - bladesupport2.ldr` (in `42131 - bull.ldr`) to -373.128 -20 777.3 | Signed off by orchestrator (decision 424), 2026-12-24 |
| [42131-1](#42131-1-push-arm-right-ball-shaft) | push-arm-right-ball-shaft | moves `42131 - 77590.dat` (in `42131 - bladesupport2.ldr`) to 21.259 -20.15 555.301 | Signed off by orchestrator (decision 424), 2026-12-24 |

### 112-2: wheel-+x+z-into-its-bore

Signed off by orchestrator (decision 424), 2026-12-04.

The four wheels (245c01) and their tyres (458c01) in '112-2 - 0112-66 Lokomotive with Motor.ldr' (the OMR file's lines 136 to 143) stand at y 40, which is y 80 in the motor (placed by line 135 at y -40, turned half round): 2 LDU above the bores their metal axles turn in, at y 82 in the motor. By the shapes: the axle (269) is drawn with radius 4, as the bores are, so there is no play to take 2 LDU. The bores are the base's lower half cylinders (x580, the file's lines 859, 865, 897 and 903: '1 16 36 82 60 0 4 0 0 0 4 4 0 0 2-4cyli.dat' and its mirrors) and the cover's upper ones (x579, lines 676, 678, 680 and 682: '1 16 -40 82 60 0 4 0 0 0 -4 -4 0 0 2-4cyli.dat' and its mirrors). Measured from the LDraw shapes in the motor's frame, sampling every part's triangles, wheels and tyres aside: with the axle centred at y 80 it cuts 2 LDU into the cover (3,314 samples of x579 inside it, the nearest 1.96 from its axis), and hangs 2 LDU above the base's half of its bore; at y 82 nothing is inside it, the nearest part 3.92 from its axis (its bore). By its sister: the 126-1 seats its 243c01 wheels' axles in a wheel holder brick's bushes (7049b), not in this motor, at the holes' centre (its wheels at y -20, the holes at -19.9). The booklet cannot show 2 LDU. Moved 2 LDU down, to y 42, each axle turns in its bore.

In `112-2 - 0112-66 Lokomotive with Motor.ldr`, the line

```
1 4 50 40 60 0 0 -1 0 1 0 1 0 0 245c01.dat
```

is read with its part at 50 42 60.

### 112-2: tyre-+x+z-into-its-bore

Signed off by orchestrator (decision 424), 2026-12-04.

As wheel-+x+z-into-its-bore: the same 2 LDU, each wheel with its tyre.

In `112-2 - 0112-66 Lokomotive with Motor.ldr`, the line

```
1 7 50 40 60 0 0 -1 0 1 0 1 0 0 458c01.dat
```

is read with its part at 50 42 60.

### 112-2: tyre--x-z-into-its-bore

Signed off by orchestrator (decision 424), 2026-12-04.

As wheel-+x+z-into-its-bore: the same 2 LDU, each wheel with its tyre.

In `112-2 - 0112-66 Lokomotive with Motor.ldr`, the line

```
1 7 -50 40 -60 0 0 1 0 1 0 -1 0 0 458c01.dat
```

is read with its part at -50 42 -60.

### 112-2: tyre-+x-z-into-its-bore

Signed off by orchestrator (decision 424), 2026-12-04.

As wheel-+x+z-into-its-bore: the same 2 LDU, each wheel with its tyre.

In `112-2 - 0112-66 Lokomotive with Motor.ldr`, the line

```
1 7 50 40 -60 0 0 -1 0 1 0 1 0 0 458c01.dat
```

is read with its part at 50 42 -60.

### 112-2: tyre--x+z-into-its-bore

Signed off by orchestrator (decision 424), 2026-12-04.

As wheel-+x+z-into-its-bore: the same 2 LDU, each wheel with its tyre.

In `112-2 - 0112-66 Lokomotive with Motor.ldr`, the line

```
1 7 -50 40 60 0 0 1 0 1 0 -1 0 0 458c01.dat
```

is read with its part at -50 42 60.

### 112-2: wheel-+x-z-into-its-bore

Signed off by orchestrator (decision 424), 2026-12-04.

As wheel-+x+z-into-its-bore: the same 2 LDU, each wheel with its tyre.

In `112-2 - 0112-66 Lokomotive with Motor.ldr`, the line

```
1 4 50 40 -60 0 0 -1 0 1 0 1 0 0 245c01.dat
```

is read with its part at 50 42 -60.

### 112-2: wheel--x-z-into-its-bore

Signed off by orchestrator (decision 424), 2026-12-04.

As wheel-+x+z-into-its-bore: the same 2 LDU, each wheel with its tyre.

In `112-2 - 0112-66 Lokomotive with Motor.ldr`, the line

```
1 4 -50 40 -60 0 0 1 0 1 0 -1 0 0 245c01.dat
```

is read with its part at -50 42 -60.

### 112-2: wheel--x+z-into-its-bore

Signed off by orchestrator (decision 424), 2026-12-04.

As wheel-+x+z-into-its-bore: the same 2 LDU, each wheel with its tyre.

In `112-2 - 0112-66 Lokomotive with Motor.ldr`, the line

```
1 4 -50 40 60 0 0 1 0 1 0 -1 0 0 245c01.dat
```

is read with its part at -50 42 60.

### 850-1: handwheel-down

Signed off by Erik, 2026-11-14.

The instructions' step 13 (850-1 scans, 008) add a second axle 10 through the mast's upright beams, two holes below the top axle, with an 8 tooth gear meshing the 24 tooth gear p185, and the handwheel on its other end (docs/audits, the build-step answers: high for the axle and gear, medium for the handwheel's end). The file leaves out the axle and gear and has the handwheel on the top axle, as the 950's file does; Kinebrick's copy of the 950 is corrected the same way (docs/ldraw-errata.md).

In the main model (p188 3736), the line

```
1 7 -90 -238 -100 0 0 1 0 -1 0 1 0 0 3736.dat
```

is read with its part at -90 -198 -100.

### 850-1: handwheel-pin-down

Signed off by Erik, 2026-11-14.

The instructions' step 13 (850-1 scans, 008) add a second axle 10 through the mast's upright beams, two holes below the top axle, with an 8 tooth gear meshing the 24 tooth gear p185, and the handwheel on its other end (docs/audits, the build-step answers: high for the axle and gear, medium for the handwheel's end). The file leaves out the axle and gear and has the handwheel on the top axle, as the 950's file does; Kinebrick's copy of the 950 is corrected the same way (docs/ldraw-errata.md).

In the main model (p189 3673), the line

```
1 7 -100 -238 -130 -1 0 0 0 1 0 0 0 -1 3673.dat
```

is read with its part at -100 -198 -130.

### 850-1: lower-axle-and-gear

Signed off by Erik, 2026-11-14.

The instructions' step 13 (850-1 scans, 008) add a second axle 10 through the mast's upright beams, two holes below the top axle, with an 8 tooth gear meshing the 24 tooth gear p185, and the handwheel on its other end (docs/audits, the build-step answers: high for the axle and gear, medium for the handwheel's end). The file leaves out the axle and gear and has the handwheel on the top axle, as the 950's file does; Kinebrick's copy of the 950 is corrected the same way (docs/ldraw-errata.md).

Added to the main model:

```
1 0 0 -198 -100 -1 0 0 0 1 0 0 0 -1 3737.dat
1 7 90 -198 -100 0 0 1 0 1 0 -1 0 0 3647.dat
```

### 850-1: upper-axle-to-the-gear-side

Signed off by orchestrator (decision 424), 2026-12-18.

Page 8, step 13, of the scanned booklet (https://lego.brickinstructions.com/en/lego_instructions/set/850, page 8; omr/instructions/850-1/008.jpg) draws the upper axle, marked 10, standing out about a stud beyond the 24-tooth gear, while the lower axle's end is flush with its 8-tooth gear. The file has the upper axle from x -100 to 100, flush with the 24-tooth gear (x 80 to 100). With the handwheel on the lower axle, 40 LDU below (the errata of 14 November 2026; the cover photo, page 1, shows the handwheel level with the lower gear), the handwheel spans x -100 to -80 and reaches 46.7 LDU from its own axle, so the upper axle's last 20 LDU lay inside the wheel's sweep: through a turn the wheel's shape passed through the axle by 5.7 LDU and its handle pin by 4.0 LDU (LDraw shapes), and the pin stopped the handwheel at 256 degrees. Moved 20 LDU to the gear's side (x -80 to 120), the axle still passes both uprights (outer faces at x -60 and 60) and both rack pinions (x -30 and 30), stands 20 LDU out beyond the gear as drawn, and ends at the handwheel's inner face: no part of the wheel or its pin then lies within the axle's length.

In the main model (p184 3737), the line

```
1 0 0 -238 -100 -1 0 0 0 1 0 0 0 -1 3737.dat
```

is read with its part at 20 -238 -100.

### 4533-1: band-from-wheels-to-blower

Signed off by orchestrator (decision 424), 2026-12-23.

The file leaves out the white rubber band that turns the blower from the wheels. Booklet page 3, step 5, slips it on the wheels' axle; page 8, steps 13 and 14, draws it up between the two blue plates and loops it over the blower's axle, which lies across the wheels' axle, so the band is turned a quarter on the way. Its place is worked out, not measured on a page: in the snow remover the blower's axle is at height -93 and the wheels' axle 56 LDU below it, crossing it at -5.875 -93 0; the band's middle line runs 7 LDU from each axle's middle (an axle is 6 in radius, the band 1).

Added to `4533 - snow remover.ldr`:

```
1 15 -5.875 -93 0 1 0 0 0 1 0 0 0 1 4533 - band.ldr
0 FILE 4533 - band.ldr
0 Rubber band
0 Name: 4533 - band.ldr
0 !LDCAD CONTENT [type=path] [looped=true]
0 !LDCAD PATH_POINT [type=circle] [posOri=0 0 0 0 0 1 0 1 0 -1 0 0] [cirR=7] [cirDir=xyCW]
0 !LDCAD PATH_POINT [type=circle] [posOri=0 56 0 1 0 0 0 1 0 0 0 1] [cirR=7] [cirDir=xyCW]
0 !LDCAD PATH_SKIN [donPart=ldcRubberBandRndSeg.dat]
1 16 0 -0 7 0 0 1 0.1951 -2.6788 0 -0.9808 -0.5328 0 4-4cyli.dat
1 16 0 -2.6788 6.4672 0 0 1 0.5556 -2.271 0 -0.8315 -1.5174 0 4-4cyli.dat
1 16 0 -4.9497 4.9497 0 0 1 0.8315 -1.5174 0 -0.5556 -2.271 0 4-4cyli.dat
1 16 0 -6.4672 2.6788 0 0 1 0.9808 -0.5328 0 -0.1951 -2.6788 0 4-4cyli.dat
1 16 0 -7 0 -0 0 1 0.9808 0.5328 0 0.1951 -2.6788 0 4-4cyli.dat
1 16 0 -6.4672 -2.6788 -0 0 1 0.8315 1.5174 0 0.5556 -2.271 0 4-4cyli.dat
1 16 0 -4.9497 -4.9497 -0 0 1 0.5556 2.271 0 0.8315 -1.5174 0 4-4cyli.dat
1 16 0 -2.6788 -6.4672 -0 0 1 0.1951 2.6788 0 0.9808 -0.5328 0 4-4cyli.dat
1 16 0 -0 -7 0 -7 0.9924 -0.124 56 0.1221 0.9923 7 0.0153 4-4cyli.dat
1 16 -7 56 0 0 0.5328 0.9808 0 2.6788 -0.1951 1 0 0 4-4cyli.dat
1 16 -6.4672 58.6788 0 0 1.5174 0.8315 0 2.271 -0.5556 1 0 0 4-4cyli.dat
1 16 -4.9497 60.9497 0 0 2.271 0.5556 0 1.5174 -0.8315 1 0 0 4-4cyli.dat
1 16 -2.6788 62.4672 0 -0.1951 2.6788 0 0.9808 0.5328 -0 0 0 1 4-4cyli.dat
1 16 -0 63 0 0.1951 2.6788 0 0.9808 -0.5328 0 -0 0 1 4-4cyli.dat
1 16 2.6788 62.4672 0 0 2.271 0.5556 0 -1.5174 0.8315 -1 0 0 4-4cyli.dat
1 16 4.9497 60.9497 0 0 1.5174 0.8315 0 -2.271 0.5556 -1 0 0 4-4cyli.dat
1 16 6.4672 58.6788 0 0 0.5328 0.9808 0 -2.6788 0.1951 -1 0 0 4-4cyli.dat
1 16 7 56 0 0 -7 0.9924 -0.124 -56 -0.1221 -0.9923 7 0.0153 4-4cyli.dat
```

The band is drawn as 18 straight pieces of its path, so that a drawing program shows it too.

### 4543-1: loader-arm-on-its-hinge

Signed off by orchestrator (decision 424), 2026-12-22.

The front loader's arm (3314) stands 2.50 LDU off the hinge of the brick it turns in (3317, placed at 76.584 -86 0.09). By the shapes: the 3317's hinge is drawn round y 9 (its '20 9 0 ... 2-4edge.dat' and its three mirrors, radius 5), which is 76.584 -77 0.09 in the tractor; the arm turns about its own origin, which the file puts at 77.3053 -79.3922 -0.11, so 0.72 forward and 2.39 above it. Booklet page 7 (https://lego.brickinstructions.com/instructions/04000/4543/007.jpg), step 14, snaps the arm on this hinge.

In `4543 - tractor.ldr`, the line

```
1 16 77.3053 -79.3922 -0.11 1 0 0 0 1 0 0 0 1 4543 - tractor - loader.ldr
```

is read with its part at 76.584 -77 0.09.

### 4544-1: first-ramp-plate-on-its-base

Signed off by orchestrator (decision 424), 2026-12-21.

The two end ramps of '4544 - train car.ldr' are built the same, mirrored: a hinge plate 4315 on the car's base 2920 and a hinge tile 2873 on it (booklet page 6, https://lego.brickinstructions.com/instructions/04000/4544/006.jpg, step 6, and page 7, https://lego.brickinstructions.com/instructions/04000/4544/007.jpg, step 9). The bases stand at x -150 and 150 (OMR lines 151 and 148). The second ramp's plate stands at x 150, on its base, and its tile at 157.98; the first ramp's plate at -152.02 and its tile at -162.02. By data/library-connections.json the tile's hinge (y 4, z 24) meets the plate's (y 4, z -14) with the tile 10 LDU beyond the plate: at -160 and 160. As filed, the first ramp's plate is 2.02 LDU off its base's studs, so plate and tile are read loose, and the second ramp's tile is 2.02 LDU off its plate's hinge, so it is read loose and does not turn: the ramps' function counts as partly.

In `4544 - train car.ldr`, the line

```
1 16 -152.02 -79 -0.05 0 0 1 0 1 0 -1 0 0 4315.DAT
```

is read with its part at -150 -79 -0.05.

### 4544-1: first-ramp-tile-on-its-plate

Signed off by orchestrator (decision 424), 2026-12-21.

With its plate (see first-ramp-plate-on-its-base): the same 2.02 LDU.

In `4544 - train car.ldr`, the line

```
1 16 -162.02 -99 -0.05 0 -1 0 0 0 1 -1 0 0 2873.DAT
```

is read with its part at -160 -99 -0.05.

### 4544-1: second-ramp-tile-on-its-plate

Signed off by orchestrator (decision 424), 2026-12-21.

See first-ramp-plate-on-its-base: the tile's hinge 2.02 LDU off its plate's.

In `4544 - train car.ldr`, the line

```
1 16 157.98 -99 0.1 0 1 0 0 0 1 1 0 0 2873.DAT
```

is read with its part at 160 -99 0.1.

### 4551-1: rear-pantograph-shoe

Signed off by orchestrator (decision 424), 2026-12-22.

The rear pantograph of '4551 - locomotive.ldr' stands 4 LDU too high. Its front twin is built of the same parts and shows where it belongs: the front's shoe 2922a, hinge plates 2923 (two), plate 4531 and jumper plates 3794a stand at y -273, -243 and -235, -239 and -223, the rear's at -277, -247 and -239, -243 and -227, each 4 higher, while both stand on a plate 3032 at the same height, y -215. A plate is 8 high, so a jumper plate on the 3032 stands at -223, as the rear's third one (at x 199.97) does. As filed the rear's jumper plates hang 4 LDU clear of the 3032's top. Booklet page 11 (https://lego.brickinstructions.com/instructions/04000/4551/011.jpg), step 5, builds the two alike ('2x') and sets each on the roof.

In `4551 - locomotive.ldr`, the line

```
1 0 199.97 -277 4.01 0 0 1 0 1 0 -1 0 0 2922A.DAT
```

is read with its part at 199.97 -273 4.01.

### 4551-1: rear-pantograph-upper-hinge-plate

Signed off by orchestrator (decision 424), 2026-12-22.

See rear-pantograph-shoe: 4 LDU down, as its front twin stands.

In `4551 - locomotive.ldr`, the line

```
1 0 169.97 -247 0.01 0 0 1 0 1 0 -1 0 0 2923.DAT
```

is read with its part at 169.97 -243 0.01.

### 4551-1: rear-pantograph-lower-hinge-plate

Signed off by orchestrator (decision 424), 2026-12-22.

See rear-pantograph-shoe: 4 LDU down, as its front twin stands.

In `4551 - locomotive.ldr`, the line

```
1 0 169.97 -239 0.01 0 0 -1 0 1 0 1 0 0 2923.DAT
```

is read with its part at 169.97 -235 0.01.

### 4551-1: rear-pantograph-foot

Signed off by orchestrator (decision 424), 2026-12-22.

See rear-pantograph-shoe: 4 LDU down, as its front twin stands.

In `4551 - locomotive.ldr`, the line

```
1 7 169.97 -243 0.01 1 0 0 0 1 0 0 0 1 4531.DAT
```

is read with its part at 169.97 -239 0.01.

### 4551-1: rear-pantograph-first-jumper-plate

Signed off by orchestrator (decision 424), 2026-12-22.

See rear-pantograph-shoe: 4 LDU down, as its front twin stands.

In `4551 - locomotive.ldr`, the line

```
1 7 159.97 -227 0.01 0 0 1 0 1 0 -1 0 0 3794A.DAT
```

is read with its part at 159.97 -223 0.01.

### 4551-1: rear-pantograph-second-jumper-plate

Signed off by orchestrator (decision 424), 2026-12-22.

See rear-pantograph-shoe: 4 LDU down, as its front twin stands.

In `4551 - locomotive.ldr`, the line

```
1 7 179.97 -227 0.01 0 0 1 0 1 0 -1 0 0 3794A.DAT
```

is read with its part at 179.97 -223 0.01.

### 4555-1: gantry-wheel-line-230-on-its-pin

Signed off by orchestrator (decision 424), 2026-12-05.

In '4555 - gantry.ldr' (the OMR file's lines 156 on) the gantry's eight wheels (2927, Train Wheel Tiny; lines 230, 231, 234, 235, 239, 240, 242, 243) stand 3 LDU across and 1 LDU down from the pins of the four plates they turn on (4870, Plate 2 x 2 with 2 Wheel Pins; lines 233, 236, 241, 244): by the 4870's own geometry its pins (its wpin lines) are at (+-2, 29, 16), so the plate at line 233, at (130, 424, 800) turned a quarter round y, has its pin at x 146, y 453, and its wheels (lines 230, 231) stand at x 143, y 454; the same at all four. So no wheel is on its pin: all eight are read as bodies joined to nothing, and the four 4870s are loose. Two ways mend it; the shapes bear this one: as the file stands, each wheel's tread (radius 10) lies on the top of the runway rail under it (3228b, top at y -32 in the main model, the wheel's centre at -42); moved onto its pin, along the rail and 1 up, its tread stands 1 LDU above the rail. Moving the 4870s instead, 3 LDU across their plates, would take their studs 3 LDU off the plates' anti-studs, past the fit's tolerance. The booklet cannot show 3 LDU. The figures were checked by the orchestrator from the file's lines (decision 589).

In `4555 - gantry.ldr`, the line

```
1 0 143 454 788 1 0 0 0 1 0 0 0 1 2927.dat
```

is read with its part at 146 453 788.

### 4555-1: gantry-wheel-line-231-on-its-pin

Signed off by orchestrator (decision 424), 2026-12-05.

As gantry-wheel-line-230-on-its-pin: the same 3 LDU across and 1 up, onto its 4870's pin.

In `4555 - gantry.ldr`, the line

```
1 0 143 454 812 -1 0 0 0 1 0 0 0 -1 2927.dat
```

is read with its part at 146 453 812.

### 4555-1: gantry-wheel-line-234-on-its-pin

Signed off by orchestrator (decision 424), 2026-12-05.

As gantry-wheel-line-230-on-its-pin: the same 3 LDU across and 1 up, onto its 4870's pin.

In `4555 - gantry.ldr`, the line

```
1 0 -162 454 813 -1 0 0 0 1 0 0 0 -1 2927.dat
```

is read with its part at -165 453 813.

### 4555-1: gantry-wheel-line-235-on-its-pin

Signed off by orchestrator (decision 424), 2026-12-05.

As gantry-wheel-line-230-on-its-pin: the same 3 LDU across and 1 up, onto its 4870's pin.

In `4555 - gantry.ldr`, the line

```
1 0 -162 454 788.999 1 0 0 0 1 0 0 0 1 2927.dat
```

is read with its part at -165 453 788.999.

### 4555-1: gantry-wheel-line-239-on-its-pin

Signed off by orchestrator (decision 424), 2026-12-05.

As gantry-wheel-line-230-on-its-pin: the same 3 LDU across and 1 up, onto its 4870's pin.

In `4555 - gantry.ldr`, the line

```
1 0 -162 54 13 -1 0 0 0 1 0 0 0 -1 2927.dat
```

is read with its part at -165 53 13.

### 4555-1: gantry-wheel-line-240-on-its-pin

Signed off by orchestrator (decision 424), 2026-12-05.

As gantry-wheel-line-230-on-its-pin: the same 3 LDU across and 1 up, onto its 4870's pin.

In `4555 - gantry.ldr`, the line

```
1 0 -162 54 -11.001 1 0 0 0 1 0 0 0 1 2927.dat
```

is read with its part at -165 53 -11.001.

### 4555-1: gantry-wheel-line-242-on-its-pin

Signed off by orchestrator (decision 424), 2026-12-05.

As gantry-wheel-line-230-on-its-pin: the same 3 LDU across and 1 up, onto its 4870's pin.

In `4555 - gantry.ldr`, the line

```
1 0 139 54 -13 1 0 0 0 1 0 0 0 1 2927.dat
```

is read with its part at 142 53 -13.

### 4555-1: gantry-wheel-line-243-on-its-pin

Signed off by orchestrator (decision 424), 2026-12-05.

As gantry-wheel-line-230-on-its-pin: the same 3 LDU across and 1 up, onto its 4870's pin.

In `4555 - gantry.ldr`, the line

```
1 0 139 54 11.001 -1 0 0 0 1 0 0 0 -1 2927.dat
```

is read with its part at 142 53 11.001.

### 4565-1: scale-brick-at-30

Signed off by orchestrator (decision 424), 2026-12-21.

The scale of the station ('4565 - station - scales.ldr') is one rigid piece: booklet page 31 (https://lego.brickinstructions.com/instructions/04000/4565/031.jpg), the steps in the yellow frame, builds the 3002, 3020, 3894, pin 4459, two 6632, 2357, axle 3706, 6628, 3020 and 3002 stud on stud and pin in hole, and step 9 sets it on its axle. The file draws its parts turned about that axle by three different angles: 3002 by 0, 3020, 4459, 2357 and 3706 by 15, and 3894, the two 6632, 6628, 3020, 3002 and the pointer 6553 by 30 degrees. Turned back level about the axle, every one falls within 0.1 LDU of its place on the others: 3002 (70, 21), 3020 (60, 13), 3894 (20, -11), 4459 (20, 0), 2357 (90, -11), 6632 (40, 0), 6628 (-20, 0), 3020 (60, -19), 3002 (70, -43), so it is one assembly drawn at three angles. As filed the pin 4459 stands 5.2 LDU off the 6632s' holes, so the levers and the pointer are read turning apart from the beam they are pinned to. Set at 30 degrees, as most of its parts are.

In `4565 - station - scales.ldr`, the line

```
1 7 -10 0 -10 1 0 0 0 1 0 0 0 1 3002.dat
```

is read with its part at -30.029 32.087 -10, turned to 0.866 -0.5 0 0.5 0.866 0 0 0 1.

### 4565-1: scale-plate-at-30

Signed off by orchestrator (decision 424), 2026-12-21.

As scale-brick-at-30: the same assembly, 15 degrees on.

In `4565 - station - scales.ldr`, the line

```
1 7 -25.492 7.046 -10 0.966 -0.259 0 0.259 0.966 0 0 0 1 3020.dat
```

is read with its part at -34.689 20.158 -10, turned to 0.866 -0.5 0 0.5 0.866 0 0 0 1.

### 4565-1: scale-pin-in-its-levers

Signed off by orchestrator (decision 424), 2026-12-21.

As scale-brick-at-30: the same assembly, 15 degrees on: the pin through the beam and both levers.

In `4565 - station - scales.ldr`, the line

```
1 0 -60.764 -15.864 -10 0 -0.259 -0.966 0 0.966 -0.259 1 0 0 4459.dat
```

is read with its part at -62.83 -11.1 -10, turned to 0 -0.5 -0.866 0 0.866 -0.5 1 0 0.

### 4565-1: scale-corner-brick-at-30

Signed off by orchestrator (decision 424), 2026-12-21.

As scale-brick-at-30: the same assembly, 15 degrees on.

In `4565 - station - scales.ldr`, the line

```
1 7 9.698 -8.372 -20 0 -0.259 -0.966 0 0.966 -0.259 1 0 0 2357.dat
```

is read with its part at 3.291 14.374 -20, turned to 0 -0.5 -0.866 0 0.866 -0.5 1 0 0.

### 4565-1: scale-axle-at-30

Signed off by orchestrator (decision 424), 2026-12-21.

As scale-brick-at-30: the same assembly, 15 degrees on, its cross as the levers and the pointer have it.

In `4565 - station - scales.ldr`, the line

```
1 0 -80.082 -21.04 -20 0 -0.259 -0.966 0 0.966 -0.259 1 0 0 3706.dat
```

is read with its part at -80.151 -21.1 -20, turned to 0 -0.5 -0.866 0 0.866 -0.5 1 0 0.

### 4565-1: weighbridge-rod-on-its-balls

Signed off by orchestrator (decision 424), 2026-12-21.

Booklet page 32, step 10 (https://lego.brickinstructions.com/instructions/04000/4565/032.jpg), puts the link 2739a on the ball of the platform's beam and the ball of the scale. As filed its sockets stand at (-64.6, -46.0, 290) and (-14.6, -132.6, 290); the platform's ball (6628 at -60 -48 300) is at (-60, -48, 290) and the scale's (6628 in the scale, at 30 degrees) at (-17.5, -135.1, 296): 5.0 and 7.1 LDU off, past the 4.5 a link's ball may be, so it is read joined to neither. The balls are 97.1 LDU apart and the sockets 100; set on the line between the balls, each socket is 1.4 LDU off its ball.

In `4565 - station.ldr`, the line

```
1 8 -64.598 -46.036 290 0.866 0 0.5 0.5 0 -0.866 0 1 0 2739a.dat
```

is read with its part at -60.632 -46.706 289.911, turned to 0.8986 -0.02711 0.43792 0.43876 0.05552 -0.89689 0 0.99809 0.06178.

### 7722-1: post-wagon-seat-on-its-turntable

Signed off by orchestrator (decision 424), 2026-12-21.

The post wagon's seat (4079, Minifig Seat 2 x 2) stands on the turntable 3680c01 placed just above it in '7722 - train car 3.ldr' (line 318 of the OMR file: at 40 -16 0, not turned), one plate higher (y -24), centred on it, as booklet page 11 (https://lego.brickinstructions.com/instructions/07000/7722/011.jpg, steps 5 and 6) builds it. The file turns the seat 60 degrees about the upright axis, where a 2 x 2 seat's studs and tubes meet the turntable top's only at multiples of 90 degrees, so the seat is read loose and the chair's turn counts as partly. Turned to 90 degrees, the nearest such angle, it sits on the top's four studs; its place is kept.

In `7722 - train car 3.ldr`, the line

```
1 1 40 -24 0 0.5 0 0.866 0 1 0 -0.866 0 0.5 4079.dat
```

is read with its part at 40 -24 0, turned to 0 0 1 0 1 0 -1 0 0.

### 7817-1: crane-on-its-turntable

Signed off by orchestrator (decision 424), 2026-12-04.

The crane's turntable top 3679 (7817 - crane.ldr, at 0 -8 0) stands off the turntable base 3680 it turns on (7817 - wahon - base.ldr, at 0 -86 -0.435, the base placed at 0 -18 45.9538 in the wagon): by the LDraw shapes, in the wagon's coordinates, the base's box is x -20..20, y -104..-96, z 25.5..65.5 (middle 0, -100, 45.52) and the top's as placed x -20.3..27.5, y -109..-97, z 29.5..77.3 (middle 3.56, -103, 53.38): 3.6 LDU across, 7.9 along and 1 up from where the library's 3680c01 places a 3679 on its 3680, at one origin. So the crane is read with no joint to the wagon, stands still as the wagon runs, and the wagon's fence meets it at 90 LDU. The booklet (scans, https://lego.brickinstructions.com/instructions/07000/7817/002.jpg, page 2, step 2) puts the turntable in the middle of the deck, and page 5, step 4 (https://lego.brickinstructions.com/instructions/07000/7817/005.jpg) sets the crane on it. Moved to 0 -96 45.5188, with its turn as built (the turntable turns), the top's box is x -23.9..23.9, y -108..-96, z 21.6..69.4 (middle 0, -102, 45.52), on its base, and the crane turns on the wagon (a revolute joint between them).

In `7817 - wagon.ldr`, the line

```
1 16 3.5617 -97 53.3842 0.5 0 -0.866025 0 1 0 0.866025 0 0.5 7817 - crane.ldr
```

is read with its part at 0 -96 45.5188.

### 8001-1: gear-axle-5-over

Signed off by orchestrator (decision 424), 2026-12-03.

The backpack's gear group, the 4L axle 3705 p895, the 20 tooth double bevel gear 32269 p897 (function 5's control) and the 24 tooth gear 3648b p898, is drawn 5 LDU to one side (x 45 in backpack.ldr) of the line it turns on: the round pin hole of the grey 6536 p893 and the bush 3713 p896 are both at x 40 (model x -21 against -16), parallel, so the group is loose and function 5 has no control. Book 1 (8001-1-1.pdf) page 42, step 13: the 4L axle with the 24 tooth gear goes through the grey 6536's round hole, a bush above it, the double bevel gear on top. Moved to x 40 the axle runs in that hole under the bush, and the 24 tooth gear's centre is 40 LDU from the 8 tooth gear 3647 p105's (pitch radii 30 and 10: they mesh); as drawn it is 40.3. Each of the three moved 5 LDU along the backpack's x.

In `8001 - backpack.ldr` (p895 3705), the line

```
1 0 45 20 10 0 0 1 0 1 0 -1 0 0 3705.dat
```

is read with its part at 40 20 10.

### 8001-1: bevel-gear-5-over

Signed off by orchestrator (decision 424), 2026-12-03.

As gear-axle-5-over: the same group, moved with it.

In `8001 - backpack.ldr` (p897 32269), the line

```
1 7 45 20 40 0 1 0 -1 0 0 0 0 1 32269.dat
```

is read with its part at 40 20 40.

### 8001-1: gear-24-5-over

Signed off by orchestrator (decision 424), 2026-12-03.

As gear-axle-5-over: the same group, moved with it.

In `8001 - backpack.ldr` (p898 3648b), the line

```
1 19 45 20 -20 0 1 0 -1 0 0 0 0 1 3648b.dat
```

is read with its part at 40 20 -20.

### 8012-1: right-thigh-axle-p2428

Signed off by orchestrator (decision 424), 2026-12-17.

The short axle (32062) at the lower end of the right thigh is drawn 7.3 LDU off the hole it goes through, and turned 20 degrees about the leg's cross axis where every part round it is turned 27 degrees: the leg was posed afresh and this line left behind. In the same file the thigh's two beams (32250, lines 2555 and 2562 of the model's file) sit at 15 and -15, -395.54, -7.239, on the thigh's pin hole, and the left leg's axle of the same step sits exactly between its two beams (line 2487, with the beams of lines 2486 and 2493). As drawn, the axle joins nothing to the beams, the thigh (41681) holds the knee's hinge halves only by its 3-long axle, and the lower leg swings freely on that axle (38 parts on one free joint, where the other leg's thigh is fixed). Booklet step 14 (page 25, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4177117.pdf#page=25) shows the thigh held between the two hinge halves at two points. Moved: the axle to the middle between the two beams, turned as they are.

In `8012 - rightleg.ldr` (p2428 32062.dat), the line

```
1 0 0 -392.618 -0.521 1 0 0 0 0.342 -0.94 0 0.94 0.342 32062.dat
```

is read with its part at 0 -395.54 -7.239, turned to 1 0 0 0 0.454 -0.891 0 0.891 0.454.

### 8049-1: hose-lq5-valve-end-cap

Signed off by orchestrator (decision 424), 2026-12-04.

The left valve p291 (47222ac01, in 8049 - pneumaticsPanel.ldr) feeds the post cylinder p420 by two hoses, the light grey LQ-5 (colour 375) and the black LQ-6 (colour 256). The booklet fits black on the valve's upper nozzle and light grey on its lower one: book 1 page 64, step 7 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4585134.pdf#page=64), and book 2 page 36's left column (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4587524.pdf#page=36). It fits black on p420's upper port by the rod and grey on its base: book 2 page 16, step 28 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4587524.pdf#page=16). The file has the cylinder ends so, but the valve ends swapped: LQ-5 starts at the upper nozzle (y -299 as placed in 8049 - log_loader.ldr), LQ-6 at the lower (y -277). Both hoses are placed with the same orientation 22 LDU apart, which is the hose's -22 along its own x for LQ-5 (+22 for LQ-6). So each hose's start cap (its tube end, which the reading takes as the hose's end) moves 22 LDU to the other nozzle, and its first segments (two cylinders each, outside and bore), from the valve to the segment nearest the path's second point, are re-placed: each shifted by the 22 LDU times its share of the way left to that point (all of it at the valve, none there), and turned to the new course. The path's own points are left as they are; the segments after that point and the cylinder end are unchanged. With it the post cylinder's rod port is fed from the valve's outlet 1 and its base from outlet 0, and page 36's left column (lever up, the cylinder out) reads as the valve rule of decision 524 has it.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 0 0 0 1 0 0 0 0 1 0 -1 0 165.dat
```

is read with its part at -22 0 0.

### 8049-1: hose-lq5-valve-end-point

Signed off by orchestrator (decision 424), 2026-12-04.

The path's start point moved with the cap hose-lq5-valve-end-cap: see that entry. The reading takes a hose's ends from its path's first and last points.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
0 !LDCAD PATH_POINT [type=bezier] [posOri=0 0 0 1 0 0 0 0 1 0 -1 0] [prevCPDist=25] [nextCPDist=25] [cirR=20] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]
```

is read with its part at -22 0 0.

### 8049-1: hose-lq5-valve-end-cap-meta

Signed off by orchestrator (decision 424), 2026-12-04.

The path's start cap moved with the cap hose-lq5-valve-end-cap: see that entry. The reading takes a hose's ends from its path's first and last points.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
0 !LDCAD PATH_CAP [group=start] [color=16] [posOri=0 0 0 1 0 0 0 0 1 0 -1 0] [part=165.dat] [extraLen=8mm] [inlineRef=false]
```

is read with its part at -22 0 0.

### 8049-1: hose-lq5-segment-1-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 0.055834 0.172092 3.732182 4.999467 -0.058268 0.000844 -0.004146 -0.180585 4.994878 -0.072878 -3.986914 -0.226252 4-4cyli.dat
```

is read with its part at -20.589617 0.172092 3.732182, turned to 4.67833 -1.408521 0.00079 -0.08068 -0.168985 4.994865 -1.762588 -3.730818 -0.226537.

### 8049-1: hose-lq5-segment-1-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 0.055834 0.172092 3.732182 2.99968 -0.058268 0.000506 -0.002487 -0.180585 2.996927 -0.043727 -3.986914 -0.135751 4-4cyli.dat
```

is read with its part at -20.589617 0.172092 3.732182, turned to 2.806998 -1.408521 0.000474 -0.048408 -0.168985 2.996919 -1.057553 -3.730818 -0.135922.

### 8049-1: hose-lq5-segment-2-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 0.202538 0.628494 6.929816 4.995461 -0.170014 -0.002742 -0.025665 -0.531498 4.955406 -0.21144 -3.952226 -0.666289 4-4cyli.dat
```

is read with its part at -19.270778 0.628494 6.929816, turned to 4.633584 -1.499819 -0.002544 -0.247688 -0.492996 4.955528 -1.862404 -3.665922 -0.665383.

### 8049-1: hose-lq5-segment-2-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 0.202538 0.628494 6.929816 2.997277 -0.170014 -0.001645 -0.015399 -0.531498 2.973244 -0.126864 -3.952226 -0.399773 4-4cyli.dat
```

is read with its part at -19.270778 0.628494 6.929816, turned to 2.780151 -1.499819 -0.001526 -0.148613 -0.492996 2.973317 -1.117443 -3.665922 -0.399229.

### 8049-1: hose-lq5-segment-3-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 0.421998 1.322591 9.824322 4.988095 -0.275191 -0.008704 -0.067078 -0.873144 4.878438 -0.338251 -3.88502 -1.095795 4-4cyli.dat
```

is read with its part at -17.96935 1.322591 9.824322, turned to 4.589188 -1.584409 -0.008008 -0.426699 -0.803317 4.879066 -1.938372 -3.574328 -1.093003.

### 8049-1: hose-lq5-segment-3-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 0.421998 1.322591 9.824322 2.992857 -0.275191 -0.005223 -0.040247 -0.873144 2.927063 -0.20295 -3.88502 -0.657477 4-4cyli.dat
```

is read with its part at -17.96935 1.322591 9.824322, turned to 2.753513 -1.584409 -0.004805 -0.25602 -0.803317 2.92744 -1.163022 -3.574328 -0.655802.

### 8049-1: hose-lq5-segment-4-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 0.715973 2.269812 12.639284 4.977866 -0.374936 -0.015917 -0.127852 -1.210551 4.762779 -0.45222 -3.784901 -1.521736 4-4cyli.dat
```

is read with its part at -16.593433 2.269812 12.639284, turned to 4.545058 -1.663469 -0.014533 -0.619569 -1.105298 4.764351 -1.989618 -3.455817 -1.51682.

### 8049-1: hose-lq5-segment-4-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 0.715973 2.269812 12.639284 2.98672 -0.374936 -0.00955 -0.076711 -1.210551 2.857667 -0.271332 -3.784901 -0.913042 4-4cyli.dat
```

is read with its part at -16.593433 2.269812 12.639284, turned to 2.727035 -1.663469 -0.00872 -0.371741 -1.105298 2.85861 -1.193771 -3.455817 -0.910092.

### 8049-1: hose-lq5-segment-5-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 1.077781 3.459643 15.352694 4.965639 -0.466776 -0.023079 -0.205358 -1.53742 4.609634 -0.547961 -3.653758 -1.936682 4-4cyli.dat
```

is read with its part at -15.14959 3.459643 15.352694, turned to 4.502692 -1.735299 -0.020927 -0.821655 -1.394086 4.612498 -2.012623 -3.313118 -1.929875.

### 8049-1: hose-lq5-segment-5-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 1.077781 3.459643 15.352694 2.979383 -0.466776 -0.013847 -0.123215 -1.53742 2.765781 -0.328777 -3.653758 -1.162009 4-4cyli.dat
```

is read with its part at -15.14959 3.459643 15.352694, turned to 2.701615 -1.735299 -0.012556 -0.492993 -1.394086 2.7675 -1.207574 -3.313118 -1.157925.

### 8049-1: hose-lq5-segment-6-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 1.50075 4.883459 17.941272 4.952214 -0.550016 -0.029248 -0.296917 -1.853357 4.418334 -0.622425 -3.491996 -2.340399 4-4cyli.dat
```

is read with its part at -13.644725 4.883459 17.941272, turned to 4.462862 -1.799627 -0.026358 -1.030759 -1.670218 4.422668 -2.005092 -3.146935 -2.332233.

### 8049-1: hose-lq5-segment-6-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 1.50075 4.883459 17.941272 2.971329 -0.550016 -0.017549 -0.17815 -1.853357 2.651001 -0.373455 -3.491996 -1.404239 4-4cyli.dat
```

is read with its part at -13.644725 4.883459 17.941272, turned to 2.677718 -1.799627 -0.015815 -0.618456 -1.670218 2.653601 -1.203055 -3.146935 -1.399339.

### 8049-1: hose-lq5-segment-7-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 1.97671 6.527353 20.386688 4.938946 -0.621292 -0.03301 -0.395612 -2.146226 4.197049 -0.671048 -3.307446 -2.717295 4-4cyli.dat
```

is read with its part at -12.086743 6.527353 20.386688, turned to 4.427688 -1.854137 -0.029593 -1.23626 -1.924058 4.202668 -1.96653 -2.965074 -2.708637.

### 8049-1: hose-lq5-segment-7-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 1.97671 6.527353 20.386688 2.963368 -0.621292 -0.019806 -0.237367 -2.146226 2.518229 -0.402629 -3.307446 -1.630377 4-4cyli.dat
```

is read with its part at -12.086743 6.527353 20.386688, turned to 2.656613 -1.854137 -0.017756 -0.741756 -1.924058 2.5216 -1.179918 -2.965074 -1.625182.

### 8049-1: hose-lq5-segment-8-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 2.493654 8.364521 22.681232 4.926961 -0.679231 -0.033033 -0.495688 -2.413776 3.951143 -0.692352 -3.10545 -3.063883 4-4cyli.dat
```

is read with its part at -10.487876 8.364521 22.681232, turned to 4.398382 -1.898068 -0.029489 -1.432662 -2.154819 3.957425 -1.897819 -2.772288 -3.055801.

### 8049-1: hose-lq5-segment-8-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 2.493654 8.364521 22.681232 2.956176 -0.679231 -0.01982 -0.297413 -2.413776 2.370686 -0.415411 -3.10545 -1.83833 4-4cyli.dat
```

is read with its part at -10.487876 8.364521 22.681232, turned to 2.639029 -1.898068 -0.017694 -0.859598 -2.154819 2.374455 -1.138691 -2.772288 -1.833481.

### 8049-1: hose-lq5-segment-9-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 3.043663 10.385688 24.807016 4.916698 -0.725161 -0.029913 -0.593886 -2.662674 3.677199 -0.688027 -2.883712 -3.387818 4-4cyli.dat
```

is read with its part at -8.855991 10.385688 24.807016, turned to 4.374701 -1.932656 -0.026616 -1.620005 -2.369151 3.683442 -1.799327 -2.565823 -3.381057.

### 8049-1: hose-lq5-segment-9-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 3.043663 10.385688 24.807016 2.950019 -0.725161 -0.017948 -0.356332 -2.662674 2.20632 -0.412816 -2.883712 -2.032691 4-4cyli.dat
```

is read with its part at -8.855991 10.385688 24.807016, turned to 2.624821 -1.932656 -0.015969 -0.972003 -2.369151 2.210066 -1.079596 -2.565823 -2.028634.

### 8049-1: hose-lq5-segment-10-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 3.616516 12.572237 26.756376 4.909121 -0.757313 -0.02332 -0.682406 -2.885408 3.386689 -0.659431 -2.651865 -3.678287 4-4cyli.dat
```

is read with its part at -7.201105 12.572237 26.756376, turned to 4.357896 -1.956746 -0.020702 -1.788656 -2.561417 3.391944 -1.676142 -2.354098 -3.673457.

### 8049-1: hose-lq5-segment-10-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 3.616516 12.572237 26.756376 2.945473 -0.757313 -0.013992 -0.409444 -2.885408 2.032013 -0.395659 -2.651865 -2.206972 4-4cyli.dat
```

is read with its part at -7.201105 12.572237 26.756376, turned to 2.614738 -1.956746 -0.012421 -1.073194 -2.561417 2.035166 -1.005685 -2.354098 -2.204074.

### 8049-1: hose-lq5-segment-11-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 4.200694 14.900423 28.529446 4.904745 -0.775319 -0.013766 -0.755845 -3.082005 3.085946 -0.610062 -2.414873 -3.93405 4-4cyli.dat
```

is read with its part at -5.535116 14.900423 28.529446, turned to 4.348411 -1.970192 -0.012205 -1.934045 -2.73242 3.089253 -1.533229 -2.140959 -3.931459.

### 8049-1: hose-lq5-segment-11-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 4.200694 14.900423 28.529446 2.942847 -0.775319 -0.008259 -0.453507 -3.082005 1.851568 -0.366037 -2.414873 -2.36043 4-4cyli.dat
```

is read with its part at -5.535116 14.900423 28.529446, turned to 2.609047 -1.970192 -0.007322 -1.160427 -2.73242 1.853552 -0.919937 -2.140959 -2.358875.

### 8049-1: hose-lq5-segment-12-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 4.786674 17.35696 30.118923 4.903616 -0.77993 -0.003066 -0.811344 -3.257683 2.772793 -0.54431 -2.170414 -4.160722 4-4cyli.dat
```

is read with its part at -3.867393 17.35696 30.118923, turned to 4.34598 -1.973631 -0.002717 -2.055777 -2.887221 2.773571 -1.373407 -1.923596 -4.160204.

### 8049-1: hose-lq5-segment-12-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 4.786674 17.35696 30.118923 2.942169 -0.77993 -0.00184 -0.486806 -3.257683 1.663676 -0.326586 -2.170414 -2.496433 4-4cyli.dat
```

is read with its part at -3.867393 17.35696 30.118923, turned to 2.607587 -1.973631 -0.001631 -1.233466 -2.887221 1.664143 -0.824044 -1.923596 -2.496122.

### 8049-1: hose-lq5-segment-13-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 5.364149 19.927359 31.52005 4.905878 -0.770792 0.007258 -0.84533 -3.413952 2.448685 -0.466662 -1.918932 -4.359345 4-4cyli.dat
```

is read with its part at -2.208224 19.927359 31.52005, turned to 4.350822 -1.966815 0.006437 -2.151389 -3.027694 2.446753 -1.200778 -1.701822 -4.360431.

### 8049-1: hose-lq5-segment-13-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 5.364149 19.927359 31.52005 2.943527 -0.770792 0.004355 -0.507198 -3.413952 1.469211 -0.279997 -1.918932 -2.615607 4-4cyli.dat
```

is read with its part at -2.208224 19.927359 31.52005, turned to 2.610493 -1.966815 0.003862 -1.290833 -3.027694 1.468052 -0.720467 -1.701822 -2.616259.

### 8049-1: hose-lq5-segment-14-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 5.922336 22.598732 32.726461 4.911578 -0.74722 0.015679 -0.854876 -3.552647 2.112724 -0.38156 -1.658871 -4.531683 4-4cyli.dat
```

is read with its part at -0.568364 22.598732 32.726461, turned to 4.36323 -1.949195 0.013929 -2.219162 -3.156015 2.108369 -1.018599 -1.473668 -4.533717.

### 8049-1: hose-lq5-segment-14-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 5.922336 22.598732 32.726461 2.946947 -0.74722 0.009407 -0.512926 -3.552647 1.267634 -0.228936 -1.658871 -2.71901 4-4cyli.dat
```

is read with its part at -0.568364 22.598732 32.726461, turned to 2.617938 -1.949195 0.008357 -1.331498 -3.156015 1.265021 -0.611159 -1.473668 -2.72023.

### 8049-1: hose-lq5-segment-15-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 6.449413 25.359141 33.729297 4.920697 -0.70787 0.020943 -0.837118 -3.675086 1.762088 -0.293219 -1.387137 -4.679167 4-4cyli.dat
```

is read with its part at 1.040393 25.359141 33.729297, turned to 4.383712 -1.91966 0.018658 -2.2573 -3.274032 1.756044 -0.829257 -1.235762 -4.681448.

### 8049-1: hose-lq5-segment-15-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 6.449413 25.359141 33.729297 2.952418 -0.70787 0.012566 -0.502271 -3.675086 1.057253 -0.175932 -1.387137 -2.8075 4-4cyli.dat
```

is read with its part at 1.040393 25.359141 33.729297, turned to 2.630227 -1.91966 0.011195 -1.35438 -3.274032 1.053626 -0.497555 -1.235762 -2.808869.

### 8049-1: hose-lq5-segment-16-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 6.931461 28.197167 34.514937 4.933246 -0.649807 0.022018 -0.788001 -3.78234 1.389119 -0.205285 -1.096879 -4.803109 4-4cyli.dat
```

is read with its part at 2.60416 28.197167 34.514937, turned to 4.413402 -1.8758 0.019698 -2.262997 -3.383773 1.382536 -0.633034 -0.981295 -4.805018.

### 8049-1: hose-lq5-segment-16-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 6.931461 28.197167 34.514937 2.959947 -0.649807 0.013211 -0.472801 -3.78234 0.833472 -0.123171 -1.096879 -2.881866 4-4cyli.dat
```

is read with its part at 2.60416 28.197167 34.514937, turned to 2.64804 -1.8758 0.011819 -1.357799 -3.383773 0.829522 -0.37982 -0.981295 -2.883011.

### 8049-1: hose-lq5-segment-17-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 7.351509 31.1 35.063858 4.948679 -0.570211 0.019001 -0.703883 -3.871855 0.989931 -0.122988 -0.784272 -4.900987 4-4cyli.dat
```

is read with its part at 4.105939 31.1 35.063858, turned to 4.453048 -1.815124 0.017098 -2.232315 -3.484073 0.984062 -0.432583 -0.705724 -4.902176.

### 8049-1: hose-lq5-segment-17-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 7.351509 31.1 35.063858 2.969207 -0.570211 0.011401 -0.42233 -3.871855 0.593959 -0.073793 -0.784272 -2.940592 4-4cyli.dat
```

is read with its part at 4.105939 31.1 35.063858, turned to 2.671829 -1.815124 0.010259 -1.339389 -3.484073 0.590438 -0.25955 -0.705724 -2.941305.

### 8049-1: hose-lq5-segment-18-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 7.690517 34.050293 35.35734 4.966042 -0.464293 0.01226 -0.579347 -3.939496 0.557365 -0.052734 -0.443049 -4.968822 4-4cyli.dat
```

is read with its part at 5.526745 34.050293 35.35734, turned to 4.503892 -1.733369 0.011119 -2.159135 -3.572879 0.553465 -0.230402 -0.401818 -4.969261.

### 8049-1: hose-lq5-segment-18-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 7.690517 34.050293 35.35734 2.979625 -0.464293 0.007356 -0.347608 -3.939496 0.334419 -0.03164 -0.443049 -2.981293 4-4cyli.dat
```

is read with its part at 5.526745 34.050293 35.35734, turned to 2.702335 -1.733369 0.006671 -1.295481 -3.572879 0.332079 -0.138241 -0.401818 -2.981556.

### 8049-1: hose-lq5-segment-19-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 7.921246 37.025354 35.360281 4.983601 -0.323 0.003016 -0.404618 -3.977929 0.071334 -0.002766 -0.056953 -4.99949 4-4cyli.dat
```

is read with its part at 6.839208 37.025354 35.360281, turned to 4.568294 -1.622442 0.002765 -2.032242 -3.646429 0.070349 -0.026069 -0.052207 -4.999504.

### 8049-1: hose-lq5-segment-19-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq5-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-5.ldr`, the line

```
1 16 7.921246 37.025354 35.360281 2.99016 -0.323 0.00181 -0.242771 -3.977929 0.0428 -0.00166 -0.056953 -2.999694 4-4cyli.dat
```

is read with its part at 6.839208 37.025354 35.360281, turned to 2.740976 -1.622442 0.001659 -1.219345 -3.646429 0.042209 -0.015642 -0.052207 -2.999702.

### 8049-1: hose-lq6-valve-end-cap

Signed off by orchestrator (decision 424), 2026-12-04.

The left valve p291 (47222ac01, in 8049 - pneumaticsPanel.ldr) feeds the post cylinder p420 by two hoses, the light grey LQ-5 (colour 375) and the black LQ-6 (colour 256). The booklet fits black on the valve's upper nozzle and light grey on its lower one: book 1 page 64, step 7 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4585134.pdf#page=64), and book 2 page 36's left column (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4587524.pdf#page=36). It fits black on p420's upper port by the rod and grey on its base: book 2 page 16, step 28 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4587524.pdf#page=16). The file has the cylinder ends so, but the valve ends swapped: LQ-5 starts at the upper nozzle (y -299 as placed in 8049 - log_loader.ldr), LQ-6 at the lower (y -277). Both hoses are placed with the same orientation 22 LDU apart, which is the hose's -22 along its own x for LQ-5 (+22 for LQ-6). So each hose's start cap (its tube end, which the reading takes as the hose's end) moves 22 LDU to the other nozzle, and its first segments (two cylinders each, outside and bore), from the valve to the segment nearest the path's second point, are re-placed: each shifted by the 22 LDU times its share of the way left to that point (all of it at the valve, none there), and turned to the new course. The path's own points are left as they are; the segments after that point and the cylinder end are unchanged. With it the post cylinder's rod port is fed from the valve's outlet 1 and its base from outlet 0, and page 36's left column (lever up, the cylinder out) reads as the valve rule of decision 524 has it.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 0 0 0 1 0 0 0 0 1 0 -1 0 165.dat
```

is read with its part at 22 0 0.

### 8049-1: hose-lq6-valve-end-point

Signed off by orchestrator (decision 424), 2026-12-04.

The path's start point moved with the cap hose-lq6-valve-end-cap: see that entry. The reading takes a hose's ends from its path's first and last points.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
0 !LDCAD PATH_POINT [type=bezier] [posOri=0 0 0 1 0 0 0 0 1 0 -1 0] [prevCPDist=25] [nextCPDist=60.5] [cirR=20] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]
```

is read with its part at 22 0 0.

### 8049-1: hose-lq6-valve-end-cap-meta

Signed off by orchestrator (decision 424), 2026-12-04.

The path's start cap moved with the cap hose-lq6-valve-end-cap: see that entry. The reading takes a hose's ends from its path's first and last points.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
0 !LDCAD PATH_CAP [group=start] [color=16] [posOri=0 0 0 1 0 0 0 0 1 0 -1 0] [part=165.dat] [extraLen=8mm] [inlineRef=false]
```

is read with its part at 22 0 0.

### 8049-1: hose-lq6-segment-1-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 0.026756 0.035917 3.747353 4.999852 -0.028542 0.014466 -0.014809 -0.038435 4.999747 -0.03555 -3.998143 -0.048167 4-4cyli.dat
```

is read with its part at 21.089153 0.035917 3.747353, turned to 4.858529 0.944342 0.014057 -0.003114 -0.037349 4.999781 1.180971 -3.885134 -0.044647.

### 8049-1: hose-lq6-segment-1-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 0.026756 0.035917 3.747353 2.999911 -0.028542 0.00868 -0.008885 -0.038435 2.999848 -0.02133 -3.998143 -0.0289 4-4cyli.dat
```

is read with its part at 21.089153 0.035917 3.747353, turned to 2.915117 0.944342 0.008435 -0.001868 -0.037349 2.999868 0.708582 -3.885134 -0.026788.

### 8049-1: hose-lq6-segment-2-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 0.099757 0.133767 6.991943 4.998536 -0.085082 0.057636 -0.06067 -0.114397 4.997585 -0.104694 -3.995887 -0.144302 4-4cyli.dat
```

is read with its part at 20.349828 0.133767 6.991943, turned to 4.873558 0.892386 0.056195 -0.025693 -0.111537 4.997988 1.117039 -3.895978 -0.130215.

### 8049-1: hose-lq6-segment-2-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 0.099757 0.133767 6.991943 2.999121 -0.085082 0.034582 -0.036402 -0.114397 2.998551 -0.062816 -3.995887 -0.086581 4-4cyli.dat
```

is read with its part at 20.349828 0.133767 6.991943, turned to 2.924134 0.892386 0.033717 -0.015416 -0.111537 2.998793 0.670224 -3.895978 -0.078129.

### 8049-1: hose-lq6-segment-3-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 0.213245 0.285856 9.982896 4.995485 -0.142239 0.116156 -0.124601 -0.191124 4.99273 -0.172057 -3.991325 -0.243216 4-4cyli.dat
```

is read with its part at 19.713516 0.285856 9.982896, turned to 4.887227 0.839517 0.113639 -0.065897 -0.186982 4.994095 1.053883 -3.904828 -0.21471.

### 8049-1: hose-lq6-segment-3-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 0.213245 0.285856 9.982896 2.997291 -0.142239 0.069693 -0.074761 -0.191124 2.995638 -0.103234 -3.991325 -0.145929 4-4cyli.dat
```

is read with its part at 19.713516 0.285856 9.982896, turned to 2.932336 0.839517 0.068183 -0.039539 -0.186982 2.996457 0.63233 -3.904828 -0.128826.

### 8049-1: hose-lq6-segment-4-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 0.372563 0.499576 12.967923 4.990406 -0.203595 0.176159 -0.193411 -0.273674 4.984523 -0.241748 -3.983854 -0.351419 4-4cyli.dat
```

is read with its part at 19.123049 0.499576 12.967923, turned to 4.900298 0.782371 0.172978 -0.108965 -0.268732 4.987504 0.987529 -3.91192 -0.308026.

### 8049-1: hose-lq6-segment-4-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 0.372563 0.499576 12.967923 2.994243 -0.203595 0.105696 -0.116046 -0.273674 2.990714 -0.145049 -3.983854 -0.210851 4-4cyli.dat
```

is read with its part at 19.123049 0.499576 12.967923, turned to 2.940178 0.782371 0.103788 -0.065378 -0.268732 2.992503 0.592517 -3.91192 -0.184815.

### 8049-1: hose-lq6-segment-5-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 0.582992 0.782129 15.944067 4.982872 -0.27062 0.237637 -0.268034 -0.364016 4.972017 -0.31488 -3.972618 -0.471781 4-4cyli.dat
```

is read with its part at 18.583689 0.782129 15.944067, turned to 4.912806 0.719471 0.234296 -0.155187 -0.358897 4.977399 0.916655 -3.916758 -0.413048.

### 8049-1: hose-lq6-segment-5-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 0.582992 0.782129 15.944067 2.989723 -0.27062 0.142582 -0.16082 -0.364016 2.98321 -0.188928 -3.972618 -0.283068 4-4cyli.dat
```

is read with its part at 18.583689 0.782129 15.944067, turned to 2.947684 0.719471 0.140577 -0.093112 -0.358897 2.986439 0.549993 -3.916758 -0.247828.

### 8049-1: hose-lq6-segment-6-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 0.84866 1.13924 18.907758 4.972417 -0.343677 0.30062 -0.349521 -0.462709 4.954093 -0.391031 -3.956668 -0.605463 4-4cyli.dat
```

is read with its part at 18.099567 1.13924 18.907758, turned to 4.924429 0.650338 0.297719 -0.205406 -0.458243 4.962806 0.841312 -3.918483 -0.530959.

### 8049-1: hose-lq6-segment-6-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 0.84866 1.13924 18.907758 2.98345 -0.343677 0.180372 -0.209713 -0.462709 2.972456 -0.234618 -3.956668 -0.363278 4-4cyli.dat
```

is read with its part at 18.099567 1.13924 18.907758, turned to 2.954657 0.650338 0.178631 -0.123244 -0.458243 2.977684 0.504788 -3.918483 -0.318575.

### 8049-1: hose-lq6-segment-7-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 1.175423 1.578991 21.854192 4.958356 -0.42428 0.364983 -0.439345 -0.57186 4.929057 -0.47083 -3.934514 -0.75577 4-4cyli.dat
```

is read with its part at 17.676537 1.578991 21.854192, turned to 4.934976 0.573356 0.363262 -0.260392 -0.569163 4.94223 0.760401 -3.915961 -0.665139.

### 8049-1: hose-lq6-segment-7-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 1.175423 1.578991 21.854192 2.975014 -0.42428 0.21899 -0.263607 -0.57186 2.957434 -0.282498 -3.934514 -0.453462 4-4cyli.dat
```

is read with its part at 17.676537 1.578991 21.854192, turned to 2.960986 0.573356 0.217957 -0.156235 -0.569163 2.965338 0.456241 -3.915961 -0.399084.

### 8049-1: hose-lq6-segment-8-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 1.571077 2.112187 24.776754 4.939549 -0.515573 0.430339 -0.53995 -0.695884 4.893997 -0.556155 -3.903507 -0.929299 4-4cyli.dat
```

is read with its part at 17.322375 2.112187 24.776754, turned to 4.944315 0.485247 0.430754 -0.321132 -0.696555 4.913061 0.671287 -3.907273 -0.822363.

### 8049-1: hose-lq6-segment-8-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 1.571077 2.112187 24.776754 2.963729 -0.515573 0.258203 -0.32397 -0.695884 2.936398 -0.333693 -3.903507 -0.557579 4-4cyli.dat
```

is read with its part at 17.322375 2.112187 24.776754, turned to 2.966588 0.485247 0.258452 -0.192679 -0.696555 2.947836 0.402772 -3.907273 -0.493417.

### 8049-1: hose-lq6-segment-9-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 2.044532 2.751084 27.666462 4.915397 -0.61573 0.496015 -0.652104 -0.832174 4.84684 -0.643146 -3.862098 -1.123437 4-4cyli.dat
```

is read with its part at 17.04599 2.751084 27.666462, turned to 4.951327 0.387434 0.499641 -0.389205 -0.838257 4.873369 0.57696 -3.890329 -1.000316.

### 8049-1: hose-lq6-segment-9-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 2.044532 2.751084 27.666462 2.949238 -0.61573 0.297609 -0.391263 -0.832174 2.908104 -0.385888 -3.862098 -0.674062 4-4cyli.dat
```

is read with its part at 17.04599 2.751084 27.666462, turned to 2.970796 0.387434 0.299784 -0.233524 -0.838257 2.924022 0.346176 -3.890329 -0.600189.

### 8049-1: hose-lq6-segment-10-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 2.598564 3.499933 30.515325 4.885309 -0.723509 0.561426 -0.77673 -0.979451 4.785036 -0.728317 -3.808497 -1.337248 4-4cyli.dat
```

is read with its part at 16.850141 3.499933 30.515325, turned to 4.955042 0.280795 0.56944 -0.465975 -0.993432 4.820748 0.480024 -3.86286 -1.198384.

### 8049-1: hose-lq6-segment-10-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 2.598564 3.499933 30.515325 2.931185 -0.723509 0.336856 -0.466038 -0.979451 2.871021 -0.43699 -3.808497 -0.802349 4-4cyli.dat
```

is read with its part at 16.850141 3.499933 30.515325, turned to 2.973025 0.280795 0.341664 -0.279585 -0.993432 2.892448 0.288015 -3.86286 -0.71903.

### 8049-1: hose-lq6-segment-11-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 3.244073 4.374035 33.308497 4.847104 -0.84468 0.624409 -0.917877 -1.145732 4.701574 -0.8143 -3.736476 -1.58282 4-4cyli.dat
```

is read with its part at 16.74582 4.374035 33.308497, turned to 4.955093 0.15914 0.63832 -0.552896 -1.171258 4.748591 0.37598 -3.819721 -1.429487.

### 8049-1: hose-lq6-segment-11-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 3.244073 4.374035 33.308497 2.908262 -0.84468 0.374645 -0.550726 -1.145732 2.820944 -0.48858 -3.736476 -0.949692 4-4cyli.dat
```

is read with its part at 16.74582 4.374035 33.308497, turned to 2.973055 0.15914 0.382992 -0.331738 -1.171258 2.849154 0.225588 -3.819721 -0.857692.

### 8049-1: hose-lq6-segment-12-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 3.991966 5.38869 36.028072 4.800158 -0.976998 0.682543 -1.075555 -1.327844 4.591957 -0.895357 -3.642766 -1.856899 4-4cyli.dat
```

is read with its part at 16.743782 5.38869 36.028072, turned to 4.950118 0.024084 0.703866 -0.651103 -1.369327 4.652311 0.269072 -3.756568 -1.691327.

### 8049-1: hose-lq6-segment-12-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 3.991966 5.38869 36.028072 2.880095 -0.976998 0.409526 -0.645333 -1.327844 2.755174 -0.537214 -3.642766 -1.114139 4-4cyli.dat
```

is read with its part at 16.743782 5.38869 36.028072, turned to 2.970071 0.024084 0.42232 -0.390662 -1.369327 2.791386 0.161444 -3.756568 -1.014796.

### 8049-1: hose-lq6-segment-13-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 4.845112 6.548716 38.656955 4.744566 -1.117064 0.733361 -1.248378 -1.521685 4.452045 -0.964698 -3.524781 -2.154409 4-4cyli.dat
```

is read with its part at 16.847013 6.548716 38.656955, turned to 4.939039 -0.121496 0.76342 -0.76073 -1.584057 4.52742 0.164874 -3.669256 -1.979813.

### 8049-1: hose-lq6-segment-13-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 4.845112 6.548716 38.656955 2.84674 -1.117064 0.440017 -0.749027 -1.521685 2.671227 -0.578819 -3.524781 -1.292645 4-4cyli.dat
```

is read with its part at 16.847013 6.548716 38.656955, turned to 2.963424 -0.121496 0.458052 -0.456438 -1.584057 2.716452 0.098924 -3.669256 -1.187887.

### 8049-1: hose-lq6-segment-14-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 5.810892 7.865119 41.170838 4.679551 -1.265781 0.772263 -1.436463 -1.728694 4.273589 -1.019006 -3.375923 -2.477913 4-4cyli.dat
```

is read with its part at 17.06285 7.865119 41.170838, turned to 4.921237 -0.279137 0.812148 -0.881626 -1.817976 4.365153 0.064522 -3.55028 -2.299099.

### 8049-1: hose-lq6-segment-14-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 5.810892 7.865119 41.170838 2.807731 -1.265781 0.463358 -0.861878 -1.728694 2.564153 -0.611403 -3.375923 -1.486748 4-4cyli.dat
```

is read with its part at 17.06285 7.865119 41.170838, turned to 2.952742 -0.279137 0.487289 -0.528976 -1.817976 2.619092 0.038714 -3.55028 -1.37946.

### 8049-1: hose-lq6-segment-15-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 6.895319 9.34752 43.540093 4.604721 -1.423348 0.792814 -1.639047 -1.949826 4.045802 -1.053597 -3.187428 -2.828946 4-4cyli.dat
```

is read with its part at 17.397266 9.34752 43.540093, turned to 4.896224 -0.449774 0.843003 -1.012959 -2.07326 4.153598 -0.030115 -3.389209 -2.652729.

### 8049-1: hose-lq6-segment-15-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 6.895319 9.34752 43.540093 2.762833 -1.423348 0.475689 -0.983428 -1.949826 2.427481 -0.632158 -3.187428 -1.697368 4-4cyli.dat
```

is read with its part at 17.397266 9.34752 43.540093, turned to 2.937734 -0.449774 0.505803 -0.607775 -2.07326 2.492159 -0.018069 -3.389209 -1.591638.

### 8049-1: hose-lq6-segment-16-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 8.101696 11.001676 45.730407 4.52332 -1.582046 0.791056 -1.847857 -2.173904 3.767688 -1.060661 -2.959512 -3.190417 4-4cyli.dat
```

is read with its part at 17.853541 11.001676 45.730407, turned to 4.864594 -0.625581 0.850739 -1.150381 -2.33792 3.889665 -0.11113 -3.1828 -3.024359.

### 8049-1: hose-lq6-segment-16-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 8.101696 11.001676 45.730407 2.713992 -1.582046 0.474633 -1.108714 -2.173904 2.260613 -0.636397 -2.959512 -1.91425 4-4cyli.dat
```

is read with its part at 17.853541 11.001676 45.730407, turned to 2.918757 -0.625581 0.510443 -0.690228 -2.33792 2.333799 -0.066678 -3.1828 -1.814615.

### 8049-1: hose-lq6-segment-17-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 9.420337 12.816357 47.72104 4.44043 -1.733157 0.765116 -2.052079 -2.390102 3.44326 -1.035157 -2.696483 -3.543805 4-4cyli.dat
```

is read with its part at 18.421852 12.816357 47.72104, turned to 4.828546 -0.796856 0.831991 -1.286726 -2.599009 3.575135 -0.171695 -2.932169 -3.395025.

### 8049-1: hose-lq6-segment-17-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 9.420337 12.816357 47.72104 2.664258 -1.733157 0.45907 -1.231247 -2.390102 2.065956 -0.621094 -2.696483 -2.126283 4-4cyli.dat
```

is read with its part at 18.421852 12.816357 47.72104, turned to 2.897127 -0.796856 0.499195 -0.772035 -2.599009 2.145081 -0.103017 -2.932169 -2.037015.

### 8049-1: hose-lq6-segment-18-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 10.844108 14.784092 49.479879 4.358802 -1.874914 0.709835 -2.246085 -2.596444 3.068093 -0.977725 -2.39387 -3.883676 4-4cyli.dat
```

is read with its part at 19.095372 14.784092 49.479879, turned to 4.790291 -0.961137 0.780104 -1.416911 -2.853473 3.203125 -0.213243 -2.630845 -3.759179.

### 8049-1: hose-lq6-segment-18-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 10.844108 14.784092 49.479879 2.615281 -1.874914 0.425901 -1.347651 -2.596444 1.840856 -0.586635 -2.39387 -2.330205 4-4cyli.dat
```

is read with its part at 19.095372 14.784092 49.479879, turned to 2.874174 -0.961137 0.468062 -0.850147 -2.853473 1.921875 -0.127946 -2.630845 -2.255507.

### 8049-1: hose-lq6-segment-19-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 12.361303 16.891173 50.983026 4.284341 -1.999322 0.627496 -2.418755 -2.781697 2.655137 -0.891092 -2.062114 -4.190047 4-4cyli.dat
```

is read with its part at 19.861962 16.891173 50.983026, turned to 4.753361 -1.10833 0.69619 -1.533144 -3.086218 2.784846 -0.234575 -2.28786 -4.093892.

### 8049-1: hose-lq6-segment-19-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 12.361303 16.891173 50.983026 2.570605 -1.999322 0.376498 -1.451253 -2.781697 1.593082 -0.534655 -2.062114 -2.514028 4-4cyli.dat
```

is read with its part at 19.861962 16.891173 50.983026, turned to 2.852017 -1.10833 0.417714 -0.919886 -3.086218 1.670907 -0.140745 -2.28786 -2.456335.

### 8049-1: hose-lq6-segment-20-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 13.949708 19.109844 52.228395 4.223293 -2.098226 0.528589 -2.559372 -2.934803 2.231842 -0.783209 -1.723896 -4.442913 4-4cyli.dat
```

is read with its part at 20.699955 19.109844 52.228395, turned to 4.721737 -1.227448 0.590975 -1.627737 -3.281176 2.348446 -0.235969 -1.927355 -4.37442.

### 8049-1: hose-lq6-segment-20-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 13.949708 19.109844 52.228395 2.533976 -2.098226 0.317154 -1.535623 -2.934803 1.339105 -0.469925 -1.723896 -2.665748 4-4cyli.dat
```

is read with its part at 20.699955 19.109844 52.228395, turned to 2.833042 -1.227448 0.354585 -0.976642 -3.281176 1.409067 -0.141581 -1.927355 -2.624652.

### 8049-1: hose-lq6-segment-21-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 15.588542 21.4139 53.228786 4.178127 -2.17011 0.423174 -2.664717 -3.053768 1.821193 -0.665239 -1.397341 -4.63726 4-4cyli.dat
```

is read with its part at 21.588429 21.4139 53.228786, turned to 4.697726 -1.315231 0.475801 -1.69758 -3.43354 1.919148 -0.222697 -1.571117 -4.592438.

### 8049-1: hose-lq6-segment-21-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 15.588542 21.4139 53.228786 2.506876 -2.17011 0.253904 -1.59883 -3.053768 1.092716 -0.399144 -1.397341 -2.782356 4-4cyli.dat
```

is read with its part at 21.588429 21.4139 53.228786, turned to 2.818636 -1.315231 0.28548 -1.018548 -3.43354 1.151489 -0.133619 -1.571117 -2.755463.

### 8049-1: hose-lq6-segment-22-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 17.259423 23.781488 53.998295 4.148016 -2.218495 0.312626 -2.737986 -3.145282 1.426109 -0.545344 -1.083013 -4.7821 4-4cyli.dat
```

is read with its part at 22.509191 23.781488 53.998295, turned to 4.681824 -1.374906 0.352858 -1.743379 -3.550048 1.50107 -0.202872 -1.222386 -4.756289.

### 8049-1: hose-lq6-segment-22-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 17.259423 23.781488 53.998295 2.488809 -2.218495 0.187576 -1.642792 -3.145282 0.855666 -0.327206 -1.083013 -2.86926 4-4cyli.dat
```

is read with its part at 22.509191 23.781488 53.998295, turned to 2.809094 -1.374906 0.211715 -1.046028 -3.550048 0.900643 -0.121723 -1.222386 -2.853773.

### 8049-1: hose-lq6-segment-23-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 18.94859 26.197725 54.544963 4.131726 -2.245908 0.20307 -2.78268 -3.212584 1.057323 -0.430737 -0.789074 -4.882707 4-4cyli.dat
```

is read with its part at 23.448202 26.197725 54.544963, turned to 4.673662 -1.408929 0.229706 -1.767481 -3.633961 1.107219 -0.181384 -0.892572 -4.870452.

### 8049-1: hose-lq6-segment-23-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 18.94859 26.197725 54.544963 2.479036 -2.245908 0.121842 -1.669608 -3.212584 0.634394 -0.258442 -0.789074 -2.929624 4-4cyli.dat
```

is read with its part at 23.448202 26.197725 54.544963, turned to 2.804197 -1.408929 0.137823 -1.060489 -3.633961 0.664332 -0.10883 -0.892572 -2.922271.

### 8049-1: hose-lq6-segment-24-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 20.641248 28.646532 54.902417 4.128453 -2.254083 0.103654 -2.80152 -3.259831 0.731122 -0.327657 -0.529199 -4.945171 4-4cyli.dat
```

is read with its part at 24.390738 28.646532 54.902417, turned to 4.673019 -1.419105 0.117327 -1.771205 -3.689821 0.75699 -0.160396 -0.599003 -4.940972.

### 8049-1: hose-lq6-segment-24-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 20.641248 28.646532 54.902417 2.477072 -2.254083 0.062193 -1.680912 -3.259831 0.438673 -0.196594 -0.529199 -2.967103 4-4cyli.dat
```

is read with its part at 24.390738 28.646532 54.902417, turned to 2.803811 -1.419105 0.070397 -1.062723 -3.689821 0.454194 -0.096238 -0.599003 -2.964583.

### 8049-1: hose-lq6-segment-25-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 22.325504 31.119079 55.09371 4.136674 -2.245921 0.015293 -2.798444 -3.294248 0.446122 -0.237988 -0.302003 -4.980034 4-4cyli.dat
```

is read with its part at 25.324986 31.119079 55.09371, turned to 4.679263 -1.408945 0.017299 -1.75619 -3.72634 0.449975 -0.142439 -0.341615 -4.979681.

### 8049-1: hose-lq6-segment-25-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 22.325504 31.119079 55.09371 2.482004 -2.245921 0.009176 -1.679067 -3.294248 0.267673 -0.142793 -0.302003 -2.98802 4-4cyli.dat
```

is read with its part at 25.324986 31.119079 55.09371, turned to 2.807558 -1.408945 0.01038 -1.053715 -3.72634 0.269985 -0.085463 -0.341615 -2.987808.

### 8049-1: hose-lq6-segment-26-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 23.990792 33.611229 55.148274 4.15594 -2.222659 -0.054896 -2.775146 -3.321692 0.212036 -0.163472 -0.116573 -4.9952 4-4cyli.dat
```

is read with its part at 26.240259 33.611229 55.148274, turned to 4.692325 -1.380064 -0.061981 -1.722228 -3.750405 0.198128 -0.12652 -0.131618 -4.995688.

### 8049-1: hose-lq6-segment-26-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 23.990792 33.611229 55.148274 2.493564 -2.222659 -0.032937 -1.665088 -3.321692 0.127222 -0.098083 -0.116573 -2.99712 4-4cyli.dat
```

is read with its part at 26.240259 33.611229 55.148274, turned to 2.815395 -1.380064 -0.037188 -1.033337 -3.750405 0.118877 -0.075912 -0.131618 -2.997413.

### 8049-1: hose-lq6-segment-27-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 25.625061 36.123542 55.109817 4.187873 -2.183036 -0.09773 -2.72961 -3.349862 0.041715 -0.104653 0.014725 -4.998871 4-4cyli.dat
```

is read with its part at 27.124635 36.123542 55.109817, turned to 4.713506 -1.331126 -0.109996 -1.664605 -3.770314 0.016862 -0.109334 0.016573 -4.998762.

### 8049-1: hose-lq6-segment-27-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 25.625061 36.123542 55.109817 2.512724 -2.183036 -0.058638 -1.637766 -3.349862 0.025029 -0.062792 0.014725 -2.999323 4-4cyli.dat
```

is read with its part at 27.124635 36.123542 55.109817, turned to 2.828104 -1.331126 -0.065998 -0.998763 -3.770314 0.010117 -0.065601 0.016573 -2.999257.

### 8049-1: hose-lq6-segment-28-outside

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 27.21084 38.665527 55.032125 4.239113 -2.118826 -0.098397 -2.650711 -3.390126 -0.043401 -0.060428 0.071141 -4.998843 4-4cyli.dat
```

is read with its part at 27.960589 38.665527 55.032125, turned to 4.747079 -1.252499 -0.110188 -1.567907 -3.796359 -0.068535 -0.08315 0.079666 -4.998316.

### 8049-1: hose-lq6-segment-28-bore

Signed off by orchestrator (decision 424), 2026-12-04.

Re-placed with the cap hose-lq6-valve-end-cap moves: see that entry.

In `8049 - pneumaticHoseLQ-6.ldr`, the line

```
1 16 27.21084 38.665527 55.032125 2.543468 -2.118826 -0.059038 -1.590427 -3.390126 -0.026041 -0.036257 0.071141 -2.999306 4-4cyli.dat
```

is read with its part at 27.960589 38.665527 55.032125, turned to 2.848247 -1.252499 -0.066112 -0.940744 -3.796359 -0.041121 -0.04989 0.079666 -2.99899.

### 8094-1: chute-pillars-upright

Signed off by orchestrator (decision 424), 2026-12-26.

The pillars stand upright in step 6 (scan 035 of https://lego.brickinstructions.com/en/lego_instructions/set/8094); the file has them 1.5 degrees off. Upright, their top pins, 280 LDU above their foot pins, stand 184.4 LDU from the uprights' axle, which is the distance between the same two holes of the chute (180 along it and 40 across). See chute-onto-the-uprights-axle, which goes with this.

In `8094 - Base.ldr`, the line

```
1 0 420 -22 0 -0.0261769 0.999657 0 -0.999657 -0.0261769 0 0 0 1 8094 - Chute pillar.ldr
```

is read with its part at 420 -22 0, turned to 0 1 0 -1 0 0 0 0 1.

### 8094-1: chute-onto-the-uprights-axle

Signed off by orchestrator (decision 424), 2026-12-26.

Step 6 (scan 035 of https://lego.brickinstructions.com/en/lego_instructions/set/8094): the axle 8, with a bush at each end, goes through the top holes of the two uprights, the low ends of the two grey links and the holes of the chute's two bricks 2 long; the pins at the pillars' tops hold the chute further up. In the file the holes of the links and the bricks stand 11.1 LDU off that axle (at 283.1 -171.3 in the base's frame, the axle at 280 -182), so the chute and the pillars hang on the pins alone and tip. With the chute turned to 8 in 17 (28.07 degrees, 32.5 in the file) and the pillars upright, the axle and the pins both go through their holes exactly.

In `8094 - Base.ldr`, the line

```
1 0 300 -182 0 0.843391 0.5373 0 -0.5373 0.843391 0 0 0 1 8094 - Chute slope.ldr
```

is read with its part at 297.647059 -191.411765 0, turned to 0.8823529 0.4705882 0 -0.4705882 0.8823529 0 0 0 1.

### 8110-1: crane-shaft-universal-joint-whole

Signed off by Erik, 2026-11-19.

Book 2, step 65 (page 3, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6013912.pdf#page=3) puts an axle 8 into a whole universal joint, both ends and the cross, and the joint onto the gearbox's output at the back, the shaft that runs to the crane base and slews the crane (function 8; the crane base is book 4, pages 43 to 48). The main model's line 349 has one end only, 62520 p706, its fork centre at 100 -60 -270, on the output axle's line (the axle 8 with stop p365, along z at x 100), and its axle hole along the shaft, holding the axle 8 p707. There is no cross and no second end, so the shaft (body 162) is joined to nothing at the gearbox, and turning the output leaves it still: function 8 is not driven at p767 94925. The file's five other universal joints each have their two ends and the cross at one point (lines 27 to 29, 40 to 42, 328 to 330, and two in submodels): 11 ends and 5 crosses in all. Added at that point: the cross 62519, and a second end 62520 reaching back along the output axle, its fork turned a quarter turn from p706's, as the file's other joints have them, in p706's colour.

Added to the main model:

```
1 71 100 -60 -270 1 0 0 0 1 0 0 0 1 62519.dat
1 71 100 -60 -270 1 0 0 0 1 0 0 0 1 62520.dat
```

### 8110-1: crane-shaft-ball-in-its-cup

Signed off by Erik, 2026-11-19.

With crane-shaft-universal-joint-whole: the shaft's far end is the ball driver p756 32494 in the cup p754 92906, which turns the crane base's input (the joiner p755 and the 16 tooth gear p767), put on in book 2, step 77 (page 24, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6013912.pdf#page=24). The ball's middle is the driver's origin and the socket's is the cup's, and the file has the ball 6.2 LDU short of the socket, along the shaft, so the two are not joined and the crane base is not driven (function 8, not driven at p767 94925). The file's two other balls in such cups sit at the cup's middle (axleFront.ldr lines 11002 and 11003; line 14687, 0.6 LDU off). Moved to the cup's middle, with its turn as drawn (0.2 degrees off the line from the universal joint's middle), the axle 8 p707 is 16 LDU in the driver's hole, against 10 as drawn.

In the main model (p756 32494), the line

```
1 71 21.854 -60 -454.101 0 0.921 0.391 -1 0 0 0 -0.391 0.921 32494.dat
```

is read with its part at 20 -60 -460.

### 8110-1: front-drive-shaft-joint-tilt-half

Signed off by orchestrator (decision 424), 2026-12-15.

Book 1, step 63 (page 84, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4646565.pdf#page=84) pushes the front axle's drive shaft, its axle joiner first, onto the axle 3 that sticks out of the universal joint put on the front of the gearbox in step 5 (page 9, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4646565.pdf#page=9). The main model places the front axle (line 454, 8110 - axleFront.ldr) at the joint's middle, 20 40 40, turned 0.087 about x (rows 1 0 0, 0 0.996 0.087, 0 -0.087 0.996), so its drive shaft leans down to the joint; but the joint's front end, line 27 (p14 62520), and the axle 3 in it, line 30 (p17 4519), stay straight along z. The joiner p960 59443 at the shaft's end is then 6 LDU off the axle's line and 5 degrees across it, no joint is made, and the joint's front end with its axle (body 10) hangs on the joint alone: a push of the truck swings it into the frame's beams (p17 against p1001 and p983, the locomotion gate: 23.8 LDU each way), and the front differential is not linked to the drive (function 3: both differentials linked, permanent four-wheel drive). The file's other drive-shaft joint, lines 40 to 43 at 20 40 -160, turns its far end and its axle 3 by the same 0.087. Turned as the front axle is, about the joint's middle: this end keeps its place.

In the main model (p14 62520), the line

```
1 71 20 40 40 0 1 0 -1 0 0 0 0 1 62520.dat
```

is read with its part at undefined, turned to 0 1 0 -0.996 0 0.087 0.087 0 0.996.

### 8110-1: front-drive-shaft-joint-tilt-axle

Signed off by orchestrator (decision 424), 2026-12-15.

With front-drive-shaft-joint-tilt-half: the axle 3 in the joint's front end, turned with it about the joint's middle (20 40 40) as the front axle is (line 454). Its far end comes to 20 46.1 109.7, the middle of the joiner p960 59443 on the front axle's drive shaft (Book 1, step 63, page 84, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4646565.pdf#page=84), whose other half holds the axle 5 p959; as drawn it is 6 LDU below the joiner's line. The place is the line's own 20 40 80 turned so: 20 43.486 79.848, as line 43 places the rear shaft's axle 3 at 20 43.486 -199.848.

In the main model (p17 4519), the line

```
1 71 20 40 80 0 0 -1 0 1 0 1 0 0 4519.dat
```

is read with its part at 20 43.486 79.848, turned to 0 0 -1 0.087 0.996 0 0.996 -0.087 0.

### 8110-1: front-steering-rack-left-leg

Signed off by orchestrator (decision 424), 2026-12-16.

Book 2, step 21 of the front axle (page 50, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6013912.pdf#page=50) puts the steering rack 87761 on the axle with a red axle 2 in each of its two perpendicular connectors 42003, and two tan axles 3 with stud 6587, one hanging from each connector's pin hole down into a steering arm's long pin 32054, so the rack hangs on both hub arms. The model (8110 - axleFront.ldr, placed by the main model's line 454 at 20 40 40, turned 0.087 about x) places only the right one, its line 11000 (1 28 -80 -20 200 0 -1 0 -1 0 0 0 0 -1 6587.dat, p1085, world -60 37.48 240.94, into the right arm's pin p1055 at -60). The left one, the mirror at world x 100, goes from the left connector p1083 (at 80, its pin hole at 100) into the left arm's pin p1057 (at 100 77.3 237.5). With only the right leg the rack could swing about it, so the reading guided it along a slide on the axle frame (racks.ts), which held it straight across the truck while the right arm's pin, 35 LDU in front of its kingpin, must move 35(1 - cos θ) LDU along it: the steering (function 1) stopped at 0.400 of its control's turn on the ground, the hubs at 0.148. Hung on both legs the rack needs no guide: in Node the control turns 1.0 (the probe's 20 steps), both hubs to 0.383, on the ground and lifted.

Added to the main model:

```
1 28 100 37.48 240.94 0 -1 0 -0.996 0 -0.087 0.087 0 -0.996 6587.dat
```

### 8110-1: front-left-steering-universal-joint

Signed off by orchestrator (decision 424), 2026-12-15.

The front axle (8110 - axleFront.ldr, placed by the main model's line 454 at 20 40 40, turned 0.087 about x) has a universal joint on its right steering pivot only: its lines 10867 to 10869 place two ends 62520 and a centre 62519 at 80 0 240, between the right side gear's axle 3 (line 10847, at 40 0 240) and the right portal input, the axle 3 with stud (line 10931, at 120 0 240), on the right knuckle's pivot (world x 100). At -80 0 240, on the left knuckle's pivot (world x -60), between the left side gear's axle 3 (line 10846) and the left portal input (line 10898, at -120 0 240), there is nothing: the two axles end 20 LDU apart. So the left front wheel drives nothing, and with the left side gear free, nor does the right: function 3 turned lifted, each wheel with the other three held, left the front housing p969 still. The parts list has 7 universal joints, element 4525904 (book 5, page 38, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4660503.pdf#page=38); the file has 5 whole and a lone end, 6 with the crane shaft's erratum, 7 with this one. Book 1 draws no universal joint going onto the front axle on either side (pages 73 to 79): the differential's side shafts are two black axles 4 (step 3, page 73, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4646565.pdf#page=73), and each hub gets an axle 3 with a smooth joiner and a 16 tooth gear (hub step 3, built twice, page 77, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4646565.pdf#page=77), fixed to the axle in step 12 (page 79, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4646565.pdf#page=79), where the file has grey axles 3 as side shafts and an axle 3 with stud in each hub. So the file's front axle is not built as the booklet draws it on either side, and its right joint is the file author's own. The joint is added as the mirror of the file's right side, so that the left wheel is joined to the differential as the right is; the part is the file's own, not read from the booklet. The three lines are the right joint's, turned half round about the vertical (the left knuckle mirrors the right) and placed through line 454: world -60 60.88 279.04. With them, function 3 so worked works: each wheel turns 1.5 radians both ways, the front housing at 0.5 for each, and drives the engine (the check's --one with --proposed, 2026-12-15).

Added to the main model:

```
1 71 -60 60.88 279.04 0 0 1 -0.087 0.996 0 -0.996 -0.087 0 62520.dat
1 71 -60 60.88 279.04 0 0 -1 -0.996 0.087 0 0.087 0.996 0 62520.dat
1 71 -60 60.88 279.04 0 0 1 -0.087 0.996 0 -0.996 -0.087 0 62519.dat
```

### 8110-1: winch-rope-through-the-hook

Signed off by orchestrator (decision 424), 2026-12-24.

The winch's rope ends at nothing in the file. Its path runs from the reel p4030 32012 through the top hole of the block p4005 42003 and down to a knot at y -5, and its last point turns back up to y -19, the knot's loose end. The hook p4038 30395 stands below it, its ball from y 0 to 16, 5 LDU under the knot, so it is on nothing and the reading has it loose. Step 16 of the winch (omr/instructions/8110-1-4.pdf, page 34, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4660503.pdf#page=34) ties the hook to the string: the string goes through the ball, with the knot above it. Step 11 (page 33) winds the string on the reel. The path's last point is moved into the ball, to 10 5 612, straight below the knot, and faces down. Nothing else of the rope changes.

In `8110 - ropeLQ-1.ldr`, the line

```
0 !LDCAD PATH_POINT [type=bezier] [posOri=-0.425376 61.128068 2 1 0 0 0 1 0 0 0 1] [prevCPDist=2] [nextCPDist=25] [cirR=20] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]
```

is read with its part at -0.425376 85.128068 5, turned to -1 0 0 0 -1 0 0 0 1.

### 8258-1: front-drive-gear-4-high

Signed off by Erik, 2026-11-14.

The front outriggers' drive gear p586 4019, on its axle pin p587 3749 (submodel m-1k'ka), is drawn 4 LDU off its hole's axis in the beam p583, so it is loose and nothing drives the front outriggers' pinion. Book 2 page 42 step 78.21 shows the gear meshing the next one (8258-1-5.pdf; docs/audits/function-lists-batch-2.md, "Model file checks the orchestrator asked for"). Confidence high (the audit). Moved 4 LDU, y -24 to -20.

In `8258 - m-1k'k.ldr`, the line

```
1 71 20 -24 0 1 0 0 0 1 0 0 0 1 8258 - m-1k'ka.ldr
```

is read with its part at 20 -20 0.

### 8258-1: boom-actuator-u-joint-on-the-turntable-axle

Signed off by Erik, 2026-11-17.

The lower boom's linear actuator (p2096 62271c01, submodel m-1g'''') takes its drive from the turntable's upright axle 10 (p244 3737) through a universal joint at its foot. Book 2 page 82 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4561899.pdf#page=82) builds the actuator with the joint on an axle 3; page 83, step 156 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4561899.pdf#page=83), sets it upright and drops the joint's free end straight onto the axle that stands up from the turntable. The boom tilts the actuator later, and the joint bends, its free end staying on that axle. The file draws the joint straight in its submodel, both ends on the actuator's line, and places the submodel tilted 25° with the actuator, so the free end p2103 points 25° off p244, whose tip stops 10 LDU from the joint's centre, where the end's axle hole begins. Nothing is in the end's hole, and the actuator isn't driven (function 3). Turned 25.0° on the cross's arm it pins on, the end lines up with p244; the cross and the actuator's side don't move.

In `8258 - m-1g''''.ldr` (p2103 62520), the line

```
1 71 0 0 -50 -1 0 0 0 1 0 0 0 -1 62520.dat
```

is read with its part at 0 0 -50, turned to -1 0 0 0 0.906106 0.42305 0 0.42305 -0.906106.

### 8273-1: slew-gear-train

Signed off by orchestrator (decision 424), 2026-12-08.

The slew's drive from the rear knob to the turntable is missing. Book 1 step 30's sub-build, page 33 (step 6; https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4515182.pdf#page=33), takes 2 axles 3, a 12 tooth double bevel, an 8 tooth gear and a black connector 32184: an axle 3 through the connector's end (sub-step 1), an axle 3 with the double bevel at its bottom pushed up through the connector's middle pin hole (sub-step 2), the 8 tooth gear on its top (sub-step 3); step 7 puts the second 9 hole beam on, so the connector sits between the frame's two beams; step 32, page 36 (…#page=36), shows the 8 tooth gear at the 56 tooth turntable's rim. The file has none of the five parts: the rear knob's 12 tooth double bevel p136 and the turntable top p212 mesh nothing, and the superstructure slews freely. The parts list (book 2, pages 47 and 48, …4515474.pdf#page=48) counts 9 12 tooth double bevels (4211634), 6 8 tooth gears (4211432) and 29 axles 3 (4211815), and, by my reading of its picture, 14 of the black connector 4121667; the file places 8, 5, 27, and 13 black 32184. Each added part and what holds it, as read with the entry proposed: the connector p4018 (32184) lies between the frame's 9 hole beams p194 and p201 (x 20 and -20, z 211 to 389), its long side along z, its end axle holes at z 340 and 380 and its middle pin hole at z 360; the added horizontal axle 3 p4019 runs along x at (0, -120, 340) through the connector's end axle hole (axle in axle hole, rigid) and the two beams' holes at z 340 (axle in round hole); the file's own axle 7 p206 runs through the connector's other end axle hole at z 380 (rigid) and the beams' end holes. Two parallel axles through the connector and the two beams hold it: the connector, p4019, p206 and the beams read as one body, the frame (body 22), and turn as nothing against it. The upright axle 3 p4020 at x 0, z 360, y -90 to -150, turns in the connector's pin hole (axle in pin hole, revolute), 80 LDU from the turntable's axis at z 280. The double bevel p4021 at y -100 is fixed on it (rigid) and meshes p136 (bevel), as the front knob's p199 meshes p130; the 8 tooth gear p4022 at y -140, the teeth's height, is fixed on it (rigid) and meshes the turntable top p212 (spur, pitch radii 10 and 70, the 80). Their shrunk meshes (the collision test's) pass through nothing but the parts they are fixed to and the gears they mesh. With it, by name (check-functions --one, --proposed): fn4 partly, not-driven → works; fn5 partly, stay-forced (the front knob still carries the superstructure round, now by turning the free rear knob back through the slew drive, as the real one would if the rear knob weren't held; the arm's friction pins p473 and p474 still close its linkage). Direct probe: the rear knob turned 9.42 rad slews the superstructure 1.346 rad, its 7:1, the frame still; the front knob with p473 and p474 free turns the crown 0.389 rad against the superstructure (the worm's 24:1 gives 0.393) and the arm 0.44 rad, the superstructure 0.096. An earlier form of this entry (signed and then withdrawn, decision 684) hung the connector on p206 alone: p206 turns in round holes, so the new axle's assembly swung about it (1.5 rad when the rear knob turned) and the slew fell short; the axle 3 through the connector's other end, the parts list's second missing axle 3, is what fixes it.

Added to the main model:

```
1 0 0 -120 360 1 0 0 0 0 -1 0 1 0 32184.dat
1 71 0 -120 340 1 0 0 0 1 0 0 0 1 4519.dat
1 71 0 -120 360 0 -1 0 1 0 0 0 0 1 4519.dat
1 71 0 -100 360 -1 0 0 0 0 -1 0 -1 0 32270.dat
1 71 0 -140 360 -1 0 0 0 0 -1 0 -1 0 3647.dat
```

### 8274-1: auger-arm-half-beams-one-hole-p394

Signed off by orchestrator (decision 424), 2026-12-26.

Booklet 1, second file, step 21, page 42 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4518937.pdf#page=42), sub-steps 3 and 4: on the unloading auger's arm, the black pin at the bend goes through the third hole of the two half beams, and the blue pin in their fourth hole sits one hole past the bend, with one empty hole between it and the ball. In the file the black pin is in their second hole and the blue pin two holes past the bend, so the half beams (p395, p396) and their two axle pins (p394, p397) lie one hole, 20 LDU, too far along. The arm then runs through the frame's p701, p703 and p704 from the auger's drawn place until it has swung 35 degrees. Moved one hole back along the half beams, as here, the linkage meets nothing in the frame while the worm's shaft (p302) swings the auger from its drawn place, straight out, to 85 degrees, besides faces that touch and its own pins; at 87 degrees the auger lies against the body, folded, as page 30 of the third file shows it (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4520317.pdf#page=30). The linkage was looked at about every 1.5 degrees of the auger over that travel. In the function check the red knob p329 on the worm's shaft turns 1.5 rad one way and 0.6 rad the other with these entries, and 0.09 rad without them, where p397 meets p701.

In `8274 - m-1u.ldr` (p394 43093), the line

```
1 19 45.995 10 -21.081 0 -0.107799 0.994173 -1 0 0 0 -0.994173 -0.107799 43093.dat
```

is read with its part at 48.150977 10 -1.197545.

### 8274-1: auger-arm-half-beams-one-hole-p395

Signed off by orchestrator (decision 424), 2026-12-26.

Moved one hole back with p394: see that entry.

In `8274 - m-1u.ldr` (p395 32449), the line

```
1 72 42.761 5 -50.906 -0.994173 0 -0.107799 0 1 0 0.107799 0 -0.994173 32449.dat
```

is read with its part at 44.916977 5 -31.022545.

### 8274-1: auger-arm-half-beams-one-hole-p396

Signed off by orchestrator (decision 424), 2026-12-26.

Moved one hole back with p394: see that entry.

In `8274 - m-1u.ldr` (p396 32449), the line

```
1 72 42.761 -5 -50.906 -0.994173 0 -0.107799 0 1 0 0.107799 0 -0.994173 32449.dat
```

is read with its part at 44.916977 -5 -31.022545.

### 8274-1: auger-arm-half-beams-one-hole-p397

Signed off by orchestrator (decision 424), 2026-12-26.

Moved one hole back with p394: see that entry.

In `8274 - m-1u.ldr` (p397 43093), the line

```
1 1 39.527 -10 -80.732 0 0.107799 0.994173 1 0 0 0 0.994173 -0.107799 43093.dat
```

is read with its part at 41.682977 -10 -60.848545.

### 8274-1: auger-arm-coupler-p393

Signed off by orchestrator (decision 424), 2026-12-26.

The coupler between the crank and the arm, turned to reach both: its ends stand on the crank's pin p317 and on the arm's pin p394, 80 LDU apart as in the file. See p394's entry.

In `8274 - m-1u.ldr` (p393 32316), the line

```
1 27 82.022 20 -38.461 -0.434491 0 0.900676 0 1 0 -0.900676 0 -0.434491 32316.dat
```

is read with its part at 79.064816 20 -26.561366, turned to -0.634578 0 0.772859 0 1 0 -0.772859 0 -0.634578.

### 8274-1: auger-crank-turned-p307

Signed off by orchestrator (decision 424), 2026-12-26.

The crank, turned 8.525 degrees about its own axle so that the coupler reaches the arm's moved pin: the auger, its link and the arm's pivot stay where the file has them, and with the crank as drawn the coupler would end 8.7 LDU short of the arm's pin. Its 24 tooth gear stands on a whole tooth this way, 30.0 degrees from the frame, where the file has it at 21.5. See p394's entry.

In `8274 - m-1mh.ldr` (p307 3705), the line

```
1 71 0 -20 10 -0.366 -0.931 0 0.931 -0.366 0 0 0 1 8274 - m-1mhb.ldr
```

is read with its part at 0 -20 10, turned to -0.499965 -0.86646 0 0.86646 -0.499965 0 0 0 1.

### 8274-1: auger-crank-turned-p316

Signed off by orchestrator (decision 424), 2026-12-26.

The crank, turned 8.525 degrees about its own axle so that the coupler reaches the arm's moved pin: the auger, its link and the arm's pivot stay where the file has them, and with the crank as drawn the coupler would end 8.7 LDU short of the arm's pin. Its 24 tooth gear stands on a whole tooth this way, 30.0 degrees from the frame, where the file has it at 21.5. See p394's entry.

In `8274 - m-1mh.ldr` (p316 32140), the line

```
1 72 0 -20 -20 -0.365841 0 -0.930677 0.930677 0 -0.365841 0 -1 0 32140.dat
```

is read with its part at 0 -20 -20, turned to -0.49976 0 -0.866164 0.866164 0 -0.49976 0 -1 0.

### 8274-1: auger-crank-turned-p317

Signed off by orchestrator (decision 424), 2026-12-26.

The crank, turned 8.525 degrees about its own axle so that the coupler reaches the arm's moved pin: the auger, its link and the arm's pivot stay where the file has them, and with the crank as drawn the coupler would end 8.7 LDU short of the arm's pin. Its 24 tooth gear stands on a whole tooth this way, 30.0 degrees from the frame, where the file has it at 21.5. See p394's entry.

In `8274 - m-1mh.ldr` (p317 3673), the line

```
1 71 -55.841 -41.95 -30 0 -0.365841 -0.930677 0 0.930677 -0.365841 1 0 0 3673.dat
```

is read with its part at -51.970265 -49.985186 -30, turned to 0 -0.49976 -0.866164 0 0.866164 -0.49976 1 0 0.

### 8274-1: auger-crank-turned-p318

Signed off by orchestrator (decision 424), 2026-12-26.

The crank, turned 8.525 degrees about its own axle so that the coupler reaches the arm's moved pin: the auger, its link and the arm's pivot stay where the file has them, and with the crank as drawn the coupler would end 8.7 LDU short of the arm's pin. Its 24 tooth gear stands on a whole tooth this way, 30.0 degrees from the frame, where the file has it at 21.5. See p394's entry.

In `8274 - m-1mh.ldr` (p318 43093), the line

```
1 1 -63.157 -23.337 -30 0 0.930677 0.365841 0 0.365841 -0.930677 -1 0 0 43093.dat
```

is read with its part at -61.964568 -32.662325 -30, turned to 0 0.866164 0.49976 0 0.49976 -0.866164 -1 0 0.

### 8274-1: auger-crank-turned-p321

Signed off by orchestrator (decision 424), 2026-12-26.

The crank, turned 8.525 degrees about its own axle so that the coupler reaches the arm's moved pin: the auger, its link and the arm's pivot stay where the file has them, and with the crank as drawn the coupler would end 8.7 LDU short of the arm's pin. Its 24 tooth gear stands on a whole tooth this way, 30.0 degrees from the frame, where the file has it at 21.5. See p394's entry.

In `8274 - m-1mh.ldr` (p321 3713), the line

```
1 71 -63.157 -23.337 -40 0.365841 0.930677 0 -0.930677 0.365841 0 0 0 1 3713.dat
```

is read with its part at -61.964568 -32.662325 -40, turned to 0.49976 0.866164 0 -0.866164 0.49976 0 0 0 1.

### 8274-1: header-wheel-tyre-one-side-turned

Signed off by orchestrator (decision 424), 2026-12-26.

Book 3, step 23 (page 44, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4520317.pdf#page=44), pictures 3 and 4: the two small tyres at the cutter's outer end go over the half bushes at the ends of an axle 4, as wheels. In the file each tyre stands at its half bush but a quarter turn round, crosswise to the axle: the tyre's own axis is its z, as the half bush's is, and the file lays it along x. Turned as the half bush is, it stands round it.

In `8274 - m-1d''n.ldr` (p1084 59895), the line

```
1 256 0 0 -35 0 0 1 0 1 0 -1 0 0 59895.dat
```

is read with its part at 0 0 -35, turned to 1 0 0 0 1 0 0 0 1.

### 8274-1: header-wheel-tyre-other-side-turned

Signed off by orchestrator (decision 424), 2026-12-26.

Book 3, step 23 (page 44, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4520317.pdf#page=44), pictures 3 and 4: the two small tyres at the cutter's outer end go over the half bushes at the ends of an axle 4, as wheels. In the file each tyre stands at its half bush but a quarter turn round, crosswise to the axle: the tyre's own axis is its z, as the half bush's is, and the file lays it along x. Turned as the half bush is, it stands round it.

In `8274 - m-1d''n.ldr` (p1085 59895), the line

```
1 256 0 0 35 0 0 1 0 1 0 -1 0 0 59895.dat
```

is read with its part at 0 0 35, turned to 1 0 0 0 1 0 0 0 1.

### 8281-1: rear-pulleys-onto-their-half-pins

Signed off by orchestrator (decision 424), 2026-12-23.

Step 24 (page 19, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4504609.pdf#page=19): two half pins 4274 lock each rear wheel 2695 to its pulley 4185, which sits on the axle by its cross hole. In the file the pins stand at x 10 and the pulley at x 17; the pulley is 8 LDU wide, so the pins' studs reach only 1 LDU into its holes and the wheel turns loose on the axle. At x 14 the pulley's face lies on the pins' collars. The submodel is used for both rear wheels.

In `8281 - Sub24.ldr`, the line

```
1 14 17 0 0 0 0 1 0 1 0 -1 0 0 4185.dat
```

is read with its part at 14 0 0.

### 8285-1: gear-on-the-worm-axle

Signed off by orchestrator (decision 424), 2026-12-04.

Book 1 page 43 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4499315.pdf#page=43): step 5 builds the worm p602 4716 on its upright axle between two red connectors on the grey triangle; step 6 puts the 12 tooth gear on its axle below; step 7 slides the 24 tooth gear on its 4L axle, with its bush and half bush, through the triangle so that it stands against the worm, its teeth drawn on the worm's. In the file (8285 - chassis3.ldr) the 24 tooth gear p611 3648b and its axle p610 3705 stand one hole too far: the worm's axis 60 LDU from the gear's, in its plane, where they mesh at 40. The two triangles p592 and p614 (2905) the axle turns in each have a round hole 20 LDU nearer the worm (world x -40), so the axle, the gear and the two half bushes p612 and p613 32123b move one hole over (the file's own z 40 to 20), staying in both triangles; the 12 tooth gear p607 32270 then stands 44.7 LDU from the 24 tooth gear's axis, where a 12 and a 24 mesh at 45.

In `8285 - chassis3.ldr` (p610 3705), the line

```
1 0 40 40 40 1 0 0 0 1 0 0 0 1 3705.dat
```

is read with its part at 40 40 20.

### 8285-1: gear-on-the-worm

Signed off by orchestrator (decision 424), 2026-12-04.

Book 1 page 43 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4499315.pdf#page=43): step 5 builds the worm p602 4716 on its upright axle between two red connectors on the grey triangle; step 6 puts the 12 tooth gear on its axle below; step 7 slides the 24 tooth gear on its 4L axle, with its bush and half bush, through the triangle so that it stands against the worm, its teeth drawn on the worm's. In the file (8285 - chassis3.ldr) the 24 tooth gear p611 3648b and its axle p610 3705 stand one hole too far: the worm's axis 60 LDU from the gear's, in its plane, where they mesh at 40. The two triangles p592 and p614 (2905) the axle turns in each have a round hole 20 LDU nearer the worm (world x -40), so the axle, the gear and the two half bushes p612 and p613 32123b move one hole over (the file's own z 40 to 20), staying in both triangles; the 12 tooth gear p607 32270 then stands 44.7 LDU from the 24 tooth gear's axis, where a 12 and a 24 mesh at 45.

In `8285 - chassis3.ldr` (p611 3648b), the line

```
1 71 40 40 40 0 0 -1 0 1 0 1 0 0 3648b.dat
```

is read with its part at 40 40 20.

### 8285-1: gear-on-the-worm-half-bush-1

Signed off by orchestrator (decision 424), 2026-12-04.

Book 1 page 43 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4499315.pdf#page=43): step 5 builds the worm p602 4716 on its upright axle between two red connectors on the grey triangle; step 6 puts the 12 tooth gear on its axle below; step 7 slides the 24 tooth gear on its 4L axle, with its bush and half bush, through the triangle so that it stands against the worm, its teeth drawn on the worm's. In the file (8285 - chassis3.ldr) the 24 tooth gear p611 3648b and its axle p610 3705 stand one hole too far: the worm's axis 60 LDU from the gear's, in its plane, where they mesh at 40. The two triangles p592 and p614 (2905) the axle turns in each have a round hole 20 LDU nearer the worm (world x -40), so the axle, the gear and the two half bushes p612 and p613 32123b move one hole over (the file's own z 40 to 20), staying in both triangles; the 12 tooth gear p607 32270 then stands 44.7 LDU from the 24 tooth gear's axis, where a 12 and a 24 mesh at 45.

In `8285 - chassis3.ldr` (p612 32123b), the line

```
1 71 55 40 40 0 0 -1 0 1 0 1 0 0 32123b.dat
```

is read with its part at 55 40 20.

### 8285-1: gear-on-the-worm-half-bush-2

Signed off by orchestrator (decision 424), 2026-12-04.

Book 1 page 43 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4499315.pdf#page=43): step 5 builds the worm p602 4716 on its upright axle between two red connectors on the grey triangle; step 6 puts the 12 tooth gear on its axle below; step 7 slides the 24 tooth gear on its 4L axle, with its bush and half bush, through the triangle so that it stands against the worm, its teeth drawn on the worm's. In the file (8285 - chassis3.ldr) the 24 tooth gear p611 3648b and its axle p610 3705 stand one hole too far: the worm's axis 60 LDU from the gear's, in its plane, where they mesh at 40. The two triangles p592 and p614 (2905) the axle turns in each have a round hole 20 LDU nearer the worm (world x -40), so the axle, the gear and the two half bushes p612 and p613 32123b move one hole over (the file's own z 40 to 20), staying in both triangles; the 12 tooth gear p607 32270 then stands 44.7 LDU from the 24 tooth gear's axis, where a 12 and a 24 mesh at 45.

In `8285 - chassis3.ldr` (p613 32123b), the line

```
1 71 25 40 40 0 0 -1 0 1 0 1 0 0 32123b.dat
```

is read with its part at 25 40 20.

### 8416-1: crank-connector-axle-right

Signed off by orchestrator (decision 424), 2026-12-22.

One of the two 3 long axles that hold the crank's connector p404 (32034) at the back (book 1, step 19 on page 15, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4280297.pdf#page=15, where both are pushed in from the sides; step 20 on page 16, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4280297.pdf#page=16, shows their ends flush with the cross blocks). As drawn it ends 0.5 LDU short of the connector and stands out 20 LDU past the cross block p337, so nothing holds the connector, which turns with the crank and strikes the axle after 0.17 radians. One stud further in it fills the connector's axle hole, the round hole of the angled beam p332 (32009) and the cross block, and ends flush, as the twin axle p327 does 40 LDU along (connector p328).

In `8416 - Car.ldr` (p410 4519), the line

```
1 71 60 0 220 1 0 0 0 1 0 0 0 1 4519.dat
```

is read with its part at 40 0 220.

### 8416-1: crank-connector-axle-left

Signed off by orchestrator (decision 424), 2026-12-22.

The other axle of the same connector p404: see crank-connector-axle-right. As drawn it ends 0.5 LDU short of the connector and stands out 20 LDU past the cross block p338; one stud further in it fills the connector's other axle hole, the round hole of the angled beam p320 (32009) and the cross block, and ends flush, as the twin axle p326 does.

In `8416 - Car.ldr` (p411 4519), the line

```
1 71 -60 0 220 1 0 0 0 1 0 0 0 1 4519.dat
```

is read with its part at -40 0 220.

### 8466-1: steering-shaft-upper

Signed off by orchestrator (decision 424), 2026-12-21.

The steering shaft between the column and the row of 8 tooth gears (book pages 48 to 50, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4164096.pdf#page=48, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4164096.pdf#page=50). The column's end is seated by the frame (its axle p980 turns in the cross block p978, 0.000 LDU off) and so is the shaft's lower end (its cross p1144 is 0.000 LDU off the middle of the joint half p731); the shaft's upper cross p1145 is placed by hand, 4.7 LDU off the middle of the column's joint half p981, so the joint was not read as whole. This move turns the shaft's upper half 0.9 degrees onto the line between the two joints' middles, its joint half flush as drawn. The shaft was drawn 219.9 LDU long where the joints are 216.7 apart; the 3.2 LDU go into the connector p1140, where the two axles meet out of sight.

In `8466 - 8466x1.ldr` (p1139 4519), the line

```
1 0 -94.137 -160.431 -82.586 0.572 0.61 0.549 -0.729 0.684 0 -0.375 -0.4 0.836 8466 - 8466x3.ldr
```

is read with its part at -98.085 -160.438 -80, turned to 0.5625 0.6188 0.549 -0.7403 0.6729 0 -0.3691 -0.4061 0.836.

### 8466-1: steering-shaft-lower

Signed off by orchestrator (decision 424), 2026-12-21.

The steering shaft between the column and the row of 8 tooth gears (book pages 48 to 50, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4164096.pdf#page=48, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4164096.pdf#page=50). The column's end is seated by the frame (its axle p980 turns in the cross block p978, 0.000 LDU off) and so is the shaft's lower end (its cross p1144 is 0.000 LDU off the middle of the joint half p731); the shaft's upper cross p1145 is placed by hand, 4.7 LDU off the middle of the column's joint half p981, so the joint was not read as whole. This move turns the shaft's lower half onto the line between the two joints' middles; its cross moves 0.011 LDU.

In `8466 - 8466x1.ldr` (p1142 3706), the line

```
1 0 -220 0 0 0.572 0.61 0.549 -0.729 0.684 0 -0.375 -0.4 0.836 8466 - 8466x4.ldr
```

is read with its part at -219.989 0 0, turned to 0.5625 0.6188 0.549 -0.7403 0.6729 0 -0.3691 -0.4061 0.836.

### 8466-1: steering-cross-upper

Signed off by orchestrator (decision 424), 2026-12-21.

The steering shaft between the column and the row of 8 tooth gears (book pages 48 to 50, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4164096.pdf#page=48, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4164096.pdf#page=50). The column's end is seated by the frame (its axle p980 turns in the cross block p978, 0.000 LDU off) and so is the shaft's lower end (its cross p1144 is 0.000 LDU off the middle of the joint half p731); the shaft's upper cross p1145 is placed by hand, 4.7 LDU off the middle of the column's joint half p981, so the joint was not read as whole. This move brings the upper cross to 0.005 LDU from the middle of the column's joint half, its arms in both halves.

In `8466 - 8466x1.ldr` (p1145 3326b), the line

```
1 7 -94.137 -160.431 -82.586 -0.549 0.306 0.778 0 0.93 -0.366 -0.836 -0.201 -0.51 3326b.dat
```

is read with its part at -98.085 -160.438 -80, turned to -0.549 0.4121 0.7277 0 0.8705 -0.493 -0.836 -0.2705 -0.4775.

### 8466-1: steering-wheel-turned

Signed off by orchestrator (decision 424), 2026-12-21.

The steering column's wheel, axle and joint half (book page 48, step 23, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4164096.pdf#page=48) sit on one axle that turns freely in the cross block, so the file's turn of it about its own line is a free choice; it is turned so that the joint half's arms meet the shaft's upper cross. This move turns the steering wheel with it.

In `8466 - 8466m2.ldr` (p979 2741), the line

```
1 0 88 -40 -20 0 -1 0 0 0 -1 1 0 0 2741.dat
```

is read with its part at 88 -40 -20, turned to 0 -1 0 0.2705 0 -0.9627 0.9627 0 0.2704.

### 8466-1: steering-axle-turned

Signed off by orchestrator (decision 424), 2026-12-21.

The steering column's wheel, axle and joint half (book page 48, step 23, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4164096.pdf#page=48) sit on one axle that turns freely in the cross block, so the file's turn of it about its own line is a free choice; it is turned so that the joint half's arms meet the shaft's upper cross. This move turns the axle.

In `8466 - 8466m2.ldr` (p980 4519), the line

```
1 0 60 -40 -20 1 0 0 0 0 -1 0 1 0 4519.dat
```

is read with its part at 60 -40 -20, turned to 1 0 0 0 0.2705 -0.9627 0 0.9627 0.2704.

### 8466-1: steering-joint-turned

Signed off by orchestrator (decision 424), 2026-12-21.

The steering column's wheel, axle and joint half (book page 48, step 23, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4164096.pdf#page=48) sit on one axle that turns freely in the cross block, so the file's turn of it about its own line is a free choice; it is turned so that the joint half's arms meet the shaft's upper cross. This move turns the joint half.

In `8466 - 8466m2.ldr` (p981 3712), the line

```
1 7 40 -40 -20 0 0 1 1 0 0 0 1 0 3712.dat
```

is read with its part at 40 -40 -20, turned to 0 0 1 0.9627 0.2705 0 -0.2704 0.9627 0.

### 8466-1: front-hub-right-turned

Signed off by orchestrator (decision 424), 2026-12-21.

The right front hub 32496 (submodel 8466b) stands half a turn round about its axle from the other three: they stand at 120 degrees to their rims and it stands at -60, so its three pins miss the three holes of its rim p676, and the rim and its tyre were loose parts. Turned half a turn about its own axle, on which it turns freely, all three pins are in the holes, as at the other three wheels.

In `8466 - 8466b.ldr` (p674 32496), the line

```
1 0 -20 -20 160 -0.5 0.866 0 0.866 0.5 0 0 0 -1 32496.dat
```

is read with its part at -20 -20 160, turned to 0.5 -0.866 0 -0.866 -0.5 0 0 0 -1.

### 8466-1: gearbox-joiners-inside-two-rings

Signed off by orchestrator (decision 424), 2026-12-23.

Steps 1, 4 and 5 of the gearbox (pages 38 and 39, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4164096.pdf#page=38, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4164096.pdf#page=39) each list one axle joiner 6538a and slide a driving ring 6539 over it. The file has the first joiner only (p942): on the other two shafts the two axles meet end to end inside the ring, joined by nothing, so no turn passes along the gearbox. Added in the pose of the first; each crosses only its own driving ring, as the first does.

Added to `8466 - 8466l.ldr`:

```
1 8 -70 0 -20 0 0 -1 0 1 0 1 0 0 6538a.dat
1 8 -70 0 -60 0 0 -1 0 1 0 1 0 0 6538a.dat
```

### 8466-1: rear-cross-block-on-its-side

Signed off by orchestrator (decision 424), 2026-12-23.

Rear unit, step 13, page 59 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4164096.pdf#page=59): an axle 5 with a bush on it carries two short liftarms and a cross block with a ball pin, and goes down through the unit; step 10, page 57 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/4164096.pdf#page=57), is the same on the other side. The file places both groups with the same offset (0 10 10), so that one (8466q.ldr) stands on its place, its axle 50 LDU from the middle, and the other (8466q-2.ldr, six parts) only 30 LDU from it: 20 LDU too far in, its axle beside the bush it goes through (p1092 3713, drawn at 50) and pushed into the differential p1017 6573. Moved 20 LDU out, the axle goes through the bush, the cross block p1081 6536, the beam p1098 32291 and the cross block p1112 32034, and the ball sits in the end of the link p1129 2739a. Before, the six parts were loose; the set's loose parts go from 20 to 13. Shapes: after the move the axle no longer touches the differential, and nothing is pushed in (shrunk by 3%, the group touches its own parts only).

In `8466 - 8466n.ldr` (8466 - 8466q-2.ldr (p1075 to p1080)), the line

```
1 7 0 10 10 0 -1 0 1 0 0 0 0 1 8466 - 8466q-2.ldr
```

is read with its part at 0 10 -10, turned to 0 -1 0 1 0 0 0 0 1.

### 8832-1: roll-bar-brace-right-axle-through-its-toggles

Signed off by Erik, 2026-11-16.

The roll bar (the suspension arm p9 2738) hangs on the axle p8 at its foot and holds the roll bar's top axle p32 3707 at its head; two slanted axles 6, p64 and p67, brace that top axle from the frame, each through a toggle joint at its foot (p66, p69) and one at its head (p62, p68, on p32). The file draws each slanted axle 1 LDU off the axis of its head toggle's axle hole (it reaches 14 LDU into it), so the bracing is read as not there: the roll bar swings back on p8 as the swinging arm pushes the shock absorber up against its top axle, and both move, where the function lists them to stay (function 2). Turned half a degree about its foot toggle's hole, each slanted axle runs through both its toggles' holes, as a real axle must, and the roll bar is braced. The shock absorber's top stays on the roll bar's top axle, as drawn; held so, the arm swings and the shock absorber gives through its travel. Booklet: step 12 adds the two slanted axles, step 13's inset shows the shock absorber behind the seat (scans 004, https://lego.brickinstructions.com/en/lego_instructions/set/8832).

In the main model (p64 3706), the line

```
1 0 70 -50.691 105.846 0 0 -1 -0.485 0.875 0 0.875 0.485 0 3706.dat
```

is read with its part at 70 -51.125 105.603, turned to 0 0 -1 -0.4927 0.8702 0 0.8702 0.4927 0.

### 8832-1: roll-bar-brace-left-axle-through-its-toggles

Signed off by Erik, 2026-11-16.

The roll bar (the suspension arm p9 2738) hangs on the axle p8 at its foot and holds the roll bar's top axle p32 3707 at its head; two slanted axles 6, p64 and p67, brace that top axle from the frame, each through a toggle joint at its foot (p66, p69) and one at its head (p62, p68, on p32). The file draws each slanted axle 1 LDU off the axis of its head toggle's axle hole (it reaches 14 LDU into it), so the bracing is read as not there: the roll bar swings back on p8 as the swinging arm pushes the shock absorber up against its top axle, and both move, where the function lists them to stay (function 2). Turned half a degree about its foot toggle's hole, each slanted axle runs through both its toggles' holes, as a real axle must, and the roll bar is braced. The shock absorber's top stays on the roll bar's top axle, as drawn; held so, the arm swings and the shock absorber gives through its travel. Booklet: step 12 adds the two slanted axles, step 13's inset shows the shock absorber behind the seat (scans 004, https://lego.brickinstructions.com/en/lego_instructions/set/8832).

In the main model (p67 3706), the line

```
1 0 -70 -50.691 105.846 0 0 -1 -0.485 0.875 0 0.875 0.485 0 3706.dat
```

is read with its part at -70 -51.125 105.603, turned to 0 0 -1 -0.4927 0.8702 0 0.8702 0.4927 0.

### 8838-1: axle-with-gears

Signed off by Erik, 2026-11-14.

The file defines the submodel Axle-with-Gears (a 6L axle with a 14 tooth bevel gear and an 8 tooth gear) but never places it; step 20 (scan 011) places it (docs/audits/for-erik.md, Model-file findings, high as a fact, medium for the line). The audit's line, `1 0 0 10 -60 -1 0 0 0 1 0 0 0 -1 8838 - Axle-with-Gears.ldr` in "8838 - Shock Cycle.ldr", put into the main model's coordinates (it places Shock Cycle turned): worked out, not yet seen in place.

Added to the main model:

```
1 0 0 17.19 58.37 1 0 0 0 0.993 0.121 0 -0.121 0.993 8838 - Axle-with-Gears.ldr
```

### 8840-1: v2-rod-p118-to-its-piston

Signed off by Erik, 2026-11-17.

The V2 engine (sub-model 8840 - step4b.ldr, built at the book's step 9) has two connecting rods p117 and p118 2852 on the crankshaft's pin, and two pistons p120 and p121 2851 in their cylinders. The file draws each rod's ball 2.0 and 2.2 LDU off its cylinder's axis and each piston 3.4 and 3.7 LDU above its rod's ball, 4.3 and 4.6 LDU apart in all, so no rod is read as holding its piston: the crank and rods turn, and the pistons stay still (function 2). A rod's ball sits in its piston, as built: turned a few degrees on the crankshaft's pin, in its own plane, each rod's ball lies on its cylinder's axis, and each piston, slid down its cylinder, seats on it.

In `8840 - step4b.ldr` (p118 2852), the line

```
1 7 0 10 0 0 0 1 -0.875 0.485 0 -0.485 -0.875 0 2852.dat
```

is read with its part at 0 10 0, turned to 0 0 1 -0.898 0.44 0 -0.44 -0.898 0.

### 8840-1: v2-piston-p120-on-its-rod

Signed off by Erik, 2026-11-17.

The V2 engine (sub-model 8840 - step4b.ldr, built at the book's step 9) has two connecting rods p117 and p118 2852 on the crankshaft's pin, and two pistons p120 and p121 2851 in their cylinders. The file draws each rod's ball 2.0 and 2.2 LDU off its cylinder's axis and each piston 3.4 and 3.7 LDU above its rod's ball, 4.3 and 4.6 LDU apart in all, so no rod is read as holding its piston: the crank and rods turn, and the pistons stay still (function 2). A rod's ball sits in its piston, as built: turned a few degrees on the crankshaft's pin, in its own plane, each rod's ball lies on its cylinder's axis, and each piston, slid down its cylinder, seats on it.

In `8840 - step4b.ldr` (p120 2851), the line

```
1 8 0 -5.434 33.248 0 0 1 -0.777 0.629 0 -0.629 -0.777 0 2851.dat
```

is read with its part at 0 -7.586 35.907, turned to 0 0 1 -0.777 0.629 0 -0.629 -0.777 0.

### 8840-1: v2-rod-p117-to-its-piston

Signed off by Erik, 2026-11-17.

The V2 engine (sub-model 8840 - step4b.ldr, built at the book's step 9) has two connecting rods p117 and p118 2852 on the crankshaft's pin, and two pistons p120 and p121 2851 in their cylinders. The file draws each rod's ball 2.0 and 2.2 LDU off its cylinder's axis and each piston 3.4 and 3.7 LDU above its rod's ball, 4.3 and 4.6 LDU apart in all, so no rod is read as holding its piston: the crank and rods turn, and the pistons stay still (function 2). A rod's ball sits in its piston, as built: turned a few degrees on the crankshaft's pin, in its own plane, each rod's ball lies on its cylinder's axis, and each piston, slid down its cylinder, seats on it.

In `8840 - step4b.ldr` (p117 2852), the line

```
1 7 0 10 0 0 0 -1 -0.866 0.5 0 0.5 0.866 0 2852.dat
```

is read with its part at 0 10 0, turned to 0 0 -1 -0.892 0.451 0 0.451 0.893 0.

### 8840-1: v2-piston-p121-on-its-rod

Signed off by Erik, 2026-11-17.

The V2 engine (sub-model 8840 - step4b.ldr, built at the book's step 9) has two connecting rods p117 and p118 2852 on the crankshaft's pin, and two pistons p120 and p121 2851 in their cylinders. The file draws each rod's ball 2.0 and 2.2 LDU off its cylinder's axis and each piston 3.4 and 3.7 LDU above its rod's ball, 4.3 and 4.6 LDU apart in all, so no rod is read as holding its piston: the crank and rods turn, and the pistons stay still (function 2). A rod's ball sits in its piston, as built: turned a few degrees on the crankshaft's pin, in its own plane, each rod's ball lies on its cylinder's axis, and each piston, slid down its cylinder, seats on it.

In `8840 - step4b.ldr` (p121 2851), the line

```
1 8 0 -5.719 -32.839 0 0 -1 -0.777 0.629 0 0.629 0.777 0 2851.dat
```

is read with its part at 0 -8.044 -35.711, turned to 0 0 -1 -0.777 0.629 0 0.629 0.777 0.

### 8844-1: tail-shaft-front-connector

Signed off by orchestrator (decision 424), 2026-12-23.

The tail rotor's drive shaft lies in two connectors 3651, each on a peg 3749 on the tail boom. In the file the connectors, the shaft 3737 and its 8 tooth gear 3647 all stand 0.92 LDU too high and 0.29 LDU too far forward: the front connector is 0.86 LDU off its peg, the rear one 1.06 LDU, more than the 1 LDU a connection may be off, so it is on nothing, and the shaft hangs by its front end and swings. As drawn the connectors also cut into two plates of the boom (p163 3832 and p165 3021). Step 11 of the booklet (omr/instructions/8844-1/008.jpg, https://lego.brickinstructions.com/en/lego_instructions/set/8844) shows the shaft in its two connectors, each on its peg. The four parts are moved together by 0.918 in y and 0.29 in z: each connector then stands 0.10 LDU from its peg, and the four meet nothing they did not meet before and are clear of the two plates. This entry is the front connector.

In `8844 - model.ldr` (p96 3651), the line

```
1 7 -20 -165.824 239.746 0 0 1 0.0348995 0.999391 0 -0.999391 0.0348995 0 3651.dat
```

is read with its part at -20 -164.906 240.036.

### 8844-1: tail-shaft-rear-connector

Signed off by orchestrator (decision 424), 2026-12-23.

The rear connector of the tail rotor's drive shaft, moved with the front one, the shaft and its gear (see tail-shaft-front-connector): from 1.06 LDU off its peg p80 3749 to 0.10.

In `8844 - model.ldr` (p97 3651), the line

```
1 7 -20 -170.012 359.673 0 0 1 0.0348995 0.999391 0 -0.999391 0.0348995 0 3651.dat
```

is read with its part at -20 -169.094 359.963.

### 8844-1: tail-shaft-itself

Signed off by orchestrator (decision 424), 2026-12-23.

The tail rotor's drive shaft itself, moved with its two connectors (see tail-shaft-front-connector).

In `8844 - model.ldr` (p123 3737), the line

```
1 0 -40 -168.292 301.012 0 0 -1 -0.0348995 0.999391 0 0.999391 0.0348995 0 3737.dat
```

is read with its part at -40 -167.374 301.302.

### 8844-1: tail-shaft-gear

Signed off by orchestrator (decision 424), 2026-12-23.

The 8 tooth gear at the front end of the tail rotor's drive shaft, moved with it (see tail-shaft-front-connector) and set square on it. The file turns the gear 2 degrees one way about the model's length where the shaft lies 2 degrees the other way, so the gear stood 4 degrees askew on its own axle; its height follows from the shaft's line at its place. It still meshes with the crown gear p121 3650b.

In `8844 - model.ldr` (p127 3647), the line

```
1 7 -40 -165.292 211 1 0 0 0 0.999391 0.0348995 0 -0.0348995 0.999391 3647.dat
```

is read with its part at -40 -164.231 211.29, turned to 1 0 0 0 0.999391 -0.0348995 0 0.0348995 0.999391.

### 8844-1: rear-shaft-itself

Signed off by orchestrator (decision 424), 2026-12-23.

The tail rotor's drive runs from the front shaft p123 3737 through the universal joint 3712c03 to the rear shaft p143 3737, whose connector p135 3651 sits on the peg p140 3749. With the front shaft on its two pegs (see tail-shaft-front-connector), the joint's front half lies 1.13 LDU off that shaft's line, more than the 1 LDU a connection may be off, so nothing passes from the one shaft to the other. Picture 4 of step 11 of the booklet (omr/instructions/8844-1/008.jpg, https://lego.brickinstructions.com/en/lego_instructions/set/8844) shows the joint pushed onto the front shaft. The rear shaft and the five things on it are tipped together by 0.39 degrees about the peg's own axis: the joint is then on the front shaft's end, the shafts, gears and joint cut into nothing they did not meet before, and the connector comes clear of the beam p129 3703. This entry is the shaft.

In `8844 - tail-1.ldr` (p143 3737), the line

```
1 0 -60 10 -10 0 0 1 0 1 0 -1 0 0 3737.dat
```

is read with its part at -60 9.73 -9.999, turned to 0 0 1 -0.00675 0.999977 0 -0.999977 -0.00675 0.

### 8844-1: rear-shaft-connector

Signed off by orchestrator (decision 424), 2026-12-23.

The rear shaft's connector on its peg, tipped with the shaft (see rear-shaft-itself).

In `8844 - tail-1.ldr` (p135 3651), the line

```
1 7 -40 10 30 0 0 1 0 1 0 -1 0 0 3651.dat
```

is read with its part at -40 10 30, turned to 0 0 1 -0.00675 0.999977 0 -0.999977 -0.00675 0.

### 8844-1: rear-shaft-joint

Signed off by orchestrator (decision 424), 2026-12-23.

The universal joint at the rear shaft's front end, tipped with the shaft (see rear-shaft-itself): its front half comes onto the front shaft's end.

In `8844 - tail-1.ldr` (p144 3712), the line

```
1 7 -60 10 -130 1 0 0 0 1 0 0 0 1 3712c03.dat
```

is read with its part at -60 8.92 -129.996, turned to 1 0 0 0 0.999977 0.00675 0 -0.00675 0.999977.

### 8844-1: rear-shaft-gear

Signed off by orchestrator (decision 424), 2026-12-23.

The 16 tooth gear on the rear shaft, tipped with the shaft (see rear-shaft-itself). It still meshes with the crown gear p134 3650b.

In `8844 - tail-1.ldr` (p139 4019), the line

```
1 7 -60 10 80 1 0 0 0 1 0 0 0 1 4019.dat
```

is read with its part at -60 10.337 79.999, turned to 1 0 0 0 0.999977 0.00675 0 -0.00675 0.999977.

### 8844-1: rear-shaft-front-bush

Signed off by orchestrator (decision 424), 2026-12-23.

The bush on the rear shaft in front of its connector, tipped with the shaft (see rear-shaft-itself).

In `8844 - tail-1.ldr` (p145 3713), the line

```
1 7 -60 10 10 1 0 0 0 1 0 0 0 1 3713.dat
```

is read with its part at -60 9.865 10, turned to 1 0 0 0 0.999977 0.00675 0 -0.00675 0.999977.

### 8844-1: rear-shaft-rear-bush

Signed off by orchestrator (decision 424), 2026-12-23.

The bush on the rear shaft behind its connector, tipped with the shaft (see rear-shaft-itself).

In `8844 - tail-1.ldr` (p146 3713), the line

```
1 7 -60 10 50 -1 0 0 0 1 0 0 0 -1 3713.dat
```

is read with its part at -60 10.135 50, turned to -1 0 0 0 0.999977 -0.00675 0 -0.00675 -0.999977.

### 8844-1: tail-rotor-band

Signed off by orchestrator (decision 424), 2026-12-23.

The rubber band that turns the tail rotor runs from the wedge belt wheel p133 4185a to the half bush p136 4265a on the rotor's axle p131 3706. Step 11 of the booklet (omr/instructions/8844-1/008.jpg, https://lego.brickinstructions.com/en/lego_instructions/set/8844) lists one black band, and its picture 3 shows it there. The file draws it as an MLCAD RUBBER_BELT block of 34 pieces, which Kinebrick does not read as a band, and whose two circles stand 3.2 and 1.2 LDU off the two axles. The path goes round the two axles' own lines at the wheel's place, with the radii of the two grooves' bottoms and half the band's thickness, 29 and 8.2 LDU. With it and the rear shaft tipped (see rear-shaft-itself) the handwheel turns the tail rotor, 7.07 turns for one.

Added to `8844 - tail-1.ldr`:

```
1 0 0 0 0 1 0 0 0 1 0 0 0 1 8844 - band.ldr
0 FILE 8844 - band.ldr
0 Rubber band
0 Name: 8844 - band.ldr
0 !LDCAD CONTENT [type=path] [looped=true]
0 !LDCAD PATH_POINT [type=circle] [posOri=15 10 150 0 0 1 0 1 0 -1 0 0] [cirR=8.2] [cirDir=xyCW]
0 !LDCAD PATH_POINT [type=circle] [posOri=15 10 110 0 0 1 0 1 0 -1 0 0] [cirR=29] [cirDir=xyCW]
0 !LDCAD PATH_SKIN [donPart=ldcRubberBandRndSeg.dat]
1 16 15 17.0042 154.264 0 0 1 0.7808 -1.3079 0 0.6248 1.6345 0 4-4cyli.dat
1 16 15 15.6963 155.8985 0 0 1 0.5972 -1.6791 0 0.8021 1.2501 0 4-4cyli.dat
1 16 15 14.0172 157.1486 0 0 1 0.3746 -1.9409 0 0.9272 0.7842 0 4-4cyli.dat
1 16 15 12.0762 157.9328 0 0 1 0.1276 -2.0762 0 0.9918 0.2672 0 4-4cyli.dat
1 16 15 10 158.2 0 0 1 -0.1276 -2.0762 0 0.9918 -0.2672 0 4-4cyli.dat
1 16 15 7.9238 157.9328 0 0 1 -0.3746 -1.9409 0 0.9272 -0.7842 0 4-4cyli.dat
1 16 15 5.9828 157.1486 0 0 1 -0.5972 -1.6791 0 0.8021 -1.2501 0 4-4cyli.dat
1 16 15 4.3037 155.8985 0 0 1 -0.7808 -1.3079 0 0.6248 -1.6345 0 4-4cyli.dat
1 16 15 2.9958 154.264 0 0 1 -0.8542 -17.7667 0 0.52 -29.184 0 4-4cyli.dat
1 16 15 -14.7708 125.08 0 0 1 -0.9093 -2.833 0 0.4161 -6.1903 0 4-4cyli.dat
1 16 15 -17.6039 118.8897 0 0 1 -0.9813 -1.3118 0 0.1927 -6.6802 0 4-4cyli.dat
1 16 15 -18.9157 112.2095 0 0 1 -0.9991 0.2817 0 -0.0414 -6.802 0 4-4cyli.dat
1 16 15 -18.6341 105.4075 0 0 1 -0.962 1.8596 0 -0.2732 -6.5489 0 4-4cyli.dat
1 16 15 -16.7744 98.8586 0 0 1 -0.8718 3.3351 0 -0.4899 -5.9349 0 4-4cyli.dat
1 16 15 -13.4393 92.9237 0 0 1 -0.7335 4.6268 0 -0.6796 -4.9939 0 4-4cyli.dat
1 16 15 -8.8125 87.9299 0 0 1 -0.5549 5.6636 0 -0.8319 -3.7776 0 4-4cyli.dat
1 16 15 -3.1489 84.1523 0 0 1 -0.3457 6.3882 0 -0.9384 -2.3532 0 4-4cyli.dat
1 16 15 3.2393 81.7991 0 0 1 -0.1174 6.7607 0 -0.9931 -0.7991 0 4-4cyli.dat
1 16 15 10 81 0 0 1 0.1174 6.7607 0 -0.9931 0.7991 0 4-4cyli.dat
1 16 15 16.7607 81.7991 0 0 1 0.3457 6.3882 0 -0.9384 2.3532 0 4-4cyli.dat
1 16 15 23.1489 84.1523 0 0 1 0.5549 5.6636 0 -0.8319 3.7776 0 4-4cyli.dat
1 16 15 28.8125 87.9299 0 0 1 0.7335 4.6268 0 -0.6796 4.9939 0 4-4cyli.dat
1 16 15 33.4393 92.9237 0 0 1 0.8718 3.3351 0 -0.4899 5.9349 0 4-4cyli.dat
1 16 15 36.7744 98.8586 0 0 1 0.962 1.8596 0 -0.2732 6.5489 0 4-4cyli.dat
1 16 15 38.6341 105.4075 0 0 1 0.9991 0.2817 0 -0.0414 6.802 0 4-4cyli.dat
1 16 15 38.9157 112.2095 0 0 1 0.9813 -1.3118 0 0.1927 6.6802 0 4-4cyli.dat
1 16 15 37.6039 118.8897 0 0 1 0.9093 -2.833 0 0.4161 6.1903 0 4-4cyli.dat
1 16 15 34.7708 125.08 0 0 1 0.8542 -17.7667 0 0.52 29.184 0 4-4cyli.dat
```

No general rule for reading MLCad's belts is made: only two sets have them, this one and the 8859, whose four hold down the cultivator's tines. The path is drawn as 28 straight pieces, so that a drawing program shows it too; the file's own drawn block is taken out by tail-rotor-band-as-drawn.

### 8844-1: tail-rotor-band-as-drawn

Signed off by orchestrator (decision 424), 2026-12-23.

The file's own drawing of the tail rotor's rubber band: an MLCAD RUBBER_BELT block of 34 pieces, whose two circles stand 3.2 and 1.2 LDU off the two axles. The band is added as a path round the same wheel and bush (see tail-rotor-band), so the drawn block is taken out, from this line down to its "0 MLCAD SKIP_END": else the band would show twice.

In `8844 - tail-1.ldr`, the line

```
0 MLCAD RUBBER_BELT 0 17 10 146.777 0 0 1 0 1 0 -1 0 0 38 0 12 30 3 16 1
```

and the drawn pieces after it, down to the block's "0 MLCAD SKIP_END", are read as not there.

### 8845-1: tie-bar-on-its-tile

Signed off by orchestrator (decision 424), 2026-12-26.

The tie bar with the rack (plate 3666, the two toothed end plates 4263 and 4262, the rack 3743; step 5) is drawn one plate, 8 LDU, too high. As drawn it hangs 8 LDU above the smooth tile p40 (3068b) and the steering arms (p41, p42), and the rack's tips reach the middle of the 8 tooth pinion p74. One plate lower its 1 x 6 plate lies on the tile and its end plates on the arms, as step 6 shows (scan 004.jpg on disk; https://lego.brickinstructions.com/en/lego_instructions/set/8845), and the rack's pitch line is 10 LDU below the pinion's axle, the pinion's own pitch radius.

In `8845 - Dune Buggy.ldr` (p56 3666), the line

```
1 0 50 -0.781 -312.518 1 0 0 0 0.985 -0.174 0 0.174 0.985 3666.dat
```

is read with its part at 50 7.097 -311.129.

### 8845-1: tie-bar-right-end-on-its-arm

Signed off by orchestrator (decision 424), 2026-12-26.

With tie-bar-on-its-tile.

In `8845 - Dune Buggy.ldr` (p57 4263), the line

```
1 0 110 -8.659 -313.907 1 0 0 0 0.985 -0.174 0 0.174 0.985 4263.dat
```

is read with its part at 110 -0.781 -312.518.

### 8845-1: tie-bar-left-end-on-its-arm

Signed off by orchestrator (decision 424), 2026-12-26.

With tie-bar-on-its-tile.

In `8845 - Dune Buggy.ldr` (p58 4262), the line

```
1 0 10 -8.659 -313.907 1 0 0 0 0.985 -0.174 0 0.174 0.985 4262.dat
```

is read with its part at 10 -0.781 -312.518.

### 8845-1: rack-on-the-tie-bar

Signed off by orchestrator (decision 424), 2026-12-26.

With tie-bar-on-its-tile.

In `8845 - Dune Buggy.ldr` (p59 3743), the line

```
1 7 50 -16.538 -315.296 1 0 0 0 0.985 -0.174 0 0.174 0.985 3743.dat
```

is read with its part at 50 -8.66 -313.907.

### 8845-1: steering-column-axle-square-in-its-plate

Signed off by orchestrator (decision 424), 2026-12-26.

The steering column runs through a hole of the 2 x 8 plate with holes (p94 3738) that lies across the two sloping beams; steps 7 and 8 of the first model (scan 004.jpg on disk; https://lego.brickinstructions.com/en/lego_instructions/set/8845) show the wheel, bush, plate and universal joint put on one 4 long axle, square to the plate. The file draws the column 2.9 degrees off the plate's hole (34.0 against 36.9 degrees) and 2.0 LDU beside its middle, so its axle passes through no hole. Squared: the column's five parts are turned and moved together to the hole's own line, with their distances from each other as the file has them. The column's line then passes the middle of the joint's lower fork (p97), whose shaft stays, by 2.3 LDU (0.8 as the file has it); the real joint takes that up.

In `8845 - Dune Buggy.ldr` (p95 3705), the line

```
1 0 90 -84.158 -171.124 0 0 1 0.829 0.56 0 -0.56 0.829 0 3705.dat
```

is read with its part at 90 -83.644 -171.519, turned to 0 0 1 0.799 0.601 0 -0.601 0.799 0.

### 8845-1: steering-column-joint-end-on-its-axle

Signed off by orchestrator (decision 424), 2026-12-26.

With steering-column-axle-square-in-its-plate.

In `8845 - Dune Buggy.ldr` (p96 62520), the line

```
1 7 90 -43.536 -198.525 0 1 0 -0.56 0 -0.829 -0.829 0 0.56 62520.dat
```

is read with its part at 90 -44.486 -200.973, turned to 0 1 0 -0.601 0 -0.799 -0.799 0 0.601.

### 8845-1: steering-column-joint-cross

Signed off by orchestrator (decision 424), 2026-12-26.

With steering-column-axle-square-in-its-plate.

In `8845 - Dune Buggy.ldr` (p98 62519), the line

```
1 7 90 -43.536 -198.525 0 1 0 -0.56 0 -0.829 -0.829 0 0.56 62519.dat
```

is read with its part at 90 -44.486 -200.973, turned to 0 1 0 -0.601 0 -0.799 -0.799 0 0.601.

### 8845-1: steering-column-bush

Signed off by orchestrator (decision 424), 2026-12-26.

With steering-column-axle-square-in-its-plate.

In `8845 - Dune Buggy.ldr` (p99 3713), the line

```
1 7 90 -91.619 -166.091 1 0 0 0 0.56 -0.829 0 0.829 0.56 3713.dat
```

is read with its part at 90 -90.836 -166.109, turned to 1 0 0 0 0.601 -0.799 0 0.799 0.601.

### 8845-1: steering-wheel-on-its-column

Signed off by orchestrator (decision 424), 2026-12-26.

With steering-column-axle-square-in-its-plate.

In `8845 - Dune Buggy.ldr` (p100 4185), the line

```
1 7 90 -113.174 -151.553 1 0 0 0 0.56 -0.829 0 0.829 0.56 4185.dat
```

is read with its part at 90 -111.614 -150.48, turned to 1 0 0 0 0.601 -0.799 0 0.799 0.601.

### 8848-1: front-drive-axle-clear-of-the-differential

Signed off by orchestrator (decision 424), 2026-12-23.

Steps 6 and 7 (scan 005 of https://lego.brickinstructions.com/en/lego_instructions/set/8848; LEGO has no PDF of it): the inset looks into the differential's cage from above, and no axle end reaches into it from the front. The file sets the 8 long axle 8 LDU too near: its end stands 18 LDU from the centre of the differential 73071, inside the turning cage, which strikes it. The axle on the other side ends 26 LDU from the centre, and so does this one moved. The page does not give the distance; the shapes do: 6 LDU out it is still struck, 8 LDU out it is clear. Its other end still sits in the joint 3712, 4.5 LDU short of the joint's cross.

In `8848 - power_train_front.ldr` (p47 3707), the line

```
1 0 -8 18 240 0 0 -1 0 1 0 1 0 0 3707.dat
```

is read with its part at -8 18 232.

### 8850-1: v6-piston-onto-its-rod-241

Signed off by orchestrator (decision 424), 2026-12-17.

Page 13, steps 3 and 4, of the scanned booklet (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 13; omr/instructions/8850-1/013.jpg): the three-cylinder blocks are slid over pistons that already hang on the crankshaft's connecting rods (built on page 12), so each piston stands where its rod puts it. In the file (decision 630's ball count) this piston's socket is 4.31 LDU up its bore from its rod's ball (p241 2852), so the two are not read as joined and the piston hangs loose in its cylinder. Moved 4.31 LDU down its bore (along its own axis only), so that the rod's ball lies in its socket (1.27 LDU apart across the bore, inside the 2.5 LDU ball limit). The sixth piston (line 23) already sits on its rod and is not moved. Changed on 2026-12-17: the crankshaft is put on its axle's line (the entries crank-p240-onto-the-axle and after), which moves each rod's ball; the rod is turned about its crank pin onto the bore's axis, and the piston is again put on its bore's axis with its socket's middle on the ball, at the place given here.

In `8850 - Rally Support Truck Engine.ldr` (p252 2851), the line

```
1 8 22.665 -11.957 40 0.643 -0.766 0 0.766 0.643 0 0 0 1 2851.dat
```

is read with its part at 25.534 -14.366 40.

### 8850-1: v6-piston-onto-its-rod-245

Signed off by orchestrator (decision 424), 2026-12-17.

Page 13, steps 3 and 4, of the scanned booklet (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 13; omr/instructions/8850-1/013.jpg): the three-cylinder blocks are slid over pistons that already hang on the crankshaft's connecting rods (built on page 12), so each piston stands where its rod puts it. In the file (decision 630's ball count) this piston's socket is 4.55 LDU up its bore from its rod's ball (p245 2852), so the two are not read as joined and the piston hangs loose in its cylinder. Moved 4.55 LDU down its bore (along its own axis only), so that the rod's ball lies in its socket (1.31 LDU apart across the bore, inside the 2.5 LDU ball limit). The sixth piston (line 23) already sits on its rod and is not moved. Changed on 2026-12-17: the crankshaft is put on its axle's line (the entries crank-p240-onto-the-axle and after), which moves each rod's ball; the rod is turned about its crank pin onto the bore's axis, and the piston is again put on its bore's axis with its socket's middle on the ball, at the place given here.

In `8850 - Rally Support Truck Engine.ldr` (p256 2851), the line

```
1 8 -21.601 -11.958 80 0.643 0.766 0 -0.766 0.643 0 0 0 1 2851.dat
```

is read with its part at -25.207 -14.985 80.

### 8850-1: v6-piston-onto-its-rod-246

Signed off by orchestrator (decision 424), 2026-12-17.

Page 13, steps 3 and 4, of the scanned booklet (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 13; omr/instructions/8850-1/013.jpg): the three-cylinder blocks are slid over pistons that already hang on the crankshaft's connecting rods (built on page 12), so each piston stands where its rod puts it. In the file (decision 630's ball count) this piston's socket is 5.84 LDU up its bore from its rod's ball (p246 2852), so the two are not read as joined and the piston hangs loose in its cylinder. Moved 5.84 LDU down its bore (along its own axis only), so that the rod's ball lies in its socket (1.01 LDU apart across the bore, inside the 2.5 LDU ball limit). The sixth piston (line 23) already sits on its rod and is not moved. Changed on 2026-12-17: the crankshaft is put on its axle's line (the entries crank-p240-onto-the-axle and after), which moves each rod's ball; the rod is turned about its crank pin onto the bore's axis, and the piston is again put on its bore's axis with its socket's middle on the ball, at the place given here.

In `8850 - Rally Support Truck Engine.ldr` (p253 2851), the line

```
1 8 34.155 -21.602 80 0.643 -0.766 0 0.766 0.643 0 0 0 1 2851.dat
```

is read with its part at 37.855 -24.708 80.

### 8850-1: v6-piston-onto-its-rod-249

Signed off by orchestrator (decision 424), 2026-12-17.

Page 13, steps 3 and 4, of the scanned booklet (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 13; omr/instructions/8850-1/013.jpg): the three-cylinder blocks are slid over pistons that already hang on the crankshaft's connecting rods (built on page 12), so each piston stands where its rod puts it. In the file (decision 630's ball count) this piston's socket is 4.39 LDU up its bore from its rod's ball (p249 2852), so the two are not read as joined and the piston hangs loose in its cylinder. Moved 4.39 LDU down its bore (along its own axis only), so that the rod's ball lies in its socket (1.88 LDU apart across the bore, inside the 2.5 LDU ball limit). The sixth piston (line 23) already sits on its rod and is not moved. Changed on 2026-12-17: the crankshaft is put on its axle's line (the entries crank-p240-onto-the-axle and after), which moves each rod's ball; the rod is turned about its crank pin onto the bore's axis, and the piston is again put on its bore's axis with its socket's middle on the ball, at the place given here.

In `8850 - Rally Support Truck Engine.ldr` (p255 2851), the line

```
1 8 -34.623 -22.889 120 0.643 0.766 0 -0.766 0.643 0 0 0 1 2851.dat
```

is read with its part at -37.356 -25.183 120.

### 8850-1: v6-rod-onto-its-bore-242

Signed off by orchestrator (decision 424), 2026-12-17.

Page 13, steps 3 and 4, of the scanned booklet (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 13; omr/instructions/8850-1/013.jpg): the three-cylinder blocks are slid over pistons that already hang on the crankshaft's connecting rods (built on page 12), so each piston stands where its rod puts it. In the file this connecting rod (40 LDU from its crank pin to its ball) is turned so that its ball end is 3.24 LDU to one side of its piston's bore, where the other five rods' balls lie within 1.9 LDU of theirs. Turned 4.69 degrees about its crank pin (its own origin, on the crankshaft's line), so that its ball lies on the bore's axis; its crank end stays where it is. Its piston (p257) then moves with it, in the next entry. Changed on 2026-12-17: the crankshaft is put on its axle's line (the entries crank-p240-onto-the-axle and after), which moves each rod's ball; the rod is turned about its crank pin onto the bore's axis, and the piston is again put on its bore's axis with its socket's middle on the ball, at the place given here. Along the shaft the file draws this part at z 41, as it draws the whole crankshaft 1 LDU past the stud grid on which the cylinders (z 40, 80 and 120) and the two bearings (z 0 to 20 and z 140 to 160) stand: the last crank's web, 10 LDU thick, then ends 1 LDU inside the rear bearing's brick and the plates above and below it, and meets the two plates when the shaft turns. Page 14, step 6 (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 14; omr/instructions/8850-1/014.jpg) presses the rear bearing on flush behind the last cylinder, on the stud grid, so the crankshaft, 120 LDU long, fills the 120 LDU between the two bearings. The part is set at z 40.

In `8850 - Rally Support Truck Engine.ldr` (p242 2852), the line

```
1 7 -9.768 2.791 41 -0.766 0.643 0 0.643 0.766 0 0 0 -1 2852.dat
```

is read with its part at -10 4 40, turned to -0.7296 0.6839 0 0.6839 0.7296 0 0 0 -1.

### 8850-1: v6-piston-onto-its-rod-242

Signed off by orchestrator (decision 424), 2026-12-17.

Page 13, steps 3 and 4, of the scanned booklet (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 13; omr/instructions/8850-1/013.jpg): the three-cylinder blocks are slid over pistons that already hang on the crankshaft's connecting rods (built on page 12), so each piston stands where its rod puts it. With its rod (p242) turned onto the bore's axis in the entry before, this piston moves 1.29 LDU down its bore (along its own axis only) so that the rod's ball lies in its socket. Changed on 2026-12-17: the crankshaft is put on its axle's line (the entries crank-p240-onto-the-axle and after), which moves each rod's ball; the rod is turned about its crank pin onto the bore's axis, and the piston is again put on its bore's axis with its socket's middle on the ball, at the place given here.

In `8850 - Rally Support Truck Engine.ldr` (p257 2851), the line

```
1 8 -36.921 -24.818 40 0.643 0.766 0 -0.766 0.643 0 0 0 1 2851.dat
```

is read with its part at -37.356 -25.183 40.

### 8850-1: crank-p240-onto-the-axle

Signed off by orchestrator (decision 424), 2026-12-17.

Page 12, engine step 1, of the scanned booklet (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 12; omr/instructions/8850-1/012.jpg) builds the crankshaft on one line, drawn with a dashed line through it: the 4-long axle, two cranks, the 2-long axle that is the middle crank pin, two more cranks and the 2-long end axle. The file (8850 - Rally Support Truck Engine.ldr) has the 4-long axle (p239) along z at x 0, y 4, in the holes of the two bricks behind the engine, and draws the cranks and the middle pin beside that line, at x 0.232, y 2.791: 1.23 LDU off, past the 1 LDU within which an axle is read in a hole. So the crankshaft was not joined to the axle that drives it, and the engine was not driven (function 3). This crank is moved onto the axle's line, its place along the line and its turn kept. Along the shaft the file draws this part at z 41, as it draws the whole crankshaft 1 LDU past the stud grid on which the cylinders (z 40, 80 and 120) and the two bearings (z 0 to 20 and z 140 to 160) stand: the last crank's web, 10 LDU thick, then ends 1 LDU inside the rear bearing's brick and the plates above and below it, and meets the two plates when the shaft turns. Page 14, step 6 (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 14; omr/instructions/8850-1/014.jpg) presses the rear bearing on flush behind the last cylinder, on the stud grid, so the crankshaft, 120 LDU long, fills the 120 LDU between the two bearings. The part is set at z 40.

In `8850 - Rally Support Truck Engine.ldr` (p240 2853), the line

```
1 7 0.232 2.791 41 1 0 0 0 1 0 0 0 1 2853.dat
```

is read with its part at 0 4 40.

### 8850-1: crank-p243-onto-the-axle

Signed off by orchestrator (decision 424), 2026-12-17.

Page 12, engine step 1, of the scanned booklet (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 12; omr/instructions/8850-1/012.jpg) builds the crankshaft on one line, drawn with a dashed line through it: the 4-long axle, two cranks, the 2-long axle that is the middle crank pin, two more cranks and the 2-long end axle. The file (8850 - Rally Support Truck Engine.ldr) has the 4-long axle (p239) along z at x 0, y 4, in the holes of the two bricks behind the engine, and draws the cranks and the middle pin beside that line, at x 0.232, y 2.791: 1.23 LDU off, past the 1 LDU within which an axle is read in a hole. So the crankshaft was not joined to the axle that drives it, and the engine was not driven (function 3). This crank is moved onto the axle's line, its place along the line and its turn kept. Along the shaft the file draws this part at z 61, as it draws the whole crankshaft 1 LDU past the stud grid on which the cylinders (z 40, 80 and 120) and the two bearings (z 0 to 20 and z 140 to 160) stand: the last crank's web, 10 LDU thick, then ends 1 LDU inside the rear bearing's brick and the plates above and below it, and meets the two plates when the shaft turns. Page 14, step 6 (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 14; omr/instructions/8850-1/014.jpg) presses the rear bearing on flush behind the last cylinder, on the stud grid, so the crankshaft, 120 LDU long, fills the 120 LDU between the two bearings. The part is set at z 60.

In `8850 - Rally Support Truck Engine.ldr` (p243 2854), the line

```
1 7 0.232 2.791 61 -1 0 0 0 1 0 0 0 -1 2854.dat
```

is read with its part at 0 4 60.

### 8850-1: crank-pin-p244-onto-the-axle

Signed off by orchestrator (decision 424), 2026-12-17.

Page 12, engine step 1, of the scanned booklet (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 12; omr/instructions/8850-1/012.jpg) builds the crankshaft on one line, drawn with a dashed line through it: the 4-long axle, two cranks, the 2-long axle that is the middle crank pin, two more cranks and the 2-long end axle. The file (8850 - Rally Support Truck Engine.ldr) has the 4-long axle (p239) along z at x 0, y 4, in the holes of the two bricks behind the engine, and draws the cranks and the middle pin beside that line, at x 0.232, y 2.791: 1.23 LDU off, past the 1 LDU within which an axle is read in a hole. So the crankshaft was not joined to the axle that drives it, and the engine was not driven (function 3). The middle crank pin is moved with the cranks, by the same 0.232 and 1.209, so that it lies 10 LDU from the axle's line, in the cranks' holes. Along the shaft the file draws this part at z 81, as it draws the whole crankshaft 1 LDU past the stud grid on which the cylinders (z 40, 80 and 120) and the two bearings (z 0 to 20 and z 140 to 160) stand: the last crank's web, 10 LDU thick, then ends 1 LDU inside the rear bearing's brick and the plates above and below it, and meets the two plates when the shaft turns. Page 14, step 6 (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 14; omr/instructions/8850-1/014.jpg) presses the rear bearing on flush behind the last cylinder, on the stud grid, so the crankshaft, 120 LDU long, fills the 120 LDU between the two bearings. The part is set at z 80.

In `8850 - Rally Support Truck Engine.ldr` (p244 3704), the line

```
1 0 10.232 2.791 81 0 0 -1 0 -1 0 -1 0 0 3704.dat
```

is read with its part at 10 4 80.

### 8850-1: crank-p247-onto-the-axle

Signed off by orchestrator (decision 424), 2026-12-17.

Page 12, engine step 1, of the scanned booklet (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 12; omr/instructions/8850-1/012.jpg) builds the crankshaft on one line, drawn with a dashed line through it: the 4-long axle, two cranks, the 2-long axle that is the middle crank pin, two more cranks and the 2-long end axle. The file (8850 - Rally Support Truck Engine.ldr) has the 4-long axle (p239) along z at x 0, y 4, in the holes of the two bricks behind the engine, and draws the cranks and the middle pin beside that line, at x 0.232, y 2.791: 1.23 LDU off, past the 1 LDU within which an axle is read in a hole. So the crankshaft was not joined to the axle that drives it, and the engine was not driven (function 3). This crank is moved onto the axle's line, its place along the line and its turn kept. Along the shaft the file draws this part at z 101, as it draws the whole crankshaft 1 LDU past the stud grid on which the cylinders (z 40, 80 and 120) and the two bearings (z 0 to 20 and z 140 to 160) stand: the last crank's web, 10 LDU thick, then ends 1 LDU inside the rear bearing's brick and the plates above and below it, and meets the two plates when the shaft turns. Page 14, step 6 (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 14; omr/instructions/8850-1/014.jpg) presses the rear bearing on flush behind the last cylinder, on the stud grid, so the crankshaft, 120 LDU long, fills the 120 LDU between the two bearings. The part is set at z 100.

In `8850 - Rally Support Truck Engine.ldr` (p247 2854), the line

```
1 7 0.232 2.791 101 1 0 0 0 -1 0 0 0 -1 2854.dat
```

is read with its part at 0 4 100.

### 8850-1: crank-p248-onto-the-axle

Signed off by orchestrator (decision 424), 2026-12-17.

Page 12, engine step 1, of the scanned booklet (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 12; omr/instructions/8850-1/012.jpg) builds the crankshaft on one line, drawn with a dashed line through it: the 4-long axle, two cranks, the 2-long axle that is the middle crank pin, two more cranks and the 2-long end axle. The file (8850 - Rally Support Truck Engine.ldr) has the 4-long axle (p239) along z at x 0, y 4, in the holes of the two bricks behind the engine, and draws the cranks and the middle pin beside that line, at x 0.232, y 2.791: 1.23 LDU off, past the 1 LDU within which an axle is read in a hole. So the crankshaft was not joined to the axle that drives it, and the engine was not driven (function 3). The last crank is drawn at 0.177, 3.836 and turned 6 degrees about the shaft, which put its pin at the place of the off-line cranks' holes. On the axle's line it is set straight, as the first crank is: its pin then goes into the hole of the crank before it, 10 LDU from the line (with the 6 degrees kept the pin would lie 1.05 LDU off that hole), and page 12's top view draws the three throws in one plane. Along the shaft the file draws this part at z 121, as it draws the whole crankshaft 1 LDU past the stud grid on which the cylinders (z 40, 80 and 120) and the two bearings (z 0 to 20 and z 140 to 160) stand: the last crank's web, 10 LDU thick, then ends 1 LDU inside the rear bearing's brick and the plates above and below it, and meets the two plates when the shaft turns. Page 14, step 6 (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 14; omr/instructions/8850-1/014.jpg) presses the rear bearing on flush behind the last cylinder, on the stud grid, so the crankshaft, 120 LDU long, fills the 120 LDU between the two bearings. The part is set at z 120.

In `8850 - Rally Support Truck Engine.ldr` (p248 2853), the line

```
1 7 0.177 3.836 121 0.995 0.105 0 0.105 -0.995 0 0 0 -1 2853.dat
```

is read with its part at 0 4 120, turned to 1 0 0 0 -1 0 0 0 -1.

### 8850-1: end-axle-p251-onto-the-axle

Signed off by orchestrator (decision 424), 2026-12-17.

Page 12, engine step 1, of the scanned booklet (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 12; omr/instructions/8850-1/012.jpg) builds the crankshaft on one line, drawn with a dashed line through it: the 4-long axle, two cranks, the 2-long axle that is the middle crank pin, two more cranks and the 2-long end axle. The file (8850 - Rally Support Truck Engine.ldr) has the 4-long axle (p239) along z at x 0, y 4, in the holes of the two bricks behind the engine, and draws the cranks and the middle pin beside that line, at x 0.232, y 2.791: 1.23 LDU off, past the 1 LDU within which an axle is read in a hole. So the crankshaft was not joined to the axle that drives it, and the engine was not driven (function 3). The end axle is drawn in the front plate's hole, at 0.532, 3.714; the front plate and both banks of cylinders are drawn 0.532 and -0.286 off the grid, as one group. Moved onto the axle's line, it lies 0.60 LDU off that hole, within the 1 LDU of the reading, so it still turns in the plate.

In `8850 - Rally Support Truck Engine.ldr` (p251 3704), the line

```
1 0 0.532 3.714 150 0 1 0 0 0 -1 -1 0 0 3704.dat
```

is read with its part at 0 4 150.

### 8850-1: rod-p241-with-its-pin

Signed off by orchestrator (decision 424), 2026-12-17.

Page 12, engine step 1, of the scanned booklet (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 12; omr/instructions/8850-1/012.jpg) builds the crankshaft on one line, drawn with a dashed line through it: the 4-long axle, two cranks, the 2-long axle that is the middle crank pin, two more cranks and the 2-long end axle. The file (8850 - Rally Support Truck Engine.ldr) has the 4-long axle (p239) along z at x 0, y 4, in the holes of the two bricks behind the engine, and draws the cranks and the middle pin beside that line, at x 0.232, y 2.791: 1.23 LDU off, past the 1 LDU within which an axle is read in a hole. So the crankshaft was not joined to the axle that drives it, and the engine was not driven (function 3). This connecting rod (40 LDU from its crank pin to its ball) is moved with its crank pin, and turned 2.3 degrees about the pin so that its ball lies on its cylinder's axis. The cylinders' axes pass 1.67 and 2.35 LDU from the shaft's line; moved without a turn, two of the six balls would lie 2.25 and 2.67 LDU across their bores, where the ball limit is 2.5. Along the shaft the file draws this part at z 41, as it draws the whole crankshaft 1 LDU past the stud grid on which the cylinders (z 40, 80 and 120) and the two bearings (z 0 to 20 and z 140 to 160) stand: the last crank's web, 10 LDU thick, then ends 1 LDU inside the rear bearing's brick and the plates above and below it, and meets the two plates when the shaft turns. Page 14, step 6 (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 14; omr/instructions/8850-1/014.jpg) presses the rear bearing on flush behind the last cylinder, on the stud grid, so the crankshaft, 120 LDU long, fills the 120 LDU between the two bearings. The part is set at z 40.

In `8850 - Rally Support Truck Engine.ldr` (p241 2852), the line

```
1 7 -9.768 2.791 41 0.423 -0.906 0 0.906 0.423 0 0 0 1 2852.dat
```

is read with its part at -10 4 40, turned to 0.4591 -0.8884 0 0.8884 0.4591 0 0 0 1.

### 8850-1: rod-p245-with-its-pin

Signed off by orchestrator (decision 424), 2026-12-17.

Page 12, engine step 1, of the scanned booklet (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 12; omr/instructions/8850-1/012.jpg) builds the crankshaft on one line, drawn with a dashed line through it: the 4-long axle, two cranks, the 2-long axle that is the middle crank pin, two more cranks and the 2-long end axle. The file (8850 - Rally Support Truck Engine.ldr) has the 4-long axle (p239) along z at x 0, y 4, in the holes of the two bricks behind the engine, and draws the cranks and the middle pin beside that line, at x 0.232, y 2.791: 1.23 LDU off, past the 1 LDU within which an axle is read in a hole. So the crankshaft was not joined to the axle that drives it, and the engine was not driven (function 3). This connecting rod (40 LDU from its crank pin to its ball) is moved with its crank pin, and turned 3.3 degrees about the pin so that its ball lies on its cylinder's axis. The cylinders' axes pass 1.67 and 2.35 LDU from the shaft's line; moved without a turn, two of the six balls would lie 2.25 and 2.67 LDU across their bores, where the ball limit is 2.5. Along the shaft the file draws this part at z 81, as it draws the whole crankshaft 1 LDU past the stud grid on which the cylinders (z 40, 80 and 120) and the two bearings (z 0 to 20 and z 140 to 160) stand: the last crank's web, 10 LDU thick, then ends 1 LDU inside the rear bearing's brick and the plates above and below it, and meets the two plates when the shaft turns. Page 14, step 6 (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 14; omr/instructions/8850-1/014.jpg) presses the rear bearing on flush behind the last cylinder, on the stud grid, so the crankshaft, 120 LDU long, fills the 120 LDU between the two bearings. The part is set at z 80.

In `8850 - Rally Support Truck Engine.ldr` (p245 2852), the line

```
1 7 10.614 2.68 81 -0.423 0.906 0 0.906 0.423 0 0 0 -1 2852.dat
```

is read with its part at 10 4 80, turned to -0.4746 0.8802 0 0.8802 0.4746 0 0 0 -1.

### 8850-1: rod-p246-with-its-pin

Signed off by orchestrator (decision 424), 2026-12-17.

Page 12, engine step 1, of the scanned booklet (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 12; omr/instructions/8850-1/012.jpg) builds the crankshaft on one line, drawn with a dashed line through it: the 4-long axle, two cranks, the 2-long axle that is the middle crank pin, two more cranks and the 2-long end axle. The file (8850 - Rally Support Truck Engine.ldr) has the 4-long axle (p239) along z at x 0, y 4, in the holes of the two bricks behind the engine, and draws the cranks and the middle pin beside that line, at x 0.232, y 2.791: 1.23 LDU off, past the 1 LDU within which an axle is read in a hole. So the crankshaft was not joined to the axle that drives it, and the engine was not driven (function 3). This connecting rod (40 LDU from its crank pin to its ball) is moved with its crank pin, and turned 0.9 degrees about the pin so that its ball lies on its cylinder's axis. The cylinders' axes pass 1.67 and 2.35 LDU from the shaft's line; moved without a turn, two of the six balls would lie 2.25 and 2.67 LDU across their bores, where the ball limit is 2.5. Along the shaft the file draws this part at z 81, as it draws the whole crankshaft 1 LDU past the stud grid on which the cylinders (z 40, 80 and 120) and the two bearings (z 0 to 20 and z 140 to 160) stand: the last crank's web, 10 LDU thick, then ends 1 LDU inside the rear bearing's brick and the plates above and below it, and meets the two plates when the shaft turns. Page 14, step 6 (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 14; omr/instructions/8850-1/014.jpg) presses the rear bearing on flush behind the last cylinder, on the stud grid, so the crankshaft, 120 LDU long, fills the 120 LDU between the two bearings. The part is set at z 80.

In `8850 - Rally Support Truck Engine.ldr` (p246 2852), the line

```
1 7 10.232 2.791 81 0.707 -0.707 0 0.707 0.707 0 0 0 1 2852.dat
```

is read with its part at 10 4 80, turned to 0.7177 -0.6964 0 0.6964 0.7177 0 0 0 1.

### 8850-1: rod-p249-with-its-pin

Signed off by orchestrator (decision 424), 2026-12-17.

Page 12, engine step 1, of the scanned booklet (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 12; omr/instructions/8850-1/012.jpg) builds the crankshaft on one line, drawn with a dashed line through it: the 4-long axle, two cranks, the 2-long axle that is the middle crank pin, two more cranks and the 2-long end axle. The file (8850 - Rally Support Truck Engine.ldr) has the 4-long axle (p239) along z at x 0, y 4, in the holes of the two bricks behind the engine, and draws the cranks and the middle pin beside that line, at x 0.232, y 2.791: 1.23 LDU off, past the 1 LDU within which an axle is read in a hole. So the crankshaft was not joined to the axle that drives it, and the engine was not driven (function 3). This connecting rod (40 LDU from its crank pin to its ball) is moved with its crank pin, and turned 3.8 degrees about the pin so that its ball lies on its cylinder's axis. The cylinders' axes pass 1.67 and 2.35 LDU from the shaft's line; moved without a turn, two of the six balls would lie 2.25 and 2.67 LDU across their bores, where the ball limit is 2.5. Along the shaft the file draws this part at z 121, as it draws the whole crankshaft 1 LDU past the stud grid on which the cylinders (z 40, 80 and 120) and the two bearings (z 0 to 20 and z 140 to 160) stand: the last crank's web, 10 LDU thick, then ends 1 LDU inside the rear bearing's brick and the plates above and below it, and meets the two plates when the shaft turns. Page 14, step 6 (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 14; omr/instructions/8850-1/014.jpg) presses the rear bearing on flush behind the last cylinder, on the stud grid, so the crankshaft, 120 LDU long, fills the 120 LDU between the two bearings. The part is set at z 120.

In `8850 - Rally Support Truck Engine.ldr` (p249 2852), the line

```
1 7 -9.768 2.791 121 -0.682 0.731 0 0.731 0.682 0 0 0 -1 2852.dat
```

is read with its part at -10 4 120, turned to -0.7296 0.6839 0 0.6839 0.7296 0 0 0 -1.

### 8850-1: rod-p250-with-its-pin

Signed off by orchestrator (decision 424), 2026-12-17.

Page 12, engine step 1, of the scanned booklet (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 12; omr/instructions/8850-1/012.jpg) builds the crankshaft on one line, drawn with a dashed line through it: the 4-long axle, two cranks, the 2-long axle that is the middle crank pin, two more cranks and the 2-long end axle. The file (8850 - Rally Support Truck Engine.ldr) has the 4-long axle (p239) along z at x 0, y 4, in the holes of the two bricks behind the engine, and draws the cranks and the middle pin beside that line, at x 0.232, y 2.791: 1.23 LDU off, past the 1 LDU within which an axle is read in a hole. So the crankshaft was not joined to the axle that drives it, and the engine was not driven (function 3). This connecting rod (40 LDU from its crank pin to its ball) is moved with its crank pin, and turned 2.3 degrees about the pin so that its ball lies on its cylinder's axis. The cylinders' axes pass 1.67 and 2.35 LDU from the shaft's line; moved without a turn, two of the six balls would lie 2.25 and 2.67 LDU across their bores, where the ball limit is 2.5. Along the shaft the file draws this part at z 121, as it draws the whole crankshaft 1 LDU past the stud grid on which the cylinders (z 40, 80 and 120) and the two bearings (z 0 to 20 and z 140 to 160) stand: the last crank's web, 10 LDU thick, then ends 1 LDU inside the rear bearing's brick and the plates above and below it, and meets the two plates when the shaft turns. Page 14, step 6 (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 14; omr/instructions/8850-1/014.jpg) presses the rear bearing on flush behind the last cylinder, on the stud grid, so the crankshaft, 120 LDU long, fills the 120 LDU between the two bearings. The part is set at z 120.

In `8850 - Rally Support Truck Engine.ldr` (p250 2852), the line

```
1 7 -9.768 2.791 121 0.423 -0.906 0 0.906 0.423 0 0 0 1 2852.dat
```

is read with its part at -10 4 120, turned to 0.4591 -0.8884 0 0.8884 0.4591 0 0 0 1.

### 8850-1: v6-piston-onto-its-rod-250

Signed off by orchestrator (decision 424), 2026-12-17.

Page 13, steps 3 and 4, of the scanned booklet (https://lego.brickinstructions.com/en/lego_instructions/set/8850, page 13; omr/instructions/8850-1/013.jpg): the three-cylinder blocks are slid over pistons that already hang on the crankshaft's connecting rods, so each piston stands where its rod puts it. With the crankshaft on its axle's line (the entries crank-p240-onto-the-axle and after) and its rod (p250) turned onto the bore's axis, this piston, the one that had no entry, is moved 1.25 LDU along its bore so that its socket's middle lies on the rod's ball.

In `8850 - Rally Support Truck Engine.ldr` (p254 2851), the line

```
1 8 26.495 -15.172 120 0.643 -0.766 0 0.766 0.643 0 0 0 1 2851.dat
```

is read with its part at 25.534 -14.366 120.

### 8851-1: bucket-link-left-to-lugs

Signed off by orchestrator (decision 424), 2026-12-05.

With the bucket's links, their axle and its two bushes: turned 1.769 degrees about the rod axle p1060's axis, so that the axle p1071 runs through the bucket's upper lug holes (see bucket-on-links-axle). By the booklet's page 10, arm step 4 (omr/instructions/8851-1/010.jpg, https://lego.brickinstructions.com/en/lego_instructions/set/8851): the bucket's two upper lugs are joined to the two links (4263) by an axle 4, and the links' other ends to the bucket cylinder's rod by another axle 4.

In `8851 - arm.ldr` (p1062 4263), the line

```
1 7 -357.582 -18 -145.524 0.694 0 -0.72 0 1 0 0.72 0 0.694 4263.dat
```

is read with its part at -356.905443 -18 -146.156246, turned to 0.671448 0 -0.741076 0 1 0 0.741076 0 0.671448.

### 8851-1: bucket-link-right-to-lugs

Signed off by orchestrator (decision 424), 2026-12-05.

With the bucket's links, their axle and its two bushes: turned 1.769 degrees about the rod axle p1060's axis, so that the axle p1071 runs through the bucket's upper lug holes (see bucket-on-links-axle). By the booklet's page 10, arm step 4 (omr/instructions/8851-1/010.jpg, https://lego.brickinstructions.com/en/lego_instructions/set/8851): the bucket's two upper lugs are joined to the two links (4263) by an axle 4, and the links' other ends to the bucket cylinder's rod by another axle 4.

In `8851 - arm.ldr` (p1064 4263), the line

```
1 7 -357.582 -56 -145.524 -0.694 0 -0.72 0 -1 0 -0.72 0 0.694 4263.dat
```

is read with its part at -356.905443 -56 -146.156246, turned to -0.671448 0 -0.741076 0 -1 0 -0.741076 0 0.671448.

### 8851-1: bucket-on-links-axle

Signed off by orchestrator (decision 424), 2026-12-05.

The bucket p1070 (4700) hangs on the stick-tip axle p1077 by its two lower holes, and its two upper lug holes lie 1.320 LDU off the axle p1071 (3705) that runs through the links p1062 and p1064 (4263), past ALIGN_TOLERANCE, so the reading leaves the bucket unjoined to its links and it swings alone on p1077 (the 8851's functions 1 to 3). By the booklet's page 10, arm step 4 (omr/instructions/8851-1/010.jpg, https://lego.brickinstructions.com/en/lego_instructions/set/8851): the bucket's two upper lugs are joined to the two links (4263) by an axle 4, and the links' other ends to the bucket cylinder's rod by another axle 4. The loop of bucket, links and rod misses by 1.3 LDU in the file: the lug hole is 83.544 LDU from p1077's axis, the links' far hole 60.007 from the rod axle p1060's, the two axes 60.007 apart. Turned 0.901 degrees about p1077's axis (the second of two turns; see bucket-links-axle-to-lugs), its lug holes lie on p1071's axis.

In `8851 - arm.ldr` (p1070 4700), the line

```
1 14 -293.563 -37 -165.563 0 -0.963 0.27 1 0 0 0 0.27 0.963 4700.dat
```

is read with its part at -293.563 -37 -165.563, turned to 0 -0.967128 0.254819 1 0 0 0 0.254819 0.967128.

### 8851-1: bucket-links-axle-to-lugs

Signed off by orchestrator (decision 424), 2026-12-05.

With the bucket's links, their axle and its two bushes: turned 1.769 degrees about the rod axle p1060's axis, so that the axle p1071 runs through the bucket's upper lug holes (see bucket-on-links-axle). By the booklet's page 10, arm step 4 (omr/instructions/8851-1/010.jpg, https://lego.brickinstructions.com/en/lego_instructions/set/8851): the bucket's two upper lugs are joined to the two links (4263) by an axle 4, and the links' other ends to the bucket cylinder's rod by another axle 4.

In `8851 - arm.ldr` (p1071 3705), the line

```
1 0 -378.402 -36 -167.124 0 0.72 -0.694 1 0 0 0 -0.694 -0.72 3705.dat
```

is read with its part at -377.048885 -36 -168.388523, turned to 0 0.741076 -0.671448 1 0 0 0 -0.671448 -0.741076.

### 8851-1: bucket-links-axle-bush-a

Signed off by orchestrator (decision 424), 2026-12-05.

With the bucket's links, their axle and its two bushes: turned 1.769 degrees about the rod axle p1060's axis, so that the axle p1071 runs through the bucket's upper lug holes (see bucket-on-links-axle). By the booklet's page 10, arm step 4 (omr/instructions/8851-1/010.jpg, https://lego.brickinstructions.com/en/lego_instructions/set/8851): the bucket's two upper lugs are joined to the two links (4263) by an axle 4, and the links' other ends to the bucket cylinder's rod by another axle 4.

In `8851 - arm.ldr` (p1072 4265a), the line

```
1 7 -378.402 -67 -167.124 0.72 -0.694 0 0 0 1 -0.694 -0.72 0 4265a.dat
```

is read with its part at -377.048885 -67 -168.388523, turned to 0.741076 -0.671448 0 0 0 1 -0.671448 -0.741076 0.

### 8851-1: bucket-links-axle-bush-b

Signed off by orchestrator (decision 424), 2026-12-05.

With the bucket's links, their axle and its two bushes: turned 1.769 degrees about the rod axle p1060's axis, so that the axle p1071 runs through the bucket's upper lug holes (see bucket-on-links-axle). By the booklet's page 10, arm step 4 (omr/instructions/8851-1/010.jpg, https://lego.brickinstructions.com/en/lego_instructions/set/8851): the bucket's two upper lugs are joined to the two links (4263) by an axle 4, and the links' other ends to the bucket cylinder's rod by another axle 4.

In `8851 - arm.ldr` (p1073 4265a), the line

```
1 7 -378.402 -7 -167.124 0.72 0.694 0 0 0 -1 -0.694 0.72 0 4265a.dat
```

is read with its part at -377.048885 -7 -168.388523, turned to 0.741076 0.671448 0 0 0 -1 -0.671448 0.741076 0.

### 8859-1: top-link-on-both-axles

Signed off by orchestrator (decision 424), 2026-12-04.

The hitch's top link, a Technic brick 1 x 8 (3702), is placed at half-LDU coordinates and level, so its far hole lies 2.55 LDU off the axle p189 (3706) that should go through it, while its near hole is on p231 (3706), the far axle being 2 LDU lower. The booklet's scan 016 (omr/instructions/8859-1/016.jpg, https://lego.brickinstructions.com/en/lego_instructions/set/8859) shows the grey top link running from the tractor to the implement's yellow upright, joined at both ends, as a three-point hitch's top link is. Turned 0.95 degrees about x, its holes lie on both axles.

In the main model (p116 3702), the line

```
1 7 -95 -100.5 139.5 0 0 1 0 1 0 -1 0 0 3702.dat
```

is read with its part at -95 -98.999 140.167, turned to 0 0 1 -0.016664 0.999861 0 -0.999861 -0.016664 0.

### 8868-1: rod-line-1368-on-its-piston

Signed off by Erik, 2026-11-18.

The engine's six connecting rods 2852 turn on the crankshaft's pins and each ends in a ball, 40 LDU from its pin (the shape's 8-8sphe at 0 -40 0, as the shadow library has it), that sits in a piston 2851's socket, the piston's middle; each piston slides in its cylinder 2850a along the cylinder's axis. In the file two rods have their ball within 2.04 LDU of the piston's middle and are read in it; the other four miss by 3.0 (lines 1368 and 1378, the rods at z 30 and z 110 on the left bank), 4.6 (line 1372) and 4.5 LDU (line 1373), not along the cylinders' axes, so they aren't read in their pistons, the four pistons are driven by nothing, and each rod swings into its cylinder's wall at the first step: function 4 stops at once. Each crank pin is 1.21 LDU from its cylinder's axis, so a rod 40 long reaches it: this rod turned 1.12 degrees about its crank pin, with the piston at line 1384 moved 2.64 LDU along its cylinder, to -25.908 -7.624 30, so that its ball sits at the piston's middle and the crank's angle stays as drawn. The booklet's step 27 (its 28th scanned page, omr/instructions/8868-1/028.jpg, from https://lego.brickinstructions.com/en/lego_instructions/set/8868) puts the six rods on the crank pins (sub-steps 1 to 3), presses a piston onto each rod's ball (4), and puts the cylinders over the pistons (5 and 6).

In `8868-1 - Motorblock.ldr`, the line

```
1 7 10 10 30 -0.423 0.906 0 0.906 0.423 0 0 0 -1 2852.dat
```

is read with its part at 10 10 30, turned to -0.4406 0.8977 0 0.8977 0.4406 0 0 0 -1.

### 8868-1: piston-line-1384-on-its-rod

Signed off by Erik, 2026-11-18.

With rod-line-1368-on-its-piston: the piston moved along its cylinder's axis to where that rod's ball now is.

In `8868-1 - Motorblock.ldr`, the line

```
1 8 -27.778 -9.494 30 0.707 0.707 0 -0.707 0.707 0 0 0 1 2851.dat
```

is read with its part at -25.908 -7.624 30.

### 8868-1: rod-line-1372-on-its-piston

Signed off by Erik, 2026-11-18.

The engine's six connecting rods 2852 turn on the crankshaft's pins and each ends in a ball, 40 LDU from its pin (the shape's 8-8sphe at 0 -40 0, as the shadow library has it), that sits in a piston 2851's socket, the piston's middle; each piston slides in its cylinder 2850a along the cylinder's axis. In the file two rods have their ball within 2.04 LDU of the piston's middle and are read in it; the other four miss by 3.0 (lines 1368 and 1378, the rods at z 30 and z 110 on the left bank), 4.6 (line 1372) and 4.5 LDU (line 1373), not along the cylinders' axes, so they aren't read in their pistons, the four pistons are driven by nothing, and each rod swings into its cylinder's wall at the first step: function 4 stops at once. Each crank pin is 1.21 LDU from its cylinder's axis, so a rod 40 long reaches it: this rod turned 3.86 degrees about its crank pin, with the piston at line 1382 moved 4.64 LDU along its cylinder, to 25.908 -7.624 70, so that its ball sits at the piston's middle and the crank's angle stays as drawn. The booklet's step 27 (its 28th scanned page, omr/instructions/8868-1/028.jpg, from https://lego.brickinstructions.com/en/lego_instructions/set/8868) puts the six rods on the crank pins (sub-steps 1 to 3), presses a piston onto each rod's ball (4), and puts the cylinders over the pistons (5 and 6).

In `8868-1 - Motorblock.ldr`, the line

```
1 7 -10 10 70 0.5 -0.866 0 0.866 0.5 0 0 0 1 2852.dat
```

is read with its part at -10 10 70, turned to 0.4406 -0.8977 0 0.8977 0.4406 0 0 0 1.

### 8868-1: piston-line-1382-on-its-rod

Signed off by Erik, 2026-11-18.

With rod-line-1372-on-its-piston: the piston moved along its cylinder's axis to where that rod's ball now is.

In `8868-1 - Motorblock.ldr`, the line

```
1 8 29.192 -10.908 70 0.707 -0.707 0 0.707 0.707 0 0 0 1 2851.dat
```

is read with its part at 25.908 -7.624 70.

### 8868-1: rod-line-1373-on-its-piston

Signed off by Erik, 2026-11-18.

The engine's six connecting rods 2852 turn on the crankshaft's pins and each ends in a ball, 40 LDU from its pin (the shape's 8-8sphe at 0 -40 0, as the shadow library has it), that sits in a piston 2851's socket, the piston's middle; each piston slides in its cylinder 2850a along the cylinder's axis. In the file two rods have their ball within 2.04 LDU of the piston's middle and are read in it; the other four miss by 3.0 (lines 1368 and 1378, the rods at z 30 and z 110 on the left bank), 4.6 (line 1372) and 4.5 LDU (line 1373), not along the cylinders' axes, so they aren't read in their pistons, the four pistons are driven by nothing, and each rod swings into its cylinder's wall at the first step: function 4 stops at once. Each crank pin is 1.21 LDU from its cylinder's axis, so a rod 40 long reaches it: this rod turned 1.74 degrees about its crank pin, with the piston at line 1385 moved 4.37 LDU along its cylinder, to -37.413 -19.129 70, so that its ball sits at the piston's middle and the crank's angle stays as drawn. The booklet's step 27 (its 28th scanned page, omr/instructions/8868-1/028.jpg, from https://lego.brickinstructions.com/en/lego_instructions/set/8868) puts the six rods on the crank pins (sub-steps 1 to 3), presses a piston onto each rod's ball (4), and puts the cylinders over the pistons (5 and 6).

In `8868-1 - Motorblock.ldr`, the line

```
1 7 -10 10 70 -0.707 0.707 0 0.707 0.707 0 0 0 -1 2852.dat
```

is read with its part at -10 10 70, turned to -0.7282 0.6853 0 0.6853 0.7282 0 0 0 -1.

### 8868-1: piston-line-1385-on-its-rod

Signed off by Erik, 2026-11-18.

With rod-line-1373-on-its-piston: the piston moved along its cylinder's axis to where that rod's ball now is.

In `8868-1 - Motorblock.ldr`, the line

```
1 8 -40.506 -22.222 70 0.707 0.707 0 -0.707 0.707 0 0 0 1 2851.dat
```

is read with its part at -37.413 -19.129 70.

### 8868-1: rod-line-1378-on-its-piston

Signed off by Erik, 2026-11-18.

The engine's six connecting rods 2852 turn on the crankshaft's pins and each ends in a ball, 40 LDU from its pin (the shape's 8-8sphe at 0 -40 0, as the shadow library has it), that sits in a piston 2851's socket, the piston's middle; each piston slides in its cylinder 2850a along the cylinder's axis. In the file two rods have their ball within 2.04 LDU of the piston's middle and are read in it; the other four miss by 3.0 (lines 1368 and 1378, the rods at z 30 and z 110 on the left bank), 4.6 (line 1372) and 4.5 LDU (line 1373), not along the cylinders' axes, so they aren't read in their pistons, the four pistons are driven by nothing, and each rod swings into its cylinder's wall at the first step: function 4 stops at once. Each crank pin is 1.21 LDU from its cylinder's axis, so a rod 40 long reaches it: this rod turned 1.12 degrees about its crank pin, with the piston at line 1386 moved 2.64 LDU along its cylinder, to -25.908 -7.624 110, so that its ball sits at the piston's middle and the crank's angle stays as drawn. The booklet's step 27 (its 28th scanned page, omr/instructions/8868-1/028.jpg, from https://lego.brickinstructions.com/en/lego_instructions/set/8868) puts the six rods on the crank pins (sub-steps 1 to 3), presses a piston onto each rod's ball (4), and puts the cylinders over the pistons (5 and 6).

In `8868-1 - Motorblock.ldr`, the line

```
1 7 10 10 110 -0.423 0.906 0 0.906 0.423 0 0 0 -1 2852.dat
```

is read with its part at 10 10 110, turned to -0.4406 0.8977 0 0.8977 0.4406 0 0 0 -1.

### 8868-1: piston-line-1386-on-its-rod

Signed off by Erik, 2026-11-18.

With rod-line-1378-on-its-piston: the piston moved along its cylinder's axis to where that rod's ball now is.

In `8868-1 - Motorblock.ldr`, the line

```
1 8 -27.778 -9.494 110 0.707 0.707 0 -0.707 0.707 0 0 0 1 2851.dat
```

is read with its part at -25.908 -7.624 110.

### 9396-1: left-inner-main-wheel

Signed off by Erik, 2026-11-14.

The file has the left main wheel's outer rim and tyre (p1200 42610, p1201 51011, at x -180) on nothing, but not its inner wheel or the tan long pin 32556 that carries both, which the right side has (p1197 at x 160, wheels p1198 and p1224 at x 180 and 140). The parts list on book 3 page 59 has 6 tyres, the file 5 (docs/audits/function-lists-batch-2.md, "Model file checks the orchestrator asked for"). Confidence medium-high (the audit). Added as the right side's mirror: the pin at x -160, as the right pin is placed; the inner rim and tyre at x -140, turned as the left outer ones are.

Added to the main model:

```
1 19 -160 18.2505 398.793 -1 0 0 0 0.896649 0.44326 0 0.44326 -0.896649 32556.dat
1 71 -140 18.2504 398.793 0 0 1 0.0214272 1 0 -1 0.0214272 0 42610.dat
1 256 -140 18.2504 398.793 0 0 1 0.0214272 1 0 -1 0.0214272 0 51011.dat
```

### 9396-1: tail-rotor-shaft-lower-axle

Signed off by orchestrator (decision 424), 2026-12-26.

The slanted shaft to the tail rotor is one straight shaft through both toggle joints: axle 3 (p1324 4519), joiner (p1325 59443) and axle 5.5 with stop (p1332 32209), with a bevel gear at each end, turning in the axle's hole of the two joints (p1326 and p1331, 87408); book 3 page 8, steps 1 to 5 and the drawing from above (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6015592.pdf#page=8). The file draws each joint on its own cross axle, the lower one (p1328) at y -160.036, z 938.811 and the upper one (p1337) at y -316.036, z 1050.81, but slants both halves by 35.50 degrees, where the line between those two axles slants by 35.68. So the two halves stand 0.59 LDU beside each other in one joiner, and one shaft would have to turn on two lines. Squared: each half, with its joint and gear, is turned by 0.176 degrees about its own cross axle on to the line between the two; no part moves more than 0.22 LDU, and the cross axles and the beams stay.

In `9396 - 9396-1.ldr` (p1324 4519), the line

```
1 71 0 -192.601 962.039 0 0 -1 -0.814115 0.580703 0 0.580703 0.814115 0 4519.dat
```

is read with its part at 0 -192.529 962.139, turned to 0 0 -1 -0.812326 0.583203 0 0.583203 0.812326 0.

### 9396-1: tail-rotor-shaft-joiner

Signed off by orchestrator (decision 424), 2026-12-26.

With tail-rotor-shaft-lower-axle.

In `9396 - 9396-1.ldr` (p1325 59443), the line

```
1 71 0 -217.024 979.46 1 0 0 0 0.580703 -0.814115 0 0.814115 0.580703 59443.DAT
```

is read with its part at 0 -216.899 979.635, turned to 1 0 0 0 0.583203 -0.812326 0 0.812326 0.583203.

### 9396-1: tail-rotor-shaft-lower-bearing

Signed off by orchestrator (decision 424), 2026-12-26.

With tail-rotor-shaft-lower-axle.

In `9396 - 9396-1.ldr` (p1326 87408), the line

```
1 0 0 -200.742 967.847 0 0 1 0.580703 -0.814115 0 0.814115 0.580703 0 87408.dat
```

is read with its part at 0 -200.653 967.972, turned to 0 0 1 0.583203 -0.812326 0 0.812326 0.583203 0.

### 9396-1: tail-rotor-shaft-lower-gear

Signed off by orchestrator (decision 424), 2026-12-26.

With tail-rotor-shaft-lower-axle.

In `9396 - 9396-1.ldr` (p1327 6589), the line

```
1 19 0 -182.017 954.49 -1 0 0 0 0.580703 0.814115 0 0.814115 -0.580703 6589.dat
```

is read with its part at 0 -181.969 954.558, turned to -1 0 0 0 0.583203 0.812326 0 0.812326 -0.583203.

### 9396-1: tail-rotor-shaft-upper-bearing

Signed off by orchestrator (decision 424), 2026-12-26.

With tail-rotor-shaft-lower-axle.

In `9396 - 9396-1.ldr` (p1331 87408), the line

```
1 0 0 -275.33 1021.78 0 0 1 -0.580703 0.814115 0 -0.814115 -0.580703 0 87408.dat
```

is read with its part at 0 -275.419 1021.655, turned to 0 0 1 -0.583203 0.812326 0 -0.812326 -0.583203 0.

### 9396-1: tail-rotor-shaft-upper-axle

Signed off by orchestrator (decision 424), 2026-12-26.

With tail-rotor-shaft-lower-axle.

In `9396 - 9396-1.ldr` (p1332 32209), the line

```
1 72 0 -261.49 1011.9 0 0 1 0.814115 0.580703 0 -0.580703 0.814115 0 32209.dat
```

is read with its part at 0 -261.61 1011.732, turned to 0 0 1 0.812326 0.583203 0 -0.583203 0.812326 0.

### 9396-1: tail-rotor-shaft-upper-gear

Signed off by orchestrator (decision 424), 2026-12-26.

With tail-rotor-shaft-lower-axle.

In `9396 - 9396-1.ldr` (p1333 32270), the line

```
1 0 0 -299.754 1039.2 -1 0 0 0 0.580703 0.814115 0 0.814115 -0.580703 32270.dat
```

is read with its part at 0 -299.79 1039.15, turned to -1 0 0 0 0.583203 0.812326 0 0.812326 -0.583203.

### 9397-1: plough-link-beam-level

Signed off by Erik, 2026-11-18.

Book #1 builds the plough lift as a double parallelogram, steps 36 to 40 (pages 73 to 77; step 37, page 74, https://www.lego.com/cdn/product-assets/product.bi.additional.extra.pdf/9397_X_9397%20Container%20Truck%20with%20Snowplow%20%231.pdf#page=74): two yellow L-beams (p486, p496 32526) turn on a pin (p487) in the frame beam p493 32524, two yellow 5L beams (p491, p495 32316) turn on the axle p461 in the same frame beam two holes away (80 LDU), and in step 37 a grey 5L beam (p489 32316) joins the middle hole of each, with a blue pin at each end (p490, p492). The plough hangs from the L-beams’ corners and the 5L beams’ ends (p488 and p716). With every pin in a hole the frame beam, the two arms and the grey link are a parallelogram, so the link lies parallel to the frame beam. In the file the grey link is tipped 0.09 degrees and its pin p490 is drawn 0.10 LDU from the L-beam’s middle hole, so the L-beam reads 40.1 LDU from its pivot to the link and the 5L beam 40.0: the two loops disagree and lock each other, the small actuator’s rod and the plough’s drive shaft (body 52) with them. The motor reaches the plough only on play, and play’s cheapest motion slides the drive shaft p134 3705 and the axle p95 3708 a hair along their axes, each at the end of its slide as built, so the control stops at 0.07 radians on that limit (function 3, control-jammed). Placed in the hole, with the link parallel, the drive shaft turns exactly: function 3 works, the control turns 1.5 radians each way.

In `9397 - 9397B.ldr` (p489 32316), the line

```
1 71 0 -83.3579 -529.921 0 -1 0 -0.00154135 0 1 -1 0 -0.00154135 32316.dat
```

is read with its part at 0 -83.3547 -529.8725, turned to 0 -1 0 -0.000337 0 1 -1 0 -0.000337.

### 9397-1: plough-link-pin-in-its-hole

Signed off by Erik, 2026-11-18.

With plough-link-beam-level: the pin p490 placed in the L-beam p486’s middle hole, 40 LDU from its pivot p487 along the beam (page 74, https://www.lego.com/cdn/product-assets/product.bi.additional.extra.pdf/9397_X_9397%20Container%20Truck%20with%20Snowplow%20%231.pdf#page=74), where the grey link’s end then is.

In `9397 - 9397B.ldr` (p490 32556), the line

```
1 1 0 -43.3579 -529.982 -1 0 0 0 0.497122 0.867869 0 0.867869 -0.497122 32556.dat
```

is read with its part at 0 -43.3514 -529.886.

### 10194-1: rear-driver-in-line

Signed off by orchestrator (decision 424), 2026-12-23.

The rear driver (85489a, the flanged driving wheel) stands 5 LDU further out than every other wheel on its side: z 54.97, where the front driver's is 49.97 in the same file and the middle one's too. The three crank pins on that side (3673) all stand at z 59.97 or 59.98 and the side rod (40490) at 69.97, so the rear wheel is 5 LDU into its own pin and the other two are not; and the wheel across from it on the same axle stands at -49.78, so its two flanges are 104.75 LDU apart where the front pair's are 99.74. Booklet 4611661 pages 50 and 51 (steps 48 and 49) push the four flanged drivers on alike. It is moved in line with the front driver.

In `10194 - locomotive.ldr`, the line

```
1 0 -85 -46 54.97 -1 0 0 0 1 0 0 0 -1 85489A.DAT
```

is read with its part at -85 -46 49.97.

### 10194-1: rear-drivers-traction-band

Signed off by orchestrator (decision 424), 2026-12-23.

The rear driver's traction band (85544), which sits on that wheel: it goes with it, to where the front driver's band stands on its own wheel (z 49.47).

In `10194 - locomotive.ldr`, the line

```
1 324 -85 -46 54.47 -1 0 0 0 1 0 0 0 -1 85544.DAT
```

is read with its part at -85 -46 49.47.

### 41999-1: shock-absorbers-the-file-lacks

Signed off by Erik, 2026-11-15.

The four shock absorbers are LDCad springs in the OMR file (41999 - step70-9-shock.ldr and 41999 - step70-9-shock2.ldr, each placed twice, in 41999 - step70.ldr and 41999 - step72.ldr) with no part lines: only !LDCAD SPRING_CAP metas, which name the cylinder 2909 at y 50, the rod 2910 at y 170, and the pins 43093 and 2780 at their ends. LDCad draws those parts; no other reader sees them, so the model has no shock absorbers, and each axle hangs on its links alone. The booklet fits them at step 70 (book 2, page 25, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6064367.pdf#page=25), whose inset shows the two shock absorbers on the sub-assembly. Added: the four caps of each spring, placed as the metas say, in the main model's coordinates (colour 16 takes the spring's 14). Decision 30.

Added to the main model:

```
1 14 -60 -120.155 -260.322 1 0 0 0 1 0.008 0 -0.008 1 2909.dat
1 1 -80 -160.075 -250.002 0 0 1 -0.008 1 0 -1 -0.008 0 43093.dat
1 0 -60 -0.155 -261.282 1 0 0 0 1 0.008 0 -0.008 1 2910.dat
1 0 -60 -0.235 -271.282 0 0 -1 0.008 1 0 1 -0.008 0 2780.dat
1 14 60 -120.155 -260.322 -1 0 0 0 1 -0.008 0 -0.008 -1 2909.dat
1 1 80 -160.075 -250.002 0 0 1 -0.008 1 0 -1 -0.008 0 43093.dat
1 0 60 -0.155 -261.282 -1 0 0 0 1 -0.008 0 -0.008 -1 2910.dat
1 0 60 -0.235 -271.282 0 0 -1 0.008 1 0 1 -0.008 0 2780.dat
1 14 60 -120.155 260.322 -1 0 0 0 1 0.008 0 0.008 -1 2909.dat
1 1 80 -160.075 250.002 0 0 -1 -0.008 1 0 1 0.008 0 43093.dat
1 0 60 -0.155 261.282 -1 0 0 0 1 0.008 0 0.008 -1 2910.dat
1 0 60 -0.235 271.282 0 0 1 0.008 1 0 -1 0.008 0 2780.dat
1 14 -60 -120.155 260.322 1 0 0 0 1 -0.008 0 0.008 1 2909.dat
1 1 -80 -160.075 250.002 0 0 -1 -0.008 1 0 1 0.008 0 43093.dat
1 0 -60 -0.155 261.282 1 0 0 0 1 -0.008 0 0.008 1 2910.dat
1 0 -60 -0.235 271.282 0 0 1 0.008 1 0 -1 0.008 0 2780.dat
```

### 41999-1: steering-shaft-on-its-axles-line

Signed off by orchestrator (decision 424), 2026-12-23.

Steps 20 and 21 (book 1, pages 22 and 23, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6064360.pdf#page=22, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6064360.pdf#page=23) push a jointed shaft into each side of the steering servo; each runs into an axle's middle. The file draws the shaft (99008, with its yoke 62520) level, while each axle hangs 7.01 degrees tilted about the ball joint at the same place, so the shaft cuts the axle's bearing 32034, its ball 92911 and its 12 tooth gear 32270 and jams the steering. Turned about the joint's middle onto the axle's line, it cuts none of them. The submodel is placed twice, once for each axle.

In `41999 - step20-2.ldr`, the line

```
1 19 0 0 -50 0 0 -1 0 1 0 1 0 0 99008.dat
```

is read with its part at 0 -6.104 -49.626, turned to 0 0 -1 0.12208 0.99252 0 0.99252 -0.12208 0.

### 41999-1: steering-shafts-yoke-with-it

Signed off by orchestrator (decision 424), 2026-12-23.

The yoke at the shaft's end, turned with it about the joint's middle (see steering-shaft-on-its-axles-line).

In `41999 - step20-2.ldr`, the line

```
1 71 0 0 0 0 -1 0 -1 0 0 0 0 -1 62520.dat
```

is read with its part at 0 0 0, turned to 0 -1 0 -0.99252 0 -0.12208 0.12208 0 -0.99252.

### 41999-1: steering-servo-the-file-lacks

Signed off by orchestrator (decision 424), 2026-12-23.

Step 20 (book 1, page 22, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6064360.pdf#page=22) shows the servo in the frame, a jointed shaft going into its side. The file names it only as the start cap of its cable's LDCad path (41999 - step5-motor.ldr) and places no such part. Added where that path starts; it crosses only the pins and axles in its own holes and outputs (6558, 2780, 32062, 4519).

Added to the main model:

```
1 71 0 0 -70 1 0 0 0 1 0 0 0 1 99498.dat
```

### 41999-1: xl-motors-the-file-lacks

Signed off by orchestrator (decision 424), 2026-12-23.

Step 48 (book 1, pages 77 and 78, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6064360.pdf#page=77, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6064360.pdf#page=78) and step 61 (book 2, pages 10 and 11, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6064367.pdf#page=10, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6064367.pdf#page=11) give each axle an XL motor with a 3 long beam on two pins, an axle and a 12 tooth gear. The file names the motors only as the start caps of their cables' LDCad paths (41999 - step48-motor.ldr, 41999 - step61-motor.ldr) and places no such parts, so each beam (p364, p437) is fastened to nothing and turns with the axle. Added where those paths start; each crosses only the pins in its own holes (32054, 2780).

Added to the main model:

```
1 71 0 -14.062 -333.313 1 0 0 0 0.993 -0.122 0 0.122 0.993 99499.dat
1 71 0 -14.062 333.313 -1 0 0 0 0.993 -0.122 0 -0.122 -0.993 99499.dat
```

### 42000-1: right-rear-driver-in-its-hub

Signed off by Erik, 2026-11-18.

The right rear hub: the booklet clicks the steering wheel bearing 11950 onto the portal hub 92909 and puts the wheel spindle axle driver 32494 into the hub's middle, its ball in the hub's socket, and an axle 6 into the driver, for both rear wheels (book 1, page 64, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6037210.pdf#page=64). The socket's middle is 30 LDU in along the hub's axis (the shadow library's 92909); in the seven other sets with this pair (42029, 42037, 42039, 42056, 42077, 42096, 42125) every driver's ball is there, and here both are 5 LDU short of it, so the ball isn't read in its socket: the driver and its half shaft are joined to nothing at the wheel, the wheel isn't driven by them, and they meet the bearing at the first step of a turn (functions 4 and 5). Moved 5 LDU along the hub's axis into the socket, with its turn as drawn.

In `42000 - 42000.L3B.ldr` (p351 32494), the line

```
1 72 225 -60 640 0 0 -1 -1 0 0 0 1 0 32494.dat
```

is read with its part at 220 -60 640.

### 42000-1: left-rear-driver-in-its-hub

Signed off by Erik, 2026-11-18.

The left rear hub: the booklet clicks the steering wheel bearing 11950 onto the portal hub 92909 and puts the wheel spindle axle driver 32494 into the hub's middle, its ball in the hub's socket, and an axle 6 into the driver, for both rear wheels (book 1, page 64, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6037210.pdf#page=64). The socket's middle is 30 LDU in along the hub's axis (the shadow library's 92909); in the seven other sets with this pair (42029, 42037, 42039, 42056, 42077, 42096, 42125) every driver's ball is there, and here both are 5 LDU short of it, so the ball isn't read in its socket: the driver and its half shaft are joined to nothing at the wheel, the wheel isn't driven by them, and they meet the bearing at the first step of a turn (functions 4 and 5). Moved 5 LDU along the hub's axis into the socket, with its turn as drawn; with right-rear-driver-in-its-hub.

In `42000 - 42000.L3B.ldr` (p356 32494), the line

```
1 72 -225 -60 640 0 0 1 -1 0 0 0 -1 0 32494.dat
```

is read with its part at -220 -60 640.

### 42000-1: left-front-rocker-p559

Signed off by Erik, 2026-11-18.

The file draws each front pushrod in a pose its parts cannot take. The pushrod is a 9L steering link 32293, rigid, 160 LDU between its two ball sockets. Its first socket is on the rocker's axle towball 2736, and its other should be on the towball pin 6628 in the wishbone's cross block. Those two balls are drawn 154.4 LDU apart, so the far socket lies 6.8 LDU off its ball, nothing joins it, and the rod swings into the parts beside it at once (function 4). The wishbone and its towball sit on the grid, as built. The rocker, which turns on its upright axle and carries the shock absorber's cylinder, is drawn at a chosen angle. Turned 8.9 degrees about that axle, its ball lies 160 LDU from the towball, and the shock (rod 4254 in cylinder 4255, travel 90 to 110 LDU by its part data) shortens from 100 to 93.8, inside its travel. The rear shocks are drawn at 100. Book 2, steps 17 and 18 (pages 15 and 16, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6037212.pdf#page=15) show the pushrods on both balls. Moved: the rocker's eight parts turned about its axle, the pushrod set on the turned ball and aimed at the towball, and the shock's cylinder set on its eye on the rocker and aimed at the rod's eye.

In `42000 - 42000.L3B.ldr` (p559 32056.dat), the line

```
1 0 -60 -85 -260 0 0 1 0 1 0 -1 0 0 32056.dat
```

is read with its part at -60 -85 -260, turned to 0.1547 0 0.988 0 1 0 -0.988 0 0.1547.

### 42000-1: left-front-rocker-p560

Signed off by Erik, 2026-11-18.

With left-front-rocker-p559: another of the left rocker's parts, turned with it.

In `42000 - 42000.L3B.ldr` (p560 2736.dat), the line

```
1 71 -60 -90 -300 0 0 1 1 0 0 0 1 0 2736.dat
```

is read with its part at -53.8116 -90 -299.5184, turned to 0 -0.1547 0.988 1 0 0 0 0.988 0.1547.

### 42000-1: left-front-rocker-p561

Signed off by Erik, 2026-11-18.

With left-front-rocker-p559: another of the left rocker's parts, turned with it.

In `42000 - 42000.L3B.ldr` (p561 32056.dat), the line

```
1 0 -60 -75 -260 0 0 1 0 1 0 -1 0 0 32056.dat
```

is read with its part at -60 -75 -260, turned to 0.1547 0 0.988 0 1 0 -0.988 0 0.1547.

### 42000-1: left-front-rocker-p562

Signed off by Erik, 2026-11-18.

With left-front-rocker-p559: another of the left rocker's parts, turned with it.

In `42000 - 42000.L3B.ldr` (p562 2780.dat), the line

```
1 0 -40 -90 -260 0 0 1 -1 0 0 0 -1 0 2780.dat
```

is read with its part at -40.2408 -90 -256.9058, turned to 0 0.1547 0.988 -1 0 0 0 -0.988 0.1547.

### 42000-1: left-front-rocker-p563

Signed off by Erik, 2026-11-18.

With left-front-rocker-p559: another of the left rocker's parts, turned with it.

In `42000 - 42000.L3B.ldr` (p563 32523.dat), the line

```
1 15 -40 -100 -260 0 0 1 0 1 0 -1 0 0 32523.dat
```

is read with its part at -40.2408 -100 -256.9058, turned to 0.1547 0 0.988 0 1 0 -0.988 0 0.1547.

### 42000-1: left-front-rocker-p564

Signed off by Erik, 2026-11-18.

With left-front-rocker-p559: another of the left rocker's parts, turned with it.

In `42000 - 42000.L3B.ldr` (p564 87083.dat), the line

```
1 72 -20 -90 -260 0 0 1 -1 0 0 0 -1 0 87083.dat
```

is read with its part at -20.4816 -90 -253.8116, turned to 0 0.1547 0.988 -1 0 0 0 -0.988 0.1547.

### 42000-1: left-front-rocker-p568

Signed off by Erik, 2026-11-18.

With left-front-rocker-p559: another of the left rocker's parts, turned with it.

In `42000 - 42000.L3B.ldr` (p568 3713.dat), the line

```
1 71 -20 -60 -260 -1 0 0 0 0 -1 0 -1 0 3713.dat
```

is read with its part at -20.4816 -60 -253.8116, turned to -0.988 0.1547 0 0 0 -1 -0.1547 -0.988 0.

### 42000-1: left-front-rocker-p569

Signed off by Erik, 2026-11-18.

With left-front-rocker-p559: another of the left rocker's parts, turned with it.

In `42000 - 42000.L3B.ldr` (p569 87083.dat), the line

```
1 72 -60 -90 -260 0 0 -1 1 0 0 0 -1 0 87083.dat
```

is read with its part at -60 -90 -260, turned to 0 0.1547 -0.988 1 0 0 0 -0.988 -0.1547.

### 42000-1: left-front-pushrod-p571

Signed off by Erik, 2026-11-18.

With left-front-rocker-p559: the left pushrod, its first socket on the turned rocker's ball, aimed at the towball 160 LDU away.

In `42000 - 42000.L3B.ldr` (p571 32293.dat), the line

```
1 0 -60 -102 -300 0.112646 0.382683 -0.916993 -0.0466595 0.923878 0.379831 0.993152 0 0.121869 32293.dat
```

is read with its part at -53.8116 -102 -299.5184, turned to 0.1127 0.3903 -0.9137 -0.0467 0.9207 0.3875 0.9925 -0.001 0.122.

### 42000-1: left-front-shock-cylinder-p566

Signed off by Erik, 2026-11-18.

With left-front-rocker-p559: the left shock's cylinder, its eye on the turned rocker, aimed at its rod's eye, 93.8 LDU away.

In `42000 - 42000.L3B.ldr` (p566 4255.dat), the line

```
1 14 -20 -120 -260 1 0 0 0 0 -1 0 1 0 4255.dat
```

is read with its part at -20.4816 -120 -253.8116, turned to 1 0.0051 0 0 0 -1 -0.0051 1 0.

### 42000-1: right-front-rocker-p573

Signed off by Erik, 2026-11-18.

The file draws each front pushrod in a pose its parts cannot take. The pushrod is a 9L steering link 32293, rigid, 160 LDU between its two ball sockets. Its first socket is on the rocker's axle towball 2736, and its other should be on the towball pin 6628 in the wishbone's cross block. Those two balls are drawn 154.4 LDU apart, so the far socket lies 6.8 LDU off its ball, nothing joins it, and the rod swings into the parts beside it at once (function 4). The wishbone and its towball sit on the grid, as built. The rocker, which turns on its upright axle and carries the shock absorber's cylinder, is drawn at a chosen angle. Turned 8.9 degrees about that axle, its ball lies 160 LDU from the towball, and the shock (rod 4254 in cylinder 4255, travel 90 to 110 LDU by its part data) shortens from 100 to 93.8, inside its travel. The rear shocks are drawn at 100. Book 2, steps 17 and 18 (pages 15 and 16, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6037212.pdf#page=15) show the pushrods on both balls. Moved: the rocker's eight parts turned about its axle, the pushrod set on the turned ball and aimed at the towball, and the shock's cylinder set on its eye on the rocker and aimed at the rod's eye.

In `42000 - 42000.L3B.ldr` (p573 32056.dat), the line

```
1 0 60 -85 -260 0 0 -1 0 -1 0 -1 0 0 32056.dat
```

is read with its part at 60 -85 -260, turned to -0.1547 0 -0.988 0 -1 0 -0.988 0 0.1547.

### 42000-1: right-front-rocker-p574

Signed off by Erik, 2026-11-18.

With right-front-rocker-p573: another of the right rocker's parts, turned with it.

In `42000 - 42000.L3B.ldr` (p574 2736.dat), the line

```
1 71 60 -90 -300 0 0 1 1 0 0 0 1 0 2736.dat
```

is read with its part at 53.8116 -90 -299.5184, turned to 0 0.1547 0.988 1 0 0 0 0.988 -0.1547.

### 42000-1: right-front-rocker-p575

Signed off by Erik, 2026-11-18.

With right-front-rocker-p573: another of the right rocker's parts, turned with it.

In `42000 - 42000.L3B.ldr` (p575 32056.dat), the line

```
1 0 60 -75 -260 0 0 -1 0 -1 0 -1 0 0 32056.dat
```

is read with its part at 60 -75 -260, turned to -0.1547 0 -0.988 0 -1 0 -0.988 0 0.1547.

### 42000-1: right-front-rocker-p576

Signed off by Erik, 2026-11-18.

With right-front-rocker-p573: another of the right rocker's parts, turned with it.

In `42000 - 42000.L3B.ldr` (p576 2780.dat), the line

```
1 0 40 -90 -260 0 1 0 -1 0 0 0 0 1 2780.dat
```

is read with its part at 40.2408 -90 -256.9058, turned to 0 0.988 0.1547 -1 0 0 0 -0.1547 0.988.

### 42000-1: right-front-rocker-p577

Signed off by Erik, 2026-11-18.

With right-front-rocker-p573: another of the right rocker's parts, turned with it.

In `42000 - 42000.L3B.ldr` (p577 3713.dat), the line

```
1 71 20 -60 -260 -1 0 0 0 0 -1 0 -1 0 3713.dat
```

is read with its part at 20.4816 -60 -253.8116, turned to -0.988 -0.1547 0 0 0 -1 0.1547 -0.988 0.

### 42000-1: right-front-rocker-p578

Signed off by Erik, 2026-11-18.

With right-front-rocker-p573: another of the right rocker's parts, turned with it.

In `42000 - 42000.L3B.ldr` (p578 87083.dat), the line

```
1 72 20 -90 -260 0 0 1 -1 0 0 0 -1 0 87083.dat
```

is read with its part at 20.4816 -90 -253.8116, turned to 0 -0.1547 0.988 -1 0 0 0 -0.988 -0.1547.

### 42000-1: right-front-rocker-p579

Signed off by Erik, 2026-11-18.

With right-front-rocker-p573: another of the right rocker's parts, turned with it.

In `42000 - 42000.L3B.ldr` (p579 87083.dat), the line

```
1 72 60 -90 -260 0 0 -1 1 0 0 0 -1 0 87083.dat
```

is read with its part at 60 -90 -260, turned to 0 -0.1547 -0.988 1 0 0 0 -0.988 0.1547.

### 42000-1: right-front-rocker-p581

Signed off by Erik, 2026-11-18.

With right-front-rocker-p573: another of the right rocker's parts, turned with it.

In `42000 - 42000.L3B.ldr` (p581 32523.dat), the line

```
1 15 40 -100 -260 0 0 -1 0 1 0 1 0 0 32523.dat
```

is read with its part at 40.2408 -100 -256.9058, turned to 0.1547 0 -0.988 0 1 0 0.988 0 0.1547.

### 42000-1: right-front-pushrod-p580

Signed off by Erik, 2026-11-18.

With right-front-rocker-p573: the right pushrod, its first socket on the turned rocker's ball, aimed at the towball 160 LDU away.

In `42000 - 42000.L3B.ldr` (p580 32293.dat), the line

```
1 0 60 -102 -300 0.104635 -0.382683 0.917941 0.0433411 0.923879 0.380223 -0.994178 0 0.113203 32293.dat
```

is read with its part at 53.8116 -102 -299.5184, turned to 0.1127 -0.3903 0.9137 0.0467 0.9207 0.3875 -0.9925 -0.001 0.122.

### 42000-1: right-front-shock-cylinder-p582

Signed off by Erik, 2026-11-18.

With right-front-rocker-p573: the right shock's cylinder, its eye on the turned rocker, aimed at its rod's eye, 93.8 LDU away.

In `42000 - 42000.L3B.ldr` (p582 4255.dat), the line

```
1 14 20 -120 -260 1 0 0 0 0 -1 0 1 0 4255.dat
```

is read with its part at 20.4816 -120 -253.8116, turned to 1 -0.0051 0 0 0 -1 0.0051 1 0.

### 42006-1: stick-shaft-driver-into-cup-p395

Signed off by orchestrator (decision 424), 2026-12-08.

Booklet 1, steps 8 to 11, pages 52 and 53 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6037216.pdf#page=53): each CV joint's driver (32494) at the boom's base is plugged into its cup (92906), whose 12 tooth bevel the pivot's idler drives. In the file the stick drive's shaft (driver, axles, joiner, up to the universal joint p465 62520) lies with its driver's ball 28.3 LDU from the cup p393 92906's middle, so no ball joint is read and the drive stops at the pivot (function 3). The shaft turned 5.285 degrees about the universal joint p465 62520's centre, which stays where it is, puts the ball 2.06 LDU from the cup's middle, along the shaft (its length as built).

In `42006 - 42006.L3B.ldr` (p395 32494), the line

```
1 71 -19.0635 -241.5 -198.477 0.888906 -0.453342 0.0657819 -0.107713 -0.346421 -0.931875 0.445246 0.821263 -0.356766 32494.dat
```

is read with its part at -18.879251 -252.74643 -172.701599, turned to 0.891669 -0.447971 0.065178 -0.146286 -0.421395 -0.895002 0.4284 0.78851 -0.441276.

### 42006-1: stick-shaft-driver-into-cup-p462

Signed off by orchestrator (decision 424), 2026-12-08.

Booklet 1, steps 8 to 11, pages 52 and 53 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6037216.pdf#page=53): each CV joint's driver (32494) at the boom's base is plugged into its cup (92906), whose 12 tooth bevel the pivot's idler drives. In the file the stick drive's shaft (driver, axles, joiner, up to the universal joint p465 62520) lies with its driver's ball 28.3 LDU from the cup p393 92906's middle, so no ball joint is read and the drive stops at the pivot (function 3). The shaft turned 5.285 degrees about the universal joint p465 62520's centre, which stays where it is, puts the ball 2.06 LDU from the cup's middle, along the shaft (its length as built).

In `42006 - 42006.L3B.ldr` (p462 3707), the line

```
1 0 -12.1564 -339.346 -235.938 -0.0657819 0.0812339 -0.994522 0.931875 0.361355 -0.0321222 0.356766 -0.928883 -0.0994704 3707.dat
```

is read with its part at -12.035584 -346.72067 -219.036043, turned to -0.065178 0.075216 -0.995035 0.895002 0.445364 -0.02496 0.441276 -0.892184 -0.096346.

### 42006-1: stick-shaft-driver-into-cup-p463

Signed off by orchestrator (decision 424), 2026-12-08.

Booklet 1, steps 8 to 11, pages 52 and 53 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6037216.pdf#page=53): each CV joint's driver (32494) at the boom's base is plugged into its cup (92906), whose 12 tooth bevel the pivot's idler drives. In the file the stick drive's shaft (driver, axles, joiner, up to the universal joint p465 62520) lies with its driver's ball 28.3 LDU from the cup p393 92906's middle, so no ball joint is read and the drive stops at the pivot (function 3). The shaft turned 5.285 degrees about the universal joint p465 62520's centre, which stays where it is, puts the ball 2.06 LDU from the cup's middle, along the shaft (its length as built).

In `42006 - 42006.L3B.ldr` (p463 59443), the line

```
1 72 -6.89379 -413.896 -264.479 0.994522 0.0812339 -0.0657819 0.0321222 0.361355 0.931875 0.0994704 -0.928883 0.356766 59443.dat
```

is read with its part at -6.821299 -418.32082 -254.337827, turned to 0.995035 0.075216 -0.065178 0.02496 0.445364 0.895002 0.096346 -0.892184 0.441276.

### 42006-1: stick-shaft-driver-into-cup-p464

Signed off by orchestrator (decision 424), 2026-12-08.

Booklet 1, steps 8 to 11, pages 52 and 53 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6037216.pdf#page=53): each CV joint's driver (32494) at the boom's base is plugged into its cup (92906), whose 12 tooth bevel the pivot's idler drives. In the file the stick drive's shaft (driver, axles, joiner, up to the universal joint p465 62520) lies with its driver's ball 28.3 LDU from the cup p393 92906's middle, so no ball joint is read and the drive stops at the pivot (function 3). The shaft turned 5.285 degrees about the universal joint p465 62520's centre, which stays where it is, puts the ball 2.06 LDU from the cup's middle, along the shaft (its length as built).

In `42006 - 42006.L3B.ldr` (p464 32209), the line

```
1 72 -3.14428 -467.013 -284.815 0.0657819 0.0812339 0.994522 -0.931875 0.361355 0.0321222 -0.356766 -0.928883 0.0994704 32209.dat
```

is read with its part at -3.106224 -469.336003 -279.490894, turned to 0.065178 0.075216 0.995035 -0.895002 0.445364 0.02496 -0.441276 -0.892184 0.096346.

### 42006-1: stick-shaft-driver-into-cup-p465

Signed off by orchestrator (decision 424), 2026-12-08.

Booklet 1, steps 8 to 11, pages 52 and 53 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6037216.pdf#page=53): each CV joint's driver (32494) at the boom's base is plugged into its cup (92906), whose 12 tooth bevel the pivot's idler drives. In the file the stick drive's shaft (driver, axles, joiner, up to the universal joint p465 62520) lies with its driver's ball 28.3 LDU from the cup p393 92906's middle, so no ball joint is read and the drive stops at the pivot (function 3). The shaft turned 5.285 degrees about the universal joint p465 62520's centre, which stays where it is, puts the ball 2.06 LDU from the cup's middle, along the shaft (its length as built).

In `42006 - 42006.L3B.ldr` (p465 62520), the line

```
1 71 1 -525.721 -307.291 0.994522 0.0812339 -0.0657819 0.0321222 0.361355 0.931875 0.0994704 -0.928883 0.356766 62520.dat
```

is read with its part at 1 -525.721 -307.291, turned to 0.995035 0.075216 -0.065178 0.02496 0.445364 0.895002 0.096346 -0.892184 0.441276.

### 42006-1: stick-shaft-driver-into-cup-p467

Signed off by orchestrator (decision 424), 2026-12-08.

Booklet 1, steps 8 to 11, pages 52 and 53 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6037216.pdf#page=53): each CV joint's driver (32494) at the boom's base is plugged into its cup (92906), whose 12 tooth bevel the pivot's idler drives. In the file the stick drive's shaft (driver, axles, joiner, up to the universal joint p465 62520) lies with its driver's ball 28.3 LDU from the cup p393 92906's middle, so no ball joint is read and the drive stops at the pivot (function 3). The shaft turned 5.285 degrees about the universal joint p465 62520's centre, which stays where it is, puts the ball 2.06 LDU from the cup's middle, along the shaft (its length as built).

In `42006 - 42006.L3B.ldr` (p467 62519), the line

```
1 71 1 -525.721 -307.291 0.994522 0 -0.104529 0.0321222 0.951611 0.305622 0.0994704 -0.307306 0.946398 62519.dat
```

is read with its part at 1 -525.721 -307.291, turned to 0.995035 -0.003318 -0.099472 0.02496 0.975824 0.217129 0.096346 -0.218534 0.971062.

### 42006-1: grab-shaft-driver-into-cup-p411

Signed off by orchestrator (decision 424), 2026-12-08.

Booklet 1, steps 8 to 11, pages 52 and 53 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6037216.pdf#page=53): each CV joint's driver (32494) at the boom's base is plugged into its cup (92906), whose 12 tooth bevel the pivot's idler drives. In the file the grab drive's shaft (driver, axles, joiner, up to the universal joint p434 62520) lies with its driver's ball 2.50 LDU from the cup p410 92906's middle, so no ball joint is read and the drive stops at the pivot (function 4). The shaft turned 0.512 degrees about the universal joint p434 62520's centre, which stays where it is, puts the ball 1.67 LDU from the cup's middle, along the shaft (its length as built).

In `42006 - 42006.L3B.ldr` (p411 32494), the line

```
1 71 20.0928 -253.214 -171.477 0.00935558 -0.996341 -0.0931355 -0.648393 0.0648959 -0.758536 0.761247 0.0675263 -0.64494 32494.dat
```

is read with its part at 20.831684 -252.187386 -172.803862, turned to 0.010128 -0.995989 -0.09674 -0.642198 0.067714 -0.763544 0.766471 0.069903 -0.638468.

### 42006-1: grab-shaft-driver-into-cup-p431

Signed off by orchestrator (decision 424), 2026-12-08.

Booklet 1, steps 8 to 11, pages 52 and 53 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6037216.pdf#page=53): each CV joint's driver (32494) at the boom's base is plugged into its cup (92906), whose 12 tooth bevel the pivot's idler drives. In the file the grab drive's shaft (driver, axles, joiner, up to the universal joint p434 62520) lies with its driver's ball 2.50 LDU from the cup p410 92906's middle, so no ball joint is read and the drive stops at the pivot (function 4). The shaft turned 0.512 degrees about the universal joint p434 62520's centre, which stays where it is, puts the ball 1.67 LDU from the cup's middle, along the shaft (its length as built).

In `42006 - 42006.L3B.ldr` (p431 59443), the line

```
1 72 12.1763 -317.69 -226.297 -0.994522 -0.0474549 -0.0931355 0.0400013 0.6504 -0.758538 0.0965717 -0.758108 -0.644938 59443.dat
```

is read with its part at 12.608817 -317.089059 -227.0737, turned to -0.994141 -0.048214 -0.09674 0.043053 0.644317 -0.763546 0.099144 -0.763237 -0.638466.

### 42006-1: grab-shaft-driver-into-cup-p432

Signed off by orchestrator (decision 424), 2026-12-08.

Booklet 1, steps 8 to 11, pages 52 and 53 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6037216.pdf#page=53): each CV joint's driver (32494) at the boom's base is plugged into its cup (92906), whose 12 tooth bevel the pivot's idler drives. In the file the grab drive's shaft (driver, axles, joiner, up to the universal joint p434 62520) lies with its driver's ball 2.50 LDU from the cup p410 92906's middle, so no ball joint is read and the drive stops at the pivot (function 4). The shaft turned 0.512 degrees about the universal joint p434 62520's centre, which stays where it is, puts the ball 1.67 LDU from the cup's middle, along the shaft (its length as built).

In `42006 - 42006.L3B.ldr` (p432 4519), the line

```
1 71 14.9703 -294.934 -206.948 -0.0931355 -0.0474549 0.994522 -0.758538 0.6504 -0.0400013 -0.644938 -0.758108 -0.0965717 4519.dat
```

is read with its part at 15.510948 -294.182815 -207.918873, turned to -0.09674 -0.048214 0.994141 -0.763546 0.644317 -0.043053 -0.638466 -0.763237 -0.099144.

### 42006-1: grab-shaft-driver-into-cup-p433

Signed off by orchestrator (decision 424), 2026-12-08.

Booklet 1, steps 8 to 11, pages 52 and 53 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6037216.pdf#page=53): each CV joint's driver (32494) at the boom's base is plugged into its cup (92906), whose 12 tooth bevel the pivot's idler drives. In the file the grab drive's shaft (driver, axles, joiner, up to the universal joint p434 62520) lies with its driver's ball 2.50 LDU from the cup p410 92906's middle, so no ball joint is read and the drive stops at the pivot (function 4). The shaft turned 0.512 degrees about the universal joint p434 62520's centre, which stays where it is, puts the ball 1.67 LDU from the cup's middle, along the shaft (its length as built).

In `42006 - 42006.L3B.ldr` (p433 32209), the line

```
1 72 6.86762 -360.927 -263.058 -0.0931355 -0.0474549 0.994522 -0.758538 0.6504 -0.0400013 -0.644938 -0.758108 -0.0965717 32209.dat
```

is read with its part at 7.094692 -360.611504 -263.465767, turned to -0.09674 -0.048214 0.994141 -0.763546 0.644317 -0.043053 -0.638466 -0.763237 -0.099144.

### 42006-1: grab-shaft-driver-into-cup-p434

Signed off by orchestrator (decision 424), 2026-12-08.

Booklet 1, steps 8 to 11, pages 52 and 53 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6037216.pdf#page=53): each CV joint's driver (32494) at the boom's base is plugged into its cup (92906), whose 12 tooth bevel the pivot's idler drives. In the file the grab drive's shaft (driver, axles, joiner, up to the universal joint p434 62520) lies with its driver's ball 2.50 LDU from the cup p410 92906's middle, so no ball joint is read and the drive stops at the pivot (function 4). The shaft turned 0.512 degrees about the universal joint p434 62520's centre, which stays where it is, puts the ball 1.67 LDU from the cup's middle, along the shaft (its length as built).

In `42006 - 42006.L3B.ldr` (p434 62520), the line

```
1 71 1 -408.715 -303.689 0.994522 -0.0474549 0.0931355 -0.0400013 0.6504 0.758538 -0.0965717 -0.758108 0.644938 62520.dat
```

is read with its part at 1 -408.715 -303.689, turned to 0.994141 -0.048214 0.09674 -0.043053 0.644317 0.763546 -0.099144 -0.763237 0.638466.

### 42006-1: grab-shaft-driver-into-cup-p436

Signed off by orchestrator (decision 424), 2026-12-08.

Booklet 1, steps 8 to 11, pages 52 and 53 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6037216.pdf#page=53): each CV joint's driver (32494) at the boom's base is plugged into its cup (92906), whose 12 tooth bevel the pivot's idler drives. In the file the grab drive's shaft (driver, axles, joiner, up to the universal joint p434 62520) lies with its driver's ball 2.50 LDU from the cup p410 92906's middle, so no ball joint is read and the drive stops at the pivot (function 4). The shaft turned 0.512 degrees about the universal joint p434 62520's centre, which stays where it is, puts the ball 1.67 LDU from the cup's middle, along the shaft (its length as built).

In `42006 - 42006.L3B.ldr` (p436 62519), the line

```
1 71 1 -408.715 -303.689 0.994522 0 0.104529 -0.0400013 0.923879 0.380587 -0.0965717 -0.382683 0.918818 62519.dat
```

is read with its part at 1 -408.715 -303.689, turned to 0.994141 0.00096 0.108085 -0.043053 0.920732 0.387811 -0.099144 -0.390192 0.91538.

### 42022-1: right-rear-tyre-is-the-large-one

Signed off by orchestrator (decision 424), 2026-12-12.

The rear wheels: booklet 2, page 74, step 56 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6094195.pdf#page=74) fits two large tyres at the rear and two small ones at the front, and the parts list on page 75 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6094195.pdf#page=75) has 2x 4184286 and 2x 6055626. The model file has one large tyre 15413 (p137, left rear) and three small 44309: the right rear tyre p190 is drawn as 44309. Radii from the shapes: 15413 61.8 LDU, 44309 54.0. As drawn, the car stands on three tyres, leaning 2.2 degrees, the left front wheel (p214, its tyre p217) 6.8 LDU off the ground, and that wheel doesn't turn when the car rolls (Erik's report of 2026-12-12: the right front wheel, as he saw it, not turning while the three others do, under Free wheels and under the V6). The line's part is changed to 15413.dat, in its place and orientation as drawn.

In `42022 - Sub 06.ldr` (p190 44309), the line

```
1 256 60 0 -80 -0.383 -0.924 0 -0.924 0.383 0 0 0 -1 44309.dat
```

is read with its part at undefined.

### 42038-1: rear-left-tread-on-its-unit

Signed off by Erik, 2026-11-18.

Each of the four track units (42038 - track1.ldr on the left, track2.ldr on the right) has a tread of 24 links of 57518 (42038 - technicChainTread38Closed-1.ldr) round its three wheels. The front treads are placed where their units are, in y and z (163.772, -259.3185), at x 165 and -165, and each circle is on its wheel's axle. The rear units are at y 161.666, z 300.4165 (left, x -165) and z 300.4155 (right, x 175), but their treads are at y 163.772, z 290.6815 and x -175 and 155: every circle lies 9.96 LDU from its axle, the treads are read round no wheel, and function 9 fails as track-not-read. Book 2, step 101 (page 47, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6112278.pdf#page=47) wraps each 24-link tread round its unit's wheels, the rear ones as the front. Placed as the front treads are against their units, at the unit's y and z and x -165, its circles are on their axles.

In the main model, the line

```
1 0 -175 163.772 290.6815 0 0 1 0 1 0 -1 0 0 42038 - technicChainTread38Closed-1.ldr
```

is read with its part at -165 161.666 300.4165.

### 42038-1: rear-right-tread-on-its-unit

Signed off by Erik, 2026-11-18.

With rear-left-tread-on-its-unit: the right rear tread, placed as the right front tread is against its unit (track2.ldr at x 175, its tread at x 165), at the unit's y and z (161.666, 300.4155). Book 2, step 101 (page 47, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6112278.pdf#page=47).

In the main model, the line

```
1 0 155 163.772 290.6815 0 0 1 0 1 0 -1 0 0 42038 - technicChainTread38Closed-1.ldr
```

is read with its part at 165 161.666 300.4155.

### 42040-1: seats-on-their-pins

Signed off by Erik, 2026-11-15.

The hatch behind the engine and its lever group (seats.ldr: the 42003s p249 and p259, the 32140s, the 32054s and the 32316) are loose in the file: each 42003's pin hole lies 2.00 LDU off its pin, the 6558s p165 and p164 of motor.ldr, both off by the same amount (0, -0.10, -2.00), along the holes' line. The booklet has the lever group and the hatch move together on those pins (42040-1-1.pdf pages 48 to 52, 89 and 115; docs/audits/for-erik.md, Model-file findings, medium). Moved by that amount, with its turn as built, both 42003s sit on their pins.

In the main model, the line

```
1 1 -160 -211.5552 -68.6371 0 0 -1 0.0523 0.9986 0 0.9986 -0.0523 0 42040 - seats.ldr
```

is read with its part at -160 -211.6552 -70.6371.

### 42040-1: joiner-on-the-crank

Signed off by orchestrator (decision 424), 2026-12-22.

The booklet puts a red axle joiner on the crankshaft's rear end (book 1, page 15, step 11, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6133208.pdf#page=15), and pushes the axle with stop p147 through its half bush into it (page 24, step 10, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6133208.pdf#page=24; page 25 shows the half bush still against the fork, as the file has it). The file lacks the joiner: the axle p147 and the crank p80 meet end to end with nothing holding them, so the wheels do not turn the engine (function 1). Between the half bush p149 and the crank's body there are 40 LDU, the joiner's length. Added there, on the crank's axis, turned as the half bush.

Added to the main model:

```
1 4 -120 -216.8909 -170.4976 1 0 0 0 0.9986 0.0523 0 -0.0523 0.9986 59443.dat
```

### 42040-1: left-aileron-axle-on-its-line

Signed off by orchestrator (decision 424), 2026-12-22.

The aileron's axle is two axles joined end to end: p403 3705 in the tail submodel and p504 3707 in the main model. The file has the first 0.016 LDU off the second's line (-284.2110, 73.3707 against -284.2232, 73.3607), so their bearings are not on one line and the axle does not turn (function 6). The other line of this submodel is off by the same amount (-286.3030, 33.4267 against -286.3166, 33.4155). The cause is rounding: tail.ldr is placed with its tilt of 3 degrees written to four decimals (0.0523), and this submodel stands 320 LDU out from its middle. Both sides are off alike. Moved by that amount onto the main model's line.

In `42040 - tail.ldr`, the line

```
1 0 -40 0 -320 0 0 -1 0 1 0 1 0 0 42040 - tailside.ldr
```

is read with its part at -40 -0.0117 -320.0106.

### 42040-1: right-aileron-axle-on-its-line

Signed off by orchestrator (decision 424), 2026-12-22.

The aileron's axle is two axles joined end to end: p439 3705 in the tail submodel and p503 3707 in the main model. The file has the first 0.016 LDU off the second's line (-284.2110, 73.3707 against -284.2232, 73.3607), so their bearings are not on one line and the axle does not turn (function 6). The other line of this submodel is off by the same amount (-286.3030, 33.4267 against -286.3166, 33.4155). The cause is rounding: tail.ldr is placed with its tilt of 3 degrees written to four decimals (0.0523), and this submodel stands 320 LDU out from its middle. Both sides are off alike. Moved by that amount onto the main model's line.

In `42040 - tail.ldr`, the line

```
1 4 80 0 -320 0 0 1 0 -1 0 1 0 0 42040 - tailside2.ldr
```

is read with its part at 80 -0.0117 -320.0106.

### 42040-1: axles-through-the-wing-beams

Signed off by orchestrator (decision 424), 2026-12-26.

The booklet pushes a light grey axle 3 long through each of the two long white beams beside the engine, one on each side (book 1, page 76, step 22, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6133208.pdf#page=76, and page 83, step 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6133208.pdf#page=83; the arrow of page 83 points at the eighth hole from the front). The file has neither. In the file the line of that hole runs through the white beam (p432, p393), the red beam inside it (p438, p402) and the cross-shaped end of the white angle connector p386 between them, whose two ends have nothing in them, so p386 only hangs on the shaft p383 through its middle hole and turns round it freely. Each axle is added in the eighth hole, on the white beam's line, its middle 20 LDU inward of the beam's, so that it reaches from the beam's outer face to the inner end of the connector's cross, 60 LDU; turned as that cross is.

Added to the main model:

```
1 71 -160 -282.1312 113.3047 1 0 0 0 0.0523 -0.9986 0 0.9986 0.0523 4519.dat
1 71 -80 -282.1312 113.3047 1 0 0 0 0.0523 -0.9986 0 0.9986 0.0523 4519.dat
```

### 42040-1: wing-pins-of-the-second-beam

Signed off by orchestrator (decision 424), 2026-12-26.

The booklet puts two black pins with friction in the first and third holes of the second long white beam, on its outer side, for the wing's panel (book 1, page 82, step 5, 2x, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6133208.pdf#page=82). The file has the same two on the first beam (p394 and p395, page 74, step 1, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6133208.pdf#page=74) and none on the second (p432). Added in the first and third holes of p432, on their lines, half in the beam and half outside it, as p394 and p395 sit in theirs.

Added to the main model:

```
1 0 -50 -289.4532 -26.4993 1 0 0 0 0.9986 0.0523 0 -0.0523 0.9986 2780.dat
1 0 -50 -287.3612 13.4447 1 0 0 0 0.9986 0.0523 0 -0.0523 0.9986 2780.dat
```

### 42042-1: left-tread-on-its-wheels

Signed off by Erik, 2026-11-18.

The two treads are one submodel (42042 - technicChainTread38Closed-1.ldr, 45 links of 57518 round six circles), placed twice in the main model, at x 210 and x -210. The one at x 210 is at z 60, and each of its six circles is on its wheel's axle (the two sprockets 57519 and the four rollers). The one at x -210 is at z 70, so each of its circles lies 10 LDU along the crawler from its axle, and it is read round no wheel (functions 2 and 9 fail as track-not-read). The booklet fits both treads the same way, each centred on its sprockets (page 54, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6151636.pdf#page=54: 90 links, 2 × 45). Placed at z 60, as the other one is, its six circles are on their axles.

In the main model, the line

```
1 72 -210 -70 70 0 0 -1 0 1 0 1 0 0 42042 - technicChainTread38Closed-1.ldr
```

is read with its part at -210 -70 60.

### 42045-1: axle-p39-in-crankshaft

Signed off by orchestrator (decision 424), 2026-12-01.

Book 1 page 11 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6143804.pdf#page=11) puts the 24-tooth gear on the 3L axle that comes out of the crankshaft's front crank (2853) through the frame. The file has that axle (4519) ending at the mouth of the crank's axle hole (the hole runs 10 LDU into the crank), not in it; 10 LDU further in, it fills the hole and still carries the gear (3648b).

In the main model (p39 4519), the line

```
1 71 -20 -43.355 20.695 0 1 0 -0.017 0 1 1 0 0.017 4519.dat
```

is read with its part at -20 -43.355 10.695.

### 42050-1: wheelie-actuator-bevel-on-its-axis

Signed off by Erik, 2026-11-17.

Step 64 (page 35, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6153719.pdf#page=35) builds the wheelie actuator (92693c01): its input (92695) takes a 12 tooth double bevel (32270, sub-step 1), and the yellow axle 7 (44294) through the actuator’s top eye takes a 12 tooth bevel (6589, sub-step 2), so the two bevels mesh at the actuator’s end, on its own axis, and stay in mesh as it swings on that axle. Step 69 (page 38, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6153719.pdf#page=38) shows the pair from below, and the functions page (page 119, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6153719.pdf#page=119, function B) the knob working it. In the submodel 42050 - linact.ldr the double bevel (p244) is drawn 0.7 LDU off the actuator’s axis and turned 15.0 degrees where the actuator is at 14.6, so its axis passes the knob’s axle 0.84 LDU off, and it is read as meshing nothing: the knob doesn’t drive the actuator (function 4). Placed on the actuator’s axis, 20 LDU from the axle, turned as the actuator is, it meshes the knob’s bevel; nothing else moves.

In `42050 - linact.ldr` (p244 32270), the line

```
1 0 -280.258 -6.837 0 0 0.259 0.966 0 -0.966 0.259 1 0 0 32270.dat
```

is read with its part at -280.431 -6.163 0, turned to 0 0.252 0.968 0 -0.968 0.252 1 0 0.

### 42052-1: no-third-link-pin-p586

Signed off by Erik, 2026-11-15.

Step 155 (page 84, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6182578.pdf#page=84) builds the two door links: four 6L thin liftarms, two black friction pins at the slider ends and two light grey pins (3673) at the outer ends, where the doors hang at step 156 (page 86). The file places that step as its main model's step 19 with three light grey pins: p587 and p592 at the links' outer ends (x 140 and -140), and p586 at x -100, in the left links' fourth hole, where it pins them to the fuselage panel p40. The right side has no such pin. As read, p586 holds the left links to the frame, so the slider they hang from cannot slide. Removed: the booklet has two grey pins, not three.

In the main model (p586 3673), the line

```
1 71 -100 -370 -130 0 1 0 0 0 -1 -1 0 0 3673.dat
```

is read as not there. The part keeps its number.

### 42055-1: bucket-in-line-1

Signed off by orchestrator (decision 424), 2026-12-21.

One of the bucket wheel's eight buckets, with its axle, bushes, beams and pins (nine parts, lines 3009 to 3017 of the file), stands 22 LDU to the side of the other seven along the wheel's axis. The booklet builds all eight alike between the two rings (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6198466.pdf#page=309 to page 317) and shows them in one line from the side (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6198466.pdf#page=318). As drawn, this bucket's outer pin p2462 ran into the boom's beam p2286 after about 2.5 degrees of the wheel. This move puts its axle from x 18 to 40, where the same part of the other seven stands.

In `42055 - diggerbucketring.ldr` (p2460 32073), the line

```
1 14 18 141.421 141.421 1 0 0 0 0.707 0.707 0 -0.707 0.707 32073.dat
```

is read with its part at 40 141.421 141.421, turned to 1 0 0 0 0.707 0.707 0 -0.707 0.707.

### 42055-1: bucket-in-line-2

Signed off by orchestrator (decision 424), 2026-12-21.

One of the bucket wheel's eight buckets, with its axle, bushes, beams and pins (nine parts, lines 3009 to 3017 of the file), stands 22 LDU to the side of the other seven along the wheel's axis. The booklet builds all eight alike between the two rings (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6198466.pdf#page=309 to page 317) and shows them in one line from the side (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6198466.pdf#page=318). As drawn, this bucket's outer pin p2462 ran into the boom's beam p2286 after about 2.5 degrees of the wheel. This move puts its bush from x -2 to 20, where the same part of the other seven stands.

In `42055 - diggerbucketring.ldr` (p2461 3713), the line

```
1 4 -2 141.421 141.421 0 0 -1 0.707 -0.707 0 -0.707 -0.707 0 3713.dat
```

is read with its part at 20 141.421 141.421, turned to 0 0 -1 0.707 -0.707 0 -0.707 -0.707 0.

### 42055-1: bucket-in-line-3

Signed off by orchestrator (decision 424), 2026-12-21.

One of the bucket wheel's eight buckets, with its axle, bushes, beams and pins (nine parts, lines 3009 to 3017 of the file), stands 22 LDU to the side of the other seven along the wheel's axis. The booklet builds all eight alike between the two rings (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6198466.pdf#page=309 to page 317) and shows them in one line from the side (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6198466.pdf#page=318). As drawn, this bucket's outer pin p2462 ran into the boom's beam p2286 after about 2.5 degrees of the wheel. This move puts its outer pin from x -2 to 20, where the same part of the other seven stands.

In `42055 - diggerbucketring.ldr` (p2462 32054), the line

```
1 71 -2 100 173.205 -1 0 0 0 -0.097 0.995 0 0.995 0.097 32054.dat
```

is read with its part at 20 100 173.205, turned to -1 0 0 0 -0.097 0.995 0 0.995 0.097.

### 42055-1: bucket-in-line-4

Signed off by orchestrator (decision 424), 2026-12-21.

One of the bucket wheel's eight buckets, with its axle, bushes, beams and pins (nine parts, lines 3009 to 3017 of the file), stands 22 LDU to the side of the other seven along the wheel's axis. The booklet builds all eight alike between the two rings (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6198466.pdf#page=309 to page 317) and shows them in one line from the side (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6198466.pdf#page=318). As drawn, this bucket's outer pin p2462 ran into the boom's beam p2286 after about 2.5 degrees of the wheel. This move puts its beam from x -2 to 20, where the same part of the other seven stands.

In `42055 - diggerbucketring.ldr` (p2463 43857), the line

```
1 14 -2 109.953 174.174 0 1 0 -0.097 0 0.995 0.995 0 0.097 43857.dat
```

is read with its part at 20 109.953 174.174, turned to 0 1 0 -0.097 0 0.995 0.995 0 0.097.

### 42055-1: bucket-in-line-5

Signed off by orchestrator (decision 424), 2026-12-21.

One of the bucket wheel's eight buckets, with its axle, bushes, beams and pins (nine parts, lines 3009 to 3017 of the file), stands 22 LDU to the side of the other seven along the wheel's axis. The booklet builds all eight alike between the two rings (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6198466.pdf#page=309 to page 317) and shows them in one line from the side (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6198466.pdf#page=318). As drawn, this bucket's outer pin p2462 ran into the boom's beam p2286 after about 2.5 degrees of the wheel. This move puts its pin in the bucket from x 18 to 40, where the same part of the other seven stands.

In `42055 - diggerbucketring.ldr` (p2464 6558), the line

```
1 1 18 119.906 175.142 1 0 0 0 -0.995 0.097 0 -0.097 -0.995 6558.dat
```

is read with its part at 40 119.906 175.142, turned to 1 0 0 0 -0.995 0.097 0 -0.097 -0.995.

### 42055-1: bucket-in-line-6

Signed off by orchestrator (decision 424), 2026-12-21.

One of the bucket wheel's eight buckets, with its axle, bushes, beams and pins (nine parts, lines 3009 to 3017 of the file), stands 22 LDU to the side of the other seven along the wheel's axis. The booklet builds all eight alike between the two rings (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6198466.pdf#page=309 to page 317) and shows them in one line from the side (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6198466.pdf#page=318). As drawn, this bucket's outer pin p2462 ran into the boom's beam p2286 after about 2.5 degrees of the wheel. This move puts its inner pin from x 38 to 60, where the same part of the other seven stands.

In `42055 - diggerbucketring.ldr` (p2465 11214), the line

```
1 72 38 100 173.205 -1 0 0 0 0.995 0.097 0 0.097 -0.995 11214.dat
```

is read with its part at 60 100 173.205, turned to -1 0 0 0 0.995 0.097 0 0.097 -0.995.

### 42055-1: bucket-in-line-7

Signed off by orchestrator (decision 424), 2026-12-21.

One of the bucket wheel's eight buckets, with its axle, bushes, beams and pins (nine parts, lines 3009 to 3017 of the file), stands 22 LDU to the side of the other seven along the wheel's axis. The booklet builds all eight alike between the two rings (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6198466.pdf#page=309 to page 317) and shows them in one line from the side (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6198466.pdf#page=318). As drawn, this bucket's outer pin p2462 ran into the boom's beam p2286 after about 2.5 degrees of the wheel. This move puts its beam from x 38 to 60, where the same part of the other seven stands.

In `42055 - diggerbucketring.ldr` (p2466 43857), the line

```
1 14 38 109.953 174.174 0 1 0 -0.097 0 0.995 0.995 0 0.097 43857.dat
```

is read with its part at 60 109.953 174.174, turned to 0 1 0 -0.097 0 0.995 0.995 0 0.097.

### 42055-1: bucket-in-line-8

Signed off by orchestrator (decision 424), 2026-12-21.

One of the bucket wheel's eight buckets, with its axle, bushes, beams and pins (nine parts, lines 3009 to 3017 of the file), stands 22 LDU to the side of the other seven along the wheel's axis. The booklet builds all eight alike between the two rings (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6198466.pdf#page=309 to page 317) and shows them in one line from the side (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6198466.pdf#page=318). As drawn, this bucket's outer pin p2462 ran into the boom's beam p2286 after about 2.5 degrees of the wheel. This move puts its bush from x 38 to 60, where the same part of the other seven stands.

In `42055 - diggerbucketring.ldr` (p2467 3713), the line

```
1 4 38 141.421 141.421 0 0 1 0.707 0.707 0 -0.707 0.707 0 3713.dat
```

is read with its part at 60 141.421 141.421, turned to 0 0 1 0.707 0.707 0 -0.707 0.707 0.

### 42055-1: bucket-in-line-9

Signed off by orchestrator (decision 424), 2026-12-21.

One of the bucket wheel's eight buckets, with its axle, bushes, beams and pins (nine parts, lines 3009 to 3017 of the file), stands 22 LDU to the side of the other seven along the wheel's axis. The booklet builds all eight alike between the two rings (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6198466.pdf#page=309 to page 317) and shows them in one line from the side (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6198466.pdf#page=318). As drawn, this bucket's outer pin p2462 ran into the boom's beam p2286 after about 2.5 degrees of the wheel. This move puts its bucket from x 18 to 40, where the same part of the other seven stands.

In `42055 - diggerbucketring.ldr` (p2468 42055 - 24120), the line

```
1 14 18 130.664 158.282 1 0 0 0 -0.538 -0.843 0 0.843 -0.538 42055 - 24120.dat
```

is read with its part at 40 130.664 158.282, turned to 1 0 0 0 -0.538 -0.843 0 0.843 -0.538.

### 42063-1: front-tyre-on-its-rim

Signed off by orchestrator (decision 424), 2026-12-12.

The front wheel: the rim 88517 (p386, radius 94 LDU) and the tyre 11957 (radius 125.9) are both centred on their origins with the axle along their local z, so the tyre's place is its rim's. The model file puts the tyre 10 LDU off its rim, across the axle (line 12088 at 40 -30 -140, the rim on line 12086 at 40 -20 -140): a white gap shows between tyre and rim, and the wheel rides up and down as it rolls (Erik's report of 2026-12-12). Moved onto its rim, its turn as drawn.

In `42063 - frontfork.ldr` (p388 11957), the line

```
1 256 40 -30 -140 0 0 1 1 0 0 0 1 0 11957.dat
```

is read with its part at 40 -20 -140.

### 42063-1: rear-tyre-on-its-rim

Signed off by orchestrator (decision 424), 2026-12-12.

The rear wheel: as the front's, the tyre 11957 belongs at its rim 88517's place (p334, line 12507 at 0 27.823 298.023); the model file puts it 3.46 LDU off, across the axle (line 12508 at 0 25.653 300.717). Moved onto its rim, its turn as drawn; with front-tyre-on-its-rim.

In `42063 - bike.ldr` (p335 11957), the line

```
1 256 0 25.653 300.717 0 0 1 0.99 0.139 0 -0.139 0.99 0 11957.dat
```

is read with its part at 0 27.823 298.023.

### 42064-1: hatch-20-high

Signed off by Erik, 2026-11-14.

The foredeck hatch (hatch.ldr, 17 parts) is drawn 20 LDU above where it belongs: its panel's holes lie on the axes of its two pins 15100 (p457, p458), 20 LDU past their ends, so it is loose. The booklet presses it down onto those two pins (42064-1 book, pages 185 to 187; docs/audits/function-lists-batch-3.md). Confidence high (the audit). Moved 20 LDU down.

In `42064 - ship.ldr`, the line

```
1 0 0 -130 -380 -1 0 0 0 1 0 0 0 -1 42064 - hatch.ldr
```

is read with its part at 0 -110 -380.

In the real set the hatch is fixed on its two pins, not hinged; what that means for fn 9 is the audit's table for Erik.

### 42064-1: tail-bevel-onto-its-mate

Signed off by orchestrator (decision 424), 2026-12-08.

Book page 10, step 17, parts 5 and 6 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6195824.pdf#page=10): in the helicopter's tail frame an axle 5 with a 12 tooth bevel gear on its end, then an axle 4 with stop pushed through a second 12 tooth bevel gear, the two gears face to face in mesh, with the tail rotor (6041) on the axle 4's other end. In the file (42064 - helico.ldr) the axle 5's gear (p1324) has its cone tip where the two axes cross, but the axle 4's gear (p1326) is 22 LDU from the crossing where its cone wants 17: 5 LDU out along its axle, so its tip is 5 LDU short and the pair is not read as meshing (decision 630's count). Moved 5 LDU along its axle 4 (x, in the sub-build) towards the other gear; it stays on the axle (from -30 to 50).

In `42064 - helico.ldr` (p1326 6589), the line

```
1 19 -22 -40 160 0 0 1 0 1 0 -1 0 0 6589.dat
```

is read with its part at -17 -40 160.

### 42066-1: motor-group-motor

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 71 20 16.925 29.447 -1 0 0 0 -1 0 0 0 1 42066 - powerFuncMotorM-LQ-1.ldr
```

is read with its part at 20 20 30.

### 42066-1: motor-group-long-beam

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 0 -20 36.925 59.447 0 -1 0 -1 0 0 0 0 -1 32278.dat
```

is read with its part at -20 40 60.

### 42066-1: motor-group-axle-5

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 14 -40 36.925 159.447 1 0 0 0 0.797 0.605 0 -0.605 0.797 32073.dat
```

is read with its part at -40 40 160.

### 42066-1: motor-group-bush

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 4 -40 36.925 159.447 0 0 1 -0.96 -0.283 0 0.283 -0.96 0 3713.dat
```

is read with its part at -40 40 160.

### 42066-1: motor-group-gear-18948

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 15 20 36.925 159.447 0 0 1 -0.798 -0.606 0 0.606 -0.798 0 18948.dat
```

is read with its part at 20 40 160.

### 42066-1: motor-group-axle-9

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 14 40 36.925 199.447 1 0 0 0 1 0 0 0 1 60485.dat
```

is read with its part at 40 40 200.

### 42066-1: motor-group-liftarm-32056

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 71 -5 -3.075 199.447 0 -1 0 0 0 1 -1 0 0 32056.dat
```

is read with its part at -5 0 200.

### 42066-1: motor-group-liftarm-32056-2

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 71 5 -3.075 199.447 0 -1 0 0 0 1 -1 0 0 32056.dat
```

is read with its part at 5 0 200.

### 42066-1: motor-group-cross-block-42003

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 71 20 16.925 199.447 -1 0 0 0 -1 0 0 0 1 42003.dat
```

is read with its part at 20 20 200.

### 42066-1: motor-group-bush-2

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 4 40 36.925 199.447 0 0 1 0 -1 0 1 0 0 3713.dat
```

is read with its part at 40 40 200.

### 42066-1: motor-group-pin

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 0 20 16.925 209.447 0 -1 0 0 0 1 -1 0 0 2780.dat
```

is read with its part at 20 20 210.

### 42066-1: motor-group-long-beam-2

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 0 60 36.925 59.447 0 -1 0 -1 0 0 0 0 -1 32278.dat
```

is read with its part at 60 40 60.

### 42066-1: motor-group-liftarm-60484

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 72 80 -3.075 59.447 0 -1 0 0 0 1 -1 0 0 60484.dat
```

is read with its part at 80 0 60.

### 42066-1: motor-group-liftarm-32140

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 0 -60 36.925 159.447 0 -1 0 0.606 0 -0.798 0.798 0 0.606 32140.dat
```

is read with its part at -60 40 160.

### 42066-1: motor-group-gear-32269

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 19 80 36.925 159.447 0 0 -1 0.764 -0.646 0 -0.646 -0.764 0 32269.dat
```

is read with its part at 80 40 160.

### 42066-1: motor-group-gear-32270

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 0 80 36.925 199.447 0 0 -1 1 0 0 0 -1 0 32270.dat
```

is read with its part at 80 40 200.

### 42066-1: motor-group-axle-joiner

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 0 -50 36.925 199.447 0 0 -1 -1 0 0 0 1 0 59443.dat
```

is read with its part at -50 40 200.

### 42066-1: motor-group-axle-pin

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 19 -70 36.925 199.447 1 0 0 0 1 0 0 0 1 3749.dat
```

is read with its part at -70 40 200.

### 42066-1: motor-group-beam-7

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 72 -80 36.925 139.447 0 1 0 -1 0 0 0 0 1 32524.dat
```

is read with its part at -80 40 140.

### 42066-1: motor-group-crank

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 71 100 36.925 159.447 0 -1 0 0.605 0 -0.797 0.797 0 0.605 42066 - 33299a.dat
```

is read with its part at 100 40 160.

### 42066-1: motor-group-axle-4

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 0 20 -3.075 209.448 0 0 1 0 1 0 -1 0 0 3705.dat
```

is read with its part at 20 0 210.001.

### 42066-1: motor-group-liftarm-60483

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 71 20 -3.075 219.448 -1 0 0 0 0 1 0 1 0 60483.dat
```

is read with its part at 20 0 220.001.

### 42066-1: motor-group-rim-56908

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 71 20 -3.075 249.447 -1 0 0 0 -1 0 0 0 1 56908.dat
```

is read with its part at 20 0 250.

### 42066-1: motor-group-axle-pin-2

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 19 70 -4.921 144.91 -1 0 0 0 -0.242 -0.969 0 -0.969 0.242 3749.dat
```

is read with its part at 70 -1.846 145.463.

### 42066-1: motor-group-link

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 0 80 0.094 164.274 0 -1 0 -0.969 0 -0.248 0.248 0 -0.969 32523.dat
```

is read with its part at 80 3.169 164.827.

### 42066-1: motor-group-link-pin

Signed off by orchestrator (decision 424), 2026-12-23.

A group of 26 lines, the motor's sub-model and 25 others, is drawn 3.075 LDU aside in y and 0.553 in z from the pins and holes it sits on: the two 15 long beams stand at y 36.925 z 59.447 and their pins at y 40 z 60. Step 22 (page 18, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=18) pushes the first beam onto two pins and an axle beside the motor, and step 34 (page 26, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6196569.pdf#page=26) fits the second one, with its pins, on the other side. The whole group is moved back by 3.075 and 0.553; this line is one of the 26.

In `42066 - jet.ldr`, the line

```
1 1 100 5.054 183.652 -1 0 0 0 -1 -0.023 0 -0.023 1 43093.dat
```

is read with its part at 100 8.129 184.205.

### 42068-1: gearbox-axle-pushed-in-to-its-stop

Signed off by orchestrator (decision 424), 2026-12-23.

Step 83 (page 45, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6245299.pdf#page=45) pushes the 4 long axle with a stop through the beam and its 16 tooth gear until the stop meets the beam; step 86 (page 46, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6245299.pdf#page=46) puts the red joiner on its end, which carries the turn on to the turntable. The file draws the axle 20 LDU too far out: its end stands 2 LDU short of the joiner p318 and its stop 20 LDU off the beam. Moved in, checked from the parts' own shapes: the stop lies flush on the beam's outer face (p305), the axle grips the joiner by 18 LDU and still carries its gear p311, and it is no thicker (6 LDU) than the holes of the beams p301 and p305 it runs through, so it is pushed into no part.

In `42068 - gearbox.ldr` (p310 87083), the line

```
1 72 -20 -40 92 0 0 -1 0 1 0 1 0 0 87083.dat
```

is read with its part at -20 -40 72.

With it the knob slews the boom (function 8).

### 42069-1: roof-bevel-inside-the-fork

Signed off by orchestrator (decision 424), 2026-12-04.

Page 100 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6208467.pdf#page=100), step 145: the parts box holds the small linear actuator, the 11L axle and the two tan bevel gears; sub-step 3 at 1:1 draws the 20 tooth bevel on the axle inside the actuator's fork, flat against one prong's inner face, its teeth on the 12 tooth gear at the fork's middle, with nothing between gear and prong. In the file the gear (p568, the embedded copy of 32198) stands at x -22 on the 11L axle p563 23948, its teeth from x -25 to -15, 5 LDU into the left prong of the actuator p564 92693c01 (the prongs, by the LDraw shapes, at x -30 to -20 and 20 to 30). At x -17 its back face lies on the prong's inner face at -20, on the same axle; nothing else holds it.

In the main model (p568 42069 - 32198), the line

```
1 19 -22 -290 80 0 0 -1 0 1 0 1 0 0 42069 - 32198.dat
```

is read with its part at -17 -290 80.

### 42069-1: right-door-spring-leans-on-to-its-pin

Signed off by orchestrator (decision 424), 2026-12-25.

Page 91 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6208467.pdf#page=91), step 132: the two shock absorbers go on their lower pins and lean in towards each other, their upper eyes free. Page 111 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6208467.pdf#page=111), step 153: both lean in, each with its upper eye on the end of one of the two long tan pins (step 143, page 97). They are the springs of the front doors: this one presses on the crank that the right door (p1055) turns with its side step. In the file it is one part, the complete 41838 at its full length of 110 LDU, upright: its lower eye on the pin p517 3673 at x -40, y -270, and its upper eye at x -40, y -380, z 50 to 70, on nothing. The free end of its long pin p561 32556 is at x -10, y -370, z 50 to 70, 31.6 LDU beside that eye. From the lower pin to the long pin is 104.4 LDU, within its travel of 90 to 110, at 16.7 degrees from upright. A complete shock absorber can't be drawn shorter, so its line places the rod alone, leaned over on the same lower pin; its cylinder and spring are added by the entry right-door-spring-cylinder-and-spring. No part number moves: the three pieces are p521, p2405 and p2406, as before. With it the door swings its whole way, 1.5 rad, where it stopped at 0.08; the spring is pressed in from 104.4 to 91.9 LDU on the way, and draws the door shut again when it is let go

In the main model (p521 4254), the line

```
1 71 -40 -380 60 1 0 0 0 1 0 0 0 1 41838.dat
```

is read with its part at -40.00022 -269.99961 60, turned to 0.95783 -0.28735 0 0.28735 0.95783 0 0 0 1.

### 42069-1: right-door-spring-cylinder-and-spring

Signed off by orchestrator (decision 424), 2026-12-25.

Follows from right-door-spring-leans-on-to-its-pin, which gives the pages: the same shock absorber's cylinder (4255), its eye on the long pin p561 32556, and its spring (41837), 38.4 LDU long where it was 44, as the rod stands 5.6 LDU further in. By the parts' shapes the cylinder then touches only that pin, the face of the beam the pin goes through (32184) and its own rod and spring; as the file has it, it cuts the thin beam p629 32063

Added to the main model:

```
1 71 -10 -370 60 0.95783 -0.28735 0 0.28735 0.95783 0 0 0 1 4255.dat
1 494 -26.0916 -316.36152 60 0.95783 -0.2508 0 0.28735 0.83599 0 0 0 1 41837.dat
```

### 42069-1: left-door-spring-leans-on-to-its-pin

Signed off by orchestrator (decision 424), 2026-12-25.

Page 91 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6208467.pdf#page=91), step 132: the two shock absorbers go on their lower pins and lean in towards each other, their upper eyes free. Page 111 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6208467.pdf#page=111), step 153: both lean in, each with its upper eye on the end of one of the two long tan pins (step 143, page 97). They are the springs of the front doors: this one presses on the crank that the left door (p1172) turns with its side step. In the file it is one part, the complete 41838 at its full length of 110 LDU, upright: its lower eye on the pin p518 3673 at x 40, y -270, and its upper eye at x 40, y -380, z 50 to 70, on nothing. The free end of its long pin p562 32556 is at x 10, y -370, z 50 to 70, 31.6 LDU beside that eye. From the lower pin to the long pin is 104.4 LDU, within its travel of 90 to 110, at 16.7 degrees from upright. A complete shock absorber can't be drawn shorter, so its line places the rod alone, leaned over on the same lower pin; its cylinder and spring are added by the entry left-door-spring-cylinder-and-spring. No part number moves: the three pieces are p522, p2407 and p2408, as before. With it the door swings its whole way, 1.5 rad, where it stopped at 0.08; the spring is pressed in from 104.4 to 91.9 LDU on the way, and draws the door shut again when it is let go

In the main model (p522 4254), the line

```
1 71 40 -380 60 1 0 0 0 1 0 0 0 1 41838.dat
```

is read with its part at 40.00022 -269.99961 60, turned to 0.95783 0.28735 0 -0.28735 0.95783 0 0 0 1.

### 42069-1: left-door-spring-cylinder-and-spring

Signed off by orchestrator (decision 424), 2026-12-25.

Follows from left-door-spring-leans-on-to-its-pin, which gives the pages: the same shock absorber's cylinder (4255), its eye on the long pin p562 32556, and its spring (41837), 38.4 LDU long where it was 44, as the rod stands 5.6 LDU further in. By the parts' shapes the cylinder then touches only that pin, the face of the beam the pin goes through (32184) and its own rod and spring; as the file has it, it cuts the thin beam p627 32063

Added to the main model:

```
1 71 10 -370 60 0.95783 0.28735 0 -0.28735 0.95783 0 0 0 1 4255.dat
1 494 26.0916 -316.36152 60 0.95783 0.2508 0 -0.28735 0.83599 0 0 0 1 41837.dat
```

### 42069-1: winch-string-wound-as-page-56-01

Signed off by orchestrator (decision 424), 2026-12-28.

The winch's string is wound on its reel the wrong way round in the file, so the hook went out where the booklet winds it in. Page 56 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6208467.pdf#page=56), step 84, sub-step 2: red dots show the way the string is wound, seen from the car's right side: over the reel's top towards the back, down, and out from under the reel to the front, where the hook hangs. Page 388 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6208467.pdf#page=388), bottom left: the knob on the car's right side turned anticlockwise, seen from that side, with an arrow that pulls the hook in. The pawl on the winch's 16 tooth gear, which is there to hold the hook, blocks the turning that lets out a string wound as on page 56. In the file (42069 - ropeLQ-1.ldr) the string's 20 points on the reel lie in turn under it and over it, each with the way the string runs through it, and they go round the other way: it comes off the reel's top. The booklet's winding is the file's own, mirrored top to bottom: each of the 20 points keeps its place along the reel and the way the string runs through it, and changes sides, from under the reel to over it or back. The knot on the reel and the string from the reel to the hook stay as they are. This is the first of the 20: from under the reel to over it.

In `42069 - ropeLQ-1.ldr`, the line

```
0 !LDCAD PATH_POINT [type=bezier] [posOri=-16.312953 -11.313708 -14 -0.707107 0.707107 0 -0.707107 -0.707107 0 0 0 1] [prevCPDist=12] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]
```

is read with its part at 6.314464 11.313708 -14.

### 42069-1: winch-string-wound-as-page-56-02

Signed off by orchestrator (decision 424), 2026-12-28.

Follows from winch-string-wound-as-page-56-01, which gives the pages: point 2 of the 20 on the reel, from over the reel to under it.

In `42069 - ropeLQ-1.ldr`, the line

```
0 !LDCAD PATH_POINT [type=bezier] [posOri=6.314464 11.313708 -16 0.707107 -0.707107 0 0.707107 0.707107 0 0 0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]
```

is read with its part at -16.312953 -11.313708 -16.

### 42069-1: winch-string-wound-as-page-56-03

Signed off by orchestrator (decision 424), 2026-12-28.

Follows from winch-string-wound-as-page-56-01, which gives the pages: point 3 of the 20 on the reel, from under the reel to over it.

In `42069 - ropeLQ-1.ldr`, the line

```
0 !LDCAD PATH_POINT [type=bezier] [posOri=-16.312953 -11.313708 -11 -0.707107 0.707107 0 -0.707107 -0.707107 0 0 0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]
```

is read with its part at 6.314464 11.313708 -11.

### 42069-1: winch-string-wound-as-page-56-04

Signed off by orchestrator (decision 424), 2026-12-28.

Follows from winch-string-wound-as-page-56-01, which gives the pages: point 4 of the 20 on the reel, from over the reel to under it.

In `42069 - ropeLQ-1.ldr`, the line

```
0 !LDCAD PATH_POINT [type=bezier] [posOri=6.314464 11.313708 -13 0.707107 -0.707107 0 0.707107 0.707107 0 0 0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]
```

is read with its part at -16.312953 -11.313708 -13.

### 42069-1: winch-string-wound-as-page-56-05

Signed off by orchestrator (decision 424), 2026-12-28.

Follows from winch-string-wound-as-page-56-01, which gives the pages: point 5 of the 20 on the reel, from under the reel to over it.

In `42069 - ropeLQ-1.ldr`, the line

```
0 !LDCAD PATH_POINT [type=bezier] [posOri=-16.312953 -11.313708 -8 -0.707107 0.707107 0 -0.707107 -0.707107 0 0 0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]
```

is read with its part at 6.314464 11.313708 -8.

### 42069-1: winch-string-wound-as-page-56-06

Signed off by orchestrator (decision 424), 2026-12-28.

Follows from winch-string-wound-as-page-56-01, which gives the pages: point 6 of the 20 on the reel, from over the reel to under it.

In `42069 - ropeLQ-1.ldr`, the line

```
0 !LDCAD PATH_POINT [type=bezier] [posOri=6.314464 11.313708 -10 0.707107 -0.707107 0 0.707107 0.707107 0 0 0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]
```

is read with its part at -16.312953 -11.313708 -10.

### 42069-1: winch-string-wound-as-page-56-07

Signed off by orchestrator (decision 424), 2026-12-28.

Follows from winch-string-wound-as-page-56-01, which gives the pages: point 7 of the 20 on the reel, from under the reel to over it.

In `42069 - ropeLQ-1.ldr`, the line

```
0 !LDCAD PATH_POINT [type=bezier] [posOri=-16.312953 -11.313708 -5 -0.707107 0.707107 0 -0.707107 -0.707107 0 0 0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]
```

is read with its part at 6.314464 11.313708 -5.

### 42069-1: winch-string-wound-as-page-56-08

Signed off by orchestrator (decision 424), 2026-12-28.

Follows from winch-string-wound-as-page-56-01, which gives the pages: point 8 of the 20 on the reel, from over the reel to under it.

In `42069 - ropeLQ-1.ldr`, the line

```
0 !LDCAD PATH_POINT [type=bezier] [posOri=6.314464 11.313708 -7 0.707107 -0.707107 0 0.707107 0.707107 0 0 0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]
```

is read with its part at -16.312953 -11.313708 -7.

### 42069-1: winch-string-wound-as-page-56-09

Signed off by orchestrator (decision 424), 2026-12-28.

Follows from winch-string-wound-as-page-56-01, which gives the pages: point 9 of the 20 on the reel, from under the reel to over it.

In `42069 - ropeLQ-1.ldr`, the line

```
0 !LDCAD PATH_POINT [type=bezier] [posOri=-16.312953 -11.313708 -2 -0.707107 0.707107 0 -0.707107 -0.707107 0 0 0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]
```

is read with its part at 6.314464 11.313708 -2.

### 42069-1: winch-string-wound-as-page-56-10

Signed off by orchestrator (decision 424), 2026-12-28.

Follows from winch-string-wound-as-page-56-01, which gives the pages: point 10 of the 20 on the reel, from over the reel to under it.

In `42069 - ropeLQ-1.ldr`, the line

```
0 !LDCAD PATH_POINT [type=bezier] [posOri=6.314464 11.313708 -4 0.707107 -0.707107 0 0.707107 0.707107 0 0 0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]
```

is read with its part at -16.312953 -11.313708 -4.

### 42069-1: winch-string-wound-as-page-56-11

Signed off by orchestrator (decision 424), 2026-12-28.

Follows from winch-string-wound-as-page-56-01, which gives the pages: point 11 of the 20 on the reel, from under the reel to over it.

In `42069 - ropeLQ-1.ldr`, the line

```
0 !LDCAD PATH_POINT [type=bezier] [posOri=-16.312953 -11.313708 1 -0.707107 0.707107 0 -0.707107 -0.707107 0 0 0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]
```

is read with its part at 6.314464 11.313708 1.

### 42069-1: winch-string-wound-as-page-56-12

Signed off by orchestrator (decision 424), 2026-12-28.

Follows from winch-string-wound-as-page-56-01, which gives the pages: point 12 of the 20 on the reel, from over the reel to under it.

In `42069 - ropeLQ-1.ldr`, the line

```
0 !LDCAD PATH_POINT [type=bezier] [posOri=6.314464 11.313708 -1 0.707107 -0.707107 0 0.707107 0.707107 0 0 0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]
```

is read with its part at -16.312953 -11.313708 -1.

### 42069-1: winch-string-wound-as-page-56-13

Signed off by orchestrator (decision 424), 2026-12-28.

Follows from winch-string-wound-as-page-56-01, which gives the pages: point 13 of the 20 on the reel, from under the reel to over it.

In `42069 - ropeLQ-1.ldr`, the line

```
0 !LDCAD PATH_POINT [type=bezier] [posOri=-16.312953 -11.313708 4 -0.707107 0.707107 0 -0.707107 -0.707107 0 0 0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]
```

is read with its part at 6.314464 11.313708 4.

### 42069-1: winch-string-wound-as-page-56-14

Signed off by orchestrator (decision 424), 2026-12-28.

Follows from winch-string-wound-as-page-56-01, which gives the pages: point 14 of the 20 on the reel, from over the reel to under it.

In `42069 - ropeLQ-1.ldr`, the line

```
0 !LDCAD PATH_POINT [type=bezier] [posOri=6.314464 11.313708 2 0.707107 -0.707107 0 0.707107 0.707107 0 0 0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]
```

is read with its part at -16.312953 -11.313708 2.

### 42069-1: winch-string-wound-as-page-56-15

Signed off by orchestrator (decision 424), 2026-12-28.

Follows from winch-string-wound-as-page-56-01, which gives the pages: point 15 of the 20 on the reel, from under the reel to over it.

In `42069 - ropeLQ-1.ldr`, the line

```
0 !LDCAD PATH_POINT [type=bezier] [posOri=-16.312953 -11.313708 7 -0.707107 0.707107 0 -0.707107 -0.707107 0 0 0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]
```

is read with its part at 6.314464 11.313708 7.

### 42069-1: winch-string-wound-as-page-56-16

Signed off by orchestrator (decision 424), 2026-12-28.

Follows from winch-string-wound-as-page-56-01, which gives the pages: point 16 of the 20 on the reel, from over the reel to under it.

In `42069 - ropeLQ-1.ldr`, the line

```
0 !LDCAD PATH_POINT [type=bezier] [posOri=6.314464 11.313708 5 0.707107 -0.707107 0 0.707107 0.707107 0 0 0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]
```

is read with its part at -16.312953 -11.313708 5.

### 42069-1: winch-string-wound-as-page-56-17

Signed off by orchestrator (decision 424), 2026-12-28.

Follows from winch-string-wound-as-page-56-01, which gives the pages: point 17 of the 20 on the reel, from under the reel to over it.

In `42069 - ropeLQ-1.ldr`, the line

```
0 !LDCAD PATH_POINT [type=bezier] [posOri=-16.312953 -11.313708 10 -0.707107 0.707107 0 -0.707107 -0.707107 0 0 0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]
```

is read with its part at 6.314464 11.313708 10.

### 42069-1: winch-string-wound-as-page-56-18

Signed off by orchestrator (decision 424), 2026-12-28.

Follows from winch-string-wound-as-page-56-01, which gives the pages: point 18 of the 20 on the reel, from over the reel to under it.

In `42069 - ropeLQ-1.ldr`, the line

```
0 !LDCAD PATH_POINT [type=bezier] [posOri=6.314464 11.313708 8 0.707107 -0.707107 0 0.707107 0.707107 0 0 0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]
```

is read with its part at -16.312953 -11.313708 8.

### 42069-1: winch-string-wound-as-page-56-19

Signed off by orchestrator (decision 424), 2026-12-28.

Follows from winch-string-wound-as-page-56-01, which gives the pages: point 19 of the 20 on the reel, from under the reel to over it.

In `42069 - ropeLQ-1.ldr`, the line

```
0 !LDCAD PATH_POINT [type=bezier] [posOri=-16.312953 -11.313708 13 -0.707107 0.707107 0 -0.707107 -0.707107 0 0 0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]
```

is read with its part at 6.314464 11.313708 13.

### 42069-1: winch-string-wound-as-page-56-20

Signed off by orchestrator (decision 424), 2026-12-28.

Follows from winch-string-wound-as-page-56-01, which gives the pages: point 20 of the 20 on the reel, from over the reel to under it.

In `42069 - ropeLQ-1.ldr`, the line

```
0 !LDCAD PATH_POINT [type=bezier] [posOri=6.314464 11.313708 11 0.707107 -0.707107 0 0.707107 0.707107 0 0 0 1] [prevCPDist=23] [nextCPDist=23] [cirR=25] [cirDir=xyCW] [prevYRoll=0] [nextYRoll=0]
```

is read with its part at -16.312953 -11.313708 11.

### 42070-1: rear-differential-ring-faces-back

Signed off by Erik, 2026-11-16.

The two tandem axles are built as two modules: the middle one at steps 121 to 128 (pages 78 and 79, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6208469.pdf#page=78), fitted next to the gearbox at step 139 (page 87), and the rear one at steps 143 to 151 (page 92, #page=92), fitted at the end at step 166 (page 101). The 1:1 pictures of their differentials are mirror images: in step 123 the ring is on the right of the casing, in step 147 on the left, both drawn from the same side. The file draws both alike: its two sub-models, 42070 - axle2.ldr and 42070 - axle3.ldr, hold the casing (62821) turned the same way, its ring facing +x, on the side of their red connectors. One shaft drives both, its pinions meeting the middle ring from behind and the rear ring from in front, so with both rings facing one way the two rear axles turn against each other, and the truck can't roll (function 1). Turned half a turn about the vertical, the rear casing's ring faces -x, as in step 147.

In `42070 - axle3.ldr` (p845 62821), the line

```
1 72 0 0 0 0 0 1 -1 0 0 0 -1 0 62821.dat
```

is read with its part at 0 0 0, turned to 0 0 -1 -1 0 0 0 1 0.

### 42070-1: rear-differential-spider-gear-with-its-casing

Signed off by Erik, 2026-11-16.

Follows from the signed entry rear-differential-ring-faces-back, which turns the rear differential's casing p845 half a turn about the vertical: the casing's small bevel gear p848 sits on the casing's own pin, inside it, and turns with it, from 17 LDU behind the casing's centre to 17 in front, as the middle differential's p758 sits in its casing p755. Left where it was, it is joined to the axle housing instead of the casing (the reading has no joint between p845 and p848), so the two side gears must turn against each other and the rear axle's wheels can't roll together: the truck can't roll straight, and the XL motor can't turn on the floor (function 1). The side gears p846 and p847 change places under the same half turn, as drawn already.

In `42070 - axle3.ldr` (p848 6589), the line

```
1 19 0 0 17 0.259 -0.966 0 -0.966 -0.259 0 0 0 -1 6589.dat
```

is read with its part at 0 0 -17, turned to -0.259 0.966 0 -0.966 -0.259 0 0 0 1.

### 42070-1: xl-motor-on-its-axle

Signed off by Erik, 2026-11-21.

Step 116 (book 1, PDF page 73, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6208469.pdf#page=73) slides the XL motor (58121), with its cable, onto the gearbox's axle by its output. The file places the motor's submodel (42070 - powerFuncMotorXL-LQ-1.ldr, the motor p593 and its cable) with its output at y -236, but the axle it should drive, p402 (axle 5, z -410 to -310), runs at y -256, through the motor's round housing hole one stud above the output, and its line is fixed by the gearbox parts it runs through (p405 18946, p445 41239); the long pin p444 (6558) sits in the output instead. So the motor's output is joined to nothing and it drives nothing (functions 1 and 6). Moved 20 LDU up, to y -256, the axle sits in the output and the pin in the housing hole below it, as the step shows; the motor and its cable move together, nothing else moves.

In the main model, the line

```
1 4 0 -236 -390 -1 0 0 0 1 0 0 0 -1 42070 - powerFuncMotorXL-LQ-1.ldr
```

is read with its part at 0 -256 -390.

### 42076-1: ramp-joint-end-left-on-actuator-input

Signed off by orchestrator (decision 424), 2026-12-08.

Booklet step 188, page 122 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6225298.pdf#page=122): each universal joint's end is pushed straight onto its small linear actuator's input, in line with it. In the file the actuator (92693c01) and its input (92695) are turned 156.5 degrees about x, and the joint's end (62520), placed at the same point, 153.1 degrees: 3.36 degrees off, so its axle hole lies across the input's axle end and no connection is read (decision 630's count; the ramp's function 3 is not driven). Given the actuator's own turn, normalized, and kept where it is, the end's hole lies on the input's axis.

In `42076 - hover.ldr` (p569 62520), the line

```
1 71 -20 -140 -240 1 0 0 0 -0.892 0.451 0 -0.451 -0.892 62520.dat
```

is read with its part at -20 -140 -240, turned to 1 0 0 0 -0.917324 0.398141 0 -0.398141 -0.917324.

### 42076-1: ramp-joint-end-right-on-actuator-input

Signed off by orchestrator (decision 424), 2026-12-08.

Booklet step 188, page 122 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6225298.pdf#page=122): each universal joint's end is pushed straight onto its small linear actuator's input, in line with it. In the file the actuator (92693c01) and its input (92695) are turned 156.5 degrees about x, and the joint's end (62520), placed at the same point, 153.1 degrees: 3.36 degrees off, so its axle hole lies across the input's axle end and no connection is read (decision 630's count; the ramp's function 3 is not driven). Given the actuator's own turn, normalized, and kept where it is, the end's hole lies on the input's axis.

In `42076 - hover.ldr` (p578 62520), the line

```
1 71 260 -140 -240 1 0 0 0 -0.892 0.451 0 -0.451 -0.892 62520.dat
```

is read with its part at 260 -140 -240, turned to 1 0 0 0 -0.917324 0.398141 0 -0.398141 -0.917324.

### 42077-1: rear-half-shaft-inner-ball-level

Signed off by Erik, 2026-11-17.

The rear differential takes a half shaft on each side: a constant velocity ball (32494) in each of its CV sockets (step 18, page 11, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6261603.pdf#page=11), an axle 4 into it and a ball at the wheel's end (step 19). In the file's submodel 42077 - rearaxle.ldr both half shafts slope down 13.6 degrees to the sprung wheels: on one side the inner ball, the axle 4 and the outer ball all slope (its lines at x 60, 118.3 and 176.6); on the other the axle 4 and the outer ball slope (x -118.3 and -176.6) but the inner ball p78 at x -60 is drawn level, so the axle misses its hole and the half shaft is joined to nothing at the differential. Turned 13.6 degrees about its own centre, in its socket, the ball takes the axle as on the other side; nothing else moves.

In `42077 - rearaxle.ldr` (p78 32494), the line

```
1 71 -60 0 0 0 0 -1 0 1 0 1 0 0 32494.dat
```

is read with its part at -60 0 0, turned to 0 0.235 -0.972 0 0.972 0.235 1 0 0.

### 42078-1: rear-crane-actuator-axle-to-its-connectors

Signed off by Erik, 2026-11-17.

The two cranes are mirror images, and both place one actuator submodel (42078 - craneactu.ldr), unmirrored. Its axle 9 runs from the actuator's bevel gear to the crane's back, where a connector holds each end and a red axle 6 plugs the crane onto the trailer's shaft (steps 142 and 143, page 336, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6230125.pdf#page=336; step 154, page 341, #page=341; step 155, page 342, #page=342). In the front crane the axle 9 (p2196) has its connectors p2206 and p2320 over its two ends, 20 LDU of it in each. In the rear crane the same axle (p1968) lies 40 LDU too far back: it stops 20 LDU short of the connector p2108 that should hold it, and runs into the second half of the connector p1986, where the red axle p2078 is. So the front crane's drive stops at the rear crane, and its actuator isn't driven (function 9). Moved 40 LDU along itself toward the trailer, in the rear crane only, it fills both connectors' halves as in the front crane.

Only where `42078 - crane1.ldr` places `42078 - craneactu.ldr` by the line

```
1 19 0 -24.131 116.209 0 -1 0 0.876 0 0.483 -0.483 0 0.876 42078 - craneactu.ldr
```

which is pointed at a copy of the submodel with the change; its other uses are as the file has them.

In `42078 - craneactu.ldr` (p1968 60485), the line

```
1 14 -0.012 20 49.983 0 0.483 0.876 -1 0 0 0 -0.876 0.482 60485.dat
```

is read with its part at -0.012 -20 49.983.

### 42078-1: door-2-has-no-13L-beam

Signed off by Erik, 2026-11-19.

The container's two end doors are built differently. Door 1 (step 43, page 409, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6230125.pdf#page=409), ends in an 11L beam and a 13L beam held to the panel by two blue 3L pins; door 2 (steps 58 and 59, page 415, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6230125.pdf#page=415) ends in an 11L beam only, on two of the six black pins, and has no 13L beam and no blue pins. The file's door 2 (42078 - containerdoor2.ldr) is door 1 mirrored, so it has door 1's 13L beam and blue pins too: its 13L beam p2672 lies in the same place as door 1's 13L beam p2638 (80, -340, 800), and its blue pins p2669 and p2670 run on into door 1's 13L. As read, the two doors are one body with the trailer, and neither swings on its hinge (function 12). Removed: door 2's 13L beam and blue pins; added: two black pins 2780 in their place, each through door 2's 11L beam and 20 LDU into its panel, as door 1's blue pins go into its panel.

In `42078 - containerdoor2.ldr` (p2672 41239), the line

```
1 15 140 0 -20 0 -1 0 0 0 1 -1 0 0 41239.dat
```

is read as not there. The part keeps its number.

### 42078-1: door-2-has-no-blue-pin-at-y-minus-280

Signed off by Erik, 2026-11-19.

With door-2-has-no-13L-beam: one of door 2's two blue 3L pins, which the booklet doesn't give it (step 58, page 415, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6230125.pdf#page=415).

In `42078 - containerdoor2.ldr` (p2669 6558), the line

```
1 1 120 60 -20 -1 0 0 0 -1 0 0 0 1 6558.dat
```

is read as not there. The part keeps its number.

### 42078-1: door-2-has-no-blue-pin-at-y-minus-400

Signed off by Erik, 2026-11-19.

With door-2-has-no-13L-beam: the other blue 3L pin.

In `42078 - containerdoor2.ldr` (p2670 6558), the line

```
1 1 120 -60 -20 -1 0 0 0 -1 0 0 0 1 6558.dat
```

is read as not there. The part keeps its number.

### 42078-1: door-2-black-pins-for-its-11L-beam

Signed off by Erik, 2026-11-19.

With door-2-has-no-13L-beam: the two black pins 2780 that hold door 2's 11L beam p2671 to its panel p2665 (step 58, page 415, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6230125.pdf#page=415, where two of the six black pins go into the panel's end; step 59 puts the 11L beam on them), in the main model's coordinates, 10 LDU nearer the panel than the blue pins they replace, so they don't reach door 1.

Added to the main model:

```
1 0 50 -280 800 -1 0 0 0 -1 0 0 0 1 2780.dat
1 0 50 -400 800 -1 0 0 0 -1 0 0 0 1 2780.dat
```

### 42082-1: gear-p154-on-its-axle

Signed off by orchestrator (decision 424), 2026-12-01.

Book 1 page 17 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6245460.pdf#page=17) builds the gear stack of the gearbox (in the file 42082 - gearbox4.ldr, its step 5). The file puts the 24-tooth gear (24505) at z -78, 2 LDU off the axle it is on (the 15462 at x 0, z -80, placed a step before with its bush 3713 at z -80); every other part of the stack is on the 20 LDU grid. Centred on its axle, the gear is 44.7 LDU from the 12-tooth double bevel (32270) at x -20, z -40, where the two mesh (36/16 studs, 45 LDU); as placed it is 42.9 LDU from it. A 2 LDU offset is below what a picture shows: the page shows the parts, not the offset.

In `42082 - gearbox4.ldr` (p154 24505), the line

```
1 72 0 -80 -78 -1 0 0 0 0 1 0 1 0 24505.dat
```

is read with its part at 0 -80 -80.

### 42082-1: boom-gear-p3070-on-its-axle

Signed off by orchestrator (decision 424), 2026-12-17.

Book 1 page 126, steps 857 and 858 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6245460.pdf#page=126), ring the middle cross hole of the 24-tooth gear and push the 5.5-long axle through it, then a bush. The file (42082 - boom2.ldr) puts the axle along y at x 20, z -60 and the gear's middle at x 30, z -70: 10 across and 10 up from the axle's line, 14.1 LDU, which is the place of one of the gear's round holes. So the gear sits on nothing, is a body of its own, and meshes with no gear. Moved onto the axle's line at the same place along it (y -20), its middle is 40.0 LDU from the 8-tooth gear at 20, -20, -20 of the same file, in that gear's plane: the centre distance of 24 teeth on 8.

In `42082 - boom2.ldr` (p3070 24505), the line

```
1 72 30 -20 -70 0 -1 0 0 0 -1 1 0 0 24505.dat
```

is read with its part at 20 -20 -60.

### 42082-1: luffing-gear-on-the-red-axle

Signed off by orchestrator (decision 424), 2026-12-22.

The two linear actuators that raise the boom are driven through two 20-tooth gears (18575, p2370 and p2373, at x -40 and 40, y -379, z 100). Step 684 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6245460.pdf#page=12) puts a black 12-tooth double bevel gear on the red 8-long axle, and step 687's inset (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6245460.pdf#page=13) shows it between the two tan gears. The file has the axle (3707, p2437, along z at x 0, y -379) and both tan gears, and nothing in the gap one gear wide between the beams on that axle (40490 at z 80, 32523 at z 120), so the two tan gears mesh with nothing and the actuators stand still. Added on the axle in that gap, 40 LDU from each tan gear, it meshes both. Its cross fits the axle as the file draws it, so its teeth, like those of the two tan gears, stand with one straight at the other gear (at 0 degrees on each): they are drawn 4 LDU into each other, as gears on unturned axles are; the real axle stands 15 degrees further.

Added to the main model:

```
1 0 0 -379 100 0 1 0 -1 0 0 0 0 1 32270.dat
```

### 42082-1: boom-foot-on-its-pivot

Signed off by orchestrator (decision 424), 2026-12-22.

The main file places the boom (42082 - boom.ldr) from a point 1,200 LDU up from its pivot. The boom's own parts stand on a 10 LDU grid, on which the pivot belongs 40 LDU across from that point; as placed it is 39.42, so the boom's foot is 0.58 LDU to one side of the pivot (the axle joiner 60485, p2939, and the bevel gear 87407, p2940, both exactly on the turntable frame's pivot line at y -459, z 120). The bevel gear at the foot of the shaft up the boom (6589, p3051), whose axis must cross the pivot's, misses it by as much and does not mesh. Turned by 0.00048 rad (0.03 degrees) about the line's own point, the shaft's axis crosses the pivot (0.000 LDU off) and the two gears mesh; the reading keeps its other joints and bodies. The parts of the boom's tip, placed by their own lines within 430 LDU of that point, are then up to 0.21 LDU off against the boom. It is the rounding of the line: 0.885648 and 0.464357 are written 0.886 and 0.464, and over 1,173 LDU that is the 0.58. What the move costs: the foot is on its pivot, but the two linear actuators' heads (p3260 in p2386, p3262 in p2383) stand 0.41 LDU off their forks where they stand 0.14 off as filed, and the pins of the boom's tip (p3340, p3341) 0.17 where 0.14; no joint is lost.

In the main model, the line

```
1 71 0 -980.803 -961.352 1 0 0 0 0.886 0.464 0 -0.464 0.886 42082 - boom.ldr
```

is read with its part at 0 -980.803 -961.352, turned to 1 0 0 0 0.885648 0.464357 0 -0.464357 0.885648.

### 42082-1: outrigger-2-left-gear-by-the-beam

Signed off by orchestrator (decision 424), 2026-12-24.

The file places one sub-model, 42082 - outrigger.ldr, at both ends of the chassis, with its two bevel gears on the forks' far side from the cross beam. Book 1 builds the two units differently. The first has its bevel gear on the fork's far side from the beam: step 280, page 139 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6245504.pdf#page=139). The second has its two on the near side, next to the beam: steps 330 and 342, page 170 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6245504.pdf#page=170) and page 176 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6245504.pdf#page=176). The first unit goes on the end with the orange beams (steps 321 and 322, page 163 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6245504.pdf#page=163) and page 165 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6245504.pdf#page=165)), which is the file's z -540 end; the second goes on the end with the green beams (step 371, page 192 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6245504.pdf#page=192), with both units from above on page 193), the file's z 540 end. So only the placement at z 540 is changed. As filed, both units turn their screws the same way about the chassis, and the end at z 540 raises its legs while the other end lowers its own; with the gears on the near side all four legs move together. The gear moves along its axle from one side of the fork to the other (y 57 to 23 in the sub-model, 17 LDU either side of the screw's gear at y 40) and is turned over.

Only where the main model places `42082 - outrigger.ldr` by the line

```
1 1 0 -119 540 -1 0 0 0 0 -1 0 -1 0 42082 - outrigger.ldr
```

which is pointed at a copy of the submodel with the change; its other uses are as the file has them.

In `42082 - outrigger.ldr`, the line

```
1 19 -40 57 20 -0.178 0.984 0 0 0 -1 -0.984 -0.178 0 6589.dat
```

is read with its part at -40 23 20, turned to -0.178 -0.984 0 0 0 1 -0.984 0.178 0.

### 42082-1: outrigger-2-right-gear-by-the-beam

Signed off by orchestrator (decision 424), 2026-12-24.

Goes with outrigger-2-left-gear-by-the-beam: the other leg's bevel gear of the same unit, step 342.

Only where the main model places `42082 - outrigger.ldr` by the line

```
1 1 0 -119 540 -1 0 0 0 0 -1 0 -1 0 42082 - outrigger.ldr
```

which is pointed at a copy of the submodel with the change; its other uses are as the file has them.

In `42082 - outrigger.ldr`, the line

```
1 19 40 57 20 -0.178 -0.984 0 0 0 -1 0.984 -0.178 0 6589.dat
```

is read with its part at 40 23 20, turned to -0.178 0.984 0 0 0 1 0.984 0.178 0.

### 42082-1: tail-light-1-one-hole-in

Signed off by orchestrator (decision 424), 2026-12-24.

The file has both tail lights one hole (20 LDU) too far out. The picture beside step 651, page 341 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6245504.pdf#page=341), shows the chassis beam with a blue pin in its end hole and the light plugged into holes 2, 3 and 6; step 659, page 344 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6245504.pdf#page=344), adds the other side the same way. In the file that blue pin (6558.dat of 42082 - rear.ldr) stands in the hole at z 560, and the light's end axle is put into the same hole, so that the two overlap by 20 LDU. The head lights at the other end go into holes 2, 3 and 6 as well (step 633, page 334 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6245504.pdf#page=334)), and the file has them at z -520; so the tail lights belong at z 520. As filed the light's corner beam also stands in the way of the outrigger leg beside it: the legs rise for 7.6 rad of their shaft and no further, where with the lights at z 520 they rise for 106 rad, till they are folded in.

In the main model, the line

```
1 36 -180 -219 540 -1 0 0 0 1 0 0 0 -1 42082 - taillight1.ldr
```

is read with its part at -180 -219 520, turned to -1 0 0 0 1 0 0 0 -1.

### 42082-1: tail-light-2-one-hole-in

Signed off by orchestrator (decision 424), 2026-12-24.

The file has both tail lights one hole (20 LDU) too far out. The picture beside step 651, page 341 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6245504.pdf#page=341), shows the chassis beam with a blue pin in its end hole and the light plugged into holes 2, 3 and 6; step 659, page 344 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6245504.pdf#page=344), adds the other side the same way. In the file that blue pin (6558.dat of 42082 - rear.ldr) stands in the hole at z 560, and the light's end axle is put into the same hole, so that the two overlap by 20 LDU. The head lights at the other end go into holes 2, 3 and 6 as well (step 633, page 334 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6245504.pdf#page=334)), and the file has them at z -520; so the tail lights belong at z 520. As filed the light's corner beam also stands in the way of the outrigger leg beside it: the legs rise for 7.6 rad of their shaft and no further, where with the lights at z 520 they rise for 106 rad, till they are folded in.

In the main model, the line

```
1 36 180 -219 540 -1 0 0 0 1 0 0 0 -1 42082 - taillight2.ldr
```

is read with its part at 180 -219 520, turned to -1 0 0 0 1 0 0 0 -1.

### 42083-1: ring-p398-in-its-catch

Signed off by orchestrator (decision 424), 2026-12-02.

The gearbox's rotary catch p410 (35188, at 190 -30 30 in 42083 - gearbox.ldr, the file's step 57) faces its driving ring p398 (18947, on the driving hub 26287 at 190 -70 30) at 90 degrees. The catch's rim is a cam, measured from its shape (s\35188s01.dat; see camAt in src/shift.ts): from about 50 to 130 degrees it is a slot 5 to 15 LDU along the catch's axis, so a ring it faces there is held 10 LDU along, and can't stand in its middle as the file draws p398. The catch's other ring, p399, faces it at 180 degrees in its middle, as the cam puts it; 15 of the 16 rings round the 10 rotary catches in the sets stand where the cam puts them, and the 42115's four all do. As drawn, no gear is engaged on that catch, which a sequential box at rest should not have. Book 1 steps 90 to 93 (pages 74 and 75, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6257443.pdf#page=75) fit the four rings and then the two orange catches among them; the pictures don't show a half stud's offset either way, so the shape decides: p398 is moved 10 LDU along its axle, the way the cam holds it (its click place -10, z 30 to 40 in the submodel), towards the clutch gear 35185 at z 70, which it then locks.

In `42083 - gearbox.ldr` (p398 18947), the line

```
1 72 190 -70 30 -1 0 0 0 1 0 0 0 -1 18947.dat
```

is read with its part at 190 -70 40.

### 42083-1: twelve-tooth-gear-beside-the-blue-gear

Signed off by orchestrator (decision 424), 2026-12-18.

Book 1, step 99 (page 78, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6257443.pdf#page=78) puts on two gears: the blue 20-tooth gear on the yellow axle, and a 12-tooth gear on the black axle beside it; the step's 1:1 picture shows that gear's 12 teeth. The file's gearbox step 14 (42083 - gearbox.ldr) places the blue gear (p428, line 6425) but no gear beside it: on the neighbouring axle p397, 40 LDU away, the place level with the blue gear is empty, 20 LDU wide between the two beams p430 and p412. 40 LDU is the distance at which 20 and 12 teeth mesh (25 + 15), and nothing else in the file meshes with the blue gear. The line adds the gear there, turned as the file's other gears on that axle are, in the colour of the file's other 12-tooth gears.

Added to the main model:

```
1 0 80 -63 40 -0.985 0.174 0 -0.174 -0.985 0 0 0 1 32270.dat
```

### 42083-1: clutch-gear-level-with-its-partner

Signed off by orchestrator (decision 424), 2026-12-18.

The red 16-tooth clutch gear p433 (gearbox step 14, line 6430) is drawn half a stud off its place: at z 100 in the submodel, where the gear it must mesh with on the next shaft (line 6422, step 13) stands at z 90, and so does the other red clutch gear of the same step (line 6431). The two tooth bands are 9.5 LDU wide, so 10 LDU apart they do not overlap and the gear meshes with nothing. Its driving ring p401 (line 6394) is drawn displaced towards it, as its rotary catch holds it, and still stands 40 LDU from the gear, where a ring locks its gear at 30 (as the ring p398 locks the blue gear on the mirror shaft). At z 90 the gear is level with its partner and 30 LDU from the ring. The booklet (book 1, steps 100 and 101, page 79, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6257443.pdf#page=79) slides the red gears on against their neighbours; it cannot show half a stud, so the shapes decide.

In `42083 - gearbox.ldr` (p433 18946), the line

```
1 4 110 -70 100 -0.985 0.174 0 0.174 0.985 0 0 0 -1 18946.dat
```

is read with its part at 110 -70 90.

### 42093-1: no-12-tooth-on-the-engine-shaft

Signed off by Erik, 2026-11-15.

The shaft that drives the engine has a 12 tooth double bevel gear (32270) where the set has an 8 tooth gear (10928): step 2 (42093-1-1.pdf page 4) puts an 8 tooth gear on that shaft, and the parts list has two 8 tooth gears (element 6012451) and three 12 tooth double bevel gears (element 4177431) where the file has one and four. A 12 tooth and an 8 tooth gear need 25 LDU between their axes; at 20 the 12 tooth gear overlaps the crankshaft's 8 tooth gear rather than meshing. Line 3115 of 42093 - corvette.ldr (docs/ldraw-errata.md, the 42093's section, written before the errata were applied; docs/audits/for-erik.md, Model-file findings, high).

In `42093 - corvette.ldr` (p7 32270), the line

```
1 0 0 0 -80 0 1 0 1 0 0 0 0 -1 32270.dat
```

is read as not there. The part keeps its number.

### 42093-1: 8-tooth-on-the-engine-shaft

Signed off by Erik, 2026-11-15.

The 8 tooth gear the set has in place of the removed 12 tooth gear: the same place and turn, in the main model's coordinates (corvette.ldr is placed unturned at 0 -55 160), in dark bluish grey like the crankshaft's gear.

Added to the main model:

```
1 72 0 -55 80 0 1 0 1 0 0 0 0 -1 10928.dat
```

### 42093-1: steering-link-hub-on-its-crank

Signed off by orchestrator (decision 424), 2026-12-26.

Step 68 on page 46 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6270469.pdf#page=46) puts the grey hub (22961) with its axle hole on the crank's upright axle end (p192 6553) and its own axle end in the middle hole of the steering link (p189 32524). The file draws the hub 2 LDU too far back: its hole at z -298, the crank's axle at z -300, so nothing joins the crank to the link. By the shapes the hub's collar reaches 10 LDU from its hole and the link's face is at z -290: as drawn the collar stands 2 LDU inside the link, moved it touches the link's face, and the hole is on the crank's axle.

In `42093 - corvette.ldr` (p194 22961), the line

```
1 71 -2 -20 -458 0 0 1 0 -1 0 1 0 0 22961.dat
```

is read with its part at -2 -20 -460.

### 42096-1: rear-half-shafts-outer-balls-in-their-hubs-left

Signed off by Erik, 2026-11-17.

Each rear half shaft is two constant velocity balls (32494) on an axle 3, between a ball socket on the differential's side and the portal hub's socket (step 11, page 7, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6314566.pdf#page=7; the hubs at step 8, page 6, #page=6). A ball's axle hole runs from 20 to 50 LDU behind its centre, so with the axle 3 seated in both the two centres are 100 LDU apart: exactly the distance from the inner ball to the hub's socket (the 92909's, 30 LDU inside it), along the shaft's slope. The file draws each outer ball 120 LDU from the inner one, the axle half out of it, so the ball sits 20 LDU short of the hub's socket and turns nothing: the rear wheels don't drive the differential or the engine (function 1). Moved 20 LDU along the shaft into the socket, the ball takes the axle fully; the inner ball and the axle stay as drawn. This entry is the left shaft's; the next, the right's.

In `42096 - porsche.ldr` (p46 32494), the line

```
1 71 -174.135 37.057 0 0 -0.309 0.951 0 -0.951 -0.309 1 0 0 32494.dat
```

is read with its part at -155.112 30.881 0.

### 42096-1: rear-half-shafts-outer-balls-in-their-hubs-right

Signed off by Erik, 2026-11-17.

The right rear half shaft's outer ball, as the left's (the entry before).

In `42096 - porsche.ldr` (p47 32494), the line

```
1 71 174.135 37.057 0 0 -0.309 -0.951 0 0.951 -0.309 1 0 0 32494.dat
```

is read with its part at 155.112 30.881 0.

### 42099-1: rear-side-gear-p45-in-line

Signed off by Erik, 2026-11-15.

The rear differential's two side gears (p45 and p46, 6589, lines 1132 and 1133 of the OMR file, in 42099 - rearaxle.ldr, its sixth step) lie 3 LDU off the line of the casing (p43 62821, line 1130): at z -3, where the casing's line, and its half shafts', is at z 0. So neither turns on its half shaft, and the differential is read as locked. The booklet builds this differential at step 140 (42099-1-1.pdf page 86, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6314520.pdf#page=86): its 1:1 inset has the two side gears facing each other on the casing's line. The front differential, laid out the same way (lines 95 to 98), has them at z 0. Of the differentials in all the models Kinebrick checks, this is the only one with a side gear off its casing's line. Moved 3 LDU onto the line.

In `42099 - rearaxle.ldr` (p45 6589), the line

```
1 19 17 -40 -3 0 0 -1 1 0 0 0 -1 0 6589.dat
```

is read with its part at 17 -40 0.

### 42099-1: rear-side-gear-p46-in-line

Signed off by Erik, 2026-11-15.

As p45: the rear differential's other side gear, 3 LDU off the casing's line (line 1133; booklet step 140, page 86, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6314520.pdf#page=86). Moved 3 LDU onto the line.

In `42099 - rearaxle.ldr` (p46 6589), the line

```
1 19 -17 -40 -3 0 0 1 -1 0 0 0 -1 0 6589.dat
```

is read with its part at -17 -40 0.

### 42100-1: stick-shaft-axle-through-toggle

Signed off by orchestrator (decision 424), 2026-12-08.

Book 2, step 577, page 74 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6324716.pdf#page=74): an axle 4 is pushed through the double toggle joint (87408), with the universal joint's end (62520) on one end and a 12 tooth bevel gear (6589) on the other, all in one line. In the file the sub-build (42100 - arm3b.ldr) is turned 36.87 degrees about x throughout (0.8 and 0.6), but its axle 4 is turned 45 degrees (0.707): 8.13 degrees off, so it lies in neither the joint's end nor the bevel (decision 630's count), the bevel is read as fixed to the toggle joint, and the axle and its long pin are loose. Given the sub-build's turn and moved 7.07 LDU onto the line through the toggle joint's hole (which passes through the bevel's middle and the joint end's hole, both found on it to the last digit), with its middle where its old middle falls on that line, it fills the joint's hole and passes through the toggle joint and the bevel.

In `42100 - arm3b.ldr` (p3388 3705), the line

```
1 0 0 35.355 24.645 0 0 -1 -0.707 0.707 0 0.707 0.707 0 3705.dat
```

is read with its part at 0 29.698 20.402, turned to 0 0 -1 -0.6 0.8 0 0.8 0.6 0.

### 42100-1: bucket-actuator-left-drawn-out

Signed off by orchestrator (decision 424), 2026-12-23.

Book 2, step 640, page 126 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6324716.pdf#page=126) puts the small linear actuator between the stick and the bucket's back, and step 641, page 127 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6324716.pdf#page=127), joins its rod to the bucket's lever. In the file the left actuator is one line, drawn fully out (180 LDU from its pivot to its rod's hole) and lying along the stick, so the rod's hole is 22.4 LDU off the line of the pin p3722 32556 in the lever p3723 74695, and the rod is joined to nothing. The line is taken out, and its three parts are added again at the length and the angle the lever's pin asks for (bucket-actuator-left).

In `42100 - arm1.ldr` (p3694 92693c01 and p3695 92695 and p3696 92696), the line

```
1 71 -120 480 -520 -1 0 0 0 1 0 0 0 -1 92693c01-f2.dat
```

is read as not there. The part keeps its number.

### 42100-1: bucket-actuator-left

Signed off by orchestrator (decision 424), 2026-12-23.

The three parts of the line taken out (bucket-actuator-left-drawn-out), turned by 6.7 degrees about the pivot, which stays where it was (-120 480 -520), with the rod 8.83 LDU further in: 171.17 LDU from the pivot to its hole, which now lies on the line of the lever's pin p3722 (0.00 LDU off; 22.4 before). Book 2, step 641, page 127 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6324716.pdf#page=127). Shapes: before, the actuator touches its pivot's pin, its gear, the bevel gear beside it and two connectors; after, the same but for one connector (59443), which it no longer touches. The rod's end touches its pin and the flat side of the lever p3723, with nothing pushed in (shrunk by 3% it touches the pin only).

Added to `42100 - arm1.ldr`:

```
1 71 -120 480 -520 -1 0 0 0 0.99315 -0.11684 0 -0.11684 -0.99315 92693c01.dat
1 25 -120 476.495 -549.795 -1 0 0 0 0.99315 -0.11684 0 -0.11684 -0.99315 92695.dat
1 72 -120 460 -690 -1 0 0 0 0.99315 -0.11684 0 -0.11684 -0.99315 92696.dat
```

### 42100-1: bucket-actuator-left-gear

Signed off by orchestrator (decision 424), 2026-12-23.

The 12 tooth gear on the left actuator's input (book 2, step 640, inset 2, page 126, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6324716.pdf#page=126) turns with it: moved with the actuator, by the same 6.7 degrees about the actuator's pivot, so that it stays on the input. It still meshes with the bevel gear p3698 6589.

In `42100 - arm1.ldr` (p3697 32270), the line

```
1 0 -120 480 -540 -1 0 0 0 1 0 0 0 -1 32270.dat
```

is read with its part at -120 477.663 -539.863, turned to -1 0 0 0 0.99315 -0.11684 0 -0.11684 -0.99315.

### 42100-1: bucket-actuator-right-drawn-out

Signed off by orchestrator (decision 424), 2026-12-23.

Book 2, step 640, page 126 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6324716.pdf#page=126) puts the small linear actuator between the stick and the bucket's back, and step 641, page 127 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6324716.pdf#page=127), joins its rod to the bucket's lever. In the file the right actuator is one line, drawn fully out (180 LDU from its pivot to its rod's hole) and lying along the stick, so the rod's hole is 22.4 LDU off the line of the pin p3737 32556 in the lever p3738 74695, and the rod is joined to nothing. The line is taken out, and its three parts are added again at the length and the angle the lever's pin asks for (bucket-actuator-right).

In `42100 - arm1.ldr` (p3700 92693c01 and p3701 92695 and p3702 92696), the line

```
1 71 120 480 -520 1 0 0 0 -1 0 0 0 -1 92693c01-f2.dat
```

is read as not there. The part keeps its number.

### 42100-1: bucket-actuator-right

Signed off by orchestrator (decision 424), 2026-12-23.

The three parts of the line taken out (bucket-actuator-right-drawn-out), turned by 6.7 degrees about the pivot, which stays where it was (120 480 -520), with the rod 8.83 LDU further in: 171.17 LDU from the pivot to its hole, which now lies on the line of the lever's pin p3737 (0.00 LDU off; 22.4 before). Book 2, step 641, page 127 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6324716.pdf#page=127). Shapes: before, the actuator touches its pivot's pin, its gear, the bevel gear beside it and two connectors; after, the same but for one connector (59443), which it no longer touches. The rod's end touches its pin and the flat side of the lever p3738, with nothing pushed in (shrunk by 3% it touches the pin only).

Added to `42100 - arm1.ldr`:

```
1 71 120 480 -520 1 0 0 0 -0.99315 -0.11684 0 0.11684 -0.99315 92693c01.dat
1 25 120 476.495 -549.795 1 0 0 0 -0.99315 -0.11684 0 0.11684 -0.99315 92695.dat
1 72 120 460 -690 1 0 0 0 -0.99315 -0.11684 0 0.11684 -0.99315 92696.dat
```

### 42100-1: bucket-actuator-right-gear

Signed off by orchestrator (decision 424), 2026-12-23.

The 12 tooth gear on the right actuator's input (book 2, step 640, inset 2, page 126, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6324716.pdf#page=126) turns with it: moved with the actuator, by the same 6.7 degrees about the actuator's pivot, so that it stays on the input. It still meshes with the bevel gear p3704 6589.

In `42100 - arm1.ldr` (p3703 32270), the line

```
1 0 120 480 -540 1 0 0 0 -1 0 0 0 -1 32270.dat
```

is read with its part at 120 477.663 -539.863, turned to 1 0 0 0 -0.99315 -0.11684 0 0.11684 -0.99315.

### 42100-1: bucket-actuator-right-gear-on-its-axle

Signed off by orchestrator (decision 424), 2026-12-24.

Book 2, step 663, sub-step 2, page 139 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6324716.pdf#page=139), and step 664, sub-step 2, page 142 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6324716.pdf#page=142): the tan 12 tooth bevel gear goes onto the axle 3 in the end of each of the two actuators that tilt the bucket. In the file it is there on one of them (42100 - linac2b.ldr, at 0 -27 -50), and on the other (42100 - linac2a.ldr) it lies a quarter turn round the 20 tooth gear, at 0 0 -23, on no axle: that actuator's input is driven by nothing. Moved to its twin's place it is on the axle 4519 (0 -40 -50) and meshes with the 20 tooth gear 87407 (-20 0 -50), as its twin does.

In `42100 - linac2a.ldr` (p3787 6589), the line

```
1 19 0 0 -23 -1 0 0 0 1 0 0 0 -1 6589.dat
```

is read with its part at 0 -27 -50, turned to -1 0 0 0 0 1 0 1 0.

### 42109-1: no-pin-p381

Signed off by Erik, 2026-11-14.

Three parts the set doesn't have: the parts list confirms they are not in the set (42109-1-1.pdf p.17-18, 39-40, 113; docs/audits/for-erik.md, Model-file findings, high). In the file they are lines 1002 to 1004, in 42109 - car.ldr.

In `42109 - car.ldr` (p381 2780), the line

```
1 0 0 0 0 0 0 -1 0 1 0 1 0 0 2780.dat
```

is read as not there. The part keeps its number.

### 42109-1: no-pin-p382

Signed off by Erik, 2026-11-14.

Three parts the set doesn't have: the parts list confirms they are not in the set (42109-1-1.pdf p.17-18, 39-40, 113; docs/audits/for-erik.md, Model-file findings, high). In the file they are lines 1002 to 1004, in 42109 - car.ldr.

In `42109 - car.ldr` (p382 2780), the line

```
1 0 0 40 0 0 0 -1 0 1 0 1 0 0 2780.dat
```

is read as not there. The part keeps its number.

### 42109-1: no-beam-p383

Signed off by Erik, 2026-11-14.

Three parts the set doesn't have: the parts list confirms they are not in the set (42109-1-1.pdf p.17-18, 39-40, 113; docs/audits/for-erik.md, Model-file findings, high). In the file they are lines 1002 to 1004, in 42109 - car.ldr.

In `42109 - car.ldr` (p383 32526), the line

```
1 0 80 40 -10 0 0 -1 -1 0 0 0 1 0 32526.dat
```

is read as not there. The part keeps its number.

### 42110-1: front-driver-at-z-minus-177-on-its-hub-axis

Signed off by Erik, 2026-11-18.

One front hub: step 149 (page 93, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6323003.pdf#page=93) puts the portal hub 92909 into the steering bearing 23801 and pushes the wheel spindle axle driver 32494 into the hub's middle along its axis, its ball in the hub's socket. The file draws the driver's ball 2 LDU below the hub's axis (at the socket's depth, 30 LDU in), its shaft tilted 12 degrees down to the differential as built. Turning the wheel then carries the off-centre driver round into the bearing, which stops function 4 at 0.43 radians. Moved 2 LDU up onto the hub's axis, its tilt as drawn.

In `42110 - frontaxle.ldr`, the line

```
1 71 -40 -19.188 -177.81 1 0 0 0 0.978 -0.208 0 0.208 0.978 32494.dat
```

is read with its part at -40 -17.188 -177.81.

### 42110-1: front-driver-at-z-plus-177-on-its-hub-axis

Signed off by Erik, 2026-11-18.

The other front hub: step 150 (page 94, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6323003.pdf#page=94) puts the portal hub 92909 into the steering bearing 23801 and pushes the wheel spindle axle driver 32494 into the hub's middle along its axis, its ball in the hub's socket. The file draws the driver's ball 2 LDU below the hub's axis (at the socket's depth, 30 LDU in), its shaft tilted 12 degrees down to the differential as built. Turning the wheel then carries the off-centre driver round into the bearing, which stops function 4 at 0.43 radians. Moved 2 LDU up onto the hub's axis, its tilt as drawn; with front-driver-at-z-minus-177-on-its-hub-axis.

In `42110 - frontaxle.ldr`, the line

```
1 71 -40 -19.188 177.81 -1 0 0 0 0.978 -0.208 0 -0.208 -0.978 32494.dat
```

is read with its part at -40 -17.188 177.81.

### 42110-1: forward-ring-extension-against-its-gear

Signed off by orchestrator (decision 424), 2026-12-22.

The gearbox has two driving rings 18947, each with a yellow extension 35186 between it and the clutch gear on its far side. The extension of the HI-LO ring (p326) stands 40 LDU from its ring and 20 from its gear, against it. The D-N-R ring's (p334) stands 30 from its ring p330 and 30 from its gear p335 18946, a gap of 10, so it is joined to the shaft and to no gear, and the ring locks nothing on that side: with Drive selected the engine turns no wheel. The booklet pushes the gear and the extension onto the axle together (page 132, step 235, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6323003.pdf#page=132). Moved 10 LDU against the gear, as its twin stands.

In `42110 - frontgearbox.ldr` (p334 35186), the line

```
1 14 -30 -80 -50 1 0 0 0 1 0 0 0 1 35186.dat
```

is read with its part at -30 -80 -60.

### 42110-1: rear-hub-at-x-plus-203-as-at-the-front

Signed off by orchestrator (decision 424), 2026-12-22.

The rear wheel hub p512 (92909) on the +x side stands 26.00 LDU from its knuckle p509 (23801) along the wheel's axis; the same two parts at the front stand 30.00 apart, left and right (207.81 against 177.81). The booklet puts them together alike, the hub pushed fully in (page 16, step 20, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6323003.pdf#page=16; page 19, step 24, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6323003.pdf#page=19). Drawn 4 LDU too far in, the hub does not meet the drive shaft's outer joint (32494), so the shaft turns free, the centre differential gives way to it, and pushing the car in Drive does not turn the engine (function 3). Moved 4 LDU outward, to stand as at the front. No pair of near parts comes or goes.

In `42110 - rearaxle.ldr` (p512 42110 - 92909), the line

```
1 72 203.81 20.812 0 0 0 -1 0 1 0 1 0 0 42110 - 92909.dat
```

is read with its part at 207.81 20.812 0.

### 42110-1: rear-hub-at-x-minus-203-as-at-the-front

Signed off by orchestrator (decision 424), 2026-12-22.

The rear wheel hub p519 (92909) on the -x side stands 26.00 LDU from its knuckle p516 (23801) along the wheel's axis; the same two parts at the front stand 30.00 apart, left and right (207.81 against 177.81). The booklet puts them together alike, the hub pushed fully in (page 16, step 20, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6323003.pdf#page=16; page 19, step 24, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6323003.pdf#page=19). Drawn 4 LDU too far in, the hub does not meet the drive shaft's outer joint (32494), so the shaft turns free, the centre differential gives way to it, and pushing the car in Drive does not turn the engine (function 3). Moved 4 LDU outward, to stand as at the front. No pair of near parts comes or goes.

In `42110 - rearaxle.ldr` (p519 42110 - 92909), the line

```
1 72 -203.81 20.812 0 0 0 1 0 1 0 -1 0 0 42110 - 92909.dat
```

is read with its part at -207.81 20.812 0.

### 42110-1: rear-rim-at-x-plus-203-with-its-hub

Signed off by orchestrator (decision 424), 2026-12-22.

The rim on the rear hub p512, moved 4 LDU outward with it (see rear-hub-at-x-plus-203-as-at-the-front).

In `42110 - chassis.ldr` (p2608 42110 - 49294), the line

```
1 0 203.81 -19.188 -100 0 0 -1 0 -1 0 -1 0 0 42110 - 49294.dat
```

is read with its part at 207.81 -19.188 -100.

### 42110-1: rear-tyre-at-x-plus-203-with-its-hub

Signed off by orchestrator (decision 424), 2026-12-22.

The tyre on the rear hub p512, moved 4 LDU outward with it (see rear-hub-at-x-plus-203-as-at-the-front).

In `42110 - chassis.ldr` (p2609 56907), the line

```
1 256 203.81 -19.188 -100 0 0 -1 0 -1 0 -1 0 0 56907.dat
```

is read with its part at 207.81 -19.188 -100.

### 42110-1: rear-tyre-at-x-minus-203-with-its-hub

Signed off by orchestrator (decision 424), 2026-12-22.

The tyre on the rear hub p519, moved 4 LDU outward with it (see rear-hub-at-x-minus-203-as-at-the-front).

In `42110 - chassis.ldr` (p2610 56907), the line

```
1 256 -203.81 -19.188 -100 0 0 1 0 -1 0 1 0 0 56907.dat
```

is read with its part at -207.81 -19.188 -100.

### 42110-1: rear-rim-at-x-minus-203-with-its-hub

Signed off by orchestrator (decision 424), 2026-12-22.

The rim on the rear hub p519, moved 4 LDU outward with it (see rear-hub-at-x-minus-203-as-at-the-front).

In `42110 - chassis.ldr` (p2611 42110 - 49294), the line

```
1 0 -203.81 -19.188 -100 0 0 1 0 -1 0 1 0 0 42110 - 49294.dat
```

is read with its part at -207.81 -19.188 -100.

### 42111-1: rear-shock-cylinder-on-the-rods-axis

Signed off by Erik, 2026-11-15.

In the rear shock absorber sub-assembly (42111 - rear-shock-assy.ldr, placed twice), the cylinder 4255 is drawn at z -1.309 and the rod 4254 at z 0, so the rod lies 1.31 LDU off the cylinder's axis, beyond the 1 LDU a rod is found in its cylinder with, and the two halves are read as unjoined. The offset is along the cylinder's own pin hole (its local z), so moving it to z 0 keeps it on its pin and puts it on the rod's axis. The booklet fits the two shock absorbers whole, rod in cylinder, between the frame and the rear axle at step 34 (page 22, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6324428.pdf#page=22). Moved 1.309 LDU along its pin.

In `42111 - rear-shock-assy.ldr` (p101 4255 and p105 4255), the line

```
1 16 0 9.819 -1.309 1 0 0 0 1 0 0 0 1 4255.dat
```

is read with its part at 0 9.819 0.

### 42112-1: drive-shaft-bevel-on-the-shaft

Signed off by Erik, 2026-11-17.

The drive shaft along the chassis ends in a tan 20 tooth double bevel gear that meshes the front rear axle's differential ring, so rolling the truck turns the shaft and, through the selector, the drum (function 5). Step 81 (book 1 page 56, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6356979.pdf#page=56) puts the gear into the rear axles' frame and shows the shaft's red axle going through a beam into it. The file places the gear (p326, in the main model) at z 204, while the shaft's axle 6 (p15) ends at z 194, so the gear is on no axle and meshes nothing. The gear that links the two differentials (p246, at z 264) meshes the same ring from its other side; mirrored about the ring's axis (z 224), the drive gear belongs at z 184, where the axle's last 20 LDU fill its hole and it meshes the ring. Moved 20 LDU, nothing else moves.

In the main model (p326 18575), the line

```
1 19 20 0 204 1 0 0 0 1 0 0 0 1 18575.dat
```

is read with its part at 20 0 184.

### 42113-1: bevel-gear-on-the-rotor-shaft

Signed off by orchestrator (decision 424), 2026-12-22.

The 12 tooth bevel gear on the shaft that drives both rotors is missing. The booklet's step 162 (page 131, https://lego.brickinstructions.com/en/lego_instructions/set/42113) takes one tan 12 tooth bevel gear and one yellow axle 9, and pushes the axle through the white frame and through the gear, which sits against the grey 12 tooth gear of step 161 (page 130; p632). The file's wingbase.ldr has that axle (line 1139, p633) with no gear on it, and p632 meshes with p757 below it but drives nothing. The gear is taken to be a 6589, the tan 12 tooth bevel the file has four of in the nacelles; the step shows no 1:1 picture of it. Its place: on the axle's line, teeth towards p632, its middle 17 LDU from where the two axes cross, as far as the nacelles' own pair of these gears sit from theirs (lines 2455 and 2473), and on the side of p632 towards the middle of the axle, as the drawings of steps 162 and 165 show. As built from line 2473's orientation. Read so, it meshes with p632 (bevel). Confidence: high that a gear is missing, medium-high for the part and its side.

Added to the main model:

```
1 19 -3 -140 100 0 0 -1 0 -1 0 -1 0 0 6589.dat
```

### 42113-1: gear-crank-on-its-bearings

Signed off by orchestrator (decision 424), 2026-12-22.

The crank that folds the main landing gear is drawn turned 6 degrees too little about its cross axle. The booklet's step 12 (page 16, https://lego.brickinstructions.com/en/lego_instructions/set/42113) puts two pairs of dark grey cams on a cross axle and a tan axle with a stop through each pair; step 13 (page 17) sets the tan axles in the fuselage's sides, and steps 18 and 19 (pages 24 and 25) push the two dark grey L-shaped beams of the legs onto the tan axles' ends. So the tan axles are what the crank turns on. The holes for them in the sides are at y 0, z 120, and so are the beams' axle holes; the file has the tan axles at y 2.34, z 122.10, 3.1 LDU off, in nothing. The cross axle, at y 21.21, z 98.79, is 30.0 LDU from that line at 45 degrees, as the cams' holes are apart: with the crank at 45 degrees where the file has 39, the tan axles stand in their holes to 0.001 LDU. 

In the main model, the line

```
1 19 10 21.213 98.787 1 0 0 0 0.629 0.777 0 -0.777 0.629 42113 - arm1.ldr
```

is read with its part at 10 21.213 98.787, turned to 1 0 0 0 0.7071 0.7071 0 -0.7071 0.7071.

### 42113-1: gear-crank-rod-kept

Signed off by orchestrator (decision 424), 2026-12-22.

Goes with gear-crank-on-its-bearings: the light grey L-shaped rod turns freely on the cross axle (step 12), so it stays where the file draws it, to the slide it is pinned to, while the crank turns.

In `42113 - arm1.ldr`, the line

```
1 71 -50 13.12 -88.475 0 -1 0 0.82 0 -0.574 0.574 0 0.82 32526.dat
```

is read with its part at -50 3.786 -89.362, turned to 0 -1 0 0.8756 0 -0.485 0.485 0 0.8756.

### 42113-1: gear-crank-rod-pin-kept

Signed off by orchestrator (decision 424), 2026-12-22.

Goes with gear-crank-on-its-bearings: the tan pin at the rod's end (step 12, page 16) stays where the file draws it, in the slide's connector.

In `42113 - arm1.ldr`, the line

```
1 19 -50 13.12 -88.475 -1 0 0 0 0.996 0.088 0 0.088 -0.996 32556.dat
```

is read with its part at -50 3.786 -89.362, turned to -1 0 0 0 0.9997 -0.0167 0 -0.0167 -0.9997.

### 42113-1: right-gear-beam-on-its-axle

Signed off by orchestrator (decision 424), 2026-12-22.

Goes with gear-crank-on-its-bearings: the right leg's beam sits on the tan axle by an axle hole (step 19, page 25), so it stands at the crank's 45 degrees, where the file has 39.

In the main model, the line

```
1 72 100 0 120 0 1 0 -0.629 0 0.777 0.777 0 0.629 32140.dat
```

is read with its part at 100 0 120, turned to 0 1 0 -0.7071 0 0.7071 0.7071 0 0.7071.

### 42113-1: right-gear-beam-pin

Signed off by orchestrator (decision 424), 2026-12-22.

Goes with right-gear-beam-on-its-axle: the pin in the beam's hole, moved with it.

In the main model, the line

```
1 71 110 31.076 145.165 1 0 0 0 0.105 -0.994 0 0.994 0.105 3673.dat
```

is read with its part at 110 28.271 148.28, turned to 1 0 0 0 0 -1 0 1 0.

### 42113-1: right-gear-beam-side-pin

Signed off by orchestrator (decision 424), 2026-12-22.

Goes with right-gear-beam-on-its-axle: the pin in the beam's hole, moved with it.

In the main model, the line

```
1 0 110 34.032 173.286 -1 0 0 0 0.105 0.994 0 0.994 -0.105 6628.dat
```

is read with its part at 110 28.267 176.556, turned to -1 0 0 0 0 1 0 1 0.

### 42113-1: left-gear-beam-on-its-axle

Signed off by orchestrator (decision 424), 2026-12-22.

Goes with gear-crank-on-its-bearings: the left leg's beam sits on the other tan axle by an axle hole (step 18, page 24), so it stands as the right one does, at 45 degrees, where the file has 40.

In the main model, the line

```
1 72 -100 0 120 0 1 0 -0.642 0 0.766 0.766 0 0.642 32140.dat
```

is read with its part at -100 0 120, turned to 0 1 0 -0.7071 0 0.7071 0.7071 0 0.7071.

### 42113-1: left-gear-beam-pin

Signed off by orchestrator (decision 424), 2026-12-22.

Goes with left-gear-beam-on-its-axle: the pin in the beam's hole. The file has it 1.8 LDU from the hole.

In the main model, the line

```
1 71 -110 32.418 145.339 1 0 0 0 0.088 -0.996 0 0.996 0.088 3673.dat
```

is read with its part at -110 28.271 148.28, turned to 1 0 0 0 0 -1 0 1 0.

### 42113-1: left-gear-beam-side-pin

Signed off by orchestrator (decision 424), 2026-12-22.

Goes with left-gear-beam-on-its-axle: the pin in the beam's hole.

In the main model, the line

```
1 0 -110 33.136 173.848 1 0 0 0 0.088 -0.996 0 0.996 0.088 6628.dat
```

is read with its part at -110 28.267 176.556, turned to 1 0 0 0 0 -1 0 1 0.

### 42113-1: left-gear-leg-as-the-right

Signed off by orchestrator (decision 424), 2026-12-22.

The left leg stands as the right one does: both are worked by one crank through equal beams and links (steps 18 to 24, pages 24 to 33). The file has it 1 degree off the right one's place.

In the main model, the line

```
1 71 -110 40 200 1 0 0 0 0.155 -0.988 0 0.988 0.155 42113 - land1.ldr
```

is read with its part at -110 40 200, turned to 1 0 0 0 0.172 -0.9851 0 0.9851 0.172.

### 42113-1: left-gear-link

Signed off by orchestrator (decision 424), 2026-12-22.

The left link, from its beam's pin to the leg's axle: with the beam at 45 degrees and the leg as the right one stands, its two holes are 40.0 LDU apart, as the link's are.

In `42113 - land1.ldr`, the line

```
1 15 -10 -37.59 -10.49 0 1 0 0.476 0 0.88 0.88 0 -0.476 32523.dat
```

is read with its part at -10 -36.483 -8.671, turned to 0 1 0 0.5664 0 0.8241 0.8241 0 -0.5664.

### 42113-1: right-gear-link

Signed off by orchestrator (decision 424), 2026-12-22.

The right link, from its beam's pin to the leg's axle: with the beam at 45 degrees and the leg where the file has it, its two holes are 40.0 LDU apart, as the link's are.

In `42113 - land2.ldr`, the line

```
1 15 -10 -37.59 -10.49 0 1 0 0.476 0 0.88 0.88 0 -0.476 32523.dat
```

is read with its part at -10 -36.483 -8.671, turned to 0 1 0 0.5664 0 0.8241 0.8241 0 -0.5664.

### 42113-1: nose-gear-beam-pin

Signed off by orchestrator (decision 424), 2026-12-22.

The pin between the nose leg's link and the dark grey L-shaped beam that works it stands 1.9 LDU from the beam's hole. The booklet's step 80 (page 71, https://lego.brickinstructions.com/en/lego_instructions/set/42113) shows a light grey pin and a black one in that beam, and step 81 (page 73) the leg's white link going onto the light grey one. The file draws the pin as if the beam stood at 45 degrees; the beam, which the long beam to the main legs sets, stands at 42. Moved into the beam's hole.

In `42113 - front.ldr`, the line

```
1 71 -30 -11.716 68.284 1 0 0 0 0 1 0 -1 0 3673.dat
```

is read with its part at -30 -13.109 69.612.

### 42113-1: nose-gear-link

Signed off by orchestrator (decision 424), 2026-12-22.

Goes with nose-gear-beam-pin: the white link, from that pin to the leg's axle. The two are 40.1 LDU apart, as the link's holes are (40.0), so the leg stays where the file draws it.

In `42113 - landfront.ldr`, the line

```
1 15 -10 -36.479 -8.649 0 1 0 0.568 0 0.824 0.824 0 -0.568 32523.dat
```

is read with its part at -10 -35.93 -7.847, turned to 0 1 0 0.6059 0 0.7955 0.7955 0 -0.6059.

### 42114-1: front-shaft-axle-a-stud-back

Signed off by Erik, 2026-11-25.

The front axle's differential gets no drive: one axle of the drive shaft that runs forward under the cab, an axle 4 with a stop in its middle (99008, p1030, in 42114 - cabin.ldr), is a stud off. From the LDraw shapes alone: as the file has it, the axle's rear end only touches the connector that should drive it, without entering it, and its front half fills the next connector from end to end, in the same socket as another axle, the two overlapping by 19 LDU. Moved one stud (20 LDU) back, to local z -210, the axle sits 20 LDU in each connector and overlaps nothing, and its stop sits in the round hole it is made for. The booklet's step 275 (page 172, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6332383.pdf#page=172) does not show the shaft clearly enough to settle it.

In `42114 - cabin.ldr`, the line

```
1 19 0 -20 -190 0 1 0 0 0 1 1 0 0 99008.dat
```

is read with its part at 0 -20 -210.

### 42114-1: torque-limiter-placed

Signed off by orchestrator (decision 424), 2026-12-21.

The file defines the submodel 42114 - torquelim.ldr (line 554: a slip clutch in two halves on a yellow axle 3, a red connector, two red pins, a black pin and a yellow bent beam) but places it nowhere. The booklet builds it in steps 44 to 48 (page 33, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6332383.pdf#page=33) and puts it on the gearbox in step 49 (page 34, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6332383.pdf#page=34), at its lower front corner; the main file goes from step 43 to step 50 (its lines 124 and 125) with nothing between. The place, from the parts already there: the white half's axle hole takes the front end of the gearbox's lowest middle axle (x 0, y 20, ending at z -170), and the red pin on the beam's upright fills the holes at x 40, y -20 of the two beams there (their front face at z -210). Each of the two gives the same place, 0 20 -220. Not used to find it, and right as well: the limiter's two front pins then fill two holes of the next module's frame, at x -40, y 20 and x 40, y -20. None of its eight parts is loose. With it, the check of the set's seven functions gives the same verdicts.

Added to the main model:

```
1 16 0 20 -220 0 0 -1 0 1 0 1 0 0 42114 - torquelim.ldr
```

### 42121-1: boom-pivot-on-its-shaft

Signed off by orchestrator (decision 424), 2026-12-23.

The file's own numbers: the boom's sub-model is turned by cos 0.296 and sin 0.955, so its pivot, 50 LDU along the boom, stands at y -40.00, on the shaft's line, but at z -23.825 + 0.296 x 50 = -9.03, where the shaft, its bearings and the knob stand at -10: two halves of one shaft drawn 0.97 LDU apart. At z -24.8 the pivot stands at -10 as well. A second sign: the axle p72 4519 through the tip p46 92696 of the boom's linear actuator stands 1.04 LDU beside the actuator's axis as drawn, and 0.06 LDU beside it after the move.

In `42121 - excavator.ldr`, the line

```
1 71 0 -87.752 -23.825 1 0 0 0 0.296 0.955 0 -0.955 0.296 42121 - arm.ldr
```

is read with its part at 0 -87.752 -24.8.

### 42131-1: function-gear-onto-the-rings-shaft

Signed off by orchestrator (decision 424), 2026-12-23.

Book 1, step 116 (page 114, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6403271.pdf#page=114): the tan 20 tooth gear is already on the yellow axle that carries the red clutch gears and the driving rings, beside the 12 tooth gear of the function motor, and the red bush goes onto the neighbouring yellow axle, under the orange catch, where step 117 (page 115) adds the orange beam; step 120 (page 118) shows the same. The file has the gear and the bush exchanged, so the function motor's gear meshes with nothing.

In `42131 - gearbox.ldr`, the line

```
1 19 80 0 -200 0 -1 0 -1 0 0 0 0 -1 42131 - 18575.dat
```

is read with its part at 40 0 -200.

### 42131-1: red-bush-onto-the-catch-shaft

Signed off by orchestrator (decision 424), 2026-12-23.

Book 1, step 116 (page 114, https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6403271.pdf#page=114): the tan 20 tooth gear is already on the yellow axle that carries the red clutch gears and the driving rings, beside the 12 tooth gear of the function motor, and the red bush goes onto the neighbouring yellow axle, under the orange catch, where step 117 (page 115) adds the orange beam; step 120 (page 118) shows the same. The file has the gear and the bush exchanged, so the function motor's gear meshes with nothing.

In `42131 - gearbox.ldr`, the line

```
1 4 40 0 -200 0 1 0 1 0 0 0 0 -1 3713.dat
```

is read with its part at 80 0 -200.

### 42131-1: blade-lift-shaft-in-one-line

Signed off by orchestrator (decision 424), 2026-12-23.

The file's own numbers: the blade lift's upright shaft is two axles 32073 end to end, the lower one at 80 -320 640 and the upper one at 79 -260 640 with its 12 tooth gear 32270 at 79 -300 640. A stiff shaft cannot have a step of 1 LDU, and it could not turn. The upper axle and its gear go to x 80. The shapes: as drawn and as moved the gear touches the same three parts, the beam 41239 and the connector 87408 by their faces and the 20 tooth gear 6589 by its teeth, and the axle touches only what it is joined to; neither is pushed into anything.

In `42131 - bull.ldr`, the line

```
1 14 79 -260 640 0 0 1 -1 0 0 0 -1 0 32073.dat
```

is read with its part at 80 -260 640.

### 42131-1: blade-lift-shaft-gear-in-line

Signed off by orchestrator (decision 424), 2026-12-23.

The file's own numbers: the blade lift's upright shaft is two axles 32073 end to end, the lower one at 80 -320 640 and the upper one at 79 -260 640 with its 12 tooth gear 32270 at 79 -300 640. A stiff shaft cannot have a step of 1 LDU, and it could not turn. The upper axle and its gear go to x 80. The shapes: as drawn and as moved the gear touches the same three parts, the beam 41239 and the connector 87408 by their faces and the 20 tooth gear 6589 by its teeth, and the axle touches only what it is joined to; neither is pushed into anything.

In `42131 - bull.ldr`, the line

```
1 0 79 -300 640 0 1 0 0 0 -1 -1 0 0 32270.dat
```

is read with its part at 80 -300 640.

### 42131-1: blade-lift-cross-block-right

Signed off by orchestrator (decision 424), 2026-12-24.

Book 1, step 417, page 311 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6403271.pdf#page=311): the cross block goes on with its axle pin, and step 418, page 312 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6403271.pdf#page=312): the axle 3 with stop goes through the beam 7 into it. In the file the cross block is turned 5 degrees about the shaft it sits on, as that shaft's own parts are, so the axle (p4223 24316, which stands straight) misses its hole and is read as passing by, and the block hangs on the shaft by one pin and turns with it. Turned straight about that shaft its hole stands on the axle to 0.02 LDU.

In `42131 - bull.ldr` (p4221 42003), the line

```
1 0 180.076 -302.456 604.013 -0.087 0.996 0 -0.914 -0.079 -0.399 -0.397 -0.034 0.917 42003.dat
```

is read with its part at 180 -304.036 603.333, turned to 0 1 0 -0.917 0 -0.399 -0.399 0 0.917.

### 42131-1: blade-lift-cross-block-left

Signed off by orchestrator (decision 424), 2026-12-24.

Book 1, step 388, page 293 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6403271.pdf#page=293): the cross block goes on with its axle pin, and step 389, page 294 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6403271.pdf#page=294): the axle 3 with stop goes through the beam 7 into it. In the file the cross block is turned 5 degrees about the shaft it sits on, as that shaft's own parts are, so the axle (p4148 24316, which stands straight) misses its hole and is read as passing by, and the block hangs on the shaft by one pin and turns with it. Turned straight about that shaft its hole stands on the axle to 0.02 LDU.

In `42131 - bull.ldr` (p4146 42003), the line

```
1 0 -180.076 -302.457 604.012 -0.087 -0.996 0 0.914 -0.079 -0.399 0.397 -0.034 0.917 42003.dat
```

is read with its part at -180 -304.037 603.332, turned to 0 -1 0 0.917 0 -0.399 0.399 0 0.917.

### 42131-1: blade-tilt-end-piece-left

Signed off by orchestrator (decision 424), 2026-12-24.

Book 2, step 1137, page 342 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6403276.pdf#page=342) and step 1138, page 343 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6403276.pdf#page=343): the eye of each tilt actuator is held to its end piece on the blade by an axle with a red bush, the one side the mirror of the other. In the file the left end piece stands 1.5 LDU further from the blade's axle (p6595) than the right one from its own (p6591), so it has no hinge there and the actuator is not joined to the blade. Set as the mirror of the right one, it has.

In `42131 - blade.ldr` (p6596 42131 - 69819), the line

```
1 0 -380.605 -40.767 93.269 0.037 0.999 -0.009 -0.899 0.037 0.437 0.437 -0.009 0.899 42131 - 69819.dat
```

is read with its part at -380 -42.245 93.592, turned to 0 1 0 -0.899 0 0.438 0.438 0 0.899.

### 42131-1: blade-tilt-end-piece-axle-left

Signed off by orchestrator (decision 424), 2026-12-24.

The axle in the end piece (p6596), moved with it by the same 1.5 LDU: the mirror of the right one (p6593). Book 2, step 1137, page 342 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6403276.pdf#page=342) and step 1138, page 343 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6403276.pdf#page=343): the eye of each tilt actuator is held to its end piece on the blade by an axle with a red bush, the one side the mirror of the other.

In `42131 - blade.ldr` (p6597 87083), the line

```
1 72 -380.53 -42.566 94.143 0.037 0.999 -0.009 -0.899 0.037 0.437 0.437 -0.009 0.899 87083.dat
```

is read with its part at -380 -44.042 94.469, turned to 0 1 0 0.899 0 -0.438 -0.438 0 -0.899.

### 42131-1: blade-tilt-end-piece-bush-left

Signed off by orchestrator (decision 424), 2026-12-24.

The red bush on the end piece's axle (p6597), moved with it by the same 1.5 LDU: the mirror of the right one (p6594). Book 2, step 1137, page 342 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6403276.pdf#page=342) and step 1138, page 343 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6403276.pdf#page=343): the eye of each tilt actuator is held to its end piece on the blade by an axle with a red bush, the one side the mirror of the other.

In `42131 - blade.ldr` (p6598 3713), the line

```
1 4 -379.485 -67.745 106.391 -0.009 0.999 -0.037 0.437 0.037 0.899 0.899 -0.009 -0.437 3713.dat
```

is read with its part at -380 -69.208 106.743, turned to 0 1 0 0.438 0 0.899 0.899 0 -0.438.

### 42131-1: blade-tilt-rod-left

Signed off by orchestrator (decision 424), 2026-12-24.

The rod, aimed from its barrel at the end piece where that now stands: its eye moves 1.5 LDU and sits on the axle (p6597). Book 2, step 1137, page 342 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6403276.pdf#page=342) and step 1138, page 343 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6403276.pdf#page=343): the eye of each tilt actuator is held to its end piece on the blade by an axle with a red bush, the one side the mirror of the other.

In `42131 - bladesupport1.ldr` (p6010 62274c01), the line

```
1 72 2.57 -191.997 -30.431 0 0.999 0 0.899 0 -0.438 -0.439 0 -0.898 62274c01.dat
```

is read with its part at 2.635 -193.373 -30.11, turned to -0.037 -1 0.011 -0.896 0.029 -0.444 0.443 -0.026 -0.896.

### 42131-1: push-arm-right-along-its-length

Signed off by orchestrator (decision 424), 2026-12-24.

Book 2, step 975, page 237 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6403276.pdf#page=237): an axle with stop and a red bush hold the rear of a push arm to the track frame; step 1137, page 342 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6403276.pdf#page=342) and step 1138, page 343 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6403276.pdf#page=343): the same hold the front of each arm to the blade. In the file the right arm's rear hole stands 2.3 LDU in front of its axle and its front hole 3.5 LDU in front of its own, so the arm is held at neither end; the left arm's two stand on theirs to 0.01 LDU. The arm goes 2.9 LDU back along its length and is not turned. The file's two axles are 1.0 LDU nearer to each other than the arm is long, so no place fits both to better than about 0.6; this one shares that between them.

In `42131 - bull.ldr`, the line

```
1 14 -372.721 -20 780.22 -0.998 0 0.061 0 1 0 -0.061 0 -0.998 42131 - bladesupport2.ldr
```

is read with its part at -373.128 -20 777.3.

### 42131-1: push-arm-right-ball-shaft

Signed off by orchestrator (decision 424), 2026-12-24.

Book 2, step 974, page 236 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6403276.pdf#page=236): the axle with the ball goes onto the arm's shaft, step 975, page 237 (https://www.lego.com/cdn/product-assets/product.bi.core.pdf/6403276.pdf#page=237): the ball stands in its cup as the arm goes on. Set as the mirror of its twin on the left arm, it stands 1.8 LDU from its cup's own place, as the twin does.

In `42131 - bladesupport2.ldr`, the line

```
1 71 21.642 -19.309 560.015 -0.996 -0.014 -0.067 -0.008 0.992 -0.125 0.066 -0.124 -0.987 42131 - 77590.dat
```

is read with its part at 21.259 -20.15 555.301.

<!-- errata: end -->
