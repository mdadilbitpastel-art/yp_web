"use client";

import { useCallback } from "react";
import { useMutation, useMutationState, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { saveJob, unsaveJob } from "@/services/jobs.services";
import { ensureValidToken } from "@/lib/tokenManager";
import { isUnauthenticatedError } from "@/lib/authError";
import { showRequestError } from "@/lib/offlineToast";
import {
  SAVE_JOB_MUTATION_KEY,
  type SaveJobVariables,
  applyConfirmedSave,
  refreshSavedJobs,
  setCachedJobSaved,
  stopJobRefreshes,
} from "@/lib/jobList";

interface Options {
  /** Both from the page's own useAuthGate(), which also renders the login pop-up. */
  ensureAuthed: (actionLabel: string, onProceed: () => void) => void;
  openGate: (actionLabel?: string) => void;
  /** For a page that keeps jobs outside the query cache: the flag, also when undone. */
  onSavedChange?: (change: SaveJobVariables) => void;
}

/**
 * Save / unsave a job, the same way on every page. Several jobs can be saved at
 * once: each call changes only its own job, in every cached list, also when it is
 * undone. `savingJobIds` holds the running ones, whichever page started them.
 */
export function useSaveJob({ ensureAuthed, openGate, onSavedChange }: Options) {
  const queryClient = useQueryClient();

  const { mutate } = useMutation({
    mutationKey: SAVE_JOB_MUTATION_KEY,
    mutationFn: async ({ jobId, saved }: SaveJobVariables) => {
      await ensureValidToken();
      return saved ? saveJob({ id: jobId }) : unsaveJob({ id: jobId });
    },
    onMutate: async (change) => {
      await stopJobRefreshes(queryClient);
      setCachedJobSaved(queryClient, change);
      onSavedChange?.(change);
    },
    onSuccess: (_data, change) => {
      applyConfirmedSave(queryClient, change);
      toast.success(change.saved ? "Job saved successfully!" : "Job removed successfully!");
    },
    onError: (error, { jobId, saved }) => {
      const undone = { jobId, saved: !saved };
      setCachedJobSaved(queryClient, undone);
      onSavedChange?.(undone);
      if (isUnauthenticatedError(error)) {
        openGate(saved ? "save this job" : "remove this saved job");
      } else {
        showRequestError(error, saved ? "Failed to save job" : "Failed to remove saved job");
      }
    },
    // A moment later: here this save still counts as running, so two that end
    // together would each leave the reload to the other.
    onSettled: () => {
      setTimeout(() => refreshSavedJobs(queryClient), 0);
    },
  });

  const savingJobIds = useMutationState({
    filters: { mutationKey: SAVE_JOB_MUTATION_KEY, status: "pending" },
    select: (mutation) => (mutation.state.variables as SaveJobVariables).jobId,
  });

  /** Asks to log in when needed. Unsaving needs no confirmation. */
  const toggleSave = useCallback(
    (jobId: string, isSaved: boolean) => {
      ensureAuthed("save this job", () => {
        // A second click can land before the button is disabled.
        const running = queryClient.isMutating({
          mutationKey: SAVE_JOB_MUTATION_KEY,
          predicate: ({ state }) =>
            (state.variables as SaveJobVariables | undefined)?.jobId === jobId,
        });
        if (running === 0) mutate({ jobId, saved: !isSaved });
      });
    },
    [ensureAuthed, mutate, queryClient],
  );

  return { toggleSave, savingJobIds };
}
