// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { renderToString } from "react-dom/server";

const KEY = "yp:listing:demo:state";
const defaults = { tab: "all", search: "", sort: "new" };

/** A fresh copy of the hook, as after a page load that began at `timeOrigin`. */
const loadPage = async (timeOrigin: number) => {
  cleanup();
  vi.resetModules();
  vi.stubGlobal("performance", { timeOrigin, now: () => 0 });
  return (await import("./useListingState")).useListingState;
};

beforeEach(() => sessionStorage.clear());
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("useListingState", () => {
  it("restores the state when the list is opened again in the same page load (Back)", async () => {
    const useListingState = await loadPage(1000);
    const first = renderHook(() => useListingState("demo", defaults));
    act(() => first.result.current[1]({ tab: "bookings", search: "Insight", sort: "z" }));
    first.unmount();
    const again = renderHook(() => useListingState("demo", defaults));
    expect(again.result.current[0]).toEqual({ tab: "bookings", search: "Insight", sort: "z" });
  });

  // renderHook renders on the client, without hydration: the case in which the
  // state from before the reload used to come back.
  it("starts from the defaults after a reload, even when React does not hydrate", async () => {
    const before = await loadPage(1000);
    const first = renderHook(() => before("demo", defaults));
    act(() => first.result.current[1]({ tab: "bookings", search: "Insight", sort: "z" }));
    const after = await loadPage(2000);
    const reloaded = renderHook(() => after("demo", defaults));
    expect(reloaded.result.current[0]).toEqual(defaults);
  });

  it("fills in fields the saved state does not have", async () => {
    const useListingState = await loadPage(1000);
    sessionStorage.setItem(KEY, JSON.stringify({ docLoadId: "1000", value: { tab: "bookings" } }));
    const { result } = renderHook(() => useListingState("demo", defaults));
    expect(result.current[0]).toEqual({ ...defaults, tab: "bookings" });
  });

  it.each(["not json", "null", "{}", JSON.stringify({ tab: "bookings" })])(
    "ignores unusable or old-format storage: %s",
    async (raw) => {
      const useListingState = await loadPage(1000);
      sessionStorage.setItem(KEY, raw);
      const { result } = renderHook(() => useListingState("demo", defaults));
      expect(result.current[0]).toEqual(defaults);
    },
  );

  it("renders the defaults on the server", async () => {
    const useListingState = await loadPage(1000);
    const Tab = () => <p>{useListingState("demo", defaults)[0].tab}</p>;
    expect(renderToString(<Tab />)).toBe("<p>all</p>");
  });
});
