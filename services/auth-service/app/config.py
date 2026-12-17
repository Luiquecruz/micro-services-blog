from collections.abc import Mapping
from dataclasses import dataclass

from cryptography.hazmat.primitives.asymmetric.rsa import RSAPrivateKey
from cryptography.hazmat.primitives.serialization import load_pem_private_key

PLACEHOLDER = "CHANGE_ME"
MIN_RSA_KEY_BITS = 2048
DEFAULT_ACCESS_TOKEN_TTL_SECONDS = 28800


class ConfigurationError(Exception):
    """Raised when a required environment variable is missing or invalid."""


@dataclass(frozen=True)
class Settings:
    database_url: str
    jwt_private_key: RSAPrivateKey
    jwt_issuer: str
    jwt_audience: str
    access_token_ttl_seconds: int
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


def read_ttl(environ: Mapping[str, str]) -> int:
    raw = environ.get("AUTH_ACCESS_TOKEN_TTL_SECONDS", "").strip()
    if not raw:
        return DEFAULT_ACCESS_TOKEN_TTL_SECONDS
    try:
        ttl = int(raw)
    except ValueError as error:
        raise ConfigurationError("AUTH_ACCESS_TOKEN_TTL_SECONDS must be a positive integer.") from error
    if ttl <= 0:
        raise ConfigurationError("AUTH_ACCESS_TOKEN_TTL_SECONDS must be a positive integer.")
    return ttl


def load_settings(environ: Mapping[str, str]) -> Settings:
    return Settings(
        database_url=read_required(environ, "DATABASE_URL"),
        jwt_private_key=load_private_key(read_required(environ, "AUTH_JWT_PRIVATE_KEY")),
        jwt_issuer=read_required(environ, "AUTH_JWT_ISSUER"),
        jwt_audience=read_required(environ, "AUTH_JWT_AUDIENCE"),
        access_token_ttl_seconds=read_ttl(environ),
        app_env=read_required(environ, "APP_ENV"),
    )
