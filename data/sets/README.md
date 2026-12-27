# Per-set data

Everything Kinebrick knows about a real LEGO set that's too long or nested for its row in [models/technic-sets.csv](../../models/technic-sets.csv), one file per set (`<set>.json`, e.g. `855-1.json`), in three sections kept apart by where they come from (see [Per-set data](../../ARCHITECTURE.md#per-set-data)):

| Section | What | Written by |
|---|---|---|
| `imported` | `instructions`: the set's building instructions as downloaded into `omr/instructions/`, each LEGO PDF (`url`, `file`, in the order LEGO's site lists them) or a folder of scans (`url`, `folder`, `pages`). Empty where neither was found. | `npm run instructions` |
| `curated` | `model`, `instructions`, `functions` (below), `questions` for someone who knows the set, `airPairings` where the file draws no hoses, `obstacles` where something stands in the model's way, and `settings`: Kinebrick's own lines for a set in `models/`, by its file name there, which `npm run import` puts into that file | People, or agents' drafts that people review |
| `generated` | What Kinebrick does with each of the set's functions today, its model's loose parts, and the commit and date they were measured at (see [The function check](../../ARCHITECTURE.md#the-function-check)) | `npm run functions`, afresh each time |

```json
{
  "set": "855-1",
  "imported": { "instructions": [ { "url": "https://lego.brickinstructions.com/en/lego_instructions/set/855", "folder": "omr/instructions/855-1/", "pages": 21 } ] },
  "curated": {
    "model": "models/855-Mobile Crane.mpd",
    "instructions": "omr/instructions/855-1/ (scans; the crane is pages 1-13, the tipper truck after)",
    "functions": [
      {
        "does": "The crank high on the cab's right side extends the boom's blue inner section.",
        "source": "book: boom steps 5-6, 9 and 13",
        "control": "p483 3736",
        "moves": ["p402 3703 against p315 3029"],
        "stays": ["p315 3029 against p162 3404"]
      }
    ]
  },
  "generated": {}
}
```

The set's name, year and links are in the CSV, not here.

`10001-1.mpd` is the LDraw Official Model Repository's Metroliner layout as published (CCAL 2.0), kept beside its set file because Kinebrick's copy in `models/` corrects it (see [docs/ldraw-errata.md](../../docs/ldraw-errata.md)); the other sets' originals are downloaded into `omr/` by `npm run omr`.

## Curated

| Field | |
|---|---|
| `model` | The model file the set's parts are counted in, for `functions`, unless a function names its own. |
| `instructions` | Which book or pages build the model, and where its functions are drawn, in plain English. |
| `functions` | What each of the set's controls is supposed to do: drafted from its building instructions and checked by someone who knows the set. They're the reference the joints probe lacks: it can tell that a control moved, but not whether it moved the right thing. |
| `questions` | What the instructions leave open, each a `question`, with its `answer` once someone gives one. |
| `airPairings` | For a set whose file draws no hoses: which valve's outlet feeds which cylinder's port, each with the booklet's page as its `source`. `data/air-pairings.json` is made from them. |
| `obstacles` | For a set with something beside the model that is to stop it: its `parts`, each by its number and name, and a `note` with the booklet's page. The model passes through any other loose thing on the ground. Only the 42082 has one, its three wall frames. `data/obstacles.json` is made from them (`npm run obstacles`). |
| `settings` | Kinebrick's own LDraw lines for a set in `models/`, by its file name there (`"854-Go Kart": ["0 !KINEBRICK SCRUB [percent=16]"]`; `"10001-Metroliner": ["0 !KINEBRICK SQUARE"]`, which also has `npm run import` square up the main file's rounded rotations, see [ARCHITECTURE.md](../../ARCHITECTURE.md#trains)). |

## Functions

Each function has:

| Field | |
|---|---|
| `name` | A short name for its row on the viewer's Mechanisms card, where it has one. |
| `does` | What it does, in plain English, as the set's owner would say it. |
| `mechanisms` | The kinds of mechanism it uses, from [data/mechanisms.json](../mechanisms.json), each optionally followed by a colon and a short detail (`"driving-ring-gearbox: 4 speeds"`). The [mechanism catalog](../../docs/mechanisms/README.md) is made from them by `npm run mechanisms`. Tagging a newly surveyed set, use the kinds already listed, and add a kind to `data/mechanisms.json` only when none fits without stretching its meaning, so that a new mechanism shows up as new (the catalog's timeline ends with the newest kinds); then run `npm run mechanisms`. |
| `source` | Where that comes from: `book:` and the steps or pages that show it, or `inferred:` and why, where the book doesn't show it. |
| `control` | The part a person turns or pushes to work it, or a list of parts that each do it alike (four outriggers). Left out where nothing is worked by hand. |
| `moves` | Parts that must move when the control is worked, each against the frame or `against` another part. The control itself must always move. |
| `stays` | Parts that must not move, against the frame or `against` another part. |
| `together` | `true` for controls worked as one, all turning at once, as pushing a vehicle along turns its wheels: the first is turned, and the others turn with it, about the same axis and as fast. Without it each control is worked on its own, which for a vehicle nothing stands on the ground turns one wheel and lets its differential turn the other back. |
| `first` | Controls to work first, in order, each `{"control": "p12 3482", "by": 1.5}` (radians, or LDU for a slide), or for a driving ring `place`, the gear it clicks against, or with `slide` a part slid along its axle; for a function that only works after another one (lower the implement, then roll). |
| `held` | Parts frozen while the control is worked, as an Alt-click freezes them; or, by control, the parts that each one's working holds (one rear wheel turned with the other held). |
| `lifted` | `true` where the model is held off the ground while the control is worked, as with the viewer's **Lift off the ground**. |
| `air`, `ways` | For a pneumatic function, whose control is a valve's lever: `air` names the function that is its pump, which needn't be worked, and `ways`, where it's given, says for each cylinder which way each place of the lever drives it. |
| `springBack` | `true` where a hand pushes a sprung part and the spring brings it back. `moves` then names the shock absorbers. |
| `hangs` | The parts that hang by their weight, and must stay hanging as the control moves what carries them. |
| `slips` | `true` where a clutch slips at the end of the travel. The control is then turned to its stop and on past it. |
| `skip` | Why it isn't modelled: a ratchet, a brake or a pull-back motor, say, matters only under a force that Kinebrick doesn't have yet. Kept so it isn't forgotten. |
| `signedOff` | Who accepted a change to the function's list, when, and in what words. |
| `note` | Anything else, such as which test checks a function the fields can't express. |
| `model` | The model file it's tried on, and its parts counted in, for a set built as several models (the 858 Auto Engines' four engines); otherwise the set's `model`. A loose part in it, if it isn't the set's model, is listed in `generated` with the model it's in. |

A part is named as the joints probe names it: `p` and its place among the model's parts in file order, then its part number (`p483 3736`, the 484th part, a 3736). Its place is counted in the model file named by the function's `model`, or else the set's. Everything after the first space is the part's name, which may have spaces of its own (`p250 120270 - 4185a`).
