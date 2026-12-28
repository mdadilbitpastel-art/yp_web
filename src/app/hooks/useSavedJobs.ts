"use client";

import { useEffect, useMemo, useState } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { fetchSavedJobs } from "@/services/jobs.services";
import { useHasSession } from "@/app/hooks/useHasSession";
import { isUnauthenticatedError } from "@/lib/authError";
import { blockIfOffline } from "@/lib/offlineToast";
import {
  type JobRow,
  jobsOfPage,
  keepFirstSavedPage,
  refreshSavedJobs,
  totalOfPage,
  uniqueJobs,
} from "@/lib/jobList";

const PAGE_SIZE = 10;

interface Options {
  /** The Saved tab is the one on screen. */
  isOpen: boolean;
  /** Searched, filtered or sorted: that happens in the browser, over every page. */
  needsAllPages: boolean;
}

/**
 * - `loading`: not known yet
 * - `failed`: nothing to show, `retry` tries again
 * - `signedOut`: the session ended while the page was open
 * - `ready`: `jobs` holds what is loaded (nothing for a visitor)
 */
export type SavedJobsStatus = "loading" | "failed" | "signedOut" | "ready";

/**
 * The saved jobs of the /jobs page. While another tab is open only the first page
 * is kept: it holds the total for the side panel, and a refresh (every save, every
 * return) is one request however many jobs are saved.
 */
export function useSavedJobs({ isOpen, needsAllPages }: Options) {
  const queryClient = useQueryClient();
  const session = useHasSession();
  const hasSession = session.data;
  // Tells a session that ended while the page is open from a visitor.
  const [hadSession, setHadSession] = useState(false);
  if (hasSession === true && !hadSession) setHadSession(true);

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
    queryKey: ["saved-jobs"],
    enabled: hasSession === true,
    queryFn: ({ pageParam }) => fetchSavedJobs({ limit: PAGE_SIZE, page: pageParam }),
    getNextPageParam: (lastPage, allPages) =>
      allPages.length < Math.ceil(totalOfPage(lastPage) / PAGE_SIZE)
        ? allPages.length + 1
        : undefined,
    initialPageParam: 1,
  });

  const jobs = useMemo<JobRow[]>(
    () => uniqueJobs(data?.pages.flatMap(jobsOfPage) ?? []),
    [data],
  );

  let status: SavedJobsStatus = "ready";
  if (isUnauthenticatedError(error) || (hadSession && hasSession === false)) {
    status = "signedOut";
  } else if (hasSession === undefined && !data) {
    status = session.isError || session.isPaused ? "failed" : "loading";
  } else if (hasSession && !data) {
    status = isError || isPaused ? "failed" : "loading";
  }

  // Not known: no number, because 0 would say that nothing is saved.
  let total: number | undefined;
  if (status === "ready") total = data ? totalOfPage(data.pages[0]) : 0;

  // Not while the loaded pages are being refreshed (after an unsave the next page
  // starts one job earlier), and after a failure the user decides to retry.
  const canLoadMore = isOpen && hasNextPage && !isFetching && !isError && !isPaused;
  const moreFailed = hasNextPage && (isPaused || (isError && !isFetching));

  useEffect(() => {
    if (needsAllPages && canLoadMore) void fetchNextPage();
    // `data`: a quick answer can come without a render in which `canLoadMore` is false.
  }, [needsAllPages, canLoadMore, fetchNextPage, data]);

  useEffect(() => {
    if (!isOpen) void keepFirstSavedPage(queryClient);
  }, [isOpen, queryClient]);

  return {
    status,
    jobs,
    total,
    /** Offline there is no error to name: null. */
    error: isPaused || session.isPaused ? null : error,
    hasMore: hasNextPage && status === "ready",
    canLoadMore,
    isLoadingMore: isFetchingNextPage,
    moreFailed,
    /** Jobs that are not in `jobs` are still on their way. */
    isIncomplete:
      !moreFailed && (hasNextPage || (isFetching && (total ?? 0) > jobs.length)),
    loadMore: fetchNextPage,
    retry: () => {
      if (blockIfOffline()) return;
      // The list loads by itself once the session check says "logged in".
      if (hasSession === undefined) void session.refetch();
      else if (isFetchNextPageError) void fetchNextPage();
      else void refetch();
    },
    /**
     * For opening the tab: jobs can be saved in another window or in the mobile
     * app. It also finds out that the session is over.
     */
    refresh: () => {
      if (hasSession === undefined) void session.refetch();
      else refreshSavedJobs(queryClient);
    },
  };
}
