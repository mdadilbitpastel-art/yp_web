import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "./proxy";

const jwt = (exp: number) => `h.${btoa(JSON.stringify({ exp }))}.s`;
const LIVE = jwt(Math.floor(Date.now() / 1000) + 3600);
const EXPIRED = jwt(1);

const visit = (path: string, cookie: string) =>
  proxy(
    new NextRequest(`http://localhost${path}`, {
      headers: { cookie: `profile_completed=true; ${cookie}` },
    }),
  );
const target = (res: Response) => {
  const location = res.headers.get("location");
  return location && new URL(location).pathname;
};
const stubRefresh = (ok: boolean) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      ok
        ? new Response("{}", { headers: { "set-cookie": "access=new; Path=/" } })
        : new Response("{}", { status: 401 }),
    ),
  );

afterEach(() => vi.unstubAllGlobals());

describe("proxy - /auth/verify", () => {
  it("logged in -> /home", async () => {
    expect(target(await visit("/auth/verify", `access=${LIVE}`))).toBe("/home");
  });

  it("logged in with an expired access token -> /home, keeping the new cookies", async () => {
    stubRefresh(true);
    const res = await visit("/auth/verify", `access=${EXPIRED}; refresh=r`);
    expect(target(res)).toBe("/home");
    expect(res.headers.get("set-cookie")).toContain("access=new");
  });

  it("expired access token: callbackUrl is still respected", async () => {
    stubRefresh(true);
    const res = await visit("/auth?callbackUrl=%2Fnotifications", "refresh=r");
    expect(target(res)).toBe("/notifications");
  });

  it("expired access token on a normal page is not redirected", async () => {
    stubRefresh(true);
    const res = await visit("/jobs", "refresh=r");
    expect(target(res)).toBeNull();
    expect(res.headers.get("set-cookie")).toContain("access=new");
  });

  it("opens while an OTP is pending", async () => {
    expect(target(await visit("/auth/verify", `access=${LIVE}; otp_pending=true`))).toBeNull();
  });

  it("opens for a logged-out user while an OTP is pending (signup / 2FA step)", async () => {
    expect(target(await visit("/auth/verify?purpose=SIGNUP", "otp_pending=true"))).toBeNull();
    stubRefresh(false);
    expect(target(await visit("/auth/verify", "refresh=dead; otp_pending=true"))).toBeNull();
  });

  it("logged out, no pending OTP -> Log in tab", async () => {
    const res = await visit("/auth/verify?email=a%40b.c&purpose=TWO_FACTOR", "");
    const url = new URL(res.headers.get("location")!);
    expect(url.pathname).toBe("/auth");
    expect(url.searchParams.get("tab")).toBe("login");
    // Contact details from the old URL are not carried over.
    expect(url.searchParams.get("email")).toBeNull();
  });

  it("logged out, no pending OTP: a safe callbackUrl is kept, an unsafe one dropped", async () => {
    const kept = await visit("/auth/verify?callbackUrl=%2Fnotifications", "");
    expect(new URL(kept.headers.get("location")!).searchParams.get("callbackUrl")).toBe(
      "/notifications",
    );
    const dropped = await visit("/auth/verify?callbackUrl=https%3A%2F%2Fevil.com", "");
    expect(new URL(dropped.headers.get("location")!).searchParams.get("callbackUrl")).toBeNull();
  });

  it("dead session, no pending OTP -> Log in tab and stale tokens cleared", async () => {
    stubRefresh(false);
    const res = await visit("/auth/verify", "refresh=dead");
    expect(target(res)).toBe("/auth");
    expect(res.headers.get("set-cookie")).toMatch(/refresh=;/);
  });

  it("other logged-out auth pages are unaffected", async () => {
    expect(target(await visit("/auth", ""))).toBeNull();
    expect(target(await visit("/auth?tab=signup", ""))).toBeNull();
    expect(target(await visit("/auth/forgot-password", ""))).toBeNull();
  });
});

