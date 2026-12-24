// What the browser is told when the backend refuses a login.
//
// The backend says different things for a wrong password and an unknown email,
// which lets anyone test whether an email has an account. Its wording belongs to
// another project and can change unnoticed, so this fails CLOSED: only the
// reasons listed below get through, and every other refusal becomes one answer
// (same status, same text). Done on the server, so the difference is not visible
// in the network response either.

export const INVALID_LOGIN_MESSAGE = "Incorrect email or password.";
export const SUSPENDED_MESSAGE =
  "Your account has been suspended. Please contact support@youngprofessionals.global.";

export const TOO_MANY_ATTEMPTS_MESSAGE =
  "Too many attempts. Please try again later.";
export const LOGIN_UNAVAILABLE_MESSAGE =
  "Unable to log in right now. Please try again.";

interface LoginFailure {
  status: number;
  body: { status: string; message: string };
}

function readMessage(body: unknown): string {
  const raw = (body as { message?: unknown } | null)?.message;
  return typeof raw === "string" ? raw : "";
}

/** Maps a refused backend login to the response sent to the browser. */
export function toLoginFailure(status: number, body: unknown): LoginFailure {
  const message = readMessage(body);

  if (status >= 500) {
    return { status, body: { status: "ERROR", message: LOGIN_UNAVAILABLE_MESSAGE } };
  }
  if (/\bsuspended\b/i.test(message)) {
    return { status: 403, body: { status: "SUSPENDED", message: SUSPENDED_MESSAGE } };
  }
  if (status === 429 || /\btoo many\b/i.test(message)) {
    return { status: 429, body: { status: "ERROR", message: TOO_MANY_ATTEMPTS_MESSAGE } };
  }
  return { status: 401, body: { status: "ERROR", message: INVALID_LOGIN_MESSAGE } };
}

/** The backend's own reason for the server log, without email addresses. */
export function describeLoginFailure(status: number, body: unknown): string {
  const message = readMessage(body).replace(/\S+@\S+/g, "<email>").slice(0, 200);
  return `${status} ${message || "(no message)"}`;
}
