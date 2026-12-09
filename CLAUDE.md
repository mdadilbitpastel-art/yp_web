@AGENTS.md

# YP-Web — Project Reference for Claude

> Read this before every task. It replaces re-scanning the codebase.
> Verified against the code on 2026-12-08 (Next.js 16.3.1, 333 TS/TSX files, ~71k lines).
> Tags used below: **[Confirmed bug]**, **[Risk]** (potential issue), **[Rec]** (recommendation), **[Not verified]**.
> The `@AGENTS.md` line above is written by `next dev` — keep it. It means: read `node_modules/next/dist/docs/` before writing Next.js code (Next 16 differs from older versions).

---

## 1. Project Overview

- **What:** web client of "Young Professionals" ("Young Pro"), a career platform: jobs, events (free + paid via Stripe), companies, social feed, career resources, profiles with an AI-written strengths summary, notifications, blocking/reporting.
- **Users:** students / early-career users; anonymous visitors can browse most pages; the same accounts are used by a mobile app (backend `/api/mobile/*`, deep-link files in `public/.well-known/`).
- **What this repo is:** a Next.js front end + thin server layer (BFF = backend-for-frontend). **No database, no business data.** All data and rules live in a separate backend API (`BACKEND_URL`).
- **Not in this repo:** the backend, its DB, the admin system that publishes jobs/events/resources.

## 2. Technology Stack

| Area | Tech (package.json range) | Use |
|---|---|---|
| Framework | `next` ^16 (installed 16.3.1, App Router, Turbopack dev), `react` ^19 | Pages, Server Actions, route handlers, `src/proxy.ts` |
| Language | TypeScript ^5, `strict`, alias `@/*` → `src/*` | |
| Server data in browser | `@tanstack/react-query` ^5 | All queries/mutations, caching |
| Auth (social only) | `next-auth` ^5.0.0-beta.30 | Google, LinkedIn, Apple (`src/auth.ts`) |
| UI | shadcn/ui on Radix (`src/components/ui/*`), some MUI 7, `lucide-react` | |
| Styling | Tailwind v4, CSS Modules (`src/moduleCss/*`), `globals.css`, many inline styles | Dark (default) + light theme |
| Payments | `@stripe/stripe-js`, `@stripe/react-stripe-js` (browser only) | Paid event booking |
| Files | `pdf-parse` (server), `pdfjs-dist`, `jspdf`, `react-easy-crop` | CV text, PDF export, avatar crop |
| Sanitizing | `dompurify` via `src/lib/sanitizeHtml.ts` | Backend HTML |
| Forms | `react-hook-form` + `zod` (ContactUs only), `libphonenumber-js` | |
| Tests / lint | `vitest` ^4, Testing Library, ESLint 9 + `eslint-config-next` | |

**Installed but unused in live code:** `axios`, `ai`, `@ai-sdk/groq`, `@ai-sdk/xai`, `@google/generative-ai`, `react-markdown`, `remark-gfm`, `react-window`, `react-virtualized-auto-sizer`, `@tanstack/react-query-devtools`; `media-chrome` and `@cyntler/react-doc-viewer` only in dead components. `openai` only in legacy routes.

## 3. Application Architecture

```
Browser (client components)
  └─ React Query hook → src/services/<domain>.services.ts
        └─ Server Action src/app/actions/<domain>.ts   (POST to Next server)
              └─ src/lib/api.ts  (gateway: Bearer from httpOnly cookie, timeout/retry, refresh on 401)
                    └─ Backend  ${BACKEND_URL}/api/web/*  (public)   /api/mobile/* (gated)
src/proxy.ts runs first on EVERY request (Next 16 name for middleware).
src/app/api/**/route.ts = special cases (auth cookies, file proxy, payment confirm) — call backend with their own fetch.
Stripe.js talks to Stripe directly from the browser. AI (OpenAI) is called by the BACKEND.
```