// A signed-up account that has NOT finished onboarding: profile_completed is
// "false" (or absent). These visits bypass the `visit` helper because it always
// sends profile_completed=true.
const visitNotOnboarded = (path: string, cookie: string) =>
  proxy(
    new NextRequest(`http://localhost${path}`, {
      headers: { cookie: `profile_completed=false; ${cookie}` },
    }),
  );
const stubRefreshWith = (setCookie: string) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { headers: { "set-cookie": setCookie } })),
  );

describe("proxy - onboarding gate (not onboarded)", () => {
  const GATED = ["/profile/u1", "/home", "/jobs", "/events", "/jobs/123", "/company", "/"];

  it.each(GATED)("live session: %s -> /onboarding", async (path) => {
    expect(target(await visitNotOnboarded(path, `access=${LIVE}`))).toBe("/onboarding");
  });

  it("missing profile_completed cookie counts as not onboarded", async () => {
    const res = await proxy(
      new NextRequest("http://localhost/profile/u1", { headers: { cookie: `access=${LIVE}` } }),
    );
    expect(target(res)).toBe("/onboarding");
  });

  it.each(GATED)(
    "expired access token (refresh succeeds): %s -> /onboarding, keeping the new cookies",
    async (path) => {
      stubRefreshWith("access=new; Path=/, profile_completed=false; Path=/");
      const res = await visitNotOnboarded(path, `access=${EXPIRED}; refresh=r`);
      expect(target(res)).toBe("/onboarding");
      expect(res.headers.get("set-cookie")).toContain("access=new");
    },
  );

  it("refresh without a profile flag falls back to the request cookie", async () => {
    stubRefreshWith("access=new; Path=/");
    expect(target(await visitNotOnboarded("/home", "refresh=r"))).toBe("/onboarding");
  });

  it("refresh reporting the profile complete lets the page through", async () => {
    stubRefreshWith("access=new; Path=/, profile_completed=true; Path=/");
    expect(target(await visitNotOnboarded("/jobs", "refresh=r"))).toBeNull();
  });

  it("onboarding, its APIs and public pages stay reachable", async () => {
    for (const path of [
      "/onboarding",
      "/api/profile-complete",
      "/api/create-profile",
      "/api/checkphonenumberAvailability",
      "/api/auth/me",
      "/privacy-policy",
    ]) {
      expect(target(await visitNotOnboarded(path, `access=${LIVE}`))).toBeNull();
      stubRefreshWith("access=new; Path=/, profile_completed=false; Path=/");
      expect(target(await visitNotOnboarded(path, `access=${EXPIRED}; refresh=r`))).toBeNull();
      vi.unstubAllGlobals();
    }
  });

  it("onboarded users are not affected", async () => {
    expect(target(await visit("/profile/u1", `access=${LIVE}`))).toBeNull();
    expect(target(await visit("/home", `access=${LIVE}`))).toBeNull();
  });

  it("logged-out visitors can still browse public pages", async () => {
    expect(target(await visitNotOnboarded("/jobs", ""))).toBeNull();
  });
});

describe("proxy - refreshed cookies reach the handler", () => {
  it("rotated access / refresh / profile flag are forwarded on the request", async () => {
    stubRefreshWith(
      "access=new; Path=/; Expires=Wed, 21 Oct 2026 07:28:00 GMT, refresh=newref; Path=/, profile_completed=true; Path=/",
    );
    const res = await visitNotOnboarded("/api/profile-complete", `access=${EXPIRED}; refresh=r`);
    expect(target(res)).toBeNull();
    const forwarded = res.headers.get("x-middleware-request-cookie") ?? "";
    expect(forwarded).toContain("access=new");
    expect(forwarded).toContain("refresh=newref");
    expect(forwarded).toContain("profile_completed=true");
    expect(forwarded).not.toContain(EXPIRED);
    // The browser still gets the rotated cookies.
    expect(res.headers.get("set-cookie")).toContain("access=new");
  });
});
