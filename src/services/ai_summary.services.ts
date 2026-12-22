// Migrated to strict Server Actions in src/app/actions/aiSummary.ts — this file
// no longer uses the legacy axios client (removed). The actions surface the gateway's UNAUTHENTICATED
// signal by throwing an UnauthenticatedError so call sites can open the login
// gate (never force-logout — REQUIREMENTS §5 R4).

import {
  fetchAISummaryQuestionsAction,
  addAISummaryAction,
  generateSummaryAction,
  cvPrefillAction,
  type GenerateSummaryPayload,
} from "@/app/actions/aiSummary";
import { UnauthenticatedError } from "@/lib/authError";

export type { GenerateSummaryPayload };

// Thrown when a summary call is refused by the 30-day rule (backend 429). The
// caller shows the lock screen instead of continuing.
export class SummaryLockedError extends Error {
  /** When the user can generate again (if the backend sent it). */
  nextGenerationAt: string | null;
  constructor(message: string, nextGenerationAt: string | null = null) {
    super(message);
    this.name = "SummaryLockedError";
    this.nextGenerationAt = nextGenerationAt;
  }
}

// The backend's 30-day refusal message (same text for generate + cv-prefill).
const isLockedMessage = (message?: string): boolean =>
  /once every 30 days|next one is available/i.test(message ?? "");

export interface SaveSummaryPayload {
  qa_json?: Array<{ question: string; answer: string }>;
  strengths_summary: string;
  interests_summary: string;
  // Backend reads `ai_model` (see generate-summary guide §7). Previously sent as
  // `ai_modal`, which the backend ignored (model saved empty).
  ai_model: string;
}

// Shape of the finished summary returned by POST generate-summary (`data`).
export interface GeneratedSummary {
  /** The summary, Markdown, already cleaned by the backend — show as-is. */
  strengths_summary: string;
  /** Always "" (only the strengths summary is generated). */
  interests_summary: string;
  /** gpt-4o-mini, gpt-3.5-turbo, or "dummy" if the AI failed. */
  ai_model: string;
  /** When the 30-day window started (UTC). null for a dummy (no lock). */
  ai_generation_time: string | null;
  /** When the user can generate again. null for a dummy. */
  next_generation_at: string | null;
  /** true when the AI failed and a profile-only fallback summary was returned. */
  is_dummy: boolean;
}

// The action's `data` is the verbatim backend body; the questions modal reads
// `apiQuestions?.data?.questions`, so the service returns `res.data` to
// preserve that exact shape.

export const fetchAISummaryQuestions = async () => {
  const res = await fetchAISummaryQuestionsAction();
  if (res.status !== "OK") {
    if (res.code === "UNAUTHENTICATED") throw new UnauthenticatedError(res.message);
    throw new Error(res.message || "Failed to fetch AI summary questions");
  }
  return res.data as {
    data: {
      questions: {
        id: string;
        question: string;
        placeholder: string;
        max_length: string;
        question_type: "strengths" | "interests";
        description?: string;
      }[];
      system_prompts: {
        strengths_generation: string;
        interests_generation: string;
      };
    };
  };
};

export const addAISummary = async (payload: SaveSummaryPayload) => {
  const res = await addAISummaryAction(payload);
  if (res.status !== "OK") {
    if (res.code === "UNAUTHENTICATED") throw new UnauthenticatedError(res.message);
    throw new Error(res.message || "Failed to add AI summary");
  }
  return res.data;
};

// Shape of the CV pre-fill result returned by POST cv-prefill (`data`).
export interface CvPrefillResult {
  /** One entry per active question, keyed by id. "" means "ask it normally". */
  answers: Record<string, string>;
  /** Education lines found in the CV (send to generate-summary as cv_education). */
  education: string[];
  /** How many answers are non-empty (for the "filled 7 of 10" greeting). */
  answered_count: number;
  total_questions: number;
  /** The model that answered, or null if the AI gave no usable answer. */
  ai_model: string | null;
}

// Read answers from a CV on the backend. Send ONLY the CV's extracted text.
// Resolves with the answers + education (+ counts). Throws:
//   - UnauthenticatedError on 401 (caller opens the login gate),
//   - SummaryLockedError on the 30-day 429 (caller shows the lock screen),
//   - a plain Error otherwise (caller falls back to the normal questions).
export const cvPrefill = async (cvText: string): Promise<CvPrefillResult> => {
  const res = await cvPrefillAction({ cv_text: cvText });
  if (res.status !== "OK") {
    if (res.code === "UNAUTHENTICATED") throw new UnauthenticatedError(res.message);
    if (isLockedMessage(res.message)) throw new SummaryLockedError(res.message ?? "Locked");
    throw new Error(res.message || "Failed to pre-fill from CV");
  }
  const body = res.data as { data?: Partial<CvPrefillResult> } | null;
  const data = body?.data;
  if (!data || typeof data.answers !== "object" || data.answers === null) {
    throw new Error("Malformed cv-prefill response");
  }
  return {
    answers: (data.answers ?? {}) as Record<string, string>,
    education: Array.isArray(data.education) ? data.education : [],
    answered_count: typeof data.answered_count === "number" ? data.answered_count : 0,
    total_questions: typeof data.total_questions === "number" ? data.total_questions : 0,
    ai_model: typeof data.ai_model === "string" ? data.ai_model : null,
  };
};

// Generate the AI summary on the backend. Resolves with the finished summary, or
// throws: UnauthenticatedError on 401 (caller opens the login gate), otherwise an
// Error whose message is the backend's own text — including the 429 "once every
// 30 days" message, which already contains the next-available date.
export const generateSummary = async (
  payload: GenerateSummaryPayload,
): Promise<GeneratedSummary> => {
  const res = await generateSummaryAction(payload);
  if (res.status !== "OK") {
    if (res.code === "UNAUTHENTICATED") throw new UnauthenticatedError(res.message);
    throw new Error(res.message || "Failed to generate summary");
  }
  // `res.data` is the backend envelope { status, message, data }; the summary is
  // the inner `data` (same shape convention as the questions endpoint).
  const body = res.data as { data?: GeneratedSummary } | null;
  const data = body?.data;
  if (!data || typeof data.strengths_summary !== "string") {
    throw new Error("Malformed generate-summary response");
  }
  return data;
};
