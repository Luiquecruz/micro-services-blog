import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_EMAIL_COOKIE,
  ADMIN_SESSION_COOKIE,
} from "@/lib/auth";
import {
  AuthConfigError,
  authenticateWithAuthService,
} from "@/lib/auth-core";
import { problemResponse } from "@/lib/http";

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return problemResponse(400, "O corpo da requisição precisa ser um JSON válido.");
  }

  if (!body || typeof body !== "object") {
    return problemResponse(400, "Informe email e senha para entrar.");
  }

  const { email, password } = body as Record<string, unknown>;
  if (typeof email !== "string" || typeof password !== "string") {
    return problemResponse(400, "Os campos email e password são obrigatórios.");
  }

  if (!email.trim() || !password) {
    return problemResponse(400, "Preencha seu e-mail e sua senha.");
  }

  let authResult: Awaited<ReturnType<typeof authenticateWithAuthService>>;
  try {
    authResult = await authenticateWithAuthService(email, password);
  } catch (error) {
    if (error instanceof AuthConfigError) {
      console.error("[auth] Erro de configuração:", error.message);
      return problemResponse(
        500,
        "Configuração de autenticação incompleta no servidor.",
      );
    }
    throw error;
  }

  if (!authResult.ok) {
    return problemResponse(
      authResult.status,
      authResult.detail,
      authResult.errors,
    );
  }

  const isHttps =
    request.headers.get("x-forwarded-proto") === "https" ||
    request.nextUrl.protocol === "https:";

  const cookieOptions = {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: isHttps,
    maxAge: authResult.expiresIn,
  };

  const response = NextResponse.json({ ok: true, email: authResult.email });
  response.cookies.set(ADMIN_SESSION_COOKIE, authResult.accessToken, cookieOptions);
  response.cookies.set(ADMIN_EMAIL_COOKIE, authResult.email, cookieOptions);

  return response;
}
