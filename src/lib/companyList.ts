// Helpers of the company list (components/company/CompaniesList.tsx).

import type { QueryClient } from "@tanstack/react-query";
import {
  fetchCompaniesList,
  fetchFollowings,
  type CompanyListPayload,
} from "@/services/company.services";

/** Every cached company list: all searches, filters and sort orders. */
export const COMPANIES_LIST_KEY = ["companies-list"] as const;
/** Under it, so that whatever refreshes the lists refreshes the whole-list copies. */
const BY_NAME_KEY = [...COMPANIES_LIST_KEY, "by-name"] as const;
export const COMPANIES_PAGE_SIZE = 10;

/** The Following tab: every company the user follows, and how many there are. */
export const FOLLOWINGS_KEY = ["followings-all"] as const;
export const FOLLOWINGS_COUNT_KEY = ["followings-count"] as const;

/** Every running follow / unfollow, from the list and from a company page. */
export const FOLLOW_MUTATION_KEY = ["follow-company"] as const;
export type FollowVariables = { companyId: string; wasFollowing: boolean };

// Bounds of the "whole list" load below: at most 10 requests of 100 companies
// (fewer companies when the backend caps `limit`). Above it `unsorted` is set.
const NAME_SORT_BATCH = 100;
const NAME_SORT_MAX_REQUESTS = 10;

// The Following tab shows everything at once: 100 per request, and a stop far
// above what anybody follows (10,000).
const FOLLOWINGS_BATCH = 100;
const FOLLOWINGS_MAX_REQUESTS = 100;

export interface CompanyRow {
  id: string;
  name?: string | null;
  follow_status?: boolean;
  [field: string]: unknown;
}

export interface CompanyPage {
  result: CompanyRow[];
  total_count: number;
  /** Sorting by name was asked for, but there are too many companies to do it. */
  unsorted?: true;
}

export interface CompanyListFilters {
  search: string;
  industryIds: string[];
  sortBy: string;
}

const toPage = (body: Partial<CompanyPage> | null | undefined): CompanyPage => ({
  result: body?.result ?? [],
  total_count: Number(body?.total_count) || 0,
});

/** Same company twice (the list moved between two page requests): keep the first. */
export function uniqueCompanies(rows: CompanyRow[]): CompanyRow[] {
  const seen = new Set<string>();
  return rows.filter((row) => !seen.has(row.id) && seen.add(row.id));
}

/**
 * Every company that matches, or null when there are too many to load at once.
 * The size of a batch is read from the answer, in case the backend caps `limit`.
 */
async function fetchAllMatches(
  filters: CompanyListPayload,
  signal: AbortSignal,
): Promise<CompanyRow[] | null> {
  const load = async (page: number) => {
    signal.throwIfAborted();
    return toPage(await fetchCompaniesList({ ...filters, page, limit: NAME_SORT_BATCH }));
  };

  const first = await load(1);
  if (first.result.length === 0) return [];
  const requests = Math.ceil(first.total_count / first.result.length);
  if (requests > NAME_SORT_MAX_REQUESTS) return null;

  const rows = [...first.result];
  for (let page = 2; page <= requests; page++) rows.push(...(await load(page)).result);
  return uniqueCompanies(rows);
}

/** Query of the "whole list" copy; `data` is null when the list is too long. */
export const allMatchesQuery = (search: string, industryIds: string[]) => ({
  queryKey: [...BY_NAME_KEY, search, industryIds],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    fetchAllMatches(
      {
        search_text: search,
        industry_id: industryIds.length > 0 ? industryIds.join(", ") : undefined,
        sort_by: "a_to_z",
      },
      signal,
    ),
  gcTime: 30 * 60_000,
});

const byNameAscending = (a: CompanyRow, b: CompanyRow) =>
  (a.name ?? "").trim().localeCompare((b.name ?? "").trim());

/**
 * One page of the All tab.
 *
 * The backend ignores `sort_by` here. Sorting only the pages loaded so far makes
 * later companies jump into the middle of the list, so for A to Z / Z to A the
 * matching companies are loaded once (cached), sorted, and handed out page by
 * page. Above the limit the page is in the backend's order and says `unsorted`.
 *
 * Once the backend applies `sort_by`, delete fetchAllMatches() and this branch.
 */
