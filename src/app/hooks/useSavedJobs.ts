"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { fetchSavedJobs } from "@/services/jobs.services";
import { useHasSession } from "@/app/hooks/useHasSession";
import { type JobTabOptions, useJobPages } from "@/app/hooks/useJobPages";
import { isUnauthenticatedError } from "@/lib/authError";
import { refreshSavedJobs } from "@/lib/jobList";
import { blockIfOffline } from "@/lib/offlineToast";

/**
 * - `loading`: not known yet
 * - `failed`: nothing to show, `retry` tries again
 * - `signedOut`: the session ended while the page was open
 * - `ready`: `jobs` holds what is loaded (nothing for a visitor)
 */
export type SavedJobsStatus = "loading" | "failed" | "signedOut" | "ready";

/** The Saved tab of the /jobs page: useJobPages for a logged-in user. */
export function useSavedJobs(options: JobTabOptions) {
  const queryClient = useQueryClient();
  const session = useHasSession();
  const hasSession = session.data;
  // Tells a session that ended while the page is open from a visitor.
  const [hadSession, setHadSession] = useState(false);
  if (hasSession === true && !hadSession) setHadSession(true);

  const list = useJobPages({
    ...options,
    queryKey: "saved-jobs",
    fetchPage: fetchSavedJobs,
    enabled: hasSession === true,
  });

  let status: SavedJobsStatus = "ready";
  if (isUnauthenticatedError(list.error) || (hadSession && hasSession === false)) {
    status = "signedOut";
  } else if (hasSession === undefined && list.status !== "ready") {
    status = session.isError || session.isPaused ? "failed" : "loading";
  } else if (hasSession) {
    status = list.status;
  }

  return {
    ...list,
    status,
    // Not known: no number, because 0 would say that nothing is saved.
    total: status === "ready" ? (list.total ?? 0) : undefined,
    error: session.isPaused ? null : list.error,
    hasMore: list.hasMore && status === "ready",
    retry: () => {
      // The list loads by itself once the session check says "logged in".
      if (hasSession !== undefined) list.retry();
      else if (!blockIfOffline()) void session.refetch();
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
