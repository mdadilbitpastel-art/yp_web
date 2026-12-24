"use client";

import {
  MutationCache,
  onlineManager,
  Query,
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { ReactNode, useEffect, useState } from "react";
import { isAccountInactiveError } from "@/lib/accountStatus";
import { handleAccountInactive } from "@/lib/sessionExpiry";
import { isBrowserOffline, NO_INTERNET_MESSAGE } from "@/lib/networkError";
import { notifyIfNetworkError, notifyOffline } from "@/lib/offlineToast";
import { onLogoutInOtherTab, onSessionExpiredHere } from "@/lib/logoutSync";
import { authUrlWithCallback } from "@/lib/callbackUrl";
import { isAccountOnlyPath } from "@/lib/publicRoutes";
import { clearSavedUserState } from "@/lib/logout";
import { clearUserCache, expireUserCache } from "@/lib/userCache";
import { isUnauthenticatedError } from "@/lib/authError";
import { HAS_SESSION_QUERY_KEY } from "@/lib/queryKeys";

/**
 * Single choke point for the "backend account is gone" signal. Every query and
 * mutation in the app funnels through here, so one deleted account triggers one
 * teardown (the handler is latched) instead of each failing request driving its
 * own logout/redirect.
 */
function onCacheError(error: unknown, queryClient: QueryClient) {
  if (isAccountInactiveError(error)) {
    void handleAccountInactive();
  }
  // The server refused for want of a login: check whether the session is gone.
  if (isUnauthenticatedError(error)) {
    void queryClient.invalidateQueries(
      { queryKey: HAS_SESSION_QUERY_KEY },
      { cancelRefetch: false },
    );
  }
}

/**
 * True when the user is waiting for this fetch (nothing to show yet, or loading
 * the next page). A silent background refresh of data already on screen must
 * not raise the offline toast.
 */
function isUserWaiting(query: Query<unknown, unknown, unknown>) {
  return (
    query.state.data === undefined || Boolean(query.state.fetchMeta?.fetchMore)
  );
}

export function createQueryClient() {
  const queryCache = new QueryCache({
    onError: (error, query) => {
      onCacheError(error, queryClient);
      if (isUserWaiting(query)) notifyIfNetworkError(error);
    },
  });

  // The session check went from "logged in" to "no session" without a logout in
  // this browser: it expired. (`manual` = written by our own clean-up.)
  let wasLoggedIn = false;
  queryCache.subscribe((event) => {
    if (
      event.type !== "updated" ||
      event.action.type !== "success" ||
      event.query.queryKey[0] !== HAS_SESSION_QUERY_KEY[0]
    ) {
      return;
    }
    const expired =
      wasLoggedIn && event.query.state.data === false && !event.action.manual;
    wasLoggedIn = event.query.state.data === true;
    if (expired) expireSession(queryClient);
  });

  // Offline, React Query pauses a query instead of failing it, so onError never
  // runs: the user would only see an endless loader. Say why; the query resumes
  // by itself once the connection is back.
  queryCache.subscribe((event) => {
    if (
      event.type === "updated" &&
      event.action.type === "pause" &&
      !onlineManager.isOnline() &&
      isUserWaiting(event.query)
    ) {
      notifyOffline();
    }
  });

  const queryClient = new QueryClient({
    queryCache,
    mutationCache: new MutationCache({
      // Throwing here fails the mutation BEFORE its own onMutate and request:
      // no optimistic change to undo, and its onError runs as for any failure.
      onMutate: () => {
        if (isBrowserOffline()) throw new Error(NO_INTERNET_MESSAGE);
      },
      onError: (error) => {
        onCacheError(error, queryClient);
        notifyIfNetworkError(error);
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 60 * 1000,
        gcTime: 5 * 60 * 1000,
        refetchOnWindowFocus: false,
        // Was `retry: 1`. Same budget for ordinary failures, but a dead
        // account is terminal — retrying it just doubles the request storm.
        retry: (failureCount, error) =>
          !isAccountInactiveError(error) && failureCount < 1,
      },
      mutations: {
        retry: false,
        // The default ("online") parks an offline mutation: its button spins
        // with no message, and the write is sent later without the user asking.
        networkMode: "always",
      },
    },
  });
  return queryClient;
}

/** The session is over in the tab the user is looking at. See expireUserCache(). */
function expireSession(queryClient: QueryClient) {
  clearSavedUserState();
  void expireUserCache(queryClient);
}

/**
 * Another tab logged out: the cookies are gone for this tab too. Forget the
 * user here, so the header shows "Log in" and gated actions open the login
 * prompt, and nothing of theirs is left for whoever logs in next. Public pages
 * stay where they are; pages that need an account go to Log in.
 */
export function forgetSession(queryClient: QueryClient) {
  clearUserCache(queryClient);
  clearSavedUserState();
  const { pathname } = window.location;
  if (isAccountOnlyPath(pathname) || pathname.startsWith("/onboarding")) {
    window.location.replace(authUrlWithCallback("/auth?tab=login"));
  }
}

export default function ReactQueryProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [queryClient] = useState(createQueryClient);

  useEffect(() => {
    const stops = [
      onLogoutInOtherTab(() => forgetSession(queryClient)),
      onSessionExpiredHere(() => expireSession(queryClient)),
    ];
    return () => stops.forEach((stop) => stop());
  }, [queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      {children}
    </QueryClientProvider>
  );
}
