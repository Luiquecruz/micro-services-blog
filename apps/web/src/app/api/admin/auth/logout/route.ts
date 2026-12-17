import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_EMAIL_COOKIE,
  ADMIN_SESSION_COOKIE,
} from "@/lib/auth";

export async function POST(request: NextRequest) {
  const isHttps =
    request.headers.get("x-forwarded-proto") === "https" ||
    request.nextUrl.protocol === "https:";

  const clearOptions = {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: isHttps,
    maxAge: 0,
  };

  const response = NextResponse.json({ ok: true });
  response.cookies.set(ADMIN_SESSION_COOKIE, "", clearOptions);
  response.cookies.set(ADMIN_EMAIL_COOKIE, "", clearOptions);
  return response;
}
