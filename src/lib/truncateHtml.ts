const BLOCKS =
  "address,article,blockquote,div,dd,dt,h1,h2,h3,h4,h5,h6,li,ol,p,pre,section,table,td,th,tr,ul";

/**
 * Cuts HTML after `limit` words, keeping its formatting. `truncated` says
 * whether there was more. Works on the parsed document, so a tag or a code such
 * as &nbsp; is never cut in half or counted as a word. Browser only: pass HTML
 * that is already sanitized.
 */
export function truncateHtmlWords(
  html: string,
  limit: number,
): { html: string; truncated: boolean } {
  const template = document.createElement("template");
  template.innerHTML = html;
  const root = template.content;
  const walker = document.createTreeWalker(
    root,
    NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
  );

  let words = 0;
  // A word can continue in the next text node ("<b>He</b>llo"), but not across
  // a line break or into another paragraph.
  let inWord = false;
  let block: Element | null = null;

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      if ((node as Element).tagName === "BR") inWord = false;
      continue;
    }
    const nodeBlock = node.parentElement?.closest(BLOCKS) ?? null;
    if (nodeBlock !== block) inWord = false;
    block = nodeBlock;

    const text = node.textContent ?? "";
    for (let i = 0; i < text.length; i++) {
      if (/\s/.test(text[i])) {
        inWord = false;
      } else if (!inWord) {
        inWord = true;
        words += 1;
        if (words > limit) {
          cutFrom(root, node, i);
          return { html: template.innerHTML, truncated: true };
        }
      }
    }
  }
  return { html, truncated: false };
}

/** Removes everything from that character on, and elements left empty by it. */
function cutFrom(root: DocumentFragment, node: Node, offset: number) {
  const range = document.createRange();
  range.setStart(node, offset);
  range.setEnd(root, root.childNodes.length);
  range.deleteContents();

  let current: Node = node;
  while (current.parentNode && !current.textContent?.trim()) {
    const parent: Node = current.parentNode;
    parent.removeChild(current);
    if (parent === root) break;
    current = parent;
  }
}
