from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.errors import problem
from app.database import get_session

router = APIRouter()


@router.get("/health", response_model=None)
def health(session: Annotated[Session, Depends(get_session)]) -> JSONResponse | dict[str, str]:
    try:
        session.execute(text("SELECT 1"))
    except SQLAlchemyError:
        return problem(503, "O banco de dados não respondeu.")
    return {"status": "ok"}
