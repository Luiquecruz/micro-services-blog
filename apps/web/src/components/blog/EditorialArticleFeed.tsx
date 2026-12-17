"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { AuthorByline } from "@/components/AuthorByline";
import { formatDatePtBr } from "@/lib/format";
import type { PublicArticle } from "@/lib/types";

interface EditorialArticleFeedProps {
  articles: PublicArticle[];
}

export function EditorialArticleFeed({ articles }: EditorialArticleFeedProps) {
  const categories = [
    "Todas",
    ...Array.from(new Set(articles.map((article) => article.category))),
  ];
  const [selectedCategory, setSelectedCategory] = useState("Todas");

  const filteredArticles =
    selectedCategory === "Todas"
      ? articles
      : articles.filter((article) => article.category === selectedCategory);

  return (
    <div>
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2
            id="recentes-titulo"
            className="font-serif text-2xl font-semibold tracking-[-0.02em] text-ink"
          >
            Publicações recentes
          </h2>
          <p className="mt-1 text-sm text-ink-secondary" aria-live="polite">
            {filteredArticles.length}{" "}
            {filteredArticles.length === 1
              ? "artigo publicado"
              : "artigos publicados"}
            {selectedCategory !== "Todas" ? ` em ${selectedCategory}` : ""}.
          </p>
        </div>

        <div
          role="group"
          aria-label="Filtrar publicações por editoria"
          className="flex flex-wrap gap-2"
        >
          {categories.map((category) => {
            const isSelected = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedCategory(category)}
                className={`touch-target rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  isSelected
                    ? "border-ink bg-ink text-paper"
                    : "border-border-strong bg-surface text-ink-secondary hover:border-ink hover:text-ink"
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-6 divide-y divide-border-subtle border-y border-border-subtle">
        {filteredArticles.map((article) => (
          <article
            key={article.id}
            className="luxury-arrive grid gap-4 py-7 sm:grid-cols-[1fr_auto] sm:items-start sm:gap-8"
          >
            <div className="max-w-[65ch]">
              <h3 className="font-serif text-xl font-semibold leading-snug tracking-[-0.015em] text-ink">
                <Link
                  href={`/articles/${article.slug}`}
                  className="editorial-underline inline-flex items-baseline gap-2 transition-colors hover:text-accent"
                >
                  <span>{article.title}</span>
                  <ArrowRight
                    className="h-3.5 w-3.5 shrink-0 translate-y-px opacity-60"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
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
    </div>
  );
}
