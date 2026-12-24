// src/lib/listSearchEnter.ts
//
// Enter inside an open list picker (commonUI/Multiselect, commonUI/Autocomplete)
// belongs to the picker: it adds / selects the typed value. Forms that turn
// Enter into "next step" (onboarding) must leave it alone.
//
// The pickers mark their root with LIST_OPEN_ATTR while the list is open, so a
// form can tell from the event target alone, also for keys a picker does not
// handle itself (e.g. Enter that confirms an IME word).

/** Attribute set on a list picker's root while its dropdown is open. */
export const LIST_OPEN_ATTR = "data-list-open";

/** True when the event target sits inside an open list picker. */
export function isInsideOpenList(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== "function") return false;
  return Boolean((target as Element).closest(`[${LIST_OPEN_ATTR}="true"]`));
}

/** Option whose label equals the typed text (trimmed, case-insensitive). */
export function findExactMatch<T>(
  items: readonly T[],
  typed: string,
  labelOf: (item: T) => string,
): T | undefined {
  const needle = typed.trim().toLowerCase();
  if (!needle) return undefined;
  return items.find((item) => labelOf(item).trim().toLowerCase() === needle);
}
