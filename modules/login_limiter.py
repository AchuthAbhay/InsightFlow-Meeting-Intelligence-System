# modules/login_limiter.py
import threading
import time

WINDOW_SECONDS = 15 * 60
MAX_PER_EMAIL_AND_IP = 5
MAX_PER_IP = 30
MAX_PER_EMAIL = 50  # high, so a stranger can't easily lock someone else out


class LoginLimiter:
    """
    Limits failed logins. Counts are kept in memory, so they reset when the app
    restarts and are not shared between several server processes.
    """

    def __init__(self):
        self._attempts = {}
        self._lock = threading.Lock()

    def start_attempt(self, email, ip):
        """
        Record an attempt before the password is checked, so that simultaneous
        requests can't slip past the limit.

        Returns 0 if allowed, otherwise the number of seconds to wait.
        """
        now = time.monotonic()
        limits = {
            (email, ip): MAX_PER_EMAIL_AND_IP,
            ('ip', ip): MAX_PER_IP,
            ('email', email): MAX_PER_EMAIL,
        }
        with self._lock:
            self._forget_old(now)
            wait = 0
            for key, limit in limits.items():
                times = self._attempts.get(key, [])
                if len(times) >= limit:
                    wait = max(wait, times[-limit] + WINDOW_SECONDS - now)
            if wait:
                return int(wait) + 1
            for key in limits:
                self._attempts.setdefault(key, []).append(now)
            return 0

    def login_succeeded(self, email, ip):
        """Clear this user's failures and stop counting the successful attempt"""
        with self._lock:
            self._attempts.pop((email, ip), None)
            for key in (('ip', ip), ('email', email)):
                if self._attempts.get(key):
                    self._attempts[key].pop()

    def _forget_old(self, now):
        for key, times in list(self._attempts.items()):
            recent = [t for t in times if now - t < WINDOW_SECONDS]
            if recent:
                self._attempts[key] = recent
            else:
                del self._attempts[key]
