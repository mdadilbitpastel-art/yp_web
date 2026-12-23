import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// The REAL shared client (src/lib/api.ts) runs here — only next/headers, the
// server-only marker and fetch are faked. The backend is never reached.
vi.mock("server-only", () => ({}));

type Cookie = { value: string; maxAge?: number };
// Minimal stand-in for the Route Handler `cookies()` jar: one entry per name,
// reads see earlier writes (like Next's ResponseCookies-backed jar).
let jar: Map<string, Cookie>;
let written: Map<string, Cookie>;
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (jar.has(n) ? { name: n, value: jar.get(n)!.value } : undefined),
    set: (n: string, value: string, opts: { maxAge?: number } = {}) => {
      const c = { value, maxAge: opts.maxAge };
      jar.set(n, c);
      written.set(n, c);
    },
    delete: (n: string) => {
      jar.delete(n);
      written.set(n, { value: "" });
    },
  }),
  headers: async () => new Headers(),
}));

const { GET } = await import("./route");

const withCookies = (cookies: Record<string, string>) => {
  jar = new Map(Object.entries(cookies).map(([k, v]) => [k, { value: v }]));
  written = new Map();
};
const backend = (impl: (url: string, init: RequestInit) => Promise<Response>) => {
  const fn = vi.fn(impl);
  vi.stubGlobal("fetch", fn);
  return fn;
};
const open = () => GET(new NextRequest("http://localhost/api/profile-complete"));
const target = (res: Response) => new URL(res.headers.get("location")!).pathname;
const profile = (s: unknown) => Response.json({ status: "OK", data: { profile_completion_status: s } });
const bearer = (init: RequestInit) => (init.headers as Record<string, string>).Authorization;

beforeEach(() => withCookies({}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("GET /api/profile-complete", () => {
  it("not onboarded (direct URL hit): flag false, back to /onboarding, tokens not promoted", async () => {
    withCookies({ access: "acc", refresh: "ref", profile_completed: "false" });
    backend(async () => profile("0"));
    const res = await open();
    expect(target(res)).toBe("/onboarding");
    expect(written.get("profile_completed")?.value).toBe("false");
    expect(written.has("access")).toBe(false);
  });

  it("clears a stale 'true' flag when the backend says not completed", async () => {
    withCookies({ access: "acc", profile_completed: "true" });
    backend(async () => profile(0));
    expect(target(await open())).toBe("/onboarding");
    expect(written.get("profile_completed")?.value).toBe("false");
  });

  it("logged out: never sets the flag and never calls the backend", async () => {
    const fn = backend(async () => profile("1"));
    expect(target(await open())).toBe("/onboarding");
    expect(written.size).toBe(0);
    expect(fn).not.toHaveBeenCalled();
  });

  it.each([
    ["backend error", async () => Response.json({}, { status: 500 })],
    ["network failure", async () => Promise.reject(new Error("offline"))],
    ["unreadable body", async () => new Response("not json", { status: 502 })],
  ])("%s: fails closed (no flag)", async (_label, impl) => {
    withCookies({ access: "acc" });
    backend(impl as () => Promise<Response>);
    expect(target(await open())).toBe("/onboarding");
    expect(written.has("profile_completed")).toBe(false);
  });

  it("5xx is retried once by the shared client", async () => {
    withCookies({ access: "acc", refresh: "ref" });
    let n = 0;
    const fn = backend(async () => (n++ === 0 ? new Response("", { status: 503 }) : profile("1")));
    expect(target(await open())).toBe("/home");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("a hanging backend times out (5 s, one retry) and fails closed", async () => {
    vi.useFakeTimers();
    withCookies({ access: "acc" });
    const fn = backend(
      (_url, init) =>
        new Promise((_, reject) =>
          init.signal!.addEventListener("abort", () => reject(new Error("aborted"))),
        ),
    );
    const pending = open();
    await vi.advanceTimersByTimeAsync(5000);
    expect(fn).toHaveBeenCalledTimes(2); // first attempt aborted → one retry
    await vi.advanceTimersByTimeAsync(5000);
    const res = await pending;
    expect(target(res)).toBe("/onboarding");
    expect(written.has("profile_completed")).toBe(false);
  });

  it.each(["1", 1])(
    "onboarding finished (status %s): flag set, tokens persisted, /home",
    async (s) => {
      withCookies({ access: "acc", refresh: "ref", profile_completed: "false" });
      const fn = backend(async () => profile(s));
      const res = await open();
      expect(target(res)).toBe("/home");
      expect(written.get("profile_completed")?.value).toBe("true");
      expect(written.get("access")?.value).toBe("acc");
      expect(written.get("access")?.maxAge).toBeGreaterThan(0); // persistent now
      expect(written.get("refresh")?.value).toBe("ref");
      expect(bearer(fn.mock.calls[0][1])).toBe("Bearer acc");
    },
  );

  it("expired access token: refreshes inline and re-issues the ROTATED pair", async () => {
    withCookies({ access: "old", refresh: "oldref", profile_completed: "false" });
    const fn = backend(async (url, init) => {
      if (url.endsWith("/api/mobile/auth/token/refresh")) {
        return Response.json({ data: { access_token: "new", refresh_token: "newref" } });
      }
      return bearer(init) === "Bearer new" ? profile("1") : new Response("{}", { status: 401 });
    });
    const res = await open();
    expect(target(res)).toBe("/home");
    expect(written.get("access")?.value).toBe("new");
    expect(written.get("refresh")?.value).toBe("newref");
    expect(written.get("access")?.maxAge).toBeGreaterThan(0);
    expect(fn).toHaveBeenCalledTimes(3); // 401 → refresh → retry
  });
});
