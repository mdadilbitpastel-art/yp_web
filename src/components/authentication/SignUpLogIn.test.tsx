// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("tab=login"),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/auth",
}));
vi.mock("next-auth/react", () => ({ signIn: vi.fn(), signOut: vi.fn() }));
vi.mock("@/context/ThemeContext", () => ({ useTheme: () => ({ resolvedTheme: "dark" }) }));
vi.mock("./AuthBackground", () => ({ default: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("./Login", () => ({ default: () => <input placeholder="login-field" /> }));
vi.mock("./SignUp", () => ({ default: () => <input placeholder="signup-field" /> }));
vi.mock("./sign-in-google", () => ({ default: () => null }));
vi.mock("./sign-in-apple", () => ({ default: () => null }));
vi.mock("./sign-in-linkedin", () => ({ default: () => null }));

import SignUpLogIn from "./SignUpLogIn";

afterEach(cleanup);
const reachable = (placeholder: string) =>
  !screen.getByPlaceholderText(placeholder).closest("[inert]");

it("Tab can only reach the fields of the visible tab", () => {
  render(<SignUpLogIn />);
  expect([reachable("login-field"), reachable("signup-field")]).toEqual([true, false]);
  fireEvent.click(document.querySelector(".signup-login-btn-wrapper button")!);
  expect([reachable("login-field"), reachable("signup-field")]).toEqual([false, true]);
});
