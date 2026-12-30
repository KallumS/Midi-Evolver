--[[ What was heard, against what Drag Out saves and Insert puts in. Run by
     tools/takecheck.py, which plays the JSFX and leaves its take in the file
     MIDI_EVOLVER_TAKE names.
]]
local C = dofile(((arg and arg[0] or ""):match("^(.*)[/\\]") or ".") .. "/check.lua")
local R = dofile(C.HERE .. "/reaper_mock.lua")
R.install()
local Midi = dofile(C.SCRIPTS .. "me_midi.lua")
local Place = dofile(C.SCRIPTS .. "me_place.lua")
local T = dofile(os.getenv("MIDI_EVOLVER_TAKE"))

local function rows(list)
  local out = {}
  for i = 1, #list, 4 do out[#out + 1] = { list[i], list[i + 1], list[i + 2], list[i + 3] } end
  return out
end
-- { start, stop, pitch, channel, velocity } in beats, by starts and ends alone
local function pair(events, what)
  local open, notes, others, bad = {}, {}, {}, 0
  for _, e in ipairs(events) do
    local kind, chan = e[2] // 16, e[2] % 16
    local key = chan * 128 + e[3]
    if kind == 9 and e[4] > 0 then
      if open[key] then bad = bad + 1 end
      local n = { e[1], nil, e[3], chan, e[4] }
      open[key] = n; notes[#notes + 1] = n
    elseif kind == 8 or kind == 9 then
      if open[key] then open[key][2] = e[1]; open[key] = nil else bad = bad + 1 end
    else others[#others + 1] = { e[1], e[2], e[3], e[4] } end
  end
  for _ in pairs(open) do bad = bad + 1 end
  C.eq(bad, 0, what .. ": every start has its end")
  return notes, others
end
local function byStart(a, b)
  for _, k in ipairs({ 4, 3, 1 }) do if a[k] ~= b[k] then return a[k] < b[k] end end
  return false
end
local TICK = 1.01 / 960
local function same(got, want, what)
  table.sort(got, byStart); table.sort(want, byStart)
  local wrong = #got ~= #want and ("%d notes against %d"):format(#got, #want) or nil
  for i = 1, wrong and 0 or #want do
    local g, w = got[i], want[i]
    -- a note shorter than the shortest written is lengthened to it
    local stop = math.max(w[2], w[1] + Midi.MIN_LEN)
    if g[3] ~= w[3] or g[4] ~= w[4] or g[5] ~= w[5] or math.abs(g[1] - w[1]) > TICK
       or (math.abs(g[2] - stop) > TICK and math.abs(g[2] - w[2]) > TICK) then
      wrong = ("note %d: %s against %s"):format(i, table.concat(g, " "), table.concat(w, " ")); break
    end
  end
  C.ok(not wrong, what .. (wrong and "  -  " .. wrong or ""))
end

local heard, heardOther = pair(rows(T.heard), "what was heard")
C.ok(#heard > 200 and #heardOther > 10, "a real performance: " .. #heard .. " notes, " .. #heardOther .. " controllers")
same(pair(rows(T.take), "the take"), heard, "the take is what was heard: pitch, channel, velocity, start and end")

local dir = (os.getenv("TMPDIR") or "/tmp") .. "/midi-evolver-roundtrip-" .. os.time() .. "-" .. math.random(1, 1e6)
local function ask(id, kind)
  R.reset()
  R.resource = dir
  R.tempo = 97
  R.track("Evolver", { "JS: Midi Evolver" })
  reaper.gmem_attach("MidiEvolver")
  Place.start()
  R.request(id, kind, { events = rows(T.take), len = T.len, tempo = 97 })
  return Place.tick(Midi)
end
C.eq(ask(1, 1), 1, "Drag Out saves it")
local f = io.open(R.explorer[1].file, "rb")
local file = Midi.parse(f:read("a"))
f:close()
os.remove(R.explorer[1].file)
os.remove(dir .. "/Midi Evolver"); os.remove(dir)
local ev = {}
for _, e in ipairs(file.events) do ev[#ev + 1] = { e.tick / 960, e.status, e.d1, e.d2 } end
local saved, savedOther = pair(ev, "the file")
same(saved, heard, "Drag Out's file is what was heard")
C.eq(#savedOther, #heardOther, "... controllers too")

C.eq(ask(2, 2), 2, "Insert puts it in")
local item = R.tracks[2].items[1].take   -- (the new track under Midi Evolver's)
local put = {}
for _, n in ipairs(item.notes) do put[#put + 1] = { n.sp / 960, n.ep / 960, n.pitch, n.chan, n.vel } end
same(put, heard, "Insert's item is what was heard")
C.eq(#item.ccs, #heardOther, "... controllers too")

C.done()
