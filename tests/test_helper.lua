--[[ The helper against a mocked REAPER: reading a request from gmem, Drag
     Out (a file, shown in the Media Explorer), Insert (an item on the
     plug-in's track, one undo step), the answer, and the loop.

       lua5.4 tests/test_helper.lua
]]
local C = dofile(((arg and arg[0] or ""):match("^(.*)[/\\]") or ".") .. "/check.lua")
local R = dofile(C.HERE .. "/reaper_mock.lua")
R.install()
local Midi = dofile(C.SCRIPTS .. "me_midi.lua")
local Place = dofile(C.SCRIPTS .. "me_place.lua")

local TMP = os.getenv("TMPDIR") or "/tmp"
local ROOT = TMP .. "/midi-evolver-test-" .. tostring(os.time()) .. "-" .. tostring(math.random(1, 1e6))
os.execute('mkdir -p "' .. ROOT .. '"')

local EVOLVER = "JS: Midi Evolver - held chords grow into evolving motion"

-- a short take: a held C (bass), a pad note, two pulses, the dynamics
local TAKE = {
  { 0.0, 0xB0, 1, 50 }, { 0.0, 0x90, 36, 80 }, { 0.0, 0x91, 48, 52 },
  { 0.5, 0x92, 64, 70 }, { 0.75, 0x82, 64, 0 }, { 1.0, 0x92, 67, 72 }, { 1.4, 0x82, 67, 0 },
  { 5.0, 0x80, 36, 0 }, { 5.0, 0x81, 48, 0 },
}

local function fresh(project)
  R.reset()
  R.project = project or ""
  R.resource = ROOT .. "/resource"
  reaper.gmem_attach("MidiEvolver")
  R.gmem[0] = 7301
  Place.start()
end

local function read(path)
  local f = io.open(path, "rb")
  if not f then return nil end
  local s = f:read("a")
  f:close()
  return s
end

------------------------------------------------------------------------------
-- the loop
------------------------------------------------------------------------------
fresh()
C.eq(R.attached, "MidiEvolver", "the helper attaches to the JSFX's shared memory")
Place.tick(Midi)
local b1 = R.gmem[1]
Place.tick(Midi)
C.ok(b1 and R.gmem[1] ~= b1, "the heartbeat moves on every run of the loop (the JSFX watches it)")
C.eq(Place.tick(Midi), nil, "with nothing asked, nothing is done")
C.eq(R.gmem[11] or 0, 0, "... and nothing is answered")

-- a request left from before the helper started is not answered now
R.reset(); R.resource = ROOT .. "/resource"
reaper.gmem_attach("MidiEvolver")
R.request(5, 1, { events = TAKE, len = 5 })
Place.start()
C.eq(Place.tick(Midi), nil, "a request made before the helper started is left alone")
C.eq(#R.explorer, 0, "... nothing is saved for it")

-- the wrong protocol is left alone
fresh()
R.request(1, 1, { events = TAKE })
R.gmem[0] = 1234
C.eq(Place.tick(Midi), nil, "shared memory that isn't Midi Evolver's protocol is left alone")

------------------------------------------------------------------------------
-- Drag Out
------------------------------------------------------------------------------
local proj = ROOT .. "/My Song/My Song.rpp"
os.execute('mkdir -p "' .. ROOT .. '/My Song"')
fresh(proj)
R.request(1, 1, { events = TAKE, len = 5.0, tempo = 90, num = 4, den = 4, inst = 77 })
local code, text = Place.tick(Midi)
C.eq(code, 1, "Drag Out saves the take")
C.eq(#R.explorer, 1, "... and opens it in the Media Explorer")
local shown = R.explorer[1] and R.explorer[1].file or ""
C.ok(shown:find(ROOT .. "/My Song/Midi Evolver/", 1, true) == 1, "... in a Midi Evolver folder beside the project",
     shown)
C.ok(shown:match("Midi Evolver %d%d%d%d%-%d%d%-%d%d %d%d%.%d%d%.%d%d%.mid$") ~= nil, "... named for when it was saved")
C.eq(R.explorer[1] and R.explorer[1].play, false, "... selected, not played")
local f = Midi.parse(read(shown) or "")
C.ok(f ~= nil, "the file is a MIDI file")
if f then
  local ons = 0
  for _, e in ipairs(f.events) do if e.status >= 0x90 and e.status <= 0x9F and e.d2 > 0 then ons = ons + 1 end end
  C.eq(ons, 4, "... with every note of the take")
  local endTick = f.metas[#f.metas].tick
  C.eq(endTick, 8 * 960, "... two whole bars long (the take is 5 beats)")
  local tempo
  for _, m in ipairs(f.metas) do if m.type == 0x51 then tempo = (m.data:byte(1) * 256 + m.data:byte(2)) * 256 + m.data:byte(3) end end
  C.eq(tempo, math.floor(60000000 / 90 + 0.5), "... at the take's tempo")
end
local a = R.answer()
C.ok(a.done == 1 and a.result == 1 and a.inst == 77, "the answer goes back to the plug-in that asked")
C.ok(a.text:find("Media Explorer", 1, true) and a.text:find("drag it onto a track", 1, true),
     "... saying where it is and what to do", a.text)
C.ok(a.text:find("project’s Midi Evolver folder", 1, true), "... in the project's folder")

-- an unsaved project: REAPER's own folder, said so
fresh("")
R.request(2, 1, { events = TAKE, len = 5 })
Place.tick(Midi)
C.ok((R.explorer[1] and R.explorer[1].file or ""):find(ROOT .. "/resource/Midi Evolver/", 1, true) == 1,
     "with the project not saved, the file goes in REAPER's Midi Evolver folder")
C.ok(R.answer().text:find("save the project", 1, true), "... and the answer says so")

-- a folder that can't be written
fresh("")
R.resource = "/proc/no-such-place"   -- (mkdir says it cannot; that is the point)
R.request(3, 1, { events = TAKE, len = 5 })
local c3, t3 = Place.tick(Midi)
C.ok(c3 and c3 < 0 and t3:find("Couldn’t save", 1, true), "a folder that can't be written is said plainly", t3)

-- two takes saved in the same second: two files, each its own take
fresh(proj)
local NOW = os.time({ year = 2026, month = 12, day = 30, hour = 12, min = 0, sec = 0 })
local OTHER = { { 0, 0x90, 72, 80 }, { 1, 0x80, 72, 0 } }
R.request(5, 1, { events = TAKE, len = 5, inst = 1 })
Place.tick(Midi, NOW)
R.request(6, 1, { events = OTHER, len = 1, inst = 2 })
local c6, t6 = Place.tick(Midi, NOW)
R.request(7, 1, { events = OTHER, len = 1, inst = 2 })
Place.tick(Midi, NOW)
local p5, p6, p7 = R.explorer[1].file, R.explorer[2].file, R.explorer[3].file
C.ok(c6 == 1 and p5 ~= p6 and p6 ~= p7 and p5 ~= p7, "takes saved in the same second are separate files", p6)
C.eq(#Midi.parse(read(p5)).events, #TAKE, "... the first still whole")
C.eq(#Midi.parse(read(p6)).events, #OTHER, "... the second its own")
C.ok(t6:find(p6:match("[^/]+$"), 1, true), "... and the answer names the file it saved", t6)

-- a disk that fills up: not called saved, and no half a file left
for _, failing in ipairs({ "write", "close" }) do
  fresh(proj)
  local realOpen, partial = io.open, nil
  io.open = function(path, mode)
    local f, err = realOpen(path, mode)
    if not f or mode ~= "wb" then return f, err end
    partial = path
    return {
      write = function(self, s)
        if failing == "write" then f:write(s:sub(1, 10)); return nil, "No space left on device" end
        f:write(s); return self
      end,
      close = function() f:close(); if failing == "close" then return nil, "No space left on device" end; return true end,
    }
  end
  R.request(8, 1, { events = TAKE, len = 5 })
  local c8, t8 = Place.tick(Midi, NOW + 60)
  io.open = realOpen
  C.ok(c8 == -2 and t8:find("Couldn’t save", 1, true), "a " .. failing .. " that fails is said, not called saved", t8)
  C.eq(#R.explorer, 0, "... nothing is shown")
  C.eq(partial and read(partial), nil, "... and no half a file is left")
end

-- an empty take
fresh("")
R.request(4, 1, { events = {}, len = 0 })
local c4, t4 = Place.tick(Midi)
C.ok(c4 == -4 and t4:find("empty", 1, true), "an empty take is said, not saved")

------------------------------------------------------------------------------
-- Insert
------------------------------------------------------------------------------
local function tracks(n, evolverAt, recAt)
  for i = 1, n do
    local fx = { "VST: Some Synth" }
    if i == evolverAt then table.insert(fx, 1, EVOLVER) end
    R.track("Track " .. i, fx, i == recAt and { EVOLVER } or {})
  end
end

-- the track Insert made, and where it is in the list
local function made()
  local at, n
  for i, t in ipairs(R.tracks) do if t.new then at, n = i, (n or 0) + 1 end end
  return R.tracks[at], at, n
end
local function itemsElsewhere(but)
  local n = 0
  for _, t in ipairs(R.tracks) do if t ~= but then n = n + #t.items end end
  return n
end

-- where played: on a new track under the plug-in's (0-based index), at the beat the take began
fresh("")
tracks(3, 2)
R.request(10, 2, { events = TAKE, len = 5, track = 1, qn0 = 16, place = 0, inst = 9 })
local c, t = Place.tick(Midi)
C.eq(c, 2, "Insert puts the take in")
local tr, trAt, trN = made()
C.ok(tr and trAt == 3 and trN == 1, "... on one new track, just under the plug-in's own", tostring(trAt))
C.eq(tr.name, "Midi Evolver take", "... named")
C.eq(#tr.items, 1, "... with the take on it")
local item = tr.items[1]
C.ok(item and math.abs(item.pos * 2 - 16) < 1e-9, "... where it was played (beat 16, bar 5)")
C.ok(item and math.abs(item.len * 2 - 8) < 1e-9, "... two whole bars long")
C.eq(#item.take.notes, 4, "... with every note")
C.eq(#item.take.ccs, 1, "... and the controller")
local pulse
for _, n in ipairs(item.take.notes) do if n.pitch == 64 then pulse = n end end
C.ok(pulse and pulse.sp == 0.5 * 960 and pulse.ep == 0.75 * 960 and pulse.chan == 2 and pulse.vel == 70,
     "a note keeps its place, length, channel and velocity")
C.ok(item.take.ccs[1].chanmsg == 0xB0 and item.take.ccs[1].cc == 1 and item.take.ccs[1].value == 50,
     "the controller keeps its number and value")
C.ok(item.take.sorted, "the take is sorted once, after the notes go in")
local allNoSort = true
for _, n in ipairs(item.take.notes) do if not n.noSort then allNoSort = false end end
C.ok(allNoSort, "... each note inserted without sorting")
C.eq(item.take.name, "Midi Evolver take", "the item is named")
C.ok(#R.undoNames == 1 and R.undoNames[1] == "Midi Evolver: insert take" and R.undoDepth == 0,
     "it is one undo step")
C.ok(t:find("bar 5", 1, true) and t:find("Undo takes it out", 1, true), "the answer says where, and how to undo it", t)
C.eq(itemsElsewhere(tr), 0, "no other track gets anything, least of all Midi Evolver's: it would play from it")
C.ok(t:find("new track", 1, true) and t:find("instrument", 1, true), "the answer says it is a new track, and that it needs an instrument", t)

-- everything else in the take goes in as well: bends, program changes, pressure
fresh("")
tracks(1, 1)
R.request(30, 2, { events = { { 0, 0xC2, 5, 0 }, { 0, 0x92, 60, 90 }, { 0.5, 0xE2, 3, 70 }, { 0.6, 0xD2, 40, 0 }, { 1, 0x82, 60, 0 } }, len = 1 })
Place.tick(Midi)
local got = {}
for _, x in ipairs(made().items[1].take.ccs) do got[#got + 1] = ("%X:%d:%d:%d"):format(x.chanmsg, x.chan, x.cc, x.value) end
C.eqList(got, { "C0:2:5:0", "E0:2:3:70", "D0:2:40:0" }, "Insert keeps pitch bends, program changes and pressure, as Drag Out does")

-- at the edit cursor
fresh("")
tracks(2, 1)
R.cursor = 3.0          -- seconds: beat 6 at 120
R.request(11, 2, { events = TAKE, len = 5, track = 0, qn0 = 16, place = 1 })
Place.tick(Midi)
local it = made().items[1]
C.ok(it and math.abs(it.pos - 3.0) < 1e-9, "Place Take At Edit Cursor: the item starts at the edit cursor")
C.ok(R.answer().text:find("edit cursor", 1, true), "... and the answer says so")
-- stopped when it was played: the edit cursor as well
fresh("")
tracks(2, 1)
R.cursor = 1.0
R.request(12, 2, { events = TAKE, len = 5, track = 0, qn0 = -1, place = 0 })
Place.tick(Midi)
it = made().items[1]
C.ok(it and math.abs(it.pos - 1.0) < 1e-9, "a take played with REAPER stopped goes to the edit cursor")

-- finding the plug-in's track, to put the new one under it
local function under(want, what)
  local _, at, n = made()
  C.ok(at == want and n == 1, what .. " (track " .. tostring(at) .. ")")
end
fresh("")
tracks(4, 3)
R.request(13, 2, { events = TAKE, len = 5, track = 3, qn0 = 0 })   -- counted from 1 by mistake
Place.tick(Midi)
under(4, "a track number one too high (counted from 1) still finds the plug-in's track")
fresh("")
tracks(4, 3)
R.request(14, 2, { events = TAKE, len = 5, track = 0, qn0 = 0 })   -- wrong altogether
Place.tick(Midi)
under(4, "a wrong track number: under the one track with Midi Evolver on it")
fresh("")
tracks(3, 0, 2)
R.request(15, 2, { events = TAKE, len = 5, track = 1, qn0 = 0 })
Place.tick(Midi)
under(3, "Midi Evolver in a track's input FX is found too")
fresh("")
tracks(3, 0)
R.request(16, 2, { events = TAKE, len = 5, track = -1, qn0 = 0 })   -- on the master: no track of its own
Place.tick(Midi)
under(4, "no Midi Evolver on any track: a new track at the end")
fresh("")
R.request(17, 2, { events = TAKE, len = 5, track = -1, qn0 = 0 })
C.eq(Place.tick(Midi), 2, "a project with no tracks at all gets one")
-- a folder's own track: what is in the folder plays into it, so the new track goes above
fresh("")
tracks(3, 1)
R.tracks[1].depth, R.tracks[2].parent, R.tracks[3].parent, R.tracks[3].depth = 1, R.tracks[1], R.tracks[1], -1
R.request(18, 2, { events = TAKE, len = 5, track = 0, qn0 = 0 })
Place.tick(Midi)
under(1, "Midi Evolver on a folder's track: the new track goes above the folder, not into it")
-- REAPER makes no item
fresh("")
tracks(1, 1)
R.newRefuses = true
R.request(19, 2, { events = TAKE, len = 5, track = 0, qn0 = 0 })
local c19 = Place.tick(Midi)
C.ok(c19 == -3 and R.undoDepth == 0, "an item REAPER refuses is said, and the undo block is closed")
C.eq(#R.tracks, 1, "... and no empty track is left behind")

------------------------------------------------------------------------------
-- Insert On: Selected Track
------------------------------------------------------------------------------
fresh("")
tracks(3, 1)
R.tracks[3].name = "Strings"
R.selTracks = { R.tracks[3] }
R.request(40, 2, { events = TAKE, len = 5, track = 0, qn0 = 0, onto = 1 })
local c40, t40 = Place.tick(Midi)
C.ok(c40 == 2 and #R.tracks[3].items == 1 and #R.tracks == 3, "Selected Track: the take goes on it, and no track is made")
C.ok(t40:find("“Strings”", 1, true) and not t40:find("new track", 1, true), "... and the answer names it", t40)
fresh("")
tracks(3, 1)
R.tracks[2].name = ""
R.selTracks = { R.tracks[1], R.tracks[2] }
R.request(41, 2, { events = TAKE, len = 5, track = 0, qn0 = 0, onto = 1 })
local _, t41 = Place.tick(Midi)
C.ok(#R.tracks[2].items == 1 and #R.tracks[1].items == 0 and t41:find("track 2", 1, true),
     "with Midi Evolver's track selected too, the other one is used; a track with no name is said by number", t41)
local function refused(what)
  local n = #R.tracks
  R.request(42, 2, { events = TAKE, len = 5, track = 0, qn0 = 0, onto = 1 })
  local code, text = Place.tick(Midi)
  C.ok(code == -1 and text:find("Select", 1, true) and text:find("Insert On", 1, true), what .. ": it says what to do", text)
  C.ok(itemsElsewhere() == 0 and #R.tracks == n and R.undoDepth == 0 and #R.undoNames == 0, "... and changes nothing")
end
fresh(""); tracks(2, 1); refused("nothing selected")
fresh(""); tracks(2, 1); R.selTracks = { R.tracks[1] }; refused("only Midi Evolver's own track selected")
fresh(""); tracks(2, 1); R.tracks[2].parent = R.tracks[1]; R.selTracks = { R.tracks[2] }
refused("a track in Midi Evolver's folder, which plays into it")
fresh(""); tracks(2, 1); R.tracks[2].parent = R.tracks[1]; R.tracks[2].noMain = true; R.selTracks = { R.tracks[2] }
R.request(43, 2, { events = TAKE, len = 5, track = 0, qn0 = 0, onto = 1 })
C.eq(Place.tick(Midi), 2, "... unless its parent send is off")

-- an answer is one request's: the next needs a new number
fresh("")
tracks(1, 1)
R.request(20, 2, { events = TAKE, len = 5, track = 0, qn0 = 0 })
Place.tick(Midi)
Place.tick(Midi)
C.eq(itemsElsewhere(), 1, "a request is answered once")
R.request(21, 2, { events = TAKE, len = 5, track = 0, qn0 = 8 })
Place.tick(Midi)
C.eq(itemsElsewhere(), 2, "... and the next request is answered too")

------------------------------------------------------------------------------
-- the script itself
------------------------------------------------------------------------------
R.reset()
dofile(C.SCRIPTS .. "Midi Evolver Helper.lua")
C.eq(R.options[1], 5, "the script asks to stop when run again, and shows its action as on")
C.ok(type(R.deferred) == "function", "it keeps running in the background (defer)")
C.ok(type(R.atexit) == "function", "it has something to do when it stops")
R.atexit()
C.eq(R.options[#R.options], 8, "... which shows its action as off")

os.execute('rm -rf "' .. ROOT .. '"')
C.done()
