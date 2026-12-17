import Link from "next/link";
import { ArrowUpRight, BookOpenText } from "lucide-react";

export function SiteHeader() {
  return (
    <header className="border-b border-border-subtle bg-paper/95">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 text-ink transition-colors hover:text-accent"
        >
          <BookOpenText className="h-5 w-5 text-accent" strokeWidth={1.75} />
          <span className="font-serif text-xl font-semibold tracking-tight">
            Caderno Editorial
          </span>
        </Link>

        <nav aria-label="Navegação principal" className="flex items-center gap-6">
          <Link
            href="/"
            className="text-sm font-medium text-ink-secondary transition-colors hover:text-ink"
          >
            Artigos
          </Link>
          <Link
            href="/#autores"
            className="text-sm font-medium text-ink-secondary transition-colors hover:text-ink"
          >
            Autores
          </Link>
          <Link
            href="/admin/login"
            className="inline-flex items-center gap-1.5 rounded-full border border-border-strong bg-surface px-3.5 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-ink hover:bg-subtle"
          >
            <span>Backoffice</span>
            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
          </Link>
        </nav>
      </div>
    </header>
  );
}
