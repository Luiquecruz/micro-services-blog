import jwt
from sqlalchemy.exc import OperationalError

from app.database import get_session


def test_jwks_returns_one_rsa_key_with_cache_header(client):
    response = client.get("/.well-known/jwks.json")
    assert response.status_code == 200
    assert response.headers["cache-control"] == "public, max-age=300"
    assert len(response.json()["keys"]) == 1


def test_token_from_login_verifies_with_published_jwks(client, make_user, settings):
    _, password = make_user(email="editor@example.org")
    token = client.post("/v1/auth/login", json={"email": "editor@example.org", "password": password}).json()["access_token"]
    key = jwt.PyJWK(client.get("/.well-known/jwks.json").json()["keys"][0]).key
    claims = jwt.decode(token, key, algorithms=["RS256"], audience="backoffice", issuer="auth-service")
    assert claims["scope"] == "backoffice"


def test_health_ok_with_database(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_health_503_when_database_down(client):
    class BrokenSession:
        def execute(self, *args, **kwargs):
            raise OperationalError("SELECT 1", {}, Exception("down"))

    client.app.dependency_overrides[get_session] = lambda: BrokenSession()
    response = client.get("/health")
    assert response.status_code == 503
    assert response.headers["content-type"].startswith("application/problem+json")
