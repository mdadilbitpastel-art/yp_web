// @vitest-environment jsdom
import type React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useInfiniteQuery } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { UnauthenticatedError } from "@/lib/authError";

const service = vi.hoisted(() => ({
  addReaction: vi.fn(), repost: vi.fn(), addComment: vi.fn(), deleteComment: vi.fn(),
}));
vi.mock("react-toastify", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/services/feeds.services", () => service);

import { useAddComment, useAddReaction, useDeleteComment, useRepost } from "./feedMutations";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(cleanup);

const posts = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${i}`, activity: {}, shared_list: [],
    post_counter: { likes_count: "3", comments_count: "3", shares_count: "3" },
  }));

describe.each([
  ["like", useAddReaction, service.addReaction, { id: "p0", type: "like", action: "add" }, "likes_count", "4"],
  ["repost", useRepost, service.repost, { id: "p0", type: "repost", action: "add" }, "shares_count", "4"],
  ["comment", useAddComment, service.addComment, { id: "p0", body: "x" }, "comments_count", "4"],
  ["delete comment", useDeleteComment, service.deleteComment, { id: "k", action: "delete", feedId: "p0", removed: 2 }, "comments_count", "1"],
] as const)("%s: the loaded feed", (_name, useMutationHook, call, payload, counter, changed) => {
  /** A feed of 20 loaded pages that is on screen. */
  async function start() {
    const fetchPage = vi.fn(async ({ pageParam }: { pageParam: number }) => ({ data: { result: pageParam === 1 ? posts(10) : [] } }));
    const client = new QueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const feed = renderHook(() => useInfiniteQuery({
      queryKey: ["feeds", ""], queryFn: fetchPage, initialPageParam: 1,
      getNextPageParam: (_last, all) => all.length + 1,
    }), { wrapper });
    for (let i = 1; i <= 20; i++) {
      await waitFor(() => expect(feed.result.current.data?.pages).toHaveLength(i));
      if (i < 20) act(() => void feed.result.current.fetchNextPage());
    }
    fetchPage.mockClear();
    const viewer = renderHook(() => useMutationHook({ onUnauthenticated: vi.fn() }), { wrapper });
    const count = () => feed.result.current.data?.pages[0].data.result[0].post_counter[counter];
    return { client, fetchPage, feed, viewer, count };
  }

  it("is changed at once, and none of its pages is fetched again", async () => {
    call.mockResolvedValue({});
    const { client, fetchPage, viewer, count } = await start();
    await act(() => viewer.result.current.mutateAsync(payload as never));
    await waitFor(() => expect(count()).toBe(changed));
    expect(client.getQueryState(["feeds", ""])?.isInvalidated).toBe(true); // loaded again when next opened
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it("is put back when saving fails after the viewer was closed", async () => {
    let fail: (e: Error) => void = () => {};
    call.mockImplementation(() => new Promise((_, reject) => (fail = reject)));
    const { viewer, count } = await start();
    act(() => viewer.result.current.mutate(payload as never));
    await waitFor(() => expect(count()).toBe(changed));
    viewer.unmount();
    fail(new Error("Sorry"));
    await waitFor(() => expect(count()).toBe("3"));
  });

  it("keeps the change when a page asked for before it arrives later", async () => {
    call.mockResolvedValue({});
    const { client, fetchPage, feed, viewer } = await start();
    let answer: (v: never) => void = () => {};
    fetchPage.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    act(() => void feed.result.current.fetchNextPage());
    await act(() => viewer.result.current.mutateAsync(payload as never));
    await act(async () => answer({ data: { result: [] } } as never));
    // The cache itself: the screen follows a moment later.
    await waitFor(() => expect(client.isFetching()).toBe(0));
    const [first] = client.getQueryData<{ pages: { data: { result: ReturnType<typeof posts> } }[] }>(["feeds", ""])!.pages[0].data.result;
    expect(first.post_counter[counter]).toBe(changed);
  });
});

describe.each([
  ["like", useAddReaction, service.addReaction],
  ["repost", useRepost, service.repost],
  ["comment", useAddComment, service.addComment],
  ["delete comment", useDeleteComment, service.deleteComment],
])("%s", (_name, useMutationHook, call) => {
  function run(error: Error) {
    call.mockRejectedValue(error);
    const client = new QueryClient();
    client.setQueryData(["feeds", ""], "with the unsaved change");
    const onUnauthenticated = vi.fn();
    const { result } = renderHook(() => useMutationHook({ onUnauthenticated }), {
      wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    });
    act(() => result.current.mutate({} as never));
    return { client, onUnauthenticated };
  }

  it("session ended: opens the login prompt, reloads the feed, no toast", async () => {
    const { client, onUnauthenticated } = run(new UnauthenticatedError());
    await waitFor(() => expect(onUnauthenticated).toHaveBeenCalledTimes(1));
    expect(client.getQueryState(["feeds", ""])?.isInvalidated).toBe(true);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("any other failure: a toast, no login prompt", async () => {
    const { onUnauthenticated } = run(new Error("Sorry"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Sorry"));
    expect(onUnauthenticated).not.toHaveBeenCalled();
  });
});
