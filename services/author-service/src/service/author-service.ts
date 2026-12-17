import { isUuid, isValidSlug, parseCreateInput, parsePatchInput } from '../domain/author.ts';
import type { Author, AuthorStatus } from '../domain/author.ts';
import { AuthorNotFoundError, BadRequestError } from '../domain/errors.ts';
import type { AuthorRepository } from '../repository/author-repository.ts';

export interface AuthorPage {
  items: Author[];
  page: number;
  pageSize: number;
  total: number;
}

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
const MAX_QUERY_LENGTH = 200;
const STATUSES: readonly string[] = ['active', 'inactive'];

function requireUuid(id: string): void {
  if (!isUuid(id)) {
    throw new BadRequestError('O identificador informado não é um UUID válido.');
  }
}

function readInteger(raw: unknown, name: string, fallback: number, min: number, max: number): number {
  if (raw === undefined) {
    return fallback;
  }
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) {
    throw new BadRequestError(`O parâmetro "${name}" deve ser um inteiro entre ${min} e ${max}.`, { [name]: ['valor inválido'] });
  }
  const value = Number(raw);
  if (value < min || value > max) {
    throw new BadRequestError(`O parâmetro "${name}" deve ser um inteiro entre ${min} e ${max}.`, { [name]: ['fora do intervalo permitido'] });
  }
  return value;
}

export class AuthorService {
  private readonly repository: AuthorRepository;

  constructor(repository: AuthorRepository) {
    this.repository = repository;
  }

  create(input: unknown): Promise<Author> {
    return this.repository.create(parseCreateInput(input));
  }

  async get(id: string): Promise<Author> {
    requireUuid(id);
    return this.requireAuthor(await this.repository.findById(id));
  }

  async list(rawQuery: Record<string, unknown>): Promise<AuthorPage> {
    const page = readInteger(rawQuery.page, 'page', 1, 1, Number.MAX_SAFE_INTEGER);
    const pageSize = readInteger(rawQuery.page_size, 'page_size', DEFAULT_PAGE_SIZE, 1, MAX_PAGE_SIZE);

    const status = rawQuery.status;
    if (status !== undefined && (typeof status !== 'string' || !STATUSES.includes(status))) {
      throw new BadRequestError('O parâmetro "status" deve ser "active" ou "inactive".', { status: ['valor inválido'] });
    }

    const query = rawQuery.query;
    if (query !== undefined && (typeof query !== 'string' || query.length > MAX_QUERY_LENGTH)) {
      throw new BadRequestError(`O parâmetro "query" deve ser um texto de até ${MAX_QUERY_LENGTH} caracteres.`, { query: ['valor inválido'] });
    }

    const { items, total } = await this.repository.list({
      query: query as string | undefined,
      status: status as AuthorStatus | undefined,
      page,
      pageSize,
    });
    return { items, page, pageSize, total };
  }

  async patch(id: string, input: unknown): Promise<Author> {
    requireUuid(id);
    return this.requireAuthor(await this.repository.update(id, parsePatchInput(input)));
  }

  activate(id: string): Promise<Author> {
    return this.changeStatus(id, 'active');
  }

  deactivate(id: string): Promise<Author> {
    return this.changeStatus(id, 'inactive');
  }

  async getPublicBySlug(slug: string): Promise<Author> {
    const normalized = slug.trim().toLowerCase();
    if (!isValidSlug(normalized)) {
      throw new AuthorNotFoundError();
    }
    const author = await this.repository.findBySlug(normalized);
    if (!author || author.status !== 'active') {
      throw new AuthorNotFoundError();
    }
    return author;
  }

  private async changeStatus(id: string, status: AuthorStatus): Promise<Author> {
    requireUuid(id);
    return this.requireAuthor(await this.repository.setStatus(id, status));
  }

  private requireAuthor(author: Author | null): Author {
    if (!author) {
      throw new AuthorNotFoundError();
    }
    return author;
  }
}
