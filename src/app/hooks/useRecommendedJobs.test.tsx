// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";

const m = vi.hoisted(() => ({ recommended: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/services/jobs.services", () => ({ fetchRecomendedJobs: m.recommended }));

import { SAVE_JOB_MUTATION_KEY } from "@/lib/jobList";
import { useRecommendedJobs } from "./useRecommendedJobs";

let ids: string[] = [];
const pages = () => m.recommended.mock.calls.map(([payload]) => payload.page);
const pause = () => act(() => new Promise((r) => setTimeout(r, 50)));
const show = (isOpen: boolean, needsAllPages = false) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } });
  const view = renderHook(useRecommendedJobs, {
    initialProps: { isOpen, needsAllPages },
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
  return { client, ...view };
};

beforeEach(() => {
  vi.clearAllMocks();
  ids = Array.from({ length: 95 }, (_, i) => `j${i}`);
  m.recommended.mockImplementation(async ({ page, limit }) => ({
    result: ids.slice((page - 1) * limit, page * limit).map((id) => ({ id })),
    total_count: ids.length,
  }));
});
afterEach(() => {
  cleanup();
  onlineManager.setOnline(true);
});

it("a job that comes twice is shown and counted once, in the backend's order", async () => {
  ids = [...ids.slice(0, 11), "j0", "j11"];
  const { result } = show(true, true);
  await waitFor(() => expect(result.current.hasMore).toBe(false));
  await waitFor(() => expect(result.current.jobs).toHaveLength(12));
  expect(result.current.jobs.map(({ id }) => id)).toEqual(ids.filter((id, i) => ids.indexOf(id) === i));
  expect(result.current.total).toBe(12);
});

it("status: loading, failed, ready; offline is a failure without an error to name", async () => {
  m.recommended.mockRejectedValueOnce(new Error("boom"));
  const { result } = show(true);
  expect([result.current.status, result.current.total]).toEqual(["loading", undefined]);
  await waitFor(() => expect(result.current.status).toBe("failed"));
  expect(result.current.error?.message).toBe("boom");
  act(() => result.current.retry());
  await waitFor(() => expect(result.current.status).toBe("ready"));
  expect(result.current.total).toBe(95);

  onlineManager.setOnline(false);
  const offline = show(true);
  await waitFor(() => expect(offline.result.current.status).toBe("failed"));
  expect(offline.result.current.error).toBeNull();
});

it("narrowing 1,000 jobs: 10 requests, not 100; none again on the way back", async () => {
  ids = Array.from({ length: 1000 }, (_, i) => `j${i}`);
  const { client, result, rerender } = show(true, true);
  await waitFor(() => expect(result.current.jobs).toHaveLength(1000));
  expect(m.recommended.mock.calls.filter(([p]) => p.limit === 10)).toHaveLength(1);
  expect(m.recommended.mock.calls.filter(([p]) => p.limit === 100)).toHaveLength(10);

  rerender({ isOpen: false, needsAllPages: true });
  client.setQueryData(["recommended-jobs-top", { limit: 3, page: 1 }], {});
  m.recommended.mockClear();
  act(() => result.current.refresh());
  rerender({ isOpen: true, needsAllPages: true });
  expect(result.current.jobs).toHaveLength(1000);
  await pause();
  expect(m.recommended.mock.calls).toEqual([[{ limit: 10, page: 1 }]]);
  expect(client.getQueryState(["recommended-jobs-top", { limit: 3, page: 1 }])?.isInvalidated).toBe(true);
});

it("opening the tab shows what the backend suggests now", async () => {
  const { result } = show(false);
  await waitFor(() => expect(result.current.total).toBe(95));
  ids = ["new"];
  act(() => result.current.refresh());
  await waitFor(() => expect(result.current.jobs).toEqual([{ id: "new" }]));
});

it("a backend that caps the page size still gives the whole list", async () => {
  const real = m.recommended.getMockImplementation()!;
  m.recommended.mockImplementation(async ({ page, limit }) => real({ page, limit: Math.min(limit, 50) }));
  const { result } = show(true, true);
  await waitFor(() => expect(result.current.jobs).toHaveLength(95));
  expect(m.recommended.mock.calls.filter(([p]) => p.limit === 100)).toHaveLength(2);
});

it("no full list when the loaded pages are everything", async () => {
  ids = ids.slice(0, 10);
  const { result } = show(true, true);
  await waitFor(() => expect(result.current.jobs).toHaveLength(10));
  await pause();
  expect(m.recommended.mock.calls).toEqual([[{ limit: 10, page: 1 }]]);
});

it("a full list that fails: what is loaded stays, and it can be retried", async () => {
  const { result, rerender } = show(true);
  await waitFor(() => expect(result.current.status).toBe("ready"));
  m.recommended.mockRejectedValueOnce(new Error("boom"));
  rerender({ isOpen: true, needsAllPages: true });
  await waitFor(() => expect(result.current.moreFailed).toBe(true));
  expect(result.current).toMatchObject({ status: "ready", hasMore: true, isIncomplete: false });
  expect(result.current.error?.message).toBe("boom");
  expect(result.current.jobs).toHaveLength(10);
  act(() => result.current.retry());
  await waitFor(() => expect(result.current.jobs).toHaveLength(95));
  expect(result.current.moreFailed).toBe(false);
});

it("no refresh while a save is running: it would bring the old bookmark back", async () => {
  const { client, result } = show(true);
  await waitFor(() => expect(result.current.status).toBe("ready"));
  void client.getMutationCache()
    .build(client, { mutationKey: SAVE_JOB_MUTATION_KEY, mutationFn: () => new Promise(() => {}) })
    .execute(undefined);
  act(() => result.current.refresh());
  await pause();
  expect(pages()).toEqual([1]);
});
