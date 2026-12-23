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
