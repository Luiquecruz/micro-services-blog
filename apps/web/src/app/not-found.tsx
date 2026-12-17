import Link from "next/link";
import { SiteFooter } from "@/components/blog/SiteFooter";
import { SiteHeader } from "@/components/blog/SiteHeader";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-full flex-col bg-paper text-ink">
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-5 py-20 sm:px-8">
        <h1 className="font-serif text-3xl font-semibold tracking-[-0.02em] text-ink sm:text-4xl">
          Página não encontrada <span className="font-mono text-lg text-ink-muted">(404)</span>
        </h1>
        <p className="mt-3 max-w-[55ch] text-base leading-relaxed text-ink-secondary">
          O artigo ou perfil editorial solicitado não existe ou não está mais disponível publicamente.
        </p>
        <div className="mt-8">
          <Link
            href="/"
            className="inline-flex items-center rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-accent"
          >
            Ir para a página inicial
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
