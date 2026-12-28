import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { feedAuthorPath, getCompactTimeAgo, getFeedTimeAgo, getRepostInfo } from "./feedDisplay";

describe("time on a post", () => {
  const NOW = new Date("2026-12-24T12:00:00Z").getTime();
  beforeEach(() => void vi.useFakeTimers({ now: NOW }));
  afterEach(() => void vi.useRealTimers());

  const M = 60_000, H = 60 * M, D = 24 * H;
  it.each([
    [30_000, "now"], [-M, "now"], [5 * M, "5m ago"], [3 * H, "3h ago"], [2 * D, "2d ago"],
    [7 * D, "1w ago"], [29 * D, "4w ago"], [60 * D, "2mo ago"], [400 * D, "1y ago"],
  ])("%d ms ago", (ago, text) => {
    expect(getFeedTimeAgo(new Date(NOW - ago).toISOString())).toBe(text);
  });

  it("is short in comments, and empty instead of NaN for a bad date", () => {
    expect(getCompactTimeAgo(new Date(NOW - 5 * M).toISOString())).toBe("5m");
    for (const bad of [undefined, null, "", "soon"]) expect(getFeedTimeAgo(bad)).toBe("");
  });
});

describe("author page", () => {
  it("company, other user, yourself, signed out", () => {
    expect(feedAuthorPath({ type: "company", id: "1" }, "1")).toBe("/company/1");
    expect(feedAuthorPath({ type: "user", id: "1" }, "2")).toBe("/user/1");
    expect(feedAuthorPath({ type: "user", id: "1" }, "1")).toBe("/profile/1");
    expect(feedAuthorPath({ type: "user", id: "1" })).toBe("/user/1");
  });
});

describe("repost header", () => {
  const p = (id: string, first_name?: string, last_name?: string) => ({ id, first_name, last_name });
  const [me, a, b, c] = [p("me", "Me", "X"), p("a", "Ann", "Lee"), p("b", "Bo"), p("c")];

  it.each([
    [[me], "You reposted this"],
    [[a, me], "You and Ann Lee reposted this"],
    [[a, me, b, c], "You, Ann Lee and +2 others reposted this"],
    [[a], "Ann Lee reposted this"],
    [[a, b], "Ann Lee and Bo reposted this"],
    [[a, b, c], "Ann Lee and +2 others reposted this"],
    [[c], "Someone reposted this"],
  ])("case %#", (list, text) => {
    expect(getRepostInfo(list, "me")?.text).toBe(text);
  });

  it("shows you first, at most 3 pictures, nothing for an empty list", () => {
    expect(getRepostInfo([a, b, c, me], "me")?.avatarUsers.map((u) => u.id)).toEqual(["me", "a", "b"]);
    expect(getRepostInfo([], "me")).toBeNull();
    expect(getRepostInfo(null)).toBeNull();
  });
});
