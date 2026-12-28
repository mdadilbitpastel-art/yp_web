/* eslint-disable @typescript-eslint/no-explicit-any */
// Texts and links shown on a post, shared by the feed and the image viewer.

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "now", "5m", "3h", "2d", "1w", "2mo", "1y"; empty for a missing or bad date. */
export function getCompactTimeAgo(date?: string | null): string {
  const time = date ? new Date(date).getTime() : NaN;
  if (Number.isNaN(time)) return "";
  const seconds = Math.floor((Date.now() - time) / 1000);
  if (seconds < MINUTE) return "now";
  if (seconds < HOUR) return `${Math.floor(seconds / MINUTE)}m`;
  if (seconds < DAY) return `${Math.floor(seconds / HOUR)}h`;
  const days = Math.floor(seconds / DAY);
  if (days < 7) return `${days}d`;
  // Weeks run to the 30 days a month starts at, else day 28 and 29 are "0mo".
  if (days < 30) return `${Math.floor(days / 7)}w`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo`;
  return `${Math.floor(months / 12)}y`;
}

/** The same with " ago", as shown under the author's name. */
export function getFeedTimeAgo(date?: string | null): string {
  const compact = getCompactTimeAgo(date);
  return compact && compact !== "now" ? `${compact} ago` : compact;
}

/** Page of a post's author. */
export function feedAuthorPath(author: any, currentUserId?: unknown): string {
  if (author?.type === "company") return `/company/${author.id}`;
  return currentUserId && String(author?.id) === String(currentUserId)
    ? `/profile/${author.id}`
    : `/user/${author?.id}`;
}

const personName = (person: any): string =>
  [person?.first_name, person?.last_name].filter(Boolean).join(" ") ||
  person?.full_name ||
  "Someone";

/** Text and pictures (max 3, yours first) of the "… reposted this" header. */
export function getRepostInfo(sharedList: any, currentUserId?: unknown) {
  if (!Array.isArray(sharedList) || sharedList.length === 0) return null;

  const me = currentUserId
    ? sharedList.find((person) => person?.id === currentUserId)
    : undefined;
  const others = sharedList.filter((person) => person && person !== me);
  const [first, second] = others.map(personName);

  let who: string;
  if (me) {
    if (others.length === 0) who = "You";
    else if (others.length === 1) who = `You and ${first}`;
    else who = `You, ${first} and +${others.length - 1} others`;
  } else if (others.length === 0) {
    return null;
  } else if (others.length === 1) {
    who = first;
  } else if (others.length === 2) {
    who = `${first} and ${second}`;
  } else {
    who = `${first} and +${others.length - 1} others`;
  }

  return {
    text: `${who} reposted this`,
    avatarUsers: (me ? [me, ...others] : others).slice(0, 3),
  };
}
