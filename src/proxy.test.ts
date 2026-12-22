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

  it("opens for a logged-out user (signup / 2FA step) and for a dead session", async () => {
    expect(target(await visit("/auth/verify", ""))).toBeNull();
    stubRefresh(false);
    expect(target(await visit("/auth/verify", "refresh=dead"))).toBeNull();
  });
});
