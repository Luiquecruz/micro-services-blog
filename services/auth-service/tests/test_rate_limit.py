import pytest

from app.security.rate_limit import MAX_TRACKED_KEYS, LoginAttemptLimiter

URL = "/v1/auth/login"


class FakeClock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def make_limiter(clock: FakeClock, max_failures: int = 3, window: int = 60) -> LoginAttemptLimiter:
    return LoginAttemptLimiter(max_failures, window, clock)


def test_blocks_only_after_max_failures():
    clock = FakeClock()
    limiter = make_limiter(clock)
    for _ in range(2):
        limiter.record_failure("a@example.org")
    assert limiter.retry_after("a@example.org") is None
    limiter.record_failure("a@example.org")
    assert limiter.retry_after("a@example.org") == 60


def test_retry_after_counts_down_from_oldest_failure():
    clock = FakeClock()
    limiter = make_limiter(clock)
    for _ in range(3):
        limiter.record_failure("a@example.org")
    clock.now += 45
    assert limiter.retry_after("a@example.org") == 15


def test_failures_expire_after_the_window():
    clock = FakeClock()
    limiter = make_limiter(clock)
    for _ in range(3):
        limiter.record_failure("a@example.org")
    clock.now += 60
    assert limiter.retry_after("a@example.org") is None


def test_keys_are_independent_and_reset_clears_one():
    clock = FakeClock()
    limiter = make_limiter(clock)
    for _ in range(3):
        limiter.record_failure("a@example.org")
    assert limiter.retry_after("b@example.org") is None
    limiter.reset("a@example.org")
    assert limiter.retry_after("a@example.org") is None


def test_memory_stays_bounded_under_random_keys():
    clock = FakeClock()
    limiter = make_limiter(clock)
    for index in range(MAX_TRACKED_KEYS + 50):
        limiter.record_failure(f"user{index}@example.org")
    assert len(limiter._failures) <= MAX_TRACKED_KEYS


def test_login_returns_429_with_retry_after_after_five_failures(client, make_user, settings):
    _, password = make_user(email="editor@example.org")
    for _ in range(settings.login_max_failures):
        assert client.post(URL, json={"email": "editor@example.org", "password": "wrong"}).status_code == 401

    blocked = client.post(URL, json={"email": "editor@example.org", "password": password})
    assert blocked.status_code == 429
    assert blocked.headers["content-type"].startswith("application/problem+json")
    assert 1 <= int(blocked.headers["retry-after"]) <= settings.login_window_seconds


def test_unknown_email_is_limited_the_same_way(client, settings):
    for _ in range(settings.login_max_failures):
        client.post(URL, json={"email": "ghost@example.org", "password": "wrong"})
    assert client.post(URL, json={"email": "ghost@example.org", "password": "wrong"}).status_code == 429


def test_email_case_and_whitespace_share_one_counter(client, settings):
    variants = ["Editor@Example.org", " editor@example.org ", "EDITOR@EXAMPLE.ORG"]
    for index in range(settings.login_max_failures):
        client.post(URL, json={"email": variants[index % 3], "password": "wrong"})
    assert client.post(URL, json={"email": "editor@example.org", "password": "wrong"}).status_code == 429


def test_successful_login_resets_the_counter(client, make_user, settings):
    _, password = make_user(email="editor@example.org")
    for _ in range(settings.login_max_failures - 1):
        client.post(URL, json={"email": "editor@example.org", "password": "wrong"})
    assert client.post(URL, json={"email": "editor@example.org", "password": password}).status_code == 200
    for _ in range(settings.login_max_failures - 1):
        assert client.post(URL, json={"email": "editor@example.org", "password": "wrong"}).status_code == 401


def test_other_email_is_not_affected_by_a_blocked_one(client, make_user, settings):
    _, password = make_user(email="other@example.org")
    for _ in range(settings.login_max_failures):
        client.post(URL, json={"email": "editor@example.org", "password": "wrong"})
    assert client.post(URL, json={"email": "other@example.org", "password": password}).status_code == 200


@pytest.mark.parametrize("name", ["AUTH_LOGIN_MAX_FAILURES", "AUTH_LOGIN_WINDOW_SECONDS"])
@pytest.mark.parametrize("value", ["0", "-1", "abc"])
def test_invalid_limit_settings_fail_fast(env, name, value):
    from app.config import ConfigurationError, load_settings

    env[name] = value
    with pytest.raises(ConfigurationError, match=name):
        load_settings(env)
