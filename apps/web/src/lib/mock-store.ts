import crypto from "node:crypto";
import { INITIAL_ARTICLES, INITIAL_AUTHORS } from "@/lib/fixtures";
import type {
  AdminArticle,
  AdminAuthorItem,
  Article,
  ArticleStatus,
  Author,
  AuthorStatus,
  PaginatedResponse,
  PublicArticle,
  PublicAuthor,
} from "@/lib/types";
import { normalizeSlug } from "@/lib/validation";

interface MockStoreState {
  authors: Author[];
  articles: Article[];
}

declare global {
  var __mockBlogStore: MockStoreState | undefined;
}

function cloneInitialState(): MockStoreState {
  return {
    authors: INITIAL_AUTHORS.map((author) => ({ ...author })),
    articles: INITIAL_ARTICLES.map((article) => ({ ...article })),
  };
}

function getStore(): MockStoreState {
  if (!globalThis.__mockBlogStore) {
    globalThis.__mockBlogStore = cloneInitialState();
  }
  return globalThis.__mockBlogStore;
}

function toPublicAuthor(author: Author): PublicAuthor {
  return {
    author_id: author.id,
    name: author.name,
    slug: author.slug,
    bio: author.bio,
    avatar_url: author.avatar_url,
    is_active: author.status === "active",
  };
}

// TODO: Substituir leitura local por chamadas server-side ao content-service + author-service (gRPC BatchGetPublicAuthors).
export function listPublicArticles(): PublicArticle[] {
  const store = getStore();
  const authorsById = new Map(store.authors.map((a) => [a.id, a]));

  return store.articles
    .filter((article) => article.status === "published")
    .sort((a, b) => {
      const dateA = a.published_at ?? a.created_at;
      const dateB = b.published_at ?? b.created_at;
      return dateB.localeCompare(dateA);
    })
    .map((article) => {
      const author = article.author_id
        ? (authorsById.get(article.author_id) ?? null)
        : null;
      return {
        ...article,
        author: author ? toPublicAuthor(author) : null,
      };
    });
}

export function getPublicArticleBySlug(slug: string): PublicArticle | null {
  const store = getStore();
  const article = store.articles.find(
    (item) => item.slug === slug && item.status === "published",
  );
  if (!article) return null;

  const author = article.author_id
    ? (store.authors.find((item) => item.id === article.author_id) ?? null)
    : null;

  return {
    ...article,
    author: author ? toPublicAuthor(author) : null,
  };
}

export function listActivePublicAuthors(): PublicAuthor[] {
  const store = getStore();
  return store.authors
    .filter((author) => author.status === "active")
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
    .map(toPublicAuthor);
}

// TODO: Substituir por GET /v1/authors/{slug} no author-service.
export function getActivePublicAuthorBySlug(slug: string): {
  author: PublicAuthor;
  articles: PublicArticle[];
} | null {
  const store = getStore();
  const author = store.authors.find(
    (item) =>
      item.slug.toLowerCase() === slug.toLowerCase() &&
      item.status === "active",
  );
  if (!author) return null;

  const publicAuthor = toPublicAuthor(author);
  const articles = store.articles
    .filter(
      (article) =>
        article.status === "published" && article.author_id === author.id,
    )
    .sort((a, b) =>
      (b.published_at ?? b.created_at).localeCompare(
        a.published_at ?? a.created_at,
      ),
    )
    .map((article) => ({
      ...article,
      author: publicAuthor,
    }));

  return { author: publicAuthor, articles };
}

// TODO: Substituir por GET /v1/admin/authors + agregação no BFF.
export function listAdminAuthors(params: {
  query?: string;
  status?: AuthorStatus | "";
  page?: number;
  pageSize?: number;
}): PaginatedResponse<AdminAuthorItem> {
  const store = getStore();
  const query = (params.query ?? "").trim().toLowerCase();
  const status = params.status ?? "";
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20));

  const articleCounts = new Map<string, number>();
  for (const article of store.articles) {
    if (article.author_id) {
      articleCounts.set(
        article.author_id,
        (articleCounts.get(article.author_id) ?? 0) + 1,
      );
    }
  }

  const filtered = store.authors
    .filter((author) => {
      if (status && author.status !== status) return false;
      if (query) {
        const matchesName = author.name.toLowerCase().includes(query);
        const matchesSlug = author.slug.toLowerCase().includes(query);
        if (!matchesName && !matchesSlug) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const byName = a.name.localeCompare(b.name, "pt-BR");
      return byName !== 0 ? byName : a.id.localeCompare(b.id);
    });

  const total = filtered.length;
  const start = (page - 1) * pageSize;
  const items: AdminAuthorItem[] = filtered
    .slice(start, start + pageSize)
    .map((author) => ({
      ...author,
      articles_count: articleCounts.get(author.id) ?? 0,
    }));

  return {
    items,
    page,
    page_size: pageSize,
    total,
  };
}

