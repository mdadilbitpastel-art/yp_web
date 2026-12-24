// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const m = vi.hoisted(() => ({ bookings: vi.fn(), session: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/context/ThemeContext", () => ({ useTheme: () => ({ resolvedTheme: "dark" }) }));
vi.mock("../commonUI/ProfileCardsmall", () => ({ default: () => null }));
vi.mock("../commonUI/FilterSortModal", () => ({
  default: ({ filters }: { filters: { key: string; onChange: (v: string[]) => void }[] }) => (
    <button onClick={() => filters.find((f) => f.key === "pricing_type")!.onChange(["free"])}>only free</button>
  ),
}));
vi.mock("@/services/jobs.services", () => ({ fetchFilterList: vi.fn(async () => ({})) }));
vi.mock("@/services/events.services", () => ({
  getEvents: vi.fn(async () => ({ data: { result: [], total_count: 0 } })),
  getMyBookings: m.bookings,
}));

import EventListing from "./EventListing";

const many = (n: number) => Array.from({ length: n }, (_, i) => ({
  booking_id: `b${i}`, booking_number: `YP-${i}`, booking_status: "confirmed", num_seats: 1, total_amount: "20.00",
  event: { id: `e${i}`, title: `Paid event ${i}`, pricing_type: "paid", list_price: "20.00", start_datetime: "2020-01-05T10:00:00Z" },
}));
const reply = (list: unknown[]) => ({ data: { result: list, total_count: list.length } });
const show = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <EventListing />
  </QueryClientProvider>,
);
const search = (text: string) =>
  fireEvent.change(screen.getByPlaceholderText("Search"), { target: { value: text } });

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  sessionStorage.setItem("events_active_tab", "bookings");
  vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("fetch", m.session);
  m.session.mockImplementation(async () => Response.json({ authenticated: true }));
  m.bookings.mockResolvedValue(reply(many(25)));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

// The whole page is rendered: give a busy machine more than the default 5 s.
describe("My Bookings", { timeout: 20_000 }, () => {
  it("shows every booking, past ones too, and counts them", async () => {
    show();
    expect(await screen.findByText("My Bookings (25)")).toBeTruthy();
    expect(screen.getAllByText("View")).toHaveLength(25);
  });

  it("never says 'No bookings yet' while loading", async () => {
    let answer!: (v: unknown) => void;
    m.bookings.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    show();
    expect(screen.queryByText("No bookings yet")).toBeNull();
    await waitFor(() => expect(m.bookings).toHaveBeenCalled());
    expect(screen.queryByText("No bookings yet")).toBeNull();
    answer(reply([]));
    expect(await screen.findByText("No bookings yet")).toBeTruthy();
  });

  it("signed out: 0 bookings, nothing requested", async () => {
    m.session.mockImplementation(async () => Response.json({ authenticated: false }));
    show();
    expect(await screen.findByText("No bookings yet")).toBeTruthy();
    expect(screen.getByText("My Bookings (0)")).toBeTruthy();
    expect(m.bookings).not.toHaveBeenCalled();
  });

  it("failed request: an error with a retry that works", async () => {
    m.bookings.mockRejectedValue(new TypeError("Failed to fetch"));
    show();
    expect(await screen.findByText("Your bookings could not be loaded")).toBeTruthy();
    expect(screen.getByText(/No internet connection/)).toBeTruthy();
    expect(screen.queryByText("No bookings yet")).toBeNull();
    m.bookings.mockResolvedValue(reply(many(2)));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("My Bookings (2)")).toBeTruthy();
  });

  it("failed session check: an error, and Try again checks the session again", async () => {
    m.session.mockImplementation(async () => new Response("", { status: 500 }));
    show();
    expect(await screen.findByText("Your bookings could not be loaded")).toBeTruthy();
    m.session.mockImplementation(async () => Response.json({ authenticated: true }));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("My Bookings (25)")).toBeTruthy();
  });

  it("filters without a match get the no-results message, like search", async () => {
    show();
    await screen.findByText("My Bookings (25)");
    fireEvent.click(screen.getByText("only free"));
    expect(await screen.findByText("No bookings found")).toBeTruthy();
    expect(screen.getByText("Try adjusting your search or filters")).toBeTruthy();
    expect(screen.getByText("My Bookings (0)")).toBeTruthy();
  });

  it("search without a match keeps its own message", async () => {
    show();
    await screen.findByText("My Bookings (25)");
    search("zzz");
    expect(await screen.findByText("No bookings found", {}, { timeout: 2000 })).toBeTruthy();
    expect(screen.getByText("Try adjusting your search")).toBeTruthy();
  });

  it("All Events filters and search do not change the bookings count", async () => {
    show();
    await screen.findByText("My Bookings (25)");
    fireEvent.click(screen.getByText(/^All Events/));
    await screen.findByText("No events found");
    fireEvent.click(screen.getByText("only free"));
    search("zzz");
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(await screen.findByText("My Bookings (25)")).toBeTruthy();
  });
});
