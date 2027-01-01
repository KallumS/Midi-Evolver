#!/usr/bin/env python3
"""
A performance all the way through: played into the real JSFX (ysfx), its take
handed to the real helper code, and what Drag Out writes and Insert puts in
compared with what was heard. tests/roundtrip.lua does the comparing.

    python3 tools/takecheck.py [--jsfx copy.jsfx]

Exits non-zero if anything differs. Not run inside REAPER.
"""
import argparse
import os
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from enginecheck import REC, ROOT, Run, spread  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--jsfx", default=os.path.join(ROOT, "Midi Evolver.jsfx"))
    ap.add_argument("--host", default=os.environ.get("MIDI_EVOLVER_HOST", os.path.join(HERE, "build", "host")))
    a = ap.parse_args()
    # every layer, your own keys, the dynamics, Feel and Change at their most, a chord change and a bend
    r = Run(a.host, a.jsfx, tempo=97, sliders=spread({2: 2, 3: 100, 8: 100, 30: 1, 32: 3}))
    r.ev = []
    r.send("setvar rec_req 1", "block 1")
    r.hold([48, 52, 55])
    r.bars(4)
    r.hold([57])
    r.release([48])
    r.bars(3)
    r.send("cc 74 90")
    r.release([52, 55, 57])
    r.beats(3)
    r.hold([50, 53, 56])
    r.bars(3)
    r.release([50, 53, 56])
    r.beats(1)
    r.send("setvar rec_req 1", "block 4")
    v = r.var("rec_n", "take_len")
    take = r.mem(REC, int(v["rec_n"]) * 4)
    first = r.ev[0][0]
    heard = [x for e in r.ev for x in (r.beat_of(e[0] - first),) + e[1:]]
    r.close()
    with tempfile.NamedTemporaryFile("w", suffix=".lua", delete=False) as f:
        f.write("return { len = %r, take = { %s }, heard = { %s } }\n" % (
            v["take_len"], ", ".join(map(repr, take)), ", ".join(map(repr, heard))))
    try:
        lua = shutil.which("lua5.4") or shutil.which("lua")
        cmd = [lua] if lua else [sys.executable, os.path.join(HERE, "run_lua.py")]
        sys.exit(subprocess.run(cmd + [os.path.join(ROOT, "tests", "roundtrip.lua")],
                                env=dict(os.environ, MIDI_EVOLVER_TAKE=f.name)).returncode)
    finally:
        os.unlink(f.name)


if __name__ == "__main__":
    main()
