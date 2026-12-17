# Server Switch — Re-implementation Guide (how to add it back)

> The temporary **VM → Cloud Run** runtime server-switch was **removed** (reverted to a single
> hardcoded `BACKEND_URL`). This document is the complete, self-contained guide to **re-add it**
> in one pass. Everything needed — full source of the deleted files and the exact per-file edits —
> is embedded below. Nothing else in the app needs to change.
>
> **One-prompt rebuild:** "Read `docs/SERVER_SWITCH_REIMPLEMENTATION.md` and re-implement the server
> switch exactly as described."

---

## 1. What it does (concept)

Instead of one hardcoded `BACKEND_URL`, every server-side backend call asks a resolver which of two
backends to use, decided at runtime by a public switch endpoint on the OLD server.

- **Model A:** always ask `SERVER_1` (old) first → `GET {SERVER_1}/api/web/server-switch` (3s timeout).
  - `data.server === true` → stay on the asked server
  - `data.server === false` → switch to the OTHER server
  - `"server 1"`/`"1"` → SERVER_1, `"server 2"`/`"2"` → SERVER_2
  - missing / error → "no answer" → fall back to SERVER_2, then last-known-good, then SERVER_1
- Choice **cached 60s** in server memory; concurrent misses collapsed into one resolution.
- A numeric **`server` code** (`0` = SERVER_1, `1` = SERVER_2) is sent in the request **body** of the
  session endpoints so the backend knows which server the web is on (`missing = 0`).
- Everything is server-only; nothing leaks to the browser.

---

## 2. Env vars (server-only — never `NEXT_PUBLIC_*`)

Add to `.env.local` and the production/hosting env. Keep `BACKEND_URL` as the safety fallback.

```
SERVER_1=https://admin.youngprofessionals.global
SERVER_2=https://yp-backend-776364212876.us-central1.run.app
```

`BACKEND_URL` stays as-is (`https://admin.youngprofessionals.global`); `SERVER_1` falls back to it
if unset.

---

## 3. Files to CREATE (3) — full source embedded

### 3.1 `src/lib/backendUrl.ts`

```ts
import "server-only";

// TEMP: backend migration (VM -> Cloud Run) — remove after cutover
//
// Runtime backend base-URL resolver. During the temporary VM -> Cloud Run
// migration the app asks a public switch endpoint which backend to use, instead
// of reading one hardcoded BACKEND_URL.
//
// Model A — ALWAYS ask SERVER_1 (old) first; only fall back to SERVER_2 (new)
// when SERVER_1 does not answer. The flag SERVER_1 returns decides which base
// URL every backend call uses:
//   data.server === true             -> use the server we asked  (stay)
//   data.server === false            -> use the OTHER server      (switch)
//   data.server === "server 1" / "1" -> use SERVER_1 (old)   [legacy string form]
//   data.server === "server 2" / "2" -> use SERVER_2 (new)   [legacy string form]
//   missing / unrecognised / error   -> treated as "no answer"

const SWITCH_PATH = "/api/web/server-switch";
const SWITCH_TIMEOUT_MS = 3000;
const SWITCH_TTL_MS = 60_000;

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

const SERVER_1 = stripTrailingSlash(
  process.env.SERVER_1 || process.env.BACKEND_URL || "",
);
const SERVER_2 = stripTrailingSlash(process.env.SERVER_2 || "");

type Resolved = { url: string; expiresAt: number };

let cached: Resolved | null = null;
let lastKnownGood: string | null = null;
let inFlight: Promise<string> | null = null;

function interpretServerValue(value: unknown, askedUrl: string): string | null {
  const otherUrl = askedUrl === SERVER_1 ? SERVER_2 : SERVER_1;
  if (value === true) return askedUrl;
  if (value === false) return otherUrl || askedUrl;
  if (typeof value === "string") {
    if (/2/.test(value)) return SERVER_2 || askedUrl;
    if (/1/.test(value)) return SERVER_1 || askedUrl;
  }
  return null;
}

async function askServer(baseUrl: string): Promise<string | null> {
  if (!baseUrl) return null;
  try {
    const res = await fetch(`${baseUrl}${SWITCH_PATH}`, {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(SWITCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const body = (await res.json().catch(() => null)) as
      | { data?: { server?: unknown } }
      | null;
    if (!body || typeof body !== "object") return null;
    return interpretServerValue(body.data?.server, baseUrl);
  } catch {
    return null;
  }
}

async function resolve(): Promise<string> {
  let chosen = await askServer(SERVER_1);
  if (!chosen) chosen = await askServer(SERVER_2);
  if (!chosen) chosen = lastKnownGood || SERVER_1;
  lastKnownGood = chosen;
  cached = { url: chosen, expiresAt: Date.now() + SWITCH_TTL_MS };
  return chosen;
}

export async function getBackendUrl(): Promise<string> {
  if (cached && cached.expiresAt > Date.now()) return cached.url;
  if (!inFlight) {
    inFlight = resolve().finally(() => {
      inFlight = null;
    });
  }
  return inFlight;
}

// 0 = SERVER_1 (old), 1 = SERVER_2 (new). Reads the same cached choice.
export async function getBackendServerCode(): Promise<0 | 1> {
  const url = await getBackendUrl();
  return SERVER_2 && url === SERVER_2 ? 1 : 0;
}
```

