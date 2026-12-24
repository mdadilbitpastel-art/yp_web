// Who a verification code was just sent to, handed from the form that asked for
// it (Log in, Sign up, Forgot password) to the page where the code is entered.
//
// Kept in this tab's sessionStorage and NOT in the URL: an address with an email
// in it ends up in the browser history, server logs and screenshots.

export interface PendingContact {
  email?: string;
  phone?: string;
  userId?: string;
}

/** `verify` = login / sign-up code, `reset` = forgot-password code. */
export type PendingContactFlow = "verify" | "reset";

const keyFor = (flow: PendingContactFlow) => `yp:pending-contact:${flow}`;

// Fallback for browsers that block storage; lasts until the page is reloaded.
const memory: Partial<Record<PendingContactFlow, string>> = {};

export function savePendingContact(
  flow: PendingContactFlow,
  contact: PendingContact,
): void {
  const value = JSON.stringify(contact);
  memory[flow] = value;
  try {
    window.sessionStorage.setItem(keyFor(flow), value);
  } catch {
    // The copy in memory is used.
  }
}

export function readPendingContact(
  flow: PendingContactFlow,
): PendingContact | null {
  let value: string | null = null;
  try {
    value = window.sessionStorage.getItem(keyFor(flow));
  } catch {
    // The copy in memory is used.
  }
  try {
    const contact = JSON.parse(value ?? memory[flow] ?? "null") as PendingContact | null;
    return contact?.email || contact?.phone ? contact : null;
  } catch {
    return null;
  }
}

export function clearPendingContact(flow: PendingContactFlow): void {
  delete memory[flow];
  try {
    window.sessionStorage.removeItem(keyFor(flow));
  } catch {
    // Nothing stored.
  }
}
