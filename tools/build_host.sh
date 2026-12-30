#!/usr/bin/env bash
# Builds tools/build/host: Midi Evolver run headlessly through ysfx, the same
# EEL2 compiler and LICE drawing REAPER uses (AutoCC's build, the same ysfx
# commit). Needs git, cmake and g++, and on Linux freetype and fontconfig. About two minutes
# the first time.
#
#   tools/build_host.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
B="${MIDI_EVOLVER_BUILD:-$HERE/build}"
YSFX_COMMIT=5c3452fee62583aa3d1b7e877d0c758c4024af89
mkdir -p "$B"
if [ ! -d "$B/ysfx" ]; then
  git clone --recurse-submodules https://github.com/JoepVanlier/ysfx "$B/ysfx"
  git -C "$B/ysfx" checkout -q "$YSFX_COMMIT"
  git -C "$B/ysfx" submodule update --init --recursive -q
fi
if [ ! -f "$B/ysfx/build/libysfx.a" ]; then
  cmake -S "$B/ysfx" -B "$B/ysfx/build" -DCMAKE_BUILD_TYPE=Release -DYSFX_PLUGIN=OFF -DYSFX_GFX=ON > "$B/cmake.log" 2>&1
  cmake --build "$B/ysfx/build" -j"$(nproc 2>/dev/null || echo 2)" > "$B/build.log" 2>&1
fi
cd "$B"   # (the libraries by relative path: this folder may have spaces in its name)
LIBS=$(find ysfx/build -name "*.a" ! -name libysfx.a)
# On a Mac the drawing is Apple's own; elsewhere it is freetype's.
if [ "$(uname)" = Darwin ]; then
  SYS="-framework Cocoa -framework Carbon -framework CoreText -framework Metal -framework QuartzCore"
else
  SYS="$(pkg-config --libs freetype2 fontconfig 2>/dev/null || echo -lfreetype -lfontconfig) -ldl"
fi
g++ -O2 -std=c++17 -I"$B/ysfx/include" "$HERE/host.cpp" "$B/ysfx/build/libysfx.a" $LIBS $SYS -lpthread -o "$B/host"
echo "built: $B/host"
