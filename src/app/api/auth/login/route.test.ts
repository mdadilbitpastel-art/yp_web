import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";

// The backend is always mocked: these tests never reach a real server.
function login(data: unknown, status = 200) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(data, { status })),
  );
  return POST(
    new NextRequest("http://localhost/api/auth/login", {
      method: "POST",
      headers: { cookie: "otp_pending=true" },
      body: JSON.stringify({ email: "a@b.com", password: "x" }),
    }),
  );
}

afterEach(() => vi.unstubAllGlobals());

const tokens = { access_token: "acc", refresh_token: "ref" };

describe("POST /api/auth/login - otp_pending", () => {
  it("finished login: sets the session and clears a leftover otp_pending", async () => {
    const res = await login({
      data: {
        ...tokens,
        verification_status: false,
        user: { profile_completion_status: "1", is_2fa_enabled: false },
      },
    });
    expect(res.cookies.get("access")?.value).toBe("acc");
    expect(res.cookies.get("otp_pending")?.value).toBe("");
  });

  it("does not mark an OTP pending when tokens were issued to a 2FA account", async () => {
    const res = await login({
      data: { ...tokens, user: { profile_completion_status: "1", is_2fa_enabled: true } },
    });
    expect(res.cookies.get("otp_pending")?.value).toBe("");
  });

  it("OTP required: sets otp_pending and no session", async () => {
    const res = await login({ data: { verification_status: true, user: { id: "u1" } } });
    expect(res.cookies.get("otp_pending")?.value).toBe("true");
    expect(res.cookies.get("access")).toBeUndefined();
  });

  it("failed login: passes the error through without touching cookies", async () => {
    const res = await login({ status: "ERROR", message: "Invalid credentials." }, 400);
    expect(res.status).toBe(400);
    expect(res.cookies.getAll()).toEqual([]);
  });
});
