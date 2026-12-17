import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, Plus } from "lucide-react";
import { formatDatePtBr } from "@/lib/format";
import { listAdminArticles } from "@/lib/mock-store";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Gerenciar artigos",
};

export default function AdminArticlesPage() {
  const articles = listAdminArticles();

  return (
    <div>
      <div className="flex flex-col justify-between gap-4 border-b border-border-subtle pb-6 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-[-0.025em] text-ink">
            Artigos
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Rascunhos e publicações do caderno com validação de elegibilidade de autoria.
          </p>
        </div>

        <Link
          href="/admin/articles/new"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-paper transition-colors hover:bg-accent"
        >
          <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          <span>Novo artigo</span>
        </Link>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby="articles-table-caption"
        className="table-wrapper mt-6 rounded-xl border border-border-subtle bg-surface"
      >
        <table className="responsive-authors-table text-left text-sm">
          <caption id="articles-table-caption" className="sr-only">
            Lista de artigos publicados e rascunhos
          </caption>
          <thead className="border-b border-border-subtle bg-subtle/70 text-xs font-semibold text-ink-secondary">
            <tr>
              <th scope="col" className="px-4 py-3">
                Título
              </th>
              <th scope="col" className="px-4 py-3">
                Autor
              </th>
              <th scope="col" className="px-4 py-3">
                Estado
              </th>
              <th scope="col" className="px-4 py-3">
                Atualizado
              </th>
              <th scope="col" className="px-4 py-3 text-right">
                Ação
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle">
            {articles.map((article) => {
              const isPublished = article.status === "published";
              const isInactiveAuthor = article.author?.status === "inactive";
              return (
                <tr key={article.id} className="hover:bg-paper/60">
                  <th scope="row" className="px-4 py-3.5 font-normal">
                    <div className="max-w-md">
                      <p className="font-medium text-ink">{article.title}</p>
                      <p className="mt-0.5 font-mono text-xs text-ink-muted">
                        /{article.slug}
                      </p>
                    </div>
                  </th>

                  <td data-label="Autor" className="px-4 py-3.5 text-xs">
                    {article.author ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-ink">
                          {article.author.name}
                        </span>
                        {isInactiveAuthor && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#fbf3e4] px-2 py-0.5 text-[11px] font-medium text-[#7d4f0e]">
                            <AlertTriangle
                              className="h-3 w-3"
                              strokeWidth={2}
                              aria-hidden="true"
                            />
                            Inativo
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-ink-muted">Sem autor</span>
                    )}
                  </td>

                  <td data-label="Estado" className="px-4 py-3.5">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        isPublished
                          ? "bg-[#e8f3ee] text-[#1e5c45]"
                          : "bg-subtle text-ink-secondary"
                      }`}
                    >
                      {isPublished ? "Publicado" : "Rascunho"}
                    </span>
                  </td>

                  <td data-label="Atualizado" className="px-4 py-3.5 text-xs text-ink-secondary">
                    {formatDatePtBr(article.updated_at)}
                  </td>

                  <td className="px-4 py-3.5 text-right">
                    <Link
                      href={`/admin/articles/${article.id}`}
                      className="rounded-md border border-border-strong bg-paper px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-ink"
                    >
                      Editar <span className="sr-only">{article.title}</span>
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
