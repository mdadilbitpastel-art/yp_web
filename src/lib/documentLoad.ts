/**
 * Identifier for the current document load: a reload (or any fresh page load)
 * gets a new one, client-side navigation keeps it. It tells "saved while this
 * page was open" (Back must restore it) from "left over from before a reload".
 */
let cached: string | null = null

export function getDocLoadId(): string {
  if (cached == null) {
    cached =
      typeof performance !== 'undefined' && performance.timeOrigin
        ? String(performance.timeOrigin)
        : String(Date.now())
  }
  return cached
}
