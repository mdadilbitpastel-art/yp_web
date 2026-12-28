# YP-Web — Project Architecture

> Verified against the code on **2026-12-10** (§9 password login + tests section §14 re-checked 2026-12-21; §9 /auth/verify proxy rule 2026-12-23; §10.6 onboarding gate + §5 offline handling 2026-12-23) (branch `main`, HEAD `88f9a94`; Next.js 16.3.1; 330 TS/TSX files, ~70.5k lines excluding the stray copy in `src/components/jobs/`).
> Tags: **[Not verified]** = could not be confirmed from this repo. Rules and workflow live in `CLAUDE.md`; status and bugs live in `PROJECT_PROGRESS.md`.

---

## 1. Overview & Purpose

- Web client of **"Young Professionals" ("Young Pro")** — a career platform for students / early-career users: jobs, events (free + paid via Stripe), companies, social feed, career resources, profiles with an AI-written strengths summary, notifications, blocking / reporting.
- Anonymous visitors can browse most pages ("pages public, interactions gated"). The same accounts are used by a mobile app (backend `/api/mobile/*`, deep-link files in `public/.well-known/`).
- This repo = Next.js front end + thin server layer (BFF, backend-for-frontend). **No database, no business data.** All data and rules live in a separate backend API (`BACKEND_URL`).
- Not in this repo: the backend, its database, the admin system that publishes jobs / events / resources.

## 2. Technology Stack

| Area | Package (range → installed) | Use |
|---|---|---|
| Framework | `next` ^16.0.10 → **16.3.1** (App Router, Turbopack dev); `react`/`react-dom` ^19.2.3 → 19.2.3 | Pages, Server Actions, route handlers, `src/proxy.ts` |
| Language | TypeScript → 5.9.3, `strict`, alias `@/*` → `src/*` | |
| Server state | `@tanstack/react-query` ^5.90.14 | All queries / mutations, caching |
| Auth (social) | `next-auth` ^5.0.0-beta.30 → 5.0.0-beta.32 | Google, LinkedIn, Apple (`src/auth.ts`) |
| UI | shadcn/ui on Radix (`src/components/ui/*`), `@mui/material` 7.3.7, `lucide-react` 0.555.0, `react-icons` | |
| Styling | Tailwind 4.1.17 (`@tailwindcss/postcss`), CSS Modules (`src/moduleCss/*`), `src/app/globals.css` (~3.3k lines), many inline styles | Dark (default) + light |
| Toasts | `react-toastify` 11.0.5 (`ToastContainer` in `src/app/layout.tsx`, its CSS is injected by JS) | |
| Payments | `@stripe/stripe-js`, `@stripe/react-stripe-js` (browser only) | Paid event booking |
| Files | `pdf-parse` (server), `pdfjs-dist`, `jspdf`, `react-easy-crop` | CV text, PDF export, avatar crop |
| Sanitizing | `dompurify` via `src/lib/sanitizeHtml.ts` | Backend HTML |
| Forms | `react-hook-form` + `zod` (ContactUs), `libphonenumber-js`, `react-phone-number-input`, `react-day-picker` | |
| Tests / lint | `vitest` 4.1.4, Testing Library, ESLint 9 + `eslint-config-next` 16.0.6 | |

**Installed but unused in live code:** `axios`, `ai`, `@ai-sdk/groq`, `@ai-sdk/xai`, `@google/generative-ai`, `react-markdown`, `remark-gfm`, `react-window`, `react-virtualized-auto-sizer`, `@tanstack/react-query-devtools`; `media-chrome`, `@cyntler/react-doc-viewer` only in dead components; `openai` only in legacy routes. Dev: `@a5c-ai/babysitter-sdk` (tooling).

## 3. High-Level Architecture

