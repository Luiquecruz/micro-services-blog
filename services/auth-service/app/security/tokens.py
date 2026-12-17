import base64
import hashlib
import time
import uuid
from dataclasses import dataclass
from typing import Any

import jwt
from cryptography.hazmat.primitives import serialization

from app.config import Settings
from app.models import User

TOKEN_SCOPE = "backoffice"


@dataclass(frozen=True)
class IssuedToken:
    access_token: str
    expires_in: int


def base64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def integer_to_bytes(value: int) -> bytes:
    return value.to_bytes((value.bit_length() + 7) // 8, "big")


class TokenService:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        public_key = settings.jwt_private_key.public_key()
        der = public_key.public_bytes(
            serialization.Encoding.DER,
            serialization.PublicFormat.SubjectPublicKeyInfo,
        )
        numbers = public_key.public_numbers()
        self._key_id = base64url(hashlib.sha256(der).digest())
        self._jwk = {
            "kty": "RSA",
            "use": "sig",
            "alg": "RS256",
            "kid": self._key_id,
            "n": base64url(integer_to_bytes(numbers.n)),
            "e": base64url(integer_to_bytes(numbers.e)),
        }

    def issue(self, user: User) -> IssuedToken:
        issued_at = int(time.time())
        ttl = self._settings.access_token_ttl_seconds
        payload = {
            "iss": self._settings.jwt_issuer,
            "aud": self._settings.jwt_audience,
            "sub": str(user.id),
            "iat": issued_at,
            "exp": issued_at + ttl,
            "jti": str(uuid.uuid4()),
            "roles": [user.role.value],
            "scope": TOKEN_SCOPE,
        }
        token = jwt.encode(
            payload,
            self._settings.jwt_private_key,
            algorithm="RS256",
            headers={"kid": self._key_id},
        )
        return IssuedToken(access_token=token, expires_in=ttl)

    def jwks(self) -> dict[str, Any]:
        return {"keys": [self._jwk]}
