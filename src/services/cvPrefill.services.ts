"use client";

// CV pre-fill service — reads an uploaded CV's TEXT in the browser and sends it
// to the BACKEND, which runs the AI and returns one answer per question plus the
// education it found.
//
// The AI NO LONGER runs in the browser. Previously this built the prompt and
// called OpenAI via /api/ai/chat; now it POSTs the extracted text to
// /api/mobile/cv-prefill (see `cvPrefill` in ai_summary.services). The old
// client-side OpenAI code is kept — commented — in the LEGACY block at the
// bottom for reference (nothing calls it).

import { extractPdfText, hasUsableText } from "@/services/cvTextExtract";
import { cvPrefill } from "@/services/ai_summary.services";
import type { PrefillQuestion } from "@/components/profile/AISummery/cvPrefillPrompt";

export type { PrefillQuestion };

/** Why a CV parse ended the way it did — drives which toast the caller shows. */
export type CvParseReason =
  | "ok" // text read and sent to the backend
  | "download_failed" // the PDF itself couldn't be fetched/opened
  | "no_usable_text"; // PDF opened but text failed the usable-text checks
                      // (image/scanned, blank, too short, too few letters, garbled)

/** Result of a CV parse: the per-question answers plus the CV's education list. */
export interface CvParseResult {
  answers: Record<string, string>;
  /** Every education entry read from the CV (most recent first). */
  education: string[];
  /** Outcome, so the caller can show the correct "couldn't read" toast. */
  reason: CvParseReason;
}

// Fetch the CV through the same-origin proxy (bypasses the storage bucket's
// missing CORS header). Returns the raw bytes and the resolved content-type.
export async function fetchCvBytes(
  resumeUrl: string,
): Promise<{ bytes: ArrayBuffer; contentType: string }> {
  const res = await fetch(
    `/api/resource-file?url=${encodeURIComponent(resumeUrl)}`,
    { cache: "no-store" },
  );
  if (!res.ok) throw new Error(`CV fetch failed: ${res.status}`);
  const contentType = res.headers.get("content-type") || "application/pdf";
  const bytes = await res.arrayBuffer();
  return { bytes, contentType };
}

// Extract the CV text on the server with `pdf-parse` (Node). Returns "" on any
// non-200 / malformed response so the caller falls back to client-side pdfjs.
async function extractPdfTextViaServer(resumeUrl: string): Promise<string> {
  const res = await fetch("/api/cv-extract", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: resumeUrl }),
    cache: "no-store",
  });
  if (!res.ok) return "";
  const data = (await res.json().catch(() => null)) as { text?: string } | null;
  return typeof data?.text === "string" ? data.text : "";
}

// Read the CV's text: server pdf-parse first, then client-side pdfjs. Also
// reports whether the PDF could be DOWNLOADED at all — so the caller can tell a
// "file wouldn't load" failure (warning toast) from a "loaded but no readable
// text" failure (info toast). `text` is "" when nothing usable could be read.
async function readCvText(
  resumeUrl: string,
): Promise<{ text: string; downloaded: boolean }> {
  let downloaded = false;
  // 1) Server-side pdf-parse. A non-empty response means the server could reach
  // and read the file (so it downloaded fine), even if the text isn't usable.
  try {
    const serverText = await extractPdfTextViaServer(resumeUrl);
    if (serverText) downloaded = true;
    if (hasUsableText(serverText)) return { text: serverText, downloaded: true };
  } catch {
    /* fall through to client pdfjs */
  }
  // 2) Client-side pdfjs. Getting the bytes back is itself proof the file
  // downloaded, regardless of whether pdfjs then finds usable text in it.
  try {
    const { bytes, contentType } = await fetchCvBytes(resumeUrl);
    downloaded = true;
    const isPdf = /pdf/i.test(contentType) || /\.pdf(\?|#|$)/i.test(resumeUrl);
    if (isPdf) {
      const clientText = await extractPdfText(bytes);
      if (hasUsableText(clientText)) return { text: clientText, downloaded: true };
    }
  } catch {
    /* could not download, or no usable text */
  }
  return { text: "", downloaded };
}

const emptyAnswers = (questions: PrefillQuestion[]): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const q of questions) out[q.id] = "";
  return out;
};

// Parse the CV into a { questionId: answer } map (+ its education list):
//   1. Read the CV's text in the browser (server pdf-parse, else client pdfjs).
//   2. If there is not enough text (scanned / image CV) → return empty answers so
//      the caller asks the questions normally.
//   3. Otherwise send the text to the backend cv-prefill endpoint, which runs the
//      AI (reading the profile itself) and returns the answers + education.
// Throws SummaryLockedError on the 30-day 429 (caller shows the lock screen).
export async function parseCvToAnswers(
  resumeUrl: string,
  questions: PrefillQuestion[],
): Promise<CvParseResult> {
  const { text: cvText, downloaded } = await readCvText(resumeUrl);
  if (!hasUsableText(cvText)) {
    // Nothing usable to parse → ask the questions normally. Distinguish a file
    // that wouldn't download at all (warning) from one that opened but had no
    // readable text — image/scanned, blank, too short, too few letters, garbled
    // (info). The caller picks the toast from this reason.
    return {
      answers: emptyAnswers(questions),
      education: [],
      reason: downloaded ? "no_usable_text" : "download_failed",
    };
  }
  const result = await cvPrefill(cvText);
  return { answers: result.answers, education: result.education, reason: "ok" };
}

