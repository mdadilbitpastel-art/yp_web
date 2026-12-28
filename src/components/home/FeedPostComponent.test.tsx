// @vitest-environment jsdom
/* eslint-disable @typescript-eslint/no-explicit-any, @next/next/no-img-element, jsx-a11y/alt-text */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { UnauthenticatedError } from "@/lib/authError";

const push = vi.hoisted(() => vi.fn());
const service = vi.hoisted(() => ({
  fetchFeeds: vi.fn(), fetchComments: vi.fn(), addReaction: vi.fn(),
  repost: vi.fn(), addComment: vi.fn(), deleteComment: vi.fn(),
}));
const gate = vi.hoisted(() => ({
  openGate: vi.fn(),
  ensureAuthed: (_label: string, run: () => void) => run(),
}));
vi.mock("@/services/feeds.services", () => service);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("next/image", () => ({ default: ({ src, alt, onClick }: any) => <img src={String(src?.src ?? src)} alt={alt} onClick={onClick} /> }));
vi.mock("react-toastify", () => ({ toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() } }));
vi.mock("@/lib/tokenManager", () => ({ ensureValidToken: async () => {} }));
vi.mock("@/components/moderation/ReportDialog", () => ({ default: () => null }));
vi.mock("@/context/ThemeContext", () => ({ useTheme: () => ({ resolvedTheme: "dark" }) }));
vi.mock("@/app/hooks/useUserProfile", () => ({
  useUserProfile: () => ({ data: { data: { id: "me", first_name: "Uma", last_name: "One" } } }),
}));
vi.mock("@/app/hooks/useAuthGate", () => ({
  useAuthGate: () => ({ ...gate, gateModal: null, isGateOpen: false, isAuthenticated: true, isResolving: false }),
}));

import FeedPostComponent from "./FeedPostComponent";

const post = (n: number, extra = {}) => ({
  id: `p${n}`,
  author: { type: "company", id: `c${n}`, name: `Company ${n}` },
  created_at: new Date().toISOString(),
  text_content: `Post ${n}`,
  media_urls: [],
  activity: { is_liked: false, is_shared: false },
  post_counter: { likes_count: "None", comments_count: "None", shares_count: "None" },
  shared_list: [],
  ...extra,
});
const feedPage = (result: any[], total = result.length) => ({ data: { result }, total_count: total });
const comment = (n: number) => ({
  id: `k${n}`, author: { id: "u", first_name: "Pat", last_name: "Nine" },
  comment_text: `Comment ${n}`, created_at: new Date().toISOString(),
});
const comments = (from: number, count: number) => ({
  data: { result: Array.from({ length: count }, (_, i) => comment(from + i)) },
});

/** Markers being watched; scrollToEnd() acts as if the last one came into view. */
let watched: { node: Element; seen: (e: any[]) => void }[] = [];
const scrollToEnd = () => act(async () => watched.at(-1)?.seen([{ isIntersecting: true }]));

beforeEach(() => {
  watched = [];
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private seen: (e: any[]) => void) {}
    observe(node: Element) { watched.push({ node, seen: this.seen }); }
    unobserve() {}
    disconnect() { watched = watched.filter((w) => w.seen !== this.seen); }
  });
  Object.values(service).forEach((fn) => fn.mockReset());
  service.fetchFeeds.mockImplementation(async () => feedPage([post(1), post(2)]));
  service.fetchComments.mockResolvedValue(comments(1, 0));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/");
});

async function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><FeedPostComponent /></QueryClientProvider>);
  await screen.findByText("Company 1");
}
const card = (n: number) => within(screen.getByText(`Company ${n}`).closest('[class*="feed_post_items"]') as HTMLElement);

it("keeps both likes when two posts are liked before the first is saved", async () => {
  const finish: (() => void)[] = [];
  service.addReaction.mockImplementation(() => new Promise<void>((resolve) => finish.push(resolve)));
  await show();
  fireEvent.click(card(1).getByText("Like"));
  fireEvent.click(card(1).getByText("Like"));
  fireEvent.click(card(2).getByText("Like"));
  await waitFor(() => expect(finish).toHaveLength(2)); // the second click on post 1 is ignored
  finish.forEach((resolve) => resolve());
  await waitFor(() => expect(screen.getAllByText("1 Like")).toHaveLength(2));
});

