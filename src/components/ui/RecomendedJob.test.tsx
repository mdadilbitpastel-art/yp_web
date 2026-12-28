// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const m = vi.hoisted(() => ({ save: vi.fn(async () => {}), unsave: vi.fn(async () => {}) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/context/ThemeContext", () => ({ useTheme: () => ({ resolvedTheme: "dark" }) }));
vi.mock("@/app/hooks/useApplyGate", () => ({ useApplyGate: () => ({ gateModal: null }) }));
vi.mock("@/app/hooks/useAuthGate", () => ({
  useAuthGate: () => ({
    ensureAuthed: (_: string, go: () => void) => go(),
    openGate: vi.fn(),
    gateModal: null,
  }),
}));
vi.mock("@/services/jobs.services", () => ({
  saveJob: m.save,
  unsaveJob: m.unsave,
  applyJob: vi.fn(),
  fetchSavedJobs: vi.fn(async () => ({ result: [], total_count: 0 })),
}));

import RecomendedJob from "./RecomendedJob";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("a save on Home shows in the lists that the Recommended tab has cached", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  const job = { id: "j1", title: "Audit job", company_name: "Acme", saved_jobs: "0" };
  const client = new QueryClient();
  const keys = [["recommended-jobs"], ["recommended-jobs", "all"]];
  keys.forEach((key) => client.setQueryData(key, { pages: [{ result: [job], total_count: 1 }] }));
  render(
    <QueryClientProvider client={client}>
      <RecomendedJob filteredTopPicksJobs={[job]} isLoading={false} isAnonymous={false} />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: /save/i }));
  await waitFor(() => expect(m.save).toHaveBeenCalledWith({ id: "j1" }));
  for (const key of keys) {
    await waitFor(() =>
      expect(client.getQueryData(key)).toEqual({ pages: [{ result: [{ ...job, saved_jobs: "1" }], total_count: 1 }] }));
  }
});
