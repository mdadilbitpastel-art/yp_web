// Email format check for the Log in form. More lenient than the Sign up check
// (signupEmail.ts) on the part before "@", so no existing account is refused by
// the browser. The domain accepts any number of parts and an ending of 2 or
// more letters (.info, .online, .co.uk). Each repeated group starts with a
// literal ".", so the check runs in linear time.
const LOGIN_EMAIL_REGEX =
  /^[^\s@]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/;

/** True when `email` (already trimmed + lower-cased) has a valid format. */
export function isValidLoginEmail(email: string): boolean {
  return LOGIN_EMAIL_REGEX.test(email);
}
