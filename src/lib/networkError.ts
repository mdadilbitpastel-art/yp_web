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

/**
 * True when a caught value is a fetch network failure (fetch rejects with a
 * TypeError carrying one of the browser messages above), or when the browser
 * is offline at the time of the error.
 */
export function isNetworkError(err: unknown): boolean {
  if (isBrowserOffline()) return true;
  if (!(err instanceof TypeError)) return false;
  return NETWORK_ERROR_PATTERNS.some((re) => re.test(err.message));
}
