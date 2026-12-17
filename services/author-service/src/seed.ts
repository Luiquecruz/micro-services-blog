import { Pool } from 'pg';

export class SeedError extends Error {}

interface SeedAuthor {
  id: string;
  name: string;
  slug: string;
  bio: string | null;
  avatarUrl: string | null;
  status: 'active' | 'inactive';
}

// Fake authors must never reach a real environment, and the fixed UUIDs let the
// content-service seed reference these authors without querying this database.
const SEED_ALLOWED_ENVIRONMENTS = new Set(['local', 'development']);

export const SEED_AUTHORS: readonly SeedAuthor[] = [
  {
    id: '11111111-1111-4111-8111-111111111101',
    name: 'Ana Silva',
    slug: 'ana-silva',
    bio: 'Editora de cultura, escreve sobre livros, cinema e os bastidores da produção cultural.',
    avatarUrl: 'https://example.org/avatars/ana-silva.png',
    status: 'active',
  },
  {
    id: '11111111-1111-4111-8111-111111111102',
    name: 'Bruno Costa',
    slug: 'bruno-costa',
    bio: null,
    avatarUrl: null,
    status: 'active',
  },
  {
    id: '11111111-1111-4111-8111-111111111103',
    name: 'Carla Mendes',
    slug: 'carla-mendes',
    bio: 'Repórter de tecnologia, acompanha startups e políticas de dados.',
    avatarUrl: 'https://example.org/avatars/carla-mendes.png',
    status: 'active',
  },
  {
    id: '11111111-1111-4111-8111-111111111104',
    name: 'Diego Ferreira',
    slug: 'diego-ferreira',
    bio: 'Colunista de esportes que deixou de publicar no blog.',
    avatarUrl: 'https://example.org/avatars/diego-ferreira.png',
    status: 'inactive',
  },
];

export async function runSeed(env: NodeJS.ProcessEnv, pool: Pool): Promise<{ inserted: number }> {
  if (env.SEED_ENABLED?.trim() !== 'true') {
    throw new SeedError('SEED_ENABLED must be exactly "true" to run the seed.');
  }
  if (!SEED_ALLOWED_ENVIRONMENTS.has(env.APP_ENV?.trim() ?? '')) {
    throw new SeedError('The seed only runs when APP_ENV is "local" or "development".');
  }

  let inserted = 0;
  for (const author of SEED_AUTHORS) {
    const result = await pool.query(
      `INSERT INTO authors (id, name, slug, bio, avatar_url, status)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT DO NOTHING`,
      [author.id, author.name, author.slug, author.bio, author.avatarUrl, author.status],
    );
    inserted += result.rowCount ?? 0;
  }
  return { inserted };
}

if (import.meta.main) {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl || databaseUrl === 'CHANGE_ME') {
    console.error('seed failed: DATABASE_URL is required.');
    process.exit(1);
  }

  const pool = new Pool({ connectionString: databaseUrl });
  try {
    const { inserted } = await runSeed(process.env, pool);
    console.log(inserted > 0 ? `seed inserted ${inserted} author(s)` : 'seed: authors already present');
  } catch (error) {
    console.error(`seed failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
