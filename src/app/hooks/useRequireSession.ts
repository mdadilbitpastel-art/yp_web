"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useHasSession } from "@/app/hooks/useHasSession";
import { authUrlWithCallback } from "@/lib/callbackUrl";

/**
 * Sends a logged-out visitor of an account-only page to Log in, and back here
 * afterwards. src/proxy.ts already does this for page loads; this covers the
 * browser's Back button after a logout, where Next restores the page from its
 * client cache without asking the server.
 */
export function useRequireSession(): void {
  const router = useRouter();
  const { status } = useSession();
  const { data: hasSession, isFetching, isSuccess } = useHasSession();

  // Only a fresh, definite "no". While fetching, or after a failed check (server
  // error, lost connection), `hasSession` can still be the "false" cached before
  // login; src/proxy.ts would send the user straight back here, again and again.
  const isLoggedOut =
    isSuccess && hasSession === false && !isFetching && status === "unauthenticated";

  useEffect(() => {
    if (isLoggedOut) {
      router.replace(authUrlWithCallback("/auth?tab=login"));
    }
  }, [isLoggedOut, router]);
}
