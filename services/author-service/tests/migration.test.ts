import assert from 'node:assert/strict';
import { after, beforeEach, describe, it } from 'node:test';
import { createTestPool, resetAuthors } from '#tests/helpers.ts';

const pool = createTestPool();

async function insert(id: string, slug: string, status = 'active'): Promise<void> {
  await pool.query('INSERT INTO authors (id, name, slug, status) VALUES ($1, $2, $3, $4)', [id, 'Name', slug, status]);
}

beforeEach(() => resetAuthors(pool));
after(() => pool.end());

describe('authors table', () => {
  it('enforces unique slug', async () => {
    await insert('11111111-1111-4111-8111-111111111101', 'ana-silva');
    await assert.rejects(insert('11111111-1111-4111-8111-111111111102', 'ana-silva'), { code: '23505' });
  });

  it('rejects slugs with uppercase letters, which keeps uniqueness case-insensitive', async () => {
    await assert.rejects(insert('11111111-1111-4111-8111-111111111101', 'Ana-Silva'), { code: '23514' });
  });

  it('rejects malformed slugs', async () => {
    for (const slug of ['a', '-ana', 'ana-', 'ana--silva', 'ana silva']) {
      await assert.rejects(insert('11111111-1111-4111-8111-111111111101', slug), { code: '23514' });
    }
  });

  it('rejects an unknown status', async () => {
    await assert.rejects(insert('11111111-1111-4111-8111-111111111101', 'ana-silva', 'banned'), { code: '23514' });
  });

  it('rejects non-https avatar urls', async () => {
    await assert.rejects(
      pool.query("INSERT INTO authors (id, name, slug, avatar_url) VALUES ('11111111-1111-4111-8111-111111111101', 'Ana', 'ana', 'http://x.example/a.png')"),
      { code: '23514' },
    );
  });
});
