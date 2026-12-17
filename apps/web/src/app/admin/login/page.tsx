import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, BookOpenText } from "lucide-react";
import { LoginForm } from "@/components/admin/LoginForm";
import { getAdminSession } from "@/lib/mock-auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Entrar no backoffice",
};

export default async function AdminLoginPage() {
  const session = await getAdminSession();
  if (session) {
    redirect("/admin/authors");
  }

  return (
    <div className="flex min-h-full flex-col bg-paper text-ink">
      <header className="border-b border-border-subtle">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4 sm:px-8">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-medium text-ink-secondary transition-colors hover:text-accent"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Voltar ao blog</span>
          </Link>

          <span className="inline-flex items-center gap-2 font-serif text-base font-semibold text-ink">
            <BookOpenText
              className="h-4 w-4 text-accent"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            Caderno Editorial
          </span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-12">
        <div className="rounded-2xl border border-border-subtle bg-surface p-7 sm:p-9">
          <h1 className="font-serif text-3xl font-semibold tracking-[-0.025em] text-ink">
            Acesso ao backoffice
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
            Entre com sua conta administrativa mocada para gerenciar perfis de autores e publicações editoriais.
          </p>

          <LoginForm />
        </div>
      </main>
    </div>
  );
}
