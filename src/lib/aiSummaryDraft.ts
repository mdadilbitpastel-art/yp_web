"use client";

// Single source of truth for wiping the Dan AI summary builder's saved drafts.
//
// The builder keeps an in-progress draft (Q&A + any generated-but-unsaved
// result) in localStorage, keyed per account (`yp_ai_summary_session::<id>`).
// It MUST be cleared on EVERY logout path — otherwise the next login (even the
// same account) resumes the previous chat instead of starting fresh, and the
// CV auto-fill flow is skipped because the old chat is restored first.
//
// Previously only LogOut.tsx cleared it; the profile-dropdown logout, header
// logout, token-expiry force-logout and account-inactive teardown did not, so
// the draft survived those logouts. This helper is now called from all of them.

const DRAFT_KEY_PREFIX = "yp_ai_summary_session";

/** Remove every saved Dan AI summary draft from this browser. Safe on the server. */
export function clearAiSummaryDrafts(): void {
  if (typeof window === "undefined") return;
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith(DRAFT_KEY_PREFIX)) {
        localStorage.removeItem(k);
      }
    }
  } catch {
    /* ignore storage access errors (private mode / quota) */
  }
}

// How long a saved draft stays resumable. Must match SESSION_TTL_MS in the
// builder (SummeryGenerationModal) so both agree on when a draft is stale.
const DRAFT_TTL_MS = 24 * 60 * 60 * 1000; // 24h

/**
 * Stable identity of a CV url for "same CV?" checks. A stored CV url can come
 * back with a DIFFERENT query string across page loads for the SAME file (e.g. a
 * signed/expiring storage URL), so comparing the full url makes the same CV look
 * "changed" after a refresh — which wrongly re-extracts instead of resuming.
 * Compare only the path (no query/hash). A genuinely replaced CV has a different
 * path (new stored file), so it is still detected as changed.
 */
export function cvIdentity(url: string | null | undefined): string {
  if (!url) return "";
  return String(url).split("?")[0].split("#")[0].trim();
}

/** The bits of a saved draft the Summary card needs to decide resume vs restart. */
export interface AiSummaryDraftInfo {
  /** true if this chat was started via "Auto-fill from my CV". */
  cvRun: boolean;
  /** "chat" while answering/reviewing, "result" once the summary is generated. */
  phase: string;
  /** The CV url this chat was built from ("" for manual / no CV / older drafts). */
  cvUrl: string;
}

/**
 * Read the resumable draft for this account, or null if there isn't a valid one.
 * Validity mirrors the builder's restoreSession() (v1, non-empty messages, not
 * past the TTL) so the card and the builder never disagree.
 */
export function readAiSummaryDraft(
  sessionUserKey: string,
): AiSummaryDraftInfo | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(
      `${DRAFT_KEY_PREFIX}::${sessionUserKey || "anon"}`,
    );
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || s.v !== 1 || !Array.isArray(s.messages) || s.messages.length === 0)
      return null;
    if (typeof s.savedAt === "number" && Date.now() - s.savedAt > DRAFT_TTL_MS)
      return null;
    return {
      cvRun: !!s.cvRun,
      phase: typeof s.phase === "string" ? s.phase : "chat",
      cvUrl: typeof s.cvUrl === "string" ? s.cvUrl : "",
    };
  } catch {
    return null;
  }
}

/**
 * Should the Summary card skip the "CV Detected" choice and RESUME the saved
 * chat directly (vs. show the choice / start fresh)?
 *
 *   - Generated result   → always resume (a finished summary persists).
 *   - Manual chat        → resume UNLESS a CV APPEARED where there was none when
 *                          the chat started (none -> present) — only then does the
 *                          Manual/Auto-fill choice re-open. Replacing, deleting, or
 *                          keeping the same CV all resume, because manual typing
 *                          never used the CV. (draft.cvUrl = CV at start, "" = none.)
 *   - Auto-fill, SAME CV → resume.
 *   - Auto-fill, CHANGED/REMOVED → DON'T resume (the content changed → re-extract).
 *   - Older auto-fill, no CV id  → resume (can't tell its CV apart; safe default).
 *
 * The builder (restoreSession + the open-effect) applies the matching mode + CV
 * guard once a mode is chosen, so a resumed chat that no longer matches the
 * request still restarts. Keep all three in sync when changing this.
 */
export function shouldResumeAiSummaryDraft(
  sessionUserKey: string,
  currentCvUrl: string,
): boolean {
  const draft = readAiSummaryDraft(sessionUserKey);
  if (!draft) return false;
  if (draft.phase === "result") return true; // a generated result always resumes
  if (!draft.cvRun) {
    // Manual chat: only a CV APPEARING where there was none re-opens the choice;
    // a replaced / deleted / unchanged CV keeps the typed answers.
    const startedWithCv = !!cvIdentity(draft.cvUrl);
    const hasCvNow = !!cvIdentity(currentCvUrl);
    return startedWithCv || !hasCvNow;
  }
  if (!draft.cvUrl) return true; // older auto-fill draft without a CV id
  // Auto-fill: resume only if it's the SAME CV (compare the stable path, not the
  // full url whose query can change across page loads for the same file).
  return cvIdentity(draft.cvUrl) === cvIdentity(currentCvUrl);
}
