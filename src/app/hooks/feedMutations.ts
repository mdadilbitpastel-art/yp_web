import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import {
  addReaction,
  repost,
  addComment,
  fetchComments,
  deleteComment,
  ReactionPayload
} from '@/services/feeds.services'
import { isUnauthenticatedError } from '@/lib/authError'
import { toast } from 'react-toastify'
import { showRequestError } from '@/lib/offlineToast'
import {
  FEEDS_QUERY_KEY,
  addToCommentCount,
  changeFeed,
  patchFeed,
  setLiked,
  setReposted
} from '@/lib/feedCache'

// The feed write call sites (FeedPostComponent / FeedGallery) already gate on
// auth proactively via useAuthGate's `ensureAuthed`, which prompts login for
// anonymous users BEFORE the mutation fires. The server gateway is the backstop:
// if a session lapses mid-flight it returns code:"UNAUTHENTICATED", which the
// service rethrows as an UnauthenticatedError. The caller then opens its login
// prompt (useAuthGate's `openGate`), as everywhere else in the app, and the feeds
// are loaded again so that nothing optimistic stays on screen. We NEVER
// force-logout the user (REQUIREMENTS §5 R4).

// The loaded feed is the only place where counts and states are kept. Each hook
// changes the one post at once and takes the change back when saving fails. That
// happens here, not in the callbacks of `mutate`, because those do not run once
// the component (e.g. the image viewer) is closed.

interface FeedMutationOptions {
  /** The session has ended: open the login prompt. Nothing was saved. */
  onUnauthenticated: () => void
}

/** What the server gateway says when the backend gave no reason of its own. */
const GATEWAY_MESSAGES = ['Network error', 'Upstream error']

const reasonOr = (error: Error | null, fallback: string) =>
  error?.message && !GATEWAY_MESSAGES.includes(error.message)
    ? error.message
    : fallback

/**
 * The loaded posts are already right, so nothing is fetched: a refetch would ask
 * for every page the user has scrolled through. They count as old, and are
 * loaded again the next time the feed is opened.
 */
const markFeedsOld = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({
    queryKey: FEEDS_QUERY_KEY,
    refetchType: 'none'
  })

const handleUnauthenticated = (
  queryClient: QueryClient,
  { onUnauthenticated }: FeedMutationOptions
) => {
  queryClient.invalidateQueries({ queryKey: FEEDS_QUERY_KEY })
  onUnauthenticated()
}

/**
 * Hook for adding reactions to feed posts
 * Optimistically updates cache and handles rollback on error
 */
export const useAddReaction = (options: FeedMutationOptions) => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (payload: ReactionPayload) => {
      return await addReaction(payload)
    },
    onMutate: ({ id, action }) =>
      changeFeed(queryClient, id, feed => setLiked(feed, action === 'add')),
    onSuccess: (_data, { id, action }) => {
      // Again, for a search that was loading meanwhile. Safe to repeat.
      patchFeed(queryClient, id, feed => setLiked(feed, action === 'add'))
      markFeedsOld(queryClient)
    },
    onError: async (error: any, { id, action }) => {
      await changeFeed(queryClient, id, feed =>
        setLiked(feed, action !== 'add')
      )
      console.error('❌ Error adding reaction:', error)
      if (isUnauthenticatedError(error)) {
        return handleUnauthenticated(queryClient, options)
      }
      const errorMsg = reasonOr(error, 'Failed to update your like')
      showRequestError(error, errorMsg)
    }
  })
}

/**
 * Hook for reposting feed items
 * Checks if already reposted before allowing action
 */
