// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";

const m = vi.hoisted(() => ({ follow: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/context/ThemeContext", () => ({ useTheme: () => ({ resolvedTheme: "dark" }) }));
vi.mock("@/lib/tokenManager", () => ({ ensureValidToken: vi.fn() }));
vi.mock("@/app/hooks/useCompanyEvents", () => ({ useCompanyEvents: () => ({ events: [] }) }));
vi.mock("@/app/hooks/useAuthGate", () => ({
  useAuthGate: () => ({
    ensureAuthed: (_: string, go: () => void) => go(),
    openGate: vi.fn(),
    gateModal: null,
  }),
}));
vi.mock("@/services/jobs.services", () => ({ fetchCompanyJobs: vi.fn(async () => ({ jobs: [] })) }));
vi.mock("@/services/company.services", () => ({ followCompany: m.follow }));

import { toast } from "react-toastify";
import CompanyInfo from "./CompanyInfo";

const DETAILS = ["company-details", "a"];
let client: QueryClient;
let onServer: boolean;
const Page = () => {
  const { data } = useQuery({
    queryKey: DETAILS,
    queryFn: async () => ({ data: { id: "a", name: "Acme", follow_status: onServer } }),
  });
  return data ? <CompanyInfo companyDetails={data.data} /> : null;
};
const show = async (following: boolean) => {
  onServer = following;
  render(<QueryClientProvider client={client}><Page /></QueryClientProvider>);
  fireEvent.click(await screen.findByRole("button", { name: following ? "Unfollow" : "Follow" }));
};
const inPopup = (name: string) =>
  screen.getByText("Are you sure?").parentElement!.querySelectorAll("button")[
    ["close", "Cancel", "Unfollow"].indexOf(name)
  ];
const list = () => client.getQueryData<{ result: { id: string }[] }>(["followings-all"])!.result;

beforeEach(() => {
  vi.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(["followings-all"], { result: [{ id: "a" }, { id: "b" }], total_count: 2 });
  client.setQueryData(["followings-count"], { total_count: 2 });
  m.follow.mockImplementation(async () => { onServer = !onServer; });
});
afterEach(cleanup);

it("Cancel keeps following", async () => {
  await show(true);
  expect(screen.getByText("Confirmation")).toBeTruthy();
  fireEvent.click(inPopup("Cancel"));
  expect(m.follow).not.toHaveBeenCalled();
  expect(list()).toHaveLength(2);
});

it("Unfollow: gone from the Following tab before it loads again, also after a double click", async () => {
  m.follow.mockImplementation(async () => {
    await new Promise((done) => setTimeout(done, 100));
    onServer = false;
  });
  await show(true);
  const confirm = inPopup("Unfollow");
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(await screen.findByRole("button", { name: "Unfollowing..." })).toBeTruthy();
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Successfully unfollowed company"));
  // The pop-up is still fading out: a late click must not follow again.
  await screen.findByRole("button", { name: "Follow" });
  fireEvent.click(confirm);
  expect(m.follow.mock.calls).toEqual([[{ company_id: "a" }]]);
  expect(list()).toEqual([{ id: "b" }]);
  expect(client.getQueryData(["followings-count"])).toEqual({ total_count: 1 });
  expect(client.getQueryState(["followings-all"])?.isInvalidated).toBe(true);
});

it("a failed unfollow changes nothing", async () => {
  m.follow.mockRejectedValue(new Error("boom"));
  await show(true);
  fireEvent.click(inPopup("Unfollow"));
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Failed to update follow status"));
  expect(await screen.findAllByRole("button", { name: "Unfollow" })).toBeTruthy();
  expect(list()).toHaveLength(2);
  expect(client.getQueryData(["followings-count"])).toEqual({ total_count: 2 });
});

it("Follow: says so, and has the Following tab loaded again", async () => {
  await show(false);
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Successfully followed company"));
  expect(client.getQueryData(["followings-count"])).toEqual({ total_count: 3 });
  expect(client.getQueryState(["followings-all"])?.isInvalidated).toBe(true);
});