- **Pages are client-rendered.** Page files only `await params` and render one client component; no server-side data fetching, no per-page metadata.
- **"Pages public, interactions gated."** Anonymous users browse; gated actions open a login modal (`useAuthGate`).
- **Auth modes on every gateway call:** `none` (never send token), `soft` (send if present; public reads), `strict` (required; returns `code: "UNAUTHENTICATED"` without calling backend).
- **Envelope (all actions):** `{ status: "OK"|"ERROR", code?, message?, data }`. Codes the UI depends on: `UNAUTHENTICATED` (open login gate), `ACCOUNT_INACTIVE` (global logout in `ReactQueryProvider.tsx`).
- The temporary VM→Cloud Run backend switch was **removed**; single `BACKEND_URL`. Re-add guide: `docs/SERVER_SWITCH_REIMPLEMENTATION.md` (old doc: `docs/SERVER_SWITCH_MIGRATION.md`).

## 4. Project Directory Structure

```
src/proxy.ts                 request gate (device id, token refresh, redirects)
src/auth.ts                  NextAuth (social sign-in → backend login → cookies)
src/app/layout.tsx           root HTML, fonts, pre-paint theme + auth-hint scripts, <Providers>
src/app/providers/           Providers.tsx, ReactQueryProvider.tsx (global query defaults)
src/app/(pages)/             main site (route group, no URL segment); layout.tsx shows Header
  _disabled/                 messages, connections — built, hidden (also DISABLED_PATHS in proxy.ts)
src/app/auth/                login/sign-up, verify (OTP), forgot/reset password
src/app/api/                 route handlers (auth/*, cv-extract, resource-file, event/confirm-payment, …)
src/app/actions/             Server Actions, one file per domain (15)
src/app/hooks/               React Query hooks + gates (useAuthGate, useApplyGate, useUserProfile…)
src/services/                browser wrappers over actions; throw UnauthenticatedError
src/lib/                     api.ts, endpoints.ts, authCookies.ts, callbackUrl.ts, publicRoutes.ts,
                             tokenManager.ts, requireAuth.ts, clientMeta.ts, sanitizeHtml.ts, openaiServer.ts
src/components/<feature>/    UI; shared: commonUI/, ui/ (shadcn)
src/data/*.json              static lists (schools 617 KB, courses, locations, career status)
docs/                        server-switch docs
```

Junk: `src/components/jobs/` contains a stray full project copy (package.json, next.config.ts, src/auth.ts, `.env.production` with populated secrets). Only `JobListing.tsx`, `JobDetails.tsx`, `JobCoverImage.tsx` are real. `src/components/commonUI/Footer.tsx` is empty. `.a5c/` = tooling logs.

## 5. Frontend Architecture

- **Routes:** `/home` (feed), `/jobs`, `/jobs/[id]`, `/events`, `/events/[id]`, `/booking/[id]`, `/booking/confirmation`, `/company`, `/company/[id]`, `/resources`, `/resources/[id]`, `/profile/[username]` (param ignored — always own profile; link as `/profile/<userId>`; `/profile` alone does NOT exist), `/user/[userId]`, `/onboarding`, `/notifications`, `/blocked-users`, `/contact-us`, `/help-and-support`, `/auth/*`, `/privacy-policy`, `/terms-of-use`. `/` → `/home`.
- **Big components:** `home/FeedPostComponent.tsx` (3,251 lines), `profile/AISummery/SummeryGenerationModal.tsx` (2,569), `jobs/JobListing.tsx` (2,572), `home/FeedGallery.tsx` (2,164), `(pages)/onboarding/page.tsx` (2,146), `events/EventPaymentSection.tsx` (1,685), `commonUI/Header.tsx` (1,420).
- **State:** React Query only (staleTime 60 s, gcTime 5 min, no refetch on focus, retry 1). Context: `ThemeContext`, `AuthContext`. No Redux/Zustand. Browser storage: drafts (onboarding `yp:onboarding:draft`, AI summary, contact form), list scroll/tab (`useListingState`, `useListingPreserve`).
- **Theme:** `theme_settings` cookie (0 dark, 1 light, 2 system) read pre-paint in `layout.tsx`; components mostly branch on `isLight` (57 files) — style both themes.
- **Nav:** `Header.tsx` (Home, Company, Notifications [logged in], Jobs, Events, Resources; search → `/jobs?q=`), `ProfileDropDown.tsx`. Only the notifications badge renders; no polling.
- **No error boundaries:** no `error.tsx`, `global-error.tsx`, `not-found.tsx`, `loading.tsx` anywhere.

