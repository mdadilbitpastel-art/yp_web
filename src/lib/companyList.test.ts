// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";

vi.mock("@/services/company.services", () => ({
  fetchCompaniesList: vi.fn(),
  fetchFollowings: vi.fn(),
}));
import { fetchCompaniesList, fetchFollowings } from "@/services/company.services";
import {
  applyConfirmedFollow,
  companySummary,
  fetchAllFollowings,
  fetchCompaniesPage as fetchPage,
  hasIndustryInfo,
  isInIndustries,
  refreshAfterFollow,
  searchFollowings,
  setCachedFollowStatus,
  sortFollowings,
  uniqueCompanies,
} from "./companyList";

const service = vi.mocked(fetchCompaniesList);
const names = (rows: { name?: string | null }[]) => rows.map((r) => r.name);
const padded = (i: number) => `Company ${String(i).padStart(4, "0")}`;

/** A backend that ignores sort_by, newest (= last in the alphabet) first. */
const backend = (count: number, maxLimit = 1000) => {
  const all = Array.from({ length: count }, (_, i) => ({ id: `c${i}`, name: padded(count - i) }));
  service.mockImplementation(async ({ page = 1, limit = 10 }) => {
    const size = Math.min(limit, maxLimit);
    return { result: all.slice((page - 1) * size, page * size), total_count: count };
  });
};
const filters = { search: "co", industryIds: ["1", "2"], sortBy: "a_to_z" };
let client: QueryClient;
const fetchCompaniesPage = (
  c: QueryClient,
  f: Parameters<typeof fetchPage>[1],
  page: number,
  signal = new AbortController().signal,
) => fetchPage(c, f, page, signal);
beforeEach(() => {
  service.mockReset();
  client = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } });
});

describe("fetchCompaniesPage", () => {
  it("newest first: one request per page, the backend's order kept", async () => {
    backend(25);
    const page = await fetchCompaniesPage(client, { ...filters, sortBy: "recently_added" }, 2);
    expect(names(page.result)[0]).toBe(padded(15));
    expect(service.mock.calls).toEqual([
      [{ search_text: "co", industry_id: "1, 2", sort_by: "recently_added", page: 2, limit: 10 }],
    ]);
  });

  it.each([1000, 50])("A to Z holds across all pages (backend caps limit at %i)", async (cap) => {
    backend(250, cap);
    const seen: (string | null | undefined)[] = [];
    for (let page = 1; page <= 25; page++) {
      const { result, total_count } = await fetchCompaniesPage(client, filters, page);
      expect(total_count).toBe(250);
      seen.push(...names(result));
    }
    expect(seen).toEqual(Array.from({ length: 250 }, (_, i) => padded(i + 1)));
    // Loaded once in batches, not once per page.
    expect(service).toHaveBeenCalledTimes(Math.ceil(250 / Math.min(cap, 100)));
  });

  it("Z to A reuses the loaded list", async () => {
    backend(25);
    await fetchCompaniesPage(client, filters, 1);
    const page = await fetchCompaniesPage(client, { ...filters, sortBy: "z_to_a" }, 1);
    expect(names(page.result)[0]).toBe(padded(25));
    expect(service).toHaveBeenCalledTimes(1);
  });

  it("never loads an unbounded list: too many companies use normal pages", async () => {
    backend(1001);
    const page = await fetchCompaniesPage(client, filters, 1);
    expect(page.result).toHaveLength(10);
    expect(page.total_count).toBe(1001);
    expect(service).toHaveBeenCalledTimes(2);
    expect(page.unsorted).toBe(true);
    // The normal order, and a list that can be sorted, are not flagged.
    expect(await fetchCompaniesPage(client, { ...filters, sortBy: "recently_added" }, 1))
      .not.toHaveProperty("unsorted");
    backend(1000);
    expect(await fetchCompaniesPage(client, { ...filters, search: "x" }, 1))
      .not.toHaveProperty("unsorted");
  });

  it("scrolling on much later uses the copy the first page came from", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      backend(250);
      await fetchCompaniesPage(client, filters, 1);
      expect(service).toHaveBeenCalledTimes(3);
      vi.setSystemTime(Date.now() + 10 * 60_000);
      backend(249); // the list changed meanwhile
      const second = await fetchCompaniesPage(client, filters, 2);
      expect(names(second.result)[0]).toBe(padded(11));
      expect(second.total_count).toBe(250);
      expect(service).toHaveBeenCalledTimes(3);
      expect((await fetchCompaniesPage(client, filters, 1)).total_count).toBe(249);
      expect(service).toHaveBeenCalledTimes(6);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a cancelled load sends no further batches, and can start again", async () => {
    backend(1000);
    const page = new AbortController();
    const load = fetchCompaniesPage(client, filters, 1, page.signal);
    page.abort();
    await expect(load).rejects.toThrow();
    await new Promise((r) => setTimeout(r, 20));
    expect(service).toHaveBeenCalledTimes(1);
    expect((await fetchCompaniesPage(client, filters, 1)).result).toHaveLength(10);
    expect(service).toHaveBeenCalledTimes(11);
  });

  it("an empty answer is an empty page", async () => {
    service.mockResolvedValue(undefined);
    expect(await fetchCompaniesPage(client, filters, 1)).toEqual({ result: [], total_count: 0 });
  });
});