```
Browser (client components)
  └─ React Query hook → src/services/<domain>.services.ts
        └─ Server Action src/app/actions/<domain>.ts   (POST to the Next server)
              └─ src/lib/api.ts  (gateway: Bearer from httpOnly cookie, timeout/retry, refresh on 401)
                    └─ Backend  ${BACKEND_URL}/api/web/*  (public)   /api/mobile/* (gated)
src/proxy.ts runs first on EVERY request (Next 16 name for middleware).
src/app/api/**/route.ts = special cases (auth cookies, file proxy, payment confirm) — own fetch to backend.
Stripe.js talks to Stripe directly from the browser. AI (OpenAI) is called by the BACKEND.
```

- **Pages are client-rendered.** Page files only `await params` and render one client component; no server-side data fetching, no per-page metadata.
- **Auth modes on every gateway call:** `none` (never send token), `soft` (send if present; public reads), `strict` (required; returns `code: "UNAUTHENTICATED"` without calling the backend).
- **Envelope (all actions):** `{ status: "OK"|"ERROR", code?, message?, data }`. Codes the UI depends on: `UNAUTHENTICATED` (open login gate), `ACCOUNT_INACTIVE` (account deleted/suspended on backend → session teardown, see §9).
- Some services in `src/services/` are themselves `"use server"` modules (e.g. `auth.services.ts`).
- The temporary VM→Cloud Run backend switch was **removed**; single `BACKEND_URL`. Re-add guide: `docs/SERVER_SWITCH_REIMPLEMENTATION.md` (older: `docs/SERVER_SWITCH_MIGRATION.md`).

## 4. Folder & File Structure

```
.gitignore, .env.example (names only), .env.local, .env.production (populated — never read/print)
AGENTS.md, CLAUDE.md, PROJECT_ARCHITECTURE.md, PROJECT_PROGRESS.md
next.config.ts, tsconfig.json, eslint.config.mjs, postcss.config.mjs, components.json (shadcn)
docs/                         SERVER_SWITCH_MIGRATION.md, SERVER_SWITCH_REIMPLEMENTATION.md
public/                       images, profile icons, .well-known/ (apple-app-site-association, assetlinks.json)
src/proxy.ts                  request gate (device id, token refresh, redirects, disabled paths)
src/auth.ts                   NextAuth (social sign-in → backend login → cookies)
src/app/layout.tsx            root HTML, fonts, pre-paint theme + auth-hint scripts, <Providers>, <ToastContainer>
src/app/globals.css           global styles (Tailwind layers + large custom section)
src/app/providers/            Providers.tsx, ReactQueryProvider.tsx (global query defaults, ACCOUNT_INACTIVE logout)
src/app/(pages)/              main site (route group); layout.tsx renders Header
  _disabled/                  messages, connections — built but hidden (also DISABLED_PATHS in proxy.ts)
src/app/auth/                 page (login/sign-up toggle), verify (OTP), forgot-password, reset-password
src/app/api/                  route handlers (§7)
src/app/actions/              Server Actions (15): aiSummary, companies, connections, events, feed, home, jobs,
                              messages, moderation, notifications, options, profile, resources, terms, users
src/app/hooks/                React Query hooks + gates: useAuthGate, useApplyGate, useUserProfile, useUpdateProfile,
                              useListingState, useListingPreserve, useHasSession, useDebounce, useIsClient,
                              useCompanyEvents, useBooking (dead), feedMutations, hasUnseen*/hasPending* badges
src/services/                 17 wrappers: ai_summary, auth, company, connections, contactus, cvPrefill,
                              cvTextExtract, events, feeds, home, jobs, messages, moderation, notifications,
                              options, profile, resources
src/lib/                      api.ts, endpoints.ts, authCookies.ts, authError.ts, accountStatus.ts, sessionExpiry.ts,
                              callbackUrl.ts, publicRoutes.ts, tokenManager.ts, requireAuth.ts, clientMeta.ts,
                              sanitizeHtml.ts, openaiServer.ts, socialAuthIntent.ts, onboardingDraft.ts,
                              onboardingTabGuard.ts, aiSummaryDraft.ts, contactDraft.ts, profileDateBounds.ts,
                              userSession.ts, auth-client.ts, utils.ts (+ 4 *.test.ts)
src/context/                  ThemeContext.tsx, AuthContext
src/components/<feature>/     authentication, commonUI (shared), company, connections, contactUs, events,
                              helpAndSupport, home (feed), jobs, legal, messages, modals, moderation,
                              notifications, profile (incl. AISummery/, cv/), resources, ui (shadcn), userInfo
src/moduleCss/                CSS Modules (e.g. ai_summary.module.css, jobDetails.module.css)
src/data/*.json               static lists (schools 617 KB, courses, locations, career status)
src/types/, src/helpers/, src/styles/quill-content.css
```