it("a failed like says so and changes nothing; an ended session asks to log in", async () => {
  service.addReaction.mockRejectedValueOnce(new Error("x"));
  await show();
  fireEvent.click(card(1).getByText("Like"));
  await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
  expect(screen.queryByText("1 Like")).toBeNull();
  service.addReaction.mockRejectedValueOnce(new UnauthenticatedError());
  fireEvent.click(card(1).getByText("Like"));
  await waitFor(() => expect(gate.openGate).toHaveBeenCalled());
  expect(toast.error).toHaveBeenCalledTimes(1);
});

it("a fast double click reposts once, and a failure puts the post back", async () => {
  let fail: (e: Error) => void = () => {};
  service.repost.mockImplementation(() => new Promise((_, reject) => (fail = reject)));
  await show();
  const button = card(1).getByText("Repost");
  fireEvent.click(button);
  fireEvent.click(button);
  await card(1).findByText("You reposted this");
  expect(service.repost).toHaveBeenCalledTimes(1);
  fail(new Error("Upstream error"));
  await card(1).findByText("Repost");
  expect(screen.queryByText("You reposted this")).toBeNull();
  expect(toast.error).toHaveBeenCalledTimes(1);
  expect(toast.error).toHaveBeenCalledWith("Failed to repost");
});

it("keeps the posts when the next page fails, and loads it on Try again", async () => {
  const first = Array.from({ length: 10 }, (_, i) => post(i + 1));
  service.fetchFeeds
    .mockResolvedValueOnce(feedPage(first, 12))
    .mockRejectedValueOnce(new Error("Sorry"))
    // Post 10 moved to page 2 because a new post came in: it must show once.
    .mockResolvedValueOnce(feedPage([post(10), post(11), post(12)], 12));
  await show();
  await scrollToEnd();
  const retry = await screen.findByText("Try again");
  expect(screen.getByText("Company 10")).toBeTruthy();
  fireEvent.click(retry);
  await screen.findByText("Company 12");
  expect(screen.getAllByText("Company 10")).toHaveLength(1);
});

it("searches from 2 letters, and 1 letter brings the full feed back", async () => {
  await show();
  const box = screen.getByPlaceholderText("Search");
  service.fetchFeeds.mockImplementation(async (p: any) => (p.search_text ? feedPage([]) : feedPage([post(1)])));
  fireEvent.change(box, { target: { value: "z" } });
  expect(screen.queryByLabelText("Searching")).toBeNull();
  fireEvent.change(box, { target: { value: "zz" } });
  expect(screen.getByLabelText("Searching")).toBeTruthy();
  await screen.findByText("No posts found", {}, { timeout: 2000 });
  expect(service.fetchFeeds).toHaveBeenLastCalledWith(expect.objectContaining({ search_text: "zz" }));
  fireEvent.change(box, { target: { value: "z" } });
  await screen.findByText("Company 1");
});

it("shows the spinner, and keeps the posts, until the search has loaded", async () => {
  await show();
  let finish: (value: any) => void = () => {};
  service.fetchFeeds.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
  fireEvent.change(screen.getByPlaceholderText("Search"), { target: { value: "zz" } });
  await waitFor(
    () => expect(service.fetchFeeds).toHaveBeenLastCalledWith(expect.objectContaining({ search_text: "zz" })),
    { timeout: 2000 },
  );
  expect(screen.getByLabelText("Searching")).toBeTruthy();
  expect(screen.getByText("Company 1")).toBeTruthy();
  finish(feedPage([post(7)]));
  await screen.findByText("Company 7");
  expect(screen.queryByLabelText("Searching")).toBeNull();
  expect(screen.queryByText("Company 1")).toBeNull();
});

it("older comments still load after posting one, and reopening looks for new ones", async () => {
  service.fetchComments.mockImplementation(async ({ page }: any) => (page === 1 ? comments(1, 5) : comments(5, 3)));
  service.addComment.mockResolvedValue({ data: { data: { result: [{ id: "mine" }] } } });
  await show();
  fireEvent.click(card(1).getByText("Comment"));
  await screen.findByText("Comment 5");
  const box = card(1).getByPlaceholderText("Write a comment...");
  fireEvent.change(box, { target: { value: "Hello" } });
  fireEvent.keyDown(box, { key: "Enter" });
  await screen.findByText("Hello", { selector: "div" });
  await scrollToEnd();
  await screen.findByText("Comment 7");
  expect(screen.getAllByText("Comment 5")).toHaveLength(1);

  service.fetchComments.mockResolvedValue(comments(90, 1));
  fireEvent.click(card(1).getByText("Comment"));
  fireEvent.click(card(1).getByText("Comment"));
  await screen.findByText("Comment 90");
});

