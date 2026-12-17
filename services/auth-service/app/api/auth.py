from typing import Annotated

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.database import get_session
from app.schemas import LoginRequest, TokenResponse
from app.services.authentication import authenticate

router = APIRouter(prefix="/v1/auth")


@router.post("/login")
def login(
    payload: LoginRequest,
    request: Request,
    session: Annotated[Session, Depends(get_session)],
) -> TokenResponse:
    user = authenticate(session, request.app.state.hasher, payload.email, payload.password)
    issued = request.app.state.token_service.issue(user)
    return TokenResponse(access_token=issued.access_token, expires_in=issued.expires_in)
