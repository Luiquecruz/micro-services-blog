import path from 'node:path';
import { runner } from 'node-pg-migrate';
import { Pool } from 'pg';

const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
if (!databaseUrl) {
  console.error('TEST_DATABASE_URL is required to run the test suite.');
  process.exit(2);
}

const databaseName = new URL(databaseUrl).pathname.slice(1);
if (!databaseName.includes('test')) {
  console.error(`Refusing to reset "${databaseName}": the test database name must contain "test".`);
  process.exit(2);
}

const pool = new Pool({ connectionString: databaseUrl });
await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
await pool.end();

await runner({
  databaseUrl,
  dir: path.resolve(import.meta.dirname, '../migrations'),
  direction: 'up',
  migrationsTable: 'pgmigrations',
  log: () => {},
});
