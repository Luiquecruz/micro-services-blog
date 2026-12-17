import os
import secrets
from collections.abc import Callable, Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from sqlalchemy import text

PROJECT_ROOT = Path(__file__).resolve().parents[1]


def generate_private_key_pem(bits: int = 2048) -> str:
    key = rsa.generate_private_key(public_exponent=65537, key_size=bits)
    return key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    ).decode()


@pytest.fixture(scope="session")
def database_url() -> str:
    url = os.environ.get("TEST_DATABASE_URL", "").strip()
    if not url:
        pytest.exit("TEST_DATABASE_URL is required to run the test suite.", returncode=2)
    return url


@pytest.fixture(scope="session")
def private_key_pem() -> str:
    return generate_private_key_pem()


@pytest.fixture(scope="session")
def migrated(database_url: str) -> None:
    os.environ["DATABASE_URL"] = database_url
    config = Config(str(PROJECT_ROOT / "alembic.ini"))
    config.set_main_option("script_location", str(PROJECT_ROOT / "migrations"))
    command.downgrade(config, "base")
    command.upgrade(config, "head")


@pytest.fixture
def env(database_url: str, private_key_pem: str) -> dict[str, str]:
    return {
        "DATABASE_URL": database_url,
        "AUTH_JWT_PRIVATE_KEY": private_key_pem,
        "AUTH_JWT_ISSUER": "auth-service",
        "AUTH_JWT_AUDIENCE": "backoffice",
        "APP_ENV": "local",
    }


@pytest.fixture
def settings(env: dict[str, str]):
    from app.config import load_settings

    return load_settings(env)


@pytest.fixture
def session_factory(settings, migrated):
    from app.database import create_session_factory

    factory = create_session_factory(settings.database_url)
    with factory() as session:
        session.execute(text("TRUNCATE users"))
        session.commit()
    return factory


@pytest.fixture
def db_session(session_factory) -> Iterator:
    with session_factory() as session:
        yield session


@pytest.fixture
def hasher():
    from app.security.passwords import PasswordHasher

    return PasswordHasher()


@pytest.fixture
def make_user(db_session, hasher) -> Callable:
    from app.models import User, UserRole

    def _make(
        email: str = "editor@example.org",
        password: str | None = None,
        role: UserRole = UserRole.editor,
        is_active: bool = True,
    ):
        plain_password = password or secrets.token_urlsafe(16)
        user = User(
            email=email,
            password_hash=hasher.hash(plain_password),
            role=role,
            is_active=is_active,
        )
        db_session.add(user)
        db_session.commit()
        return user, plain_password

    return _make


@pytest.fixture
def client(settings, session_factory) -> Iterator:
    from fastapi.testclient import TestClient

    from app.main import create_app

    with TestClient(create_app(settings)) as test_client:
        yield test_client
