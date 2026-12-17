import { NextRequest, NextResponse } from "next/server";
import { problemResponse, requireAdminSession } from "@/lib/http";
import { createAdminAuthor, listAdminAuthors } from "@/lib/mock-store";
import type { AuthorStatus } from "@/lib/types";
import { validateAuthorCreatePayload } from "@/lib/validation";

export async function GET(request: NextRequest) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const { searchParams } = request.nextUrl;
  const query = searchParams.get("query") ?? "";
  const statusParam = searchParams.get("status") ?? "";
  const pageRaw = searchParams.get("page");
  const pageSizeRaw = searchParams.get("page_size");

  if (statusParam !== "" && statusParam !== "active" && statusParam !== "inactive") {
    return problemResponse(
      400,
      "O parâmetro status deve ser 'active' ou 'inactive'.",
    );
  }

  const page = pageRaw ? Number(pageRaw) : 1;
  const pageSize = pageSizeRaw ? Number(pageSizeRaw) : 20;

  if (!Number.isInteger(page) || page < 1) {
    return problemResponse(400, "O parâmetro page deve ser um inteiro maior ou igual a 1.");
  }
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    return problemResponse(400, "O parâmetro page_size deve estar entre 1 e 100.");
  }

  const data = listAdminAuthors({
    query,
    status: statusParam as AuthorStatus | "",
    page,
    pageSize,
  });

  return NextResponse.json(data);
}

export async function POST(request: NextRequest) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return problemResponse(400, "O corpo da requisição precisa ser um JSON válido.");
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return problemResponse(400, "Payload inválido para criação de autor.");
  }

  const validation = validateAuthorCreatePayload(body as Record<string, unknown>);
  if (!validation.valid || !validation.normalized) {
    return problemResponse(
      422,
      "Não foi possível cadastrar o autor devido a erros nos campos.",
      validation.errors,
    );
  }

  const result = createAdminAuthor({
    name: validation.normalized.name!,
    slug: validation.normalized.slug!,
    bio: validation.normalized.bio ?? null,
    avatar_url: validation.normalized.avatar_url ?? null,
  });

  if (!result.ok) {
    return problemResponse(409, "Já existe um autor cadastrado com este slug.", {
      slug: ["Este slug já está em uso por outro autor."],
    });
  }

  return NextResponse.json(result.author, { status: 201 });
}
