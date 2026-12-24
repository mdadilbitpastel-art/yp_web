import { useQuery } from '@tanstack/react-query'
import { isAccountInactiveError } from '@/lib/accountStatus'
import { isUnauthenticatedError } from '@/lib/authError'
import { BookingNotFoundError } from '@/lib/bookingError'
import { isNetworkError, NO_INTERNET_MESSAGE } from '@/lib/networkError'
import { blockIfOffline } from '@/lib/offlineToast'
import { ensureValidToken } from '@/lib/tokenManager'
import { getBookingDetail } from '@/services/events.services'

const POLL_MS = 3000
// A payment that has not settled after ~2 minutes will not settle in the next
// 3 seconds either: an open tab must not keep hitting the backend at full rate.
const FAST_POLLS = 40
const SLOW_POLL_MS = 30000

type Options = {
  /** Re-check the booking while this returns true for the latest data. */
  // The backend body is untyped, see src/app/actions/events.ts.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  pollWhile?: (booking: any) => boolean
}

/**
 * Why there is no booking to show. `unavailable` = it could not be loaded
 * (offline, timeout, backend error): it may exist, so offer a retry.
 */
export type BookingProblem = 'signed_out' | 'not_found' | 'unavailable'

/** One booking of the signed-in user (Booking Details and confirmation page). */
export function useBookingDetail(bookingId: string | null, { pollWhile }: Options = {}) {
  const { data, error, isError, isLoading, isPaused, refetch } = useQuery({
    queryKey: ['booking-detail', bookingId],
    queryFn: async () => {
      await ensureValidToken()
      return getBookingDetail({ booking_id: bookingId! })
    },
    enabled: !!bookingId,
    // Signed out and not found are final: asking again only keeps the loader up.
    retry: (failureCount, error) =>
      !isUnauthenticatedError(error) &&
      !isAccountInactiveError(error) &&
      !(error instanceof BookingNotFoundError) &&
      failureCount < 1,
    refetchInterval: (query) => {
      const booking = query.state.data?.data
      if (!booking || !pollWhile?.(booking)) return false
      return query.state.dataUpdateCount < FAST_POLLS ? POLL_MS : SLOW_POLL_MS
    },
  })

  const booking = data?.data

  let problem: BookingProblem | null = null
  // A re-check that fails must not hide the booking already on screen.
  if (!booking && !isLoading) {
    if (isUnauthenticatedError(error)) problem = 'signed_out'
    // Offline, React Query pauses instead of failing: no error, no data.
    else if (isPaused || (isError && !(error instanceof BookingNotFoundError))) {
      problem = 'unavailable'
    } else problem = 'not_found'
  }

  return {
    booking,
    isLoading,
    problem,
    /** Text for `unavailable`. */
    problemMessage:
      isPaused || isNetworkError(error)
        ? NO_INTERNET_MESSAGE
        : 'Something went wrong. Please try again.',
    retry: () => {
      if (!blockIfOffline()) void refetch()
    },
  }
}
