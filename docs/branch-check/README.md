# The branch check on GitHub: how to take it in and use it

A workflow checks every pushed branch on GitHub's machines. It was made on the branch `claude/branch-checks`. It runs the type check, all the tests and the function check of all the sets. It does not use the Mac mini or its memory pool.

State on 27 December 2026: it is in `preview` (decision 757 in [the plan](../plan.md)), so every branch made from `preview` has it. `main` has the first version, without the workflow for documents alone.

## What is on the branch

The branch is `preview` at `5627d5464` with these new files. Of the existing files it changes only `package.json`, which gains the command.

- `.github/workflows/branch-check.yml`: the workflow.
- `.github/workflows/branch-check-documents.yml`: the workflow for a push of documents alone. It calls the first one without the sets.
- `scripts/branch-check.ts`: its helper. It splits the sets into shares, finds the sets a branch changes and compares records.
- `scripts/stored-readings.ts`: the command `npm run readings`, described below.
- `data/readings/`: the readings that the stored records name, one file a set, 2.9 MB in all.
- `tests/branch-check.test.ts` and `tests/stored-readings.test.ts`: the tests of the two scripts.
- `docs/branch-check/README.md`: this file.

## Take it in

In your own branch or worktree:

```bash
git fetch origin && git merge origin/claude/branch-checks
```

Do not delete `claude/branch-checks` until it is merged.

## What happens after the merge

- **It starts to work at once.** Each push of a branch that holds the workflow starts a run. A push that changes only media, `data/decisions.json` or `data/status-history.json` starts none.
- **A push of documents alone runs the type check and the tests, without the sets.** That is a push that changes only files in `docs` and the Markdown files at the top of the repository. No set's check reads them, but two test files do. Such a push does not stop a check of the sets still going on the branch.
- **Sets that a change cannot affect are left out.** This is the check's own `--skip`. It reads a set's models again and compares each reading with those made when the set's record was stored.
- **A set that the branch itself changes is never left out.** That is a set of which the branch changed something since it left `preview`: its file in `data/sets` (its list or its record), its readings, its model file, its errata, or its kept pivots, pins or collisions. A branch that stores a set's new record would otherwise have just that set left out, because the record agrees with the reading. The summary names these sets and holds the record that the branch stores against the one GitHub made. The run fails if a function's result differs. A function with the same result and other figures, more than 0.01 apart, or other words is named.
- **Records older than the code are named too, in the sets the branch does not change.** Such a set's stored record is held against the one GitHub made in a table of its own. Beside each difference, here and for the sets the branch changes, stands what changed since the record was made: the code (with the commit the record is from), the set's holds, or how the model is read. Only records whose figures or words differ are named, as most older records still agree. The table can't tell whether this branch moved the figures or an earlier merge did: for that, check the set at the commit where the branch left `preview`. The run fails if a function's result differs, better or worse. To mend an old record, check the set by name and store the record.
- **`[check all]` checks every set.** It works only in the message of the last commit pushed, and only if the push changes a file that the check looks at: a push of an empty commit starts no run. A full run takes about 30 minutes when no other run is waiting, and hours when many are. It is meant for the join of a gate's branches, once; [Proving a branch](../../DEVELOPER.md#proving-a-branch) says what proves the others (decision 763).
- **`[tests only]` leaves the sets out.** With these words in the message of the last commit pushed, the run does the type check and all the tests, with the sets' model files, and leaves out the function check and the comparison with `preview`. It takes about a quarter of an hour. It is for a push that changes only scripts and tests. A green run with it says nothing of the sets, so don't use it for a push that changes `src`, `data/sets` or the lists.
- **Both markers act wherever they stand in that message,** also where the text only speaks of them. A message that only mentions one writes it without the brackets.
- **The result is on the run's summary page.** It names each function whose result differs from `preview` and each one that got worse. It also names the functions that have the same result with other details, with the largest difference between two numbers, the largest first and at most 40 of them. The run fails if a function got worse, a set could not be checked, or a test failed. The new records are kept for 7 days as the run's `records-…` files. The run commits nothing. It names each model that stands on the ground otherwise than before too: which wheels touch it, and how far the model is tipped. A wheel lost, or a tip more than 1 degree greater, counts as worse.
- **The summary page also names every skipped test, with its file.** A test that misses a file it needs is skipped without a word, so read that list: a green run may have tested less than you think.

