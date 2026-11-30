import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  // Authentication removed for local testing mode.
  // Redirect auth pages to dashboard so the app opens directly.
  if (
    request.nextUrl.pathname === "/login" ||
    request.nextUrl.pathname === "/signup" ||
    request.nextUrl.pathname === "/forgot-password"
  ) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return NextResponse.next({ request });
}

export const config = {
  matcher: ["/login", "/signup", "/forgot-password"],
};
