// Helpers of the job list (components/jobs/JobListing.tsx) and of saving a job
// anywhere (app/hooks/useSaveJob.ts).

import type { Query, QueryClient } from "@tanstack/react-query";
import type { FetchJobsPayload } from "@/services/jobs.services";

/** Every running save / unsave: see app/hooks/useSaveJob.ts. */
export const SAVE_JOB_MUTATION_KEY = ["save-job"] as const;
export type SaveJobVariables = { jobId: string; saved: boolean };

export interface JobRow {
  id: string;
  saved_jobs?: unknown;
  [field: string]: unknown;
}

const MIN_SEARCH_LENGTH = 2;

/** The term that is really searched for: no outer spaces, "" when too short. */
export function toSearchTerm(text: string): string {
  const term = text.trim();
  return term.length >= MIN_SEARCH_LENGTH ? term : "";
}

/** What is picked in the filter pop-up: ids of companies, labels of the rest. */
export interface JobFilters {
  company_id: string[];
  jobsector: string[];
  employment_type: string[];
  job_location: string[];
}

export const EMPTY_JOB_FILTERS: JobFilters = {
  company_id: [],
  jobsector: [],
  employment_type: [],
  job_location: [],
};

export const hasJobFilter = (filters: JobFilters): boolean =>
  Object.values(filters).some((picked) => picked.length > 0);

/** The part of the backend's filter list that is needed to recognise a pick. */
export interface JobFilterOptions {
  company?: { id: string | number; name: string }[];
  employment_type?: { name: string; label: string }[];
}

const plain = (value: unknown): string => String(value ?? "").trim().toLowerCase();
/** "Full-time", "Full Time" and "full_time" are one type. */
const typeKey = (value: unknown): string => plain(value).replace(/[\s_-]+/g, "");
const locationsOf = (job: JobRow): string[] =>
  (Array.isArray(job.location) ? job.location : [job.location]).map(plain).filter(Boolean);

/**
 * Search and filters of the tabs that filter in the browser (Saved, Featured,
 * Recommended, Applied). `options` may still be unknown.
 */
export function filterJobs<T extends JobRow>(
  jobs: T[],
  searchText: string,
  filters: JobFilters,
  options?: JobFilterOptions,
): T[] {
  const term = toSearchTerm(searchText).toLowerCase();
  if (!term && !hasJobFilter(filters)) return jobs;

  const companyIds = new Set(filters.company_id);
  // A job whose company id the filter list does not know is matched by name.
  const companies = Array.isArray(options?.company) ? options.company : [];
  const knownIds = new Set(companies.map(({ id }) => String(id)));
  const companyNames = new Set(
    companies.filter(({ id }) => companyIds.has(String(id))).map(({ name }) => plain(name)),
  );
  // The pop-up picks a label; a job may carry the label or the backend's name.
  const types = new Set(filters.employment_type.map(typeKey));
  const allTypes = Array.isArray(options?.employment_type) ? options.employment_type : [];
  for (const { name, label } of allTypes) {
    if (name && types.has(typeKey(label))) types.add(typeKey(name));
  }
  const sectors = new Set(filters.jobsector.map(plain));
  const locations = new Set(filters.job_location.map(plain));

  return jobs.filter((job) => {
    if (
      term &&
      ![plain(job.title), plain(job.company_name), plain(job.job_sector), ...locationsOf(job)]
        .some((text) => text.includes(term))
    ) {
      return false;
    }
    const companyId = String(job.company_id);
    return (
      (!companyIds.size ||
        companyIds.has(companyId) ||
        (!knownIds.has(companyId) && companyNames.has(plain(job.company_name)))) &&
      (!sectors.size || sectors.has(plain(job.job_sector))) &&
      (!types.size || types.has(typeKey(job.employment_type))) &&
      (!locations.size || locationsOf(job).some((place) => locations.has(place)))
    );
  });
}

/**
 * Puts the search term in the address bar without asking the server for the page
 * again (Next keeps useSearchParams() in step with the native history calls).
 * `push` makes the search a step of its own for browser Back.
 */
