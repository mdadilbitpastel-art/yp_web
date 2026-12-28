"use client";

import { useQueryClient } from "@tanstack/react-query";
import { fetchRecomendedJobs } from "@/services/jobs.services";
import { type JobTabOptions, useJobPages } from "@/app/hooks/useJobPages";
import { refreshJobTab } from "@/lib/jobList";

/**
 * The Recommended tab of the /jobs page, for visitors too. The backend chooses the
 * jobs and their order; nothing of the profile is sent from here.
 */
export function useRecommendedJobs(options: JobTabOptions) {
  const queryClient = useQueryClient();
  const list = useJobPages({
    ...options,
    queryKey: "recommended-jobs",
    fetchPage: fetchRecomendedJobs,
  });

  return {
    ...list,
    // Once everything is loaded: the number of cards.
    total: list.status === "ready" && !list.hasMore ? list.jobs.length : list.total,
    /**
     * For opening the tab: the suggestions can have changed. Also the three jobs on
     * Home, so that both show the same. Not the full list, which grows with the
     * number of jobs on the site: it is loaded again when it is a minute old.
     */
    refresh: () => {
      refreshJobTab(queryClient, "recommended-jobs", { exact: true });
      refreshJobTab(queryClient, "recommended-jobs-top");
    },
  };
}
