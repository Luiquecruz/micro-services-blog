"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, Info, Save, Send } from "lucide-react";
import type { AdminArticle, Author } from "@/lib/types";
import { normalizeSlug } from "@/lib/validation";

interface ArticleFormProps {
  mode: "create" | "edit";
  activeAuthors: Author[];
  article?: AdminArticle;
}

export function ArticleForm({
  mode,
  activeAuthors,
  article,
}: ArticleFormProps) {
  const router = useRouter();
  const [title, setTitle] = useState(article?.title ?? "");
  const [slug, setSlug] = useState(article?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(mode === "edit");
  const [category, setCategory] = useState(article?.category ?? "Arquitetura");
  const [excerpt, setExcerpt] = useState(article?.excerpt ?? "");
  const [content, setContent] = useState(article?.content ?? "");
  const [authorId, setAuthorId] = useState<string>(article?.author_id ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const originalAuthor = article?.author ?? null;
  const isKeepingOriginalInactiveAuthor =
    Boolean(originalAuthor) &&
    originalAuthor?.status === "inactive" &&
    authorId === originalAuthor.id;

  const isDraftWithInactiveAuthor =
    (article?.status ?? "draft") === "draft" && isKeepingOriginalInactiveAuthor;
  const isPublishedWithInactiveAuthor =
    article?.status === "published" && isKeepingOriginalInactiveAuthor;

  const selectedAuthorIsActive = activeAuthors.some((a) => a.id === authorId);
  const canPublish =
    selectedAuthorIsActive || isPublishedWithInactiveAuthor;

  function handleTitleChange(value: string) {
    setTitle(value);
    if (mode === "create" && !slugTouched) {
      setSlug(normalizeSlug(value));
    }
  }

  async function submitArticle(targetStatus: "draft" | "published") {
    setSaving(true);
    setError(null);
    setFeedback(null);
    setFieldErrors({});

    const payload = {
      title: title.trim(),
      slug: normalizeSlug(slug || title),
      category: category.trim() || "Geral",
      excerpt: excerpt.trim(),
      content: content.trim(),
      author_id: authorId.trim() === "" ? null : authorId.trim(),
      status: targetStatus,
    };

    try {
      const url =
        mode === "create"
          ? "/api/admin/articles"
          : `/api/admin/articles/${article!.id}`;
      const method = mode === "create" ? "POST" : "PATCH";

      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const problem = (await response.json().catch(() => null)) as {
          detail?: string;
          errors?: Record<string, string[]>;
        } | null;
        setError(problem?.detail ?? "Não foi possível salvar o artigo.");
        setFieldErrors(problem?.errors ?? {});
        setSaving(false);
        return;
      }

      if (mode === "create") {
        router.push("/admin/articles");
        router.refresh();
        return;
      }

      const wasDraft = (article?.status ?? "draft") === "draft";
      setFeedback(
        wasDraft && targetStatus === "published"
          ? "Artigo publicado com sucesso."
          : "Alterações salvas com sucesso.",
      );
      setSaving(false);
      router.refresh();
    } catch {
      setError("Erro de conexão ao salvar o artigo.");
      setSaving(false);
    }
  }

  return (
    <div>
      <Link
        href="/admin/articles"
        className="inline-flex items-center gap-2 text-sm font-medium text-ink-secondary transition-colors hover:text-accent"
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        <span>Voltar para artigos</span>
      </Link>

      <div className="mt-6 flex flex-col justify-between gap-4 border-b border-border-subtle pb-6 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-[-0.025em] text-ink">
            {mode === "create" ? "Novo artigo" : article?.title}
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Apenas autores ativos são elegíveis para novas publicações.
          </p>
        </div>

        {article && (
          <span
            className={`inline-flex self-start rounded-full px-3 py-1 text-xs font-semibold ${
              article.status === "published"
                ? "bg-[#e8f3ee] text-[#1e5c45]"
                : "bg-subtle text-ink-secondary"
            }`}
          >
            {article.status === "published" ? "Publicado" : "Rascunho"}
          </span>
        )}
      </div>

      <div className="mt-7 max-w-3xl space-y-5">
        {isDraftWithInactiveAuthor && originalAuthor && (
          <div
            role="status"
            className="flex items-start gap-3 rounded-xl border border-[#7d4f0e]/35 bg-[#fbf3e4] px-4 py-3.5 text-sm text-ink"
          >
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-[#7d4f0e]"
              strokeWidth={2}
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">
                Autor atual inativo ({originalAuthor.name})
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">
                Este rascunho mantém a referência anterior, mas você precisa selecionar um autor ativo antes de publicar.
              </p>
            </div>
          </div>
        )}

        {isPublishedWithInactiveAuthor && originalAuthor && (
          <div
            role="status"
            className="flex items-start gap-3 rounded-xl border border-border-strong bg-subtle px-4 py-3.5 text-sm text-ink"
          >
            <Info
              className="mt-0.5 h-4 w-4 shrink-0 text-ink-secondary"
              strokeWidth={2}
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold">
                Autor histórico inativo ({originalAuthor.name})
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">
                Como este artigo já foi publicado, você pode salvar correções de texto mantendo o autor original ou escolher um novo autor ativo.
              </p>
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-accent/30 bg-accent-tint px-4 py-3 text-sm text-ink"
          >
            {error}
          </div>
        )}

        {feedback && (
          <div
            role="status"
            className="rounded-xl border border-[#1e5c45]/30 bg-[#e8f3ee] px-4 py-3 text-sm text-[#1e5c45]"
          >
            {feedback}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitArticle(article?.status === "published" ? "published" : "draft");
          }}
          className="space-y-6"
        >
          <div>
            <label htmlFor="article-title" className="block text-sm font-medium text-ink">
              Título
            </label>
            <input
              id="article-title"
              name="title"
              type="text"
              required
              minLength={3}
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              className="mt-1.5 block w-full rounded-lg border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-accent"
            />
            {fieldErrors.title && (
              <p className="mt-1.5 text-xs text-accent">{fieldErrors.title[0]}</p>
            )}
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="article-slug" className="block text-sm font-medium text-ink">
                Slug
              </label>
              <input
                id="article-slug"
                name="slug"
                type="text"
                required
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value);
                }}
                className="mt-1.5 block w-full rounded-lg border border-border-strong bg-surface px-3.5 py-2.5 font-mono text-sm text-ink focus:border-accent"
              />
              {fieldErrors.slug && (
                <p className="mt-1.5 text-xs text-accent">{fieldErrors.slug[0]}</p>
              )}
            </div>

            <div>
              <label htmlFor="article-category" className="block text-sm font-medium text-ink">
                Editoria
              </label>
              <input
                id="article-category"
                name="category"
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1.5 block w-full rounded-lg border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-accent"
              />
            </div>
          </div>

          <div>
            <label htmlFor="article-author" className="block text-sm font-medium text-ink">
              Autor responsável
            </label>
            <select
              id="article-author"
              name="author_id"
              value={authorId}
              aria-invalid={Boolean(fieldErrors.author_id)}
              aria-describedby={
                fieldErrors.author_id
                  ? "article-author-hint article-author-error"
                  : "article-author-hint"
              }
              onChange={(e) => setAuthorId(e.target.value)}
              className="mt-1.5 block w-full rounded-lg border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-accent"
            >
              <option value="">Sem autor (somente rascunho)</option>
              {originalAuthor && originalAuthor.status === "inactive" && (
                <option value={originalAuthor.id} disabled>
                  {originalAuthor.name} (Inativo — autor atual)
                </option>
              )}
              {activeAuthors.map((activeAuthor) => (
                <option key={activeAuthor.id} value={activeAuthor.id}>
                  {activeAuthor.name}
                </option>
              ))}
            </select>
            <p id="article-author-hint" className="mt-1.5 text-xs text-ink-muted">
              A lista oferece somente autores ativos. Rascunhos podem ser salvos sem autor ou com autor inativo herdado, mas exigem um autor ativo para publicação.
            </p>
            {fieldErrors.author_id && (
              <p id="article-author-error" className="mt-1.5 text-xs text-accent">
                {fieldErrors.author_id[0]}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="article-excerpt" className="block text-sm font-medium text-ink">
              Resumo
            </label>
            <textarea
              id="article-excerpt"
              name="excerpt"
              rows={2}
              required
              value={excerpt}
              onChange={(e) => setExcerpt(e.target.value)}
              className="mt-1.5 block w-full rounded-lg border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-accent"
            />
            {fieldErrors.excerpt && (
              <p className="mt-1.5 text-xs text-accent">{fieldErrors.excerpt[0]}</p>
            )}
          </div>

          <div>
            <label htmlFor="article-content" className="block text-sm font-medium text-ink">
              Conteúdo
            </label>
            <textarea
              id="article-content"
              name="content"
              rows={8}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="mt-1.5 block w-full rounded-lg border border-border-strong bg-surface px-3.5 py-2.5 text-sm leading-relaxed text-ink focus:border-accent"
            />
            {fieldErrors.content && (
              <p className="mt-1.5 text-xs text-accent">{fieldErrors.content[0]}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-border-subtle pt-5">
            {article?.status !== "published" && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void submitArticle("draft")}
                className="inline-flex items-center gap-2 rounded-lg border border-border-strong bg-surface px-4 py-2.5 text-sm font-semibold text-ink transition-colors hover:border-ink disabled:opacity-60"
              >
                <Save className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Salvar rascunho</span>
              </button>
            )}

            <button
              type="button"
              disabled={saving || !canPublish}
              onClick={() => void submitArticle("published")}
              className="inline-flex items-center gap-2 rounded-lg bg-ink px-5 py-2.5 text-sm font-semibold text-paper transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>
                {article?.status === "published"
                  ? "Salvar alterações"
                  : "Publicar"}
              </span>
            </button>

            {!canPublish && (
              <span className="text-xs font-medium text-[#7d4f0e]">
                Selecione um autor ativo para habilitar a publicação.
              </span>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
