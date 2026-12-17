import { createHash, timingSafeEqual } from 'node:crypto';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import { isUuid } from '../domain/author.ts';
import type { Author } from '../domain/author.ts';
import type { AuthorRepository } from '../repository/author-repository.ts';

export interface GrpcDependencies {
  repository: AuthorRepository;
  protoPath: string;
  authToken?: string | undefined;
  onError?: ((error: unknown) => void) | undefined;
}

type Handler = (request: any) => Promise<object>;

// The content-service shows article lists with one batch call; the cap keeps a
// single call from turning into an unbounded scan of the authors table.
const MAX_BATCH_SIZE = 100;

function sha256(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

function toProtoAuthor(author: Author): object {
  return {
    author_id: author.id,
    name: author.name,
    slug: author.slug,
    bio: author.bio ?? '',
    avatar_url: author.avatarUrl ?? '',
    is_active: author.status === 'active',
  };
}

function invalidArgument(details: string): grpc.ServiceError {
  return Object.assign(new Error(details), { code: grpc.status.INVALID_ARGUMENT, details, metadata: new grpc.Metadata() });
}

function notFound(): grpc.ServiceError {
  const details = 'Author not found.';
  return Object.assign(new Error(details), { code: grpc.status.NOT_FOUND, details, metadata: new grpc.Metadata() });
}

function requireAuthorId(value: unknown): string {
  if (typeof value !== 'string' || value === '') {
    throw invalidArgument('author_id is required.');
  }
  if (!isUuid(value)) {
    throw invalidArgument('author_id must be a valid UUID.');
  }
  return value;
}

export function createGrpcServer(dependencies: GrpcDependencies): grpc.Server {
  const { repository, authToken } = dependencies;
  const onError = dependencies.onError ?? ((error: unknown) => console.error('gRPC handler failed', error));
  const expectedToken = authToken === undefined ? undefined : sha256(`Bearer ${authToken}`);

  const definition = protoLoader.loadSync(dependencies.protoPath, {
    keepCase: true,
    longs: String,
    enums: String,
    defaults: true,
    oneofs: true,
  });
  const proto = grpc.loadPackageDefinition(definition) as any;

  function isAuthorized(metadata: grpc.Metadata): boolean {
    if (expectedToken === undefined) {
      return true;
    }
    const received = metadata.get('authorization')[0];
    return typeof received === 'string' && timingSafeEqual(sha256(received), expectedToken);
  }

  function unary(handler: Handler): grpc.handleUnaryCall<any, any> {
    return (call, callback) => {
      if (!isAuthorized(call.metadata)) {
        callback({ code: grpc.status.UNAUTHENTICATED, details: 'Missing or invalid service token.' });
        return;
      }
      handler(call.request).then(
        (response) => callback(null, response),
        (error: unknown) => {
          if (typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'number') {
            callback(error as grpc.ServiceError);
            return;
          }
          onError(error);
          callback({ code: grpc.status.INTERNAL, details: 'Internal error.' });
        },
      );
    };
  }

  const server = new grpc.Server();
  server.addService(proto.author.v1.AuthorService.service, {
    GetAuthorForPublication: unary(async (request) => {
      const author = await repository.findById(requireAuthorId(request.author_id));
      if (!author) {
        throw notFound();
      }
      return {
        author_id: author.id,
        name: author.name,
        slug: author.slug,
        eligible_for_publication: author.status === 'active',
      };
    }),

    GetPublicAuthor: unary(async (request) => {
      const author = await repository.findById(requireAuthorId(request.author_id));
      if (!author) {
        throw notFound();
      }
      return { author: toProtoAuthor(author) };
    }),

    BatchGetPublicAuthors: unary(async (request) => {
      const ids: unknown[] = Array.isArray(request.author_ids) ? request.author_ids : [];
      if (ids.length === 0 || ids.length > MAX_BATCH_SIZE) {
        throw invalidArgument(`author_ids must contain between 1 and ${MAX_BATCH_SIZE} ids.`);
      }
      const uniqueIds = [...new Set(ids.map(requireAuthorId))];
      const authors = await repository.findManyByIds(uniqueIds);
      return { authors: Object.fromEntries(authors.map((author) => [author.id, toProtoAuthor(author)])) };
    }),
  });
  return server;
}

export function startGrpcServer(
  dependencies: GrpcDependencies,
  address: string,
): Promise<{ server: grpc.Server; port: number }> {
  const server = createGrpcServer(dependencies);
  return new Promise((resolve, reject) => {
    server.bindAsync(address, grpc.ServerCredentials.createInsecure(), (error, port) => {
      if (error) {
        reject(error);
        return;
      }
      resolve({ server, port });
    });
  });
}
