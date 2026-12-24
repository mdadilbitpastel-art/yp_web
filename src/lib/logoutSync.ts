// Logging out, and telling the other open tabs about it.
//
// The session cookies are shared by every tab, but each tab keeps its own
// "logged in" state in memory. Without this, a tab left open after a logout
// elsewhere still looks logged in and its actions fail instead of asking the
// user to log in. Client-side only.
//
// endSession() is the only caller of /api/auth/logout. Buttons use
// logoutEverywhere() (logout.ts), which also clears the user's data.

const CHANNEL = "yp-logout";

// ONE channel object for sending and listening: a BroadcastChannel never
// delivers a message to the object that sent it, so the tab logging out does
// not react to its own message.
let channel: BroadcastChannel | null = null;

function getChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || !("BroadcastChannel" in window)) {
    return null;
  }
  channel ??= new BroadcastChannel(CHANNEL);
  return channel;
}

/** Tells the other tabs that the session is over. */
export function announceLogout(): void {
  getChannel()?.postMessage("logout");
}

/** Ends the session on the server, then tells the other tabs. Throws on failure. */
export async function endSession(): Promise<void> {
  const res = await fetch("/api/auth/logout", {
    method: "POST",
    credentials: "include",
  });
  if (!res.ok) throw new Error(`Logout failed (${res.status})`);
  announceLogout();
}

const expiredHere = new Set<() => void>();

/**
 * Tells THIS tab that its session turned out to be over, for code that has no
 * query client. A tab never receives its own announceLogout(). Not part of
 * endSession(): logoutEverywhere() already clears this tab.
 */
export function notifySessionExpiredHere(): void {
  expiredHere.forEach((listener) => listener());
}

/** Runs `listener` on notifySessionExpiredHere(). Returns the unsubscribe function. */
export function onSessionExpiredHere(listener: () => void): () => void {
  expiredHere.add(listener);
  return () => void expiredHere.delete(listener);
}

/** Runs `listener` when ANOTHER tab logs out. Returns the unsubscribe function. */
export function onLogoutInOtherTab(listener: () => void): () => void {
  const ch = getChannel();
  if (!ch) return () => {};
  ch.addEventListener("message", listener);
  return () => ch.removeEventListener("message", listener);
}
