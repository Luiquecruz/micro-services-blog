export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function normalizeSlug(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

export function normalizeOptionalText(
  value: unknown,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

export interface AuthorValidationResult {
  valid: boolean;
  errors: Record<string, string[]>;
  normalized?: {
    name?: string;
    slug?: string;
    bio?: string | null;
    avatar_url?: string | null;
  };
}

export function validateAuthorCreatePayload(
  body: Record<string, unknown>,
): AuthorValidationResult {
  const errors: Record<string, string[]> = {};

  if ("id" in body || "status" in body) {
    if ("id" in body) {
      errors.id = ["O campo id é gerado automaticamente e não pode ser informado."];
    }
    if ("status" in body) {
      errors.status = ["Autores novos iniciam sempre como ativos."];
    }
  }

  const rawName = typeof body.name === "string" ? body.name.trim() : "";
  if (!rawName) {
    errors.name = ["Informe o nome público do autor."];
  } else if (rawName.length < 2 || rawName.length > 120) {
    errors.name = ["O nome deve ter entre 2 e 120 caracteres."];
  }

  const rawSlugInput = typeof body.slug === "string" ? body.slug : "";
  const normalizedSlug = normalizeSlug(rawSlugInput);
  if (!rawSlugInput.trim()) {
    errors.slug = ["Informe o slug público do autor."];
  } else if (
    normalizedSlug.length < 2 ||
    normalizedSlug.length > 120 ||
    !SLUG_REGEX.test(normalizedSlug)
  ) {
    errors.slug = [
      "O slug deve ter entre 2 e 120 caracteres usando apenas letras minúsculas, números e hifens.",
    ];
  }

  const bio = normalizeOptionalText(body.bio);
  if (body.bio !== undefined && body.bio !== null && typeof body.bio !== "string") {
    errors.bio = ["A biografia deve ser um texto válido."];
  } else if (typeof bio === "string" && bio.length > 1000) {
    errors.bio = ["A biografia deve ter no máximo 1000 caracteres."];
  }

  const avatarUrl = normalizeOptionalText(body.avatar_url);
  if (
    body.avatar_url !== undefined &&
    body.avatar_url !== null &&
    typeof body.avatar_url !== "string"
  ) {
    errors.avatar_url = ["A URL do avatar deve ser um texto válido."];
  } else if (typeof avatarUrl === "string") {
    validateHttpsUrl(avatarUrl, errors);
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    normalized: {
      name: rawName,
      slug: normalizedSlug,
      bio: bio ?? null,
      avatar_url: avatarUrl ?? null,
    },
  };
}

export function validateAuthorPatchPayload(
  body: Record<string, unknown>,
): AuthorValidationResult {
  const errors: Record<string, string[]> = {};
  const normalized: AuthorValidationResult["normalized"] = {};

  if ("id" in body) {
    errors.id = ["O campo id é imutável e não pode ser alterado."];
  }
  if ("status" in body) {
    errors.status = [
      "Use as ações específicas de ativação ou inativação para alterar o status.",
    ];
  }

  if ("name" in body) {
    if (typeof body.name !== "string" || !body.name.trim()) {
      errors.name = ["O nome público do autor não pode ficar vazio."];
    } else {
      const trimmed = body.name.trim();
      if (trimmed.length < 2 || trimmed.length > 120) {
        errors.name = ["O nome deve ter entre 2 e 120 caracteres."];
      } else {
        normalized.name = trimmed;
      }
    }
  }

  if ("slug" in body) {
    if (typeof body.slug !== "string" || !body.slug.trim()) {
      errors.slug = ["O slug público do autor não pode ficar vazio."];
    } else {
      const slug = normalizeSlug(body.slug);
      if (slug.length < 2 || slug.length > 120 || !SLUG_REGEX.test(slug)) {
        errors.slug = [
          "O slug deve ter entre 2 e 120 caracteres usando apenas letras minúsculas, números e hifens.",
        ];
      } else {
        normalized.slug = slug;
      }
    }
  }

  if ("bio" in body) {
    if (body.bio !== null && typeof body.bio !== "string") {
      errors.bio = ["A biografia deve ser um texto válido ou nula."];
    } else {
      const bio = normalizeOptionalText(body.bio) ?? null;
      if (typeof bio === "string" && bio.length > 1000) {
        errors.bio = ["A biografia deve ter no máximo 1000 caracteres."];
      } else {
        normalized.bio = bio;
      }
    }
  }

  if ("avatar_url" in body) {
    if (body.avatar_url !== null && typeof body.avatar_url !== "string") {
      errors.avatar_url = ["A URL do avatar deve ser um texto válido ou nula."];
    } else {
      const avatarUrl = normalizeOptionalText(body.avatar_url) ?? null;
      if (typeof avatarUrl === "string") {
        validateHttpsUrl(avatarUrl, errors);
      }
      if (!errors.avatar_url) {
        normalized.avatar_url = avatarUrl;
      }
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    normalized,
  };
}

function validateHttpsUrl(
  rawUrl: string,
  errors: Record<string, string[]>,
): void {
  if (rawUrl.length > 500) {
    errors.avatar_url = ["A URL do avatar deve ter no máximo 500 caracteres."];
    return;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") {
      errors.avatar_url = ["A URL do avatar deve usar o protocolo https://."];
    }
  } catch {
    errors.avatar_url = ["Informe uma URL https:// válida para o avatar."];
  }
}

export function isValidUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}
