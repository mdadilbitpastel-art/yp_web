import { describe, expect, it } from "vitest";
import { isValidLoginEmail } from "./loginEmail";
import {
  describeLoginFailure,
  INVALID_LOGIN_MESSAGE,
  LOGIN_UNAVAILABLE_MESSAGE,
  SUSPENDED_MESSAGE,
  toLoginFailure,
  TOO_MANY_ATTEMPTS_MESSAGE,
} from "./loginError";
import { maskEmail, maskPhone } from "./maskContact";

describe("isValidLoginEmail", () => {
  it.each([
    "a@b.com", "ann@site.info", "ann@site.online", "ann@site.co.uk",
    "ann@mail.site.photography", "a_b+c..d@my-site.io",
  ])("accepts %s", (e) => expect(isValidLoginEmail(e)).toBe(true));

  it.each(["", "abc", "a@b", "a@b.c", "a@.com", "a@b..com", "a b@c.com", "a@b@c.com", "@b.com"])(
    "refuses %j",
    (e) => expect(isValidLoginEmail(e)).toBe(false),
  );

  it("stays fast on very long input", () => {
    const start = performance.now();
    isValidLoginEmail("a@" + "a.".repeat(20_000) + "!");
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe("toLoginFailure", () => {
  it("a wrong password and an unknown email give exactly the same answer", () => {
    const wrong = toLoginFailure(400, { status: "ERROR", message: "Invalid credentials." });
    const unknown = toLoginFailure(404, { status: "FAILED", message: "Account Not Found" });
    expect(unknown).toEqual(wrong);
    expect(wrong).toEqual({ status: 401, body: { status: "ERROR", message: INVALID_LOGIN_MESSAGE } });
  });

  it.each([
    [400, "We could not find that account"],
    [404, "Aucun compte pour cette adresse"],
    [403, "Please sign in with Google"],
    [422, "Unknown email"],
    [401, ""],
  ])("any other refusal gives that answer too, whatever its wording (%s %j)", (status, message) => {
    expect(toLoginFailure(status, { message })).toEqual(
      toLoginFailure(400, { message: "Invalid credentials." }),
    );
  });

  it("suspended and too many attempts keep their own message", () => {
    expect(toLoginFailure(400, { message: "Account is suspended" })).toEqual({
      status: 403,
      body: { status: "SUSPENDED", message: SUSPENDED_MESSAGE },
    });
    const limited = { status: 429, body: { status: "ERROR", message: TOO_MANY_ATTEMPTS_MESSAGE } };
    expect(toLoginFailure(429, null)).toEqual(limited);
    expect(toLoginFailure(400, { message: "Too many login attempts for ann@x.com" })).toEqual(limited);
  });

  it("a server error says nothing technical", () => {
    expect(toLoginFailure(502, { message: "psycopg2 error" })).toEqual({
      status: 502,
      body: { status: "ERROR", message: LOGIN_UNAVAILABLE_MESSAGE },
    });
  });

  it("the server log keeps the reason but no email address", () => {
    expect(describeLoginFailure(404, { message: "No account for ann@x.com" })).toBe(
      "404 No account for <email>",
    );
  });
});

describe("mask", () => {
  it.each([
    ["username@example.com", "use*****.com"],
    ["ann@example.com", "a**.com"],
    ["ab@example.info", "a*.info"],
    ["a@example.com", "a.com"],
    ["not-an-email", "your contact"],
  ])("maskEmail(%s) -> %s", (email, masked) => expect(maskEmail(email)).toBe(masked));

  it("maskPhone keeps the last 4 digits", () => expect(maskPhone("+441234567890")).toBe("****7890"));
});