export function writeSearchToUrl(term: string, mode: "push" | "replace"): void {
  const url = new URL(window.location.href);
  if (term) url.searchParams.set("q", term);
  else url.searchParams.delete("q");
  const href = url.pathname + url.search + url.hash;
  if (mode === "push") window.history.pushState(null, "", href);
  else window.history.replaceState(null, "", href);
}

// Some job services return the backend's whole answer, others its `data`.
export type JobPage = { data?: JobPage; result?: JobRow[]; total_count?: number } | null | undefined;
export const jobsOfPage = (page: JobPage): JobRow[] => page?.data?.result ?? page?.result ?? [];
export const totalOfPage = (page: JobPage): number =>
  Number(page?.data?.total_count ?? page?.total_count ?? 0);

/** Same job twice (the list moved between two page requests): keep the first. */
export function uniqueJobs<T extends { id: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((row) => !seen.has(row.id) && seen.add(row.id));
}

/** Second part of the key of a tab's whole list: ["saved-jobs", "all"]. */
export const FULL_LIST = "all";
const FULL_LIST_BATCH = 100;

/**
 * Every page of a list, in as few requests as possible. The size of a batch is
 * read from the first answer, in case the backend caps `limit`.
 */
export async function fetchFullList(
  fetchPage: (payload: FetchJobsPayload) => Promise<JobPage>,
  signal: AbortSignal,
): Promise<{ pages: JobPage[] }> {
  const first = await fetchPage({ limit: FULL_LIST_BATCH, page: 1 });
  const pages = [first];
  const batch = jobsOfPage(first).length;
  const requests = batch > 0 ? Math.ceil(totalOfPage(first) / batch) : 1;
  for (let page = 2; page <= requests; page++) {
    signal.throwIfAborted();
    pages.push(await fetchPage({ limit: FULL_LIST_BATCH, page }));
  }
  return { pages };
}

// Every cached answer that holds jobs with their saved flag.
const JOB_QUERY_KEYS = [
  "jobs",
  "featured-jobs",
  "recommended-jobs",
  "recommended-jobs-top",
  "saved-jobs",
  "applied-jobs",
  "job-details",
  "similar-jobs",
  "company-jobs",
];
const holdsJobs = (query: { queryKey: readonly unknown[] }) =>
  JOB_QUERY_KEYS.includes(String(query.queryKey[0]));

/**
 * Changes the jobs of one cached answer. The services do not agree on a shape:
 * `{ pages }`, `{ data }`, `{ result }`, `{ jobs }`, or `data` being one job.
 */
function mapJobs(node: unknown, change: (job: JobRow) => JobRow): unknown {
  if (Array.isArray(node)) return node.map((item) => mapJobs(item, change));
  if (!node || typeof node !== "object") return node;
  const box = node as Record<string, unknown>;
  for (const field of ["pages", "result", "jobs"]) {
    if (!Array.isArray(box[field])) continue;
    const rows = box[field] as unknown[];
    return {
      ...box,
      [field]: field === "pages" ? mapJobs(rows, change) : rows.map((row) => change(row as JobRow)),
    };
  }
  if (box.data && typeof box.data === "object") {
    const inner = box.data as JobRow;
    const isJob = typeof inner.id === "string";
    return { ...box, data: isJob ? change(inner) : mapJobs(inner, change) };
  }
  return node;
}

/** Sets one job's saved flag in every cached list and job page, nothing else. */
export function setCachedJobSaved(queryClient: QueryClient, { jobId, saved }: SaveJobVariables): void {
  // The job page compares with the text the backend sends; the lists take both.
  const flag = saved ? "1" : "0";
  for (const query of queryClient.getQueryCache().findAll({ predicate: holdsJobs })) {
    // Changing one flag does not make the rest of the answer any fresher.
    const { dataUpdatedAt: updatedAt, isInvalidated } = query.state;
    queryClient.setQueryData(
      query.queryKey,
      (old: unknown) => mapJobs(old, (job) => (job?.id === jobId ? { ...job, saved_jobs: flag } : job)),
      { updatedAt },
    );
    if (isInvalidated) query.invalidate();
  }
}

