import os
import sys
from collections.abc import Mapping, Sequence
from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.config import ConfigurationError, read_required
from app.database import create_session_factory
from app.models import User, UserRole
from app.security.passwords import PasswordHasher
from app.services.authentication import normalize_email

# Fake data must never reach a real environment: the seed runs only where the
# admin credentials come from a developer's own environment variables.
SEED_ALLOWED_ENVIRONMENTS = {"local", "development"}


class SeedError(Exception):
    """Raised when the seed is not allowed to run or its inputs are invalid."""


@dataclass(frozen=True)
class SeedResult:
    created: bool


def run_seed(environ: Mapping[str, str], session: Session, hasher: PasswordHasher) -> SeedResult:
    if environ.get("SEED_ENABLED", "").strip() != "true":
        raise SeedError("SEED_ENABLED must be exactly 'true' to run the seed.")
    if environ.get("APP_ENV", "").strip() not in SEED_ALLOWED_ENVIRONMENTS:
        raise SeedError("The seed only runs when APP_ENV is 'local' or 'development'.")

    try:
        email = normalize_email(read_required(environ, "SEED_ADMIN_EMAIL"))
        password = read_required(environ, "SEED_ADMIN_PASSWORD")
    except ConfigurationError as error:
        raise SeedError(str(error)) from error

    existing = session.scalar(select(User.id).where(func.lower(User.email) == email))
    if existing is not None:
        return SeedResult(created=False)

    statement = (
        insert(User)
        .values(email=email, password_hash=hasher.hash(password), role=UserRole.admin, is_active=True)
        .on_conflict_do_nothing()
        .returning(User.id)
    )
    created = session.execute(statement).scalar_one_or_none() is not None
    session.commit()
    return SeedResult(created=created)


def main(argv: Sequence[str] | None = None) -> int:
    arguments = list(sys.argv[1:] if argv is None else argv)
    if arguments != ["seed"]:
        print("usage: python -m app.cli seed", file=sys.stderr)
        return 2

    try:
        factory = create_session_factory(read_required(os.environ, "DATABASE_URL"))
        with factory() as session:
            result = run_seed(os.environ, session, PasswordHasher())
    except (SeedError, ConfigurationError) as error:
        print(f"seed failed: {error}", file=sys.stderr)
        return 1

    print("admin created" if result.created else "admin already exists")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