it("setCachedFollowStatus changes one company in every cached list", () => {
  const row = (id: string) => ({ id, follow_status: false });
  const page = { result: [row("a"), row("b")], total_count: 2 };
  client.setQueryData(["companies-list", "", [], "a_to_z"], { pages: [page], pageParams: [1] });
  client.setQueryData(["companies-list", "by-name", "", []], [row("a"), row("b")]);
  client.setQueryData(["companies-list", "by-name", "x", []], null);
  client.setQueryData(["followings-all"], page);
  setCachedFollowStatus(client, "b", true);
  const expected = [row("a"), { id: "b", follow_status: true }];
  expect(client.getQueryData(["companies-list", "", [], "a_to_z"])).toEqual({
    pages: [{ result: expected, total_count: 2 }],
    pageParams: [1],
  });
  expect(client.getQueryData(["companies-list", "by-name", "", []])).toEqual(expected);
  expect(client.getQueryData(["followings-all"])).toEqual({ result: expected, total_count: 2 });
});

it("setCachedFollowStatus leaves the age and the staleness of a list alone", async () => {
  const fresh = ["companies-list", "by-name", "", []];
  const stale = ["companies-list", "", [], "a_to_z"];
  for (const key of [fresh, stale]) client.setQueryData(key, [{ id: "a" }], { updatedAt: 5 });
  await client.invalidateQueries({ queryKey: stale });
  setCachedFollowStatus(client, "a", true);
  expect(client.getQueryState(fresh)).toMatchObject({ dataUpdatedAt: 5, isInvalidated: false });
  expect(client.getQueryState(stale)).toMatchObject({ dataUpdatedAt: 5, isInvalidated: true });
});

it("refreshAfterFollow marks the lists for reloading only after a failure", () => {
  const key = ["companies-list", "by-name", "", []];
  client.setQueryData(key, []);
  refreshAfterFollow(client, false);
  expect(client.getQueryState(key)?.isInvalidated).toBe(false);
  refreshAfterFollow(client, true);
  expect(client.getQueryState(key)?.isInvalidated).toBe(true);
});

it("uniqueCompanies keeps the first of each and the order", () => {
  expect(uniqueCompanies([{ id: "b", name: "1" }, { id: "a" }, { id: "b", name: "2" }])).toEqual([
    { id: "b", name: "1" },
    { id: "a" },
  ]);
});

it.each([
  ["one two three four five six seven", "one two three four five six seven"],
  ["one two three four five six seven eight", "one two three four five six seven..."],
  ["<p>S&amp;W&nbsp;it&rsquo;s</p><p>&quot;ok&quot; &#128512;</p>", "S&W it’s \"ok\" 😀"],
  ["<style>p{color:red}</style>5 < 6", "5 < 6"],
  ["<p><br></p>", ""],
  [null, ""],
])("companySummary(%j)", (html, text) => {
  expect(companySummary(html)).toBe(text);
});

