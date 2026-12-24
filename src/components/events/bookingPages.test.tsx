// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";

const m = vi.hoisted(() => ({
  push: vi.fn(), success: vi.fn(), error: vi.fn(), detail: vi.fn(), query: "",
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(m.query),
  useRouter: () => ({ push: m.push, back: vi.fn() }),
}));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("react-toastify", () => ({ toast: { success: m.success, error: m.error } }));
vi.mock("@/context/ThemeContext", () => ({ useTheme: () => ({ resolvedTheme: "light" }) }));
vi.mock("@/lib/tokenManager", () => ({ ensureValidToken: vi.fn(async () => {}) }));
vi.mock("@/services/events.services", () => ({ getBookingDetail: m.detail }));

import BookingConfirmation from "./BookingConfirmation";
import BookingDetailLayout from "./BookingDetailLayout";
import { UnauthenticatedError } from "@/lib/authError";
import { BookingNotFoundError } from "@/lib/bookingError";

const booking = (over: Record<string, unknown> = {}) => ({
  data: {
    booking_id: "b1", booking_number: "YP-1", num_seats: 2, booking_status: "confirmed",
    unit_price: "20.00", subtotal: "40.00", total_amount: "40.00",
    payment: { payment_status: "completed" },
    event: { id: "e1", title: "Career Day", pricing_type: "paid", event_type_display: "Virtual", start_datetime: "2099-01-05T10:00:00Z" },
    ...over,
  },
});
const show = (ui: React.ReactElement) =>
  render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  m.query = "booking_id=b1";
});
afterEach(() => {
  cleanup();
  onlineManager.setOnline(true);
  vi.useRealTimers();
});

describe("Booking confirmation", () => {
  it("shows a neutral loader, never a payment success, before a wrong id is refused", async () => {
    let refuse!: (e: Error) => void;
    m.detail.mockReturnValue(new Promise((_, reject) => { refuse = reject; }));
    show(<BookingConfirmation />);
    expect(screen.getByRole("status").textContent).toContain("Loading booking details...");
    expect(screen.queryByText(/Payment Successful/)).toBeNull();
    await waitFor(() => expect(m.detail).toHaveBeenCalled());
    refuse(new UnauthenticatedError());
    // Signed out is final: no second attempt before the message.
    expect(await screen.findByText("Booking Not Found")).toBeTruthy();
    expect(m.detail).toHaveBeenCalledTimes(1);
  });

  it("no id: Invalid Booking, nothing is requested, and the button leads to Events", () => {
    m.query = "";
    show(<BookingConfirmation />);
    expect(screen.getByText("Invalid Booking")).toBeTruthy();
    const button = screen.getByRole("button", { name: "Browse Events" });
    expect(button.style.whiteSpace).toBe("nowrap");
    expect(button.style.margin).toBe("24px auto 0px");
    fireEvent.click(button);
    expect(m.push).toHaveBeenCalledWith("/events");
    expect(m.detail).not.toHaveBeenCalled();
  });

  it("100% coupon booking without a payment record is confirmed", async () => {
    m.detail.mockResolvedValue(booking({ total_amount: "0.00", payment: null, coupon_code: "FREE100", discount_amount: "40.00" }));
    show(<BookingConfirmation />);
    expect(await screen.findByText("Booking Confirmed!")).toBeTruthy();
    expect(screen.queryByText(/payment was successful/)).toBeNull();
    expect(screen.queryByText("Payment Status")).toBeNull();
    expect(m.success).toHaveBeenCalledWith("Booking Confirmed!");
  });

  it("a cancelled booking is not in a green banner", async () => {
    m.detail.mockResolvedValue(booking({ booking_status: "cancelled" }));
    show(<BookingConfirmation />);
    const title = await screen.findByText("Payment Failed");
    expect(title.parentElement!.parentElement!.style.background).toBe("rgb(254, 242, 242)");
    expect(m.success).not.toHaveBeenCalled();
  });

  it("re-checks a booking that is still processing, and survives a failed re-check", async () => {
    vi.useFakeTimers();
    m.detail.mockResolvedValueOnce(booking({ booking_status: "pending", total_amount: "0.00", payment: null }));
    m.detail.mockRejectedValueOnce(new UnauthenticatedError());
    m.detail.mockResolvedValue(booking());
    show(<BookingConfirmation />);
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(screen.getByText("Processing...")).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(3100));
    expect(m.detail).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Processing...")).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(3100));
    expect(screen.getByText("Booking Confirmed!")).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(m.detail).toHaveBeenCalledTimes(3);
  });

  it("slows down when a payment stays pending", async () => {
    vi.useFakeTimers();
    m.detail.mockResolvedValue(booking({ booking_status: "pending", payment: { payment_status: "pending" } }));
    show(<BookingConfirmation />);
    await act(() => vi.advanceTimersByTimeAsync(130_000));
    const calls = m.detail.mock.calls.length;
    expect(calls).toBeGreaterThanOrEqual(40);
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(m.detail.mock.calls.length - calls).toBeLessThanOrEqual(2);
  });
});

