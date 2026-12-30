# 0011. The bass takes only a fifth that is held

Taken 2026-12-30. Stands.

## Context

On a weak strike the bass now and then left its root for the note a perfect
fifth above. A review held C E G♯ and heard a G under the G♯: the one place
an outside note could still grind, against 0005. It was not only altered
chords. The bass's root is the lowest key held, so a plain first inversion
did it too: C E♭ A♭ got a G, E G C a B.

## Decision

The bass moves to the fifth only when that fifth is one of the notes held
(one key alone still has its fifth, 0002). Otherwise the root is struck again.

The coin is thrown either way, so a locked variation keeps every other
choice it made before.

## Consequences

- Over augmented, diminished and inverted chords the bass is plainer: its
  root and, near the top, its octave.
- `tools/enginecheck.py` plays nine such chords in two variations and fails
  on any bass note that is not held.

## Alternatives

The chord's own altered fifth, or an inversion's own root, in place of the
perfect fifth. More movement, but a bass on a diminished fifth is a stronger
colour than "now and then" asks for. Kept as an idea (chord-aware bass).