export const useRepost = (
  options: FeedMutationOptions & {
    /** The signed-in user, for the "… reposted this" list. */
    user?: { id?: string }
  }
) => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (payload: { id: string; type: string; action: string }) => {
      return await repost(payload)
    },
    onMutate: ({ id, action }) =>
      changeFeed(queryClient, id, feed =>
        setReposted(feed, action !== 'remove', options.user)
      ),
    onSuccess: (data, variables) => {
      // Again, for a search that was loading meanwhile. Safe to repeat.
      patchFeed(queryClient, variables.id, feed =>
        setReposted(feed, variables.action !== 'remove', options.user)
      )
      markFeedsOld(queryClient)
      toast.success(
        variables.action === 'remove'
          ? 'Repost removed'
          : 'Reposted successfully'
      )
    },
    onError: async (error: any, { id, action }) => {
      await changeFeed(queryClient, id, feed =>
        setReposted(feed, action === 'remove', options.user)
      )
      console.error('❌ Error reposting:', error)
      if (isUnauthenticatedError(error)) {
        return handleUnauthenticated(queryClient, options)
      }
      const errorMsg = reasonOr(error, 'Failed to repost')
      showRequestError(error, errorMsg)
    }
  })
}

/**
 * Hook for adding comments with or without attachments
 * Properly handles FormData for file uploads
 */
export const useAddComment = (options: FeedMutationOptions) => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (payload: {
      id: string
      body: string
      attachments?: File
    }) => {
      // The service now handles FormData conversion internally
      return await addComment(payload)
    },
    onMutate: ({ id }) =>
      changeFeed(queryClient, id, feed => addToCommentCount(feed, 1)),
    onSuccess: (data, variables) => {
      // console.log('✅ Comment added:', data)
      // toast.success('Comment added successfully')

      // Both lists add the comment themselves; no loaded page is fetched again.
      queryClient.invalidateQueries({
        queryKey: ['comments', variables.id],
        refetchType: 'none'
      })
      markFeedsOld(queryClient)
    },
    onError: async (error: any, { id }) => {
      await changeFeed(queryClient, id, feed => addToCommentCount(feed, -1))
      console.error('❌ Error adding comment:', error)
      if (isUnauthenticatedError(error)) {
        return handleUnauthenticated(queryClient, options)
      }
      const errorMsg = reasonOr(error, 'Failed to send comment')
      showRequestError(error, errorMsg)
    }
  })
}

/**
 * Hook for deleting a comment
 * Invalidates comments and feeds queries on success
 */
export const useDeleteComment = (options: FeedMutationOptions) => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      id,
      action,
      feedId
    }: {
      id: string
      action: string
      feedId: string
      /** How many comments go: this one and its replies. */
      removed: number
    }) => {
      return await deleteComment({ id, action, feedId })
    },
    onMutate: ({ feedId, removed }) =>
      changeFeed(queryClient, feedId, feed =>
        addToCommentCount(feed, -removed)
      ),
    onSuccess: (data, variables) => {
      // console.log('✅ Comment deleted:', data)
      // toast.success('Comment deleted successfully')

      // Really fetched again: the older comments moved up a place, so the
      // loaded pages no longer match those of the backend.
      queryClient.invalidateQueries({
        queryKey: ['comments', variables.feedId]
      })
      markFeedsOld(queryClient)
    },
    onError: async (error: any, { feedId, removed }) => {
      await changeFeed(queryClient, feedId, feed =>
        addToCommentCount(feed, removed)
      )
      console.error('❌ Error deleting comment:', error)
      if (isUnauthenticatedError(error)) {
        return handleUnauthenticated(queryClient, options)
      }
      const errorMsg = reasonOr(error, 'Failed to delete comment')
      showRequestError(error, errorMsg)
    }
  })
}

/**
 * Hook for fetching comments for a specific feed
 * Can be used with useInfiniteQuery for pagination
 */
export const useFetchComments = () => {
  return useMutation({
    mutationFn: async (payload: {
      id: string
      limit?: number
      page?: number
    }) => {
      return await fetchComments(payload)
    },
    onError: (error: any) => {
      console.error('❌ Error fetching comments:', error)
    }
  })
}