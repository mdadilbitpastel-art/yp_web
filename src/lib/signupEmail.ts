// Email format check for the Sign up form.
//
// The old pattern was /^[a-z0-9]+([._%+-]?[a-z0-9]+)*@.../ . Because the
// separator inside the group was OPTIONAL, a run of letters could be split
// between `[a-z0-9]+` and the repeated group in exponentially many ways. On an
// input with no "@" (e.g. 30+ letters) the engine tried every split before
// failing — catastrophic backtracking that froze the page while typing.
//
// Making the separator REQUIRED matches exactly the same set of emails (one
// separator between letter/digit runs, none at the start/end, no doubles)
// but leaves only one way to match, so the check runs in linear time.
// The domain part is unchanged: each repeated group starts with a literal ".",
// so it cannot backtrack exponentially.
export const SIGNUP_EMAIL_REGEX =
  /^[a-z0-9]+([._%+-][a-z0-9]+)*@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/;

/** True when `email` (already trimmed + lower-cased) has a valid format. */
export function isValidSignupEmail(email: string): boolean {
  return SIGNUP_EMAIL_REGEX.test(email);
}
