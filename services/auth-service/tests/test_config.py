import pytest

from app.config import ConfigurationError, load_settings
from tests.conftest import generate_private_key_pem

REQUIRED = [
    "DATABASE_URL",
    "AUTH_JWT_PRIVATE_KEY",
    "AUTH_JWT_ISSUER",
    "AUTH_JWT_AUDIENCE",
    "APP_ENV",
]


@pytest.mark.parametrize("name", REQUIRED)
def test_missing_variable_raises_configuration_error(env, name):
    env.pop(name)
    with pytest.raises(ConfigurationError, match=name):
        load_settings(env)


@pytest.mark.parametrize("name", REQUIRED)
def test_placeholder_value_raises(env, name):
    env[name] = "CHANGE_ME"
    with pytest.raises(ConfigurationError, match=name):
        load_settings(env)


@pytest.mark.parametrize("name", REQUIRED)
def test_blank_value_raises(env, name):
    env[name] = "   "
    with pytest.raises(ConfigurationError, match=name):
        load_settings(env)


def test_weak_rsa_key_raises(env):
    env["AUTH_JWT_PRIVATE_KEY"] = generate_private_key_pem(bits=1024)
    with pytest.raises(ConfigurationError, match="2048"):
        load_settings(env)


def test_invalid_pem_raises(env):
    env["AUTH_JWT_PRIVATE_KEY"] = "not a pem"
    with pytest.raises(ConfigurationError, match="AUTH_JWT_PRIVATE_KEY"):
        load_settings(env)


def test_literal_backslash_n_in_key_is_accepted(env):
    env["AUTH_JWT_PRIVATE_KEY"] = env["AUTH_JWT_PRIVATE_KEY"].strip().replace("\n", "\\n")
    assert load_settings(env).jwt_private_key.key_size == 2048


def test_ttl_defaults_to_28800(env):
    assert load_settings(env).access_token_ttl_seconds == 28800


def test_ttl_can_be_overridden(env):
    env["AUTH_ACCESS_TOKEN_TTL_SECONDS"] = "600"
    assert load_settings(env).access_token_ttl_seconds == 600


@pytest.mark.parametrize("value", ["abc", "0", "-5"])
def test_invalid_ttl_raises(env, value):
    env["AUTH_ACCESS_TOKEN_TTL_SECONDS"] = value
    with pytest.raises(ConfigurationError, match="AUTH_ACCESS_TOKEN_TTL_SECONDS"):
        load_settings(env)
