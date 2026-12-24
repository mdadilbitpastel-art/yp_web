import { beforeEach, expect, it, vi } from "vitest";

const post = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ api: { post } }));
import { resendOtp } from "./auth.services";

const resend = () => resendOtp("FORGOT_PASSWORD", "email", "a@b.com");
beforeEach(() => post.mockReset());

// Returned, not thrown: production hides the text of an error thrown by a Server Action.
it.each([
  ["refused", { status: "ERROR", message: "Too many requests", data: null }],
  ["2xx with a failed body", { status: "OK", data: { status: "failed", message: "Too many requests" } }],
])("resendOtp returns the backend's reason (%s)", async (_name, res) => {
  post.mockResolvedValue(res);
  expect(await resend()).toEqual({ status: "ERROR", message: "Too many requests" });
});

it("resendOtp returns the body on success", async () => {
  post.mockResolvedValue({ status: "OK", data: { status: "OK", message: "Sent" } });
  expect(await resend()).toEqual({ status: "OK", message: "Sent" });
});
