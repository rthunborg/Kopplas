"""Private proposed AC9 final wait seam. This file has no execution entry point."""

import errno
import math
import os
import time


_LINUX_WAIT_ALL = 0x40000000
_ADOPTED_LIMIT = 128


def final_owned_echild(*, root_reaped, coverage_complete, owner_closed_to_spawns, deadline):
    """Conclude the hosted owner's all-child wait after the caller preserves root status."""
    if (
        root_reaped is not True
        or coverage_complete is not True
        or owner_closed_to_spawns is not True
        or type(deadline) not in (int, float)
        or not math.isfinite(deadline)
    ):
        return "UNKNOWN"

    try:
        for _ in range(_ADOPTED_LIMIT):
            if time.monotonic() >= deadline:
                return "UNKNOWN"
            try:
                child, status = os.waitpid(-1, os.WNOHANG | _LINUX_WAIT_ALL)
            except ChildProcessError as error:
                if error.errno == errno.ECHILD and time.monotonic() < deadline:
                    return "ALL_OWNED_CHILDREN_REAPED"
                return "UNKNOWN"
            if (
                child <= 0
                or not (os.WIFEXITED(status) or os.WIFSIGNALED(status))
            ):
                return "UNKNOWN"
    except Exception:
        return "UNKNOWN"
    return "UNKNOWN"
