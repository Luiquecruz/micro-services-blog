import jwt

URL = "/v1/auth/login"


def login(client, email, password):
    return client.post(URL, json={"email": email, "password": password})


def test_valid_login_returns_bearer_token(client, make_user, settings):
    user, password = make_user(email="editor@example.org")
    response = login(client, "editor@example.org", password)
    assert response.status_code == 200
    body = response.json()
    assert body["token_type"] == "Bearer"
    assert body["expires_in"] == settings.access_token_ttl_seconds
    claims = jwt.decode(body["access_token"], options={"verify_signature": False})
    assert claims["sub"] == str(user.id)
    assert claims["roles"] == ["editor"]


def test_email_is_case_and_whitespace_insensitive(client, make_user):
    _, password = make_user(email="editor@example.org")
    assert login(client, "  EDITOR@Example.ORG ", password).status_code == 200


def test_wrong_password_401(client, make_user):
    make_user(email="editor@example.org")
    assert login(client, "editor@example.org", "wrong-password").status_code == 401


def test_unknown_email_401(client):
    assert login(client, "nobody@example.org", "whatever").status_code == 401


def test_inactive_user_401_even_with_correct_password(client, make_user):
    _, password = make_user(email="off@example.org", is_active=False)
    assert login(client, "off@example.org", password).status_code == 401


def test_all_401_responses_have_identical_body(client, make_user):
    make_user(email="editor@example.org")
    _, inactive_password = make_user(email="off@example.org", is_active=False)
    bodies = [
        login(client, "editor@example.org", "wrong-password").json(),
        login(client, "nobody@example.org", "whatever").json(),
        login(client, "off@example.org", inactive_password).json(),
    ]
    assert bodies[0] == bodies[1] == bodies[2]


def test_unknown_email_still_runs_hash(client, monkeypatch):
    calls = []
    monkeypatch.setattr(client.app.state.hasher, "verify_dummy", lambda password: calls.append(password))
    login(client, "nobody@example.org", "whatever")
    assert calls == ["whatever"]


def test_malformed_json_400(client):
    response = client.post(URL, content="{not json", headers={"content-type": "application/json"})
    assert response.status_code == 400


def test_invalid_email_format_422(client):
    response = login(client, "not-an-email", "whatever")
    assert response.status_code == 422
    assert "email" in response.json()["errors"]


def test_empty_password_422(client):
    assert login(client, "editor@example.org", "").status_code == 422


def test_password_over_1024_chars_422_without_hashing(client, monkeypatch):
    calls = []
    monkeypatch.setattr(client.app.state.hasher, "verify_dummy", lambda password: calls.append(password))
    response = login(client, "editor@example.org", "x" * 1025)
    assert response.status_code == 422
    assert calls == []


def test_errors_use_problem_json_without_echoing_password(client):
    response = login(client, "editor@example.org", "x" * 1025)
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    assert set(body) >= {"type", "title", "status", "detail"}
    assert "xxxx" not in response.text
