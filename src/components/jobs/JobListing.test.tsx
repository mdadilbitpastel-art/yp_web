// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

const m = vi.hoisted(() => {
  const push = vi.fn();
  return {
    jobs: vi.fn(),
    save: vi.fn(),
    unsave: vi.fn(),
    saved: vi.fn(),
    filters: vi.fn(),
    openGate: vi.fn(),
    push,
    router: { push },
    gated: false,
    featured: vi.fn(),
    session: true as boolean | undefined,
    cardRenders: vi.fn(),
  };
});

// Like Next: useSearchParams() follows the native history calls and Back.
vi.mock("next/navigation", () => ({
  useRouter: () => m.router, // one object, as in Next
  useSearchParams: () =>
    new URLSearchParams(useSyncExternalStore(
      (changed) => {
        window.addEventListener("popstate", changed);
        window.addEventListener("urlchange", changed);
        return () => {
          window.removeEventListener("popstate", changed);
          window.removeEventListener("urlchange", changed);
        };
      },
      () => window.location.search,
    )),
}));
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
vi.mock("@/app/hooks/useHasSession", () => ({ useHasSession: () => ({ data: m.session }) }));
vi.mock("@/app/hooks/useApplyGate", () => ({ useApplyGate: () => ({ gateModal: null }) }));
vi.mock("@/app/hooks/useAuthGate", () => {
  // The same functions on every render, as in the hook itself.
  const ensureAuthed = (_: string, go: () => void) => (m.gated ? m.openGate() : go());
  return { useAuthGate: () => ({ ensureAuthed, openGate: m.openGate, gateModal: null }) };
});
vi.mock("@/helpers/dateFormatter", async (load) => {
  const real = await load<typeof import("@/helpers/dateFormatter")>();
  return {
    ...real,
    getTimeAgoJobListing: (date: string) => {
      m.cardRenders();
      return real.getTimeAgoJobListing(date);
    },
  };
});
vi.mock("@/services/company.services", () => ({}));
vi.mock("@/services/jobs.services", () => ({
  fetchJobs: m.jobs,
  fetchRecomendedJobs: vi.fn(async () => ({ result: [], total_count: 0 })),
  fetchFeaturedJobs: m.featured,
  fetchAppliedJobs: vi.fn(async () => ({ result: [], total_count: 0 })),
  fetchSavedJobs: m.saved,
  saveJob: m.save,
  unsaveJob: m.unsave,
  applyJob: vi.fn(),
  fetchFilterList: m.filters,
}));

import { toast } from "react-toastify";
import { UnauthenticatedError } from "@/lib/authError";
import JobListing from "./JobListing";

type Payload = Record<string, string | undefined> & { page: number; limit: number };
const onServer = new Set<string>();
const TOTAL = 25;
const row = (i: number) => ({
  id: `j${i}`,
  title: `${i % 2 ? "Audit" : "Design"} job ${i}`,
  company_id: `c${i}`,
  company_name: `Company ${i}`,
  short_description: "<p>Fish &amp; chips&rsquo;</p>",
  updated_at: i === 1 ? undefined : new Date().toISOString(),
  saved_jobs: onServer.has(`j${i}`) ? "1" : "0",
});
const answer = ({ page, limit, search_text = "" }: Payload) => {
  const all = Array.from({ length: TOTAL }, (_, i) => row(i)).filter((j) =>
    j.title.toLowerCase().includes(search_text.toLowerCase()));
  return { data: { result: all.slice((page - 1) * limit, page * limit), total_count: all.length } };
};
const listCalls = () => m.jobs.mock.calls.map(([p]) => p as Payload).filter((p) => p.limit === 10);

let reachEnd: (() => void)[] = [];
const scrollToEnd = () => act(async () => reachEnd.forEach((seen) => seen()));
const client = () => new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 60_000 }, mutations: { networkMode: "always" } },
});
const show = (queryClient = client()) => render(
  <QueryClientProvider client={queryClient}><JobListing /></QueryClientProvider>,
);
const cards = () => screen.queryAllByRole("heading", { level: 3 }).map((h) => h.textContent);
const card = (title: string) => screen.getByText(title).closest(".job-card-app") as HTMLElement;
const bookmark = (title: string) =>
  within(card(title)).getByRole("button", { name: /^(Save job|Remove from saved)$/ });
const box = () => screen.getByPlaceholderText("Search") as HTMLInputElement;
const search = (text: string) => fireEvent.change(box(), { target: { value: text } });
const tab = (name: RegExp) => screen.findByRole("button", { name });
const query = () => window.location.search;
const back = () => act(async () => {
  const done = new Promise((r) => window.addEventListener("popstate", r, { once: true }));
  window.history.back();
  await done;
});

