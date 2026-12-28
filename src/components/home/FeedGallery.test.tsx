// @vitest-environment jsdom
/* eslint-disable @typescript-eslint/no-explicit-any, @next/next/no-img-element */
import { useEffect } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";

const service = vi.hoisted(() => ({
  fetchComments: vi.fn(), addReaction: vi.fn(), repost: vi.fn(), addComment: vi.fn(), deleteComment: vi.fn(),
}));
const carousel = vi.hoisted(() => ({
  scrollPrev: vi.fn(), scrollNext: vi.fn(), selectedScrollSnap: () => 0, on: vi.fn(), off: vi.fn(),
}));
vi.mock("@/services/feeds.services", () => service);
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/image", () => ({ default: ({ src, alt, onClick }: any) => <img src={String(src?.src ?? src)} alt={alt} onClick={onClick} /> }));
vi.mock("react-toastify", () => ({ toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() } }));
vi.mock("@/components/moderation/ReportDialog", () => ({ default: () => null }));
vi.mock("@/context/ThemeContext", () => ({ useTheme: () => ({ resolvedTheme: "dark" }) }));
vi.mock("@/app/hooks/useUserProfile", () => ({ useUserProfile: () => ({ data: { data: { id: "me" } } }) }));
vi.mock("@/app/hooks/useAuthGate", () => ({
  useAuthGate: () => ({ ensureAuthed: (_: string, run: () => void) => run(), openGate: vi.fn(), gateModal: null, isGateOpen: false }),
}));
vi.mock("@/components/ui/carousel", () => {
  const Box = ({ children }: any) => <div>{children}</div>;
  const Carousel = ({ children, setApi }: any) => {
    useEffect(() => setApi(carousel), [setApi]);
    return <div>{children}</div>;
  };
  return { Carousel, CarouselContent: Box, CarouselItem: Box, CarouselNext: Box, CarouselPrevious: Box };
});

import FeedGallery from "./FeedGallery";

const feed = {
  id: "p1",
  author: { type: "company", id: "c", name: "Firm" },
  created_at: new Date().toISOString(),
  text_content: "Hi",
  media_urls: ["/1.png", "/2.png", "/3.png", "/4.png", "/5.png", "/6.png"],
  post_counter: { likes_count: "1", comments_count: "1", shares_count: "None" },
  activity: {},
};
const onModalClose = vi.fn();
let client: QueryClient;
/** As on the page: the post comes from the loaded feed. */
function Page() {
  const { data } = useQuery<any>({ queryKey: ["feeds", ""], enabled: false });
  const post = data.pages[0].data.result[0];
  return (
    <>
      <p>{`Feed: ${post.post_counter.likes_count} ${post.post_counter.comments_count}`}</p>
      <FeedGallery feed={post} onModalClose={onModalClose} />
    </>
  );
}

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
  service.fetchComments.mockResolvedValue({
    data: { result: [{ id: "k", author: { id: "me", first_name: "Me" }, comment_text: "Mine", comment_media_urls: ["/c.png"] }] },
  });
  service.addReaction.mockResolvedValue({});
  client = new QueryClient();
  client.setQueryData(["feeds", ""], { pages: [{ data: { result: [feed] } }], pageParams: [1] });
  render(
    <QueryClientProvider client={client}>
      <Page />
    </QueryClientProvider>,
  );
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const viewer = () => screen.queryByRole("dialog", { name: "Post details" });
const openLast = () => fireEvent.keyDown(screen.getByRole("button", { name: "Image 4, and 2 more" }), { key: "Enter" });
const press = (key: string, on: Element = document.body) => fireEvent.keyDown(on, { key });

it("opens from the +N tile with the keyboard", () => {
  openLast();
  expect(viewer()).toBeTruthy();
});

it("arrow keys move the images, but not while typing", () => {
  openLast();
  press("ArrowRight");
  expect(carousel.scrollNext).toHaveBeenCalledTimes(1);
  press("ArrowLeft", screen.getByPlaceholderText("Write a comment..."));
  expect(carousel.scrollPrev).not.toHaveBeenCalled();
});

