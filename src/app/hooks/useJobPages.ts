"use client";

import { useEffect, useMemo } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import type { FetchJobsPayload } from "@/services/jobs.services";
import { blockIfOffline } from "@/lib/offlineToast";
import {
  FULL_LIST,
  type JobRow,
  fetchFullList,
  jobsOfPage,
  keepFirstPage,
  totalOfPage,
  uniqueJobs,
} from "@/lib/jobList";

const PAGE_SIZE = 10;

export interface JobTabOptions {
  /** This tab is the one on screen. */
  isOpen: boolean;
  /** Searched, filtered or sorted: that happens in the browser, over every page. */
  needsAllPages: boolean;
}

interface Options extends JobTabOptions {
  queryKey: string;
  fetchPage: (payload: FetchJobsPayload) => Promise<Parameters<typeof jobsOfPage>[0]>;
  enabled?: boolean;
}

/**
 * One tab of the /jobs page that loads 10 jobs at a time (see useSavedJobs and
 * useRecommendedJobs). While another tab is open only the first page is kept: it
 * holds the total for the side panel, and a refresh is one request however long
 * the list is.
 *
 * Search, filters and sort need the whole list. That is a query of its own, in
 * batches of 100, which stays cached when the tab is left. Once the backend can
 * search, filter and sort these lists, it can go.
 */
export function useJobPages({ queryKey, fetchPage, enabled = true, isOpen, needsAllPages }: Options) {
  const queryClient = useQueryClient();
  const {
    data,
    error,
    isError,
    isPaused,
    isFetching,
    isFetchingNextPage,
    isFetchNextPageError,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useInfiniteQuery({
    queryKey: [queryKey],
    enabled,
    queryFn: ({ pageParam }) => fetchPage({ limit: PAGE_SIZE, page: pageParam }),
    getNextPageParam: (lastPage, allPages) =>
      allPages.length < Math.ceil(totalOfPage(lastPage) / PAGE_SIZE)
        ? allPages.length + 1
        : undefined,
    initialPageParam: 1,
  });

  // Not when the loaded pages are the whole list already.
  const needsFullList = needsAllPages && hasNextPage;
  const full = useQuery({
    queryKey: [queryKey, FULL_LIST],
    enabled: enabled && isOpen && needsFullList,
    queryFn: ({ signal }) => fetchFullList(fetchPage, signal),
  });

  /** The backend's number; not known (yet): undefined. */
  const total = data ? totalOfPage(data.pages[0]) : undefined;
  // On another tab nothing keeps the full list up to date (a save there, say): it
  // counts as long as its total still is the one of the first page.
  const fullPages =
    needsFullList && (isOpen || totalOfPage(full.data?.pages[0]) === total)
      ? full.data?.pages
      : undefined;
  const pages = fullPages ?? data?.pages;
  const jobs = useMemo<JobRow[]>(() => uniqueJobs(pages?.flatMap(jobsOfPage) ?? []), [pages]);

  // Offline, React Query pauses a request instead of failing it.
  let status: "loading" | "failed" | "ready" = "ready";
  if (!data) status = isError || isPaused ? "failed" : "loading";

  const hasMore = hasNextPage && !fullPages;
  // Not while the loaded pages are being refreshed (after an unsave the next page
  // starts one job earlier), and after a failure the user decides to retry.
  const canLoadMore =
    isOpen && hasMore && !needsAllPages && !isFetching && !isError && !isPaused;
  const fullFailed = needsFullList && !full.data && (full.isError || full.isPaused);
  const moreFailed = needsFullList
    ? fullFailed
    : hasNextPage && (isPaused || (isError && !isFetching));

  useEffect(() => {
    if (!isOpen) void keepFirstPage(queryClient, queryKey);
  }, [isOpen, queryClient, queryKey]);

  return {
    status,
    jobs,
    total,
    /** Offline there is no error to name: null. */
    error: isPaused || full.isPaused ? null : fullFailed ? full.error : error,
    hasMore,
    canLoadMore,
    isLoadingMore: isFetchingNextPage || (needsFullList && full.isLoading),
    moreFailed,
    /** Jobs that are not in `jobs` are still on their way. */
    isIncomplete: fullPages
      ? full.isFetching
      : !moreFailed && (hasNextPage || (isFetching && (total ?? 0) > jobs.length)),
    loadMore: fetchNextPage,
    retry: () => {
      if (blockIfOffline()) return;
      if (fullFailed) void full.refetch();
      else if (isFetchNextPageError) void fetchNextPage();
      else void refetch();
    },
  };
}
