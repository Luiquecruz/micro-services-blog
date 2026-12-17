import Fastify from 'fastify';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { toAdminAuthor, toPublicAuthor } from '#domain/author.ts';
import { AuthorNotFoundError, BadRequestError, DomainValidationError, SlugConflictError } from '#domain/errors.ts';
import type { AuthorService } from '#service/author-service.ts';
import { hasBackofficeAccess } from '#http/jwt.ts';
import type { TokenVerifier } from '#http/jwt.ts';
import { sendProblem } from '#http/problem.ts';

export interface AppDependencies {
  service: AuthorService;
  verifyToken: TokenVerifier;
  logger?: boolean | { level: string; stream: { write(chunk: string): void } };
}

interface IdParams {
  id: string;
}

function registerErrorHandling(app: FastifyInstance): void {
  app.setNotFoundHandler((_request, reply) => sendProblem(reply, 404, 'O recurso solicitado não existe.'));

  app.setErrorHandler((error: unknown, request, reply) => {
    if (error instanceof DomainValidationError) {
      return sendProblem(reply, 422, 'Os dados enviados são inválidos.', error.fields);
    }
    if (error instanceof BadRequestError) {
      return sendProblem(reply, 400, error.message, error.fields);
    }
    if (error instanceof SlugConflictError) {
      return sendProblem(reply, 409, 'O slug informado já está em uso por outro autor.', { slug: ['já está em uso'] });
    }
    if (error instanceof AuthorNotFoundError) {
      return sendProblem(reply, 404, 'Autor não encontrado.');
    }

    const statusCode = typeof error === 'object' && error !== null && 'statusCode' in error ? Number(error.statusCode) : 500;
    if (statusCode >= 400 && statusCode < 500) {
      return sendProblem(reply, statusCode, 'A requisição não pôde ser processada.');
    }

    request.log.error({ err: error }, 'Unhandled error while processing request');
    return sendProblem(reply, 500, 'Não foi possível concluir a requisição.');
  });
}

export function buildApp(dependencies: AppDependencies): FastifyInstance {
  const { service, verifyToken } = dependencies;
  const app = Fastify({ logger: dependencies.logger ?? false });
  registerErrorHandling(app);

  async function authenticate(request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | undefined> {
    const token = request.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (token === undefined) {
      return sendProblem(reply.header('www-authenticate', 'Bearer'), 401, 'Token Bearer ausente ou malformado.');
    }

    try {
      const payload = await verifyToken(token);
      if (!hasBackofficeAccess(payload)) {
        return sendProblem(reply, 403, 'Usuário sem permissão para acessar o backoffice.');
      }
    } catch (error) {
      request.log.debug({ err: error }, 'Rejected bearer token');
      return sendProblem(reply.header('www-authenticate', 'Bearer'), 401, 'Token inválido ou expirado.');
    }
    return undefined;
  }

  app.register(
    async (admin) => {
      admin.addHook('onRequest', authenticate);

      admin.get('/', async (request) => {
        const page = await service.list(request.query as Record<string, unknown>);
        return {
          items: page.items.map(toAdminAuthor),
          page: page.page,
          page_size: page.pageSize,
          total: page.total,
        };
      });

      admin.post('/', async (request, reply) => {
        const author = await service.create(request.body);
        return reply.code(201).send(toAdminAuthor(author));
      });

      admin.get<{ Params: IdParams }>('/:id', async (request) => toAdminAuthor(await service.get(request.params.id)));

      admin.patch<{ Params: IdParams }>('/:id', async (request) =>
        toAdminAuthor(await service.patch(request.params.id, request.body)),
      );

      admin.post<{ Params: IdParams }>('/:id/activate', async (request) =>
        toAdminAuthor(await service.activate(request.params.id)),
      );

      admin.post<{ Params: IdParams }>('/:id/deactivate', async (request) =>
        toAdminAuthor(await service.deactivate(request.params.id)),
      );
    },
    { prefix: '/v1/admin/authors' },
  );

  app.get<{ Params: { slug: string } }>('/v1/authors/:slug', async (request) =>
    toPublicAuthor(await service.getPublicBySlug(request.params.slug)),
  );

  return app;
}
