import { useQuery } from "@tanstack/react-query";

import { HAS_SESSION_QUERY_KEY } from "@/lib/queryKeys";

/**
 * Cookie-presence auth signal. Hits GET /api/auth/has-session (which always
 * returns 200) so it never triggers the axios refresh/force-logout interceptor.
 * Used by useAuthGate to cover email/password users that `useSession()` misses.
 *
 * `false` means the server SAID there is no session. A failed check throws, so
 * `data` keeps its last value (or stays undefined) instead of looking logged out.
 */
async function fetchHasSession(): Promise<boolean> {
  const res = await fetch("/api/auth/has-session", {
    credentials: "include",
  });
  if (!res.ok) throw new Error(`Session check failed (${res.status})`);
  const data = await res.json();
  if (typeof data?.authenticated !== "boolean") {
    throw new Error("Session check failed (unexpected answer)");
  }
  return data.authenticated;
}

export function useHasSession() {
  return useQuery({
    queryKey: HAS_SESSION_QUERY_KEY,
    queryFn: fetchHasSession,
    // Always re-check on mount so the signal flips to `true` immediately after
    // a client-side login navigation (and to `false` right after logout) — it's
    // a cheap public endpoint and concurrent consumers dedupe to one request.
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
}
