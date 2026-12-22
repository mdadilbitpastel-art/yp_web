// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const m = vi.hoisted(() => ({
  replace: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  query: "",
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(m.query),
  useRouter: () => ({ replace: m.replace, push: vi.fn() }),
  usePathname: () => "/auth",
}));
vi.mock("react-toastify", () => ({ toast: { success: m.success, error: m.error } }));

import LoginPage from "./Login";

function submit(data: unknown) {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ status: "OK", data })));
  render(<LoginPage />);
  fireEvent.change(screen.getByPlaceholderText("Email"), {
    target: { name: "email", value: "ann@example.com" },
  });
  fireEvent.change(screen.getByPlaceholderText("Password"), {
    target: { name: "password", value: "Valid#Pass1" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Log in" }));
}

beforeEach(() => {
  m.query = "";
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const session = { access_token: "a", refresh_token: "r" };
const done = { profile_completion_status: "1" };

describe("Login - where a successful login goes", () => {
  it.each([
    ["verification_status false", { ...session, verification_status: false, user: done }],
    ["verification_status missing", { ...session, user: done }],
    ["verification_status null", { ...session, verification_status: null, user: done }],
    ["numeric profile status", { ...session, user: { profile_completion_status: 1 } }],
  ])("tokens issued (%s) -> /home, never the OTP page", async (_name, data) => {
    submit(data);
    await waitFor(() => expect(m.replace).toHaveBeenCalled());
    expect(m.replace.mock.calls).toEqual([["/home"]]);
  });

  it("returns to callbackUrl after login", async () => {
    m.query = "callbackUrl=%2Fnotifications";
    submit({ ...session, user: done });
    await waitFor(() => expect(m.replace.mock.calls).toEqual([["/notifications"]]));
  });

  it("unfinished profile -> /onboarding", async () => {
    submit({ ...session, user: { profile_completion_status: "0" } });
    await waitFor(() => expect(m.replace.mock.calls).toEqual([["/onboarding"]]));
  });

  it("OTP required -> /auth/verify", async () => {
    submit({ verification_status: true, user: { id: "u1" } });
    await waitFor(() => expect(m.replace).toHaveBeenCalled());
    const url = new URL(m.replace.mock.calls[0][0], "http://x");
    expect(url.pathname).toBe("/auth/verify");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      email: "ann@example.com",
      uid: "u1",
      purpose: "TWO_FACTOR",
    });
  });

  it("neither tokens nor an OTP request -> error, no redirect", async () => {
    submit({ user: { id: "u1" } });
    await waitFor(() => expect(m.error).toHaveBeenCalled());
    expect(m.replace).not.toHaveBeenCalled();
    expect(m.success).not.toHaveBeenCalled();
  });
});
