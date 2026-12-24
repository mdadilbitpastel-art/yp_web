// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/context/ThemeContext", () => ({ useTheme: () => ({ resolvedTheme: "dark" }) }));
import ConfirmModal from "./ConfirmModal";

afterEach(cleanup);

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
