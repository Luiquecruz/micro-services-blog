from typing import Any

from fastapi import APIRouter, Request, Response

router = APIRouter()


@router.get("/.well-known/jwks.json")
def jwks(request: Request, response: Response) -> dict[str, Any]:
    response.headers["Cache-Control"] = "public, max-age=300"
    return request.app.state.token_service.jwks()
