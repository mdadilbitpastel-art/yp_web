// @vitest-environment jsdom
// Saving on a job page and on a company page: the lists of /jobs must know it.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const m = vi.hoisted(() => ({ save: vi.fn(), unsave: vi.fn(), openGate: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/context/ThemeContext", () => ({ useTheme: () => ({ resolvedTheme: "dark" }) }));
vi.mock("@/lib/tokenManager", () => ({ ensureValidToken: vi.fn() }));
vi.mock("@/app/hooks/useApplyGate", () => ({ useApplyGate: () => ({ gateModal: null }) }));
vi.mock("@/app/hooks/useAuthGate", () => ({
  useAuthGate: () => ({
    ensureAuthed: (_: string, go: () => void) => go(),
    openGate: m.openGate,
    gateModal: null,
  }),
}));
const job = (id: string) => ({
  id, title: `Job ${id}`, company_id: "c1", company_name: "Acme", saved_jobs: "0",
});
vi.mock("@/services/jobs.services", () => ({
  saveJob: m.save,
  unsaveJob: m.unsave,
  applyJob: vi.fn(),
  fetchJobDetails: vi.fn(async () => ({ data: job("a") })),
  fetchSimilarJobs: vi.fn(async () => ({ jobs: [job("b")] })),
  fetchCompanyJobs: vi.fn(async () => ({ jobs: [job("a"), job("b")], count: 2 })),
}));

import { SAVE_JOB_MUTATION_KEY } from "@/lib/jobList";
import { toast } from "react-toastify";
import JobDetails from "@/components/jobs/JobDetails";
import BottomTabSection from "@/components/company/BottomTabSection";

const LIST = ["jobs", { search: "" }];
let client: QueryClient;
const flags = () =>
  client.getQueryData<{ pages: { data: { result: { saved_jobs: string }[] } }[] }>(LIST)!
    .pages[0].data.result.map((row) => row.saved_jobs);
const show = (page: React.ReactNode) =>
  render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } });
  client.setQueryData(LIST, { pages: [{ data: { result: [job("a"), job("b")], total_count: 2 } }] });
  m.save.mockResolvedValue({});
  m.unsave.mockResolvedValue({});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("job page: the lists know a save that is still running, and one click sends one request", async () => {
  let finish = () => {};
  m.save.mockImplementation(() => new Promise<void>((done) => { finish = done; }));
  show(<JobDetails jobId="a" />);
  const button = await screen.findByRole("button", { name: "Save Job" });
  fireEvent.click(button);
  fireEvent.click(button);
  await waitFor(() => expect(flags()).toEqual(["1", "0"]));
  expect(client.isMutating({ mutationKey: SAVE_JOB_MUTATION_KEY })).toBe(1);
  await act(async () => finish());
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Job saved successfully!"));
  expect(m.save).toHaveBeenCalledTimes(1);
});

it("job page: a failed save of a similar job is undone there and in the lists", async () => {
  m.save.mockRejectedValue(new Error("boom"));
  show(<JobDetails jobId="a" />);
  await screen.findByText("Job b");
  fireEvent.click(screen.getByRole("button", { name: "Save job" }));
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Failed to save job"));
  expect(screen.getByRole("button", { name: "Save job" })).toBeTruthy();
  expect(flags()).toEqual(["0", "0"]);
});

it("company page: save and unsave reach the Jobs lists", async () => {
  show(<BottomTabSection companyId="c1" />);
  const [first] = await screen.findAllByRole("button", { name: "Save job" });
  fireEvent.click(first);
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Job saved successfully!"));
  expect(flags()).toEqual(["1", "0"]);
  fireEvent.click(await screen.findByRole("button", { name: "Remove from saved" }));
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Job removed successfully!"));
  expect(flags()).toEqual(["0", "0"]);
  expect(m.unsave).toHaveBeenCalledWith({ id: "a" });
});
