// Detects "the browser could not reach the network" so forms can show a clear
// message instead of the raw browser text ("Failed to fetch" in Chrome,
// "NetworkError when attempting to fetch resource." in Firefox, "Load failed"
// in Safari). Client-side only helper; no side effects.

export const NO_INTERNET_MESSAGE =
  "No internet connection. Please check your connection and try again.";

/** True when the browser reports it has no network connection. */
export function isBrowserOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

const NETWORK_ERROR_PATTERNS = [
  /failed to fetch/i,
  /networkerror/i,
  /load failed/i,
  /network request failed/i,
];

// The complete browser texts. Some services re-wrap the fetch TypeError in a
// plain Error (`new Error(err.message)`), so those are recognised by message.
// Anchored on purpose: our own fallbacks such as "Failed to fetch posts" are
// server-side failures, not a lost connection.
const RAW_NETWORK_MESSAGES = [
  /^failed to fetch( \(.*\))?$/i,
  /^networkerror when attempting to fetch resource\.?$/i,
  /^load failed( \(.*\))?$/i,
  /^network request failed$/i,
];

/**
 * True when a caught value is a fetch network failure (a TypeError carrying one
 * of the browser messages above, or an Error re-wrapping exactly that message),
 * or when the browser is offline at the time of the error.
 */
export function isNetworkError(err: unknown): boolean {
  if (isBrowserOffline()) return true;
  if (!(err instanceof Error)) return false;
  if (err.message === NO_INTERNET_MESSAGE) return true;
  const patterns =
    err instanceof TypeError ? NETWORK_ERROR_PATTERNS : RAW_NETWORK_MESSAGES;
  return patterns.some((re) => re.test(err.message));
}

/** Text for an inline error: the no-internet message, the error's own, or the fallback. */
export function getRequestErrorMessage(err: unknown, fallback: string): string {
  if (isNetworkError(err)) return NO_INTERNET_MESSAGE;
  return err instanceof Error && err.message ? err.message : fallback;
}
