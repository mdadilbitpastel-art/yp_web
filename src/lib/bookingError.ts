// "There is no such booking for you" versus "the booking could not be loaded".
// The first is a final answer; after the second the booking may well exist, so
// the user must never be told that it does not.

/** The backend refused this booking id: unknown, malformed or someone else's. */
export class BookingNotFoundError extends Error {
  constructor(message = 'Booking not found') {
    super(message)
    this.name = 'BookingNotFoundError'
  }
}

// Answers about the id that was asked for. Not every 4xx: 408 and 429 say
// something about the moment, not about the booking.
const NOT_FOUND_STATUSES = [400, 403, 404, 410, 422]

export function isBookingNotFoundStatus(httpStatus?: number): boolean {
  return httpStatus !== undefined && NOT_FOUND_STATUSES.includes(httpStatus)
}
