import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseCreateInput, parsePatchInput, toAdminAuthor, toPublicAuthor } from '../src/domain/author.ts';
import type { Author } from '../src/domain/author.ts';
import { DomainValidationError } from '../src/domain/errors.ts';

const valid = { name: 'Ana Silva', slug: 'ana-silva' };

function fieldsOf(action: () => unknown): Record<string, string[]> {
  try {
    action();
  } catch (error) {
    if (error instanceof DomainValidationError) {
      return error.fields;
    }
    throw error;
  }
  assert.fail('expected a DomainValidationError');
}

describe('parseCreateInput', () => {
  it('trims the name and accepts the 2 and 120 character limits', () => {
    assert.equal(parseCreateInput({ ...valid, name: '  Ana  ' }).name, 'Ana');
    assert.equal(parseCreateInput({ ...valid, name: 'ab' }).name, 'ab');
    assert.equal(parseCreateInput({ ...valid, name: 'a'.repeat(120) }).name.length, 120);
    assert.ok('name' in fieldsOf(() => parseCreateInput({ ...valid, name: 'a' })));
    assert.ok('name' in fieldsOf(() => parseCreateInput({ ...valid, name: 'a'.repeat(121) })));
  });

  it('normalizes the slug to trimmed lowercase', () => {
    assert.equal(parseCreateInput({ ...valid, slug: '  Ana-Silva ' }).slug, 'ana-silva');
  });

  it('rejects malformed slugs', () => {
    for (const slug of ['a', '-ana', 'ana-', 'ana--silva', 'ana silva', 'ana_silva', 'ánà', 'a'.repeat(121)]) {
      assert.ok('slug' in fieldsOf(() => parseCreateInput({ ...valid, slug })), slug);
    }
  });

  it('requires name and slug', () => {
    assert.deepEqual(Object.keys(fieldsOf(() => parseCreateInput({}))).sort(), ['name', 'slug']);
  });

  it('turns blank bio and avatar_url into null and defaults absent ones to null', () => {
    assert.deepEqual(
      { bio: parseCreateInput({ ...valid, bio: '   ', avatar_url: '' }).bio, avatarUrl: parseCreateInput({ ...valid, bio: '   ', avatar_url: '' }).avatarUrl },
      { bio: null, avatarUrl: null },
    );
    assert.equal(parseCreateInput(valid).bio, null);
    assert.equal(parseCreateInput(valid).avatarUrl, null);
  });

  it('enforces bio and avatar_url limits and https only', () => {
    assert.equal(parseCreateInput({ ...valid, bio: 'b'.repeat(1000) }).bio?.length, 1000);
    assert.ok('bio' in fieldsOf(() => parseCreateInput({ ...valid, bio: 'b'.repeat(1001) })));
    for (const avatar_url of ['http://x.example/a.png', 'javascript:alert(1)', 'https://', 'not a url', `https://x.example/${'a'.repeat(490)}`]) {
      assert.ok('avatar_url' in fieldsOf(() => parseCreateInput({ ...valid, avatar_url })), avatar_url);
    }
    assert.equal(parseCreateInput({ ...valid, avatar_url: 'https://x.example/a.png' }).avatarUrl, 'https://x.example/a.png');
  });

  it('rejects unknown keys, including status and id, and non-object bodies', () => {
    assert.ok('status' in fieldsOf(() => parseCreateInput({ ...valid, status: 'inactive' })));
    assert.ok('id' in fieldsOf(() => parseCreateInput({ ...valid, id: '1' })));
    for (const body of [null, [], 'text', 3]) {
      assert.ok('body' in fieldsOf(() => parseCreateInput(body)));
    }
  });
});

describe('parsePatchInput', () => {
  it('accepts an empty patch and keeps omitted keys undefined', () => {
    assert.deepEqual(parsePatchInput({}), {});
  });

  it('keeps null for bio and avatar_url, meaning clear the field', () => {
    assert.deepEqual(parsePatchInput({ bio: null, avatar_url: null }), { bio: null, avatarUrl: null });
  });

  it('rejects id, status and unknown keys', () => {
    for (const key of ['id', 'status', 'created_at', 'anything']) {
      assert.ok(key in fieldsOf(() => parsePatchInput({ [key]: 'x' })), key);
    }
  });

  it('does not accept null for name and slug', () => {
    assert.deepEqual(Object.keys(fieldsOf(() => parsePatchInput({ name: null, slug: null }))).sort(), ['name', 'slug']);
  });

  it('validates and normalizes provided fields', () => {
    assert.deepEqual(parsePatchInput({ slug: ' New-Slug ', name: ' New ' }), { slug: 'new-slug', name: 'New' });
    assert.ok('slug' in fieldsOf(() => parsePatchInput({ slug: 'Bad Slug' })));
  });
});

describe('serialization', () => {
  const author: Author = {
    id: '11111111-1111-4111-8111-111111111101',
    name: 'Ana Silva',
    slug: 'ana-silva',
    bio: null,
    avatarUrl: 'https://x.example/a.png',
    status: 'inactive',
    createdAt: new Date('2026-12-16T10:00:00.000Z'),
    updatedAt: new Date('2026-12-16T11:00:00.000Z'),
  };

  it('exposes the admin shape with snake_case keys and ISO UTC timestamps', () => {
    assert.deepEqual(toAdminAuthor(author), {
      id: author.id,
      name: 'Ana Silva',
      slug: 'ana-silva',
      bio: null,
      avatar_url: 'https://x.example/a.png',
      status: 'inactive',
      created_at: '2026-12-16T10:00:00.000Z',
      updated_at: '2026-12-16T11:00:00.000Z',
    });
  });

  it('exposes only public fields', () => {
    assert.deepEqual(Object.keys(toPublicAuthor(author)).sort(), ['avatar_url', 'bio', 'id', 'name', 'slug']);
  });
});
