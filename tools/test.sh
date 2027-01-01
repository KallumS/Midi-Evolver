#!/bin/sh
# Runs every suite, side by side: the helper script's (Lua), the JSFX's
# (through ysfx), and a performance through both. Uses lua if there is one,
# and falls back to lupa otherwise.
#
# Without the headless host (tools/build_host.sh) the JSFX's own checks can't
# run: that is a failure, not a pass. LUA_ONLY=1 says it is meant.
cd "$(dirname "$0")/.." || exit 1

if command -v lua5.4 >/dev/null 2>&1; then RUN="lua5.4"
elif command -v lua >/dev/null 2>&1;   then RUN="lua"
else RUN="python3 tools/run_lua.py"
fi

LOG=$(mktemp -d)
trap 'rm -rf "$LOG"' EXIT
names=""
suite() {   # suite NAME COMMAND...: in the background, its words and its result kept
  n=$1; shift
  names="$names $n"
  { "$@" > "$LOG/$n.log" 2>&1; echo $? > "$LOG/$n.rc"; } &
}

suite test_midi $RUN tests/test_midi.lua
suite test_helper $RUN tests/test_helper.lua
fail=0
if [ -x tools/build/host ]; then
  suite engine-music python3 tools/enginecheck.py --part music
  suite engine-take python3 tools/enginecheck.py --part take
  suite engine-keys python3 tools/enginecheck.py --part keys
  suite window python3 tools/uicheck.py
  suite takecheck python3 tools/takecheck.py
else
  suite window-static python3 tools/uicheck.py --static
  if [ -z "$LUA_ONLY" ]; then
    echo "FAILED: no tools/build/host, so the JSFX itself was not checked. Run tools/build_host.sh (LUA_ONLY=1 to go without)."
    fail=1
  fi
fi
if command -v node >/dev/null 2>&1; then
  suite ableton-build python3 ableton/kit/build.py --check ableton/device.json
  suite ableton sh ableton/tests/run.sh
else
  echo "(no node: the Ableton device was not checked)"
fi
wait

for n in $names; do
  if [ "$(cat "$LOG/$n.rc")" = 0 ]; then
    printf '%-14s %s\n' "$n" "$(tail -1 "$LOG/$n.log")"
  else
    printf '%-14s FAILED\n' "$n"
    grep '^FAIL' "$LOG/$n.log" || tail -20 "$LOG/$n.log"
    fail=1
  fi
done
exit $fail
