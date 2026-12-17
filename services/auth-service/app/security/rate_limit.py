import math
import threading
import time
from collections import deque
from collections.abc import Callable

# Bounds memory against an attacker sending random emails: each distinct email creates one entry, and the
# service has no other protection for the process heap.
MAX_TRACKED_KEYS = 10_000


class LoginRateLimitedError(Exception):
    """Raised when an email has used all its failed login attempts for the current window."""

    def __init__(self, retry_after: int) -> None:
        super().__init__(f"Too many failed login attempts; retry in {retry_after}s.")
        self.retry_after = retry_after


class LoginAttemptLimiter:
    """Sliding-window counter of failed logins per key, kept in process memory."""

    def __init__(
        self,
        max_failures: int,
        window_seconds: int,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._max_failures = max_failures
        self._window_seconds = window_seconds
        self._clock = clock
        self._failures: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def retry_after(self, key: str) -> int | None:
        """Return the seconds until the key may try again, or None when it is not blocked."""
        with self._lock:
            failures = self._active_failures(key)
            if failures is None or len(failures) < self._max_failures:
                return None
            wait = failures[0] + self._window_seconds - self._clock()
            return max(1, math.ceil(wait))

    def record_failure(self, key: str) -> None:
        with self._lock:
            failures = self._active_failures(key)
            if failures is None:
                self._make_room()
                failures = self._failures.setdefault(key, deque())
            failures.append(self._clock())

    def reset(self, key: str) -> None:
        with self._lock:
            self._failures.pop(key, None)

    def _active_failures(self, key: str) -> deque[float] | None:
        failures = self._failures.get(key)
        if failures is None:
            return None
        cutoff = self._clock() - self._window_seconds
        while failures and failures[0] <= cutoff:
            failures.popleft()
        if not failures:
            del self._failures[key]
            return None
        return failures

    def _make_room(self) -> None:
        if len(self._failures) < MAX_TRACKED_KEYS:
            return
        for key in list(self._failures):
            self._active_failures(key)
        while len(self._failures) >= MAX_TRACKED_KEYS:
            del self._failures[next(iter(self._failures))]
