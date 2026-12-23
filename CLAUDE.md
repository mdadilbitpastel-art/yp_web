@AGENTS.md

# YP-Web — Claude Code Instructions

> Primary instruction file. Last verified against the code: **2026-12-14** (branch `main`, HEAD `eb68c25`).
> The `@AGENTS.md` line above is written by `next dev` — keep it. It means: read `node_modules/next/dist/docs/` before writing Next.js code (Next 16 differs from older versions).

---

## 0. MANDATORY — Start of Every Session / Before ANY Task

Before implementing ANY task you MUST:

1. Read this complete `CLAUDE.md`.
2. Read `PROJECT_ARCHITECTURE.md` (how the app is built — structure, data flow, auth, APIs).
3. Read `PROJECT_PROGRESS.md` (what is done, in progress, pending, known bugs).
4. Inspect the current project structure and the implementation relevant to the task (code beats docs — if they disagree, trust the code and fix the doc).
5. Identify the current status and any related pending work / known bugs in `PROJECT_PROGRESS.md`.
6. State a short plan (files, changes, risks), then **implement directly** — no approval wait. Exceptions that still need explicit approval: commits / pushes / merges / deploys, destructive commands, and calls to the real backend. Shared components / global styles: implement, but state the blast radius in the reply and TXT report (§4).

**Never start implementation without reviewing all three files.**

## 1. Documentation Map