const native = { push: window.history.pushState, replace: window.history.replaceState };
beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  onServer.clear();
  m.gated = false;
  m.session = true;
  m.featured.mockImplementation(async () => ({ result: [row(0)], total_count: 1 }));
  reachEnd = [];
  native.push.call(window.history, null, "", "/jobs");
  for (const name of ["push", "replace"] as const) {
    window.history[`${name}State`] = (...args) => {
      native[name].apply(window.history, args);
      window.dispatchEvent(new Event("urlchange"));
    };
  }
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("IntersectionObserver", class {
    seen: () => void;
    constructor(seen: (e: { isIntersecting: boolean }[]) => void) {
      this.seen = () => seen([{ isIntersecting: true }]);
    }
    observe() { reachEnd.push(this.seen); }
    disconnect() { reachEnd = reachEnd.filter((s) => s !== this.seen); }
  });
  m.jobs.mockImplementation(async (p: Payload) => answer(p));
  m.saved.mockImplementation(async () => {
    const result = Array.from({ length: TOTAL }, (_, i) => row(i)).filter((j) => onServer.has(j.id));
    return { result, total_count: result.length };
  });
  m.save.mockImplementation(async ({ id }) => { onServer.add(id); });
  m.unsave.mockImplementation(async ({ id }) => { onServer.delete(id); });
  m.filters.mockImplementation(async () => ({
    data: {
      job_location: ["London"],
      company: [{ id: 7, name: "Acme" }],
      jobsector: [{ id: 3, name: "Law" }],
      employment_type: [{ name: "full_time", label: "Full time" }],
    },
  }));
});
afterEach(() => {
  cleanup();
  onlineManager.setOnline(true);
  window.history.pushState = native.push;
  window.history.replaceState = native.replace;
  vi.unstubAllGlobals();
});

describe("Jobs page, All Jobs tab: search and address", { timeout: 20_000 }, () => {
  it("a search link keeps its term, results and address, also over an older search", async () => {
    window.history.replaceState(null, "", "/jobs?q=audit");
    const first = show();
    await screen.findByText("Audit job 1");
    expect(box().value).toBe("audit");
    expect(await tab(/^All Jobs \(12\)/)).toBeTruthy();
    first.unmount();

    window.history.replaceState(null, "", "/jobs?q=design");
    show();
    await screen.findByText("Design job 0");
    expect(box().value).toBe("design");
    expect(query()).toBe("?q=design");
    expect(listCalls().every((p) => p.search_text !== "")).toBe(true);
  });

  it("Back goes through the searches and then leaves: one step per search", async () => {
    show();
    await screen.findByText("Design job 0");
    const push = vi.spyOn(window.history, "pushState");
    search("audit");
    await waitFor(() => expect(query()).toBe("?q=audit"));
    search("design");
    await waitFor(() => expect(query()).toBe("?q=design"));
    expect(push).toHaveBeenCalledTimes(2);

    await back();
    await waitFor(() => expect(box().value).toBe("audit"));
    await waitFor(() => expect(cards()[0]).toBe("Audit job 1"));
    await back();
    await waitFor(() => expect(box().value).toBe(""));
    await waitFor(() => expect(cards()[0]).toBe("Design job 0"));
    await new Promise((r) => setTimeout(r, 600));
    expect(query()).toBe("");
    expect(push).toHaveBeenCalledTimes(2);
  });

  it("drops outer spaces; only spaces or one letter is no search", async () => {
    show();
    await screen.findByText("Design job 0");
    for (const text of ["   ", "a"]) {
      search(text);
      await new Promise((r) => setTimeout(r, 600));
      expect(query()).toBe("");
    }
    expect(listCalls()).toHaveLength(1);
    search("  audit ");
    await waitFor(() => expect(query()).toBe("?q=audit"));
    expect(listCalls().at(-1)!.search_text).toBe("audit");
    // The spinner is gone: the X is back.
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(box().value).toBe("");
    expect(query()).toBe("");
  });

  it("special characters survive the address", async () => {
    const text = `& ' " % # / < > 🙂`;
    show();
    await screen.findByText("Design job 0");
    search(text);
    expect(await screen.findByText("No jobs found")).toBeTruthy();
    expect(new URLSearchParams(query()).get("q")).toBe(text);
  });

  it("another tab has no ?q=, and the search is still there on the way back", async () => {
    show();
    await screen.findByText("Design job 0");
    search("audit");
    await waitFor(() => expect(query()).toBe("?q=audit"));
    fireEvent.click(await tab(/^Featured/));
    await waitFor(() => expect(query()).toBe(""));
    expect(box().value).toBe("");
    fireEvent.click(await tab(/^All Jobs/));
    await waitFor(() => expect(query()).toBe("?q=audit"));
    expect(box().value).toBe("audit");
  });
});