export function getAdminAuthorById(id: string): AdminAuthorItem | null {
  const store = getStore();
  const author = store.authors.find((item) => item.id === id);
  if (!author) return null;
  const articlesCount = store.articles.filter(
    (article) => article.author_id === author.id,
  ).length;
  return {
    ...author,
    articles_count: articlesCount,
  };
}

export function createAdminAuthor(input: {
  name: string;
  slug: string;
  bio: string | null;
  avatar_url: string | null;
}): { ok: true; author: Author } | { ok: false; conflict: "slug" } {
  const store = getStore();
  const duplicate = store.authors.some(
    (item) => item.slug.toLowerCase() === input.slug.toLowerCase(),
  );
  if (duplicate) {
    return { ok: false, conflict: "slug" };
  }

  const now = new Date().toISOString();
  const author: Author = {
    id: crypto.randomUUID(),
    name: input.name,
    slug: input.slug.toLowerCase(),
    bio: input.bio,
    avatar_url: input.avatar_url,
    status: "active",
    created_at: now,
    updated_at: now,
  };

  store.authors.push(author);
  return { ok: true, author };
}

export function updateAdminAuthor(
  id: string,
  patch: {
    name?: string;
    slug?: string;
    bio?: string | null;
    avatar_url?: string | null;
  },
):
  | { ok: true; author: Author }
  | { ok: false; error: "not_found" | "slug_conflict" } {
  const store = getStore();
  const index = store.authors.findIndex((item) => item.id === id);
  if (index === -1) {
    return { ok: false, error: "not_found" };
  }

  const current = store.authors[index];
  if (patch.slug !== undefined) {
    const duplicate = store.authors.some(
      (item) =>
        item.id !== id &&
        item.slug.toLowerCase() === patch.slug!.toLowerCase(),
    );
    if (duplicate) {
      return { ok: false, error: "slug_conflict" };
    }
  }

  const updated: Author = {
    ...current,
    name: patch.name !== undefined ? patch.name : current.name,
    slug: patch.slug !== undefined ? patch.slug.toLowerCase() : current.slug,
    bio: patch.bio !== undefined ? patch.bio : current.bio,
    avatar_url:
      patch.avatar_url !== undefined ? patch.avatar_url : current.avatar_url,
    updated_at: new Date().toISOString(),
  };

  store.authors[index] = updated;
  return { ok: true, author: updated };
}

export function setAdminAuthorStatus(
  id: string,
  status: AuthorStatus,
): Author | null {
  const store = getStore();
  const index = store.authors.findIndex((item) => item.id === id);
  if (index === -1) return null;

  const current = store.authors[index];
  if (current.status === status) {
    return current;
  }

  const updated: Author = {
    ...current,
    status,
    updated_at: new Date().toISOString(),
  };
  store.authors[index] = updated;
  return updated;
}

export function listAdminArticles(): AdminArticle[] {
  const store = getStore();
  const authorsById = new Map(store.authors.map((a) => [a.id, a]));
  return store.articles
    .slice()
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .map((article) => ({
      ...article,
      author: article.author_id
        ? (authorsById.get(article.author_id) ?? null)
        : null,
    }));
}

export function getAdminArticleById(id: string): AdminArticle | null {
  const store = getStore();
  const article = store.articles.find((item) => item.id === id);
  if (!article) return null;
  const author = article.author_id
    ? (store.authors.find((item) => item.id === article.author_id) ?? null)
    : null;
  return { ...article, author };
}

