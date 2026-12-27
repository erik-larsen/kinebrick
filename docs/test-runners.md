# Test runners

A test runner is another computer on the local network that takes heavy runs off the main machine: the function check (`npm run functions`) and the tests (`npm test`). You start a run on the main machine. It splits the work, sends each runner its share, collects the results, and does itself whatever a runner did not finish. No Claude session runs on a runner. The design is in decisions 454 and 456 of [plan.md](plan.md).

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

- `status` asks every runner who it is, and says why one can't be used now.
- `functions` takes whole set names, or `--all`. `--skip` and `--limit` are the function check's own options.
- `tests` gives each machine an equal share of the test files. `--shard 1/3` runs only that share, on one machine.
- `--on imac,here` uses only these machines; `here` is the main machine. Without it, every runner on the list that may do the job takes a share, and so does the main machine.
- `--minutes 60` gives a share up after so long. The default is 180.
- `--out <folder>` says where the logs, the results and `report.md` go. The default is `~/.cache/kinebrick/runs/<time>`.

The sets are split by the seconds that their last check took, the slowest first, each to the machine that would have done it first. A machine counts by its processes times their speed. After a function check, `npm run ratchet` says what got worse, as after any other check.

## What happens when a runner fails

A runner sends each set's record as soon as that set is done. If the runner fails, goes silent for 3 minutes, or loses its connection, the records that came back are kept, and the main machine checks the other sets. The same happens for a set whose check failed or ran out of time there. A share of the tests is run again whole. The report names what was taken back, and why.

A runner is left out from the start if it does not answer, is busy, has another version of Node, has other files in `ldraw/` or `omr/` (their names and sizes are compared), or has another chip than the list says. If the dispatcher is stopped, or the connection drops, the runner stops its job by itself.

## A runner with another kind of chip

An Intel chip gives the same verdicts as an Apple chip, but not the same last digits, because Node's `Math.sin` and its like differ between them. So the `chip` in a runner's entry decides what its results count for:

- **The same chip as the main machine:** its records go into `data/sets/`, as if they were made on the main machine.
- **Another chip:** its results count for verdicts and tests only. Its records stay in the run's folder. They are never put into `data/sets/` and never compared digit for digit. Where a function's verdict is not the stored one, the main machine checks that set again, and the report shows all three: stored, there, and here. A test file that fails there is run again on the main machine too, and counts as a failure only if it fails there as well.

Measured on 26 December 2026 on an Intel machine, against the stored records of the same commit: all 1,232 functions of the 186 sets have the same verdict, 931 stored values differ in their last digits (by less than 1e-6), and 39 differ plainly, in 18 sets. In a third of the tests, 920 of 921 pass there. The other one, on the 8826's handlebars (steps of 0.035 radian), fails there and passes on an ARM machine: both chips agree for 29 of its 46 steps and part in the next one, where one rear wheel stops rolling and another goes on.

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

4. On the main machine, in the main checkout, copy the parts library and the sets' model files. The building instructions (`omr/instructions`, over 6 GB) are not needed. Run both again whenever those files change on the main machine: until then the runner is left out.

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
- `uses` is what the runner may be used for.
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

## Limit the key to the runner's script

Everything the dispatcher asks of a runner goes through `runner.ts`, also the push of the commit. So the key can be limited to starting that script. In `~/.ssh/authorized_keys` of the runner's account, put this in front of the key's line, with a space between them:

```text
command="/usr/local/bin/node /Users/runner-account/runner/runner.ts",restrict
```

The whole line then reads `command="…",restrict ssh-ed25519 AAAA… comment`. From then on, whoever uses the key can only ask for `status`, `receive-pack` (into the runner's own clone, whatever folder is named) or `job`. There is no shell, no file copy and no port forwarding.

Two things follow:

- **The limit is not a wall around the runner.** A job runs the code of the commit that was pushed, so whoever holds the key can still run code of their own as the runner's account. What protects the rest of that computer is that the account is a standard one, used for nothing else.
- **The key can no longer copy files.** A new `runner.ts` or new library files then need the owner at the runner, another key, or the limit lifted for that moment. `status` says when either is out of date.

## Not built yet

- **Viewer sweeps and frame rates.** They would be a third kind of job beside `functions` and `tests`: a `kind` in `Job`, its command in `commandOf`, and the files it brings back, all in `runner.ts`. On the runner they need Playwright's test browser (a download of its own, not part of `npm ci`) and an account that is logged in at the screen, as a browser started over SSH does not reach the graphics card. Frame rates must name the machine they were taken on, and nothing else may run there meanwhile.
- **Windows.** The runner's script has its Windows cases (how it stops a job, how it starts npm), but they have never been run. The function check itself starts `npx` in a way that fails on Windows, for the mechanism pages at its end; decision 456 lists the rest.
- **Several runners at once.** The split takes any number of them, but it has only been run with one. What a runner did not finish always goes to the main machine, not to another runner.
