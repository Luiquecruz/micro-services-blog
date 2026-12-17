export class DomainValidationError extends Error {
  readonly fields: Record<string, string[]>;

  constructor(fields: Record<string, string[]>) {
    super('Validation failed.');
    this.fields = fields;
  }
}

export class SlugConflictError extends Error {
  constructor() {
    super('Slug already in use by another author.');
  }
}

export class AuthorNotFoundError extends Error {
  constructor() {
    super('Author not found.');
  }
}

export class BadRequestError extends Error {
  readonly fields: Record<string, string[]> | undefined;

  constructor(message: string, fields?: Record<string, string[]>) {
    super(message);
    this.fields = fields;
  }
}
