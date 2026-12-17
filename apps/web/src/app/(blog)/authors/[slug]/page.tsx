import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Clock } from "lucide-react";
import { AuthorAvatar } from "@/components/AuthorAvatar";
import { EditorialReveal } from "@/components/blog/EditorialReveal";
import { formatDatePtBr } from "@/lib/format";
import { getActivePublicAuthorBySlug } from "@/lib/mock-store";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const result = getActivePublicAuthorBySlug(slug);
  if (!result) {
    return { title: "Perfil não encontrado" };
  }
  return {
    title: result.author.name,
    description:
      result.author.bio ??
      `Perfil editorial e publicações de ${result.author.name}.`,
  };
}

export default async function AuthorProfilePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const result = getActivePublicAuthorBySlug(slug);

  // Regra do spec: GET /v1/authors/{slug} retorna 404 para autor inexistente ou inativo.
  if (!result) {
    notFound();
  }

  const { author, articles } = result;

  return (
    <div className="mx-auto max-w-4xl px-5 py-12 sm:px-8 sm:py-16">
      <Link
        href="/"
        className="group inline-flex items-center gap-2 text-sm font-medium text-ink-secondary transition-colors hover:text-accent"
      >
        <ArrowLeft
          className="h-4 w-4 transition-transform duration-300 group-hover:-translate-x-1"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <span>Voltar para o caderno</span>
      </Link>

      <header className="luxury-arrive mt-8 flex flex-col gap-6 border-b border-border-subtle pb-10 sm:flex-row sm:items-start">
        <AuthorAvatar
          name={author.name}
          avatarUrl={author.avatar_url}
          size="lg"
        />
        <div className="min-w-0 flex-1">
          <h1 className="font-serif text-3xl font-semibold tracking-[-0.025em] text-ink sm:text-4xl">
            {author.name}
          </h1>
          <p className="mt-1 font-mono text-xs text-ink-muted">
            @{author.slug}
          </p>
          <p className="mt-4 max-w-[65ch] text-base leading-relaxed text-ink-secondary">
            {author.bio ?? "Biografia pública não informada."}
          </p>
        </div>
      </header>

      <section aria-labelledby="artigos-autor-titulo" className="pt-10">
        <EditorialReveal>
          <h2
            id="artigos-autor-titulo"
            className="font-serif text-2xl font-semibold tracking-[-0.02em] text-ink"
          >
            Artigos publicados ({articles.length})
          </h2>

          {articles.length === 0 ? (
            <div className="mt-6 rounded-xl border border-border-subtle bg-surface p-8 text-sm text-ink-secondary">
              Este autor ainda não possui artigos publicados neste caderno.
            </div>
          ) : (
            <ul className="mt-6 divide-y divide-border-subtle border-y border-border-subtle">
              {articles.map((article) => (
                <li key={article.id} className="py-6">
                  <article className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                    <div className="max-w-[65ch]">
                      <h3 className="font-serif text-xl font-semibold text-ink">
                        <Link
                          href={`/articles/${article.slug}`}
                          className="editorial-underline transition-colors hover:text-accent"
                        >
                          {article.title}
                        </Link>
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                        {article.excerpt}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-3 text-xs text-ink-secondary sm:flex-col sm:items-end">
                      <span className="rounded-full bg-subtle px-2.5 py-0.5 font-medium text-ink">
                        {article.category}
                      </span>
                      <time dateTime={article.published_at ?? undefined}>
                        {formatDatePtBr(article.published_at)}
                      </time>
                      <span className="inline-flex items-center gap-1">
                        <Clock
                          className="h-3.5 w-3.5"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        {article.reading_time_minutes} min
                      </span>
                    </div>
                  </article>
                </li>
              ))}
            </ul>
          )}
        </EditorialReveal>
      </section>
    </div>
  );
}
