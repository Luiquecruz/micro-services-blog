"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, BookOpenText } from "lucide-react";

export function SiteHeader() {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    let frameId: number | null = null;

    function updateHeader() {
      frameId = null;
      setScrolled(window.scrollY > 18);
    }

    function onScroll() {
      if (frameId === null) {
        frameId = window.requestAnimationFrame(updateHeader);
      }
    }

    updateHeader();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
      }
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  return (
    <header
      className={`sticky top-0 z-40 border-b transition-[background-color,box-shadow,border-color] duration-300 ${
        scrolled
          ? "border-border-strong bg-paper/90 shadow-[0_8px_30px_-24px_rgba(24,23,21,0.35)] backdrop-blur-md"
          : "border-border-subtle bg-paper/95"
      }`}
    >
      <div
        className={`mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 transition-[padding] duration-300 sm:px-8 ${
          scrolled ? "py-3" : "py-4"
        }`}
      >
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 text-ink transition-colors hover:text-accent"
        >
          <BookOpenText
            className="h-5 w-5 text-accent"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span className="font-serif text-xl font-semibold tracking-tight">
            Caderno Editorial
          </span>
        </Link>

        <nav aria-label="Principal" className="flex items-center gap-6">
          <Link
            href="/"
            className="editorial-underline text-sm font-medium text-ink-secondary transition-colors hover:text-ink"
          >
            Artigos
          </Link>
          <Link
            href="/#autores"
            className="editorial-underline text-sm font-medium text-ink-secondary transition-colors hover:text-ink"
          >
            Autores
          </Link>
          <Link
            href="/admin/login"
            className="touch-target inline-flex items-center gap-1.5 rounded-full border border-border-strong bg-surface px-3.5 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-ink hover:bg-subtle"
          >
            <span>Backoffice</span>
            <ArrowUpRight
              className="h-3.5 w-3.5"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </Link>
        </nav>
      </div>
    </header>
  );
}
