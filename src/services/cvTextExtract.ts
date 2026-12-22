"use client";

// Client-side CV text extraction. PDFs are parsed with pdfjs-dist, which is
// dynamically imported so the (~1MB) library only loads when a user actually
// generates a summary from their CV — and never during SSR.
//
// We extract the text ourselves and hand plain text to the AI (a reliable
// text-only completion) instead of relying on the model's file-input support,
// which fails silently on some PDFs and on non-PDF formats.

let pdfjsPromise: Promise<typeof import("pdfjs-dist")> | null = null;

async function getPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist").then((pdfjs) => {
      // Same asset-URL pattern react-pdf uses. The bundler emits the worker and
      // returns a same-origin URL, so there's no CDN dependency or CSP issue.
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/build/pdf.worker.min.mjs",
        import.meta.url,
      ).toString();
      return pdfjs;
    });
  }
  return pdfjsPromise;
}

/**
 * Extract the concatenated text of every page of a PDF. Returns "" when the PDF
 * has no extractable text (e.g. a scanned/image-only CV), so the caller can
 * fall back to another strategy.
 */
export async function extractPdfText(data: ArrayBuffer): Promise<string> {
  const pdfjs = await getPdfjs();
  // Copy the buffer — pdfjs may detach/transfer the one it's given.
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(data.slice(0)) });
  const pdf = await loadingTask.promise;
  try {
    const pages: string[] = [];
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();
      const pageText = content.items
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .map((it: any) => (typeof it?.str === "string" ? it.str : ""))
        .join(" ");
      pages.push(pageText);
    }
    return pages
      .join("\n\n")
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  } finally {
    try {
      await pdf.cleanup();
      await pdf.destroy();
    } catch {
      /* ignore */
    }
  }
}

/**
 * Decide whether extracted CV text is good enough to send to the backend AI.
 * Matches the mobile app's `isUsableCvText` so web and app behave the same.
 * Text is "usable" only when ALL of these hold:
 *   1. ≥ 200 characters of text, AND
 *   2. ≥ 150 letters (A–Z) — rejects CVs that are mostly numbers/symbols, AND
 *   3. < 5% garbled/replacement characters (�, bad encoding).
 * If any check fails the caller shows a toast and asks the questions normally —
 * it never calls the backend.
 */
export function hasUsableText(text: string): boolean {
  const cleaned = text.replace(/\s+/g, " ").trim();
  // 1) Enough text overall.
  if (cleaned.length < 200) return false;
  // 2) Enough real letters (not just digits/punctuation from a table or form).
  const letters = (cleaned.match(/[A-Za-z]/g) || []).length;
  if (letters < 150) return false;
  // 3) Not mostly garbled. "�" (U+FFFD) is what a bad decode produces.
  const junk = (cleaned.match(/�/g) || []).length;
  if (junk / cleaned.length >= 0.05) return false;
  return true;
}
