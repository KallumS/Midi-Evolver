# 0012. A take is never lost, mixed or left unfinished

Taken 2026-12-30. Stands. Fills in 0007, which stands too, but for one line:
Drag Out and Insert do **not** end a recorded take's wait.

## Context

0007 says a recording must not be lost to a stray key. A review found ways it
could be: Record clicked during a hold left the take marked as an ordinary
hold, and the next chord replaced it; Undo after Clear brought back the count
of the messages but not the messages; with Held Keys on Played, the keys that
began a hold sounded 25 ms before the take did; and at 100,000 messages the
take stopped with its last notes unended.

## Decision

- **Record during a hold** that is being kept makes that hold the start of the
  recording. If the hold is not being kept (a recording is already waiting),
  the new recording starts with the next hold, and the window says so.
- **Clear puts the whole take aside** (`bak_base`), tempo and place included,
  and Undo brings all of it back. Undo is dimmed while a take is being
  written, and never replaces a recording made since.
- **With Held Keys on Played the take begins with the first key**, not when
  the chord settles, and its place in the project is that key's.
- **Room is kept to end every note.** A take that fills up ends there, whole,
  Record goes off and the message bar says so; from nine tenths full the
  recorder says it is nearly full.
- **A recorded take stays after Drag Out or Insert**, until Clear or a new
  Record. Saving a copy is no reason to let go of the original.
- **Drag Out never writes over a file**: a second take in one second is
  "(2)". A file that could not be written whole is removed and said.
- **Drag Out and Insert take their notes from one function** (`notesOf`), so
  they cannot disagree. The shortest note is a sixty-fourth of a beat.

## Consequences

- `tools/takecheck.py` plays a performance through the JSFX and the helper
  and compares what was heard with the take, the file and the item.
- The copy for Undo is not saved with the project.