Junk / special: `src/components/jobs/` contains a stray full project copy (package.json, next.config.ts, src/, `.env.production` with populated secrets). Only `JobListing.tsx`, `JobDetails.tsx`, `JobCoverImage.tsx` are real. `src/components/commonUI/Footer.tsx` is empty. `.a5c/` = tooling logs (ignored).

## 5. Frontend Architecture

- **Routes:** `/` → `/home` (feed), `/jobs`, `/jobs/[id]`, `/events`, `/events/[id]`, `/booking/[id]`, `/booking/confirmation`, `/company`, `/company/[id]`, `/resources`, `/resources/[id]`, `/profile/[username]` (param ignored — always the signed-in user's own profile; link as `/profile/<userId>`; `/profile` alone does NOT exist), `/user/[userId]` (other users), `/onboarding`, `/notifications`, `/blocked-users`, `/contact-us`, `/help-and-support`, `/auth`, `/auth/verify`, `/auth/forgot-password`, `/auth/reset-password`, `/privacy-policy`, `/terms-of-use`. Hidden: `/messages`, `/connections`.
- **Big components:** `home/FeedPostComponent.tsx` (~3.2k lines), `profile/AISummery/SummeryGenerationModal.tsx` (~2.6k), `jobs/JobListing.tsx` (~2.6k), `home/FeedGallery.tsx` (~2.2k), `(pages)/onboarding/page.tsx` (~2.1k), `events/EventPaymentSection.tsx` (~1.7k), `commonUI/Header.tsx` (~1.45k).
- **State:** React Query only (staleTime 60 s, gcTime 5 min, no refetch on focus, retry 1). Contexts: `ThemeContext`, `AuthContext`. No Redux/Zustand. Browser storage: drafts (onboarding `yp:onboarding:draft`, AI summary, contact form), list scroll/tab (`useListingState` → `yp:listing:<key>:state` in sessionStorage, `useListingPreserve`).
- **Offline handling (2026-12-23):** one message (`NO_INTERNET_MESSAGE`), one toast (`src/lib/offlineToast.ts`, fixed `toastId`, so it never stacks). Four layers: `useAuthGate.ensureAuthed` stops every gated action while offline; the React Query `MutationCache` (`ReactQueryProvider.tsx`) fails mutations at once when offline (mutations use `networkMode: "always"`, so they are never queued and sent later); a paused or failed query shows the toast when the user is waiting for content (background refreshes stay silent, paused queries resume on reconnect); other request failures use `showRequestError`. Page navigation offline is NOT covered (Next falls back to a full browser load).
- **Theme:** `theme_settings` cookie (0 dark, 1 light, 2 system) read pre-paint in `layout.tsx`; `useTheme()` exposes `resolvedTheme` (no `isLight` field) — components derive `const isLight = resolvedTheme === "light"` and style with inline values.
- **Navigation:**
  - Desktop: `commonUI/Header.tsx` tabs (Home, Company, Notifications [logged in], Jobs, Events, Resources; search → `/jobs?q=`) + `commonUI/ProfileDropDown.tsx` (profile menu, theme, change password, delete account, logout).
  - Mobile/tablet (< MUI `lg`): MUI `Drawer` (right, 280 px) inside `Header.tsx` — nav list (active when `pathname === item.path`), Profile (active on `/profile/*`), Settings (Appearance / Change Password / Delete Account / Log out).
  - Only the notifications badge renders; no polling.
- **Shared UI worth knowing:** `ConfirmModal` (icon badge 60 px, variants), `Avatar` (initials + name-hashed colour list; first colour `#5c646e33` is faint), `AuthGateModal`, `JobCard`, `ReportDialog`, `RepostSharedListModal`, `ChangePasswordModal`, `PhoneInputWithIP`.
- **No error boundaries:** no `error.tsx`, `global-error.tsx`, `not-found.tsx`, `loading.tsx`.

## 6. Server Layer ("backend" inside this repo)

| Concept | Here |
|---|---|
| Middleware | `src/proxy.ts` |
| Controllers | `src/app/actions/*.ts` (main surface), `src/app/api/**/route.ts` (special cases) |
| HTTP client | `src/lib/api.ts` (+ `src/lib/endpoints.ts` = every backend path) |
| Models | none (raw backend JSON; few types in `src/types/`) |
| Auth guard | `auth: "strict"`; `requireAuth()` (`src/lib/requireAuth.ts`) in route handlers |

- **Gateway (`src/lib/api.ts`):** server-only; 15 s timeout; retry 1 on network error/5xx (**all methods**); on 401 → `refreshInline` + retry once; non-2xx → `{status:"ERROR", message, httpStatus}`; 2xx → `{status:"OK", data: <backend body>}`; detects inactive accounts and clears cookies; never logs tokens.
- **Business logic living here:** login auto-accepts terms v1.0 (`api/auth/login/route.ts`, `src/auth.ts`); suspended user → 403; social LOGIN never creates accounts (`src/lib/socialAuthIntent.ts`); onboarding one-tab guard (`src/lib/onboardingTabGuard.ts`); apply gate needs an AI summary (`src/app/hooks/useApplyGate.tsx`); long AI calls `timeoutMs: 120000, retries: 0` (`src/app/actions/aiSummary.ts`); profile date floors shared by onboarding and profile editor (`src/lib/profileDateBounds.ts`).

## 7. API Endpoints & Integrations

**Route handlers (`src/app/api/`)**
- Auth: `auth/login`, `auth/signup_web`, `auth/verify`, `auth/refresh`, `auth/logout`, `auth/me`, `auth/get-user`, `auth/has-session`, `auth/set-user-cookie`, `auth/session/heartbeat`, `auth/[...nextauth]`.
- Other: `create-profile`, `profile-complete`, `checkphonenumberAvailability`, `contact-us-api`, `cv-extract`, `resource-file`, `event/confirm-payment`.
- **No callers (legacy):** `auth/signup`, `auth/social-login`, `ip-country`, `ai/chat`, `ai/chat/stream`.

**Backend:** every path is in `src/lib/endpoints.ts` (`EP`). Public reads `/api/web/*`; writes and account data `/api/mobile/*` with the user token (exception: contact-us `/api/web/user/contact-us`). Auth pre-login flows (forgot / reset password, resend OTP) call `/api/mobile/auth/*` with `auth: "none"`.

**Data shapes:** many actions return `api.post<any>` with the raw backend body; services probe `data`, `data.data`, `data.data.result`. Read the service before trusting a shape. Lists: `page` + `limit` with `useInfiniteQuery`; multi-filters as comma-separated strings.

**External services:** backend API; Stripe (browser, publishable key only); Google Maps (key `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`); NextAuth providers (Google, LinkedIn, Apple); OpenAI via the backend (legacy local routes only).

## 8. Database Architecture

- **No database, ORM, schema or migrations in this repo.** Backend DB technology/schema: **[Not verified]**.
- Entities as seen through `EP`: User/Profile, Job (→ Company; saved/applied by User), Company (followed by User), Event (→ Company) + Booking (User × Event, payment), Feed post + Comment + Reaction + Repost, Resource (+ category), Notification, Block/Report, Connection/Message (hidden), AI summary (questions, CV prefill, generated summary).
- The backend DB is shared with the mobile app → every write from web is real shared data. Delete-comment reuses `update-comment` with a flag (TODO `src/app/actions/feed.ts`).

## 9. Authentication & Authorization

- **Password login:** `POST /api/auth/login` → backend `/api/mobile/auth/login` → sets cookies. `getLoginOutcome()` (`src/lib/loginOutcome.ts`, shared by the route and `Login.tsx`) decides the next step: tokens issued → logged in (`otp_pending` cleared); `verification_status: true` without tokens → `otp_pending` → `/auth/verify` → `/api/auth/verify`; neither → error toast. The backend asks for an OTP when `is_2fa_enabled` (default ON for email sign-ups) or the account was created via social login. `src/proxy.ts` redirects logged-in users away from `/auth*` (also after a token refresh) unless `otp_pending` is set; logged-out visitors (and dead sessions) opening `/auth/verify` without `otp_pending` go to `/auth?tab=login` (safe `callbackUrl` kept). `otp_pending` is set by `api/auth/login` (OTP-required outcome) and `api/auth/signup`, cleared by `api/auth/verify`.
- **Social:** NextAuth (`src/auth.ts`) `signIn` callback → backend login (or signup + login) → same cookies.
- **Forgot password:** `/auth/forgot-password` → `forgotPassword()` server action (returns `{status:"ERROR", message}` on failure, e.g. "No account found…") → `/auth/reset-password`.
- **Cookies** (set/clear ONLY via `src/lib/authCookies.ts`): `access`, `refresh` (httpOnly; session-only until onboarding done), `yp_session_id` (httpOnly), `otp_pending` (httpOnly, 10 min), `profile_completed`, `yp_device_id`, `login_type`, `theme_settings`, `yp_auth_hint`.
- **Refresh in 3 places:** `src/proxy.ts` (calls own `/api/auth/refresh` via `NEXT_PUBLIC_APP_URL`), `src/lib/api.ts` (`refreshInline` on 401), `src/lib/tokenManager.ts` (browser `ensureValidToken`).
- **Inactive account:** `ACCOUNT_INACTIVE` (`src/lib/accountStatus.ts`) is distinct from `UNAUTHENTICATED`; `src/lib/sessionExpiry.ts` does a single idempotent client teardown (logout + redirect) when the backend account is gone.
- **Authorization here = logged in or not.** Account-only pages: `/notifications`, `/blocked-users` (+ hidden `/messages`, `/connections`). Lists must match by hand: `ACCOUNT_ONLY_PATHS` (`src/proxy.ts`) = `ACCOUNT_ONLY_ROUTES` (`src/lib/publicRoutes.ts`). Real permissions are enforced by the backend. Gated actions use `useAuthGate` (login modal).
- Redirect targets: `isSafeCallbackUrl()` (`src/lib/callbackUrl.ts`) — judged on the path the browser would really open (backslashes and control characters refused).
- **Refused login:** `toLoginFailure()` (`src/lib/loginError.ts`, used by `api/auth/login`) fails closed: only "suspended" (403), "too many attempts" (429) and server errors keep their own (fixed) message; every other refusal, whatever the backend wrote, is 401 + "Incorrect email or password." The real reason is in the server log (`Login refused:`, emails removed).
- **Code pages:** `/auth/verify` and `/auth/reset-password` get the email / phone / user id from `src/lib/pendingContact.ts` (sessionStorage of the tab), never from the URL. Missing → back to Log in / Sign up / Forgot password (`usePendingContact()`).
- **Logout:** `logoutEverywhere(queryClient)` (`src/lib/logout.ts`) is the only full logout (`force` for a deleted account); clear new per-user state there. `endSession()` (`src/lib/logoutSync.ts`) is the only caller of `/api/auth/logout` and tells other tabs over a BroadcastChannel. There `forgetSession()` (`ReactQueryProvider.tsx`) empties EVERY query (`clearUserCache()`, `src/lib/userCache.ts`, also run at login) and the saved lists / AI drafts.
- **Expired session (same tab):** `notifySessionExpiredHere()` (from `forceLogout`, `handleAccountInactive`, `authClient.logout`) or a session check going from true to false makes `ReactQueryProvider` run `expireUserCache()`: the user is forgotten, what is on screen reloads in place so an open login prompt survives. Every `UNAUTHENTICATED` error and `openGate()` trigger that check.
- **Drafts that outlive a session** must store their owner: contact form `ownerId` (`contactDraft.ts`), onboarding email, AI draft account key.
- **Session check:** `useHasSession()` is `false` only when the server said so; a failed check is a query error. `useRequireSession()` (hooks) sends logged-out visitors of `/notifications` and `/blocked-users` to Log in when the page comes from the client cache (Back button).

## 10. Key Workflows / Data Flow

1. **New API call:** `EP` path → action (`api.post`, auth mode) → service (unwrap envelope) → React Query hook → invalidate keys after writes.
2. **Paid booking:** `checkSeatAvailabilityAction` → `createBookingAction` (backend creates PaymentIntent, returns `client_secret`) → Stripe `PaymentElement` + `confirmPayment` in browser → `POST /api/event/confirm-payment` (errors ignored; backend webhook fallback **[Not verified]**) → on failure/dismiss `cancelBookingAction`.
3. **AI summary (Profile → Profile Summary → Get Started):** questions (`/api/mobile/questions`) → if a CV is uploaded, "CV detected" choice: **Auto-fill from my CV** (`prefillFromCv`, CV prefill via `/api/cv-extract` → backend `/api/mobile/cv-prefill`; CV answers typed into user bubbles flagged `fromCv` → "FROM YOUR CV" label) or **I'll answer manually** → backend `/api/mobile/generate-summary` → `/api/mobile/add-summary`. 30-day cooldown enforced by backend (429). Draft saved in session storage (`aiSummaryDraft`).
   Booking pages: load through `useBookingDetail`; the meaning of the raw statuses (free/paid, badge, confirmation state) lives only in `src/lib/bookingStatus.ts`.
4. **Apply to job:** `useApplyGate` requires login + AI summary.
   - **Feed (`/home`):** the loaded feed is the only place for counts and like / repost state; the image viewer reads them from its `feed` prop. Change them only in the hooks of `src/app/hooks/feedMutations.ts` (`onMutate` / `onError` with `changeFeed`, `src/lib/feedCache.ts`), which also mark the feed old WITHOUT refetching its loaded pages. Comments come in flat pages of 5: `groupComments(items, { hasMore })` holds a reply back until its comment is loaded. Shared by feed and image viewer: `src/lib/feedComments.ts` (comment paging, image check), `src/helpers/feedDisplay.ts` (times, author links, repost header), `src/lib/truncateHtml.ts`.
5. **Lists:** filters/tab/scroll persisted with `useListingState` (sessionStorage) so Back restores state. Jobs tabs other than All search and filter in the browser with `filterJobs()` (`src/lib/jobList.ts`), after loading every page. Saved and Recommended load through `src/app/hooks/useJobPages.ts` (`useSavedJobs.ts`, `useRecommendedJobs.ts`): 10 at a time for scrolling, the whole list in batches of 100 under the key `[key, "all"]` when searched, filtered or sorted; Featured and Applied still have their queries in `JobListing.tsx`. The saved state carries the id of the page load that wrote it (`src/lib/documentLoad.ts`), so a reload always starts from the defaults, on every listing page. Scroll does the same only with `resetOnReload` (Events, Resources).
   - **Companies (`/company`, All tab):** pages come from `fetchCompaniesPage()` (`src/lib/companyList.ts`) in their final order; do not sort loaded pages again in the component. A follow changes only its own row (`setCachedFollowStatus`), and the lists are re-read only when a follow failed. A to Z / Z to A are cut from one cached copy of the whole list, refreshed only by page 1; above its limit the page says `unsorted` and the list shows a note.
   - **Companies (`/company`, Following tab):** `fetchAllFollowings()` loads every followed company (batches of 100); search, industry filter and sort run in the browser (`searchFollowings`, `isInIndustries`, `sortFollowings` in `src/lib/companyList.ts`). Every card there counts as followed whatever `follow_status` says. If the answer has no industry field, the industry filter asks the public list (`null` = too many to look up: the list stays unfiltered and a note says so). Every follow / unfollow, from the list or a company page, uses `FOLLOW_MUTATION_KEY` and calls `applyConfirmedFollow()` on success.
   - **Jobs (`/jobs`, All Jobs tab):** the address (`?q=`) and the search text follow each other in `JobListing.tsx` with native history calls (`writeSearchToUrl`), one history step per search. Cards are the memoized `JobListItem.tsx`: give it callbacks that keep their identity. **Saving a job, on any page:** use `useSaveJob()` (`src/app/hooks/useSaveJob.ts`); it sets the flag in every cached list (`JOB_QUERY_KEYS` in `src/lib/jobList.ts`: add new job queries there). Only the home sidebar (`ui/RecomendedJob.tsx`) still has its own copy.
6. **Onboarding:** multi-step page with local draft, one-tab guard; `profile_completed` cookie gates the app (`src/proxy.ts`: a logged-in user without `profile_completed=true` is sent to `/onboarding` from every non-public page — also right after a proxy token refresh, using the refreshed flag). The stepper ends at `GET /api/profile-complete`, which sets the flag ONLY after the backend confirms it (`api.post(EP.profileData)` via `src/lib/api.ts`, 5 s timeout, `profile_completion_status` = 1); otherwise (incl. backend unreachable) → `/onboarding`. That hop is a full page load, so the success message is queued in sessionStorage by the stepper and shown once by `/home` (`src/lib/profileSavedToast.ts`, 2 min limit). The photo step checks each picked file with `loadPhotoForCrop` (`src/lib/photoFile.ts`: JPG/PNG/WebP/GIF and really decodable) before opening the crop window. After a proxy refresh, the rotated `access` / `refresh` / `profile_completed` are also forwarded on the request, so route handlers see the new token. On phones (≤767px) a mobile-app look comes from the page-local `onboarding/onboarding-app.css` (scoped to `.onboarding-card`; tablet/desktop keep the original design). While the tab guard, the next-auth session, the cookie session (`useHasSession`) or the user profile is loading, the page shows `OnboardingSkeleton` instead of the form. Email/password users have NO next-auth session (`useSession()` = null) — never treat `session === null` alone as logged out. First/last name prefill comes from the separately stored names (`src/lib/prefillName.ts`: profile → `user_info` cookie → split full name as last resort). The DOB field is the profile editor's `components/profile/DatePicker.tsx` (`formData.dob` is its only state; onboarding-only sizing under `.onboarding-dob-trigger` in `onboarding-app.css`). Enter in an open Location / Skills list (`commonUI/Autocomplete`, `commonUI/Multiselect`) adds the value and never submits the form: the pickers mark their root `data-list-open`, which the form's Enter handler skips (`src/lib/listSearchEnter.ts`). The form has ONE Enter handler (React `onKeyDown` → `advanceStep`; no native listener, it saved stale values), and phone validity is derived from `formData.phone`, not stored. A change of DOB, Location or Skills also keeps that step in the draft as `unfinished`, so a reload reopens the same step with its values.

## 11. Environment Configuration (names only — never values)

Read by code: `BACKEND_URL` (server), `NODE_ENV`, `OPENAI_API_KEY` (legacy AI routes only), `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_STORAGE_URL` (prefix for relative event/resource images), `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, `NEXT_PUBLIC_APP_VERSION`, `NEXT_PUBLIC_OPENAI_API_KEY` (fallback — must NOT be set). **`NEXT_PUBLIC_APP_URL` must be the deployment's OWN origin** (baked in at build; `Login.tsx` fetches `${NEXT_PUBLIC_APP_URL}/api/auth/login` from the browser — another domain is blocked by CORS → "Network error"; seen on the Vercel deploy 2026-12-17). Changing it needs a rebuild. NextAuth reads `AUTH_SECRET`, `NEXTAUTH_URL`, `AUTH_GOOGLE_ID/SECRET`, `AUTH_LINKEDIN_ID/SECRET`, `AUTH_APPLE_ID/SECRET`.

Files: `.env.example` (names), `.env.local` (points at a real backend shared with mobile), `.env.production` (root; populated), `src/components/jobs/.env.production` (stray; populated). `.env*` are git-ignored except `.env.example`. `.env.example` drift: missing `NEXT_PUBLIC_STORAGE_URL`, `OPENAI_API_KEY`; lists unused/legacy names.

## 12. Build, Development & Deployment

```
npm install        # node_modules here is installed on WINDOWS (win32 native bindings)
npm run dev        # next dev → http://localhost:3000 (user runs it from Windows)
npm run build      # next build
npm start          # next start
npm run lint       # eslint (slow on /mnt/e)
npx tsc --noEmit   # type check (times out under WSL)
npm test           # vitest run (fails under WSL — win32 bindings only)
```
- `next.config.ts`: `compress: false` (2026-12-15 — the Google Cloud CDN compresses instead; see PROGRESS P12); `serverExternalPackages: ["canvas","pdf-parse"]`; `experimental.serverActions.bodySizeLimit: "8mb"` (CV upload); `images.remotePatterns`: `youngprofessionals.global`, `admin.youngprofessionals.global`, `storage.googleapis.com`; JSON content type for `/.well-known/apple-app-site-association`.
- Dev cache: `.next/` (ignored). If CSS changes are not served, delete `.next` and restart (see CLAUDE.md §3).
- Deployment target, CI, staging/prod: **[Not verified]** (no vercel.json, Dockerfile or CI config). Seen from production response headers (2026-12-15): Google Cloud load balancer/CDN (`via: 1.1 google`) → nginx/1.22.1 → Next.js; `/_next/static` sent with `cache-control: public,max-age=3600,immutable` (changed by nginx). Known CDN gzip/Content-Length problem: see PROJECT_PROGRESS P12. GCP: URL map `yp-lb` → backend service `yp-web-backend` (website, Cloud CDN, compression mode Automatic) and `admin.youngprofessionals.global` → `yp-cloudrun-backend`.
- Git: `main` on GitHub `yp_web`; collaborators merge `devS` into `main`.

## 13. Important Dependencies & Technical Decisions

- BFF pattern: browser never sees tokens (httpOnly cookies → Bearer added server-side in `api.ts`).
- Server Actions used for reads and writes (Next runs them one at a time per client → can slow pages with many queries).
- Server Actions return error envelopes instead of throwing (production hides thrown messages).
- Theming by inline `isLight` branches, not CSS variables (57 files).
- Pages client-rendered; no SSR data fetching / SEO metadata.
- Messages/connections features built but hidden until release (`_disabled`, `DISABLED_PATHS`).
- Styling fixes for one screen are kept scoped (wrapper/inline style) rather than changing shared components (e.g. Reposted-By avatar backing circle, ConfirmModal icon size override).

## 14. Testing Setup

- 30 vitest files (`src/lib/listSearchEnter.test.ts`, `src/components/commonUI/listSearchEnter.test.tsx`, `(pages)/onboarding/page.enter.test.tsx`, `(pages)/onboarding/page.dob.test.tsx`, `src/lib/photoFile.test.ts`, `(pages)/onboarding/page.photo.test.tsx`, `src/lib/profileSavedToast.test.ts`, `(pages)/home/page.test.tsx` and `(pages)/onboarding/page.submit.test.tsx` added 2026-12-24) plus: `src/lib/{clientMeta,networkError,offlineToast,onboardingDraft,sanitizeHtml,signupEmail,userSession}.test.ts`, `src/helpers/groupComments.test.ts`, `src/components/profile/cv/pdfFormatter.test.ts`, `src/components/authentication/{useAuthTab.test.ts,SignUp.test.tsx,Login.test.tsx,socialSignIn.test.tsx}`, `src/app/providers/ReactQueryProvider.test.tsx`, `src/app/hooks/useAuthGate.test.tsx`, `src/app/api/auth/login/route.test.ts`, `src/app/api/profile-complete/route.test.ts`, `src/proxy.test.ts` (jsdom via `// @vitest-environment jsdom`). `vitest.config.mts` (added 2026-12-18) maps the `@/*` alias to `src/*` and switches off Node's own `localStorage` in the test workers (Node 25+ hides the jsdom one, 2026-12-28); everything else is vitest defaults. No e2e tests.
- Zero automated coverage for: auth/refresh, proxy redirects, payment/booking, onboarding, apply gate, file proxies, all UI.
