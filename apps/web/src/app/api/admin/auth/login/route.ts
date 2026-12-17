import { NextRequest, NextResponse } from "next/server";
import { problemResponse } from "@/lib/http";
import {
  ADMIN_SESSION_COOKIE,
  createSessionToken,
  verifyMockCredentials,
} from "@/lib/mock-auth";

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

  const valid = verifyMockCredentials(email, password);
  if (!valid) {
    return problemResponse(
      401,
      "E-mail ou senha inválidos. Verifique suas credenciais e tente novamente.",
    );
  }

  const token = createSessionToken(email);
  const isHttps =
    request.headers.get("x-forwarded-proto") === "https" ||
    request.nextUrl.protocol === "https:";

  const response = NextResponse.json({ ok: true, email: email.trim().toLowerCase() });
  response.cookies.set(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isHttps,
    maxAge: 60 * 60 * 8,
  });

  return response;
}
