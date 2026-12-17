import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, IntegrityError

from app.models import User, UserRole


def test_email_unique_case_insensitive(db_session):
    db_session.add(User(email="A@example.org", password_hash="x", role=UserRole.admin))
    db_session.commit()
    db_session.add(User(email="a@example.org", password_hash="x", role=UserRole.editor))
    with pytest.raises(IntegrityError):
        db_session.commit()


def test_role_rejects_unknown_value(db_session):
    with pytest.raises(DBAPIError):
        db_session.execute(
            text(
                "INSERT INTO users (id, email, password_hash, role) "
                "VALUES (gen_random_uuid(), 'x@example.org', 'h', 'owner')"
            )
        )


def test_defaults_is_active_true_and_timestamps(db_session):
    user = User(email="b@example.org", password_hash="x", role=UserRole.editor)
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    assert user.is_active is True
    assert user.created_at is not None
    assert user.updated_at is not None
