"""Support counts ("4 English learners"). A count below 3 could point at one child, so it is
never stored or shown: 1 or 2 become "a few" (`few`), 0 or nothing becomes the label alone.
The database refuses a stored count below 3 as well (migration 0013).
"""

from __future__ import annotations

MIN_COUNT = 3


def band(count: int | None) -> tuple[int | None, bool]:
    """(count to store, is "a few"). Counts of 1 or 2 are never returned as numbers."""
    if count is None or count <= 0:
        return None, False
    if count < MIN_COUNT:
        return None, True
    return count, False
