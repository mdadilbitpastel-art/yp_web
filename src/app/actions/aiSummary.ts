"use server";

// Gated AI-summary Server Actions (auth:"strict" — REQUIREMENTS §4.3/§4.4).
//
// Replace the old strict proxy routes
//   ai-summary/questions    → questions    (GET — the CV-builder questions)
//   ai-summary/add-summary  → add-summary  (POST — persist the generated CV)
//
// Each returns the unchanged `{ status, code?, message?, data }` envelope; a
// logged-out caller gets `code:"UNAUTHENTICATED"` (no network hit) which the
// client maps to its login gate (never force-logout). The summary screens are
// interactive client TanStack queries, so they keep their existing query
// invalidation and are NOT revalidated here.

import { api } from "@/lib/api";
import { EP } from "@/lib/endpoints";

export interface SaveSummaryPayload {
  qa_json?: Array<{ question: string; answer: string }>;
  strengths_summary: string;
  interests_summary: string;
  // The model that produced the summary (backend reads `ai_model`, see section 7
  // of the generate-summary guide). Was previously `ai_modal`, which the backend
  // ignored, so the saved model came out empty.
  ai_model: string;
}

// Generate-summary request body. `answers` is keyed by question id (the modal's
// own answers map) — a list form is also accepted by the backend. `cv_education`
// is the CV pre-fill education lines (optional; omitted when no CV was used).
export interface GenerateSummaryPayload {
  answers: Record<string, string> | Array<{ id: string; answer: string }>;
  cv_education?: string[];
}

// CV pre-fill request body. ONLY the CV's extracted text — the backend reads the
// questions, name, education and skills itself (do NOT send them).
export interface CvPrefillPayload {
  cv_text: string;
}

// The backend bodies are dynamic at the call sites (the questions modal reads
// `apiQuestions?.data?.questions`); `data` is `any` to preserve the original
// axios pass-through ergonomics — same documented exception as
// src/app/actions/feed.ts.

/** GET /api/mobile/questions — the AI CV-builder questions + system prompts. */
export async function fetchAISummaryQuestionsAction() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return api.get<any>(EP.aiQuestions, { auth: "strict" });
}

/** POST /api/mobile/add-summary — persist the generated strength/interest CV. */
export async function addAISummaryAction(payload: SaveSummaryPayload) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return api.post<any>(EP.aiAddSummary, payload, { auth: "strict" });
}

/**
 * POST /api/mobile/generate-summary — generate the AI profile summary on the
 * backend (replaces the old client-side OpenAI call). The backend builds the
 * prompt, calls OpenAI, enforces the once-per-30-days rule, and returns the
 * finished summary as JSON.
 *
 * Generation can take up to ~100s (the backend falls back to a second model on
 * timeout), so we allow 120s and DISABLE retries: a retry would hit the backend
 * a second time and either waste another generation or trip the 30-day lock.
 */
export async function generateSummaryAction(payload: GenerateSummaryPayload) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return api.post<any>(EP.aiGenerateSummary, payload, {
    auth: "strict",
    timeoutMs: 120000,
    retries: 0,
  });
}

/**
 * POST /api/mobile/cv-prefill — read answers from a CV on the backend. The app
 * sends ONLY the CV's extracted text; the backend runs the AI, reads the
 * profile, and returns one answer per question plus the CV's education.
 *
 * Like generate-summary: can take up to ~100s, so allow 120s and no retries.
 */
export async function cvPrefillAction(payload: CvPrefillPayload) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return api.post<any>(EP.aiCvPrefill, payload, {
    auth: "strict",
    timeoutMs: 120000,
    retries: 0,
  });
}
