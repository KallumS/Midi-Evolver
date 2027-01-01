# 0014. An Ableton device that runs the JSFX on Middaw's EEL2

Taken 2026-11-10. Stands.

## Context

The user is moving from REAPER to Ableton Live and asked for every family REAPER project as Max for Live, each on its own branch. A JSFX cannot be loaded in Live, but Middaw already runs every family JSFX unchanged on its EEL2 runtime (JavaScript), and Max 9 runs modern JavaScript in `[v8ui]`.

## Decision

`ableton/` holds a Max for Live MIDI effect that runs the `.jsfx` itself, unchanged, on Middaw's EEL2 runtime: @init, @slider, @block, @serialize, and now @gfx, drawn by `ableton/kit/gfx.js` (REAPER's `gfx_*` on Max's mgraphics) in a window the device strip's Show Window opens. A Task runs a block every 4 ms with the MIDI that arrived since the last, and Live's tempo, meter, transport and position stand in for REAPER's. The plug-in's @serialize is kept with the Live set, written only when it changes. gfx_showmenu, which REAPER answers inside the frame, is answered by drawing the menu and running the frame again with the choice. Keys typed in the window come in through Max's `[key]`. The device is also the helper: `ableton/actions.js` keeps the heartbeat moving in the gmem mailbox and answers Insert and Drag Out there, as `me_place.lua` does.

## Consequences

- `ableton/kit/` is copied into every family repository with a device; `VENDORED.md` there records where each part came from, including Middaw's runtime with @gfx support (Middaw 10e0446).
- The bundle is built, not hand-written, from the `.jsfx` in the repository root: a fix to the plug-in reaches the device by rebuilding.
- Timing is Max's JavaScript clock, not the audio thread: MIDI comes out up to a few milliseconds late.
- Nothing here has been opened in Live. The tests run the device in Node on a stand-in for Max and Live, and `ableton/kit/test/shot.js` draws its window to a PNG.
- The helper's protocol now has two answerers, `me_place.lua` and `ableton/actions.js`: change all three together.

## 11 November 2026: Live's colours

The user asked for the Ableton versions to look like Ableton, and pointed to the Ableton-inspired scheme the family had tried: Starting Blocks' window themed after Live 8 on 18 September 2026 (commit 2765b0a3), neutral greys with a warm amber accent, replaced the same day by the yellow house scheme. The devices now draw in that scheme (`ableton/kit/palette.js`), with two changes so the family's rules hold: the chrome is #3E3E3E rather than #4A4A4A, because on the lighter grey a secondary word cannot reach 7:1 and still look secondary; and the buttons are light grey with dark ink, because light words on its #5E5E5E buttons reach only 5:1. The greys are neutral, as Live's are, not blue-shifted as the house scheme's.

The window is the script's own and is not edited for Live. `Palette.tone` translates as it draws: the house scheme's colours one for one (each chosen so the pairs the script was checked for stay 7:1 and 3:1), its yellow and the shades made of it to the amber, any other grey made neutral at the same brightness (so a palette of its own keeps every contrast), and every other colour left as it is. The REAPER version keeps the house scheme. `kit/test/palette_suite.js` holds all of it, and was checked by breaking each rule.

## 1 January 2027: 1.4

This was 0010 on the `ableton` branch until `main`'s own 0010 to 0013 came in. The device went from 1.0 to 1.4, and three things were decided for Live:

- **Insert On** (0013) means the same here. Selected Track is the track selected in Live, never one with a Midi Evolver on it, and an empty clip slot, so nothing is replaced. The strip's own button always makes a new track: the strip shows only while the device's own track is selected, so Selected Track could never work from it.
- **Themes and fades** (0010) are left out: `ableton/look.js` sets `kt_host`, as in Transient Shuffler's device, and the palette turns the house scheme into Live's.
- **Live's position is counted by the clock between what Live tells** (`ableton/clock.js`). Midi Evolver takes a position 0.02 beats from its own for a jump and starts its layers again. Told a position in steps of 20 to 150 ms, the device played up to four times as many notes. Whether Live tells it in steps is not known, as this has not run in Live; either way it now plays the same. It is beside the kit, not in it, because the other devices were not looked at.