describe.each([
  ["confirmation page", () => <BookingConfirmation />, /Booking Not Found/],
  ["Booking Details", () => <BookingDetailLayout bookingId="b1" />, /Booking not found/],
])("no booking to show: %s", (_name, page, notFound) => {
  const failed = /Your booking could not be loaded/;

  it("offline (paused query): says so, and loads once the connection is back", async () => {
    onlineManager.setOnline(false);
    m.detail.mockResolvedValue(booking());
    show(page());
    expect(await screen.findByText(failed)).toBeTruthy();
    expect(screen.getByText(/No internet connection/)).toBeTruthy();
    expect(screen.queryByText(notFound)).toBeNull();
    act(() => onlineManager.setOnline(true));
    expect(await screen.findByText("Career Day")).toBeTruthy();
  });

  it("server error: not 'not found', and Try again loads the booking", async () => {
    m.detail.mockRejectedValue(new Error("Upstream error"));
    show(page());
    expect(await screen.findByText(failed, {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText(/Something went wrong/)).toBeTruthy();
    expect(screen.queryByText(notFound)).toBeNull();
    m.detail.mockResolvedValue(booking());
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Career Day")).toBeTruthy();
  });

  it("refused id: not found at once, no retry", async () => {
    m.detail.mockRejectedValue(new BookingNotFoundError());
    show(page());
    expect(await screen.findByText(notFound)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(m.detail).toHaveBeenCalledTimes(1);
  });
});

describe("Booking Details", () => {
  it("signed out: offers Log in, which returns to this booking", async () => {
    window.history.pushState({}, "", "/booking/b1");
    m.detail.mockRejectedValue(new UnauthenticatedError());
    show(<BookingDetailLayout bookingId="b1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Log in" }));
    expect(m.push).toHaveBeenCalledWith("/auth?tab=login&callbackUrl=%2Fbooking%2Fb1");
    fireEvent.click(screen.getByRole("button", { name: "Back to Events" }));
    expect(m.push).toHaveBeenLastCalledWith("/events");
    expect(sessionStorage.getItem("events_active_tab")).toBeNull();
  });

  it("not found: no login button, Back to Events opens My Bookings", async () => {
    m.detail.mockResolvedValue({ data: null });
    show(<BookingDetailLayout bookingId="nope" />);
    expect(await screen.findByText("Booking not found.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Log in" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back to Events" }));
    expect(sessionStorage.getItem("events_active_tab")).toBe("bookings");
  });

  it("free booking of a virtual event has no payment parts", async () => {
    m.detail.mockResolvedValue(booking({
      booking_status: "pending", payment: { payment_status: "" },
      event: { id: "e1", title: "Talk", pricing_type: "free", event_type_display: "Virtual" },
    }));
    show(<BookingDetailLayout bookingId="b1" />);
    expect(await screen.findByText("Registration Started")).toBeTruthy();
    expect(screen.queryByText("Payment Summary")).toBeNull();
    expect(screen.queryByText("Processing")).toBeNull();
  });

  it("paid booking uses paid wording", async () => {
    m.detail.mockResolvedValue(booking({ booking_status: "cancelled", payment: { payment_status: "failed", failure_reason: "Card declined" } }));
    show(<BookingDetailLayout bookingId="b1" />);
    expect(await screen.findByText("Cancelled")).toBeTruthy();
    expect(screen.queryByText("Not Selected")).toBeNull();
    expect(screen.getByText(/Card declined/)).toBeTruthy();
  });
});