## 6. Backend Architecture (server layer in this repo)

| Backend concept | Here |
|---|---|
| Middleware | `src/proxy.ts` |
| Controllers | `src/app/actions/*.ts` (main surface), `src/app/api/**/route.ts` (special cases) |
| HTTP client | `src/lib/api.ts` (+ `src/lib/endpoints.ts` = every backend path) |
| Models | none (raw backend JSON; few types in `src/types/`) |
| Auth guard | `auth:"strict"`; `requireAuth()` (`src/lib/requireAuth.ts`) in route handlers |

- **Route handlers:** `auth/{login,signup_web,verify,refresh,logout,me,get-user,has-session,set-user-cookie,session/heartbeat,[...nextauth]}`; `create-profile`, `profile-complete`, `checkphonenumberAvailability`, `contact-us-api`, `cv-extract`, `resource-file`, `event/confirm-payment`, `ip-country`, `ai/chat`, `ai/chat/stream`. **No callers:** `auth/signup`, `auth/social-login`, `ip-country`, `ai/chat*` (legacy).
- **Gateway (`src/lib/api.ts`):** server-only; 15 s timeout; retry 1 on network error/5xx (**all methods**); on 401 → `refreshInline` + retry once; detects inactive accounts and clears cookies; never logs tokens.
- **Business logic living here:** login auto-accepts terms v1.0 (`api/auth/login/route.ts`, `src/auth.ts`); suspended user → 403; social LOGIN never creates accounts (`src/lib/socialAuthIntent.ts`); onboarding one-tab guard (`src/lib/onboardingTabGuard.ts`); apply gate needs AI summary (`src/app/hooks/useApplyGate.tsx`); long AI calls `timeoutMs:120000, retries:0` (`src/app/actions/aiSummary.ts`).

## 7. Database Architecture

- **No database, ORM, schema or migrations in this repo.** Backend DB technology/schema: **Not verified** (not visible).
- Entities as seen through `src/lib/endpoints.ts`: User/Profile, Job (→ Company; saved/applied by User), Company (followed by User), Event (→ Company) + Booking (User × Event, payment), Feed post + Comment + Reaction + Repost, Resource (+ category), Notification, Block/Report, Connection/Message (hidden).
- Writes go to `/api/mobile/*` with the user token (contact-us is the exception, `/api/web/user/contact-us`). Delete-comment reuses `update-comment` with a flag (TODO in `src/app/actions/feed.ts:154`).
- The backend DB is shared with the mobile app → every write from web is real shared data.

## 8. API Integration and Data Flow

1. Add path to `EP` in `src/lib/endpoints.ts` (`/api/web/*` public, `/api/mobile/*` gated).
2. Server Action in `src/app/actions/<domain>.ts`: `api.post<T>(EP.x, payload, { auth: "soft"|"strict" })`.
3. Service in `src/services/<domain>.services.ts`: unwrap envelope; throw `UnauthenticatedError` (`src/lib/authError.ts`) on `UNAUTHENTICATED`, Error otherwise.
4. React Query hook in component/`src/app/hooks/`; invalidate affected keys after writes.

- Many actions return `api.post<any>` with the raw backend body; services probe `data`, `data.data`, `data.data.result`. Read the service before trusting shapes.
- Lists: `page` + `limit` with `useInfiniteQuery`; multi-filters as comma-separated strings.
- **Paid booking:** `checkSeatAvailabilityAction` → `createBookingAction` (backend creates PaymentIntent, returns `client_secret`) → Stripe `PaymentElement` + `confirmPayment` in browser → `POST /api/event/confirm-payment` (errors ignored; backend webhook fallback **[Not verified]**) → on failure/dismiss `cancelBookingAction`. Only the publishable key is in this repo.
- **AI summary:** questions (`/api/mobile/questions`) → optional CV prefill (`/api/cv-extract` → backend `/api/mobile/cv-prefill`) → backend `/api/mobile/generate-summary` → `/api/mobile/add-summary`. 30-day cooldown enforced by backend (429).

