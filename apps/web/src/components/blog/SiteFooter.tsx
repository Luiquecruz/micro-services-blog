import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-border-subtle bg-paper">
      <div className="mx-auto flex max-w-5xl flex-col gap-3 px-5 py-8 text-sm text-ink-secondary sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <p className="font-serif text-base text-ink">Caderno Editorial</p>
        <div className="flex flex-wrap items-center gap-5 text-xs">
          <span>Autenticação via auth-service; autores e artigos em dados locais</span>
          <Link
            href="/admin/login"
            className="font-medium text-ink underline decoration-border-strong hover:text-accent hover:decoration-accent"
          >
            Acessar backoffice
          </Link>
        </div>
      </div>
    </footer>
  );
}
