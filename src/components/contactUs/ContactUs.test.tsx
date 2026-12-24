// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { createFakeIndexedDB } from "@/lib/fakeIndexedDB.testutil";

const m = vi.hoisted(() => ({
  session: undefined as boolean | undefined,
  profile: undefined as Record<string, unknown> | undefined,
}));
vi.mock("@/app/hooks/useHasSession", () => ({
  useHasSession: () => ({ data: m.session, isFetching: m.session === undefined }),
}));
vi.mock("@/app/hooks/useUserProfile", () => ({
  useUserProfile: () => ({ data: m.profile && { data: m.profile } }),
}));
vi.mock("@/services/contactus.services", () => ({ submitContactUs: vi.fn() }));
vi.mock("@/components/commonUI/FullScreenMediaModal", () => ({ default: () => null }));
vi.mock("@/components/commonUI/PhoneInputWithIP", () => ({
  default: () => null,
  isCallingCodeOnly: () => false,
}));

import ContactUs from "./ContactUs";

const A = { id: 1, first_name: "Ann", last_name: "Lee", email: "ann@x.com" };
const B = { id: 2, first_name: "Bob", last_name: "Ray", email: "bob@x.com" };
const as = (session: boolean | undefined, profile?: typeof A) => {
  m.session = session;
  m.profile = profile;
};
const field = (name: string) =>
  document.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
const settle = () => new Promise((r) => setTimeout(r, 60));

let idb: ReturnType<typeof createFakeIndexedDB>;
beforeEach(() => {
  idb = createFakeIndexedDB();
  vi.stubGlobal("indexedDB", idb);
});
afterEach(cleanup);

async function typeAsA() {
  as(true, A);
  const view = render(<ContactUs />);
  await settle();
  fireEvent.input(field("message"), { target: { value: "A's secret" } });
  await waitFor(() => expect(idb.data.get("fields")).toMatchObject({ ownerId: "1" }), {
    timeout: 2000,
  });
  return view;
}

it("session expired on the page: the form is emptied; only its owner finds the draft again", async () => {
  const view = await typeAsA();
  as(false);
  view.rerender(<ContactUs />);
  await settle();
  expect([field("message").value, field("email").value]).toEqual(["", ""]);
  view.unmount();

  as(true, A);
  const again = render(<ContactUs />);
  await waitFor(() => expect(field("message").value).toBe("A's secret"));
  again.unmount();

  as(true, B);
  render(<ContactUs />);
  await settle();
  expect([field("message").value, field("email").value]).toEqual(["", "bob@x.com"]);
  expect(idb.data.size).toBe(0);
});

it("waits until it knows the user, and what was typed meanwhile wins over the draft", async () => {
  (await typeAsA()).unmount();
  as(undefined);
  const view = render(<ContactUs />);
  await settle();
  expect(field("message").value).toBe("");
  fireEvent.input(field("message"), { target: { value: "newer" } });
  as(true, A);
  view.rerender(<ContactUs />);
  await settle();
  expect([field("message").value, field("firstName").value]).toEqual(["newer", "Ann"]);
});

it("a visitor who logs in keeps the form", async () => {
  as(false);
  const view = render(<ContactUs />);
  await settle();
  fireEvent.input(field("message"), { target: { value: "hello" } });
  as(true, A);
  view.rerender(<ContactUs />);
  await settle();
  expect(field("message").value).toBe("hello");
});
