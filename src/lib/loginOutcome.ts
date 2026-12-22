// What a successful (2xx) backend /auth/login response means. Shared by the BFF
// route and the login form so the two can never disagree about it.
//
// Backend contract:
//   - login finished -> tokens issued,   verification_status: false
//   - OTP required   -> NO tokens,       verification_status: true
//
// Issued tokens always win: the session already exists, so an OTP step would
// only strand a logged-in user on /auth/verify.

export type LoginOutcome = "complete" | "otp_required" | "invalid";

export function getLoginOutcome(payload: unknown): LoginOutcome {
  const data = (
    payload as {
      data?: { access_token?: unknown; verification_status?: unknown } | null;
    } | null
  )?.data;

  if (data?.access_token) return "complete";
  if (data?.verification_status === true) return "otp_required";
  // Neither a session nor a pending OTP: no code was sent, so asking for one
  // would be a dead end. Callers show an error instead.
  return "invalid";
}
