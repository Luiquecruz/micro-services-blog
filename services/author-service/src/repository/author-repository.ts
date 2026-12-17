import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { Author, AuthorPatch, AuthorStatus, CreateAuthorInput } from '../domain/author.ts';
import { SlugConflictError } from '../domain/errors.ts';

export interface ListFilter {
  query?: string | undefined;
  status?: AuthorStatus | undefined;
  page: number;
  pageSize: number;
}

interface AuthorRow {
  id: string;
  name: string;
  slug: string;
  bio: string | null;
  avatar_url: string | null;
  status: AuthorStatus;
  created_at: Date;
  updated_at: Date;
}

const SLUG_UNIQUE_CONSTRAINT = 'authors_slug_unique';

const PATCHABLE_COLUMNS = [
  ['name', 'name'],
  ['slug', 'slug'],
  ['bio', 'bio'],
  ['avatarUrl', 'avatar_url'],
] as const;

function toAuthor(row: AuthorRow): Author {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    bio: row.bio,
    avatarUrl: row.avatar_url,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function isSlugConflict(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '23505' &&
    'constraint' in error &&
    error.constraint === SLUG_UNIQUE_CONSTRAINT
  );
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

export class AuthorRepository {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async create(input: CreateAuthorInput): Promise<Author> {
    try {
      const result = await this.pool.query<AuthorRow>(
        'INSERT INTO authors (id, name, slug, bio, avatar_url) VALUES ($1, $2, $3, $4, $5) RETURNING *',
        [randomUUID(), input.name, input.slug, input.bio, input.avatarUrl],
      );
      return toAuthor(result.rows[0]!);
    } catch (error) {
      throw isSlugConflict(error) ? new SlugConflictError() : error;
    }
  }

  async findById(id: string): Promise<Author | null> {
    const result = await this.pool.query<AuthorRow>('SELECT * FROM authors WHERE id = $1', [id]);
    return result.rows[0] ? toAuthor(result.rows[0]) : null;
  }

  async findBySlug(slug: string): Promise<Author | null> {
    const result = await this.pool.query<AuthorRow>('SELECT * FROM authors WHERE slug = $1', [slug]);
    return result.rows[0] ? toAuthor(result.rows[0]) : null;
  }

  async findManyByIds(ids: string[]): Promise<Author[]> {
    if (ids.length === 0) {
      return [];
    }
    const result = await this.pool.query<AuthorRow>('SELECT * FROM authors WHERE id = ANY($1::uuid[])', [ids]);
    return result.rows.map(toAuthor);
  }

  async list(filter: ListFilter): Promise<{ items: Author[]; total: number }> {
    const conditions: string[] = [];
    const values: unknown[] = [];

    const query = filter.query?.trim();
    if (query) {
      values.push(`%${escapeLikePattern(query)}%`);
      conditions.push(`(name ILIKE $${values.length} OR slug ILIKE $${values.length})`);
    }
    if (filter.status) {
      values.push(filter.status);
      conditions.push(`status = $${values.length}`);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const count = await this.pool.query<{ total: string }>(`SELECT count(*) AS total FROM authors ${where}`, values);
    const items = await this.pool.query<AuthorRow>(
      `SELECT * FROM authors ${where} ORDER BY name ASC, id ASC LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, filter.pageSize, (filter.page - 1) * filter.pageSize],
    );
    return { items: items.rows.map(toAuthor), total: Number(count.rows[0]!.total) };
  }

  async update(id: string, patch: AuthorPatch): Promise<Author | null> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query<AuthorRow>('SELECT * FROM authors WHERE id = $1 FOR UPDATE', [id]);
      if (!current.rows[0]) {
        await client.query('ROLLBACK');
        return null;
      }

      const existing = toAuthor(current.rows[0]);
      const changes = PATCHABLE_COLUMNS.filter(([key]) => patch[key] !== undefined && patch[key] !== existing[key]);
      if (changes.length === 0) {
        await client.query('ROLLBACK');
        return existing;
      }

      const assignments = changes.map(([, column], index) => `${column} = $${index + 2}`);
      const result = await client.query<AuthorRow>(
        `UPDATE authors SET ${assignments.join(', ')}, updated_at = now() WHERE id = $1 RETURNING *`,
        [id, ...changes.map(([key]) => patch[key])],
      );
      await client.query('COMMIT');
      return toAuthor(result.rows[0]!);
    } catch (error) {
      await client.query('ROLLBACK');
      throw isSlugConflict(error) ? new SlugConflictError() : error;
    } finally {
      client.release();
    }
  }

  async setStatus(id: string, status: AuthorStatus): Promise<Author | null> {
    const result = await this.pool.query<AuthorRow>(
      'UPDATE authors SET status = $2, updated_at = now() WHERE id = $1 AND status <> $2 RETURNING *',
      [id, status],
    );
    return result.rows[0] ? toAuthor(result.rows[0]) : this.findById(id);
  }
}
