#!/bin/bash
cd "$1"; node --max-old-space-size=3500 --import tsx "$4/zz-asks.mts" "$2" "$3" > "$2/$3.err" 2>&1
