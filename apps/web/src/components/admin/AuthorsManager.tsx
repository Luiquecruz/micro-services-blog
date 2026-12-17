"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { AuthorAvatar } from "@/components/AuthorAvatar";
import type { AdminAuthorItem, PaginatedResponse } from "@/lib/types";

interface AuthorsManagerProps {
  initialData: PaginatedResponse<AdminAuthorItem>;
}

type StatusFilter = "all" | "active" | "inactive";

export function AuthorsManager({ initialData }: AuthorsManagerProps) {
  const [data, setData] = useState<PaginatedResponse<AdminAuthorItem>>(initialData);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingToggle, setPendingToggle] = useState<AdminAuthorItem | null>(null);
  const [toggling, setToggling] = useState(false);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const isFirstRender = useRef(true);

  const fetchAuthors = useCallback(
    async (nextQuery: string, nextStatus: StatusFilter, nextPage: number) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (nextQuery.trim()) params.set("query", nextQuery.trim());
        if (nextStatus !== "all") params.set("status", nextStatus);
        params.set("page", String(nextPage));
        params.set("page_size", "20");

        const response = await fetch(`/api/admin/authors?${params.toString()}`, {
          cache: "no-store",
        });
        if (!response.ok) {
          throw new Error("Falha ao carregar autores.");
        }
        const json = (await response.json()) as PaginatedResponse<AdminAuthorItem>;
        setData(json);
      } catch {
        setError("Não foi possível carregar a listagem de autores.");
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    const timer = setTimeout(() => {
      void fetchAuthors(query, statusFilter, page);
    }, 150);
    return () => clearTimeout(timer);
  }, [query, statusFilter, page, fetchAuthors]);

  function openConfirmDialog(author: AdminAuthorItem) {
    setPendingToggle(author);
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }

  function closeConfirmDialog() {
    const dialog = dialogRef.current;
    if (dialog && dialog.open) {
      dialog.close("cancel");
    }
  }

  async function confirmStatusChange() {
    if (!pendingToggle) return;
    setToggling(true);
    setError(null);
    const action =
      pendingToggle.status === "active" ? "deactivate" : "activate";

    try {
      const response = await fetch(
        `/api/admin/authors/${pendingToggle.id}/${action}`,
        { method: "POST" },
      );
      if (!response.ok) {
        const problem = (await response.json().catch(() => null)) as {
          detail?: string;
        } | null;
        throw new Error(problem?.detail ?? "Falha ao alterar status do autor.");
      }
      dialogRef.current?.close("confirm");
      setPendingToggle(null);
      await fetchAuthors(query, statusFilter, page);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Erro inesperado ao atualizar status.",
      );
    } finally {
      setToggling(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(data.total / data.page_size));

  return (
    <div>
      <div className="flex flex-col justify-between gap-4 border-b border-border-subtle pb-6 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-[-0.025em] text-ink">
            Autores
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Gerencie perfis editoriais, elegibilidade para publicação e URLs públicas.
          </p>
        </div>

        <Link
          href="/admin/authors/new"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-paper transition-colors hover:bg-accent"
        >
          <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          <span>Novo autor</span>
        </Link>
      </div>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <label htmlFor="authors-search" className="sr-only">
            Buscar autores por nome ou slug
          </label>
          <input
            id="authors-search"
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Buscar por nome ou slug..."
            className="block w-full rounded-lg border border-border-strong bg-surface py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus:border-accent"
          />
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="authors-status-filter"
            className="text-xs font-medium text-ink-secondary"
          >
            Status
          </label>
          <select
            id="authors-status-filter"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as StatusFilter);
              setPage(1);
            }}
            className="rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-ink focus:border-accent"
          >
            <option value="all">Todos</option>
            <option value="active">Ativos</option>
            <option value="inactive">Inativos</option>
          </select>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-5 rounded-xl border border-accent/30 bg-accent-tint px-4 py-3 text-sm text-ink"
        >
          {error}
        </div>
      )}

      <div
        tabIndex={0}
        role="region"
        aria-labelledby="authors-table-caption"
        className="table-wrapper mt-6 rounded-xl border border-border-subtle bg-surface"
      >
        <table className="responsive-authors-table text-left text-sm">
          <caption id="authors-table-caption" className="sr-only">
            Lista de autores cadastrados no backoffice
          </caption>
          <thead className="border-b border-border-subtle bg-subtle/70 text-xs font-semibold text-ink-secondary">
            <tr>
              <th scope="col" className="px-4 py-3">
                Autor
              </th>
              <th scope="col" className="px-4 py-3">
                Slug
              </th>
              <th scope="col" className="px-4 py-3">
                Status
              </th>
              <th scope="col" className="px-4 py-3">
                Artigos
              </th>
              <th scope="col" className="px-4 py-3 text-right">
                Ações
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle">
            {data.items.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="px-4 py-10 text-center text-sm text-ink-secondary"
                >
                  {loading
                    ? "Carregando autores..."
                    : "Nenhum autor encontrado para os filtros atuais."}
                </td>
              </tr>
            ) : (
              data.items.map((author) => {
                const isActive = author.status === "active";
                return (
                  <tr key={author.id} className="hover:bg-paper/60">
                    <th scope="row" className="px-4 py-3.5 font-normal">
                      <div className="flex items-center gap-3">
                        <AuthorAvatar
                          name={author.name}
                          avatarUrl={author.avatar_url}
                          size="sm"
                          inactive={!isActive}
                        />
                        <div className="min-w-0">
                          <p className="font-medium text-ink">{author.name}</p>
                          {author.bio && (
                            <p className="max-w-xs truncate text-xs text-ink-secondary">
                              {author.bio}
                            </p>
                          )}
                        </div>
                      </div>
                    </th>

                    <td data-label="Slug" className="px-4 py-3.5 font-mono text-xs text-ink-secondary">
                      /{author.slug}
                    </td>

                    <td data-label="Status" className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          isActive
                            ? "bg-[#e8f3ee] text-[#1e5c45]"
                            : "bg-subtle text-ink-secondary"
                        }`}
                      >
                        {isActive ? "Ativo" : "Inativo"}
                      </span>
                    </td>

                    <td data-label="Artigos" className="px-4 py-3.5 text-xs text-ink-secondary">
                      {author.articles_count}{" "}
                      {author.articles_count === 1 ? "artigo" : "artigos"}
                    </td>

                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <Link
                          href={`/admin/authors/${author.id}`}
                          className="rounded-md border border-border-strong bg-paper px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:border-ink"
                        >
                          Editar <span className="sr-only">{author.name}</span>
                        </Link>
                        <button
                          type="button"
                          onClick={() => openConfirmDialog(author)}
                          className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                            isActive
                              ? "border-border-strong bg-surface text-ink-secondary hover:border-accent hover:text-accent"
                              : "border-[#1e5c45]/30 bg-[#e8f3ee] text-[#1e5c45] hover:border-[#1e5c45]"
                          }`}
                        >
                          {isActive ? "Inativar" : "Ativar"}{" "}
                          <span className="sr-only">{author.name}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex items-center justify-between text-xs text-ink-secondary">
        <span aria-live="polite">
          Total: {data.total} {data.total === 1 ? "autor" : "autores"}
        </span>

        {totalPages > 1 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-md border border-border-strong bg-surface px-2.5 py-1 font-medium text-ink disabled:opacity-40"
            >
              Anterior
            </button>
            <span>
              Página {data.page} de {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-md border border-border-strong bg-surface px-2.5 py-1 font-medium text-ink disabled:opacity-40"
            >
              Próxima
            </button>
          </div>
        )}
      </div>

      <dialog
        ref={dialogRef}
        aria-labelledby="confirm-status-title"
        onClose={(e) => {
          e.currentTarget.returnValue = "";
        }}
        className="m-auto w-[min(92vw,28rem)] rounded-2xl border border-border-subtle bg-surface p-6 text-ink shadow-xl"
      >
        <h1
          id="confirm-status-title"
          className="font-serif text-xl font-semibold text-ink"
        >
          {pendingToggle?.status === "active"
            ? `Inativar ${pendingToggle.name}?`
            : `Reativar ${pendingToggle?.name ?? "autor"}?`}
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
          {pendingToggle?.status === "active"
            ? "Autores inativos não aparecem em novos formulários de publicação e têm sua página pública ocultada (404), mas continuam preservados em artigos já publicados."
            : "Ao reativar este autor, ele voltará a ser elegível para novas publicações e seu perfil público voltará a responder normalmente."}
        </p>

        <div className="mt-6 flex justify-end gap-2.5">
          <button
            type="button"
            autoFocus
            onClick={closeConfirmDialog}
            disabled={toggling}
            className="rounded-lg border border-border-strong bg-paper px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-subtle"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={confirmStatusChange}
            disabled={toggling}
            className="rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-paper transition-colors hover:bg-accent disabled:opacity-60"
          >
            {toggling
              ? "Aplicando..."
              : pendingToggle?.status === "active"
                ? "Confirmar inativação"
                : "Confirmar ativação"}
          </button>
        </div>
      </dialog>
    </div>
  );
}
