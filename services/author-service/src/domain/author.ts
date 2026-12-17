import { z } from 'zod';
import { DomainValidationError } from '#domain/errors.ts';

export type AuthorStatus = 'active' | 'inactive';

export interface Author {
  id: string;
  name: string;
  slug: string;
  bio: string | null;
  avatarUrl: string | null;
  status: AuthorStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateAuthorInput {
  name: string;
  slug: string;
  bio: string | null;
  avatarUrl: string | null;
}

export interface AuthorPatch {
  name?: string;
  slug?: string;
  bio?: string | null;
  avatarUrl?: string | null;
}

export interface AdminAuthorJson {
  id: string;
  name: string;
  slug: string;
  bio: string | null;
  avatar_url: string | null;
  status: AuthorStatus;
  created_at: string;
  updated_at: string;
}

export interface PublicAuthorJson {
  id: string;
  name: string;
  slug: string;
  bio: string | null;
  avatar_url: string | null;
}

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

export function isValidSlug(value: string): boolean {
  return value.length >= 2 && value.length <= 120 && SLUG_PATTERN.test(value);
}

function textError(issue: { input?: unknown }): string {
  return issue.input === undefined ? 'é obrigatório' : 'deve ser um texto';
}

function trimmed(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

function blankToNull(value: unknown): unknown {
  const text = trimmed(value);
  return text === '' ? null : text;
}

function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname !== '';
  } catch {
    return false;
  }
}

const nameField = z.preprocess(
  trimmed,
  z.string({ error: textError }).min(2, 'deve ter no mínimo 2 caracteres').max(120, 'deve ter no máximo 120 caracteres'),
);

const slugField = z.preprocess(
  (value) => (typeof value === 'string' ? value.trim().toLowerCase() : value),
  z
    .string({ error: textError })
    .min(2, 'deve ter no mínimo 2 caracteres')
    .max(120, 'deve ter no máximo 120 caracteres')
    .regex(SLUG_PATTERN, 'use apenas letras minúsculas, números e hífens, sem hífens nas pontas ou repetidos'),
);

const bioField = z.preprocess(
  blankToNull,
  z.string({ error: textError }).max(1000, 'deve ter no máximo 1000 caracteres').nullable(),
);

const avatarUrlField = z.preprocess(
  blankToNull,
  z
    .string({ error: textError })
    .max(500, 'deve ter no máximo 500 caracteres')
    .refine(isHttpsUrl, 'deve ser uma URL válida iniciada por https://')
    .nullable(),
);

const createSchema = z.strictObject({
  name: nameField,
  slug: slugField,
  bio: bioField.optional(),
  avatar_url: avatarUrlField.optional(),
});

const patchSchema = z.strictObject({
  name: nameField.optional(),
  slug: slugField.optional(),
  bio: bioField.optional(),
  avatar_url: avatarUrlField.optional(),
});

function collectFields(error: z.ZodError): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  const add = (field: string, message: string): void => {
    (fields[field] ??= []).push(message);
  };

  for (const issue of error.issues) {
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys) {
        add(key, 'campo não permitido');
      }
      continue;
    }
    add(issue.path.length === 0 ? 'body' : String(issue.path[0]), issue.message);
  }
  return fields;
}

export function parseCreateInput(input: unknown): CreateAuthorInput {
  const result = createSchema.safeParse(input);
  if (!result.success) {
    throw new DomainValidationError(collectFields(result.error));
  }
  const { name, slug, bio, avatar_url: avatarUrl } = result.data;
  return { name, slug, bio: bio ?? null, avatarUrl: avatarUrl ?? null };
}

export function parsePatchInput(input: unknown): AuthorPatch {
  const result = patchSchema.safeParse(input);
  if (!result.success) {
    throw new DomainValidationError(collectFields(result.error));
  }
  const { name, slug, bio, avatar_url: avatarUrl } = result.data;
  const patch: AuthorPatch = {};
  if (name !== undefined) patch.name = name;
  if (slug !== undefined) patch.slug = slug;
  if (bio !== undefined) patch.bio = bio;
  if (avatarUrl !== undefined) patch.avatarUrl = avatarUrl;
  return patch;
}

export function toAdminAuthor(author: Author): AdminAuthorJson {
  return {
    id: author.id,
    name: author.name,
    slug: author.slug,
    bio: author.bio,
    avatar_url: author.avatarUrl,
    status: author.status,
    created_at: author.createdAt.toISOString(),
    updated_at: author.updatedAt.toISOString(),
  };
}

export function toPublicAuthor(author: Author): PublicAuthorJson {
  return {
    id: author.id,
    name: author.name,
    slug: author.slug,
    bio: author.bio,
    avatar_url: author.avatarUrl,
  };
}
