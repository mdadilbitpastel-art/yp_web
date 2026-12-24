// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
