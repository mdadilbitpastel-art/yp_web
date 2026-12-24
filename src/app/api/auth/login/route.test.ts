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

  it("failed login: same answer for a wrong password and an unknown email, no cookies", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const wrong = await login({ status: "ERROR", message: "Invalid credentials." }, 400);
    const unknown = await login({ status: "ERROR", message: "Account Not Found" }, 404);
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(await unknown.json()).toEqual(await wrong.json());
    expect(wrong.cookies.getAll()).toEqual([]);
    expect(warn).toHaveBeenCalledWith("Login refused:", "404 Account Not Found");
    // Also when the refusal arrives as a 200.
    const in200 = await login({ status: "ERROR", message: "Account Not Found" }, 200);
    expect([in200.status, (await in200.json()).message]).toEqual([401, "Incorrect email or password."]);
  });

  it("backend unreachable: plain message, no technical text", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    const res = await POST(
      new NextRequest("http://localhost/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: "a@b.com", password: "x" }),
      }),
    );
    expect(res.status).toBe(500);
    expect((await res.json()).message).toBe("Unable to log in right now. Please try again.");
  });
});
