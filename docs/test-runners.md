# Test runners

A test runner is another computer on the local network that takes heavy runs off the main machine: the function check (`npm run functions`), the tests (`npm test`) and a gate's runs in the viewer. You start a run on the main machine. It splits the work, sends each runner its share, collects the results, and does itself whatever a runner did not finish. No Claude session runs on a runner. The design is in decisions 454 and 456 of [plan.md](plan.md).

In this note, `runner-host` stands for the runner's address, `runner-account` for the account on it, and `/Users/runner-account` for that account's home folder. The real names are not in the repository.

## Run a job

Commit first: a runner sees only the commit, so a checkout with uncommitted changes is refused. The commit need not be on GitHub. It goes to the runner directly, under a ref of its own (`refs/runner/<commit>`).

```bash
npx tsx scripts/runner/dispatch.ts status
```

```bash
npx tsx scripts/runner/dispatch.ts functions 8022-1 42021-1 8260-1
```

```bash
npx tsx scripts/runner/dispatch.ts functions --all --limit 240
```

```bash
npx tsx scripts/runner/dispatch.ts tests
```

- `status` asks every runner who it is and how long it has been up since its start, and says why one can't be used now.
- `functions` takes whole set names, or `--all`. `--skip`, `--limit` and `--whole-way` are the function check's own options. A gate's check runs with `--whole-way`, here or with `npm run functions`: a function signed as moving little otherwise keeps a shorter turn, and the gate's close then fails.
- `tests` gives each machine an equal share of the test files. `--shard 1/3` runs only that share, on one machine.
- `--on imac,here` uses only these machines; `here` is the main machine. Without it, every runner on the list that may do the job takes a share, and so does the main machine.
- `--minutes 60` gives a share up after so long. The default is 180.
- `--out <folder>` says where the logs, the results and `report.md` go. The default is `~/.cache/kinebrick/runs/<time>`.

The sets are split by the seconds that their last check took, the slowest first, each to the machine that would have done it first. A machine counts by its processes times their speed. After a function check, `npm run ratchet` says what got worse, as after any other check.

## Prove a branch

A branch that changes how models are read or solved in general is proven by one runner's check of all sets at its commit (decision 763 of [plan.md](plan.md)). The check needs no checkout of the branch, stores nothing in `data/sets/`, and runs nothing on the main machine.

```bash
npx tsx scripts/runner/dispatch.ts check claude/some-branch --on imac
```

It takes a branch as it stands on GitHub, or a commit's id. Set names after it check only those sets. The report compares the runner's new records with two others.

| | The records that the commit itself stores | The runner's own records of an earlier commit |
| --- | --- | --- |
| Each function's verdict | compared | compared |
| Counts: ways not back, ways not back by the solver's own way, torn ways, ways whose loops open as the springs go home, strayed parts, parts moved by the wrong amount | compared | compared |
| What `npm run ratchet` calls worse | compared | compared |
| All other figures | **not compared**, as another chip gives other last digits | compared; differences up to a millionth are left out |

- **Against the stored records:** a verdict or count near a limit can still differ for a digit alone. It can also differ because the branch changed its code after it stored its records.
- **Against the runner's own records:** both were made on the same chip, so what differs comes from the code or the data. This is the sharper of the two comparisons. It takes the nearest earlier commit of the branch whose records the runner has for all these sets. `--base <commit>` names another one. So check a gate's join first, and its branches after it have something to be compared with.
- **A setting for the check:** `--with KINEBRICK_SOMETHING=1` runs the check with it, for example to write a count along. What the check writes to its error output is in the runner's `log.txt`. The report names the setting, as a difference can come from it. If the runner's records of that commit are kept already, the command refuses, as other branches may be compared with them; `--replace` lets the new ones take their place. Never do that with a setting that changes results.
- **A slow setting:** the check stops a process after 60 minutes. `--limit 240` gives it more, for a setting that makes the functions slower, such as a quarter of the usual step; `--minutes 420` then gives the whole job more than its 180.
- **Functions alone:** where functions share a process, the check also runs some of them in a process of their own (one in twenty; all with `--with KINEBRICK_ALONE=1`), and both must come out the same. The report says whether they did, and names each that differs. If the check said nothing of it, the report says that no function was compared. That setting changes no result, so `--replace` is safe with it.
- **The records** are kept in `~/.cache/kinebrick/records/<runner>/<commit>/` on the main machine. `compare claude/some-branch --on imac` writes the report again from them, without the runner.
- **The parts library and the model files** must be the same on both machines, file by file and by what is in them; otherwise the check does not start. The report names a digest of each beside the commit, and says so if the earlier records were made with other files.
- **The command fails** (exit code 1) if a verdict or count differs, if something is worse, if a function comes out otherwise alone in a process, or if a set has no whole record. That means that the branch's owner has to look, not that the branch is wrong. Every figure that moved is in `figures.txt`, beside `report.md`.

