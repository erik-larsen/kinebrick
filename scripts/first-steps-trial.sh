# Throwaway: the 42082's working functions with first steps, by the old rule for pairs that touch after a gear shift
# (ZZ=log, which also names the pairs the old rule leaves out) and by the new one (ZZ=new). Writes no record.
# Run from the tree's root: sh scripts/first-steps-trial.sh <folder for the results>
for i in 1 3 4 5 6 7; do
  for way in log new; do
    ZZ=$way npx --no-install tsx scripts/first-steps-trial.ts --one data/sets/42082-1.json --only $i > "$1/42082-$i-$way.json" 2> "$1/42082-$i-$way.txt"
  done
  # The same but for the memory each took.
  for way in log new; do sed 's/"peak":[0-9.]*//' "$1/42082-$i-$way.json" > "$1/42082-$i-$way.cmp"; done
  [ -s "$1/42082-$i-log.cmp" ] || { echo "function $((i + 1)): no result"; continue; }
  cmp -s "$1/42082-$i-log.cmp" "$1/42082-$i-new.cmp" && echo "function $((i + 1)): the same" || echo "function $((i + 1)): differs"
done
