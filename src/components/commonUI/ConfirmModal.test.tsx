// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const theme = vi.hoisted(() => ({ resolvedTheme: "dark" }));
vi.mock("@/context/ThemeContext", () => ({ useTheme: () => theme }));
import ConfirmModal from "./ConfirmModal";
import { contrastRatio } from "@/lib/contrast.testutil";

afterEach(() => {
  cleanup();
  theme.resolvedTheme = "dark";
});

function open(isLoading: boolean) {
  const onClose = vi.fn();
  render(
    <ConfirmModal isOpen onClose={onClose} onConfirm={vi.fn()} title="Confirmation"
      message="Are you sure?" isLoading={isLoading} loadingText="Logging out..." />,
  );
  fireEvent.keyDown(window, { key: "Escape" });
  fireEvent.click(document.querySelector(".confirm-overlay")!);
  return onClose;
}

it("Escape and the backdrop close the modal", () => {
  expect(open(false)).toHaveBeenCalledTimes(2);
});

it("neither closes it while the action is running", () => {
  expect(open(true)).not.toHaveBeenCalled();
  expect(screen.getByText("Logging out...")).toBeTruthy();
});

it("the message is readable on the white pop-up in Light theme", () => {
  theme.resolvedTheme = "light";
  open(false);
  const message = screen.getByText("Are you sure?");
  expect(contrastRatio(message.style.color, "#ffffff")).toBeGreaterThanOrEqual(4.5);
  // globals.css overrides the colour of this class in Light theme (!important).
  expect(message.classList.contains("text-gray-400")).toBe(false);
});