## 9. Authentication and Authorization

- **Password login:** `POST /api/auth/login` → backend `/api/mobile/auth/login` → sets cookies; 2FA → `otp_pending` → `/auth/verify` → `/api/auth/verify`.
- **Social:** NextAuth (`src/auth.ts`) `signIn` callback → backend login (or signup + login) → same cookies.
- **Cookies** (set/clear ONLY via `src/lib/authCookies.ts`): `access`, `refresh` (httpOnly; session-only until onboarding done), `yp_session_id` (httpOnly), `otp_pending` (httpOnly, 10 min), `profile_completed`, `yp_device_id`, `login_type`, `theme_settings`, `yp_auth_hint`.
- **Refresh happens in 3 places:** `src/proxy.ts` (calls own `/api/auth/refresh` via `NEXT_PUBLIC_APP_URL`), `src/lib/api.ts` (`refreshInline` on 401), `src/lib/tokenManager.ts` (browser `ensureValidToken`).
- **Authorization here = logged in or not.** Account-only pages: `/notifications`, `/blocked-users` (+ disabled `/messages`, `/connections`). Lists must match: `ACCOUNT_ONLY_PATHS` (`src/proxy.ts`) = `ACCOUNT_ONLY_ROUTES` (`src/lib/publicRoutes.ts`). Real permissions are enforced by the backend.
- Redirect targets: `isSafeCallbackUrl()` (`src/lib/callbackUrl.ts`) — see issue C1.

## 10. Important Modules and Dependencies

```
components → app/hooks → services → app/actions → lib/api → lib/endpoints
app/api/*  → lib/authCookies, lib/clientMeta, lib/requireAuth
proxy.ts   → lib/authCookies, lib/clientMeta, lib/callbackUrl
```
Shared, high blast radius: `src/lib/api.ts`, `src/lib/authCookies.ts`, `src/proxy.ts`, `src/app/providers/*`, `src/app/(pages)/layout.tsx`, `commonUI/Header.tsx`, `commonUI/JobCard.tsx` (jobs + company pages), `moderation/ReportDialog.tsx` (feed, gallery, profiles, chat), `commonUI/ConfirmModal.tsx`, `app/hooks/useUserProfile.ts` (`["user-profile"]` read by Providers, Header, profile, gates), `app/hooks/useAuthGate.tsx`.
Cross-feature: jobs + events reused in company pages; apply gate depends on profile AI summary; blocking invalidates feeds/comments/profile/connections caches.

## 11. Environment Configuration (names only)

