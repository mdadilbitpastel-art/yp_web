"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  readPendingContact,
  type PendingContact,
  type PendingContactFlow,
} from "@/lib/pendingContact";

/**
 * The contact a code was sent to (see src/lib/pendingContact.ts). When there is
 * none (link opened in a new tab), goes to `startUrl`, where a code is requested.
 *
 * Read once, on mount: the server can't see the storage, and clearing the entry
 * after success must not send the user back to the start.
 */
export function usePendingContact(
  flow: PendingContactFlow,
  startUrl: string,
): PendingContact | null {
  const router = useRouter();
  const [contact, setContact] = useState<PendingContact | null>(null);

  useEffect(() => {
    const stored = readPendingContact(flow);
    if (stored) setContact(stored);
    else router.replace(startUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, see above
  }, []);

  return contact;
}
