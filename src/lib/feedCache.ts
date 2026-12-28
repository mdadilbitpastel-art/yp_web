/* eslint-disable @typescript-eslint/no-explicit-any */
// Changes to posts that are already loaded in the ["feeds", <search>] queries.
//
// Everything goes through a functional cache update: a change is applied to the
// posts as they are NOW, in every loaded search. Writing back a copy taken at
// render time lost the other change when two posts were liked quickly.

import type { InfiniteData, QueryClient } from "@tanstack/react-query";

export type Feed = any;

export const FEEDS_QUERY_KEY = ["feeds"];

/** Counters arrive as "12", 12, "None", null or not at all. */
export function toCount(value: unknown): number {
  const count = Number(value);
  return Number.isFinite(count) && count > 0 ? count : 0;
}

/** All loaded posts, once each: a new post shifts the pages of the backend. */
export function flattenFeed(pages: any[] | undefined): Feed[] {
  const seen = new Set<string>();
  return (pages ?? [])
    .flatMap((page) => page?.data?.result ?? [])
    .filter((feed) => {
      if (!feed?.id || seen.has(String(feed.id))) return false;
      seen.add(String(feed.id));
      return true;
    });
}

export function patchFeed(
  queryClient: QueryClient,
  feedId: string | number,
  change: (feed: Feed) => Feed,
) {
  queryClient.setQueriesData<InfiniteData<any>>(
    { queryKey: FEEDS_QUERY_KEY },
    (old) => {
      if (!old?.pages) return old;
      return {
        ...old,
        pages: old.pages.map((page) =>
          page?.data?.result
            ? {
                ...page,
                data: {
                  ...page.data,
                  result: page.data.result.map((feed: Feed) =>
                    String(feed?.id) === String(feedId) ? change(feed) : feed,
                  ),
                },
              }
            : page,
        ),
      };
    },
  );
}

/**
 * patchFeed for an action that is being saved. A page or refresh on its way was
 * asked for before the change and would write the old posts back over it, so it
 * is stopped first. A first load has nothing to protect and goes on.
 */
export async function changeFeed(
  queryClient: QueryClient,
  feedId: string | number,
  change: (feed: Feed) => Feed,
) {
  await queryClient.cancelQueries({
    queryKey: FEEDS_QUERY_KEY,
    predicate: (query) => query.state.data !== undefined,
  });
  patchFeed(queryClient, feedId, change);
}

const withCount = (feed: Feed, counter: string, delta: number): Feed => ({
  ...feed,
  post_counter: {
    ...feed.post_counter,
    [counter]: String(
      Math.max(0, toCount(feed.post_counter?.[counter]) + delta),
    ),
  },
});

/** Applying the same state twice changes nothing, so it is safe to repeat. */
export function setLiked(feed: Feed, liked: boolean): Feed {
  if (Boolean(feed.activity?.is_liked) === liked) return feed;
  return {
    ...withCount(feed, "likes_count", liked ? 1 : -1),
    activity: { ...feed.activity, is_liked: liked },
  };
}

/** Also keeps the "… reposted this" list right. Safe to repeat, as setLiked. */
export function setReposted(feed: Feed, reposted: boolean, user?: any): Feed {
  if (Boolean(feed.activity?.is_shared) === reposted) return feed;
  const others = (
    Array.isArray(feed.shared_list) ? feed.shared_list : []
  ).filter((person: any) => !user?.id || person?.id !== user.id);
  const me = user?.id
    ? [
        {
          id: user.id,
          first_name: user.first_name,
          last_name: user.last_name,
          profile_image_url: user.profile_image_url,
        },
      ]
    : [];
  return {
    ...withCount(feed, "shares_count", reposted ? 1 : -1),
    activity: { ...feed.activity, is_shared: reposted },
    shared_list: reposted ? [...me, ...others] : others,
  };
}

export const addToCommentCount = (feed: Feed, delta: number): Feed =>
  withCount(feed, "comments_count", delta);