/* ─────────────────────────────────────────────────────────────────────────────
   LEGACY — client-side OpenAI CV parsing (DISABLED, kept for reference).

   The AI now runs on the BACKEND (POST /api/mobile/cv-prefill). The helpers below
   used to build the prompt, call OpenAI via /api/ai/chat, clean the JSON, and
   send the raw PDF file to a file-capable model for scanned CVs. Nothing calls
   them any more. To restore the old client-side behaviour, re-import
   CV_PREFILL_SYSTEM / buildCvPrefillUserPrompt / buildCvPrefillTextPrompt and
   CvPrefillHints from cvPrefillPrompt, and wire parseCvToAnswers back to the
   server-text → client-text → file fallback chain.

const TEXT_PARSE_MODELS = { primary: "gpt-4o-mini", fallback: "gpt-4o" } as const;
const FILE_PARSE_MODELS = { primary: "gpt-4o-mini", fallback: "gpt-4o" } as const;

async function postChat(payload: {
  model: string; messages: unknown[]; temperature?: number; response_format?: unknown;
}): Promise<string> {
  const res = await fetch("/api/ai/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`ai/chat request failed: ${res.status}`);
  const data = (await res.json().catch(() => null)) as { content?: string } | null;
  return typeof data?.content === "string" ? data.content : "";
}

export async function fetchCvAsDataUrl(resumeUrl: string): Promise<string> {
  const { bytes, contentType } = await fetchCvBytes(resumeUrl);
  return `data:${contentType};base64,${arrayBufferToBase64(bytes)}`;
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function safeParseAnswers(raw: string, questions: PrefillQuestion[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const q of questions) out[q.id] = "";
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return out;
  let parsed: any;
  try { parsed = JSON.parse(raw.slice(start, end + 1)); } catch { return out; }
  const answers = parsed?.answers ?? parsed ?? {};
  for (const q of questions) {
    const v = answers?.[q.id];
    if (typeof v === "string" && v.trim()) {
      const max = parseInt(q.max_length ?? "", 10) || 300;
      out[q.id] = v.trim().slice(0, max);
    }
  }
  return out;
}

const hasAnyAnswer = (answers: Record<string, string>): boolean =>
  Object.values(answers).some((v) => v.trim());

export function safeParseEducation(raw: string): string[] {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return [];
  let parsed: any;
  try { parsed = JSON.parse(raw.slice(start, end + 1)); } catch { return []; }
  const edu = parsed?.education;
  if (!Array.isArray(edu)) return [];
  return edu.filter((e: any): e is string => typeof e === "string" && e.trim() !== "").map((e: string) => e.trim());
}

async function callTextParse(model: string, userText: string): Promise<string> {
  return postChat({
    model, temperature: 0.2, response_format: { type: "json_object" },
    messages: [
      { role: "system", content: CV_PREFILL_SYSTEM },
      { role: "user", content: userText },
    ],
  });
}

async function parseFromText(cvText: string, questions: PrefillQuestion[], name?: string, hints?: CvPrefillHints): Promise<CvParseResult> {
  const userText = buildCvPrefillTextPrompt(questions, cvText, name, hints);
  let raw: string;
  try { raw = await callTextParse(TEXT_PARSE_MODELS.primary, userText); }
  catch { raw = await callTextParse(TEXT_PARSE_MODELS.fallback, userText); }
  return { answers: safeParseAnswers(raw, questions), education: safeParseEducation(raw) };
}

async function callFileParse(model: string, userText: string, fileDataUrl: string): Promise<string> {
  return postChat({
    model, temperature: 0.2, response_format: { type: "json_object" },
    messages: [
      { role: "system", content: CV_PREFILL_SYSTEM },
      { role: "user", content: [
        { type: "text", text: userText },
        { type: "file", file: { filename: "cv.pdf", file_data: fileDataUrl } },
      ] },
    ],
  });
}

async function parseFromFile(bytes: ArrayBuffer, contentType: string, questions: PrefillQuestion[], name?: string, hints?: CvPrefillHints): Promise<CvParseResult> {
  const fileDataUrl = `data:${contentType};base64,${arrayBufferToBase64(bytes)}`;
  const userText = buildCvPrefillUserPrompt(questions, name, hints);
  let raw: string;
  try { raw = await callFileParse(FILE_PARSE_MODELS.primary, userText, fileDataUrl); }
  catch { raw = await callFileParse(FILE_PARSE_MODELS.fallback, userText, fileDataUrl); }
  return { answers: safeParseAnswers(raw, questions), education: safeParseEducation(raw) };
}
───────────────────────────────────────────────────────────────────────────── */
