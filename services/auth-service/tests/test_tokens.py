import jwt
import pytest

from app.models import User, UserRole
from app.security.tokens import TokenService


@pytest.fixture
def token_service(settings):
    return TokenService(settings)


@pytest.fixture
def admin():
    return User(id="6f1c2a3e-0000-4000-8000-000000000001", email="a@example.org", password_hash="x", role=UserRole.admin)


def decode(token_service, token, settings):
    key = jwt.PyJWK(token_service.jwks()["keys"][0]).key
    return jwt.decode(token, key, algorithms=["RS256"], audience=settings.jwt_audience, issuer=settings.jwt_issuer)


def test_issued_token_carries_contract_claims(token_service, settings, admin):
    issued = token_service.issue(admin)
    claims = decode(token_service, issued.access_token, settings)
    assert claims["iss"] == "auth-service"
    assert claims["aud"] == "backoffice"
    assert claims["sub"] == str(admin.id)
    assert claims["roles"] == ["admin"]
    assert claims["scope"] == "backoffice"
    assert claims["exp"] - claims["iat"] == settings.access_token_ttl_seconds == issued.expires_in


def test_header_is_rs256_with_kid_matching_jwks(token_service, admin):
    header = jwt.get_unverified_header(token_service.issue(admin).access_token)
    assert header["alg"] == "RS256"
    assert header["typ"] == "JWT"
    assert header["kid"] == token_service.jwks()["keys"][0]["kid"]


def test_jti_is_unique_per_token(token_service, settings, admin):
    first = decode(token_service, token_service.issue(admin).access_token, settings)
    second = decode(token_service, token_service.issue(admin).access_token, settings)
    assert first["jti"] != second["jti"]


def test_jwks_shape_and_base64url_without_padding(token_service):
    keys = token_service.jwks()["keys"]
    assert len(keys) == 1
    key = keys[0]
    assert (key["kty"], key["use"], key["alg"]) == ("RSA", "sig", "RS256")
    assert "=" not in key["n"] and "=" not in key["e"]
    assert "d" not in key and "p" not in key


def test_token_from_another_key_is_rejected(token_service, settings, admin):
    from app.config import load_settings
    from tests.conftest import generate_private_key_pem

    other_env = {
        "DATABASE_URL": settings.database_url,
        "AUTH_JWT_PRIVATE_KEY": generate_private_key_pem(),
        "AUTH_JWT_ISSUER": "auth-service",
        "AUTH_JWT_AUDIENCE": "backoffice",
        "APP_ENV": "local",
    }
    foreign = TokenService(load_settings(other_env)).issue(admin).access_token
    with pytest.raises(jwt.InvalidSignatureError):
        decode(token_service, foreign, settings)
