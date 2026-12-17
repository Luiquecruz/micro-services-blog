import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Clock } from "lucide-react";
import { AuthorAvatar } from "@/components/AuthorAvatar";
import { AuthorByline } from "@/components/AuthorByline";
import { ArticleBodyReader } from "@/components/blog/ArticleBodyReader";
import { EditorialReveal } from "@/components/blog/EditorialReveal";
import { ReadingProgressBar } from "@/components/blog/ReadingProgressBar";
import { formatDatePtBr } from "@/lib/format";
import { getPublicArticleBySlug } from "@/lib/mock-store";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const article = getPublicArticleBySlug(slug);
  if (!article) {
    return { title: "Artigo não encontrado" };
  }
  return {
    title: article.title,
    description: article.excerpt,
  };
}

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
    <>
      <ReadingProgressBar />
      <article className="mx-auto max-w-3xl px-5 py-12 sm:px-8 sm:py-16">
        <Link
          href="/"
          className="group inline-flex items-center gap-2 text-sm font-medium text-ink-secondary transition-colors hover:text-accent"
        >
          <ArrowLeft
            className="h-4 w-4 transition-transform duration-300 group-hover:-translate-x-1"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>Voltar para publicações</span>
        </Link>

        <header className="luxury-arrive mt-8 border-b border-border-subtle pb-8">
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
                <Clock
                  className="h-3.5 w-3.5"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                {article.reading_time_minutes} min de leitura
              </span>
            </div>
          </div>
        </header>

        <div className="luxury-arrive-delay-1">
          <ArticleBodyReader paragraphs={paragraphs} />
        </div>

        {article.author && (
          <EditorialReveal>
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
                        className="editorial-underline font-serif text-xl font-semibold text-ink transition-colors hover:text-accent"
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
          </EditorialReveal>
        )}
      </article>
    </>
  );
}
