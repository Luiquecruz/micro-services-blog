import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { buildTestApp, resetAuthors } from '#tests/helpers.ts';

let context: Awaited<ReturnType<typeof buildTestApp>>;

before(async () => {
  context = await buildTestApp();
});
beforeEach(() => resetAuthors(context.pool));
after(async () => {
  await context.app.close();
  await context.pool.end();
});

async function get(slug: string) {
  const response = await context.app.inject({ method: 'GET', url: `/v1/authors/${slug}` });
  return { status: response.statusCode, type: String(response.headers['content-type']), body: JSON.parse(response.body) };
}

describe('GET /v1/authors/:slug', () => {
  it('returns only public fields for an active author, matching the slug case-insensitively', async () => {
    await context.service.create({ name: 'Ana Silva', slug: 'ana-silva', bio: 'Bio', avatar_url: 'https://x.example/a.png' });
    const response = await get('Ana-Silva');
    assert.equal(response.status, 200);
    assert.deepEqual(Object.keys(response.body).sort(), ['avatar_url', 'bio', 'id', 'name', 'slug']);
  });

  it('returns 404 for an inactive author, an unknown slug and a malformed slug', async () => {
    const created = await context.service.create({ name: 'Diego', slug: 'diego' });
    await context.service.deactivate(created.id);
    for (const slug of ['diego', 'nobody', 'Bad%20Slug']) {
      const response = await get(slug);
      assert.equal(response.status, 404, slug);
      assert.match(response.type, /^application\/problem\+json/);
    }
  });
});