type SavedPage = NonNullable<JobPage>;

/** Takes a job off the cached Saved tab (its pages and its full list), and off the count. */
function removeFromSavedTab(queryClient: QueryClient, jobId: string): void {
  queryClient.setQueriesData<{ pages: SavedPage[] }>({ queryKey: ["saved-jobs"] }, (old) => {
    if (!old?.pages?.some((page) => jobsOfPage(page).some((job) => job.id === jobId))) return old;
    const strip = (page: SavedPage): SavedPage => {
      if (page?.data) return { ...page, data: strip(page.data) };
      if (!page?.result) return page;
      return {
        ...page,
        result: page.result.filter((job) => job.id !== jobId),
        total_count: Math.max(0, Number(page.total_count ?? 0) - 1),
      };
    };
    return { ...old, pages: old.pages.map(strip) };
  });
}

/** Before a save: no answer that is still on its way may bring the old flag back. */
export async function stopJobRefreshes(queryClient: QueryClient): Promise<void> {
  await queryClient.cancelQueries({
    // A first load has nothing to go back to: leave it running.
    predicate: (query) => holdsJobs(query) && query.state.data !== undefined,
  });
}

/**
 * A full list on its way for the first time can have been read before the save, and
 * its cards are usable meanwhile: start it again, or it brings the old flag back.
 */
async function restartFullLists(queryClient: QueryClient): Promise<void> {
  const predicate = ({ queryKey, state }: Query) =>
    queryKey[1] === FULL_LIST && state.data === undefined && state.fetchStatus !== "idle";
  const keys = queryClient.getQueryCache().findAll({ predicate }).map(({ queryKey }) => queryKey);
  await Promise.all(
    keys.map(async (queryKey) => {
      await queryClient.cancelQueries({ queryKey, exact: true });
      await queryClient.refetchQueries({ queryKey, exact: true });
    }),
  );
}

/** After the server confirmed a save / unsave: every list is right at once. */
export function applyConfirmedSave(queryClient: QueryClient, change: SaveJobVariables): void {
  setCachedJobSaved(queryClient, change);
  if (!change.saved) removeFromSavedTab(queryClient, change.jobId);
  void restartFullLists(queryClient);
}

/**
 * Loads one list again; while a save is running, no: it would bring the old flag
 * back. With `exact` its full list is left alone.
 */
export function refreshJobTab(
  queryClient: QueryClient,
  key: string,
  { exact = false }: { exact?: boolean } = {},
): void {
  if (queryClient.isMutating({ mutationKey: SAVE_JOB_MUTATION_KEY }) > 0) return;
  void queryClient.invalidateQueries({ queryKey: [key], exact });
}

/** Loads the Saved tab again; while a save is running, that save does it at its end. */
export const refreshSavedJobs = (queryClient: QueryClient): void =>
  refreshJobTab(queryClient, "saved-jobs");

/**
 * Drops every cached page of a tab but the first (not its full list). React Query refreshes a list
 * page by page, so all of them would be asked for again at every refresh.
 */
export async function keepFirstPage(queryClient: QueryClient, key: string): Promise<void> {
  const queryKey = [key];
  type Pages = { pages: unknown[]; pageParams: unknown[] };
  const isLong = () => (queryClient.getQueryData<Pages>(queryKey)?.pages.length ?? 0) > 1;
  if (!isLong()) return;
  // A request on its way would bring the other pages back.
  const wasLoading = queryClient.isFetching({ queryKey, exact: true }) > 0;
  await queryClient.cancelQueries({ queryKey, exact: true });
  if (isLong()) {
    const state = queryClient.getQueryState(queryKey);
    queryClient.setQueryData<Pages>(
      queryKey,
      (old) => old && { pages: old.pages.slice(0, 1), pageParams: old.pageParams.slice(0, 1) },
      { updatedAt: state?.dataUpdatedAt },
    );
  }
  if (wasLoading) refreshJobTab(queryClient, key, { exact: true });
}
