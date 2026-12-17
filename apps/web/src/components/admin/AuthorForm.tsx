"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Save } from "lucide-react";
import type { AdminAuthorItem } from "@/lib/types";
import { normalizeSlug } from "@/lib/validation";

interface AuthorFormProps {
  mode: "create" | "edit";
  author?: AdminAuthorItem;
}

export function AuthorForm({ mode, author }: AuthorFormProps) {
  const router = useRouter();
  const [name, setName] = useState(author?.name ?? "");
  const [slug, setSlug] = useState(author?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(mode === "edit");
  const [bio, setBio] = useState(author?.bio ?? "");
  const [avatarUrl, setAvatarUrl] = useState(author?.avatar_url ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  function handleNameChange(value: string) {
    setName(value);
    if (mode === "create" && !slugTouched) {
      setSlug(normalizeSlug(value));
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setFieldErrors({});

    const payload = {
      name: name.trim(),
      slug: normalizeSlug(slug),
      bio: bio.trim() === "" ? null : bio.trim(),
      avatar_url: avatarUrl.trim() === "" ? null : avatarUrl.trim(),
    };

    try {
      const url =
        mode === "create"
          ? "/api/admin/authors"
          : `/api/admin/authors/${author!.id}`;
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
        setError(problem?.detail ?? "Não foi possível salvar o autor.");
        setFieldErrors(problem?.errors ?? {});
        setSaving(false);
        return;
      }

      router.push("/admin/authors");
      router.refresh();
    } catch {
      setError("Erro de rede ao salvar o autor. Tente novamente.");
      setSaving(false);
    }
  }

  return (
    <div>
      <Link
        href="/admin/authors"
        className="inline-flex items-center gap-2 text-sm font-medium text-ink-secondary transition-colors hover:text-accent"
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        <span>Voltar para autores</span>
      </Link>

      <div className="mt-6 flex flex-col justify-between gap-4 border-b border-border-subtle pb-6 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-[-0.025em] text-ink">
            {mode === "create" ? "Novo autor" : `Editar ${author?.name}`}
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            {mode === "create"
              ? "Autores criados iniciam automaticamente com status ativo."
              : "Atualize nome público, slug, biografia ou URL do avatar."}
          </p>
        </div>

        {mode === "edit" && author && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`rounded-full px-2.5 py-1 font-semibold ${
                author.status === "active"
                  ? "bg-[#e8f3ee] text-[#1e5c45]"
                  : "bg-subtle text-ink-secondary"
              }`}
            >
              {author.status === "active" ? "Ativo" : "Inativo"}
            </span>
            <span className="font-mono text-ink-muted">{author.id}</span>
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="mt-8 max-w-2xl space-y-6">
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-accent/30 bg-accent-tint px-4 py-3 text-sm text-ink"
          >
            {error}
          </div>
        )}

        <div>
          <label htmlFor="author-name" className="block text-sm font-medium text-ink">
            Nome público
          </label>
          <input
            id="author-name"
            name="name"
            type="text"
            required
            minLength={2}
            maxLength={120}
            value={name}
            aria-invalid={Boolean(fieldErrors.name)}
            aria-describedby={fieldErrors.name ? "author-name-error" : undefined}
            onChange={(e) => handleNameChange(e.target.value)}
            placeholder="Ex.: Elena Ramos"
            className="mt-1.5 block w-full rounded-lg border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-accent"
          />
          {fieldErrors.name && (
            <p id="author-name-error" className="mt-1.5 text-xs text-accent">
              {fieldErrors.name[0]}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="author-slug" className="block text-sm font-medium text-ink">
            Slug público
          </label>
          <input
            id="author-slug"
            name="slug"
            type="text"
            required
            value={slug}
            aria-invalid={Boolean(fieldErrors.slug)}
            aria-describedby={
              fieldErrors.slug
                ? "author-slug-hint author-slug-error"
                : "author-slug-hint"
            }
            onChange={(e) => {
              setSlugTouched(true);
              setSlug(e.target.value);
            }}
            placeholder="elena-ramos"
            className="mt-1.5 block w-full rounded-lg border border-border-strong bg-surface px-3.5 py-2.5 font-mono text-sm text-ink focus:border-accent"
          />
          <p id="author-slug-hint" className="mt-1.5 text-xs text-ink-muted">
            Normalizado automaticamente para minúsculas e hifens. Alterar o slug muda a URL pública `/authors/{slug}`.
          </p>
          {fieldErrors.slug && (
            <p id="author-slug-error" className="mt-1.5 text-xs text-accent">
              {fieldErrors.slug[0]}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="author-bio" className="block text-sm font-medium text-ink">
            Biografia pública (opcional)
          </label>
          <textarea
            id="author-bio"
            name="bio"
            rows={4}
            maxLength={1000}
            value={bio}
            aria-invalid={Boolean(fieldErrors.bio)}
            aria-describedby={
              fieldErrors.bio
                ? "author-bio-hint author-bio-error"
                : "author-bio-hint"
            }
            onChange={(e) => setBio(e.target.value)}
            placeholder="Breve apresentação editorial em texto puro..."
            className="mt-1.5 block w-full rounded-lg border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-accent"
          />
          <p id="author-bio-hint" className="mt-1.5 text-xs text-ink-muted">
            Deixe em branco para salvar como nulo. Máximo de 1000 caracteres.
          </p>
          {fieldErrors.bio && (
            <p id="author-bio-error" className="mt-1.5 text-xs text-accent">
              {fieldErrors.bio[0]}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="author-avatar" className="block text-sm font-medium text-ink">
            URL do avatar (opcional)
          </label>
          <input
            id="author-avatar"
            name="avatar_url"
            type="url"
            maxLength={500}
            value={avatarUrl}
            aria-invalid={Boolean(fieldErrors.avatar_url)}
            aria-describedby={
              fieldErrors.avatar_url
                ? "author-avatar-hint author-avatar-error"
                : "author-avatar-hint"
            }
            onChange={(e) => setAvatarUrl(e.target.value)}
            placeholder="https://cdn.example.com/authors/elena-ramos.jpg"
            className="mt-1.5 block w-full rounded-lg border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-accent"
          />
          <p id="author-avatar-hint" className="mt-1.5 text-xs text-ink-muted">
            Apenas endereços https:// são aceitos. Deixe em branco para limpar.
          </p>
          {fieldErrors.avatar_url && (
            <p id="author-avatar-error" className="mt-1.5 text-xs text-accent">
              {fieldErrors.avatar_url[0]}
            </p>
          )}
        </div>

        <div className="flex items-center gap-3 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="touch-target inline-flex items-center gap-2 rounded-lg bg-ink px-5 py-2.5 text-sm font-semibold text-paper transition-colors hover:bg-accent disabled:opacity-60"
          >
            <Save className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>
              {saving
                ? "Salvando..."
                : mode === "create"
                  ? "Cadastrar autor"
                  : "Salvar alterações"}
            </span>
          </button>

          <Link
            href="/admin/authors"
            className="rounded-lg border border-border-strong bg-surface px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-subtle"
          >
            Cancelar
          </Link>
        </div>
      </form>
    </div>
  );
}
