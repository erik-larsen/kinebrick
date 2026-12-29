#!/bin/bash
# Give S (a scratch folder with zz-asks.mts, sets.txt and empty folders asks2 and asks3) and W (the worktrees folder) first; first-worker-ways stands on the older head.
time (xargs -P 3 -I{} $S/asks-one.sh $W/first-worker-ways $S/asks2 {} $S < $S/sets.txt)
time (xargs -P 3 -I{} $S/asks-one.sh $W/first-worker-join $S/asks3 {} $S < $S/sets.txt)
