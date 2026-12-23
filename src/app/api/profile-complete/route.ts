import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { cookies } from "next/headers";
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  setAuthCookies,
  setProfileCompletedCookie,
  type CookieStore,
} from "@/lib/authCookies";
import { api } from "@/lib/api";
import { EP } from "@/lib/endpoints";

/**
 * Upper bound for the backend check. This is the last hop of onboarding (the
 * user is staring at a redirect), so it must not hang for the platform's full
 * request limit; api.ts adds one retry on 5xx / network errors.
 */
const PROFILE_CHECK_TIMEOUT_MS = 5000;

/**
 * Ask the backend whether this account really finished onboarding.
 * true / false = the backend's answer; null = no answer (timeout, network
 * error, non-OK reply, no session) — callers must treat that as "not completed".
 *
 * Goes through the shared client (src/lib/api.ts) — same call as
 * getUserProfileAction — so it gets the timeout, the 5xx retry and the inline
 * 401 refresh. That refresh rotates access/refresh in the `cookies()` jar, which
 * Next merges into this route's response.
 */
async function backendSaysCompleted(): Promise<boolean | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r = await api.post<any>(EP.profileData, undefined, {
    auth: "strict",
    timeoutMs: PROFILE_CHECK_TIMEOUT_MS,
  });
  if (r.status !== "OK") return null;
  // Same envelope useUserProfile reads: { data: { profile_completion_status } }.
  const status = r.data?.data?.profile_completion_status;
  return status === "1" || status === 1;
}

/**
 * Last hop of the onboarding stepper (`window.location.replace` after
 * create-profile succeeds): flips `profile_completed` to "true" and sends the
 * user to /home.
 *
 * This URL is public in the proxy (it must run while the flag is still false),
 * so anyone can open it directly. It used to set the flag unconditionally,
 * which let a non-onboarded account skip onboarding just by visiting it. The
 * flag is now set ONLY when the backend confirms the profile is complete;
 * otherwise — including when the backend can't be reached — nothing is
 * promoted and the user goes back to /onboarding (fail closed).
 *
 * All cookie writes go through the `cookies()` jar (not the redirect's own
 * cookies) so a pair rotated during the check is the one re-issued below and
 * the response never carries two different `access` values.
 */
export async function GET(req: NextRequest) {
  const base = process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin;
  const jar = await cookies();
  const store = jar as unknown as CookieStore;

  const completed = await backendSaysCompleted();

  if (completed !== true) {
    // The backend positively said "not completed": make sure no stale "true"
    // cookie keeps the gate open. On no answer, leave the flag untouched.
    if (completed === false) setProfileCompletedCookie(store, false);
    // No session → the proxy routes /onboarding on to /auth.
    return NextResponse.redirect(new URL("/onboarding", base));
  }

  // Onboarding finished — this one is long-lived, so the user keeps landing on
  // /home even after the browser is closed and reopened.
  setProfileCompletedCookie(store, true);

  // The access/refresh pair was issued as SESSION cookies while the profile was
  // incomplete (so an abandoned signup can't resume the stepper after a browser
  // restart). Now that onboarding is done, re-issue the CURRENT tokens (read
  // after the check, so a rotation is honoured) with their real TTL.
  const access = jar.get(ACCESS_COOKIE)?.value;
  if (access) {
    setAuthCookies(store, {
      access,
      refresh: jar.get(REFRESH_COOKIE)?.value,
      sessionOnly: false,
    });
  }

  return NextResponse.redirect(new URL("/home", base));
}
