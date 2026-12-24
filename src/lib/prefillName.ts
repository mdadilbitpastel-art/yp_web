// First/last name prefill for the onboarding "About You" step.

export type NameSource =
  | { first_name?: string | null; last_name?: string | null }
  | null
  | undefined;

/**
 * Use the first source that has BOTH names stored separately, unchanged, so a
 * first name of several words ("Mary Jane") stays whole.
 *
 * A full name cannot be split reliably, so that is only the last resort, for
 * accounts where nothing else is known (e.g. a social login display name).
 */
export function resolvePrefillName(
  sources: NameSource[],
  fullName: string,
): { firstName: string; lastName: string } {
  for (const source of sources) {
    const firstName = source?.first_name?.trim();
    const lastName = source?.last_name?.trim();
    if (firstName && lastName) return { firstName, lastName };
  }

  const [firstName = "", ...rest] = fullName.trim().split(/\s+/);
  return { firstName, lastName: rest.join(" ") };
}