To see the runs of a branch:

```bash
gh run list --workflow branch-check.yml --branch <branch>
```

## When you store records

Run `npm run readings` before the commit, on the machine that made the records, and commit `data/readings` with them. A record holds only the digest of its readings, and the check keeps the readings themselves in the home folder, where GitHub's machines cannot reach them. The command copies those that the records name into `data/readings` and removes the rest; a test fails if it was forgotten.

## What `main` still needs

`main` has the first version of the workflow and its helper, and needs the newer ones and the workflow for documents. GitHub lets a branch read the files saved by its own runs and by `main`'s runs, not those of another branch. `main`'s own run keeps the 183 set files for every branch, so a new branch doesn't download them from the LDraw site. Only the owner commits to `main`: stage the files there and offer a commit message.

## What is proved

The [first full run](https://github.com/erik-larsen/kinebrick/actions/runs/50957533861), of commit `c88d665f6`:

- It checked all 186 sets and left none out.
- All 1,227 functions have the same record as on the Mac mini, to the last digit. Only the times and the memory used differ.
- Of the tests, 1,544 passed, 1 failed as expected and 1 was skipped.
- It took 30 minutes. The 42082 alone took 26 of them.

The [first run that left sets out](https://github.com/erik-larsen/kinebrick/actions/runs/50973181855), of commit `710ace377` (22 December 2026), which changes nothing the check reads:

- It left out 117 of the 186 sets and checked 69. Records came back for all 186, and all 1,227 functions have the same record as before.
- The 42099 was checked because its hold changed after its record was made.
- The other 68 were checked although nothing in them had changed: see below.

The sets a branch changes, tried on 22 December 2026 with two runs:

- The [run of the change itself](https://github.com/erik-larsen/kinebrick/actions/runs/51000721243), of commit `629b1eaf4`. That branch changes nothing of any one set, and the summary says so. 117 sets were left out, and all 1,227 functions have the same record as before.
- The [run of a trial branch](https://github.com/erik-larsen/kinebrick/actions/runs/51000780633), since deleted, whose stored records of three small sets had been changed by hand. All three were checked, though the check's `--skip` had left them out in an earlier run. It failed and named the function stored with a false result (the 1972's function 1, stored as `partly`, found as `works`). It named the one stored with a false figure (the 8032's function 1, off by 0.5) without failing for it. Two tests failed on the false records as well.

## What is not proved, and what it does not cover

- **Not every set that could be left out is.** For 68 sets the check's `--skip` could not make one of the stored readings again, on the Mac as well as on GitHub. The cause: a collision test shrinks the parts' shapes in place, and later readings take the size of a loose part from the shrunk shape; `--skip` tests no collisions and gets another size. It errs on the safe side: such a set is checked. With a mend on trial, the 8 of the 68 tried so far are all left out. The mend is not in this branch.
- **`preview` itself is held against its own commit**, so on a push to `preview` no set counts as changed by the branch. The sets a branch changed are checked on that branch, before it is merged.
- The sets' model files of the OMR are not in the repository, so no branch changes them. If one changes on the LDraw site, `--skip` sees that the set's text has changed and the set is checked.
- A full run uses up to 11 machines at a time. GitHub limits how many run together, so runs of several branches wait for each other: on 26 December 2026, after 79 whole checks in a day, 27 runs stood waiting. Where to read the limit was not found.
- The viewer sweep, the Play rows, the locomotion test, the menu test and the frame rates are not in it. They still run on a Mac.

## Keep these two in step

Both are set at the top of the workflow file.

- `NODE_VERSION` must be the Node version of the Mac that makes the stored records (26.15.1 since 23 December 2026). The version is part of the check's code digest. With another version, no set is left out.
- `LDRAW_COMMIT` is the commit of the [parts library copy](https://github.com/erik-larsen/ldraw) that the run reads. Change it when the Mac's library is updated.
