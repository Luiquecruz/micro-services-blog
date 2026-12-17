import { NextResponse } from "next/server";
import { getAdminSession, type AdminSession } from "@/lib/mock-auth";
import type { ProblemDetails } from "@/lib/types";

const PROBLEM_TITLES: Record<number, string> = {
  400: "Requisição inválida",
  401: "Não autenticado",
  403: "Acesso negado",
  404: "Recurso não encontrado",
  409: "Conflito de dados",
  422: "Erro de validação",
  500: "Erro interno",
};

export function problemResponse(
  status: number,
  detail: string,
  errors?: Record<string, string[]>,
): NextResponse<ProblemDetails> {
  const body: ProblemDetails = {
    type: `https://httpstatuses.com/${status}`,
    title: PROBLEM_TITLES[status] ?? "Erro na requisição",
    status,
    detail,
    ...(errors && Object.keys(errors).length > 0 ? { errors } : {}),
  };

  return NextResponse.json(body, {
    status,
    headers: {
      "Content-Type": "application/problem+json",
    },
  });
}

export async function requireAdminSession(): Promise<
  { ok: true; session: AdminSession } | { ok: false; response: NextResponse }
> {
  const session = await getAdminSession();
  if (!session) {
    return {
      ok: false,
      response: problemResponse(
        401,
        "Sessão administrativa ausente ou expirada. Faça login novamente.",
      ),
    };
  }
  return { ok: true, session };
}
