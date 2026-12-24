// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { type QueryClient, QueryClientProvider, QueryObserver, useQueryClient } from "@tanstack/react-query";

vi.mock("next-auth/react", () => ({
  signOut: vi.fn(async () => {}),
  useSession: () => ({ status: "unauthenticated" }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/services/profile.services", () => ({ getUserProfile: vi.fn() }));

import ReactQueryProvider, { createQueryClient } from "@/app/providers/ReactQueryProvider";
import { useAuthGate } from "@/app/hooks/useAuthGate";
import { UnauthenticatedError } from "./authError";
import { HAS_SESSION_QUERY_KEY, USER_PROFILE_QUERY_KEY } from "./queryKeys";
import { ensureValidToken } from "./tokenManager";

const stops: (() => void)[] = [];
beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  sessionStorage.setItem("yp:listing:job-list:state", "{}");
});
afterEach(() => {
  stops.splice(0).forEach((stop) => stop());
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const logIn = (client: QueryClient) => {
  client.setQueryData(HAS_SESSION_QUERY_KEY, true);
  client.setQueryData(USER_PROFILE_QUERY_KEY, { data: { id: 7 } });
  client.setQueryData(["blocked-users"], ["user A"]);
};
const expectForgotten = (client: QueryClient) => {
  expect(client.getQueryData(HAS_SESSION_QUERY_KEY)).toBe(false);
  expect(client.getQueryData(USER_PROFILE_QUERY_KEY)).toBeUndefined();
  expect(client.getQueryData(["blocked-users"])).toBeUndefined();
  expect(sessionStorage.getItem("yp:listing:job-list:state")).toBeNull();
};

it.each([200, 500])("a rejected refresh logs this tab out too (logout answers %s)", async (logout) => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) =>
    url.endsWith("has-session") ? Response.json({ authenticated: true })
      : url.endsWith("logout") ? new Response(null, { status: logout })
        : Response.json({ code: "REJECTED" }, { status: 401 })));
  const { result } = renderHook(() => useQueryClient(), { wrapper: ReactQueryProvider });
  const client = result.current;
  logIn(client);
  await expect(ensureValidToken()).rejects.toBeInstanceOf(UnauthenticatedError);
  expectForgotten(client);
});

it("on screen: reloaded in place, never emptied first; what needs a login is emptied", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ authenticated: false })));
  const client = createQueryClient();
  logIn(client);
  client.setQueryData(["feeds"], "liked by A");
  client.setQueryData(["my-bookings"], "A's");
  const seen: unknown[] = [];
  const feeds = new QueryObserver(client, { queryKey: ["feeds"], staleTime: Infinity, queryFn: async () => "anonymous" });
  const bookings = new QueryObserver(client, {
    queryKey: ["my-bookings"], staleTime: Infinity, retry: false,
    queryFn: async () => { throw new UnauthenticatedError(); },
  });
  stops.push(feeds.subscribe((r) => seen.push(r.data)), bookings.subscribe(() => {}));

  // The prompt opened by any refused action makes the tab check its session.
  const { result } = renderHook(() => useAuthGate(), {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
  act(() => result.current.openGate("like this post"));
  await waitFor(() => expect(client.getQueryData(["feeds"])).toBe("anonymous"));
  await waitFor(() => expect(client.getQueryData(["my-bookings"])).toBeUndefined());
  expect(seen).not.toContain(undefined);
  expectForgotten(client);
  expect(result.current.isAuthenticated).toBe(false);
});

it("a query refused for want of a login also triggers the check; a live session stays", async () => {
  const fetchMock = vi.fn(async () => Response.json({ authenticated: true }));
  vi.stubGlobal("fetch", fetchMock);
  const client = createQueryClient();
  logIn(client);
  stops.push(new QueryObserver(client, {
    queryKey: HAS_SESSION_QUERY_KEY, staleTime: Infinity,
    queryFn: async () => (await (await fetch("/api/auth/has-session")).json()).authenticated,
  }).subscribe(() => {}));
  const refused = () => client.fetchQuery({
    queryKey: ["x"], retry: false, queryFn: async () => { throw new UnauthenticatedError(); },
  }).catch(() => {});
  await refused();
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  expect(client.getQueryData(["blocked-users"])).toEqual(["user A"]);

  fetchMock.mockImplementation(async () => Response.json({ authenticated: false }));
  await refused();
  await waitFor(() => expectForgotten(client));
});