export async function fetchCompaniesPage(
  queryClient: QueryClient,
  { search, industryIds, sortBy }: CompanyListFilters,
  page: number,
  signal: AbortSignal,
): Promise<CompanyPage> {
  const filters: CompanyListPayload = {
    search_text: search,
    industry_id: industryIds.length > 0 ? industryIds.join(", ") : undefined,
    sort_by: sortBy,
  };

  const byName = sortBy === "a_to_z" || sortBy === "z_to_a";
  if (byName) {
    const query = allMatchesQuery(search, industryIds);
    const { queryKey } = query;
    // Nobody waits for this page any more: stop loading the batches as well.
    const stop = () => void queryClient.cancelQueries({ queryKey, exact: true });
    signal.addEventListener("abort", stop);
    const all = await queryClient
      .fetchQuery({
        ...query,
        // Only the first page refreshes the copy. The next ones are cut from the
        // same copy, however late they are asked for: no batch is loaded again,
        // and no company is skipped because the list changed in between.
        staleTime: page === 1 ? 60_000 : Infinity,
      })
      .finally(() => signal.removeEventListener("abort", stop));
    if (all) {
      const direction = sortBy === "a_to_z" ? 1 : -1;
      const sorted = [...all].sort((a, b) => direction * byNameAscending(a, b));
      const start = (page - 1) * COMPANIES_PAGE_SIZE;
      return {
        result: sorted.slice(start, start + COMPANIES_PAGE_SIZE),
        total_count: all.length,
      };
    }
  }

  const own = toPage(
    await fetchCompaniesList({ ...filters, page, limit: COMPANIES_PAGE_SIZE }),
  );
  return byName ? { ...own, unsorted: true } : own;
}

/** Every company the user follows, each once. The backend may cap the batch size. */
export async function fetchAllFollowings(signal?: AbortSignal): Promise<CompanyPage> {
  let result: CompanyRow[] = [];
  let loaded = 0;
  for (let page = 1; page <= FOLLOWINGS_MAX_REQUESTS; page++) {
    signal?.throwIfAborted();
    const answer = toPage(await fetchFollowings({ page, limit: FOLLOWINGS_BATCH }));
    const known = result.length;
    result = uniqueCompanies([...result, ...answer.result]);
    loaded += answer.result.length;
    // The end: everything counted is here, or a page brought nothing new.
    if (loaded === answer.total_count || result.length === known) break;
  }
  return { result, total_count: result.length };
}

const INDUSTRY_FIELDS = [
  "industry",
  "industries",
  "industry_id",
  "industry_ids",
  "industry_name",
  "job_sector",
] as const;

/** False when the answer says nothing about industries, for any company. */
export const hasIndustryInfo = (rows: CompanyRow[]) =>
  rows.some((row) => INDUSTRY_FIELDS.some((field) => field in row));

const industryName = (value: unknown) =>
  String(value).replace(/&amp;/g, "&").replace(/\s+/g, " ").trim().toLowerCase();

/**
 * Is the company in one of these industries? The followings answer has no fixed
 * shape for it: an id, a name, an object, an array, or a comma-separated text.
 */
export function isInIndustries(row: CompanyRow, ids: string[], names: string[]): boolean {
  const wantedIds = new Set(ids);
  const wantedNames = names.map(industryName);

  const matches = (value: unknown, byId: boolean): boolean => {
    if (value == null) return false;
    if (Array.isArray(value)) return value.some((item) => matches(item, byId));
    if (typeof value === "object") {
      const { id, name } = value as { id?: unknown; name?: unknown };
      return (byId && id != null && wantedIds.has(String(id))) || matches(name, false);
    }
    // Names can hold a comma themselves ("Media, Arts"), so look for the whole
    // name between separators instead of splitting the text.
    const list = `,${industryName(value).replace(/\s*,\s*/g, ",")},`;
    return (
      wantedNames.some((name) => list.includes(`,${name.replace(/\s*,\s*/g, ",")},`)) ||
      (byId && list.split(",").some((part) => wantedIds.has(part)))
    );
  };
  // A sector has ids of its own: only its name can say something about industries.
  return INDUSTRY_FIELDS.some((field) => matches(row[field], field !== "job_sector"));
}

/** Followed companies whose name, address or visible description has `search`. */
export function searchFollowings(rows: CompanyRow[], search: string): CompanyRow[] {
  const term = search.trim().toLowerCase();
  if (!term) return rows;
  return rows.filter((row) =>
    [row.name, row.address, plainText(row.description as string | null)].some((text) =>
      String(text ?? "").toLowerCase().includes(term),
    ),
  );
}

