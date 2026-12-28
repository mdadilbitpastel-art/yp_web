import { beforeEach, expect, it, vi } from "vitest";

const post = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ api: { post, postForm: vi.fn() } }));

import { fetchCommentsAction } from "./feed";

beforeEach(() => post.mockReset());

it("never sends a commenter's gender to the browser", async () => {
  post.mockResolvedValue({
    status: "OK",
    data: { data: { result: [{ id: "1", parent_id: null, author: { id: "u", first_name: "Ann", gender: "Female" } }] } },
  });
  const res = await fetchCommentsAction({ id: "p", limit: 5, page: 1 });
  expect(res).toEqual({
    status: "OK",
    data: { data: { result: [{ id: "1", parent_id: null, author: { id: "u", first_name: "Ann" } }] } },
  });
});

it("passes a failure on unchanged", async () => {
  const failure = { status: "ERROR", message: "Network error", data: null };
  post.mockResolvedValue(failure);
  expect(await fetchCommentsAction({ id: "p" })).toBe(failure);
});
