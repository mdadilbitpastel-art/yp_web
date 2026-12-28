/* eslint-disable @typescript-eslint/no-explicit-any */
// Helpers for the comment lists of the feed and of the image viewer.

export const COMMENTS_PAGE_SIZE = 5;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** The comments in a backend answer, whichever of its known shapes it has. */
export function commentItems(res: any): any[] {
  const candidates = [res?.data?.result, res?.data, res?.result, res];
  return candidates.find(Array.isArray) ?? [];
}

export const hasMoreComments = (page: any[]) =>
  page.length >= COMMENTS_PAGE_SIZE;

/** The comments of `next` that `loaded` does not have yet. */
export function newComments(loaded: any[], next: any[]): any[] {
  const ids = new Set(loaded.map((c) => String(c?.id ?? c?._id)));
  return next.filter((c) => !ids.has(String(c?.id ?? c?._id)));
}

/** Why a picked file cannot be attached, or null when it can. */
export function commentImageError(file: File): string | null {
  if (!file.type.startsWith("image/")) return "Please select an image file";
  if (file.size > MAX_IMAGE_BYTES) return "File size should be less than 5MB";
  return null;
}
