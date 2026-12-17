"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, LockKeyhole } from "lucide-react";

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      if (!response.ok) {
        const problem = (await response.json().catch(() => null)) as {
          detail?: string;
        } | null;
        setError(
          problem?.detail ?? "Não foi possível entrar. Verifique suas credenciais.",
        );
        setSubmitting(false);
        return;
      }

      router.push("/admin/authors");
      router.refresh();
    } catch {
      setError("Erro de conexão ao tentar autenticar. Tente novamente.");
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-7 space-y-5">
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-accent/30 bg-accent-tint px-4 py-3 text-sm text-ink"
        >
          {error}
        </div>
      )}

      <div>
        <label
          htmlFor="email"
          className="block text-sm font-medium text-ink"
        >
          E-mail de acesso
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          spellCheck={false}
          enterKeyHint="next"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="editor@empresa.com"
          className="mt-1.5 block w-full rounded-lg border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-accent"
        />
      </div>

      <div>
        <label
          htmlFor="password"
          className="block text-sm font-medium text-ink"
        >
          Senha
        </label>
        <div className="relative mt-1.5">
          <input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            enterKeyHint="done"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="block w-full rounded-lg border border-border-strong bg-surface py-2.5 pl-3.5 pr-24 text-sm text-ink placeholder:text-ink-muted focus:border-accent"
          />
          <button
            type="button"
            aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
            onClick={() => setShowPassword((prev) => !prev)}
            className="absolute inset-y-1.5 right-1.5 inline-flex items-center gap-1 rounded-md px-2.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-subtle hover:text-ink"
          >
            {showPassword ? (
              <>
                <EyeOff className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>Ocultar</span>
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>Mostrar</span>
              </>
            )}
          </button>
        </div>
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="touch-target inline-flex w-full items-center justify-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-paper transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60"
      >
        <LockKeyhole className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        <span>{submitting ? "Entrando..." : "Entrar no backoffice"}</span>
      </button>
    </form>
  );
}