describe("fetchAllFollowings", () => {
  const followings = vi.mocked(fetchFollowings);
  const serve = (count: number, cap: number, total: number | undefined = count) =>
    followings.mockReset().mockImplementation(async ({ page = 1, limit = 10 }) => {
      const size = Math.min(limit, cap);
      const ids = Array.from({ length: count }, (_, i) => ({ id: `c${i}` }));
      return { result: ids.slice((page - 1) * size, page * size), total_count: total };
    });

  it.each([
    [0, 1000, 1],
    [8, 1000, 1],
    [250, 1000, 3],
    [250, 50, 5],
  ])("loads all %i (backend caps limit at %i) in %i requests", async (count, cap, requests) => {
    serve(count, cap);
    const { result, total_count } = await fetchAllFollowings();
    expect([result.length, total_count]).toEqual([count, count]);
    expect(followings).toHaveBeenCalledTimes(requests);
  });

  it("a missing or wrong total neither cuts the list nor loops", async () => {
    serve(120, 1000, undefined);
    followings.mockImplementationOnce(async () => ({ result: [{ id: "c0" }, { id: "c0" }] }));
    expect((await fetchAllFollowings()).result.map((r) => r.id)).toContain("c119");
    followings.mockReset().mockResolvedValue({ result: [{ id: "a" }], total_count: 9 });
    expect((await fetchAllFollowings()).result).toEqual([{ id: "a" }]);
    expect(followings).toHaveBeenCalledTimes(2);
  });

  it("stops when cancelled", async () => {
    serve(250, 1000);
    const stop = new AbortController();
    const load = fetchAllFollowings(stop.signal);
    stop.abort();
    await expect(load).rejects.toThrow();
    expect(followings).toHaveBeenCalledTimes(1);
  });
});

it.each([
  [{ industry_id: 2 }, true],
  [{ industry_id: 22 }, false],
  [{ industry_id: "1, 2" }, true],
  [{ industry: "", industry_name: "media,  Arts" }, true],
  [{ industry_name: "Food, Media, Arts" }, true],
  [{ industry: "Media" }, false],
  [{ industry: { id: 2, name: "x" } }, true],
  [{ industries: [{ name: "Food" }, { name: "Media, Arts" }] }, true],
  [{ job_sector: 2 }, false],
  [{ job_sector: "Media, Arts" }, true],
  [{ industry_id: null }, false],
  [{}, false],
])("isInIndustries(%j) is %s", (fields, expected) => {
  expect(isInIndustries({ id: "a", ...fields }, ["2"], ["Media, Arts"])).toBe(expected);
});

it("hasIndustryInfo: a company without an industry is still an answer", () => {
  expect(hasIndustryInfo([{ id: "a" }, { id: "b", industry_id: null }])).toBe(true);
  expect(hasIndustryInfo([{ id: "a" }])).toBe(false);
});

it("searchFollowings and sortFollowings leave the cached list alone", () => {
  const rows = [
    { id: "1", name: "beta", created_at: "2026-01-01" },
    { id: "2", name: " Alpha", created_at: "2026-02-01" },
    { id: "3", name: null, created_at: "nonsense" },
  ];
  const ids = (sort: string) => sortFollowings(rows, sort).map((r) => r.id).join("");
  expect([ids("a_to_z"), ids("z_to_a"), ids("recently_added")]).toEqual(["321", "123", "213"]);
  expect(rows.map((r) => r.id).join("")).toBe("123");
  expect(searchFollowings(rows, " ALPHA ")).toEqual([rows[1]]);
  expect(searchFollowings(rows, "  ")).toBe(rows);
});

it("applyConfirmedFollow: an unfollowed company leaves the tab and the count at once", () => {
  const row = (id: string) => ({ id, follow_status: true });
  client.setQueryData(["companies-list", "by-name", "", []], [row("a")]);
  client.setQueryData(["followings-all"], { result: [row("a"), row("b")], total_count: 2 });
  client.setQueryData(["followings-count"], { result: [], total_count: 2 });
  applyConfirmedFollow(client, { companyId: "a", wasFollowing: true });
  expect(client.getQueryData(["followings-all"])).toEqual({ result: [row("b")], total_count: 1 });
  expect(client.getQueryData(["followings-count"])).toMatchObject({ total_count: 1 });
  expect(client.getQueryData(["companies-list", "by-name", "", []])).toEqual([
    { id: "a", follow_status: false },
  ]);
  applyConfirmedFollow(client, { companyId: "c", wasFollowing: false });
  expect(client.getQueryData(["followings-count"])).toMatchObject({ total_count: 2 });
  // Nothing loaded yet: nothing invented.
  const empty = new QueryClient();
  applyConfirmedFollow(empty, { companyId: "a", wasFollowing: true });
  expect(empty.getQueryData(["followings-count"])).toBeUndefined();
});
