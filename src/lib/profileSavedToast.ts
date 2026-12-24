// Carries the "profile created" success message from the last onboarding step
// to /home. Onboarding ends with a full page load (/api/profile-complete, then
// /home), which destroys any toast already on screen, so the stepper leaves a
// one-time note in this tab's sessionStorage and /home shows the toast.

import { toast } from "react-toastify";

export const PROFILE_SAVED_KEY = "yp:onboarding:profile-saved";
export const PROFILE_SAVED_MESSAGE = "Profile created successfully!";

// The hop to /home takes seconds. An older note was left by a redirect that
// never arrived, so drop it instead of greeting a later visit or login.
const MAX_AGE_MS = 2 * 60 * 1000;

/** Call once the backend has saved the profile, just before leaving the page. */
export function queueProfileSavedToast(): void {
  try {
    window.sessionStorage.setItem(PROFILE_SAVED_KEY, String(Date.now()));
  } catch {
    // Storage blocked: the message is lost, but the redirect must still happen.
  }
}

/** Call when /home mounts: shows the queued message once, if there is one. */
export function showQueuedProfileSavedToast(): void {
  let savedAt: string | null = null;
  try {
    savedAt = window.sessionStorage.getItem(PROFILE_SAVED_KEY);
    window.sessionStorage.removeItem(PROFILE_SAVED_KEY);
  } catch {
    return;
  }
  if (!savedAt) return;
  // Written as "not (within the limit)" so an unreadable value (NaN) is dropped.
  if (!(Date.now() - Number(savedAt) <= MAX_AGE_MS)) return;
  toast.success(PROFILE_SAVED_MESSAGE, { toastId: "profile-saved" });
}
