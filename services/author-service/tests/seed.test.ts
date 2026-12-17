import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { after, beforeEach, describe, it } from 'node:test';
import { SeedError, runSeed } from '../src/seed.ts';
import { createTestPool, resetAuthors } from './helpers.ts';

const pool = createTestPool();
const enabled = { SEED_ENABLED: 'true', APP_ENV: 'local' };

beforeEach(() => resetAuthors(pool));
after(() => pool.end());

describe('runSeed', () => {
  it('is blocked without SEED_ENABLED=true', async () => {
    await assert.rejects(runSeed({ APP_ENV: 'local' }, pool), SeedError);
    await assert.rejects(runSeed({ SEED_ENABLED: 'false', APP_ENV: 'local' }, pool), SeedError);
    assert.equal((await pool.query('SELECT count(*) FROM authors')).rows[0].count, '0');
  });

  it('is blocked outside local and development', async () => {
    for (const appEnv of ['production', 'staging', '']) {
      await assert.rejects(runSeed({ SEED_ENABLED: 'true', APP_ENV: appEnv }, pool), SeedError, appEnv);
    }
    assert.equal((await pool.query('SELECT count(*) FROM authors')).rows[0].count, '0');
  });

  it('creates the four deterministic authors from the spec', async () => {
    assert.deepEqual(await runSeed(enabled, pool), { inserted: 4 });
    const { rows } = await pool.query('SELECT id, name, slug, status, bio, avatar_url FROM authors ORDER BY id');
    assert.deepEqual(
      rows.map((row) => [row.id, row.name, row.slug, row.status]),
      [
        ['11111111-1111-4111-8111-111111111101', 'Ana Silva', 'ana-silva', 'active'],
        ['11111111-1111-4111-8111-111111111102', 'Bruno Costa', 'bruno-costa', 'active'],
        ['11111111-1111-4111-8111-111111111103', 'Carla Mendes', 'carla-mendes', 'active'],
        ['11111111-1111-4111-8111-111111111104', 'Diego Ferreira', 'diego-ferreira', 'inactive'],
      ],
    );
    assert.deepEqual([rows[1].bio, rows[1].avatar_url], [null, null]);
    for (const index of [0, 2, 3]) {
      assert.ok(rows[index].bio);
      assert.match(rows[index].avatar_url, /^https:\/\//);
    }
  });

  it('is idempotent and never overwrites edits made after the first run', async () => {
    await runSeed(enabled, pool);
    await pool.query("UPDATE authors SET name = 'Ana Edited', updated_at = now() WHERE slug = 'ana-silva'");
    const before = (await pool.query("SELECT updated_at FROM authors WHERE slug = 'bruno-costa'")).rows[0].updated_at;
    await sleep(5);
    assert.deepEqual(await runSeed(enabled, pool), { inserted: 0 });
    assert.equal((await pool.query('SELECT count(*) FROM authors')).rows[0].count, '4');
    assert.equal((await pool.query("SELECT name FROM authors WHERE slug = 'ana-silva'")).rows[0].name, 'Ana Edited');
    assert.deepEqual((await pool.query("SELECT updated_at FROM authors WHERE slug = 'bruno-costa'")).rows[0].updated_at, before);
  });
});
