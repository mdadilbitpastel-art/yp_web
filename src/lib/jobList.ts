// Helpers of the job list (components/jobs/JobListing.tsx) and of saving a job
// anywhere (app/hooks/useSaveJob.ts).

import type { QueryClient } from "@tanstack/react-query";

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

/** Same job twice (the list moved between two page requests): keep the first. */
export function uniqueJobs<T extends { id: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((row) => !seen.has(row.id) && seen.add(row.id));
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

type SavedPage = { data?: SavedPage; result?: JobRow[]; total_count?: number };

/** Takes a job off the cached Saved tab, and off its count. */
function removeFromSavedTab(queryClient: QueryClient, jobId: string): void {
  queryClient.setQueryData<{ pages: SavedPage[] }>(["saved-jobs"], (old) => {
    const rowsOf = (page: SavedPage) => page?.data?.result ?? page?.result ?? [];
    if (!old?.pages?.some((page) => rowsOf(page).some((job) => job.id === jobId))) return old;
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

/** After the server confirmed a save / unsave: every list is right at once. */
export function applyConfirmedSave(queryClient: QueryClient, change: SaveJobVariables): void {
  setCachedJobSaved(queryClient, change);
  if (!change.saved) removeFromSavedTab(queryClient, change.jobId);
}

/** After the last running save: a newly saved job joins the Saved tab here. */
export function refreshSavedJobs(queryClient: QueryClient): void {
  if (queryClient.isMutating({ mutationKey: SAVE_JOB_MUTATION_KEY }) > 1) return;
  void queryClient.invalidateQueries({ queryKey: ["saved-jobs"] });
}
