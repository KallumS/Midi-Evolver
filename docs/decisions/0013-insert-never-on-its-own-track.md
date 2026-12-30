# 0013. Insert never puts a take on Midi Evolver's own track

Taken 2026-12-30. Stands. Replaces "on the plug-in's own track" in 0001.

## Context

Insert put the take on the track Midi Evolver is on, before the instrument.
On playback its notes would reach Midi Evolver first, be taken for held keys,
and come out as different music. The take could only be heard as it was played
with Midi Evolver bypassed.

## Decision

- **Insert On** (slot 16, slider 36) chooses where: **New Track**, the start
  setting, or **Selected Track**.
- **New Track** makes one just under Midi Evolver's, named "Midi Evolver take",
  in the same undo step. If Midi Evolver is on a folder's track, the new one
  goes above it: under it would be in the folder, whose tracks play into it.
- **Selected Track** takes the first selected track Midi Evolver does not
  listen to (its own, or one in its folder with the parent send on). With none
  it does nothing and says what to select.

## Consequences

- A new track is silent until it has an instrument; the message says so.
- Every Insert to New Track makes another track. For several takes, give the
  first its instrument, select it and choose Selected Track.
- Sends from the selected track to Midi Evolver's are not followed.
- An old helper with a new JSFX still inserts on Midi Evolver's own track:
  update both.

## Alternatives

Copying the instrument to the new track (a second Kontakt, unasked); sending
the new track into the instrument's (that track's first plug-in is Midi
Evolver); bypassing Midi Evolver (then it can't be played).
