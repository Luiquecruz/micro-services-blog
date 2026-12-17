import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.security.rate_limit import LoginRateLimitedError
from app.services.authentication import InvalidCredentialsError

logger = logging.getLogger(__name__)

TITLES = {
    400: "Requisição inválida",
    401: "Não autenticado",
    404: "Recurso não encontrado",
    405: "Método não permitido",
    422: "Erro de validação",
    429: "Muitas tentativas",
    500: "Erro interno",
    503: "Serviço indisponível",
}


def problem(status: int, detail: str, errors: dict[str, list[str]] | None = None) -> JSONResponse:
    body: dict[str, Any] = {
        "type": f"https://httpstatuses.com/{status}",
        "title": TITLES.get(status, "Erro na requisição"),
        "status": status,
        "detail": detail,
    }
    if errors:
        body["errors"] = errors
    return JSONResponse(body, status_code=status, media_type="application/problem+json")


async def handle_validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    details = exc.errors()
    if any(item["type"] == "json_invalid" for item in details):
        return problem(400, "O corpo da requisição precisa ser um JSON válido.")

    errors: dict[str, list[str]] = {}
    for item in details:
        field = str(item["loc"][-1])
        errors.setdefault(field, []).append(item["msg"])
    return problem(422, "Os dados enviados são inválidos.", errors)


async def handle_invalid_credentials(request: Request, exc: InvalidCredentialsError) -> JSONResponse:
    return problem(401, "E-mail ou senha inválidos.")


async def handle_login_rate_limited(request: Request, exc: LoginRateLimitedError) -> JSONResponse:
    response = problem(429, "Muitas tentativas de login. Tente novamente mais tarde.")
    response.headers["Retry-After"] = str(exc.retry_after)
    return response


HTTP_ERROR_DETAILS = {
    404: "O recurso solicitado não existe.",
    405: "Método HTTP não permitido para este recurso.",
}


async def handle_http_error(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    return problem(exc.status_code, HTTP_ERROR_DETAILS.get(exc.status_code, "Não foi possível concluir a requisição."))


async def handle_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled error on %s %s", request.method, request.url.path, exc_info=exc)
    return problem(500, "Não foi possível concluir a requisição.")


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(RequestValidationError, handle_validation_error)
    app.add_exception_handler(InvalidCredentialsError, handle_invalid_credentials)
    app.add_exception_handler(LoginRateLimitedError, handle_login_rate_limited)
    app.add_exception_handler(StarletteHTTPException, handle_http_error)
    app.add_exception_handler(Exception, handle_unexpected_error)
