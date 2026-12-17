import assert from 'node:assert/strict';
import { after, beforeEach, describe, it } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { SlugConflictError } from '../src/domain/errors.ts';
import { AuthorRepository } from '../src/repository/author-repository.ts';
import { createTestPool, resetAuthors } from './helpers.ts';

const pool = createTestPool();
const repository = new AuthorRepository(pool);

function input(name: string, slug: string) {
  return { name, slug, bio: null, avatarUrl: null };
}

beforeEach(() => resetAuthors(pool));
after(() => pool.end());

describe('AuthorRepository', () => {
  it('creates an active author and reads it back by id and slug', async () => {
    const created = await repository.create({ name: 'Ana', slug: 'ana', bio: 'Bio', avatarUrl: 'https://x.example/a.png' });
    assert.equal(created.status, 'active');
    assert.deepEqual(await repository.findById(created.id), created);
    assert.deepEqual(await repository.findBySlug('ana'), created);
    assert.equal(await repository.findById('11111111-1111-4111-8111-111111111199'), null);
  });

  it('throws SlugConflictError on a duplicate slug', async () => {
    await repository.create(input('Ana', 'ana'));
    await assert.rejects(repository.create(input('Other', 'ana')), SlugConflictError);
  });

  it('allows exactly one of two concurrent creates with the same slug', async () => {
    const results = await Promise.allSettled([repository.create(input('First', 'same')), repository.create(input('Second', 'same'))]);
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    const rejected = results.find((result) => result.status === 'rejected');
    assert.ok(rejected?.status === 'rejected' && rejected.reason instanceof SlugConflictError);
  });

  it('updates only provided fields, clears with null and bumps updated_at', async () => {
    const created = await repository.create({ name: 'Ana', slug: 'ana', bio: 'Bio', avatarUrl: 'https://x.example/a.png' });
    await sleep(5);
    const updated = await repository.update(created.id, { bio: null, name: 'Ana Maria' });
    assert.equal(updated?.bio, null);
    assert.equal(updated?.name, 'Ana Maria');
    assert.equal(updated?.avatarUrl, 'https://x.example/a.png');
    assert.ok(updated!.updatedAt > created.updatedAt);
  });

  it('keeps updated_at when the patch is empty or changes nothing', async () => {
    const created = await repository.create(input('Ana', 'ana'));
    await sleep(5);
    assert.deepEqual((await repository.update(created.id, {}))?.updatedAt, created.updatedAt);
    assert.deepEqual((await repository.update(created.id, { name: 'Ana', bio: null }))?.updatedAt, created.updatedAt);
  });

  it('returns null when updating a missing author and conflicts on a taken slug', async () => {
    assert.equal(await repository.update('11111111-1111-4111-8111-111111111199', { name: 'X' }), null);
    await repository.create(input('Ana', 'ana'));
    const other = await repository.create(input('Bruno', 'bruno'));
    await assert.rejects(repository.update(other.id, { slug: 'ana' }), SlugConflictError);
  });

  it('changes status idempotently without touching updated_at on repeats', async () => {
    const created = await repository.create(input('Ana', 'ana'));
    await sleep(5);
    const inactive = await repository.setStatus(created.id, 'inactive');
    assert.equal(inactive?.status, 'inactive');
    assert.ok(inactive!.updatedAt > created.updatedAt);
    await sleep(5);
    const again = await repository.setStatus(created.id, 'inactive');
    assert.deepEqual(again?.updatedAt, inactive?.updatedAt);
    assert.equal(await repository.setStatus('11111111-1111-4111-8111-111111111199', 'active'), null);
  });

  it('lists ordered by name then id, filtered by status, with total and paging', async () => {
    await repository.create(input('Carla', 'carla'));
    await repository.create(input('Ana', 'ana'));
    const bruno = await repository.create(input('Bruno', 'bruno'));
    await repository.setStatus(bruno.id, 'inactive');

    const all = await repository.list({ page: 1, pageSize: 20 });
    assert.deepEqual(all.items.map((author) => author.name), ['Ana', 'Bruno', 'Carla']);
    assert.equal(all.total, 3);

    const inactiveOnly = await repository.list({ status: 'inactive', page: 1, pageSize: 20 });
    assert.deepEqual(inactiveOnly.items.map((author) => author.name), ['Bruno']);

    const second = await repository.list({ page: 2, pageSize: 2 });
    assert.deepEqual(second.items.map((author) => author.name), ['Carla']);
    assert.equal(second.total, 3);

    const beyond = await repository.list({ page: 9, pageSize: 2 });
    assert.deepEqual([beyond.items.length, beyond.total], [0, 3]);
  });

  it('searches name and slug case-insensitively and treats % and _ literally', async () => {
    await repository.create(input('Ana Silva', 'ana-silva'));
    await repository.create(input('Bruno_100%', 'bruno'));
    assert.equal((await repository.list({ query: 'SILVA', page: 1, pageSize: 20 })).total, 1);
    assert.equal((await repository.list({ query: 'BRUNO', page: 1, pageSize: 20 })).total, 1);
    assert.equal((await repository.list({ query: '100%', page: 1, pageSize: 20 })).total, 1);
    assert.equal((await repository.list({ query: 'o_1', page: 1, pageSize: 20 })).total, 1);
    assert.equal((await repository.list({ query: '%', page: 1, pageSize: 20 })).total, 1);
    assert.equal((await repository.list({ query: 'a_a', page: 1, pageSize: 20 })).total, 0);
    assert.equal((await repository.list({ query: 'a%a', page: 1, pageSize: 20 })).total, 0);
  });

  it('finds many by ids ignoring missing ones', async () => {
    const ana = await repository.create(input('Ana', 'ana'));
    const found = await repository.findManyByIds([ana.id, '11111111-1111-4111-8111-111111111199']);
    assert.deepEqual(found.map((author) => author.id), [ana.id]);
    assert.deepEqual(await repository.findManyByIds([]), []);
  });
});
