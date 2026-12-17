import { Pool } from 'pg';
import { ConfigError, loadConfig } from './config.ts';
import { buildApp } from './http/app.ts';
import { createTokenVerifier } from './http/jwt.ts';
import { startGrpcServer } from './grpc/server.ts';
import { AuthorRepository } from './repository/author-repository.ts';
import { AuthorService } from './service/author-service.ts';

async function main(): Promise<void> {
  const config = loadConfig(process.env);
  const pool = new Pool({ connectionString: config.databaseUrl });
  const repository = new AuthorRepository(pool);

  const app = buildApp({
    service: new AuthorService(repository),
    verifyToken: await createTokenVerifier(config.jwt),
    logger: true,
  });
  await app.listen({ port: config.httpPort, host: '0.0.0.0' });

  const grpcServer = await startGrpcServer(
    {
      repository,
      protoPath: config.protoPath,
      authToken: config.grpcAuthToken,
      onError: (error) => app.log.error({ err: error }, 'gRPC handler failed'),
    },
    config.grpcAddress,
  );
  app.log.info(`gRPC listening on port ${grpcServer.port}`);

  const shutdown = async (): Promise<void> => {
    await app.close();
    await new Promise<void>((resolve) => grpcServer.server.tryShutdown(() => resolve()));
    await pool.end();
  };
  process.once('SIGTERM', () => void shutdown());
  process.once('SIGINT', () => void shutdown());
}

try {
  await main();
} catch (error) {
  console.error(error instanceof ConfigError ? `configuration error: ${error.message}` : error);
  process.exit(1);
}
