"use client";

// Thin hook around the CV pre-fill service. Returns the { questionId: answer }
// map on success, or null on any failure (so the modal silently falls back to
// the manual flow). A 30-day lock (SummaryLockedError) is RE-THROWN so the modal
// can show the lock screen. Exposes a status for the "Reading your CV…" state.

import { useCallback, useRef, useState } from "react";
import {
  parseCvToAnswers,
  type PrefillQuestion,
  type CvParseResult,
} from "@/services/cvPrefill.services";
import { SummaryLockedError } from "@/services/ai_summary.services";

export type PrefillStatus = "idle" | "parsing" | "done" | "error";

export function useCvPrefill() {
  const [status, setStatus] = useState<PrefillStatus>("idle");
  const inFlight = useRef(false);

  const prefill = useCallback(
    async (
      resumeUrl: string,
      questions: PrefillQuestion[],
    ): Promise<CvParseResult | null> => {
      if (!resumeUrl || !resumeUrl.trim() || questions.length === 0) return null;
      if (inFlight.current) return null;
      inFlight.current = true;
      setStatus("parsing");
      try {
        // Name and profile hints are NOT passed — the backend reads them itself.
        const result = await parseCvToAnswers(resumeUrl, questions);
        setStatus("done");
        return result;
      } catch (err) {
        setStatus("error");
        // A 30-day lock must reach the modal so it can show the lock screen; any
        // other failure just falls back to the normal questions (returns null).
        if (err instanceof SummaryLockedError) throw err;
        console.error("[useCvPrefill] parse failed:", err);
        return null;
      } finally {
        inFlight.current = false;
      }
    },
    [],
  );

  return { status, prefill };
}
