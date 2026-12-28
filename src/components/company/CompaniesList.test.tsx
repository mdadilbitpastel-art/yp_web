// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";

const m = vi.hoisted(() => ({
  list: vi.fn(),
  follow: vi.fn(),
  followings: vi.fn(),
  openGate: vi.fn(),
  push: vi.fn(),
  gated: false,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: m.push }) }));
vi.mock("next/link", () => ({
  default: ({ prefetch: _, ...a }: { prefetch?: boolean } & React.ComponentProps<"a">) => (
    <a {...a} onClick={(e) => { e.preventDefault(); a.onClick?.(e); }} />
  ),
}));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/context/ThemeContext", () => ({ useTheme: () => ({ resolvedTheme: "dark" }) }));
vi.mock("../commonUI/ProfileCardsmall", () => ({ default: () => null }));
vi.mock("@/lib/tokenManager", () => ({ ensureValidToken: vi.fn() }));
vi.mock("@/app/hooks/useUserProfile", () => ({ useUserProfile: () => ({}) }));
vi.mock("@/app/hooks/useHasSession", () => ({ useHasSession: () => ({ data: true }) }));
vi.mock("@/app/hooks/useAuthGate", () => ({
  useAuthGate: () => ({
    ensureAuthed: (_: string, go: () => void) => (m.gated ? m.openGate() : go()),
    openGate: m.openGate,
    gateModal: null,
  }),
}));
vi.mock("@/services/jobs.services", () => ({
  fetchFilterList: vi.fn(async () => ({
    data: { industry: [{ id: 1, name: "Food" }, { id: 2, name: "Media" }, { id: 3, name: "Law" }] },
  })),
}));
vi.mock("@/services/company.services", () => ({
  fetchCompaniesList: m.list,
  followCompany: m.follow,
  fetchFollowings: m.followings,
}));

import { toast } from "react-toastify";
import { UnauthenticatedError } from "@/lib/authError";
import CompaniesList from "./CompaniesList";

type Payload = { page: number; limit: number; search_text: string; industry_id?: string };
const following = new Set<string>();
const TOTAL = 25;
const answer = ({ page, limit, search_text }: Payload) => {
  const all = Array.from({ length: TOTAL }, (_, i) => ({
    id: `c${i}`,
    name: `Company ${String(TOTAL - i).padStart(2, "0")}`,
    follow_status: following.has(`c${i}`),
  })).filter((c) => c.name.toLowerCase().includes(search_text.toLowerCase()));
  return { result: all.slice((page - 1) * limit, page * limit), total_count: all.length };
};

let reachEnd: (() => void)[] = [];
const scrollToEnd = () => act(async () => reachEnd.forEach((seen) => seen()));
const show = () => render(
  <QueryClientProvider client={new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 60_000 }, mutations: { networkMode: "always" } },
  })}>
    <CompaniesList />
  </QueryClientProvider>,
);
const cards = () => screen.queryAllByRole("heading", { level: 3 }).map((h) => h.textContent);
const button = (company: string) =>
  within(screen.getByText(company).closest("[class*=jobListing_job_item_main]") as HTMLElement)
    .getByRole("button");
const search = (text: string) =>
  fireEvent.change(screen.getByPlaceholderText("Search"), { target: { value: text } });
const togglePanel = () =>
  fireEvent.click(screen.getByRole("button", { name: /^Filter and sort/ }));

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  following.clear();
  m.gated = false;
  reachEnd = [];
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("IntersectionObserver", class {
    seen: () => void;
    constructor(seen: (e: { isIntersecting: boolean }[]) => void) {
      this.seen = () => seen([{ isIntersecting: true }]);
    }
    observe() { reachEnd.push(this.seen); }
    disconnect() { reachEnd = reachEnd.filter((s) => s !== this.seen); }
  });
  m.list.mockImplementation(async (p: Payload) => answer(p));
  m.followings.mockImplementation(async () => ({ result: [], total_count: following.size }));
  m.follow.mockImplementation(async ({ company_id }) => { following.add(company_id); });
});
afterEach(() => { cleanup(); onlineManager.setOnline(true); vi.unstubAllGlobals(); });

