// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const m = vi.hoisted(() => ({
  push: vi.fn(), replace: vi.fn(), success: vi.fn(), error: vi.fn(), resend: vi.fn(), query: "",
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(m.query),
  useRouter: () => ({ push: m.push, replace: m.replace }),
}));
vi.mock("react-toastify", () => ({ toast: { success: m.success, error: m.error } }));
vi.mock("@/services/auth.services", () => ({ resendOtp: m.resend, resetPassword: vi.fn() }));
vi.mock("@/context/ThemeContext", () => ({ useTheme: () => ({ resolvedTheme: "dark" }) }));
vi.mock("./AuthBackground", () => ({ default: ({ children }: { children: React.ReactNode }) => children }));

import VerifyClient from "./VerifyClient";
import ResetPassword from "./ResetPassword";
import { clearPendingContact, savePendingContact } from "@/lib/pendingContact";

const LOGIN = "purpose=TWO_FACTOR&callbackUrl=%2Fjobs%2F1";
const MINUTE = 60_000;

function enterCode() {
  for (let i = 0; i < 6; i++) {
    fireEvent.change(document.getElementById(`otp-${i}`)!, { target: { value: String(i) } });
  }
  fireEvent.click(screen.getByRole("button", { name: "Verify Code" }));
}

let now: number;
beforeEach(() => {
  vi.clearAllMocks();
  m.query = LOGIN;
  sessionStorage.clear();
  clearPendingContact("verify");
  clearPendingContact("reset");
  savePendingContact("verify", { email: "username@example.com", userId: "u1" });
  now = 1_000_000;
  vi.spyOn(Date, "now").mockImplementation(() => now);
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ status: "FAILED" }, { status: 400 })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Verify Code", () => {
  it("wrong code: message, boxes cleared, stays on the page", async () => {
    render(<VerifyClient />);
    enterCode();
    await waitFor(() => expect(m.error).toHaveBeenCalledWith("The OTP is invalid or has expired"));
    expect((document.getElementById("otp-0") as HTMLInputElement).value).toBe("");
    expect(m.push).not.toHaveBeenCalled();
  });

  it("login code refused after 10 minutes: asks to log in again, keeps the return page", async () => {
    render(<VerifyClient />);
    now += 11 * MINUTE;
    enterCode();
    await waitFor(() => expect(m.push).toHaveBeenCalledWith("/auth?tab=login&callbackUrl=%2Fjobs%2F1"));
    expect(m.error).toHaveBeenCalledWith("Your verification code has expired. Please log in again.");
  });

  it("a sign-up code is not sent to Log in", async () => {
    m.query = "purpose=SIGNUP";
    render(<VerifyClient />);
    now += 11 * MINUTE;
    enterCode();
    await waitFor(() => expect(m.error).toHaveBeenCalledWith("The OTP is invalid or has expired"));
    expect(m.push).not.toHaveBeenCalled();
  });
});

it("Verify Code: shows the masked email, sends the stored user id", async () => {
  render(<VerifyClient />);
  expect(screen.getByText("use*****.com")).toBeTruthy();
  enterCode();
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  const body = JSON.parse(vi.mocked(fetch).mock.calls[0][1]!.body as string);
  expect(body).toEqual({ otp: "012345", user_id: "u1", purpose: "TWO_FACTOR" });
});

it.each([
  ["Verify Code", VerifyClient, "verify"],
  ["Reset Password", ResetPassword, "reset"],
] as const)("%s opens for a very short email", (_name, Page, flow) => {
  savePendingContact(flow, { email: "ab@example.com" });
  render(<Page />);
  expect(screen.getByText("a*.com")).toBeTruthy();
  expect(m.replace).not.toHaveBeenCalled();
});

it.each([
  ["Verify Code after Log in", VerifyClient, LOGIN, "/auth?tab=login&callbackUrl=%2Fjobs%2F1"],
  ["Verify Code after Sign up", VerifyClient, "purpose=SIGNUP", "/auth?tab=signup"],
  ["Reset Password", ResetPassword, "", "/auth/forgot-password"],
])("%s without a known contact goes back to the start", (_name, Page, query, start) => {
  clearPendingContact("verify");
  m.query = query;
  render(<Page />);
  expect(m.replace).toHaveBeenCalledWith(start);
  // Visible until the other page has loaded: "your" is not repeated.
  expect(document.body.textContent).toContain("sent on your contact for verification");
});

it("Reset Password: a refused resend shows the backend's reason and can be retried", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  m.resend.mockResolvedValue({ status: "ERROR", message: "Too many requests" });
  savePendingContact("reset", { email: "username@example.com", userId: "u1" });
  render(<ResetPassword />);
  const { act } = await import("@testing-library/react");
  for (let i = 0; i < 90; i++) act(() => void vi.advanceTimersByTime(1000));
  vi.useRealTimers();
  fireEvent.click(screen.getByRole("button", { name: "Resend OTP" }));
  await waitFor(() => expect(m.error).toHaveBeenCalledWith("Too many requests"));
  expect(m.resend).toHaveBeenCalledWith("FORGOT_PASSWORD", "email", "username@example.com", "u1");
  expect((screen.getByRole("button", { name: "Resend OTP" }) as HTMLButtonElement).disabled).toBe(false);
});
