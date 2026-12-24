import { expect, it } from "vitest";
import { resolvePrefillName } from "./prefillName";

it.each([
  ["Mary Jane", "Smith"],
  ["Mary", "Van Der Berg"],
  ["Mary Jane Ann", "De Silva"],
  ["Ann", "Lee"],
])("keeps %s / %s exactly as stored", (first_name, last_name) => {
  expect(
    resolvePrefillName([{ first_name, last_name }], `${first_name} ${last_name}`),
  ).toEqual({ firstName: first_name, lastName: last_name });
});

it("uses the next source when one is missing or incomplete", () => {
  const stored = { first_name: "Mary Jane", last_name: "Smith" };
  const expected = { firstName: "Mary Jane", lastName: "Smith" };
  expect(resolvePrefillName([undefined, null, stored], "")).toEqual(expected);
  expect(
    resolvePrefillName([{ first_name: "Mary", last_name: null }, stored], ""),
  ).toEqual(expected);
});

it("falls back to the full name when no separate names exist", () => {
  expect(resolvePrefillName([null, {}], " Ann  Lee ")).toEqual({
    firstName: "Ann",
    lastName: "Lee",
  });
  expect(resolvePrefillName([], "Madonna")).toEqual({
    firstName: "Madonna",
    lastName: "",
  });
  expect(resolvePrefillName([], "")).toEqual({ firstName: "", lastName: "" });
});
