import { NextResponse, type NextRequest } from "next/server";
import { getSqlDialect, isSqlEnabled } from "@/lib/sql/config";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth/token";
import { isCsrfExemptApiPath, verifySameOriginMutation } from "@/lib/security/origin";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/priorities",
  "/inbox",
  "/channels",
  "/widget",
  "/notifications",
  "/contacts",
  "/companies",
  "/leads",
  "/pipelines",
  "/requirements",
  "/recovery",
  "/products",
  "/after-sales",
  "/tasks",
  "/marketing",
  "/broadcasts",
  "/content-studio",
  "/automations",
  "/flows",
  "/agents",
  "/reports",
  "/platform",
  "/settings",
  "/billing",
];

const AUTH_ROUTES = new Set(["/login", "/signup", "/forgot-password"]);

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  if (pathname.startsWith("/api/")) {
    if (!isCsrfExemptApiPath(pathname)) {
      const originCheck = verifySameOriginMutation(request);
      if (!originCheck.ok) {
        return NextResponse.json({ error: originCheck.reason }, { status: 403 });
      }
    }
    return NextResponse.next({ request });
  }

  const dialect = getSqlDialect();

  if (!isSqlEnabled() || !dialect) {
    // Local testing mode: redirect auth pages straight to dashboard.
    if (AUTH_ROUTES.has(pathname)) {
      const url = request.nextUrl.clone();
      url.pathname = "/dashboard";
      url.search = "";
      return NextResponse.redirect(url);
    }

    const res = NextResponse.next({ request });
    const modeCookie = request.cookies.get("wacrm_mode")?.value;
    if (modeCookie === "mysql" || modeCookie === "cloudsql") {
      res.cookies.delete("wacrm_mode");
    }
    return res;
  }

  const browserMode = dialect === "postgres" ? "cloudsql" : "mysql";
  const rawSession = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const isAuthenticated = Boolean(verifySessionToken(rawSession));

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  const isHttps =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase() === "https" ||
    request.nextUrl.protocol === "https:";
  const modeCookieOpts = isHttps
    ? { path: "/", sameSite: "none" as const, secure: true, partitioned: true }
    : { path: "/", sameSite: "lax" as const };

  if (isProtected && !isAuthenticated) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + request.nextUrl.search)}`;
    const redirectRes = NextResponse.redirect(url);
    redirectRes.cookies.set("wacrm_mode", browserMode, modeCookieOpts);
    return redirectRes;
  }

  if (AUTH_ROUTES.has(pathname) && isAuthenticated && !request.nextUrl.searchParams.get("invite")) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    const redirectRes = NextResponse.redirect(url);
    redirectRes.cookies.set("wacrm_mode", browserMode, modeCookieOpts);
    return redirectRes;
  }

  const res = NextResponse.next({ request });
  res.cookies.set("wacrm_mode", browserMode, modeCookieOpts);
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
