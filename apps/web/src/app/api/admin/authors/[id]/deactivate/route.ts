import { NextRequest, NextResponse } from "next/server";
import { problemResponse, requireAdminSession } from "@/lib/http";
import { setAdminAuthorStatus } from "@/lib/mock-store";
import { isValidUuid } from "@/lib/validation";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return problemResponse(400, "Identificador de autor inválido.");
  }

  const author = setAdminAuthorStatus(id, "inactive");
  if (!author) {
    return problemResponse(404, "Autor não encontrado.");
  }

  return NextResponse.json(author);
}
