import { afterEach, describe, expect, it, vi } from "vitest";

// The real path service -> action -> gateway; only the backend is faked.
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "access" ? { value: "token" } : undefined),
    set: vi.fn(),
    delete: vi.fn(),
  }),
  headers: async () => new Headers(),
}));

import { isUnauthenticatedError } from "@/lib/authError";
import { BookingNotFoundError } from "@/lib/bookingError";
import { getBookingDetail } from "./events.services";

const load = (reply: () => Promise<Response>) => {
  vi.stubGlobal("fetch", vi.fn(reply));
  return getBookingDetail({ booking_id: "b1" }).then(() => null, (e: unknown) => e);
};
afterEach(() => vi.unstubAllGlobals());

describe("getBookingDetail", () => {
  it.each([400, 403, 404, 410, 422])("%i: no such booking", async (status) => {
    expect(await load(async () => Response.json({ message: "no" }, { status }))).toBeInstanceOf(BookingNotFoundError);
  });

  it.each([408, 429, 500, 503])("%i: a failure, not 'not found'", async (status) => {
    const error = await load(async () => Response.json({ message: "no" }, { status }));
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(BookingNotFoundError);
  });

  it("backend not reached: a failure, not 'not found'", async () => {
    const error = await load(async () => { throw new TypeError("fetch failed"); });
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(BookingNotFoundError);
  });

  it("401: asks for a login", async () => {
    expect(isUnauthenticatedError(await load(async () => Response.json({}, { status: 401 })))).toBe(true);
  });
});
