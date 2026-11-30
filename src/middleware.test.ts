import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "./proxy";

describe("proxy — local testing mode redirects", () => {
  it.each(["/login", "/signup", "/forgot-password"])(
    "redirects %s to /dashboard",
    async (pathname) => {
      const res = await proxy(new NextRequest(`https://app.test${pathname}?foo=bar`));
      expect(res.status).toBe(307);
      const location = new URL(res.headers.get("location")!);
      expect(location.pathname).toBe("/dashboard");
      expect(location.search).toBe("");
    },
  );

  it.each(["/", "/dashboard", "/inbox", "/widget", "/content-studio", "/channels"])(
    "passes through %s without redirecting",
    async (pathname) => {
      const res = await proxy(new NextRequest(`https://app.test${pathname}`));
      expect(res.status).toBe(200);
      expect(res.headers.get("location")).toBeNull();
    },
  );
});
