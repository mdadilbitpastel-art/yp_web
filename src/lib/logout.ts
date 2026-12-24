// The one place that ends a login in this browser. Every new piece of per-user
// state must be cleared here, not in the buttons that call it.

import type { QueryClient } from "@tanstack/react-query";
import { signOut } from "next-auth/react";
import { clearAllListingState } from "@/app/hooks/useListingState";
import { clearAiSummaryDrafts } from "@/lib/aiSummaryDraft";
import { clearContactDraft } from "@/lib/contactDraft";
import { announceLogout, endSession } from "@/lib/logoutSync";
import { clearOnboardingDraft } from "@/lib/onboardingDraft";
import { releaseOnboardingTab } from "@/lib/onboardingTabGuard";

/**
 * Saved state that must go whenever a session ends, also when it merely
 * expired: searches / filters of the lists and AI summary chats.
 */
export function clearSavedUserState(): void {
  clearAllListingState();
  clearAiSummaryDrafts();
}

/**
 * Full logout: server session, other tabs, cached data, saved state, next-auth.
 * Throws when the server could not be reached, with nothing cleared.
 *
 * `force`: the account or session is already gone (deleted, expired), so the
 * clean-up here must finish whatever the server answers.
 */
export async function logoutEverywhere(
  queryClient: QueryClient,
  { force = false }: { force?: boolean } = {},
): Promise<void> {
  try {
    await endSession();
  } catch (err) {
    if (!force) throw err;
    console.warn("Logout request failed:", err);
    announceLogout();
  }

  queryClient.clear();
  clearSavedUserState();
  // Unfinished forms: dropped on a real logout only. After an expired session
  // the same user should find them again (each draft knows its owner, so nobody
  // else gets it).
  clearOnboardingDraft();
  releaseOnboardingTab();
  void clearContactDraft().catch(() => {});

  try {
    await signOut({ redirect: false });
  } catch (err) {
    if (!force) throw err;
    console.warn("next-auth sign out failed:", err);
  }
}