| File | Purpose | Update when |
|---|---|---|
| `CLAUDE.md` | Rules, workflow, environment, standards | Rules / workflow / environment change |
| `PROJECT_ARCHITECTURE.md` | Verified architecture reference | Structure, routes, APIs, auth, data flow, config change |
| `PROJECT_PROGRESS.md` | Status, completed / ongoing / pending work, bugs, decisions | After every significant task |
| `docs/SERVER_SWITCH_*.md` | Guide to re-add the removed VM→Cloud Run backend switch | Only for that feature |
| `<TASK>_REPORT.txt` (root) | Per-task footprint report the user asks for | Each task (user usually moves them to `E:\YP\YP-DOC\`) |

## 2. Tech Stack (summary — details in PROJECT_ARCHITECTURE.md §2)

Next.js 16.3.1 (App Router, Turbopack dev) · React 19.2 · TypeScript 5.9 (strict, alias `@/*` → `src/*`) · React Query 5 · NextAuth 5 beta (social only) · Tailwind v4 + CSS Modules + `globals.css` + inline styles · shadcn/Radix + some MUI 7 · lucide-react · react-toastify 11 · Stripe.js · vitest 4.
This repo is a **front end + thin BFF server layer. No database.** All data lives in a separate backend (`BACKEND_URL`) shared with the mobile app.

## 3. Development Environment (important)

- Project path: `E:\YP\YP-WEB` (WSL: `/mnt/e/YP/YP-WEB`) — the dev server runs from here (checked 2026-12-17). Mobile app repo: `E:\YP\yp-frontend-app`. Docs/reports archive: `E:\YP\YP-DOC`.
- `node_modules` is installed on **Windows** (win32 native bindings). The user runs `npm run dev` from Windows → http://localhost:3000.
  - Under WSL, `vitest`, `next dev` and native tools fail (missing linux bindings). `npx eslint` works.
  - To run node tooling with Windows node from WSL: `cmd.exe /c "node ..."` (run from `/mnt/c/Windows/Temp`).
  - WSL cannot reach Windows `localhost:3000`; use `/mnt/c/Windows/System32/curl.exe` to fetch pages / served CSS / JS.
  - Headless Chrome for checks: `"/mnt/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --dump-dom` with a `file://wsl.localhost/$WSL_DISTRO_NAME/...` URL (min window width ≈500px — use iframes for narrower widths); `--screenshot='C:\Windows\Temp\x.png'` saves an image to inspect (copy it back to the scratchpad and read it).
- **Line endings:** working files are **CRLF** (repo stores LF). Preserve CRLF when editing; under WSL use `git diff --ignore-cr-at-eol` (plain `git status` shows every file modified and is slow).
- **ESLint:** `-f unix` is NOT available (silently "clean"). Use `npx eslint -f json <file>` and compare with HEAD: `git show HEAD:<file> | npx eslint -f json --stdin --stdin-filename <file>`.
- **Stale dev cache:** the running dev server can keep serving OLD compiled CSS even after a restart. If a change "doesn't work", fetch the served asset first; if stale → user stops server, deletes `.next`, restarts, hard-refreshes (Ctrl+Shift+R).
- **CSS edits from WSL may not reach the Windows dev server** (seen 2026-12-16: `.tsx` edits hot-reloaded, `globals.css` edits did not, or an older copy was served). After editing CSS from WSL, touch it from Windows: `powershell.exe -NoProfile -Command "(Get-Item -LiteralPath 'E:\...\file.css').LastWriteTime = Get-Date"`, then re-check the served CSS.
- **WSL interop can drop mid-session** (seen 2026-12-17: every `cmd.exe` / `curl.exe` / `powershell.exe` call fails with `UtilAcceptVsock ... accept4 failed 110`). Then no Windows tool works from WSL (no served-asset checks, no headless Chrome) until WSL is restarted (`wsl --shutdown` from Windows). Report such checks as NOT verified.
- Measuring live layout: Windows node (v22, global `fetch`/`WebSocket`) can drive headless Chrome over the DevTools protocol (`--remote-debugging-port`) to read `getBoundingClientRect` / computed styles from `localhost:3000` pages (logged-out pages only).
- `/mnt/e` is slow: `npm run lint` ≈4 min, `npx tsc --noEmit` > 5 min (times out).

## 4. Working Rules (the user's standing requirements)

The user is a backend developer new to this front end, reads replies in the VS Code terminal, and sends task briefs in chunks with phases: **inspect → short plan → implement → verify → root TXT report.** (Approval wait dropped by the user on request; exceptions in §0 step 6.)

- Do **only** what was requested. Recommend extra improvements separately; never implement them without permission.
- Changing **shared components** or **global styles**: check all dependents first and state the blast radius in the reply and TXT report.
- Preserve existing functionality, dark + light themes, desktop + mobile layouts.
- **No commits, pushes, merges or deploys** unless explicitly asked.
- Always review the final `git diff` and confirm only intended files changed.
- Always create the requested root-level TXT report after implementation (concise, numbered items, mark untested things "NOT TESTED").
- Report real results only. **Never claim success without verification**; say clearly what you could not test (Claude cannot click through the app in a browser).
- Replies: compact, **vertical lists, no wide tables** (terminal), minimum tokens.
- Never print/copy values from `.env*` files. No secrets in docs, reports, or `NEXT_PUBLIC_*` vars.
- Don't touch other people's uncommitted changes.

## 5. Coding Standards & Conventions

- **Smallest safe change.** No refactors / rewrites / new dependencies without need and approval.
- **Data flow (new API calls):** add path to `EP` (`src/lib/endpoints.ts`) → Server Action in `src/app/actions/<domain>.ts` via `api.post` with the right auth mode (`soft` public read · `strict` write/account · `none`) → service in `src/services/` (unwrap envelope, throw `UnauthenticatedError` on `UNAUTHENTICATED`) → React Query hook; invalidate affected keys after writes.
- **Server Actions must RETURN errors, not throw** — thrown messages are hidden in production and show as dev "Console Error" overlays (see `forgotPassword` in `src/services/auth.services.ts`).
- Envelope everywhere: `{ status: "OK"|"ERROR", code?, message?, data }`.
- **Theming:** `useTheme()` (`src/context/ThemeContext.tsx`) returns `preference`, `resolvedTheme`, `setPreference`, `syncThemeFromApi` — there is **no `isLight` field**. Derive it locally: `const { resolvedTheme } = useTheme(); const isLight = resolvedTheme === "light";` (`const { isLight } = useTheme()` fails the build with TS2339). Branch inline styles on it — always style both themes.
- **Failed request → toast:** use `showRequestError(err, message)` from `src/lib/offlineToast.ts` (not `toast.error`), so a lost connection always shows the one "No internet connection…" message; `blockIfOffline()` before an ungated action. Plain `toast.error` is for validation only.
- Cookies only via `src/lib/authCookies.ts`. Sanitize backend HTML with `src/lib/sanitizeHtml.ts`. Disable submit while pending; no retries on writes.
- Keep comments explaining *why* for non-obvious styling/logic (existing code style).
- Mobile breakpoints in use: MUI `lg` for the header drawer, `767px` and `480px` in CSS.

## 6. Critical Areas — Do Not Change Carelessly

`src/proxy.ts` · `src/lib/api.ts` · `src/lib/authCookies.ts` · `src/lib/tokenManager.ts` · `src/app/api/auth/**` · `src/auth.ts` · `src/lib/callbackUrl.ts` · `src/app/providers/*` + `src/app/layout.tsx` · `events/EventPaymentSection.tsx` + `api/event/confirm-payment` (money) · `api/resource-file`, `api/cv-extract` (SSRF allow-lists) · `src/lib/sanitizeHtml.ts` · onboarding (`src/app/(pages)/onboarding/*`, `src/lib/onboarding*.ts`) · `next.config.ts` · `public/.well-known/*` · `src/app/(pages)/_disabled/*` (planned release).
High blast radius shared UI: `commonUI/Header.tsx`, `commonUI/Avatar.tsx` (18 users), `commonUI/ConfirmModal.tsx`, `commonUI/JobCard.tsx`, `moderation/ReportDialog.tsx`, `src/app/globals.css`, `useUserProfile.ts`, `useAuthGate.tsx`.

## 7. Task Workflow

1. Session-start steps (§0).
2. Trace the feature: page → component → hook/query key → service → action (auth mode) → `EP` path → proxy rules.
3. `grep -rn` every shared component / hook / key you will touch; check all dependents.
4. Short plan (files, changes, risks, tests) → implement (approval only for the §0 step 6 exceptions).
5. Implement the smallest change; keep CRLF.
6. Verify (§8), review `git diff --ignore-cr-at-eol`, write the TXT report, update `PROJECT_PROGRESS.md`.

## 8. Testing & Verification

- Automated coverage is tiny (17 vitest files — see PROJECT_ARCHITECTURE.md §14). Manual verification is mandatory.
- Per change: ESLint before/after (JSON method §3), `git diff` review, line-ending check, CSS brace balance for CSS edits.
- Where possible: `npm test`, `npm run build` (from Windows), served-asset check, headless-Chrome measurement for layout/CSS.
- Manual checklist for the user: logged out / logged in / not onboarded; dark + light; mobile + desktop; core regression (feed, jobs, events, company, resources, profile save, notifications, login/logout, Back restores list state).
- The backend is **live and shared with the mobile app** — never run destructive flows (delete account, repost, booking, payments) for testing; ask before any call to the real backend (reads included).

## 9. Git Workflow & Safety

- Branch `main`; remote `origin` (GitHub `yp_web`); collaborators also push (`devS` branch is merged into `main`).
- Run git from Windows when possible; under WSL always use `--ignore-cr-at-eol`.
- Check `git diff` before starting (never overwrite unknown work) and after finishing.
- No commit / push / merge / deploy / destructive command (`reset --hard`, `checkout --`, `rm`) without explicit approval. If asked to commit, branch first if on `main` unless told otherwise.
- `.gitignore` ignores `.next/`, `node_modules/`, `.env*` (except `.env.example`), `.a5c/`, `dist/`, `build/`, and the three doc files (see §10).

## 10. Documentation Maintenance Rules

- Keep `CLAUDE.md`, `PROJECT_ARCHITECTURE.md`, `PROJECT_PROGRESS.md` accurate and consistent; don't duplicate content between them (link instead).
- Architecture changed → update `PROJECT_ARCHITECTURE.md` (and its "last verified" date).
- Significant task finished → update `PROJECT_PROGRESS.md` (completed / ongoing / pending, files, decisions).
- Record incomplete work honestly. **Never mark an unverified task as completed** — use "done in code, NOT browser-verified" or "verified by user".
- Don't delete useful history without a reason; move obsolete items to a "resolved" list instead.
- Never store passwords, API keys, tokens or real env values in any doc.
- Note: these three files are listed in `.gitignore`, but `CLAUDE.md` was already tracked before that — Git keeps tracking it until it is explicitly untracked (`git rm --cached`), which needs the user's approval.

## 11. Token Optimization

- Reuse these docs; don't re-scan the project or repeat completed analysis.
- Skip `node_modules`, `.next`, lock files, `src/data/*.json` (schools list 617 KB), assets, and the stray copy in `src/components/jobs/` (only `JobListing.tsx`, `JobDetails.tsx`, `JobCoverImage.tsx` there are real).
- Expand investigation only when the task needs it; subagents only for genuinely parallel work.

## 12. Mandatory Documentation Maintenance Before Ending Every Session

This is the closing counterpart of §0 (start of session). General doc rules are in §10 — this section is the checklist to run **before ending any task or session**.

> **RULE 0 (highest priority): "Documentation review and updates are mandatory after every task. Never wait for the user to ask for documentation updates."**
>
> - Applies to **every** task: bug fixes, UI improvements, new features, refactoring, testing, deployment and configuration changes — however small.
> - **Start of every task:** read all three files — `CLAUDE.md`, `PROJECT_ARCHITECTURE.md`, `PROJECT_PROGRESS.md` (see §0).
> - **End of every task:** review all three and update only those that need meaningful changes (items 1–8 below), then give the report in item 8 — without being asked.

1. **Review** `CLAUDE.md`, `PROJECT_ARCHITECTURE.md` and `PROJECT_PROGRESS.md` against the work just done.
2. **`PROJECT_PROGRESS.md`** — update whenever significant work was completed: completed tasks, ongoing work, pending tasks, bug fixes, modified files, important technical decisions (with dates and status words: Verified by user / Done in code / Pending / Awaiting decision).
3. **`PROJECT_ARCHITECTURE.md`** — update whenever the architecture changed: new components, routes, APIs / endpoints, database or data-shape changes, dependencies, workflows. Refresh its "Verified … on" date.
4. **`CLAUDE.md`** — update whenever project-wide instructions, coding standards, development commands, environment notes or workflows changed.
5. **No unnecessary edits** — if nothing meaningful changed for a file, leave it untouched.
6. **Preserve useful information** — don't remove historical details without a valid reason (move resolved items to a resolved/history list instead of deleting).
7. **Verify before writing** — check every documented fact against the actual codebase; never record incomplete or untested work as completed.
8. **Report explicitly** at the end of the session:
   - which documentation files were updated;
   - what information was added or changed in each;
   - which documentation updates were unnecessary (and why).
