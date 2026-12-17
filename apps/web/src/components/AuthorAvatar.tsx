import { getInitials } from "@/lib/format";

interface AuthorAvatarProps {
  name: string;
  avatarUrl?: string | null;
  size?: "sm" | "md" | "lg";
  inactive?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<AuthorAvatarProps["size"]>, string> = {
  sm: "h-8 w-8 text-xs",
  md: "h-11 w-11 text-sm",
  lg: "h-16 w-16 text-lg",
};

export function AuthorAvatar({
  name,
  avatarUrl,
  size = "md",
  inactive = false,
}: AuthorAvatarProps) {
  const initials = getInitials(name);
  const sizeClass = SIZE_CLASSES[size];

  // Evita requests externos falhos para domínios de exemplo (cdn.example.com) em ambiente local.
  const canRenderRemoteImage =
    Boolean(avatarUrl) &&
    !avatarUrl!.includes("example.com") &&
    !avatarUrl!.includes("example.org");

  if (canRenderRemoteImage && avatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatarUrl}
        alt={`Retrato de ${name}`}
        className={`${sizeClass} shrink-0 rounded-full border border-border-subtle object-cover ${
          inactive ? "grayscale opacity-75" : ""
        }`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} inline-flex shrink-0 items-center justify-center rounded-full border font-serif font-medium tracking-tight ${
        inactive
          ? "border-border-subtle bg-subtle text-ink-secondary"
          : "border-accent/25 bg-accent-tint text-accent"
      }`}
    >
      {initials}
    </span>
  );
}
