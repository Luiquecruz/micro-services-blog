import { NextRequest, NextResponse } from "next/server";
import { problemResponse, requireAdminSession } from "@/lib/http";
import { createAdminArticle, listAdminArticles } from "@/lib/mock-store";
import type { ArticleStatus } from "@/lib/types";

export async function GET() {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  return NextResponse.json({ items: listAdminArticles() });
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
    return problemResponse(400, "Payload inválido para criação de artigo.");
  }

  const data = body as Record<string, unknown>;
  const title = typeof data.title === "string" ? data.title.trim() : "";
  const slug = typeof data.slug === "string" ? data.slug.trim() : "";
  const excerpt = typeof data.excerpt === "string" ? data.excerpt.trim() : "";
  const content = typeof data.content === "string" ? data.content.trim() : "";
  const category = typeof data.category === "string" ? data.category.trim() : "Geral";
  const status: ArticleStatus =
    data.status === "published" ? "published" : "draft";
  const authorId =
    typeof data.author_id === "string" && data.author_id.trim().length > 0
      ? data.author_id.trim()
      : null;

  const errors: Record<string, string[]> = {};
  if (title.length < 3) errors.title = ["Informe um título com pelo menos 3 caracteres."];
  if (!excerpt) errors.excerpt = ["Informe um resumo curto do artigo."];
  if (!content) errors.content = ["Escreva o conteúdo do artigo."];
  if (Object.keys(errors).length > 0) {
    return problemResponse(422, "Preencha todos os campos obrigatórios do artigo.", errors);
  }

  const result = createAdminArticle({
    title,
    slug,
    excerpt,
    content,
    category,
    author_id: authorId,
    status,
  });

  if (!result.ok) {
    const httpStatus = result.code === "slug_conflict" ? 409 : 422;
    return problemResponse(httpStatus, result.detail);
  }

  return NextResponse.json(result.article, { status: 201 });
}
