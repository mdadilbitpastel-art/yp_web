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
import { NO_INTERNET_MESSAGE } from "@/lib/networkError";
import { readPendingContact } from "@/lib/pendingContact";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const client = new QueryClient();
const renderLogin = () =>
  render(<QueryClientProvider client={client}><LoginPage /></QueryClientProvider>);

function submit(data: unknown) {
  submitWith(vi.fn(async () => Response.json({ status: "OK", data })));
}

function submitWith(fetchMock: ReturnType<typeof vi.fn>) {
  vi.stubGlobal("fetch", fetchMock);
  renderLogin();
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
  vi.restoreAllMocks();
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
    // The email stays out of the address bar, history and logs.
    expect(url.search).toBe("?purpose=TWO_FACTOR");
    expect(readPendingContact("verify")).toEqual({ email: "ann@example.com", userId: "u1" });
  });

  it("forgets the data of whoever used this tab before", async () => {
    client.setQueryData(["blocked-users"], ["user A"]);
    submit({ ...session, user: done });
    await waitFor(() => expect(m.replace).toHaveBeenCalled());
    expect(client.getQueryData(["blocked-users"])).toBeUndefined();
  });

  it("neither tokens nor an OTP request -> error, no redirect", async () => {
    submit({ user: { id: "u1" } });
    await waitFor(() => expect(m.error).toHaveBeenCalled());
    expect(m.replace).not.toHaveBeenCalled();
    expect(m.success).not.toHaveBeenCalled();
  });
});

describe("Login - no internet connection", () => {
  const expectFormIntact = () => {
    expect((screen.getByPlaceholderText("Email") as HTMLInputElement).value).toBe("ann@example.com");
    expect((screen.getByPlaceholderText("Password") as HTMLInputElement).value).toBe("Valid#Pass1");
  };

  it("offline -> clear message, nothing sent, form kept", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const fetchMock = vi.fn();
    submitWith(fetchMock);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(m.error.mock.calls).toEqual([[NO_INTERNET_MESSAGE, expect.anything()]]);
    expectFormIntact();
  });

  it("connection drops during the request -> same message, form kept", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    submitWith(vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await waitFor(() =>
      expect(m.error.mock.calls).toEqual([[NO_INTERNET_MESSAGE, expect.anything()]]),
    );
    expectFormIntact();
  });
});

describe("Login - refused login and field checks", () => {
  const value = (name: string) => (screen.getByPlaceholderText(name) as HTMLInputElement).value;

  it("shows the message and keeps what was typed", async () => {
    submitWith(vi.fn(async () =>
      Response.json({ message: "Incorrect email or password." }, { status: 401 })));
    await waitFor(() => expect(m.error).toHaveBeenCalledWith("Incorrect email or password."));
    expect([value("Email"), value("Password")]).toEqual(["ann@example.com", "Valid#Pass1"]);
    expect((screen.getByRole("button", { name: "Log in" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("a submit before the page is ready can't put the password in the URL", () => {
    renderLogin();
    expect(document.querySelector("form")!.method).toBe("post");
  });

  it("clicking again before and after success starts only one login", async () => {
    const fetchMock = vi.fn(async () => Response.json({ data: { ...session, user: done } }));
    submitWith(fetchMock);
    const button = document.querySelector<HTMLButtonElement>("button[type=submit]")!;
    fireEvent.click(button);
    await waitFor(() => expect(m.replace).toHaveBeenCalled());
    fireEvent.click(button);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["", "Email is required"],
    ["abc", "Please enter a valid email address"],
    ["a@b", "Please enter a valid email address"],
    ["user@Gmail.com", "Email domain must be lowercase"],
    ["user@site.online", null],
  ])("email %j -> %s", (email, message) => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    renderLogin();
    fireEvent.change(screen.getByPlaceholderText("Email"), { target: { name: "email", value: email } });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { name: "password", value: "Valid#Pass1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    if (message) expect(screen.getByText(message)).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(message ? 0 : 1);
  });
});
