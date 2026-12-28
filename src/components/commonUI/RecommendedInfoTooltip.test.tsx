// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import RecommendedInfoTooltip from "./RecommendedInfoTooltip";

afterEach(cleanup);

const icon = () => screen.getByRole("button", { name: "What does Recommended mean?" });
const panel = () => screen.queryByRole("tooltip");

it("explains the tab, and a click on the icon does not reach the tab", () => {
  const openTab = vi.fn();
  render(<div onClick={openTab}><RecommendedInfoTooltip /></div>);
  expect(panel()).toBeNull();
  fireEvent.mouseEnter(icon().parentElement!);
  expect(panel()!.textContent).toBe(
    "Recommended for youRecommended based on your interests, skills and education profile.",
  );
  fireEvent.click(icon());
  expect(openTab).not.toHaveBeenCalled();
  fireEvent.mouseLeave(icon().parentElement!);
  expect(panel()).toBeNull();
});

it("opened by a tap: a tap on the icon keeps it, a tap elsewhere or Esc closes it", () => {
  render(<><RecommendedInfoTooltip /><p>elsewhere</p></>);
  const tap = () => fireEvent.mouseEnter(icon().parentElement!); // what a phone sends
  tap();
  fireEvent.pointerDown(icon());
  expect(panel()).toBeTruthy();
  fireEvent.pointerDown(screen.getByText("elsewhere"));
  expect(panel()).toBeNull();
  tap();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(panel()).toBeNull();
});