Read by code: `BACKEND_URL` (server), `NODE_ENV`, `OPENAI_API_KEY` (legacy AI routes only), `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_STORAGE_URL` (prefix for relative event/resource images), `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, `NEXT_PUBLIC_APP_VERSION`, `NEXT_PUBLIC_OPENAI_API_KEY` (fallback — must NOT be set). NextAuth reads `AUTH_SECRET`, `NEXTAUTH_URL`, `AUTH_GOOGLE_ID/SECRET`, `AUTH_LINKEDIN_ID/SECRET`, `AUTH_APPLE_ID/SECRET`.

Files: `.env.example` (names), `.env.local`, `.env.production` (root; populated), `src/components/jobs/.env.production` (stray; populated). `.gitignore` excludes `.env*` (except `.env.example`), `node_modules`, `.a5c/` — but NOT `.next/`.
`.env.example` drift: missing `NEXT_PUBLIC_STORAGE_URL`, `OPENAI_API_KEY`; lists unused `NEXT_PUBLIC_GEMINI_API_KEY`, `NEXT_PUBLIC_GROQ_API_KEY`, `NEXT_PUBLIC_OPENAI_API_KEY`, and `BASIC_AUTH_*` (refers to a `src/middleware.ts` that does not exist).
Never print or copy values from env files.

## 12. Development and Production Commands

```
npm install            # node_modules here was installed on WINDOWS (win32 native bindings)
npm run dev            # next dev → http://localhost:3000
npm run build          # next build
npm start              # next start
npm run lint           # eslint (≈4 min on /mnt/e; currently 740 problems, mostly no-explicit-any)
npx tsc --noEmit       # type check (>5 min on /mnt/e under WSL — timed out)
npm test               # vitest run
npm run test:watch
```
- Run commands from the same OS that installed `node_modules`. Under WSL, vitest fails (`Cannot find module './rolldown-binding.wasi.cjs'`) because only win32 bindings are installed. Switching OS = delete `node_modules` + `npm install`.
- WSL on `/mnt/e` is very slow; a Linux-side copy or native Windows is faster.
- **Run git from Windows.** The commit was made with CRLF line endings; WSL git shows every file as modified (line endings only — `git diff --ignore-cr-at-eol` is empty) and `git status` takes >2 min.

## 13. Build and Deployment Process

- `next.config.ts`: `serverExternalPackages: ["canvas","pdf-parse"]`; `experimental.serverActions.bodySizeLimit: "8mb"` (CV upload); `images.remotePatterns`: `youngprofessionals.global`, `admin.youngprofessionals.global`, `storage.googleapis.com`; `Content-Type: application/json` header for `/.well-known/apple-app-site-association`.
- Deployment target, CI, staging/prod setup: **Not verified** (no vercel.json, Dockerfile or CI config).
- **Git:** repo initialised 2026-12-08 — branch `main`, one commit ("1st commit"), remote `origin` on GitHub (`yp_web`). No `.env*` files are tracked (only `.env.example`). **[Risk]** `.gitignore` does not ignore `.next/` — ~1,970 build files are committed (and the stray `src/components/jobs/` copy is tracked); **[Rec]** add `.next/`, `*.tsbuildinfo`, `next-env.d.ts` to `.gitignore` and untrack `.next` (needs approval).

## 14. Testing Strategy

- Only 5 unit test files: `src/lib/{clientMeta,onboardingDraft,sanitizeHtml,userSession}.test.ts`, `src/helpers/groupComments.test.ts`. No vitest config (defaults). No component, route, or e2e tests.
- Critical flows with **zero automated coverage:** auth/refresh, proxy redirects, payment/booking, onboarding, apply gate, file proxies.
- Therefore manual verification is mandatory: logged out / logged in / not onboarded / expired access cookie; both themes; mobile + desktop; core-flow regression (feed, jobs, events, company, resources, profile save, notifications, login/logout, Back restores list state).
- Last run (2026-12-08): eslint 740 problems (376 errors); tsc timed out; vitest could not start under WSL (see §12).

## 15. Confirmed Issues and Potential Risks

Format: file — issue — why it matters — affected functionality — precaution.

**Confirmed bugs**
- **C1** `src/lib/callbackUrl.ts:24` (used `src/proxy.ts:286`, Login/SignUp/Verify/social buttons) — only rejects `//`; `/\evil.com` passes and browsers resolve it to `https://evil.com` — open redirect / phishing — post-login redirects — reject `\` and control chars, or compare `new URL(v, origin).origin`.
- **C2** `src/lib/api.ts:111-125` — retry (1) applies to POST too, after 5xx or 15 s timeout — backend may have committed → duplicate booking (`actions/events.ts` createBooking), application (`actions/jobs.ts` apply), comment — booking, apply, feed — retry only GET/idempotent calls or add idempotency keys; set `retries:0` on writes.
- **C3** `src/app/api/profile-complete/route.ts` — GET, no auth/backend check, sets `profile_completed=true` and persistent cookies; if `NEXT_PUBLIC_APP_URL` unset the redirect target is `undefined/home` — onboarding bypass, side-effect GET — onboarding — POST + `requireAuth` + backend verification.
- **C4** Error leakage: `err.message` / `String(error)` returned by `api/auth/login`, `auth/signup`, `auth/social-login`, `auth/refresh`, `contact-us-api`, `event/confirm-payment` — internals exposed; upstream HTML shows as "Unexpected token <" 500 — auth, contact, payment — generic messages, server-side logging.
- **C5** `src/app/hooks/useApplyGate.tsx:77` — when the profile id is not loaded yet, "Generate summary" goes to `/profile?openSummary=1`, which does not exist (404) — apply/view gate — fall back to waiting for the profile or to `/home`.