All the tests at a branch's commit, on one runner:

```bash
npx tsx scripts/runner/dispatch.ts tests claude/some-branch --on imac
```

A test that fails there is named and not run again on the main machine. On the Intel iMac one is known to fail for its chip's digits alone: the 8826's handlebars, below.

### The tests without the models

GitHub's "Test the preview branches" runs the tests on what the repository holds and no more: there is no `ldraw/` and no `omr/` in it. A test that reads a model there without asking first whether it is there passes on the main machine and on a runner, and fails on GitHub. This finds it before a push:

```bash
npx tsx scripts/runner/dispatch.ts tests claude/some-branch --without-models --on imac
```

- **When:** at each step of a gate's join and at the gate's close, right after the tests with the models at the same commit.
- **How:** the runner makes a second checkout of the commit beside its clone and removes it afterwards. The clone keeps its models.
- **The report** names each test that fails. It compares the run with the runner's last whole run with the models at that commit: how many tests ran only there (each named in `skipped.txt`), which were skipped there too, and which failed there too. If there is no such run, it says so.
- **Measured** on 28 December 2026 on the iMac, on the `preview` that GitHub had failed (0329e82ea): it names the same 15 tests as GitHub, with as many passed (1,629) and skipped (1,273), in 100 seconds. On the next `preview`, with those tests mended, none fails.
- **What it does not find:** a difference that comes from GitHub's own machine, which has another Node and another system.

## Time single functions

The runner times functions one after the other, one process at a time. It first waits until the machine is quiet (a load below 1, for at most 10 minutes; `--wait` changes that).

```bash
npx tsx scripts/runner/dispatch.ts times claude/some-branch 42115-1:2 8110-1:1 --with KINEBRICK_NEST_NULLS=0 --rounds 2 --on imac
```

`42115-1:2` is function 2 of that set, counted from 1 as in the reports. `--with` runs each function with these settings and then without them, so that both ways share whatever else happens on the machine. The seconds are the check's own for the function, without loading the model. They hold for that machine only.

## Run a script for each set

A count over all sets, such as how often a rule fires, is a job of its own: the runner starts one script once for each set, with the set's name as its only argument, and brings back what it prints.

```bash
npx tsx scripts/runner/dispatch.ts script claude/some-count scripts/count-something.ts --on imac
```

- **The script has to be in the commit**, somewhere in `scripts/`. For a count that nobody needs again, commit it to a branch that is never merged. The runner takes no loose files.
- **The sets** are all of `data/sets/`, or those named after the script. `--with KINEBRICK_SOMETHING=1` gives the script settings.
- **The result** is `printed.txt`: what the script printed for each set, set by set. What it wrote to its error output is in the runner's `log.txt`, each line with its set's name in front. A set for which the script fails is named in the report, and holds up no other.
- **Memory:** nothing books it here, unlike in the function check. Try the largest set first (the 42082), and give fewer at a time with `--processes 4` if the script needs several GB for one.

## Play the viewer's runs

A gate plays every set in the viewer five times over, and some functions once more on the floor. A runner can do any of these runs for a share of the sets:

| Run | Script in `scripts/drags/` | Its records |
| --- | --- | --- |
| `sweep` | `sweep.ts`, with `--shift --listed` | `data/viewer/` |
| `floor` | `sweep.ts`, with `--shift --listed --floor`: the steerings that a list plays lifted, with the model on the floor. A report only | `data/viewer-floor/` |
| `floor-all` | the same with `--all-lifted`: every function that a list plays lifted, but wheels without an end | `data/viewer-floor/` |
| `play` | `panel.ts` | `data/panel/` |
| `menu` | `menu.ts` | `data/menu/` |
| `pairs` | `switch.ts --pairs` | `data/pairs/` |
| `locomotion` | `locomote.ts`, every row | `data/locomotion/` |

