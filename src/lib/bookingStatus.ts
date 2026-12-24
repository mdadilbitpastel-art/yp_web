// What a booking's raw backend fields mean for the user. Shared by the My
// Bookings card, the Booking Details page and the booking confirmation page, so
// the same booking never gets three different answers.

export interface BookingLike {
  booking_status?: string | null
  unit_price?: string | number | null
  total_amount?: string | number | null
  payment?: { payment_status?: string | null } | null
  event?: {
    pricing_type?: string | null
    event_type_display?: string | null
  } | null
}

const lower = (value?: string | null) => (value || '').toLowerCase()

const isZero = (value?: string | number | null) =>
  value !== null && value !== undefined && value !== '' && Number(value) === 0

/**
 * True for a booking of a FREE event. `event_type_display` is not enough: it
 * can also hold "Virtual" / "Physical", and a free booking then showed a
 * payment summary. A paid event booked with a 100% coupon is NOT free: it keeps
 * its unit price.
 */
export function isFreeBooking(booking?: BookingLike | null): boolean {
  if (!booking) return false
  const pricing = lower(booking.event?.pricing_type)
  if (pricing) return pricing === 'free'
  if (lower(booking.event?.event_type_display) === 'free') return true
  return isZero(booking.unit_price) && !booking.payment
}

/** A paid event whose total came to £0.00 (100% coupon): no payment is taken. */
export function hasNothingToPay(booking?: BookingLike | null): boolean {
  return isZero(booking?.total_amount)
}

export interface StatusBadge {
  background: string
  color: string
  label: string
}

const GREEN = { background: 'rgba(34, 197, 94, 0.15)', color: '#22C55E' }
const YELLOW = { background: 'rgba(234, 179, 8, 0.15)', color: '#EAB308' }
const RED = { background: 'rgba(239, 68, 68, 0.15)', color: '#EF4444' }
const PURPLE = { background: 'rgba(139, 92, 246, 0.15)', color: '#8B5CF6' }
const GREY = { background: 'rgba(107, 114, 128, 0.15)', color: '#6B7280' }

/**
 * Badge for a booking status. Free events are applied for and selected
 * ("Registration Started", "Not Selected"); paid events are bought, so that
 * wording would be wrong for them.
 */
export function getBookingStatusBadge(
  status: string | null | undefined,
  isFree: boolean,
): StatusBadge {
  switch (lower(status)) {
    case 'confirmed':
      return { ...GREEN, label: isFree ? 'Confirmed' : 'Booked' }
    case 'pending':
      return { ...YELLOW, label: isFree ? 'Registration Started' : 'Pending' }
    case 'cancelled':
      return { ...RED, label: isFree ? 'Not Selected' : 'Cancelled' }
    case 'refunded':
      return { ...PURPLE, label: 'Refunded' }
    default:
      return { ...GREY, label: status || '' }
  }
}

export type ConfirmationState =
  | 'confirmed'
  | 'payment_processing'
  | 'processing'
  | 'failed'
  | 'refunded'
  | 'registration_started'
  | 'not_selected'

/** Which of its states the booking confirmation page shows. */
export function getConfirmationState(
  booking: BookingLike,
  isFree: boolean,
): ConfirmationState {
  const status = lower(booking.booking_status)
  const payment = lower(booking.payment?.payment_status)

  if (isFree) {
    if (status === 'confirmed') return 'confirmed'
    if (['cancelled', 'rejected', 'not_selected'].includes(status)) return 'not_selected'
    return 'registration_started'
  }

  // Final states first: a cancelled booking can keep a "pending" payment, and a
  // refunded one is also cancelled.
  if (payment === 'refunded' || status === 'refunded') return 'refunded'
  if (payment === 'failed' || status === 'cancelled') return 'failed'

  const nothingToPay = hasNothingToPay(booking)
  if (status === 'confirmed' && (payment === 'completed' || nothingToPay)) return 'confirmed'
  if (payment === 'pending' && !nothingToPay) return 'payment_processing'
  return 'processing'
}

/** True while the backend may still change the booking by itself. */
export function isAwaitingConfirmation(state: ConfirmationState): boolean {
  return state === 'payment_processing' || state === 'processing'
}
