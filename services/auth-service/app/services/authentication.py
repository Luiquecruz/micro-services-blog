from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import User
from app.security.passwords import PasswordHasher


class InvalidCredentialsError(Exception):
    """Raised for unknown email, wrong password or inactive user, indistinguishably."""


def normalize_email(email: str) -> str:
    return email.strip().lower()


def authenticate(session: Session, hasher: PasswordHasher, email: str, password: str) -> User:
    user = session.scalar(select(User).where(func.lower(User.email) == normalize_email(email)))
    if user is None:
        hasher.verify_dummy(password)
        raise InvalidCredentialsError

    password_matches = hasher.verify(user.password_hash, password)
    if not password_matches or not user.is_active:
        raise InvalidCredentialsError
    return user