describe("Company page, All tab", { timeout: 20_000 }, () => {
  it("loads 10 at a time until the end, without duplicates", async () => {
    show();
    await screen.findByText("Company 25");
    expect(cards()).toHaveLength(10);
    await scrollToEnd();
    await waitFor(() => expect(cards()).toHaveLength(20));
    await scrollToEnd();
    await waitFor(() => expect(cards()).toHaveLength(25));
    expect(new Set(cards()).size).toBe(25);
    expect(reachEnd).toHaveLength(0);
    expect(m.list).toHaveBeenCalledTimes(3);
  });

  it("a failed next page keeps the list, does not loop, and can be retried", async () => {
    show();
    await screen.findByText("Company 25");
    m.list.mockRejectedValueOnce(new Error("Failed to fetch companies list"));
    await scrollToEnd();
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(screen.queryByText("Failed to load companies")).toBeNull();
    await waitFor(() => expect(cards()).toHaveLength(20));
    expect(m.list).toHaveBeenCalledTimes(3);
  });

  it("offline: the next page shows an error, not an endless spinner", async () => {
    show();
    await screen.findByText("Company 25");
    act(() => onlineManager.setOnline(false));
    await scrollToEnd();
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(cards()).toHaveLength(10);
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(cards()).toHaveLength(20));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("offline on first load says so, never 'No companies found'", async () => {
    onlineManager.setOnline(false);
    show();
    expect(await screen.findByText("Failed to load companies")).toBeTruthy();
    expect(screen.queryByText("No companies found")).toBeNull();
    act(() => onlineManager.setOnline(true));
    expect(await screen.findByText("Company 25")).toBeTruthy();
  });

  it("search ignores outer spaces; only spaces = the full list", async () => {
    show();
    await screen.findByText("Company 25");
    search("   ");
    await new Promise((r) => setTimeout(r, 600));
    expect(m.list).toHaveBeenCalledTimes(1);
    search("  company 07 ");
    await waitFor(() => expect(cards()).toEqual(["Company 07"]));
    expect(m.list.mock.lastCall![0].search_text).toBe("company 07");
  });

  it("A to Z starts with the first of ALL companies, and stays in order", async () => {
    show();
    await screen.findByText("Company 25");
    togglePanel();
    fireEvent.click(screen.getByRole("button", { name: /Sort: Recently Added/ }));
    fireEvent.click(await screen.findByRole("option", { name: "A to Z" }));
    await screen.findByText("Company 01");
    const firstPage = cards();
    await scrollToEnd();
    await waitFor(() => expect(cards()).toHaveLength(20));
    expect(cards().slice(0, 10)).toEqual(firstPage);
    expect(cards()).toEqual([...cards()].sort());
  });

  it("the badge counts the industries, and a hidden panel still shows a filter is on", async () => {
    show();
    await screen.findByText("Company 25");
    expect(document.querySelector("[inert]")).toBeTruthy();
    togglePanel();
    expect(document.querySelector("[inert]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    ["Food", "Media", "Law"].forEach((n) => fireEvent.click(screen.getByRole("option", { name: n })));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByRole("button", { name: "Filter 3" })).toBeTruthy();
    await waitFor(() => expect(m.list.mock.lastCall![0].industry_id).toBe("1, 2, 3"));
    expect(screen.queryByTitle("Filter or sort applied")).toBeNull();
    togglePanel();
    expect(screen.getByTitle("Filter or sort applied")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Filter and sort (applied)" })).toBeTruthy();
  });

  it("two follows at once: both labels right, one request each, count +2", async () => {
    const finish: Record<string, () => void> = {};
    m.follow.mockImplementation(({ company_id }) => new Promise<void>((done) => {
      finish[company_id] = () => { following.add(company_id); done(); };
    }));
    show();
    await screen.findByText("Company 25");
    expect(await screen.findByText("Following (0)")).toBeTruthy();
    fireEvent.click(button("Company 25"));
    fireEvent.click(button("Company 25"));
    fireEvent.click(button("Company 24"));
    await waitFor(() => expect(Object.keys(finish)).toEqual(["c0", "c1"]));
    for (const name of ["Company 25", "Company 24"]) {
      expect(button(name).textContent).toBe("Following...");
      expect((button(name) as HTMLButtonElement).disabled).toBe(true);
    }
    await act(async () => finish.c0());
    await waitFor(() => expect(button("Company 25").textContent).toBe("Following"));
    expect(button("Company 24").textContent).toBe("Following...");
    await act(async () => finish.c1());
    expect(await screen.findByText("Following (2)")).toBeTruthy();
    expect(button("Company 24").textContent).toBe("Following");
    expect(m.follow).toHaveBeenCalledTimes(2);
    expect(toast.success).toHaveBeenCalledTimes(2);
    // Both rows are already right: the companies are not loaded again.
    expect(m.list).toHaveBeenCalledTimes(1);
    expect(m.push).not.toHaveBeenCalled();
  });

  it("a failed follow goes back alone, the other one stays", async () => {
    m.follow.mockImplementation(async ({ company_id }) => {
      if (company_id === "c0") throw new Error("boom");
      following.add(company_id);
    });
    show();
    await screen.findByText("Company 25");
    fireEvent.click(button("Company 24"));
    fireEvent.click(button("Company 25"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Failed to update follow status"));
    await waitFor(() => expect(button("Company 25").textContent).toBe("Follow"));
    expect(button("Company 24").textContent).toBe("Following");
    expect(await screen.findByText("Following (1)")).toBeTruthy();
  });

  it("session gone: the login prompt opens, without an error toast", async () => {
    m.follow.mockRejectedValue(new UnauthenticatedError("no"));
    show();
    await screen.findByText("Company 25");
    fireEvent.click(button("Company 25"));
    await waitFor(() => expect(m.openGate).toHaveBeenCalled());
    await waitFor(() => expect(button("Company 25").textContent).toBe("Follow"));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("logged out: Follow only opens the login prompt; the card opens the company", async () => {
    m.gated = true;
    show();
    fireEvent.click(await waitFor(() => button("Company 25")));
    expect(m.openGate).toHaveBeenCalled();
    expect(m.follow).not.toHaveBeenCalled();
    expect(m.push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Company 25").closest("[class*=jobListing_job_item_main]")!);
    expect(m.push).toHaveBeenCalledWith("/company/c0");
  });

  it("the name is a real link and does not navigate twice", async () => {
    show();
    const link = await screen.findByRole("link", { name: "Company 25" });
    expect(link.getAttribute("href")).toBe("/company/c0");
    fireEvent.click(link);
    expect(m.push).not.toHaveBeenCalled();
  });

  it("filter and sort work with the keyboard alone", async () => {
    const user = userEvent.setup();
    show();
    await screen.findByText("Company 25");
    await user.click(screen.getByPlaceholderText("Search"));
    await user.tab();
    const opener = screen.getByRole("button", { name: "Filter and sort" });
    expect(document.activeElement).toBe(opener);
    expect(opener.getAttribute("aria-expanded")).toBe("false");
    await user.keyboard("{Enter}");
    expect(opener.getAttribute("aria-expanded")).toBe("true");

    const sort = screen.getByRole("button", { name: /^Sort:/ });
    act(() => sort.focus());
    await user.keyboard("{Enter}");
    expect(document.activeElement?.textContent).toBe("Recently Added");
    await user.keyboard("{Escape}");
    expect(document.activeElement).toBe(sort);
    await user.keyboard("{Enter}");
    await user.tab();
    await user.keyboard("{Enter}");
    expect(await screen.findByText("Company 01")).toBeTruthy();
    expect(document.activeElement).toBe(sort);
    await user.keyboard("{Enter}");
    expect(document.activeElement?.textContent).toBe("A to Z"); // the current one
    await user.keyboard("{Escape}");

    act(() => screen.getByRole("button", { name: "Filter" }).focus());
    await user.keyboard("{Enter}");
    await waitFor(() => expect(document.activeElement?.getAttribute("aria-label")).toBe("Close"));
    await user.tab();
    await user.tab();
    await user.keyboard(" ");
    act(() => screen.getByRole("button", { name: "Apply" }).focus());
    await user.keyboard("{Enter}");
    await waitFor(() => expect(m.list.mock.lastCall![0].industry_id).toBe("1"));
    expect(document.activeElement?.textContent).toMatch(/^Filter/);
  });

  it("says so when there are too many companies to sort by name", async () => {
    m.list.mockImplementation(async (p: Payload) => ({ ...answer(p), total_count: 100_000 }));
    show();
    await screen.findByText("Company 25");
    expect(screen.queryByRole("status")).toBeNull();
    togglePanel();
    fireEvent.click(screen.getByRole("button", { name: /^Sort:/ }));
    fireEvent.click(await screen.findByRole("option", { name: "A to Z" }));
    expect((await screen.findByRole("status")).textContent).toMatch(/Too many companies to sort by name/);
  });

  it("follow is sent once: the endpoint is a toggle", async () => {
    vi.resetModules();
    const post = vi.fn(async () => ({ status: "ERROR", data: null }));
    vi.doMock("@/lib/api", () => ({ api: { post } }));
    vi.doMock("next/cache", () => ({ revalidatePath: vi.fn() }));
    const { followCompanyAction } = await import("@/app/actions/companies");
    await followCompanyAction({ company_id: "c0" });
    expect(post).toHaveBeenCalledWith(expect.any(String), { company_id: "c0" }, { auth: "strict", retries: 0 });
  });
});