```bash
npx tsx scripts/runner/dispatch.ts viewer claude/some-join play --on imac,linux
```

```bash
npx tsx scripts/runner/dispatch.ts viewer claude/some-join sweep 8275-1 42083-1 --on linux
```

- **What it does:** the sets are split over the runners named, or over all that may do it. Each runner serves the viewer from its own checkout, to itself alone, and starts the script once for each set, several at once, the slowest first.
- **Verdicts only.** The report names every verdict that is not the one the commit stores. A difference in the reason alone is left out.
- **Two more tables for the pairs.** A pair that is blocked by what the earlier row left has a verdict of its own, "blocked", and it differs too where something else blocks it now. Records from before 31 December 2026 may not list such pairs. Where the stored record could not tell, the pair stands in a table of its own and does not count as a difference. A pair that failed once and passed when played again is only reported: it passes.
- **Chains, tracks and belts.** The sweep and Play read every loop four times a second while a row moves it, and keep in the record how wide its joints came open. A row whose loop comes apart, whose wheel turns under links that stand, whose links open off their place, or that leaves behind a part its links carry does not pass, and its reason names the loop. What counts is in `scripts/loop-joints.ts`, with the one set that is held at a figure of its own.
- **Motors in the sweep.** Part B leaves a motor running until its output has turned as far as the check turned it, or has been at both its ends, or has stopped, or came no further in 60 of its turns. Turns in which it waits for a reading made beside the page do not count. The clock is only a last guard: after 60 seconds it ends the run, and the record says so in `motorGuard`, with how far the motor came and how far it should have. What such a motor moved shows nothing: the reason of the function names it, and so does the gate's close. A motor that never started is named as one, with what the page said. Each part's figure is the furthest it was in any frame, against the frame as it is after the motor has freed its pins.
- **No number.** Where the place of a listed part or of a control is no number in any reading, the sweep's verdict is "not decided", and its reason names the part. In Play the row does not pass then, and its reason names the part too. Play asks for it at each frame, and there of every part of the model, so also of the output of a motor.
- **Another mode.** A set whose stored record was swept with other options than the run's is played, but no record is written. The sweep then ends with an error code, and the report names the set among those of which no record came back. A set with nothing to play is not named.
- **Errors on the page.** The sweep, Play and the pairs keep every error that the page threw and nobody caught, with its function and file. A row or a pair during which one was thrown does not pass. Some errors come only once the sweep has pulled a part back home, so a sweep with `--no-pull` proves nothing about them. A set where one comes at every move takes long: the 42039's function 5 took 22 minutes instead of 35 seconds.
- **No runner's record is stored** in `data/`, there or here. The records are kept in `~/.cache/kinebrick/viewer/<runner>/<commit>/<run>/`, each with a line `madeOn` that names the machine. Their frame figures are that machine's. There are two exceptions: the records of the [two runs on the floor](#the-runs-on-the-floor), which go in as they came, and `data/viewer-seen.json`, which keeps of every run what the runners' pages showed of the loops and found wrong in silence (see [the order in a gate](#the-order-in-a-gate)).
- **The order** is fixed, with a commit between the steps: see [the order in a gate](#the-order-in-a-gate).
- **How many pages at once** is `pages` in the runner's entry, or `--processes`; 4 without either. `stages` in the entry gives another number for a single run: more pages are quicker, but in Play the frames get slower and less steady with them. A set is stopped after 60 minutes, or after `--limit`.
- **No software drawing.** Before it plays, the runner opens the viewer once and asks which graphics card draws it. Without a card, or without the browser, it plays nothing and says why.
- **Nothing is left running.** When the job ends or is stopped, the runner ends its viewer and every browser. Where the runner's script itself is killed, the next job of any kind does so before it begins.

### The runs on the floor

`floor` and `floor-all` are a report only. `floor` plays few functions and is made at each gate. `floor-all` plays many more and is made only when it is asked for. The main machine plays none of either, so they have no list for it, no audit and no rows for slow frames. Their records may be a runner's, which no other record in `data/` is:

```bash
npx tsx scripts/runner/dispatch.ts take ~/.cache/kinebrick/runs/2026-12-30T01-00-00
```

This puts them into `data/viewer-floor/` as they came. Three things hold for them:

- Each record names its machine, in the line `madeOn`. One without it is not taken.
- No verdict, no frame figure and no green set is read from that folder.
- The report of a gate's close says on which machine each finding was made. A finding is a lead: it is played on the main machine's page before anyone acts on it.

Both runs write to the same folder. Where a record has fewer functions than the one that is there, `take` names the functions. It writes over that one only if it was made with other code (as [the order in a gate](#the-order-in-a-gate) says it): after a `floor-all` at a gate, the smaller record of the same gate's `floor` is not taken. `take` also names the sets for which no record came back, whose older record still stands, and refuses a record of a set that was not asked for. Where two runners have a record of one set, it takes the one in which more was measured, and names what the other did not measure. In each of these cases it ends as a run to look at.

### The order in a gate

Each run reads the records of the one before it from the commit it is given. Play has a row only where the sweep's record says that it is shown, and the menu and the pairs only where Play's record says too that it plays. So a gate takes these steps in this order and skips none:

A gate's viewer runs are always started with `--base <the gate before>`, the commit of that gate's same run. One of which no runner keeps a record is refused, with the commits that are kept. Without it no frames of a runner are compared with anything, and no row is played here because it was slow there: the report only counts the rows that had under 20 frames a second on a runner and are not stored so.

1. The locomotion test and the sweep go out, on the gate's commit.
   Beside them `npx tsx scripts/loops.ts` lays every chain, track and belt on its path without a page and writes `data/loops/`, a record for every set, also for one without any. It fails on a loop that comes apart or can't be laid, and on a set that has fewer loops than its record had: such a record stays as it is until someone has looked and taken the file away. They are committed with the sweep's records.
2. The sweep's records are finished in `data/viewer/`, with what the main machine played itself (`take`), and committed together with `data/viewer-runs.json` and `data/viewer-seen.json`.
3. Play goes out, on that commit.
4. Play's records are finished in `data/panel/` in the same way, and committed, again with those two files.
   What goes wrong there and is no single row's own (an error between two rows, or as the model opens) fails none of them, but it keeps its set from green until it is explained. So does a fault in the roll, one that came only as the frames were measured again, and one in `data/loops`. The explanation goes into `data/faults-explained.json` with the fault's own words (a loop's figure covers that figure and anything under it), and with `until`: the commit that mends it. A session may propose one (`proposed`); it counts once the orchestrator has signed it with the number of a decision.
5. The menu and the pairs are played, on that commit. They are short, and by default stay on the main machine.

`data/viewer-runs.json` says which sets were held against which commit, in the sweep, in Play and, where the runners play them, in the pairs. It is needed because a row that the runners found the same keeps its older record.

`data/viewer-seen.json` says what the runners' pages showed of those sets that no stored record says: which loops moved, by which rows and how wide their joints came open, and what the page found wrong in silence (a rubber band or a string that can't be drawn). `take` writes it beside `data/viewer-runs.json`, from the runners' records as they are kept on this machine; commit both. Each set that came back has an entry, also where nothing was found. A row that no page measured (it died, was too slow, or the sweep cut its motor off) has a verdict all the same. Such a row is named in the entry under `notSeen`, with the machine and the first line of the reason, without addresses, paths and names of computers: where a runner's verdict is by chance the stored one and the main machine did not measure the row either, and where the row died on the main machine, as its record there is the one that is stored. `take` lists such rows, and then ends as one to look at. The entry is made from the records that the run's report was held against (`machines` in the run's `here.json`), from both where two runners have one of the same set, or, for a set of which no record came back, from what the main machine played of it whole. A run whose `here.json` is from before it named the machines gives no entries, and `take` says so: make its report again with `share`. It also says where a record is no longer kept. The runs on the floor are noted too, though their records go into `data/` whole: the two of them share those records, and only one of the two is kept there. What they found is told in the gate's close and holds no set from green. It holds no frames and no verdicts.

What a page finds in silence holds no set from green yet. The gate's close lists it once for each set, with how many green sets it would cost. `SILENCE_COUNTS_AGAINST_GREEN` in `scripts/green.ts` turns it on: then it holds its set until it is explained in `data/faults-explained.json`, with the kind `in silence`, and the gate fails for a set without an entry of this gate's run in `data/viewer-seen.json`, or with a row there that was not measured. There is no exception, also not for a set whose own record is new. An entry is of this gate if the ref that the close is held against has neither a run nor an entry of its commit; only such entries count for the loops that were seen to move, too.

The gate's close (`scripts/gate-close.ts`) also reads from it which sets have no record yet that could show a fault of the set as a whole. It names them in its section of the green sets, for each kind of fault, and fails until there are none.

The dispatcher looks whether the step before was taken. If its records were made at a commit with other code (anything under `src/`, the script of that run, or any file under `scripts/` that the script reads, but for the five that change no result: `NO_RESULT` in `scripts/runner/viewer.ts`), it says so when Play, the menu or the pairs start, and again at the top of their report, with how many rows or switches those records leave out at most. The run goes on all the same, and ends as one to look at: stop it, take the step before, and start again.

The rule has a reason. On 29 December 2026 all five went out on one commit with an older sweep and Play. The menu then left out 13 rows and the pairs 79 switches, and 11 of the gate's failures were among them.

### What the main machine plays itself

The records in `data/` come from the main machine alone. So after a run the report gives it a list of its own, in single rows for the sweep and Play and in whole sets for the others:

- every row whose verdict differs, a row that newly works too, and every set for which nothing came back;
- in the pairs, every set with a blocked pair of which the stored record could not tell, so that its record says it from then on;
- every row whose stored frames are under 20 a second in their worst second;
- every row whose frames on a runner fell by a third or more against the same runner's at the gate before, which `--base` names. A row may have two figures, played first and played after another row; only a figure that both records have is compared. One under 20 that the runner's earlier record lacks is played here too and named in the report, as nothing else would show it. A runner that has no records at that gate, as a new one, is held against the stored figures instead: every row under 20 there that is not stored under 20 is played here and named;
- every row of the twelve functions whose figures differ by chip;
- every row that no page measured on the runner, as it died there, was too slow or cut the row's motor off, though its verdict is the stored one;
- a tenth of the rows that the runners found the same, drawn by chance each time, as an audit. `--audit 0.3` draws three tenths.

The report gives three commands: one for the rows known beforehand, which can start at once beside the runners (it is printed when the run starts; the list is in `here-first.json` in the run's folder), one for those that the results call for, and one that takes both into the records:

```bash
npx tsx scripts/runner/dispatch.ts take ~/.cache/kinebrick/runs/2026-12-30T01-00-00
```

It puts each row that was played into its set's record in `data/`, with `from`: the commit, the time and the machine. The other rows of that record are marked with where they are from too, so that old frames never pass for new ones; a record without `from` was made as a whole at its own `commit`. It names every verdict that changed, says how many stored rows are from which commit, and lists every audited row that came out otherwise here than on the runner: a finding, which widens the audit. A row does not go into a record that was made in another way (its `mode`): then the whole set is to be played.

`share` makes the same report again from the records kept, without a run, with another `--base` or `--audit`. Beside the records a file `nothing.txt` names the sets in which the run had nothing to play. A set without a record that it does not name got lost. A run from before 2 January 2027 has no such file: `share` then names the sets of which there is no record at all, and leaves them out of the run:

```bash
npx tsx scripts/runner/dispatch.ts share claude/some-join play --base 6845be051 --audit 0.3
```

From the second shared gate on, the runners have frames of their own to compare with. Then `--slow moved`, together with `--base`, takes fewer of the rows stored under 20 frames a second: only those stored at 8 to 12, right at the bar, and those whose frames moved by a tenth or more, either way, on the runner that played them. The others keep this machine's stored figures. The status page shows when and at which commit each figure was taken.

After Play with `--base`, the report also compares each row's speed with the same machine's round at that commit: the middle value of its frames, its worst second, and its gaps over 200 ms. It names a row if its middle value fell by a quarter, if it has three gaps more, or if its worst second fell below 10. It is a report only: nothing is played for it. All rows are in `speeds.md` in the run's folder. For a row that Play pushes it also says how far the push went.

Two rounds can only be compared if the machine was about as busy in both, so play with the same number of processes. The report gives the machine's load in each round, and says so where one is more than half as high again as the other. On the PC on 31 December 2026, a round with a load of 8.7 had 104 of 786 rows a quarter slower than a round with 2.9; one with 3.2 had 3.

### What a runner needs for it

Beyond the rest:

1. **The test browser**, which is a download of its own and not part of `npm ci`. It is the version that the lock file's Playwright names, Chrome Headless Shell, from `cdn.playwright.dev` into the account's cache folder. It needs no administrator, but it needs Erik's yes, and again when the lock file has another Playwright:

   ```bash
   npx tsx scripts/runner/dispatch.ts browser claude/some-join --on linux
   ```

2. **Its account logged in at the screen**, again after each restart, and a machine that does not go to sleep.
3. **On Linux, `angle` in its entry**: the way the browser takes to the graphics card. Without it the browser draws in software there. A Mac needs none.
4. **`viewer` in its `uses`.**

This is tried out on the main machine only, with a second folder as the runner. No browser has run on a runner yet: which `angle` works on Linux, whether a browser started over SSH reaches the card of a Mac, and how many pages a machine plays at once are still to be found.

## What happens when a runner fails

A runner sends each set's record as soon as that set is done. If the runner fails, goes silent for 3 minutes, or loses its connection, the records that came back are kept, and the main machine checks the other sets. The same happens for a set whose check failed or ran out of time there. A share of the tests is run again whole. The report names what was taken back, and why.

A runner is left out from the start if it does not answer, is busy, has another version of Node, has other files in `ldraw/` or `omr/` (their names and sizes are compared), or has another chip than the list says. If the dispatcher is stopped, or the connection drops, the runner stops its job by itself.

## A runner with another kind of chip

An Intel chip gives the same verdicts as an Apple chip, but not the same last digits, because Node's `Math.sin` and its like differ between them. So the `chip` in a runner's entry decides what its results count for:

- **The same chip as the main machine:** its records go into `data/sets/`, as if they were made on the main machine.
- **Another chip:** its results count for verdicts and tests only. Its records stay in the run's folder. They are never put into `data/sets/` and never compared digit for digit. Where a function's verdict is not the stored one, the main machine checks that set again, and the report shows all three: stored, there, and here. A test file that fails there is run again on the main machine too, and counts as a failure only if it fails there as well.

Measured on 26 December 2026 on an Intel machine, against the stored records of the same commit: all 1,232 functions of the 186 sets have the same verdict, 931 stored values differ in their last digits (by less than 1e-6), and 39 differ plainly, in 18 sets. In a third of the tests, 99.8% (920 of 921) pass there. The other one, on the 8826's handlebars (steps of 0.035 radian), fails there and passes on an ARM machine: both chips agree for 29 of its 46 steps and part in the next one, where one rear wheel stops rolling and another goes on.

Most of those plain differences are not the chip's. A commit may store records from before its own last change to the code, so compare two machines only where `generated.replay.code` is the same in both records. On 28 December 2026 the functions that differed plainly were run again on the main machine with the same code: 8 of 31 hang on the chip.

Two x64 machines give the same digits. On the same day an Intel iMac and a Linux machine with an AMD chip checked all 186 sets at one commit: all 1,232 functions came out alike in every verdict, count and figure, and only times and memory differ. So the records of either can stand beside the other's.

## Set up a runner

A runner needs git, Node of exactly the main machine's version (`node --version`), about 3 GB of disk, and an account of its own that can be reached over SSH. Allow about 1 GB of memory for each process of the function check, and more for the largest sets, which take up to 5 GB. The runner's script needs nothing that only a Mac has; [what Windows still lacks](#not-built-yet) is below.

1. On the runner, make a standard account for this alone, and allow remote login for it.

2. On the main machine, make a key for the runners alone, with no passphrase, and put its public line (`~/.ssh/kinebrick_runner.pub`) into `~/.ssh/authorized_keys` of the runner's account.

   ```bash
   ssh-keygen -t ed25519 -N '' -f ~/.ssh/kinebrick_runner
   ```

3. On the runner, make the folder with its clone. Line ends must stay as they are in the repository.

   ```bash
   mkdir -p ~/runner && git clone -c core.autocrlf=false https://github.com/erik-larsen/kinebrick.git ~/runner/kinebrick
   ```

   ```bash
   cd ~/runner/kinebrick && npm ci
   ```

4. On the main machine, in the main checkout, copy the parts library and the sets' model files. The building instructions (`omr/instructions`, over 6 GB) are not needed. When those files change on the main machine, the runner is left out until it has them too: see [Bring a runner up to date](#bring-a-runner-up-to-date).

   ```bash
   rsync -a --delete -e 'ssh -i ~/.ssh/kinebrick_runner' ldraw/ runner-account@runner-host:runner/kinebrick/ldraw/
   ```

   ```bash
   rsync -a --delete --exclude instructions -e 'ssh -i ~/.ssh/kinebrick_runner' omr/ runner-account@runner-host:runner/kinebrick/omr/
   ```

5. Copy the runner's script beside the clone. It lies outside because a job moves the clone to its own commit, which may be older than the script.

   ```bash
   scp -i ~/.ssh/kinebrick_runner scripts/runner/runner.ts runner-account@runner-host:runner/runner.ts
   ```

6. Add the runner to the list, `~/.config/kinebrick/runners.json` on the main machine (see below), and ask for its `status`.

7. Limit the key to the runner's script (see below).

The first job runs `npm ci` once more, and after that a job does so only when `package-lock.json` has changed.

## The list of runners

The list is `~/.config/kinebrick/runners.json` on the main machine. It is outside the repository because it names hosts and accounts. `--list <file>` takes another one.

```json
{
  "here": { "processes": 6, "testsMb": 11000 },
  "runners": [
    {
      "name": "imac",
      "transport": "ssh",
      "host": "runner-host",
      "account": "runner-account",
      "key": "~/.ssh/kinebrick_runner",
      "folder": "/Users/runner-account/runner",
      "node": "/usr/local/bin/node",
      "processes": 10,
      "measured": "2026-12-26, 36 sets: 8: 90 s, 5829 MB; 10: 88 s, 6642 MB; 14: 88 s, 8617 MB; 18: 88 s, 10497 MB",
      "memoryMb": 44000,
      "speed": 0.4,
      "chip": "x64",
      "uses": ["functions", "tests"]
    }
  ]
}
```

- `here` is the main machine's own share of a dispatched run: how many sets it checks at a time (6 without it, as the machine is shared), and how much room to book for the tests in its memory pool (`scripts/check-pool.ts`).
- `folder` holds `runner.ts` and the clone, `kinebrick`.
- `node` is Node's full path on the runner. A plain SSH command often has no path to it.
- `memoryMb` is how much memory the function check's processes may take together there, by what each took the last time. It is a figure you choose, not one worked out from the runner's memory.
- `processes` is how many the runner runs at once: its measured figure (see [How many processes](#how-many-processes)). Without it, the runner starts with its threads minus 2.
- `measured` goes with `processes`: when it was measured, and what each number of processes took. An entry with `processes` and without it is refused.
- `speed` is how fast one process is, where 1 is the main machine. It only steers the split.
- `chip` is what `node -p process.arch` prints there: `arm64` for Apple's chips, `x64` for Intel's.
- `uses` is what the runner may be used for: `functions`, `tests`, `viewer`.
- `pages` is how many pages of the viewer it plays at once, `pageSpeed` how fast one of them is against the other runners' (`speed` without it; a slow processor with a good graphics card is quicker here than in the function check). `stages` gives these two for one of the viewer's runs, where another number is better: `"stages": { "play": { "pages": 4, "pageSpeed": 1.3 } }`. `angle` is what its browser draws with, such as `vulkan` ([the viewer's runs](#play-the-viewers-runs)).
- `"transport": "local"` makes a second folder on the main machine stand in for a runner. It needs only `name`, `folder`, `chip` and `uses`. It shares the main machine's memory pool, and so its limits.

## How many processes

Erik's rule of 26 December 2026: "appropriate number of threads: the found knee on local machines; the limit on github machines".

- **A machine of ours** runs its knee: the smallest number of processes beyond which the same sets get no faster. It is found by measure, and stands with its date and figures in the runner's entry. For the main machine it stands in `check-pool-limits.json`, beside its memory pool in the repository's common git folder.
- **A machine of ours that was not measured yet** starts with its number of threads minus 2, and the pool says so in the log. The main machine is still at this start value, 10.
- **GitHub's machines** use all their threads.

The memory limit holds beside it on every machine. To find a machine's knee:

```bash
npx tsx scripts/runner/dispatch.ts knee --on imac
```

It checks the same middling sets at a rising number of processes, prints the time and the memory of each, and proposes the figure as a line to paste. It stores no record. Times within 2% count as the same. `--at 8,10,14` tries other numbers. Nothing else may run on that machine meanwhile. With `--on here` it measures the main machine: it refuses if anything is in the memory pool, books the whole pool until it is done, so that no other session's job starts, and then puts the records back.

The Intel iMac (10 cores, 20 threads) was measured on 26 December 2026 with nothing else running: the same 36 sets took 90 s with 8 processes, and 88 s with 10, 14 and 18, while the most memory in use rose from 5.8 to 10.5 GB. So its figure is 10. The numbers of cores and threads do not give it.

A Linux machine with an AMD chip (8 cores, 16 threads) was measured on 28 December 2026: 37 sets took 119 s with 4 processes, 95 s with 6, 88 s with 8, 83 s with 10 and with 12, 81 s with 14 and 83 s with 16. Its figure is 10 too. Linux needed no change to the scripts.

## Limit the key to the runner's script

Everything the dispatcher asks of a runner goes through `runner.ts`, also the push of the commit. So the key can be limited to starting that script. In `~/.ssh/authorized_keys` of the runner's account, put this in front of the key's line, with a space between them:

```text
command="/usr/local/bin/node /Users/runner-account/runner/runner.ts",restrict
```

The whole line then reads `command="…",restrict ssh-ed25519 AAAA… comment`. From then on, whoever uses the key can only ask for `status`, `job`, `receive-pack` (into the runner's own clone, whatever folder is named), `renew` or `files`. There is no shell and no port forwarding.

Three things follow:

- **The limit is not a wall around the runner.** A job runs the code of the commit that was pushed, so whoever holds the key can still run code of their own as the runner's account. What protects the rest of that computer is that the account is a standard one, used for nothing else.
- **The key can no longer copy files by itself.** New files go through the script too, as the next section says.
- **A command or script started by hand through that key no longer runs.** What is needed there has to be a job of the runner, as above, or be done with another login.

## Bring a runner up to date

`status` says when a runner's script or its library files are out of date. Both commands work with a key that is limited to the script, and both refuse while a job is running.

```bash
npx tsx scripts/runner/dispatch.ts renew --on imac
```

```bash
npx tsx scripts/runner/dispatch.ts files --on imac
```

- **`renew`** pushes this checkout's commit to the runner, which takes `scripts/runner/runner.ts` out of it. The runner puts it in place of its old one only once the new one has started and said who it is.
- **`files`** makes the runner's `ldraw/` and `omr/` the same as this checkout's. These files are not in the repository, so no commit can bring them. The runner says which files it has, with a digest of each, and is sent only those that differ; files that are not in this checkout are deleted there. At the end it says the digest of each folder. It writes nowhere but in those two folders, follows no link, and leaves `omr/instructions` alone.

## Not built yet

- **Frame rates.** The viewer's runs count for their verdicts only. The figures that the green rule reads come from the main machine. A runner's frames could be compared with its own at an earlier commit, whose records are kept.
- **Windows.** The runner's script has its Windows cases (how it stops a job, how it starts npm), but they have never been run. The function check itself starts `npx` in a way that fails on Windows, for the mechanism pages at its end; decision 456 lists the rest.
- **Several runners at once.** The split takes any number of them, but it has only been run with one. What a runner did not finish always goes to the main machine, not to another runner.
