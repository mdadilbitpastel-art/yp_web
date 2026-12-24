import { describe, expect, it } from "vitest";
import { appendCallbackUrl, isSafeCallbackUrl, readCallbackUrl } from "./callbackUrl";

describe("isSafeCallbackUrl", () => {
  it.each([
    "/notifications",
    "/jobs/42?tab=all&q=a%20b#top",
    "/home?next=https://example.com",
    "/jobs//42",
  ])("accepts a page of this site: %s", (url) => {
    expect(isSafeCallbackUrl(url)).toBe(true);
  });

  it.each([
    "https://example.com",
    "javascript:alert(1)",
    "//example.com",
    "/\\example.com",
    "\\\\example.com",
    "/\t/example.com",
    "/\n/example.com",
    "/.//example.com",
    "/x/..//example.com",
    "/auth",
    "/auth?tab=login",
    "/auth/verify",
    "/jobs/../auth",
    "/privacy-policy",
    "home",
    "",
    null,
    undefined,
  ])("refuses %j", (url) => {
    expect(isSafeCallbackUrl(url)).toBe(false);
  });
});

it("the encoded backslash link from the card is dropped when read and when forwarded", () => {
  expect(readCallbackUrl("?tab=login&callbackUrl=/%5Cexample.com")).toBeNull();
  const params = new URLSearchParams();
  appendCallbackUrl(params, "/\\example.com");
  expect(params.toString()).toBe("");
});