it("Escape closes the comment image, then the confirm window, then the viewer", async () => {
  openLast();
  fireEvent.click(await screen.findByAltText("Comment Media 1"));
  press("Escape");
  expect(screen.queryByAltText("Full screen")).toBeNull();
  expect(viewer()).toBeTruthy();

  fireEvent.click(document.querySelector("[data-comment-menu] > span")!);
  fireEvent.click(screen.getByText("Remove"));
  await screen.findByText("Are you sure?");
  press("Escape");
  await waitFor(() => expect(screen.queryByText("Are you sure?")).toBeNull());
  expect(viewer()).toBeTruthy();

  press("Escape");
  expect(viewer()).toBeNull();
});

it("a like shows in the feed at once, and is taken back when it fails after closing", async () => {
  let fail: (e: Error) => void = () => {};
  service.addReaction.mockImplementation(() => new Promise((_, reject) => (fail = reject)));
  vi.spyOn(console, "error").mockImplementation(() => {});
  openLast();
  fireEvent.click(document.querySelector('[class*="right_like"]')!);
  await screen.findByText("Feed: 2 1");
  press("Escape");
  expect(viewer()).toBeNull();
  expect(onModalClose).toHaveBeenCalledTimes(1);
  fail(new Error("Sorry"));
  await screen.findByText("Feed: 1 1");
});

it("closing without doing anything keeps counts that changed meanwhile", async () => {
  openLast();
  const newer = { ...feed, post_counter: { ...feed.post_counter, likes_count: "9" } };
  act(() => void client.setQueryData(["feeds", ""], { pages: [{ data: { result: [newer] } }], pageParams: [1] }));
  await screen.findByText("Feed: 9 1");
  press("Escape");
  expect(screen.getByText("Feed: 9 1")).toBeTruthy();
});

it("a new comment gets its id without the loaded comments being read again", async () => {
  service.addComment.mockResolvedValue({ data: { data: { result: [{ id: "new" }] } } });
  openLast();
  await screen.findByText("Mine");
  const box = screen.getByPlaceholderText("Write a comment...");
  fireEvent.change(box, { target: { value: "Hello" } });
  fireEvent.keyDown(box, { key: "Enter" });
  await waitFor(() =>
    expect(client.getQueryData<any>(["comments", "p1"]).pages[0][0]).toMatchObject({ id: "new", comment_text: "Hello" }));
  await screen.findByText("Feed: 1 2");
  expect(service.fetchComments).toHaveBeenCalledTimes(1);
});

it("a reply waits for the comment it answers", async () => {
  const row = (id: string, extra = {}) => ({ id, author: { id: "u", first_name: "Pat" }, comment_text: `Row ${id}`, ...extra });
  let sendSecond: () => void = () => {};
  service.fetchComments.mockImplementation(({ page }: any) => page === 1
    ? Promise.resolve({ data: { result: ["a", "b", "c", "d", "e"].map((id) => row(id, { parent_id: "q" })) } })
    : new Promise((resolve) => (sendSecond = () => resolve({ data: { result: [row("q")] } }))));
  openLast();
  await waitFor(() => expect(service.fetchComments).toHaveBeenCalledTimes(2));
  expect(screen.queryByText("Row a")).toBeNull();
  sendSecond();
  await screen.findByText("Row q");
  expect(screen.getByText("Row a")).toBeTruthy();
});

it("gives the text back when the comment fails", async () => {
  service.addComment.mockRejectedValue(new Error("x"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  openLast();
  const box = screen.getByPlaceholderText("Write a comment...") as HTMLTextAreaElement;
  fireEvent.change(box, { target: { value: "Hello" } });
  fireEvent.keyDown(box, { key: "Enter" });
  await waitFor(() => expect(service.addComment).toHaveBeenCalled());
  await waitFor(() => expect(box.value).toBe("Hello"));
});