**Potential risks**
- **R1** Token refresh races (3 places, no shared in-flight refresh); proxy sets refreshed cookies only on the response, so the same request's render still sees the old token and `refreshInline` refreshes again. If the backend rotates/reuses-detects refresh tokens **[Not verified]**, random logouts — all authenticated pages.
- **R2** `src/app/api/ai/chat*` — logged-in users can send arbitrary messages to gpt-4o, no rate limit; cooldown is client-only (`useSummaryCooldown.ts` also hardcodes bypass emails); size check uses Content-Length only — OpenAI cost abuse. Routes have no live callers → remove or lock down.
- **R3** `src/app/api/resource-file/route.ts` — serves upstream content type inline from app origin (no `nosniff`/CSP sandbox) → stored XSS if users can upload HTML/SVG to the bucket **[Not verified]**.
- **R4** `resource-file` / `cv-extract` — host allow-list OK but `fetch` follows redirects; `cv-extract` unauthenticated, no byte cap, runs `pdf-parse` → SSRF via redirect, CPU/memory DoS.
- **R5** `src/proxy.ts:211` sends user cookies to `NEXT_PUBLIC_APP_URL`; a misconfigured value sends the refresh token to another host; extra self-HTTP hop per expired token.
- **R6** `event/confirm-payment` — no timeout, no 401 refresh, failures ignored client-side; if the webhook fails, booking stays pending. `BookingConfirmation.tsx:120` polls every 3 s with no cap.
- **R7** No error boundaries — any unguarded `data.x.y` crashes the whole page; backend shapes vary (`any` everywhere).
- **R8** `contact-us-api` — unauthenticated multipart, no size/rate limit.
- **R9** Server Actions used for reads — Next runs them one at a time per client → slow pages with several queries.
- **R10** `src/lib/openaiServer.ts:20` falls back to `NEXT_PUBLIC_OPENAI_API_KEY` (a name populated in `src/components/jobs/.env.production`) → key could be bundled to browsers.
- **R11** Secrets in stray `src/components/jobs/.env.production`; root `.env.production` populated — rotate if ever shared.
- **R12** `npm audit --omit=dev` (2026-12-08): 17 issues — 1 critical (`next` 16.3.1), 6 high (`dompurify`, `sharp`, `follow-redirects`, `source-map-js`, `zod`, `axios`[unused]), 4 moderate, 6 low.
- **R13** Duplicate/conflicting logic: refresh ×3; `useBooking.ts` duplicates booking/Stripe logic (dead); two private-route lists that must match by hand.
- **R14** `ResourceVideoEmbed.tsx:64` 100 ms interval never cleared if YouTube API blocked. `/api/auth/set-user-cookie` unauthenticated (spoofable display data). Login auto-accepts terms (legal/product decision).
- **R15** Hardcoded config: developer emails in `useSummaryCooldown.ts`; backend paths fine (in `endpoints.ts`); terms version `"1.0"` hardcoded in login/social flows.

## 16. Critical Areas That Must Not Be Changed Carelessly

`src/proxy.ts` (raw `set-cookie` append is deliberate) · `src/lib/api.ts` · `src/lib/authCookies.ts` · `src/lib/tokenManager.ts` · `src/app/api/auth/**` · `src/auth.ts` · `src/lib/callbackUrl.ts` · `src/app/providers/*` + `src/app/layout.tsx` (every page) · `events/EventPaymentSection.tsx` + `api/event/confirm-payment` (money) · `api/resource-file`, `api/cv-extract` (SSRF allow-lists) · `src/lib/sanitizeHtml.ts` · `src/app/(pages)/onboarding/*` + `src/lib/onboarding*.ts` · `next.config.ts` · `public/.well-known/*` (mobile deep links) · `src/app/(pages)/_disabled/*` (planned release, not dead).