describe("Jobs page, All Jobs tab: list", { timeout: 20_000 }, () => {
  it("loads 10 at a time to the end; the count equals the cards", async () => {
    show();
    await screen.findByText("Design job 0");
    expect(cards()).toHaveLength(10);
    await scrollToEnd();
    await waitFor(() => expect(cards()).toHaveLength(20));
    await scrollToEnd();
    await waitFor(() => expect(cards()).toHaveLength(25));
    expect(new Set(cards()).size).toBe(25);
    expect(reachEnd).toHaveLength(0);
    expect(await tab(/^All Jobs \(25\)/)).toBeTruthy();
  });

  it("a failed next page keeps the list, does not loop, and can be retried", async () => {
    show();
    await screen.findByText("Design job 0");
    m.jobs.mockRejectedValueOnce(new Error("boom"));
    await scrollToEnd();
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(reachEnd).toHaveLength(0);
    expect(cards()).toHaveLength(10);
    fireEvent.click(retry);
    await waitFor(() => expect(cards()).toHaveLength(20));
  });

  it("offline on first load: an error, never 'No jobs found' or a count of 0", async () => {
    onlineManager.setOnline(false);
    show();
    expect(await screen.findByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.queryByText("No jobs found")).toBeNull();
    expect((await tab(/^All Jobs/)).textContent).toBe("All Jobs");
    act(() => onlineManager.setOnline(true));
    expect(await screen.findByText("Design job 0")).toBeTruthy();
  });

  it("filters by sector and type send the backend's ids, and the icon shows them when hidden", async () => {
    show();
    await screen.findByText("Design job 0");
    const icon = screen.getByRole("button", { name: "Filter and sort" });
    fireEvent.click(icon);
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    ["London", "Acme", "Law", "Full time"].forEach((name) =>
      fireEvent.click(screen.getByRole("option", { name })));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(listCalls().at(-1)).toMatchObject({
      job_location: "London", company_id: "7", job_sector_id: "3", employment_type: "full_time",
    }));
    expect(await screen.findByRole("button", { name: "Filter 4" })).toBeTruthy();
    fireEvent.click(icon);
    expect(screen.getByTitle("Filter or sort applied")).toBeTruthy();
    fireEvent.click(icon);
    search("audit");
    await waitFor(() => expect(query()).toBe("?q=audit"));
    fireEvent.click(screen.getByRole("button", { name: "Clear All" }));
    await waitFor(() => expect(query()).toBe(""));
    expect(box().value).toBe("");
    expect(screen.queryByRole("button", { name: "Clear All" })).toBeNull();
  });

  it("restored filters wait for the filter list instead of being left out", async () => {
    const first = show();
    await screen.findByText("Design job 0");
    fireEvent.click(screen.getByRole("button", { name: "Filter and sort" }));
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    fireEvent.click(screen.getByRole("option", { name: "Law" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(listCalls().at(-1)!.job_sector_id).toBe("3"));
    first.unmount();
    m.jobs.mockClear();
    show(); // nothing cached
    await waitFor(() => expect(listCalls()).toHaveLength(1));
    expect(listCalls()[0].job_sector_id).toBe("3");
  });

  it("card: real links, decoded description, no empty time chip", async () => {
    show();
    const title = await screen.findByRole("link", { name: "Audit job 1" });
    expect(title.getAttribute("href")).toBe("/jobs/j1");
    expect(screen.getByRole("link", { name: "Company 1" }).getAttribute("href")).toBe("/company/c1");
    fireEvent.click(title);
    expect(m.push).not.toHaveBeenCalled();
    fireEvent.click(card("Audit job 1"));
    expect(m.push).toHaveBeenCalledWith("/jobs/j1");
    expect(within(card("Audit job 1")).getByText("Fish & chips’")).toBeTruthy();
    const chip = (name: string) =>
      card(name).querySelector("[class*=job_item_chips] > span") as HTMLElement;
    expect(chip("Audit job 1").style.display).toBe("none");
    expect(chip("Design job 0").textContent).toBe("Just now");
  });
});

describe("Jobs page: tab counts", { timeout: 20_000 }, () => {
  const label = async (name: RegExp) => (await tab(name)).textContent;

  it("a count that is not known (yet, or failed) is left out, never (0)", async () => {
    m.featured.mockImplementation(() => new Promise(() => {}));
    m.saved.mockRejectedValue(new Error("boom"));
    show();
    await screen.findByText("Design job 0");
    expect(await label(/^Featured/)).toBe("Featured");
    expect(await label(/^Saved/)).toBe("Saved");
    expect(await label(/^Recommended/)).toBe("Recommended (0)"); // answered: none
  });

  it("a visitor has (0) saved and applied; before the session is known there is no number", async () => {
    m.session = undefined;
    show();
    await screen.findByText("Design job 0");
    expect([await label(/^Saved/), await label(/^Applied/)]).toEqual(["Saved", "Applied"]);
    cleanup();
    m.session = false;
    show();
    await screen.findByText("Design job 0");
    expect([await label(/^Saved/), await label(/^Applied/)]).toEqual(["Saved (0)", "Applied (0)"]);
  });
});

describe("Jobs page, All Jobs tab: many cards", { timeout: 20_000 }, () => {
  it("typing renders no card again, and a save only its own", async () => {
    show();
    await screen.findByText("Design job 0");
    await tab(/^Saved \(0\)/);
    m.cardRenders.mockClear();
    ["a", "au", "aud"].forEach(search);
    expect(m.cardRenders).not.toHaveBeenCalled();
    search("");
    m.save.mockImplementation(() => new Promise(() => {}));
    fireEvent.click(bookmark("Audit job 1"));
    await waitFor(() => expect((bookmark("Audit job 1") as HTMLButtonElement).disabled).toBe(true));
    expect(m.cardRenders.mock.calls.length).toBeGreaterThan(0);
    expect(m.cardRenders.mock.calls.length).toBeLessThan(5);
  });
});

describe("Jobs page, All Jobs tab: save", { timeout: 20_000 }, () => {
  it("two saves at once: one request and one toast each, count +2", async () => {
    const finish: Record<string, () => void> = {};
    m.save.mockImplementation(({ id }) => new Promise<void>((done) => {
      finish[id] = () => { onServer.add(id); done(); };
    }));
    show();
    await screen.findByText("Design job 0");
    fireEvent.click(bookmark("Design job 0"));
    fireEvent.click(bookmark("Design job 0"));
    fireEvent.click(bookmark("Audit job 1"));
    await waitFor(() => expect(Object.keys(finish)).toEqual(["j0", "j1"]));
    await act(async () => finish.j0());
    await waitFor(() => expect((bookmark("Design job 0") as HTMLButtonElement).disabled).toBe(false));
    expect((bookmark("Audit job 1") as HTMLButtonElement).disabled).toBe(true);
    await act(async () => finish.j1());
    expect(await tab(/^Saved \(2\)/)).toBeTruthy();
    expect(m.save).toHaveBeenCalledTimes(2);
    expect(toast.success).toHaveBeenCalledTimes(2);
    fireEvent.click(await tab(/^Featured/));
    expect(bookmark("Design job 0").getAttribute("aria-label")).toBe("Remove from saved");
  });

  it("unsave empties the bookmark and lowers the count, before anything reloads", async () => {
    onServer.add("j0");
    show();
    expect(await tab(/^Saved \(1\)/)).toBeTruthy();
    m.saved.mockImplementation(() => new Promise(() => {}));
    fireEvent.click(bookmark("Design job 0"));
    expect(await tab(/^Saved \(0\)/)).toBeTruthy();
    expect(bookmark("Design job 0").getAttribute("aria-label")).toBe("Save job");
    expect(toast.success).toHaveBeenCalledWith("Job removed successfully!");
  });

  it("a failed save is undone alone, with a message", async () => {
    m.save.mockImplementation(async ({ id }) => {
      if (id === "j0") throw new Error("boom");
      onServer.add(id);
    });
    show();
    await screen.findByText("Design job 0");
    fireEvent.click(bookmark("Audit job 1"));
    fireEvent.click(bookmark("Design job 0"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Failed to save job"));
    expect(bookmark("Design job 0").getAttribute("aria-label")).toBe("Save job");
    expect(bookmark("Audit job 1").getAttribute("aria-label")).toBe("Remove from saved");
  });

  it("logged out: only the login prompt; session gone: the prompt, no error toast", async () => {
    m.gated = true;
    show();
    await screen.findByText("Design job 0");
    fireEvent.click(bookmark("Design job 0"));
    expect(m.openGate).toHaveBeenCalledTimes(1);
    expect(m.save).not.toHaveBeenCalled();
    cleanup();
    m.gated = false;
    m.save.mockRejectedValue(new UnauthenticatedError("no"));
    show();
    await screen.findByText("Design job 0");
    fireEvent.click(bookmark("Design job 0"));
    await waitFor(() => expect(m.openGate).toHaveBeenCalledTimes(2));
    expect(toast.error).not.toHaveBeenCalled();
    expect(bookmark("Design job 0").getAttribute("aria-label")).toBe("Save job");
  });
});
