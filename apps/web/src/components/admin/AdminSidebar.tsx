"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpenText,
  ExternalLink,
  FileText,
  LogOut,
  Users,
} from "lucide-react";
import { useState } from "react";

interface AdminSidebarProps {
  userEmail: string;
}

export function AdminSidebar({ userEmail }: AdminSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/admin/auth/logout", { method: "POST" });
    } finally {
      router.push("/admin/login");
      router.refresh();
    }
  }

  const navItems = [
    {
      href: "/admin/authors",
      label: "Autores",
      icon: Users,
      active: pathname.startsWith("/admin/authors"),
    },
    {
      href: "/admin/articles",
      label: "Artigos",
      icon: FileText,
      active: pathname.startsWith("/admin/articles"),
    },
  ];

  return (
    <aside className="flex flex-col justify-between border-b border-border-subtle bg-surface px-5 py-5 lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-r lg:px-6 lg:py-8">
      <div>
        <div className="flex items-center justify-between lg:block">
          <Link
            href="/admin/authors"
            className="inline-flex items-center gap-2.5 text-ink"
          >
            <BookOpenText
              className="h-5 w-5 text-accent"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span className="font-serif text-lg font-semibold tracking-tight">
              Backoffice Editorial
            </span>
          </Link>

          <Link
            href="/"
            className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary hover:text-accent lg:mt-2 lg:flex"
          >
            <span>Ver blog público</span>
            <ExternalLink
              className="h-3.5 w-3.5"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </Link>
        </div>

        <nav
          aria-label="Seções do backoffice"
          className="mt-5 flex gap-2 lg:mt-8 lg:flex-col lg:gap-1"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={item.active ? "page" : undefined}
                className={`inline-flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  item.active
                    ? "bg-subtle text-ink"
                    : "text-ink-secondary hover:bg-paper hover:text-ink"
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${
                    item.active ? "text-accent" : "text-ink-muted"
                  }`}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="mt-5 flex items-center justify-between gap-3 border-t border-border-subtle pt-4 lg:mt-8 lg:flex-col lg:items-stretch">
        <div className="min-w-0">
          <p className="text-xs text-ink-muted">Sessão conectada</p>
          <p className="truncate font-mono text-xs text-ink" title={userEmail}>
            {userEmail}
          </p>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-border-strong bg-paper px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-ink hover:bg-subtle disabled:opacity-60"
        >
          <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span>{loggingOut ? "Saindo..." : "Sair"}</span>
        </button>
      </div>
    </aside>
  );
}