export function createAdminArticle(input: {
  title: string;
  slug?: string;
  excerpt: string;
  content: string;
  category: string;
  author_id: string | null;
  status: ArticleStatus;
}):
  | { ok: true; article: AdminArticle }
  | {
      ok: false;
      code:
        | "slug_conflict"
        | "author_required"
        | "author_not_found"
        | "author_inactive";
      detail: string;
    } {
  const store = getStore();
  const slug = normalizeSlug(input.slug?.trim() || input.title);
  if (!slug || store.articles.some((a) => a.slug === slug)) {
    return {
      ok: false,
      code: "slug_conflict",
      detail: "Já existe um artigo usando este slug.",
    };
  }

  const author = input.author_id
    ? (store.authors.find((a) => a.id === input.author_id) ?? null)
    : null;

  if (input.author_id && !author) {
    return {
      ok: false,
      code: "author_not_found",
      detail: "O autor selecionado não foi encontrado.",
    };
  }

  if (input.status === "published") {
    if (!author) {
      return {
        ok: false,
        code: "author_required",
        detail: "Selecione um autor ativo para publicar o artigo.",
      };
    }
    if (author.status !== "active") {
      return {
        ok: false,
        code: "author_inactive",
        detail: "Não é possível publicar usando um autor inativo.",
      };
    }
  } else if (author && author.status !== "active") {
    return {
      ok: false,
      code: "author_inactive",
      detail: "Não é possível vincular um autor inativo a um novo artigo.",
    };
  }

  const now = new Date().toISOString();
  const wordCount = input.content.trim().split(/\s+/).filter(Boolean).length;
  const article: Article = {
    id: crypto.randomUUID(),
    title: input.title.trim(),
    slug,
    excerpt: input.excerpt.trim(),
    content: input.content.trim(),
    category: input.category.trim() || "Geral",
    reading_time_minutes: Math.max(1, Math.ceil(wordCount / 180)),
    author_id: input.author_id,
    status: input.status,
    published_at: input.status === "published" ? now : null,
    created_at: now,
    updated_at: now,
  };

  store.articles.push(article);
  return {
    ok: true,
    article: { ...article, author },
  };
}

export function updateAdminArticle(
  id: string,
  patch: {
    title?: string;
    slug?: string;
    excerpt?: string;
    content?: string;
    category?: string;
    author_id?: string | null;
    status?: ArticleStatus;
  },
):
  | { ok: true; article: AdminArticle }
  | {
      ok: false;
      code:
        | "not_found"
        | "slug_conflict"
        | "author_required"
        | "author_not_found"
        | "author_inactive";
      detail: string;
    } {
  const store = getStore();
  const index = store.articles.findIndex((item) => item.id === id);
  if (index === -1) {
    return {
      ok: false,
      code: "not_found",
      detail: "Artigo não encontrado.",
    };
  }

  const current = store.articles[index];
  const nextSlug =
    patch.slug !== undefined ? normalizeSlug(patch.slug) : current.slug;
  if (
    !nextSlug ||
    store.articles.some((a) => a.id !== id && a.slug === nextSlug)
  ) {
    return {
      ok: false,
      code: "slug_conflict",
      detail: "Já existe outro artigo usando este slug.",
    };
  }

  const nextAuthorId =
    patch.author_id !== undefined ? patch.author_id : current.author_id;
  const nextStatus = patch.status !== undefined ? patch.status : current.status;
  const authorChanged = nextAuthorId !== current.author_id;

  const nextAuthor = nextAuthorId
    ? (store.authors.find((a) => a.id === nextAuthorId) ?? null)
    : null;

  if (nextAuthorId && !nextAuthor) {
    return {
      ok: false,
      code: "author_not_found",
      detail: "O autor selecionado não foi encontrado.",
    };
  }

  if (nextStatus === "published") {
    if (!nextAuthor) {
      return {
        ok: false,
        code: "author_required",
        detail: "Selecione um autor ativo antes de publicar este artigo.",
      };
    }

    // Regra do spec:
    // - Rascunho com autor inativo NÃO pode ser publicado sem trocar para um autor ativo.
    // - Artigo já publicado pode preservar seu autor inativo original em edições,
    //   desde que o editor não troque para outro autor inativo.
    const isPublishingDraft = current.status === "draft";
    if (nextAuthor.status !== "active" && (isPublishingDraft || authorChanged)) {
      return {
        ok: false,
        code: "author_inactive",
        detail:
          "Autores inativos não são elegíveis para publicação. Escolha um autor ativo.",
      };
    }
  } else if (authorChanged && nextAuthor && nextAuthor.status !== "active") {
    return {
      ok: false,
      code: "author_inactive",
      detail: "Não é possível atribuir um autor inativo ao artigo.",
    };
  }

  const nextContent =
    patch.content !== undefined ? patch.content.trim() : current.content;
  const wordCount = nextContent.split(/\s+/).filter(Boolean).length;
  const now = new Date().toISOString();

  const updated: Article = {
    ...current,
    title: patch.title !== undefined ? patch.title.trim() : current.title,
    slug: nextSlug,
    excerpt:
      patch.excerpt !== undefined ? patch.excerpt.trim() : current.excerpt,
    content: nextContent,
    category:
      patch.category !== undefined
        ? patch.category.trim() || "Geral"
        : current.category,
    reading_time_minutes: Math.max(1, Math.ceil(wordCount / 180)),
    author_id: nextAuthorId,
    status: nextStatus,
    published_at:
      nextStatus === "published" ? (current.published_at ?? now) : null,
    updated_at: now,
  };

  store.articles[index] = updated;
  return {
    ok: true,
    article: { ...updated, author: nextAuthor },
  };
}
