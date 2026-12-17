import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api import auth, health, jwks
from app.api.errors import register_error_handlers
from app.config import Settings, load_settings
from app.database import create_session_factory
from app.security.passwords import PasswordHasher
from app.security.tokens import TokenService


def create_app(settings: Settings | None = None) -> FastAPI:
    resolved = settings or load_settings(os.environ)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        yield
        app.state.session_factory.kw["bind"].dispose()

    app = FastAPI(title="auth-service", lifespan=lifespan)
    app.state.session_factory = create_session_factory(resolved.database_url)
    app.state.hasher = PasswordHasher()
    app.state.token_service = TokenService(resolved)
    register_error_handlers(app)
    app.include_router(auth.router)
    app.include_router(jwks.router)
    app.include_router(health.router)
    return app
