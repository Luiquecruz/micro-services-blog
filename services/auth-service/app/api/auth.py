from typing import Annotated

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.database import get_session
from app.schemas import LoginRequest, TokenResponse
from app.security.rate_limit import LoginRateLimitedError
from app.services.authentication import InvalidCredentialsError, authenticate, normalize_email

router = APIRouter(prefix="/v1/auth")


@router.post("/login")
def login(
    payload: LoginRequest,
    request: Request,
    session: Annotated[Session, Depends(get_session)],
) -> TokenResponse:
    limiter = request.app.state.login_limiter
    attempt_key = normalize_email(payload.email)

    # The limit is checked before any password hashing so a blocked email costs no Argon2 work, and it applies
    # to unknown emails too, so a 429 never reveals whether an account exists.
    retry_after = limiter.retry_after(attempt_key)
    if retry_after is not None:
        raise LoginRateLimitedError(retry_after)

    try:
        user = authenticate(session, request.app.state.hasher, payload.email, payload.password)
    except InvalidCredentialsError:
        limiter.record_failure(attempt_key)
        raise

    limiter.reset(attempt_key)
    issued = request.app.state.token_service.issue(user)
    return TokenResponse(access_token=issued.access_token, expires_in=issued.expires_in)
