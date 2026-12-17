import { cookies } from "next/headers";
import { verifyAccessToken } from "@/lib/auth-core";

export const ADMIN_SESSION_COOKIE = "editorial_admin_session";
export const ADMIN_EMAIL_COOKIE = "editorial_admin_email";

export interface AdminSession {
  sub: string;
  email: string;
  roles: string[];
  scope: string;
  exp: number;
  accessToken: string;
}

export type AdminSessionResult =
  | { ok: true; session: AdminSession }
  | { ok: false; reason: "unauthenticated" | "forbidden" };

export async function getAdminSessionResult(): Promise<AdminSessionResult> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) {
    return { ok: false, reason: "unauthenticated" };
  }

  const verified = await verifyAccessToken(token);
  if (!verified.ok) {
    return {
      ok: false,
      reason: verified.reason === "forbidden" ? "forbidden" : "unauthenticated",
    };
  }

  const emailCookie = cookieStore.get(ADMIN_EMAIL_COOKIE)?.value?.trim();
  const email =
    emailCookie && emailCookie.length > 0 ? emailCookie : verified.claims.sub;

  return {
    ok: true,
    session: {
      sub: verified.claims.sub,
      email,
      roles: verified.claims.roles,
      scope: verified.claims.scope,
      exp: verified.claims.exp,
      accessToken: token,
    },
  };
}

export async function getAdminSession(): Promise<AdminSession | null> {
  const result = await getAdminSessionResult();
  return result.ok ? result.session : null;
}
