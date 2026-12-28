// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";

const m = vi.hoisted(() => ({
  saved: vi.fn(),
  session: {} as { data?: boolean; isError?: boolean; isPaused?: boolean },
  check: vi.fn(),
}));
vi.mock("react-toastify", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/services/jobs.services", () => ({ fetchSavedJobs: m.saved }));
vi.mock("@/app/hooks/useHasSession", () => ({
  useHasSession: () => ({ ...m.session, refetch: m.check }),
}));

import { UnauthenticatedError } from "@/lib/authError";
import { useSavedJobs } from "./useSavedJobs";

let total = 0;
const pause = () => act(() => new Promise((r) => setTimeout(r, 50)));
const show = (isOpen: boolean, needsAllPages = false) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } });
  return renderHook(useSavedJobs, {
    initialProps: { isOpen, needsAllPages },
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
};

beforeEach(() => {
  vi.clearAllMocks();
  total = 95;
  m.session = { data: true };
  m.saved.mockImplementation(async ({ page, limit }) => ({
    result: Array.from({ length: total }, (_, i) => ({ id: `j${i}` })).slice((page - 1) * limit, page * limit),
    total_count: total,
  }));
});
afterEach(() => {
  cleanup();
  onlineManager.setOnline(true);
});

it("status: loading, failed, ready; the total only once it is known", async () => {
  m.session = {};
  const { result, rerender } = show(true);
  const now = () => [result.current.status, result.current.total];
  expect(now()).toEqual(["loading", undefined]);
  m.session = { isError: true };
  rerender({ isOpen: true, needsAllPages: false });
  expect(now()).toEqual(["failed", undefined]);
  result.current.retry();
  expect(m.check).toHaveBeenCalledTimes(1);

  m.saved.mockRejectedValueOnce(new Error("boom"));
  m.session = { data: true };
  rerender({ isOpen: true, needsAllPages: false });
  await waitFor(() => expect(result.current.error?.message).toBe("boom"));
  expect(now()).toEqual(["failed", undefined]);
  act(() => result.current.retry());
  await waitFor(() => expect(now()).toEqual(["ready", 95]));
});

it("a visitor has none; offline is a failure; a session that ended is neither", async () => {
  m.session = { data: false };
  expect(show(true).result.current).toMatchObject({ status: "ready", total: 0, jobs: [] });
  expect(m.saved).not.toHaveBeenCalled();

  m.session = { data: true };
  onlineManager.setOnline(false);
  await waitFor(() => expect(show(true).result.current.status).toBe("failed"));
  onlineManager.setOnline(true);

  const ended = show(true);
  await waitFor(() => expect(ended.result.current.status).toBe("ready"));
  m.session = { data: false };
  ended.rerender({ isOpen: true, needsAllPages: false });
  expect(ended.result.current).toMatchObject({ status: "signedOut", total: undefined });

  m.session = { data: true };
  m.saved.mockRejectedValue(new UnauthenticatedError("no"));
  const refused = show(true);
  await waitFor(() => expect(refused.result.current.status).toBe("signedOut"));
});

it("the whole list is loaded only while the tab is open, in one go; a refresh is one request", async () => {
  const { result, rerender } = show(false, true);
  await waitFor(() => expect(result.current.total).toBe(95));
  await pause();
  expect(m.saved.mock.calls).toEqual([[{ limit: 10, page: 1 }]]);

  rerender({ isOpen: true, needsAllPages: true });
  await waitFor(() => expect(result.current.jobs).toHaveLength(95));
  expect(m.saved.mock.calls.slice(1)).toEqual([[{ limit: 100, page: 1 }]]);

  // Something is saved while another tab is open: how many match is not known now.
  rerender({ isOpen: false, needsAllPages: true });
  expect(result.current).toMatchObject({ total: 95, hasMore: false });
  m.saved.mockClear();
  total = 96;
  act(() => result.current.refresh());
  await waitFor(() => expect(result.current.total).toBe(96));
  await pause();
  expect(result.current.hasMore).toBe(true);
  expect(m.saved.mock.calls).toEqual([[{ limit: 10, page: 1 }]]);
  rerender({ isOpen: true, needsAllPages: true });
  await waitFor(() => expect(result.current.jobs).toHaveLength(96));
});

it("leaving the tab after scrolling keeps the first page only", async () => {
  const { result, rerender } = show(true);
  await waitFor(() => expect(result.current.canLoadMore).toBe(true));
  await act(async () => { await result.current.loadMore(); });
  await waitFor(() => expect(result.current.jobs).toHaveLength(20));
  rerender({ isOpen: false, needsAllPages: false });
  await waitFor(() => expect(result.current.jobs).toHaveLength(10));
  expect(result.current.total).toBe(95);
});

it("Back from a job (a new mount on Saved) finds the whole list still there", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } });
  const options = {
    initialProps: { isOpen: true, needsAllPages: true },
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  };
  const first = renderHook(useSavedJobs, options);
  await waitFor(() => expect(first.result.current.jobs).toHaveLength(95));
  first.unmount();
  m.saved.mockClear();
  expect(renderHook(useSavedJobs, options).result.current.jobs).toHaveLength(95);
  await pause();
  expect(m.saved).not.toHaveBeenCalled();
});