/** "Recently Added" = the date the company was added; without dates, as received. */
export function sortFollowings(rows: CompanyRow[], sortBy: string): CompanyRow[] {
  if (sortBy === "a_to_z") return [...rows].sort(byNameAscending);
  if (sortBy === "z_to_a") return [...rows].sort((a, b) => byNameAscending(b, a));
  const added = (row: CompanyRow) => Date.parse(String(row.created_at ?? "")) || 0;
  return [...rows].sort((a, b) => added(b) - added(a));
}

/** Sets one company's follow state in every cached list, and in nothing else. */
export function setCachedFollowStatus(
  queryClient: QueryClient,
  companyId: string,
  following: boolean,
): void {
  const inRows = (rows: CompanyRow[]) =>
    rows.map((row) => (row.id === companyId ? { ...row, follow_status: following } : row));

  type Cached =
    | { pages: CompanyPage[] }
    | { result?: CompanyRow[] }
    | CompanyRow[]
    | null
    | undefined;
  const update = (old: Cached): Cached => {
    if (!old) return old;
    if (Array.isArray(old)) return inRows(old);
    if ("pages" in old) {
      return {
        ...old,
        pages: old.pages.map((page) => ({ ...page, result: inRows(page.result) })),
      };
    }
    return old.result ? { ...old, result: inRows(old.result) } : old;
  };

  const cache = queryClient.getQueryCache();
  for (const queryKey of [COMPANIES_LIST_KEY, FOLLOWINGS_KEY]) {
    for (const query of cache.findAll({ queryKey })) {
      // Changing one row does not make the rest of the list any fresher.
      const { dataUpdatedAt: updatedAt, isInvalidated } = query.state;
      queryClient.setQueryData<Cached>(query.queryKey, update, { updatedAt });
      if (isInvalidated) query.invalidate();
    }
  }
}

/**
 * After the server confirmed a follow / unfollow: every cached list, the
 * Following tab and its count are right before anything is loaded again. (A
 * newly followed company joins the Following tab with the next load.)
 */
export function applyConfirmedFollow(
  queryClient: QueryClient,
  { companyId, wasFollowing }: FollowVariables,
): void {
  setCachedFollowStatus(queryClient, companyId, !wasFollowing);
  if (wasFollowing) {
    queryClient.setQueryData<CompanyPage>(FOLLOWINGS_KEY, (old) => {
      if (!old) return old;
      const result = old.result.filter((row) => row.id !== companyId);
      return { ...old, result, total_count: result.length };
    });
  }
  queryClient.setQueryData<{ total_count?: number }>(FOLLOWINGS_COUNT_KEY, (old) =>
    old && {
      ...old,
      total_count: Math.max(0, Number(old.total_count ?? 0) + (wasFollowing ? -1 : 1)),
    },
  );
}

/**
 * After the last running follow. A successful one is already in every cached
 * list, so nothing is loaded again, except a list whose first load it cancelled.
 * After a failure the real state is unknown: read the lists again.
 */
export function refreshAfterFollow(queryClient: QueryClient, anyFailed: boolean): void {
  if (anyFailed) {
    void queryClient.invalidateQueries({ queryKey: COMPANIES_LIST_KEY });
    return;
  }
  void queryClient.refetchQueries({
    queryKey: COMPANIES_LIST_KEY,
    type: "active",
    predicate: (query) => query.state.data === undefined,
  });
}

/** The visible text of a rich-text description: no tags, no codes ("&rsquo;"). */
export function plainText(description?: string | null): string {
  if (!description) return "";
  const withoutTags = description
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ");
  // The parsed document is never shown: this only decodes the entities.
  const text =
    typeof DOMParser === "undefined"
      ? withoutTags
      : (new DOMParser().parseFromString(withoutTags, "text/html").body.textContent ?? "");
  return text.replace(/\s+/g, " ").trim();
}

/** Card text: the visible description, cut after `maxWords`. "" when there is none. */
export function companySummary(description?: string | null, maxWords = 7): string {
  const words = plainText(description).split(" ").filter(Boolean);
  return words.slice(0, maxWords).join(" ") + (words.length > maxWords ? "..." : "");
}
