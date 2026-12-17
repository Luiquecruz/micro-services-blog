def test_hash_uses_argon2id(hasher):
    assert hasher.hash("secret-value").startswith("$argon2id$")


def test_verify_accepts_correct_and_rejects_wrong_password(hasher):
    password_hash = hasher.hash("secret-value")
    assert hasher.verify(password_hash, "secret-value") is True
    assert hasher.verify(password_hash, "other-value") is False


def test_verify_returns_false_for_malformed_hash(hasher):
    assert hasher.verify("not-a-hash", "secret-value") is False


def test_verify_dummy_does_not_raise(hasher):
    assert hasher.verify_dummy("anything") is None
