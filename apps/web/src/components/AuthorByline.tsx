import Link from "next/link";
import type { PublicAuthor } from "@/lib/types";
import { AuthorAvatar } from "@/components/AuthorAvatar";

interface AuthorBylineProps {
  author: PublicAuthor | null;
  size?: "sm" | "md";
}

export function AuthorByline({ author, size = "sm" }: AuthorBylineProps) {
  if (!author) {
    return (
      <span className="text-sm text-ink-secondary">Redação Editorial</span>
    );
  }

  if (author.is_active) {
    return (
      <Link
        href={`/authors/${author.slug}`}
        className="group inline-flex items-center gap-2.5 text-sm font-medium text-ink transition-colors hover:text-accent"
      >
        <AuthorAvatar
          name={author.name}
          avatarUrl={author.avatar_url}
          size={size}
        />
        <span className="underline decoration-border-strong group-hover:decoration-accent">
          {author.name}
        </span>
      </Link>
    );
  }

  // Regra do spec: autor inativo preserva o nome no artigo já publicado, sem link para /authors/{slug}.
  return (
    <span className="inline-flex items-center gap-2.5 text-sm font-medium text-ink-secondary">
      <AuthorAvatar
        name={author.name}
        avatarUrl={author.avatar_url}
        size={size}
        inactive
      />
      <span>{author.name}</span>
    </span>
  );
}
