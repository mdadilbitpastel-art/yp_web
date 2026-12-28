// The one place that tells the user "you are offline", through the app's global
// <ToastContainer>. Use these for every action that needs the internet instead
// of toasting a raw request error.

import { toast } from "react-toastify";
import {
  isBrowserOffline,
  isNetworkError,
  NO_INTERNET_MESSAGE,
} from "@/lib/networkError";

// Fixed id: react-toastify ignores a toast whose id is already on screen, so
// several requests failing together show one message, not a stack.
const OFFLINE_TOAST_ID = "no-internet";

export function notifyOffline(): void {
  toast.error(NO_INTERNET_MESSAGE, { toastId: OFFLINE_TOAST_ID });
}

/**
 * Call before starting an action: when the browser is offline it shows the
 * message and returns true, so the caller stops with its state untouched.
 */
export function blockIfOffline(): boolean {
  if (!isBrowserOffline()) return false;
  notifyOffline();
  return true;
}

/** Shows the message and returns true when `err` is a lost connection. */
export function notifyIfNetworkError(err: unknown): boolean {
  if (!isNetworkError(err)) return false;
  notifyOffline();
  return true;
}

/**
 * Toast for a failed request: the no-internet message when the connection is
 * the cause, otherwise `message`. Pass `null` as `err` when the failure came
 * back as a response rather than an exception. Not for validation messages.
 */
export function showRequestError(err: unknown, message: string): void {
  if (!notifyIfNetworkError(err)) toast.error(message);
}
