// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ src, alt, onError }: { src: string; alt: string; onError?: () => void }) => <img src={src} alt={alt} onError={onError} />,
}));
vi.mock("@/context/ThemeContext", () => ({ useTheme: () => ({ resolvedTheme: "dark" }) }));

import EventCard from "./EventCard";

const base = {
  id: "e1", banner_image_url: "", title: "Career Day", start_datetime: "2027-01-05T10:00:00Z",
  end_datetime: "2027-01-05T12:00:00Z", location: null, platform_name: null,
  offer_price: "20.00", list_price: "20.00", event_type_display: "Virtual", pricing_type: "paid",
};
const bookingCard = { ...base, bookingId: "b1", bookingStatus: "confirmed", numSeats: 1 };
afterEach(cleanup);

describe("EventCard price", () => {
  it("2 seats: the total only, not a cheaper crossed-out seat price", () => {
    render(<EventCard {...bookingCard} numSeats={2} offer_price="40.00" />);
    expect(screen.getByText("£40.00")).toBeTruthy();
    expect(screen.queryByText("£20.00")).toBeNull();
  });
  it("2 seats with a discount: crossed-out price covers both seats", () => {
    render(<EventCard {...bookingCard} numSeats={2} offer_price="30.00" />);
    expect(screen.getByText("£30.00")).toBeTruthy();
    expect(screen.getByText("£40.00")).toBeTruthy();
  });
  it("100% coupon sent as the number 0 shows £0.00, not the full price", () => {
    render(<EventCard {...bookingCard} offer_price={0 as unknown as string} />);
    expect(screen.getByText("£0.00")).toBeTruthy();
  });
  it("events (not bookings) keep their offer and list price", () => {
    render(<EventCard {...base} offer_price="15.00" />);
    expect(screen.getByText("£15.00")).toBeTruthy();
    expect(screen.getByText("£20.00")).toBeTruthy();
  });
});

describe("EventCard odd data", () => {
  it("0 seats: no stray 0", () => {
    const { container } = render(<EventCard {...bookingCard} numSeats={0} />);
    expect(container.textContent).not.toContain("20270");
    expect(screen.queryByText(/Seat/)).toBeNull();
  });
  it("broken image: initials take its place", () => {
    render(<EventCard {...bookingCard} sidebar_image_url="https://x.test/a.png" />);
    fireEvent.error(screen.getByRole("img"));
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("CD")).toBeTruthy();
  });
  it("cancelled: paid and free wording", () => {
    render(<EventCard {...bookingCard} bookingStatus="cancelled" />);
    expect(screen.getByText("Cancelled")).toBeTruthy();
    cleanup();
    render(<EventCard {...bookingCard} pricing_type="free" bookingStatus="cancelled" />);
    expect(screen.getByText("Not Selected")).toBeTruthy();
  });
});
