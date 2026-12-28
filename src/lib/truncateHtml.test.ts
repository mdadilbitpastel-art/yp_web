// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { truncateHtmlWords } from "./truncateHtml";

const text = (html: string) => {
  const div = document.createElement("div");
  div.innerHTML = html;
  return div.textContent?.replace(/\s+/g, " ").trim();
};

describe("truncateHtmlWords", () => {
  it("leaves exactly the limit alone and cuts one more", () => {
    expect(truncateHtmlWords("<p>one two three</p>", 3)).toEqual({ html: "<p>one two three</p>", truncated: false });
    const cut = truncateHtmlWords("<p>one two three four</p>", 3);
    expect(cut.truncated).toBe(true);
    expect(text(cut.html)).toBe("one two three");
  });

  it("counts words next to tags, codes and line breaks", () => {
    const html = "<p><b>one</b>&nbsp;<i>two</i></p><p>three<br>four</p><ul><li>five</li></ul>";
    expect(text(truncateHtmlWords(html, 3).html)).toBe("one twothree");
    expect(truncateHtmlWords(html, 5).truncated).toBe(false);
    expect(truncateHtmlWords("<b>He</b>llo you", 2).truncated).toBe(false);
  });

  it("keeps the markup whole and leaves no empty paragraph behind", () => {
    expect(truncateHtmlWords("<p><strong>one two three</strong></p><p>four</p>", 1).html).toBe(
      "<p><strong>one </strong></p>",
    );
    expect(truncateHtmlWords("<p>one</p><ul><li>two</li></ul><p>x</p>", 1).html).toBe("<p>one</p>");
  });
});
