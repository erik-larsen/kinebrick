# Kinebrick Studio's example models

These are example and test models of [Kinebrick Studio](https://github.com/fhareide/kinebrick-studio), the LEGO Technic builder and mechanism simulator by fhareide. Kinebrick reads and moves them in its tests ([`tests/studio-examples.test.ts`](../../tests/studio-examples.test.ts)): each says in its own first lines what it does, and the tests ask for that. They are not on the viewer's menu, not in `packed/`, and not on the site.

- **Source:** https://github.com/fhareide/kinebrick-studio at commit `d2c7348ece75d3b4f8ec99726f07cca1ff592549` (26 December 2026).
- **Authors:** the Kinebrick Studio contributors. Each file's own `Author` line stands: "Kinebrick Studio examples", and in `conn/` "Kinebrick Studio test models". Two of the test models take their gears' places from models by Akiyuki, as their titles say: `gears_tilted.ldr` and `bevel-24014.ldr`.
- **License:** [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), as that repository's `data/README.md` and each file's own `!LICENSE` line say. Kinebrick's own license, MIT, does not cover them.
- **Changes:** none. Every file is a copy to the byte, line endings included.

| Folder here | Folder there | Files |
|---|---|---|
| this one | `data/examples/` | all ten: 9V speed regulator, Battery box and motor, Cam, Crank and rocker, Geneva drive, Linear actuator, Pendulum, Ratchet, Seesaw, Two cranks from one motor |
| `wip/` | `data/examples/wip/` | sixteen of its models: Band lever, Chain, Crown gear, Flexible axle, Friction drive, Gear tensioner, Knob wheels, Latch, Old turntable, Sliding gearbox, Slip clutch, Steering link, Tread, Tripped ratchet, Turntable, Worm drive |
| `conn/` | `tests/models/conn/` | four of its models: bevel-24014, gears_8_24_half, gears_tilted, turntable-60-gears |

The `0 !KINEBRICK` lines in them are Kinebrick Studio's own settings (what stands on the ground, what has weight, the timeline). Kinebrick has lines of the same name but reads none of these: it passes over them as comments.
