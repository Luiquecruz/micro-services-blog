import { NextRequest, NextResponse } from "next/server";
import { problemResponse, requireAdminSession } from "@/lib/http";
import { getAdminAuthorById, updateAdminAuthor } from "@/lib/mock-store";
import { isValidUuid, validateAuthorPatchPayload } from "@/lib/validation";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return problemResponse(400, "Identificador de autor inválido.");
  }

  const author = getAdminAuthorById(id);
  if (!author) {
    return problemResponse(404, "Autor não encontrado.");
  }

  return NextResponse.json(author);
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return problemResponse(400, "Identificador de autor inválido.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return problemResponse(400, "O corpo da requisição precisa ser um JSON válido.");
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return problemResponse(400, "Payload inválido para atualização do autor.");
  }

  const validation = validateAuthorPatchPayload(body as Record<string, unknown>);
  if (!validation.valid || !validation.normalized) {
    return problemResponse(
      422,
      "Não foi possível atualizar o autor devido a erros nos campos.",
      validation.errors,
    );
  }

  const result = updateAdminAuthor(id, validation.normalized);
  if (!result.ok) {
    if (result.error === "not_found") {
      return problemResponse(404, "Autor não encontrado.");
    }
    return problemResponse(409, "Já existe outro autor usando este slug.", {
      slug: ["Este slug já está em uso por outro autor."],
    });
  }

  return NextResponse.json(result.author);
}
