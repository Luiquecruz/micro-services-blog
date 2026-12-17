import Link from "next/link";
import { ArrowRight, Clock } from "lucide-react";
import { AuthorAvatar } from "@/components/AuthorAvatar";
import { AuthorByline } from "@/components/AuthorByline";
import { formatDatePtBr } from "@/lib/format";
import {
  listActivePublicAuthors,
  listPublicArticles,
} from "@/lib/mock-store";

export const dynamic = "force-dynamic";

export default function BlogHomePage() {
  const articles = listPublicArticles();
  const activeAuthors = listActivePublicAuthors();
  const [featured, ...restArticles] = articles;

  return (
    <div className="mx-auto max-w-5xl px-5 py-12 sm:px-8 sm:py-16">
      <section aria-labelledby="edicao-titulo" className="border-b border-border-subtle pb-12">
        <div className="max-w-3xl">
          <h1
            id="edicao-titulo"
            className="font-serif text-4xl font-semibold leading-[1.12] tracking-[-0.03em] text-ink text-balance sm:text-5xl"
          >
            Ensaios sobre arquitetura distribuída, contratos de serviço e design editorial.
          </h1>
          <p className="mt-5 max-w-[65ch] text-base leading-relaxed text-ink-secondary sm:text-lg">
            Notas técnicas publicadas pelo time de engenharia e colaboradores convidados. Cada perfil autoral é gerenciado de forma independente das contas de acesso ao sistema.
          </p>
        </div>

        {featured ? (
          <article className="mt-10 rounded-2xl border border-border-subtle bg-surface p-6 sm:p-10">
            <div className="grid gap-8 lg:grid-cols-[1.4fr_0.9fr] lg:items-end">
              <div>
                <h2 className="font-serif text-2xl font-semibold leading-snug tracking-[-0.02em] text-ink text-balance sm:text-3xl">
                  <Link
                    href={`/articles/${featured.slug}`}
                    className="transition-colors hover:text-accent"
                  >
                    {featured.title}
                  </Link>
                </h2>
                <p className="mt-4 max-w-[65ch] text-base leading-relaxed text-ink-secondary">
                  {featured.excerpt}
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-4 text-xs text-ink-secondary">
                  <span className="rounded-full bg-subtle px-3 py-1 font-medium text-ink">
                    {featured.category}
                  </span>
                  <time dateTime={featured.published_at ?? undefined}>
                    {formatDatePtBr(featured.published_at)}
                  </time>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {featured.reading_time_minutes} min de leitura
                  </span>
                </div>
              </div>

              <div className="flex flex-col justify-between gap-6 border-t border-border-subtle pt-6 lg:border-t-0 lg:border-l lg:pl-8 lg:pt-0">
                <div>
                  <p className="mb-2.5 text-xs font-medium text-ink-muted">
                    Escrito por
                  </p>
                  <AuthorByline author={featured.author} size="md" />
                </div>

                <Link
                  href={`/articles/${featured.slug}`}
                  className="inline-flex items-center gap-2 text-sm font-semibold text-accent transition-colors hover:text-accent-hover"
                >
                  <span>Ler artigo completo</span>
                  <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
                </Link>
              </div>
            </div>
          </article>
        ) : (
          <p className="mt-10 rounded-xl border border-border-subtle bg-surface p-8 text-sm text-ink-secondary">
            Nenhum artigo publicado disponível no momento.
          </p>
        )}
      </section>

      {restArticles.length > 0 && (
        <section aria-labelledby="recentes-titulo" className="py-12">
          <h2
            id="recentes-titulo"
            className="font-serif text-2xl font-semibold tracking-[-0.02em] text-ink"
          >
            Publicações anteriores
          </h2>

          <div className="mt-6 divide-y divide-border-subtle border-y border-border-subtle">
            {restArticles.map((article) => (
              <article
                key={article.id}
                className="grid gap-4 py-7 sm:grid-cols-[1fr_auto] sm:items-start sm:gap-8"
              >
                <div className="max-w-[65ch]">
                  <h3 className="font-serif text-xl font-semibold leading-snug tracking-[-0.015em] text-ink">
                    <Link
                      href={`/articles/${article.slug}`}
                      className="transition-colors hover:text-accent"
                    >
                      {article.title}
                    </Link>
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                    {article.excerpt}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-4">
                    <AuthorByline author={article.author} size="sm" />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-ink-secondary sm:flex-col sm:items-end sm:gap-1.5">
                  <span className="rounded-full bg-subtle px-2.5 py-0.5 font-medium text-ink">
                    {article.category}
                  </span>
                  <time dateTime={article.published_at ?? undefined}>
                    {formatDatePtBr(article.published_at)}
                  </time>
                  <span>{article.reading_time_minutes} min</span>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <section
        id="autores"
        aria-labelledby="autores-titulo"
        className="border-t border-border-subtle pt-12"
      >
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <h2
              id="autores-titulo"
              className="font-serif text-2xl font-semibold tracking-[-0.02em] text-ink"
            >
              Autores ativos
            </h2>
            <p className="mt-1.5 text-sm text-ink-secondary">
              Perfis públicos elegíveis para novas publicações.
            </p>
          </div>
        </div>

        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {activeAuthors.map((author) => (
            <li key={author.author_id}>
              <Link
                href={`/authors/${author.slug}`}
                className="flex h-full flex-col justify-between rounded-xl border border-border-subtle bg-surface p-5 transition-colors hover:border-border-strong"
              >
                <div className="flex items-start gap-3.5">
                  <AuthorAvatar
                    name={author.name}
                    avatarUrl={author.avatar_url}
                    size="md"
                  />
                  <div className="min-w-0">
                    <h3 className="font-serif text-lg font-semibold text-ink">
                      {author.name}
                    </h3>
                    <p className="mt-0.5 font-mono text-xs text-ink-muted">
                      /{author.slug}
                    </p>
                  </div>
                </div>
                <p className="mt-4 text-sm leading-relaxed text-ink-secondary line-clamp-3">
                  {author.bio ??
                    "Perfil editorial ativo sem biografia pública cadastrada."}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