### 3.2 `src/app/api/server-info/route.ts`

```ts
// src/app/api/server-info/route.ts — read-only probe for the browser: which
// backend did the switch resolve to? Returns ONLY the numeric code (0/1).

import { NextResponse } from "next/server";
import { getBackendServerCode } from "@/lib/backendUrl";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const server = await getBackendServerCode();
    return NextResponse.json({ status: "OK", data: { server } });
  } catch {
    return NextResponse.json({ status: "OK", data: { server: 0 } });
  }
}
```

### 3.3 `src/components/commonUI/ServerSwitchToast.tsx`

```tsx
"use client";

// Shows ONE toast per browser launch telling the user which backend the switch
// resolved to. Reuses the existing react-toastify ToastContainer. Renders null.

import { useEffect } from "react";
import { toast } from "react-toastify";

const ONCE_KEY = "yp_server_switch_toast_shown";

export default function ServerSwitchToast() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (sessionStorage.getItem(ONCE_KEY)) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/server-info", { cache: "no-store" });
        if (!res.ok) return;
        const body = await res.json().catch(() => null);
        const server = body?.data?.server;
        if (cancelled || (server !== 0 && server !== 1)) return;
        sessionStorage.setItem(ONCE_KEY, "1");
        const label = server === 1 ? "Server 2 connected" : "Server 1 connected";
        toast.success(label);
      } catch {
        /* silent */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return null;
}
```

Then mount it once in `src/app/layout.tsx` (next to the existing `<ToastContainer>`):
```tsx
import ServerSwitchToast from '@/components/commonUI/ServerSwitchToast'
// ... inside <body>, near <ToastContainer>:
<ServerSwitchToast />
```

---

## 4. Files to EDIT (15) — the exact pattern

In every file below: (a) **add the import**, (b) **comment out** the module-scope
`const BACKEND = process.env.BACKEND_URL` line, (c) **resolve at request time** with
`const BACKEND = await getBackendUrl()` inside the handler. In the 7 **session endpoints**, also
**add `server: await getBackendServerCode()`** to the request body.

Import to add (plain URL-only files): `import { getBackendUrl } from "@/lib/backendUrl";`
Import for files that send the server code: `import { getBackendUrl, getBackendServerCode } from "@/lib/backendUrl";`

| # | File | var name | sends `server`? |
|---|---|---|---|
| 1 | `src/lib/api.ts` | `BASE` (two call sites: `call()` + `refreshInline()`) | no |
| 2 | `src/auth.ts` | `BACKEND` + `serverCode` (signIn callback) | yes — login, signup, login-after-signup bodies |
| 3 | `src/app/api/auth/login/route.ts` | `BACKEND` | yes (`payload.server`) |
| 4 | `src/app/api/auth/logout/route.ts` | `BACKEND` | no |
| 5 | `src/app/api/auth/me/route.ts` | `BACKEND` (in `callBackendMe`) | no |
| 6 | `src/app/api/auth/refresh/route.ts` | `BACKEND` | no |
| 7 | `src/app/api/auth/session/heartbeat/route.ts` | `BACKEND` (guest + user branch) | yes (body of both branches) |
| 8 | `src/app/api/auth/signup/route.ts` | `BACKEND` | yes (`server:` in body) |
| 9 | `src/app/api/auth/signup_web/route.ts` | `BACKEND` | yes (`payload.server = ...`) |
| 10 | `src/app/api/auth/social-login/route.ts` | `BACKEND` | yes (`{ ...body, server }`) |
| 11 | `src/app/api/auth/verify/route.ts` | `BACKEND` | yes (`{ ...body, server }`) |
| 12 | `src/app/api/checkphonenumberAvailability/route.ts` | `BACKEND` | no |
| 13 | `src/app/api/contact-us-api/route.ts` | `BACKEND_URL` | no |
| 14 | `src/app/api/create-profile/route.ts` | `BACKEND` | no |
| 15 | `src/app/api/event/confirm-payment/route.ts` | `BACKEND` | no |

The backend endpoints that expect the `server` field: `/api/mobile/auth/login`, `/signup`,
`/verify-otp`, `/social-login` (and `signup_web`), and `/api/web/session/heartbeat` (+ guest-heartbeat).

---

## 5. NOT touched
- `src/proxy.ts` (middleware) — calls the internal `/api/auth/refresh` route, not the backend directly.
- The guest-heartbeat feature itself (only its URL resolution + `server` field are switch-related).

## 6. Test
- `curl -s {SERVER_1}/api/web/server-switch` and `{SERVER_2}/...` → `{ data: { server: ... } }`.
- Flip the OLD server's flag → within ~60s the app moves to the chosen backend.
- Admin → Server Usage shows the right server; the toast says "Server 1/2 connected".
