import type { Query, QueryClient } from "@tanstack/react-query";
import { HAS_SESSION_QUERY_KEY, USER_PROFILE_QUERY_KEY } from "@/lib/queryKeys";

const isKey = (query: Query, key: readonly unknown[]) =>
  query.queryKey.length === key.length && query.queryKey[0] === key[0];

const isReloadable = (query: Query) =>
  !isKey(query, HAS_SESSION_QUERY_KEY) && !isKey(query, USER_PROFILE_QUERY_KEY);

/**
 * The session of THIS tab turned out to be over while it is being used. Forgets
 * the user like clearUserCache(), with one difference: what is on screen is
 * loaded again in place, not emptied first. Emptying it would replace the page
 * by its loader, and the "Log in to continue" prompt that is just opening would
 * go with it. Whatever can't be loaded without a login is emptied after that.
 */
export async function expireUserCache(queryClient: QueryClient): Promise<void> {
  queryClient.setQueryData(HAS_SESSION_QUERY_KEY, false);

  const cache = queryClient.getQueryCache();
  for (const query of cache.getAll()) {
    if (isKey(query, HAS_SESSION_QUERY_KEY)) continue;
    if (query.getObserversCount() === 0) cache.remove(query);
    // The profile, and queries that are on screen but switched off.
    else if (isKey(query, USER_PROFILE_QUERY_KEY) || !query.isActive()) query.reset();
  }

  await queryClient.refetchQueries({ type: "active", predicate: isReloadable });
  for (const query of cache.getAll()) {
    if (isReloadable(query) && query.state.status === "error") {
      query.setState({ ...query.state, data: undefined, dataUpdatedAt: 0 });
    }
  }
}

/**
 * Forgets everything loaded for the previous user, on a page that stays open.
 * (A logout in this tab can simply use queryClient.clear(): it leaves the page.)
 *
 * Clears EVERY query instead of naming the private ones: their keys carry no
 * user id, and public lists hold the user's liked / saved flags. A new private
 * query is therefore covered without touching this file.
 */
export function clearUserCache(queryClient: QueryClient): void {
  queryClient.setQueryData(HAS_SESSION_QUERY_KEY, false);

  const cache = queryClient.getQueryCache();
  for (const query of cache.getAll()) {
    if (isKey(query, HAS_SESSION_QUERY_KEY)) continue;
    // A mounted query is reset, so its component sees the change; this includes
    // disabled ones, which React Query's own "inactive" filter would match.
    if (query.getObserversCount() > 0) query.reset();
    else cache.remove(query);
  }

  // What is on screen loads again for whoever is logged in now. The profile
  // hook loads by itself once a session exists.
  void queryClient.refetchQueries({
    type: "active",
    predicate: isReloadable,
  });
}
