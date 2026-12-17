from collections.abc import Mapping
from dataclasses import dataclass

from cryptography.hazmat.primitives.asymmetric.rsa import RSAPrivateKey
from cryptography.hazmat.primitives.serialization import load_pem_private_key

PLACEHOLDER = "CHANGE_ME"
MIN_RSA_KEY_BITS = 2048
DEFAULT_ACCESS_TOKEN_TTL_SECONDS = 28800
# Five consecutive failures in 15 minutes tolerates ordinary typos by a real editor while keeping an online
# password guess to at most five attempts per quarter hour for each email.
DEFAULT_LOGIN_MAX_FAILURES = 5
DEFAULT_LOGIN_WINDOW_SECONDS = 900


class ConfigurationError(Exception):
    """Raised when a required environment variable is missing or invalid."""


@dataclass(frozen=True)
class Settings:
    database_url: str
    jwt_private_key: RSAPrivateKey
    jwt_issuer: str
    jwt_audience: str
    access_token_ttl_seconds: int
    login_max_failures: int
    login_window_seconds: int
    app_env: str


def read_required(environ: Mapping[str, str], name: str) -> str:
    value = environ.get(name, "").strip()
    if not value or value == PLACEHOLDER:
        raise ConfigurationError(
            f'Environment variable "{name}" is required and must not be empty or "{PLACEHOLDER}".'
        )
    return value


def load_private_key(raw: str) -> RSAPrivateKey:
    pem = raw.replace("\\n", "\n").encode()
    try:
        key = load_pem_private_key(pem, password=None)
    except (ValueError, TypeError) as error:
        raise ConfigurationError("AUTH_JWT_PRIVATE_KEY is not a valid unencrypted PEM private key.") from error

    if not isinstance(key, RSAPrivateKey):
        raise ConfigurationError("AUTH_JWT_PRIVATE_KEY must be an RSA private key.")
    if key.key_size < MIN_RSA_KEY_BITS:
        raise ConfigurationError(f"AUTH_JWT_PRIVATE_KEY must be at least {MIN_RSA_KEY_BITS} bits.")
    return key


def read_positive_int(environ: Mapping[str, str], name: str, default: int) -> int:
    raw = environ.get(name, "").strip()
    if not raw:
        return default
    try:
        value = int(raw)
    except ValueError as error:
        raise ConfigurationError(f"{name} must be a positive integer.") from error
    if value <= 0:
        raise ConfigurationError(f"{name} must be a positive integer.")
    return value


def load_settings(environ: Mapping[str, str]) -> Settings:
    return Settings(
        database_url=read_required(environ, "DATABASE_URL"),
        jwt_private_key=load_private_key(read_required(environ, "AUTH_JWT_PRIVATE_KEY")),
        jwt_issuer=read_required(environ, "AUTH_JWT_ISSUER"),
        jwt_audience=read_required(environ, "AUTH_JWT_AUDIENCE"),
        access_token_ttl_seconds=read_positive_int(
            environ, "AUTH_ACCESS_TOKEN_TTL_SECONDS", DEFAULT_ACCESS_TOKEN_TTL_SECONDS
        ),
        login_max_failures=read_positive_int(environ, "AUTH_LOGIN_MAX_FAILURES", DEFAULT_LOGIN_MAX_FAILURES),
        login_window_seconds=read_positive_int(environ, "AUTH_LOGIN_WINDOW_SECONDS", DEFAULT_LOGIN_WINDOW_SECONDS),
        app_env=read_required(environ, "APP_ENV"),
    )
