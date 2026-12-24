// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const m = vi.hoisted(() => ({ replace: vi.fn(), status: "unauthenticated" }));
vi.mock("next/navigation", () => {
  const router = { replace: m.replace };
  return { useRouter: () => router };
});
vi.mock("next-auth/react", () => ({ useSession: () => ({ status: m.status }) }));

import { HAS_SESSION_QUERY_KEY } from "@/lib/queryKeys";
import { useHasSession } from "./useHasSession";
import { useRequireSession } from "./useRequireSession";

// The real session check runs; only the server's answer is faked.
async function visit(answer: () => Promise<Response>, cached?: boolean) {
  vi.stubGlobal("fetch", vi.fn(answer));
  const client = new QueryClient();
  if (cached !== undefined) client.setQueryData(HAS_SESSION_QUERY_KEY, cached);
  const { result } = renderHook(
    () => {
      useRequireSession();
      return useHasSession();
    },
    { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> },
  );
  await waitFor(() => expect(result.current.isFetching).toBe(false));
  return result.current;
}
const says = (authenticated: boolean) => async () => Response.json({ authenticated });

beforeEach(() => {
  m.replace.mockClear();
  m.status = "unauthenticated";
  window.history.replaceState(null, "", "/notifications");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("logged out: goes to Log in and keeps the page to return to", async () => {
  await visit(says(false));
  expect(m.replace).toHaveBeenCalledWith("/auth?tab=login&callbackUrl=%2Fnotifications");
});

it("logged in by email: stays, also when the old answer from before login is cached", async () => {
  await visit(says(true), false);
  expect(m.replace).not.toHaveBeenCalled();
});

it.each(["authenticated", "loading"])("social session %s: stays", async (status) => {
  m.status = status;
  await visit(says(false));
  expect(m.replace).not.toHaveBeenCalled();
});

it.each([
  ["502", async () => new Response("Bad gateway", { status: 502 })],
  ["HTML instead of JSON", async () => new Response("<html>")],
  ["lost connection", async () => { throw new TypeError("Failed to fetch"); }],
])("a failed check (%s) is not a logout", async (_name, answer) => {
  const first = await visit(answer);
  expect(first.data).toBeUndefined();
  cleanup();
  await visit(answer, false); // answer cached on /auth, before login
  expect(m.replace).not.toHaveBeenCalled();
});
