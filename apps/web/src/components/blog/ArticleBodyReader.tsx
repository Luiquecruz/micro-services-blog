"use client";

import { useState } from "react";
import { Check, Copy, Type } from "lucide-react";

interface ArticleBodyReaderProps {
  paragraphs: string[];
}

export function ArticleBodyReader({ paragraphs }: ArticleBodyReaderProps) {
  const [largeText, setLargeText] = useState(false);
  const [copied, setCopied] = useState(false);
  const [liveMessage, setLiveMessage] = useState("");

  async function handleCopyLink() {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(window.location.href);
      }
    } catch {
      // Fallback silencioso quando clipboard não estiver disponível em contexto local.
    }
    setCopied(true);
    setLiveMessage("Link do artigo copiado.");
    window.setTimeout(() => {
      setCopied(false);
    }, 2200);
  }

  function handleToggleTextScale() {
    setLargeText((prev) => {
      const next = !prev;
      setLiveMessage(
        next
          ? "Modo de leitura com texto ampliado ativado."
          : "Modo de leitura com texto padrão ativado.",
      );
      return next;
    });
  }

  return (
    <div className="mt-8">
      <div
        role="region"
        aria-label="Controles de leitura"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-subtle bg-surface px-4 py-2.5"
      >
        <span className="text-xs font-medium text-ink-secondary">
          Preferências de leitura
        </span>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={largeText}
            onClick={handleToggleTextScale}
            className={`touch-target inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              largeText
                ? "border-accent bg-accent-tint text-ink"
                : "border-border-strong bg-paper text-ink-secondary hover:border-ink hover:text-ink"
            }`}
          >
            <Type className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>{largeText ? "Texto ampliado" : "Ampliar texto"}</span>
          </button>

          <button
            type="button"
            onClick={handleCopyLink}
            className="touch-target inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-paper px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:border-ink hover:text-ink"
          >
            {copied ? (
              <Check
                className="h-3.5 w-3.5 text-[#1e5c45]"
                strokeWidth={2}
                aria-hidden="true"
              />
            ) : (
              <Copy className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>{copied ? "Link copiado" : "Copiar link"}</span>
          </button>
        </div>
      </div>

      <p className="sr-only" aria-live="polite">
        {liveMessage}
      </p>

      <div
        className={`mt-9 max-w-[68ch] space-y-6 text-ink transition-[font-size] duration-200 ${
          largeText
            ? "text-lg leading-[1.82] sm:text-[1.22rem]"
            : "text-base leading-[1.78] sm:text-[1.0625rem]"
        }`}
      >
        {paragraphs.map((paragraph, index) => (
          <p key={index}>{paragraph}</p>
        ))}
      </div>
    </div>
  );
}
