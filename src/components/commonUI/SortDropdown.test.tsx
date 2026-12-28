// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/context/ThemeContext", () => ({ useTheme: () => ({ resolvedTheme: "dark" }) }));

import SortDropdown from "./SortDropdown";
import { DEFAULT_SORT_GROUPS } from "./SortByPills";

afterEach(cleanup);

it("arrow keys, Home and End walk the options; Enter picks the focused one", () => {
  const onChange = vi.fn();
  render(<SortDropdown groups={DEFAULT_SORT_GROUPS} value="recently_added" onChange={onChange} />);
  const opener = screen.getByRole("button", { name: /^Sort:/ });
  fireEvent.click(opener);
  const press = (key: string) => {
    const notPrevented = fireEvent.keyDown(document.activeElement!, { key });
    return [document.activeElement!.textContent, notPrevented];
  };
  expect(document.activeElement!.textContent).toBe("Recently Added");
  expect(press("ArrowUp")).toEqual(["Recently Added", false]);
  expect(press("ArrowDown")).toEqual(["A to Z", false]);
  expect(press("End")).toEqual(["Z to A", false]);
  expect(press("ArrowDown")).toEqual(["Z to A", false]);
  expect(press("ArrowUp")).toEqual(["A to Z", false]);
  expect(press("Home")).toEqual(["Recently Added", false]);
  expect(press("Tab")).toEqual(["Recently Added", true]);
  press("ArrowDown");
  press("Enter");
  expect(onChange).toHaveBeenCalledExactlyOnceWith("a_to_z");
  expect(document.activeElement).toBe(opener);
});
