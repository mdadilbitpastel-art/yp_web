// Helpers of the company list (components/company/CompaniesList.tsx).

import type { QueryClient } from "@tanstack/react-query";
import {
  fetchCompaniesList,
  type CompanyListPayload,
} from "@/services/company.services";

/** Every cached company list: all searches, filters and sort orders. */
export const COMPANIES_LIST_KEY = ["companies-list"] as const;
/** Under it, so that whatever refreshes the lists refreshes the whole-list copies. */
const BY_NAME_KEY = [...COMPANIES_LIST_KEY, "by-name"] as const;
export const COMPANIES_PAGE_SIZE = 10;

// Bounds of the "whole list" load below: at most 10 requests of 100 companies
// (fewer companies when the backend caps `limit`). Above it `unsorted` is set.
const NAME_SORT_BATCH = 100;
const NAME_SORT_MAX_REQUESTS = 10;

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
    const queryKey = [...BY_NAME_KEY, search, industryIds];
    // Nobody waits for this page any more: stop loading the batches as well.
    const stop = () => void queryClient.cancelQueries({ queryKey, exact: true });
    signal.addEventListener("abort", stop);
    const all = await queryClient
      .fetchQuery({
        queryKey,
        queryFn: ({ signal }) => fetchAllMatches({ ...filters, sort_by: "a_to_z" }, signal),
        // Only the first page refreshes the copy. The next ones are cut from the
        // same copy, however late they are asked for: no batch is loaded again,
        // and no company is skipped because the list changed in between.
        staleTime: page === 1 ? 60_000 : Infinity,
        gcTime: 30 * 60_000,
      })
      .finally(() => signal.removeEventListener("abort", stop));
    if (all) {
      const direction = sortBy === "a_to_z" ? 1 : -1;
      const sorted = [...all].sort(
        (a, b) => direction * (a.name ?? "").trim().localeCompare((b.name ?? "").trim()),
      );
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
  for (const queryKey of [COMPANIES_LIST_KEY, ["followings-all"]]) {
    for (const query of cache.findAll({ queryKey })) {
      // Changing one row does not make the rest of the list any fresher.
      const { dataUpdatedAt: updatedAt, isInvalidated } = query.state;
      queryClient.setQueryData<Cached>(query.queryKey, update, { updatedAt });
      if (isInvalidated) query.invalidate();
    }
  }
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

/**
 * Card text from a rich-text description: no tags, no entity codes ("&amp;",
 * "&rsquo;"), cut after `maxWords`. "" when there is no text at all.
 */
export function companySummary(description?: string | null, maxWords = 7): string {
  if (!description) return "";
  const withoutTags = description
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ");
  // The parsed document is never shown: this only decodes the entities.
  const text =
    typeof DOMParser === "undefined"
      ? withoutTags
      : (new DOMParser().parseFromString(withoutTags, "text/html").body.textContent ?? "");
  const words = text.split(/\s+/).filter(Boolean);
  return words.slice(0, maxWords).join(" ") + (words.length > maxWords ? "..." : "");
}
