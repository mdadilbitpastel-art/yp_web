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
    recommended: vi.fn(),
    checkSession: vi.fn(),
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
vi.mock("@/app/hooks/useHasSession", () => ({ useHasSession: () => ({ data: m.session, refetch: m.checkSession }) }));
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
  fetchRecomendedJobs: m.recommended,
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
  m.recommended.mockImplementation(async () => ({ result: [], total_count: 0 }));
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

describe("Jobs page, Recommended tab", { timeout: 20_000 }, () => {
  const LAST = 24;
  /** Every job, in the backend's order: 24 first. Only job 0 (on page 3) is in Leeds. */
  const list = () => Array.from({ length: TOTAL }, (_, n) => row(LAST - n)).map((job) => ({
    ...job,
    employment_type: job.id === "j0" ? "full_time" : "Part time",
    job_sector: job.id === "j0" ? "Law" : "Media",
    company_id: job.id === "j0" ? "unlisted" : job.company_id,
    company_name: job.id === "j0" ? "Acme" : job.company_name,
    location: [job.id === "j0" ? "Leeds" : "London"],
  }));
  beforeEach(() => {
    m.recommended.mockImplementation(async ({ page, limit }: Payload) => ({
      result: list().slice((page - 1) * limit, page * limit),
      total_count: TOTAL,
    }));
  });
  const open = async (queryClient = client()) => {
    const view = show(queryClient);
    fireEvent.click(await tab(/^Recommended/));
    return view;
  };
  const pick = (...names: string[]) => {
    fireEvent.click(screen.getByRole("button", { name: /^Filter( \d)?$/ }));
    names.forEach((name) => fireEvent.click(screen.getByRole("option", { name })));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  };
  const panel = () => fireEvent.click(screen.getByRole("button", { name: /^Filter and sort/ }));

  it("a visitor sees the list; the info icon does not switch tabs", async () => {
    m.session = false;
    m.gated = true;
    show();
    await screen.findByText("Design job 0");
    fireEvent.click(await screen.findByRole("button", { name: "What does Recommended mean?" }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("All Jobs ");
    fireEvent.click(await tab(/^Recommended/));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Recommended ");
    await waitFor(() => expect(cards()[0]).toBe("Design job 24"));
    fireEvent.click(bookmark("Design job 24"));
    expect(m.openGate).toHaveBeenCalledTimes(1);
    expect(m.save).not.toHaveBeenCalled();
  });

  it("loads 10 at a time, with a spinner; the count equals the cards", async () => {
    await open();
    await waitFor(() => expect(cards()).toHaveLength(10));
    let answerNow = () => {};
    const real = m.recommended.getMockImplementation()!;
    m.recommended.mockImplementationOnce(async (p) => {
      await new Promise<void>((done) => { answerNow = done; });
      return real(p);
    });
    await waitFor(() => expect(reachEnd).toHaveLength(1));
    await scrollToEnd();
    expect(await screen.findByRole("status", { name: "Loading more recommended jobs" })).toBeTruthy();
    await act(async () => answerNow());
    await waitFor(() => expect(cards()).toHaveLength(20));
    await scrollToEnd();
    await waitFor(() => expect(cards()).toHaveLength(TOTAL));
    expect(cards()).toEqual(list().map((job) => job.title));
    expect(reachEnd).toHaveLength(0);
    expect(await tab(/^Recommended \(25\)/)).toBeTruthy();
  });

  it("failed or offline: a message and 'Try again', never 'No jobs found' or (0)", async () => {
    m.recommended.mockRejectedValue(new Error("boom"));
    await open();
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.queryByText("No jobs found")).toBeNull();
    expect((await tab(/^Recommended/)).textContent).toBe("Recommended");
    m.recommended.mockImplementation(async () => ({ result: [], total_count: 0 }));
    fireEvent.click(retry);
    expect(await screen.findByText("No jobs found")).toBeTruthy();
    expect(screen.queryByText("Try adjusting your search or filters")).toBeNull();
    cleanup();
    sessionStorage.clear();
    onlineManager.setOnline(false);
    await open();
    expect(await screen.findByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.queryByText("No jobs found")).toBeNull();
  });

  it("a failed next page keeps the list, does not loop, and can be retried", async () => {
    await open();
    await waitFor(() => expect(cards()).toHaveLength(10));
    await waitFor(() => expect(reachEnd).toHaveLength(1));
    m.recommended.mockRejectedValueOnce(new Error("boom"));
    await scrollToEnd();
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(cards()).toHaveLength(10);
    expect(reachEnd).toHaveLength(0);
    fireEvent.click(retry);
    await waitFor(() => expect(cards()).toHaveLength(20));
  });

  it("search: from 2 letters, over all pages and fields; spaces are the full list", async () => {
    await open();
    await waitFor(() => expect(cards()).toHaveLength(10));
    const hint = () => screen.queryByText("Type at least 2 characters to search");
    search("l");
    expect(hint()).toBeTruthy();
    expect(cards()).toHaveLength(10);
    // Not on the first page: no "No jobs found" while the others are loading.
    search("le");
    expect(hint()).toBeNull();
    expect(screen.queryByText("No jobs found")).toBeNull();
    await waitFor(() => expect(cards()).toEqual(["Design job 0"]));
    for (const text of ["ACME", " law ", "leeds"]) {
      search(text);
      expect(cards()).toEqual(["Design job 0"]);
    }
    expect(await tab(/^Recommended \(1\)/)).toBeTruthy();
    search("   "); // the full list, 10 at a time
    expect(cards()).toHaveLength(10);
    expect(await tab(/^Recommended \(25\)/)).toBeTruthy();
    search("nothing");
    expect(await screen.findByText("No jobs found")).toBeTruthy();
    expect(screen.getByText("Try adjusting your search or filters")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(cards()).toHaveLength(10);
  });

  it("filters by company and type, sorts, and Clear All undoes this tab only", async () => {
    await open();
    await waitFor(() => expect(cards()).toHaveLength(10));
    panel();
    pick("Acme", "Full time", "Law");
    await waitFor(() => expect(cards()).toEqual(["Design job 0"]));
    expect(await tab(/^Recommended \(1\)/)).toBeTruthy();
    pick("Acme", "Full time", "Law"); // off again
    fireEvent.click(screen.getByRole("button", { name: /Sort/ }));
    fireEvent.click(await screen.findByText("A to Z"));
    await waitFor(() => expect(cards()).toHaveLength(TOTAL));
    expect(cards()).toEqual([...cards()].sort((a, b) => a!.localeCompare(b!)));
    search("audit");
    expect(cards()).toHaveLength(12);
    fireEvent.click(screen.getByRole("button", { name: "Clear All" }));
    await waitFor(() => expect(cards()).toEqual(list().slice(0, 10).map((job) => job.title)));
    expect(box().value).toBe("");
    expect(screen.queryByRole("button", { name: "Clear All" })).toBeNull();
  });

  it("another tab ends the search but not the filter; Back from a job keeps both", async () => {
    const queryClient = client();
    const first = await open(queryClient);
    await waitFor(() => expect(cards()).toHaveLength(10));
    panel();
    pick("Law");
    await waitFor(() => expect(cards()).toEqual(["Design job 0"]));
    search("design");
    first.unmount();
    show(queryClient);
    expect(box().value).toBe("design");
    expect(cards()).toEqual(["Design job 0"]);

    fireEvent.click(await tab(/^All Jobs/));
    await waitFor(() => expect(cards()).toHaveLength(10));
    expect(listCalls().every((p) => !p.job_sector_id)).toBe(true);
    fireEvent.click(await tab(/^Recommended/));
    expect(box().value).toBe("");
    await waitFor(() => expect(cards()).toEqual(["Design job 0"]));
  });

  it("save and unsave: bookmark, toast and Saved count, also for a job saved before", async () => {
    onServer.add("j23");
    await open();
    await screen.findByText("Audit job 23");
    const label = (title: string) => bookmark(title).getAttribute("aria-label");
    expect(label("Audit job 23")).toBe("Remove from saved");
    // By text: a search by role over all cards takes long on a busy machine.
    const savedCount = (n: number) => screen.findByText(`Saved (${n})`, {}, { timeout: 5000 });
    fireEvent.click(bookmark("Design job 24"));
    await savedCount(2);
    expect(toast.success).toHaveBeenLastCalledWith("Job saved successfully!");
    await waitFor(() => expect((bookmark("Design job 24") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(bookmark("Design job 24"));
    fireEvent.click(bookmark("Audit job 23"));
    await savedCount(0);
    expect(toast.success).toHaveBeenLastCalledWith("Job removed successfully!");
    expect([label("Design job 24"), label("Audit job 23")]).toEqual(["Save job", "Save job"]);
  });

  it("A to Z shows no half-sorted list, and coming back asks for nothing but the first page", async () => {
    await open();
    await waitFor(() => expect(cards()).toHaveLength(10));
    let answerNow = () => {};
    const real = m.recommended.getMockImplementation()!;
    m.recommended.mockImplementationOnce(async (p) => {
      await new Promise<void>((done) => { answerNow = done; });
      return real(p);
    });
    panel();
    fireEvent.click(screen.getByRole("button", { name: /Sort/ }));
    fireEvent.click(await screen.findByText("A to Z"));
    await waitFor(() => expect(cards()).toHaveLength(0));
    expect(screen.queryByText("No jobs found")).toBeNull();
    await act(async () => answerNow());
    await waitFor(() => expect(cards()).toHaveLength(TOTAL));
    const sorted = cards();

    fireEvent.click(await tab(/^All Jobs/));
    await waitFor(() => expect(cards()[0]).toBe("Design job 0"));
    m.recommended.mockClear();
    fireEvent.click(await tab(/^Recommended/));
    expect(cards()).toEqual(sorted);
    await new Promise((r) => setTimeout(r, 100));
    expect(m.recommended.mock.calls.filter(([p]) => p.limit !== 3)).toEqual([[{ limit: 10, page: 1 }]]);
  });

  it("opening the tab shows suggestions that changed meanwhile", async () => {
    show();
    expect(await tab(/^Recommended \(25\)/)).toBeTruthy();
    m.recommended.mockImplementation(async () => ({ result: [row(3)], total_count: 1 }));
    fireEvent.click(await tab(/^Recommended/));
    await waitFor(() => expect(cards()).toEqual(["Audit job 3"]));
    expect(await tab(/^Recommended \(1\)/)).toBeTruthy();
  });
});

describe("Jobs page, Saved tab", { timeout: 20_000 }, () => {
  const TYPES = ["Full-Time", "full_time", "Part time"];
  const LAST = 24;
  /** Jobs 0..24 are saved; only job 24 is in Leeds. */
  const saveAll = () => {
    for (let i = 0; i < TOTAL; i++) onServer.add(`j${i}`);
    m.saved.mockImplementation(async ({ page, limit }: Payload) => {
      const all = Array.from({ length: TOTAL }, (_, i) => ({
        ...row(i),
        employment_type: TYPES[i % 3],
        job_sector: i === LAST ? "Law" : "Media",
        location: [i === LAST ? "Leeds" : "London"],
      })).filter((job) => onServer.has(job.id));
      return { result: all.slice((page - 1) * limit, page * limit), total_count: all.length };
    });
  };
  const open = async (queryClient = client()) => {
    const view = show(queryClient);
    fireEvent.click(await tab(/^Saved/));
    return view;
  };
  const pick = (...names: string[]) => {
    fireEvent.click(screen.getByRole("button", { name: "Filter and sort" }));
    fireEvent.click(screen.getByRole("button", { name: /^Filter( \d)?$/ }));
    names.forEach((name) => fireEvent.click(screen.getByRole("option", { name })));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  };

  it("a visitor: the empty state, no login prompt", async () => {
    m.session = false;
    await open();
    expect(await screen.findByText("No saved jobs yet")).toBeTruthy();
    expect(screen.getByText("Jobs you save will appear here")).toBeTruthy();
    expect((await tab(/^Saved/)).textContent).toBe("Saved (0)");
    expect(m.openGate).not.toHaveBeenCalled();
    expect(m.saved).not.toHaveBeenCalled();
  });

  it("loads 10 at a time, with a spinner; count = cards, every bookmark filled", async () => {
    saveAll();
    await open();
    await waitFor(() => expect(cards()).toHaveLength(10));
    let answerNow = () => {};
    const real = m.saved.getMockImplementation()!;
    m.saved.mockImplementationOnce(async (p) => {
      await new Promise<void>((done) => { answerNow = done; });
      return real(p);
    });
    await waitFor(() => expect(reachEnd).toHaveLength(1));
    await scrollToEnd();
    expect(await screen.findByRole("status", { name: "Loading more saved jobs" })).toBeTruthy();
    await act(async () => answerNow());
    await waitFor(() => expect(cards()).toHaveLength(20));
    await scrollToEnd();
    await waitFor(() => expect(cards()).toHaveLength(TOTAL));
    expect(new Set(cards()).size).toBe(TOTAL);
    expect(reachEnd).toHaveLength(0);
    expect(await tab(/^Saved \(25\)/)).toBeTruthy();
    expect(screen.queryAllByRole("button", { name: "Save job" })).toHaveLength(0);
  });

  it("a failed next page keeps the list, does not loop, and can be retried", async () => {
    saveAll();
    await open();
    await waitFor(() => expect(cards()).toHaveLength(10));
    await waitFor(() => expect(reachEnd).toHaveLength(1));
    m.saved.mockRejectedValueOnce(new Error("boom"));
    search("leeds"); // needs every page
    const retry = await screen.findByRole("button", { name: "Try again" });
    const calls = m.saved.mock.calls.length;
    await new Promise((r) => setTimeout(r, 100));
    expect(m.saved.mock.calls.length).toBe(calls);
    expect((await tab(/^Saved/)).textContent).toBe("Saved"); // more may match
    fireEvent.click(retry);
    await waitFor(() => expect(cards()).toEqual(["Design job 24"]));
    expect(await tab(/^Saved \(1\)/)).toBeTruthy();
  });

  it("never says 'No saved jobs yet' while loading, unknown, failed or offline", async () => {
    m.session = undefined;
    await open();
    expect(m.checkSession).toHaveBeenCalled();
    expect(screen.queryByText("No saved jobs yet")).toBeNull();
    cleanup();
    sessionStorage.clear();
    m.session = true;
    m.saved.mockRejectedValue(new Error("boom"));
    await open();
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.queryByText("No saved jobs yet")).toBeNull();
    saveAll();
    fireEvent.click(retry);
    await waitFor(() => expect(cards()).toHaveLength(10));
  });

  it("search: hint at 1 letter, filters from 2 over all pages, spaces do not matter", async () => {
    saveAll();
    await open();
    await waitFor(() => expect(cards()).toHaveLength(10));
    const hint = () => screen.queryByText("Type at least 2 characters to search");
    search("l");
    expect(hint()).toBeTruthy();
    expect(hint()!.className).toContain("text-[#555555]"); // not the global light grey
    expect(cards()).toHaveLength(10);
    search("le");
    expect(hint()).toBeNull();
    await waitFor(() => expect(cards()).toEqual(["Design job 24"]));
    search("  LEEDS ");
    expect(cards()).toEqual(["Design job 24"]);
    expect(query()).toBe("");
    search("   "); // the full list, 10 at a time
    expect(cards()).toHaveLength(10);
    expect(await tab(/^Saved \(25\)/)).toBeTruthy();
    search("nothing");
    expect(await screen.findByText("No jobs found")).toBeTruthy();
    expect(await tab(/^Saved \(0\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(cards()).toHaveLength(10);
  });

  it("another tab ends the search but not the filter; Back from a job keeps both", async () => {
    saveAll();
    const queryClient = client();
    const first = await open(queryClient);
    await waitFor(() => expect(cards()).toHaveLength(10));
    pick("Law");
    await waitFor(() => expect(cards()).toEqual(["Design job 24"]));
    search("design");
    first.unmount();
    show(queryClient);
    expect(box().value).toBe("design");
    expect(cards()).toEqual(["Design job 24"]);

    fireEvent.click(await tab(/^All Jobs/));
    expect(await tab(/^Saved \(1\)/)).toBeTruthy();
    fireEvent.click(await tab(/^Saved/));
    expect(box().value).toBe("");
    await waitFor(() => expect(cards()).toEqual(["Design job 24"]));
    expect(await tab(/^Saved \(1\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear All" }));
    await waitFor(() => expect(cards()).toHaveLength(10));
    expect(screen.queryByRole("button", { name: "Clear All" })).toBeNull();
  });

  it("employment type matches however the job spells it", async () => {
    saveAll();
    await open();
    await waitFor(() => expect(cards()).toHaveLength(10));
    pick("Full time");
    await waitFor(() => expect(cards()).toHaveLength(17)); // two of every three
    expect(await tab(/^Saved \(17\)/)).toBeTruthy();
  });

  it("unsave: the card goes, count -1, and the jobs behind it still load", async () => {
    saveAll();
    await open();
    await waitFor(() => expect(cards()).toHaveLength(10));
    fireEvent.click(bookmark("Design job 0"));
    fireEvent.click(bookmark("Design job 0"));
    fireEvent.click(bookmark("Audit job 1"));
    expect(await tab(/^Saved \(23\)/)).toBeTruthy();
    await waitFor(() => expect(cards()).toHaveLength(10));
    for (const count of [20, 23]) {
      await waitFor(() => expect(reachEnd).toHaveLength(1));
      await scrollToEnd();
      await waitFor(() => expect(cards()).toHaveLength(count));
    }
    expect(cards()).not.toContain("Design job 0");
    expect(m.unsave).toHaveBeenCalledTimes(2);
    expect(toast.success).toHaveBeenCalledTimes(2);
  });

  it("on another tab a filtered Saved list costs one request per save, not one per page", async () => {
    saveAll();
    onServer.delete("j0");
    await open();
    await waitFor(() => expect(cards()).toHaveLength(10));
    pick("Law");
    await waitFor(() => expect(cards()).toEqual(["Design job 24"]));
    fireEvent.click(await tab(/^All Jobs/));
    await screen.findByText("Design job 0");
    await new Promise((r) => setTimeout(r, 100));
    m.saved.mockClear();
    fireEvent.click(bookmark("Design job 0"));
    await waitFor(() => expect(m.saved).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 100));
    expect(m.saved.mock.calls).toEqual([[{ limit: 10, page: 1 }]]);
    // Not known now how many match. Back on Saved the whole list is one request.
    expect((await tab(/^Saved/)).textContent).toBe("Saved");
    fireEvent.click(await tab(/^Saved/));
    await waitFor(() => expect(cards()).toEqual(["Design job 24"]));
    expect(await tab(/^Saved \(1\)/)).toBeTruthy();
    expect(m.saved.mock.calls.filter(([p]) => p.limit === 100)).toHaveLength(1);
  });

  it("the last one unsaved: the empty state; a failed unsave keeps the card", async () => {
    onServer.add("j0");
    await open();
    await screen.findByRole("button", { name: "Remove from saved" });
    m.unsave.mockRejectedValueOnce(new Error("boom"));
    fireEvent.click(bookmark("Design job 0"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Failed to remove saved job"));
    expect(bookmark("Design job 0").getAttribute("aria-label")).toBe("Remove from saved");
    await waitFor(() => expect((bookmark("Design job 0") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(bookmark("Design job 0"));
    expect(await screen.findByText("No saved jobs yet")).toBeTruthy();
    expect(await tab(/^Saved \(0\)/)).toBeTruthy();
  });

  it("opening the tab shows what was saved elsewhere meanwhile", async () => {
    show();
    expect(await tab(/^Saved \(0\)/)).toBeTruthy();
    onServer.add("j3");
    fireEvent.click(await tab(/^Saved/));
    await waitFor(() => expect(cards()).toEqual(["Audit job 3"]));
  });

  it("session over: a login prompt, not an empty list or (0)", async () => {
    onServer.add("j0");
    show();
    expect(await tab(/^Saved \(1\)/)).toBeTruthy();
    m.saved.mockRejectedValue(new UnauthenticatedError("no"));
    fireEvent.click(await tab(/^Saved/));
    expect(await screen.findByText("Log in to see your saved jobs")).toBeTruthy();
    m.session = false; // the session check has noticed
    search("x");
    expect(screen.getByText("Log in to see your saved jobs")).toBeTruthy();
    expect((await tab(/^Saved/)).textContent).toBe("Saved");
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    expect(m.push).toHaveBeenCalledWith(expect.stringMatching(/^\/auth\?.*tab=login/));
  });
});
