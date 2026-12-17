# Backport: Reusable Boilerplate Improvements from Speedints

Branch: `feat/speedints-backport`. Every item below was verified against the code before being changed; deviations from the original proposal are noted.

## Status

| ID  | Item                                                                                                       | Status          | Notes                                                                                        |
| --- | ---------------------------------------------------------------------------------------------------------- | --------------- | -------------------------------------------------------------------------------------------- |
| P0a | D1-incompatible `db.transaction()` in credits/invoices                                                     | Done            | Verified failing on real D1 (`BEGIN` rejected); rewritten as atomic `db.batch()`             |
| P0b | past_due user could open a second subscription                                                             | Done            | Live vs entitled status sets                                                                 |
| P0c | Stale `invoice.payment_failed` could revert a recovered subscription                                       | Done            | Event-ordering guard                                                                         |
| P0d | 1970 periods, `paid_at = now()`, unknown price became "starter"                                            | Done            |                                                                                              |
| P0e | False "14-day free trial" copy; sidebar always said "Pro"                                                  | Done            | Real trial added in P5                                                                       |
| P0f | Final queue failures never reached Sentry                                                                  | Done            |                                                                                              |
| A1  | Password input + one strength checklist (10 chars)                                                         | Done            |                                                                                              |
| A2  | AuthShell (split/focused), AuthCard, status badge, theme/language footer                                   | Done            |                                                                                              |
| A3  | Social buttons only for configured providers, `?error=` handling                                           | Done            | `GET /api/v1/auth/providers`                                                                 |
| A4  | Safe `?redirect=` through guard, login/register, OAuth, verification                                       | Done            | Component guard kept (not `beforeLoad`); two redirect loops found in testing and fixed       |
| A5  | Register confirm/inline errors, verify-email link states, OTP input, resend cooldown, reset-token handling | Done            |                                                                                              |
| A6  | `useAuthTurnstile` with retry                                                                              | Done            |                                                                                              |
| A7  | Change email (old address confirms, new verifies)                                                          | Done            |                                                                                              |
| A8  | Social-only accounts: set password via email instead of a broken form                                      | Done            |                                                                                              |
| A9  | Revoke other sessions on password change; active sessions card                                             | Done            |                                                                                              |
| A10 | OTP emails localized; passwordless code sign-in                                                            | Done            | OTP sign-up disabled (sign-up stays on /register)                                            |
| A11 | Better Auth error-code mapping; shared password policy                                                     | Done            |                                                                                              |
| A12 | Sign-out confirmation                                                                                      | Done            |                                                                                              |
| A13 | Suspend users + impersonation (Better Auth `admin()`)                                                      | Done            | Migration 0003                                                                               |
| A14 | CSRF Origin check for cookie-authenticated mutations                                                       | Done            |                                                                                              |
| D1  | Live OS theme, theme/language switchers, locale persisted for emails                                       | Done            | Pre-paint script is a same-origin file (CSP)                                                 |
| D2  | ⌘K command palette                                                                                         | Done            |                                                                                              |
| D3  | 404/500 boundaries with Sentry                                                                             | Done            |                                                                                              |
| D4  | Sidebar state cookie, page titles, real plan in header                                                     | Done            | Demo team switcher removed; EmailVerificationBanner dropped (unverified users can't sign in) |
| D5  | Settings split: Account, Security, Notifications, Appearance                                               | Done            |                                                                                              |
| D6  | Query-client hardening (401 redirect, Sentry, cache cleared on user change)                                | Done            |                                                                                              |
| D7  | Navigation progress, dev-only devtools, stale-chunk reload                                                 | Done            |                                                                                              |
| D8  | Missing UI primitives (base-ui shadcn registry)                                                            | Done            |                                                                                              |
| D9  | cookies/clipboard libs                                                                                     | Done            |                                                                                              |
| D10 | Admin users: server search/filter/sort/pagination                                                          | Done            | Built on the existing Table/Pagination; no `@tanstack/react-table` dependency added          |
| D11 | Referral CTA on dashboard                                                                                  | Already present | No change needed                                                                             |
| D12 | i18n config + consistency test, translations, knip, pre-commit hook                                        | Done            | Typed i18n keys and a jsdom test project were not added                                      |
| D13 | PostHog SPA pageviews/identify, Sentry noise filter + user                                                 | Done            |                                                                                              |
| P1  | In-app plan changes, proration preview, scheduled downgrades, cancel/reactivate                            | Done            | Migration 0002                                                                               |
| P2  | Server-resolved prices, promo codes, plan/promo persistence, checkout return polling                       | Done            | No react-confetti                                                                            |
| P3  | Credit pack top-ups                                                                                        | Done            |                                                                                              |
| P4  | CPF/CNPJ/CEP helpers, invoice document validation                                                          | Done            | Period/paid-at helpers moved to P0d                                                          |
| P5  | No-card trial                                                                                              | Done            | Migration 0004; `TRIAL` in `src/shared/plans.ts`                                             |
| P6  | `requirePlan` / `chargeCredits` middleware with structured errors                                          | Done            |                                                                                              |
| P7  | Single plan catalog in `src/shared/plans.ts`                                                               | Done            |                                                                                              |
| P8  | Past-due banner                                                                                            | Done            |                                                                                              |
| P9  | Credit ledger CSV                                                                                          | Done            | Also fixed invoice export/download URLs (were unreachable)                                   |
| P10 | Abandoned-checkout reminder email                                                                          | Done            |                                                                                              |
| P11 | Split billing pages into hooks/components                                                                  | Partial         | Extracted components and `useCheckoutReturn`; pages not fully decomposed                     |
| I1  | Health check with D1 probe + liveness                                                                      | Done            |                                                                                              |
| I2  | Cron job registry with Sentry                                                                              | Done            |                                                                                              |
| I3  | tRPC mutation rate limit (D1 limiter)                                                                      | Done            |                                                                                              |

## Pre-existing issues found and fixed along the way

- CSP blocked Vite's inline dev preamble (`bun dev` rendered nothing in a browser) and Google Fonts everywhere.
- Invoice CSV/download routes lived at `/api/v1/api/invoices/*` while the UI linked to `/api/invoices/*`.
- `nanoid` was imported but not declared in `package.json`.

## Migrations to apply

`0002_scheduled_plan_changes`, `0003_admin_plugin`, `0004_trials`: run `bun db:migrate:staging` / `bun db:migrate:production` before deploying.

## Verification

- `bun run build` (174 tests incl. real-D1 tests for credits, plan changes, trials, usage limits, CSV, rate limit), `bun run type-check`, `bun run check`.
- Browser flows run against `bun dev` with Playwright: register → OTP verify → redirect target; settings pages and a persisted notification toggle (through the CSRF check); ⌘K palette, page titles, sidebar persistence; pricing page with `?plan=&billing=&promo=`; admin search → suspend (sessions revoked, sign-in refused) → reactivate → impersonate → return; trial start and countdown.
- Not exercised end-to-end: real Stripe checkout, plan change and webhook delivery (no Stripe test keys configured locally); these paths are covered by tests with a mocked Stripe API.
