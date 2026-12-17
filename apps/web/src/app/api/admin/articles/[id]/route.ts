import { NextRequest, NextResponse } from "next/server";
import { problemResponse, requireAdminSession } from "@/lib/http";
import { getAdminArticleById, updateAdminArticle } from "@/lib/mock-store";
import type { ArticleStatus } from "@/lib/types";
import { isValidUuid } from "@/lib/validation";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return problemResponse(400, "Identificador de artigo inválido.");
  }

  const article = getAdminArticleById(id);
  if (!article) {
    return problemResponse(404, "Artigo não encontrado.");
  }

  return NextResponse.json(article);
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return problemResponse(400, "Identificador de artigo inválido.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return problemResponse(400, "O corpo da requisição precisa ser um JSON válido.");
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return problemResponse(400, "Payload inválido para atualização de artigo.");
  }

  const data = body as Record<string, unknown>;
  const errors: Record<string, string[]> = {};

  const patch: {
    title?: string;
    slug?: string;
    excerpt?: string;
    content?: string;
    category?: string;
    author_id?: string | null;
    status?: ArticleStatus;
  } = {};

  if ("title" in data) {
    if (typeof data.title !== "string" || data.title.trim().length < 3) {
      errors.title = ["O título precisa ter pelo menos 3 caracteres."];
    } else {
      patch.title = data.title.trim();
    }
  }
  if ("slug" in data) {
    if (typeof data.slug !== "string" || !data.slug.trim()) {
      errors.slug = ["O slug do artigo não pode ficar vazio."];
    } else {
      patch.slug = data.slug.trim();
    }
  }
  if ("excerpt" in data) {
    if (typeof data.excerpt !== "string" || !data.excerpt.trim()) {
      errors.excerpt = ["O resumo não pode ficar vazio."];
    } else {
      patch.excerpt = data.excerpt.trim();
    }
  }
  if ("content" in data) {
    if (typeof data.content !== "string" || !data.content.trim()) {
      errors.content = ["O conteúdo do artigo não pode ficar vazio."];
    } else {
      patch.content = data.content.trim();
    }
  }
  if ("category" in data && typeof data.category === "string") {
    patch.category = data.category.trim();
  }
  if ("author_id" in data) {
    patch.author_id =
      typeof data.author_id === "string" && data.author_id.trim().length > 0
        ? data.author_id.trim()
        : null;
  }
  if ("status" in data) {
    if (data.status !== "draft" && data.status !== "published") {
      errors.status = ["Status inválido."];
    } else {
      patch.status = data.status;
    }
  }

  if (Object.keys(errors).length > 0) {
    return problemResponse(422, "Verifique os campos do artigo.", errors);
  }

  const result = updateAdminArticle(id, patch);
  if (!result.ok) {
    const statusMap = {
      not_found: 404,
      slug_conflict: 409,
      author_required: 422,
      author_not_found: 422,
      author_inactive: 422,
    } as const;
    return problemResponse(statusMap[result.code], result.detail, {
      ...(result.code === "slug_conflict" ? { slug: [result.detail] } : {}),
      ...(result.code === "author_required" ||
      result.code === "author_not_found" ||
      result.code === "author_inactive"
        ? { author_id: [result.detail] }
        : {}),
    });
  }

  return NextResponse.json(result.article);
}