## 17. Safe Development Workflow

1. Read this file; read only the files for the task (+ direct dependencies).
2. Trace the feature: page → component → hook/query key → service → action (auth mode) → `EP` path → proxy rules.
3. `grep -rn` every shared component/hook/key/action you will touch.
4. Write a short plan: files, changes, risks, side effects, tests. **Wait for approval.**
5. Implement the smallest safe change following §8.
6. Verify (§18 D), report actual results and what could not be tested.

## 18. Mandatory Rules for Bug Fixes and New Features

**A. Understand before implementing** — understand requirement → inspect relevant files → understand current implementation → identify dependencies/affected modules → identify side effects/risks → propose plan → **wait for approval before modifying files.** Never start coding immediately when existing functionality could be affected.

**B. Protect existing functionality** — no unnecessary rewrites; smallest safe change; preserve APIs/contracts (backend is shared with the mobile app) unless approved; don't break backend data contracts; check shared components and all dependents first; no new dependencies without need; don't touch unrelated files; no breaking changes without approval. Keep the right auth mode (`soft` public read / `strict` write+account / `none`). No secrets in `NEXT_PUBLIC_*`. Set cookies only via `authCookies.ts`. Sanitize backend HTML. Disable submit while pending; no retries on writes.

**C. Safe debugging** — get the exact error; find root cause before proposing a fix; trace through dependencies; no temporary workarounds unless approved; consider impact on other modules.

**D. Testing and verification (after approval)** — run relevant tests (`npm test`), `npm run lint`, `npx tsc --noEmit`, `npm run build` where appropriate (mind §12 OS/speed caveats); verify related features manually (§14); review the full diff; report real results; state what could not be tested. Never claim success without verification.

**E. Git and project safety** — run `git status` before starting (from Windows, see §12; under WSL use `git diff --ignore-cr-at-eol`) and review the full `git diff` after. Never overwrite uncommitted/unknown work. No commits, pushes, merges or deploys without explicit approval. No destructive commands without understanding + approval. Never modify production databases/config. `.env.local` points at a real backend shared with the mobile app — don't run destructive flows against production.

## 19. Token Optimization Guidelines

- Reuse this file; don't re-scan the project or repeat completed analysis.
- Read only relevant files and necessary dependencies; skip `node_modules`, `.next`, lock files, `src/data/*.json`, assets, `src/components/jobs/` scaffolding copy.
- Expand investigation only when the task needs it; concise, point-wise answers.
- Use subagents only for genuinely parallel investigation.
- Never trade away understanding or safety to save tokens.
- Long-form human docs may exist elsewhere (earlier `CODEBASE_GUIDE.txt` / `DEVELOPER_GUIDELINES.txt` were written for the previous `YP-WEB` copy — **not present in this folder**).

## 20. Pending Investigation and Technical Debt

- **Not verified:** backend DB/schema/permissions; refresh-token rotation/reuse detection; Stripe webhook existence; whether users can upload HTML/SVG to `yp-storage`; deployment target/CI; who links `/help-and-support` (likely mobile app); type-check status (tsc timed out).
- **Debt:** no error boundaries; 740 lint problems (`any`); giant components; Server Actions for reads; dead code (`app/hooks/useBooking.ts`, `app/actions/terms.ts`, `fetchMyReports*`, Resource{CoverBanner,VideoPlayer,DocumentViewer,AudioPlayer,Body}, `api/ai/chat*`, `api/auth/{signup,social-login}`, `api/ip-country`); unused packages (§2); stray project copy in `src/components/jobs/` (+ `tsconfig` `**/*.ts` includes it); empty `Footer.tsx`; stale comments referencing `src/lib/axios.ts`, `src/middleware.ts`, `REQUIREMENTS.md`; `.env.example` drift; npm audit findings; badge hooks for hidden messages/connections still call the backend; TODOs at `src/app/actions/feed.ts:154`, `src/services/feeds.services.ts:97`, `src/components/connections/ConnectionList.tsx:938`.
