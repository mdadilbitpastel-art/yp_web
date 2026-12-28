import { describe, expect, it } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import {
  addToCommentCount,
  flattenFeed,
  patchFeed,
  setLiked,
  setReposted,
  toCount,
} from "./feedCache";

const post = (id: string, extra = {}) => ({
  id,
  activity: { is_liked: false, is_shared: false },
  post_counter: { likes_count: "None", comments_count: "2", shares_count: "None" },
  shared_list: null,
  ...extra,
});
const page = (...result: unknown[]) => ({ data: { result }, total_count: 30 });

describe("feedCache", () => {
  it("reads every kind of counter", () => {
    expect(["None", null, undefined, "3", 4, -1].map(toCount)).toEqual([0, 0, 0, 3, 4, 0]);
  });

  it("shows a post once when it is on two pages, and skips empty pages", () => {
    const pages = [page(post("a"), post("b")), page(post("b"), post("c")), {}, undefined];
    expect(flattenFeed(pages).map((f) => f.id)).toEqual(["a", "b", "c"]);
    expect(flattenFeed(undefined)).toEqual([]);
  });

  it("keeps both likes when two posts are liked at once, in every loaded search", () => {
    const client = new QueryClient();
    for (const search of ["", "law"]) {
      client.setQueryData(["feeds", search], { pages: [page(post("a"), post("b"))], pageParams: [1] });
    }
    patchFeed(client, "a", (f) => setLiked(f, true));
    patchFeed(client, "b", (f) => setLiked(f, true));
    for (const search of ["", "law"]) {
      const data = client.getQueryData<{ pages: unknown[] }>(["feeds", search]);
      expect(flattenFeed(data?.pages).map((f) => f.post_counter.likes_count)).toEqual(["1", "1"]);
    }
  });

  it("likes and unlikes once however often it is applied, never below 0", () => {
    const liked = setLiked(setLiked(post("a"), true), true);
    expect(liked.post_counter.likes_count).toBe("1");
    expect(setLiked(liked, false).post_counter.likes_count).toBe("0");
    const wrong = post("a", { activity: { is_liked: true } });
    expect(setLiked(wrong, false).post_counter.likes_count).toBe("0");
  });

  it("puts you first in the repost list, and undo restores the post", () => {
    const me = { id: "me", first_name: "Me", last_name: "Too" };
    const before = post("a", {
      shared_list: [{ id: "x" }],
      post_counter: { shares_count: "1" },
    });
    const after = setReposted(before, true, me);
    expect(after.shared_list.map((p: { id: string }) => p.id)).toEqual(["me", "x"]);
    expect(after.post_counter.shares_count).toBe("2");
    const undone = setReposted(after, false, me);
    expect(undone.shared_list).toEqual([{ id: "x" }]);
    expect(undone.post_counter.shares_count).toBe("1");
    expect(undone.activity.is_shared).toBe(false);
  });

  it("changes the comment count, never below 0", () => {
    expect(addToCommentCount(post("a"), 1).post_counter.comments_count).toBe("3");
    expect(addToCommentCount(post("a"), -5).post_counter.comments_count).toBe("0");
  });
});
