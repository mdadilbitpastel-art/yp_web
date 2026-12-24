import { describe, expect, it } from "vitest";
import {
  getBookingStatusBadge,
  getConfirmationState,
  isAwaitingConfirmation,
  isFreeBooking,
} from "./bookingStatus";

describe("isFreeBooking", () => {
  it.each([
    ["free by pricing type, display is the place", { event: { pricing_type: "free", event_type_display: "Virtual" } }, true],
    ["free by display only", { event: { event_type_display: "Free" } }, true],
    ["paid", { event: { pricing_type: "paid", event_type_display: "Physical" }, unit_price: "20.00" }, false],
    ["paid with a 100% coupon", { event: { event_type_display: "Virtual" }, unit_price: "20.00", total_amount: "0.00" }, false],
    ["no pricing type, no price, no payment", { event: { event_type_display: "Virtual" }, unit_price: "0.00" }, true],
    ["price unknown", { event: { event_type_display: "Virtual" } }, false],
  ])("%s", (_name, booking, expected) => {
    expect(isFreeBooking(booking)).toBe(expected);
  });
  it("no booking", () => expect(isFreeBooking(undefined)).toBe(false));
});

describe("getBookingStatusBadge", () => {
  it.each([
    ["confirmed", "Confirmed", "Booked"],
    ["pending", "Registration Started", "Pending"],
    ["cancelled", "Not Selected", "Cancelled"],
    ["refunded", "Refunded", "Refunded"],
  ])("%s: free %s, paid %s", (status, free, paid) => {
    expect(getBookingStatusBadge(status, true).label).toBe(free);
    expect(getBookingStatusBadge(status, false).label).toBe(paid);
  });
});

describe("getConfirmationState", () => {
  const paid = (booking_status: string, payment_status?: string, total_amount = "20.00") => ({
    booking_status,
    total_amount,
    payment: payment_status ? { payment_status } : null,
  });

  it.each([
    ["paid and confirmed", paid("confirmed", "completed"), "confirmed"],
    ["100% coupon, no payment record", paid("confirmed", undefined, "0.00"), "confirmed"],
    ["100% coupon, payment left pending", paid("confirmed", "pending", "0.00"), "confirmed"],
    ["100% coupon, not confirmed yet", paid("pending", undefined, "0.00"), "processing"],
    ["payment pending", paid("pending", "pending"), "payment_processing"],
    ["paid, confirmation on its way", paid("pending", "completed"), "processing"],
    ["payment failed", paid("pending", "failed"), "failed"],
    ["cancelled with a payment left pending", paid("cancelled", "pending"), "failed"],
    ["cancelled and refunded", paid("cancelled", "refunded"), "refunded"],
  ])("%s", (_name, booking, expected) => {
    expect(getConfirmationState(booking, false)).toBe(expected);
  });

  it("free bookings never use payment states", () => {
    expect(getConfirmationState(paid("confirmed"), true)).toBe("confirmed");
    expect(getConfirmationState(paid("pending"), true)).toBe("registration_started");
    expect(getConfirmationState(paid("cancelled"), true)).toBe("not_selected");
  });

  it("only unsettled states are re-checked", () => {
    expect(isAwaitingConfirmation("processing")).toBe(true);
    expect(isAwaitingConfirmation("payment_processing")).toBe(true);
    expect(isAwaitingConfirmation("failed")).toBe(false);
    expect(isAwaitingConfirmation("registration_started")).toBe(false);
  });
});