const shownComments = () => screen.queryAllByText(/^Comment \d+$/).map((e) => Number(e.textContent!.split(" ")[1]));

it("reopening the comments while older ones load leaves no gap", async () => {
  service.fetchComments.mockImplementation(async ({ page }: any) => comments((page - 1) * 5 + 1, 5));
  await show();
  const toggle = card(1).getByText("Comment");
  fireEvent.click(toggle);
  await screen.findByText("Comment 5");
  await scrollToEnd();
  await screen.findByText("Comment 10");

  // Page 3 is on its way when the section is closed and opened again.
  const answers: Record<number, () => void> = {};
  service.fetchComments.mockImplementation(({ page }: any) =>
    new Promise((resolve) => (answers[page] = () => resolve(comments((page - 1) * 5 + 1, 5)))));
  await scrollToEnd();
  fireEvent.click(toggle);
  fireEvent.click(toggle);
  await waitFor(() => expect(Object.keys(answers)).toEqual(["1", "3"]));
  await act(async () => answers[1]());
  await act(async () => answers[3]());
  expect(shownComments()).toEqual([1, 2, 3, 4, 5]);
  await scrollToEnd();
  await act(async () => answers[2]());
  expect(shownComments()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

it("no older comments are asked for while the list is being read again", async () => {
  service.fetchComments.mockResolvedValue(comments(1, 5));
  await show();
  const toggle = card(1).getByText("Comment");
  fireEvent.click(toggle);
  await screen.findByText("Comment 5");
  const feedOnly = watched.length - 1;
  service.fetchComments.mockReturnValue(new Promise(() => {}));
  fireEvent.click(toggle);
  fireEvent.click(toggle);
  await waitFor(() => expect(watched).toHaveLength(feedOnly));
});

it("a reply waits for the comment it answers, also when a notification links to it", async () => {
  const reply = { ...comment(50), parent_id: "k6", comment_text: "The answer" };
  const pages: any = {
    1: { data: { result: [reply, ...comments(1, 4).data.result] } },
    2: comments(5, 2),
  };
  service.fetchComments.mockImplementation(async ({ page }: any) => pages[page]);
  await show();
  fireEvent.click(card(1).getByText("Comment"));
  await screen.findByText("Comment 4");
  expect(screen.queryByText("The answer")).toBeNull();
  await scrollToEnd();
  await screen.findByText("The answer");
  expect(shownComments()).toEqual([1, 2, 3, 4, 5, 6]);

  cleanup();
  window.history.replaceState(null, "", "/home?post=p1&comment=k6&reply=k50");
  Element.prototype.scrollIntoView = vi.fn();
  await show();
  await screen.findByText("The answer");
  expect(screen.getByText("Comment 6")).toBeTruthy();
});

it("reads on when the first page holds only replies", async () => {
  const replies = Array.from({ length: 5 }, (_, i) => ({ ...comment(50 + i), parent_id: "k1" }));
  service.fetchComments.mockImplementation(async ({ page }: any) => (page === 1 ? { data: { result: replies } } : comments(1, 1)));
  await show();
  fireEvent.click(card(1).getByText("Comment"));
  await screen.findByText("Comment 1");
});

it("a failed comment gives one message and keeps the text", async () => {
  service.addComment.mockRejectedValue(new Error("Upstream error"));
  await show();
  fireEvent.click(card(1).getByText("Comment"));
  const box = card(1).getByPlaceholderText("Write a comment...") as HTMLTextAreaElement;
  fireEvent.change(box, { target: { value: "Hello" } });
  fireEvent.keyDown(box, { key: "Enter" });
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Failed to send comment"));
  expect(toast.error).toHaveBeenCalledTimes(1);
  expect(box.value).toBe("Hello");
});

it("the author's name opens the right page, and a post without text does not crash", async () => {
  service.fetchFeeds.mockResolvedValue(
    feedPage([post(1, { text_content: null }), post(2, { author: { type: "user", id: "u2", name: "Company 2" } })]),
  );
  await show();
  fireEvent.click(screen.getByText("Company 1"));
  fireEvent.click(screen.getByText("Company 2"));
  expect(push.mock.calls).toEqual([["/company/c1"], ["/user/u2"]]);
});
