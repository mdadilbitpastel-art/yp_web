// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryObserver } from "@tanstack/react-query";

const signOut = vi.hoisted(() => vi.fn());
vi.mock("next-auth/react", () => ({ signOut }));

import { endSession, onLogoutInOtherTab } from "./logoutSync";
import { logoutEverywhere } from "./logout";
import { HAS_SESSION_QUERY_KEY, USER_PROFILE_QUERY_KEY } from "./queryKeys";
import { createQueryClient, forgetSession } from "@/app/providers/ReactQueryProvider";

// A second BroadcastChannel object stands in for another tab.
const otherTab = new BroadcastChannel("yp-logout");
const settle = () => new Promise((r) => setTimeout(r, 50));
const LISTING = "yp:listing:job-list:state";
const AI_DRAFT = "yp_ai_summary_session::7";

let heard: ReturnType<typeof vi.fn<() => void>>;
beforeEach(() => {
  heard = vi.fn<() => void>();
  otherTab.onmessage = heard;
  signOut.mockReset().mockResolvedValue(undefined);
  sessionStorage.setItem(LISTING, "{}");
  localStorage.setItem(AI_DRAFT, "{}");
});
afterEach(() => {
  otherTab.onmessage = null;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const server = (status: number) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status })));

describe("endSession", () => {
  it("tells the other tabs, not its own", async () => {
    server(200);
    const own = vi.fn();
    const stop = onLogoutInOtherTab(own);
    await endSession();
    await vi.waitFor(() => expect(heard).toHaveBeenCalledTimes(1));
    expect(own).not.toHaveBeenCalled();
    stop();
  });

  it("a failed logout throws and tells nobody", async () => {
    server(500);
    await expect(endSession()).rejects.toThrow("Logout failed");
    await settle();
    expect(heard).not.toHaveBeenCalled();
  });
});

describe("logoutEverywhere", () => {
  it("clears the cache and saved state, signs out and tells the other tabs", async () => {
    server(200);
    const client = createQueryClient();
    client.setQueryData(["blocked-users"], ["A"]);
    await logoutEverywhere(client);
    expect(client.getQueryCache().getAll()).toEqual([]);
    expect([sessionStorage.getItem(LISTING), localStorage.getItem(AI_DRAFT)]).toEqual([null, null]);
    expect(signOut).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(heard).toHaveBeenCalledTimes(1));
  });

  it("server failure: throws with nothing cleared, unless the account is already gone", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    server(500);
    const client = createQueryClient();
    client.setQueryData(["blocked-users"], ["A"]);
    await expect(logoutEverywhere(client)).rejects.toThrow();
    expect(client.getQueryData(["blocked-users"])).toEqual(["A"]);

    await logoutEverywhere(client, { force: true });
    expect(client.getQueryData(["blocked-users"])).toBeUndefined();
    await vi.waitFor(() => expect(heard).toHaveBeenCalledTimes(1));
  });
});

describe("a logout in another tab", () => {
  it("leaves nothing of the previous user, whatever the query is called", async () => {
    const client = createQueryClient();
    client.setQueryData(HAS_SESSION_QUERY_KEY, true);
    client.setQueryData(USER_PROFILE_QUERY_KEY, { data: { id: 7 } });
    const PRIVATE = [["blocked-users"], ["saved-jobs"], ["notifications", { tab: "all" }], ["added-next-year"]];
    for (const key of PRIVATE) client.setQueryData(key, ["user A"]);

    const stop = onLogoutInOtherTab(() => forgetSession(client));
    otherTab.postMessage("logout");
    await vi.waitFor(() => expect(client.getQueryData(HAS_SESSION_QUERY_KEY)).toBe(false));
    for (const key of [...PRIVATE, USER_PROFILE_QUERY_KEY]) {
      expect(client.getQueryData(key), String(key[0])).toBeUndefined();
    }
    expect([sessionStorage.getItem(LISTING), localStorage.getItem(AI_DRAFT)]).toEqual([null, null]);
    stop();
  });

  it("reloads what is on screen; a mounted but disabled query is emptied and not fetched", async () => {
    const client = createQueryClient();
    client.setQueryData(["feeds"], "liked by A");
    client.setQueryData(["blocked-users"], "A's list");
    const privateFn = vi.fn(async () => "x");
    const feeds = new QueryObserver(client, {
      queryKey: ["feeds"], queryFn: async () => "anonymous feed",
    });
    const blocked = new QueryObserver(client, {
      queryKey: ["blocked-users"], queryFn: privateFn, enabled: false,
    });
    const stops = [feeds.subscribe(() => {}), blocked.subscribe(() => {})];
    forgetSession(client);
    expect(blocked.getCurrentResult().data).toBeUndefined();
    await vi.waitFor(() => expect(feeds.getCurrentResult().data).toBe("anonymous feed"));
    expect(privateFn).not.toHaveBeenCalled();
    stops.forEach((stop) => stop());
  });
});
