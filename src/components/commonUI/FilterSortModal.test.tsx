// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent } from "@testing-library/react";
import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";

vi.mock("@/context/ThemeContext", () => ({ useTheme: () => ({ resolvedTheme: "dark" }) }));
import FilterSortModal from "./FilterSortModal";

afterEach(cleanup);

// As in the app: Next hydrates the whole document, so React's listeners sit on
// the same node as the modal's own Escape handler.
it("Escape first clears the industry search, only the second one closes", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const onClose = vi.fn();
  const page = (
    <html>
      <head />
      <body>
        <FilterSortModal
          open
          onClose={onClose}
          filters={[{ key: "industry", title: "Industry", options: [], selectedValues: [], onChange: vi.fn() }]}
        />
      </body>
    </html>
  );
  document.documentElement.innerHTML = renderToString(page).replace(/^<html>|<\/html>$/g, "");
  const root = await act(async () => hydrateRoot(document, page));
  const input = document.querySelector<HTMLInputElement>("input")!;
  fireEvent.change(input, { target: { value: "foo" } });
  fireEvent.keyDown(input, { key: "Escape" });
  expect(input.value).toBe("");
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: "Escape" });
  expect(onClose).toHaveBeenCalledTimes(1);
  await act(async () => root.unmount());
});
