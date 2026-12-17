import secrets

import pytest
from sqlalchemy import func, select

from app.cli import SeedError, run_seed
from app.models import User, UserRole


@pytest.fixture
def seed_env():
    return {
        "SEED_ENABLED": "true",
        "APP_ENV": "local",
        "SEED_ADMIN_EMAIL": "Admin@Example.org",
        "SEED_ADMIN_PASSWORD": secrets.token_urlsafe(16),
    }


def count_users(session):
    return session.scalar(select(func.count()).select_from(User))


def test_blocked_without_enabled_flag(seed_env, db_session, hasher):
    seed_env["SEED_ENABLED"] = "false"
    with pytest.raises(SeedError):
        run_seed(seed_env, db_session, hasher)
    assert count_users(db_session) == 0


@pytest.mark.parametrize("app_env", ["production", "staging", ""])
def test_blocked_outside_local_and_development(seed_env, db_session, hasher, app_env):
    seed_env["APP_ENV"] = app_env
    with pytest.raises(SeedError):
        run_seed(seed_env, db_session, hasher)
    assert count_users(db_session) == 0


@pytest.mark.parametrize("name", ["SEED_ADMIN_EMAIL", "SEED_ADMIN_PASSWORD"])
@pytest.mark.parametrize("value", [None, "", "  ", "CHANGE_ME"])
def test_requires_email_and_password(seed_env, db_session, hasher, name, value):
    if value is None:
        seed_env.pop(name)
    else:
        seed_env[name] = value
    with pytest.raises(SeedError):
        run_seed(seed_env, db_session, hasher)


def test_creates_admin_with_argon2_hash_and_normalized_email(seed_env, db_session, hasher):
    result = run_seed(seed_env, db_session, hasher)
    user = db_session.scalar(select(User))
    assert result.created is True
    assert user.email == "admin@example.org"
    assert user.role == UserRole.admin
    assert user.is_active is True
    assert user.password_hash.startswith("$argon2id$")
    assert hasher.verify(user.password_hash, seed_env["SEED_ADMIN_PASSWORD"]) is True


def test_running_twice_creates_one_user(seed_env, db_session, hasher):
    first = run_seed(seed_env, db_session, hasher)
    second = run_seed(seed_env, db_session, hasher)
    assert (first.created, second.created) == (True, False)
    assert count_users(db_session) == 1


def test_does_not_overwrite_existing_password(seed_env, db_session, hasher):
    run_seed(seed_env, db_session, hasher)
    seed_env["SEED_ADMIN_PASSWORD"] = secrets.token_urlsafe(16)
    run_seed(seed_env, db_session, hasher)
    user = db_session.scalar(select(User))
    assert hasher.verify(user.password_hash, seed_env["SEED_ADMIN_PASSWORD"]) is False
