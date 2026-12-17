import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Clock } from "lucide-react";
import { AuthorAvatar } from "@/components/AuthorAvatar";
import { AuthorByline } from "@/components/AuthorByline";
import { formatDatePtBr } from "@/lib/format";
import { getPublicArticleBySlug } from "@/lib/mock-store";

export const dynamic = "force-dynamic";

export default async function ArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const article = getPublicArticleBySlug(slug);

  if (!article) {
    notFound();
  }

  const paragraphs = article.content.split(/\n\n+/).filter(Boolean);

  return (
    <article className="mx-auto max-w-3xl px-5 py-12 sm:px-8 sm:py-16">
      <Link
        href="/"
        className="inline-flex items-center gap-2 text-sm font-medium text-ink-secondary transition-colors hover:text-accent"
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
        <span>Voltar para publicações</span>
      </Link>

      <header className="mt-8 border-b border-border-subtle pb-8">
        <h1 className="font-serif text-3xl font-semibold leading-[1.15] tracking-[-0.03em] text-ink text-balance sm:text-5xl">
          {article.title}
        </h1>
        <p className="mt-5 max-w-[65ch] text-lg leading-relaxed text-ink-secondary">
          {article.excerpt}
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-between gap-4">
          <AuthorByline author={article.author} size="md" />

          <div className="flex flex-wrap items-center gap-3 text-xs text-ink-secondary">
            <span className="rounded-full bg-subtle px-3 py-1 font-medium text-ink">
              {article.category}
            </span>
            <time dateTime={article.published_at ?? undefined}>
              {formatDatePtBr(article.published_at)}
            </time>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" strokeWidth={1.75} />
              {article.reading_time_minutes} min de leitura
            </span>
          </div>
        </div>
      </header>

      <div className="mt-10 max-w-[68ch] space-y-6 text-base leading-[1.78] text-ink sm:text-[1.0625rem]">
        {paragraphs.map((paragraph, index) => (
          <p key={index}>{paragraph}</p>
        ))}
      </div>

      {article.author && (
        <aside
          aria-label="Sobre a autoria"
          className="mt-14 rounded-2xl border border-border-subtle bg-surface p-6"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <AuthorAvatar
              name={article.author.name}
              avatarUrl={article.author.avatar_url}
              size="lg"
              inactive={!article.author.is_active}
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2.5">
                {article.author.is_active ? (
                  <Link
                    href={`/authors/${article.author.slug}`}
                    className="font-serif text-xl font-semibold text-ink underline decoration-border-strong hover:text-accent hover:decoration-accent"
                  >
                    {article.author.name}
                  </Link>
                ) : (
                  <span className="font-serif text-xl font-semibold text-ink">
                    {article.author.name}
                  </span>
                )}
                {!article.author.is_active && (
                  <span className="rounded-full bg-subtle px-2.5 py-0.5 text-xs font-medium text-ink-secondary">
                    Perfil editorial encerrado
                  </span>
                )}
              </div>

              <p className="mt-2 max-w-[65ch] text-sm leading-relaxed text-ink-secondary">
                {article.author.bio ??
                  "Este autor não possui biografia pública cadastrada."}
              </p>

              {article.author.is_active && (
                <Link
                  href={`/authors/${article.author.slug}`}
                  className="mt-3 inline-block text-xs font-semibold text-accent hover:text-accent-hover"
                >
                  Ver perfil e artigos deste autor
                </Link>
              )}
            </div>
          </div>
        </aside>
      )}
    </article>
  );
}
