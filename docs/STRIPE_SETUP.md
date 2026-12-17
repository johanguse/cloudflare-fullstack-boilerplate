# Stripe setup

Billing uses **Stripe Checkout** (subscriptions), **Customer Portal**, and **webhooks** processed by the Worker at `POST /api/v1/webhooks/stripe`.

## 1. Create a Stripe account

Use [Stripe Dashboard](https://dashboard.stripe.com). For staging, stay in **Test mode**.

## 2. Products and prices

1. Create one **Product** per paid plan (Starter, Professional, and Business).
2. For each product, create **recurring prices** for monthly and annual billing.
3. Copy each **Price ID** (`price_...`) into `wrangler.jsonc` under `vars`:
   - `STRIPE_PRICE_STARTER`, `STRIPE_PRICE_PROFESSIONAL`, `STRIPE_PRICE_BUSINESS`
   - `STRIPE_PRICE_STARTER_ANNUAL`, `STRIPE_PRICE_PROFESSIONAL_ANNUAL`, `STRIPE_PRICE_BUSINESS_ANNUAL`

4. Add the same client-facing price IDs to `.env` with the `VITE_` prefix:
   - `VITE_STRIPE_PRICE_STARTER`, `VITE_STRIPE_PRICE_PROFESSIONAL`, `VITE_STRIPE_PRICE_BUSINESS`
   - `VITE_STRIPE_PRICE_STARTER_ANNUAL`, `VITE_STRIPE_PRICE_PROFESSIONAL_ANNUAL`, `VITE_STRIPE_PRICE_BUSINESS_ANNUAL`

5. Optionally set `STRIPE_PRODUCT_*` to Stripe **Product IDs** (`prod_...`) if your code references them.

The app maps subscriptions to internal plan IDs using these env vars (see billing schema `plans`).

## 3. API keys

- **Secret key:** `STRIPE_API_KEY` (`sk_test_...` or `sk_live_...`).
- Put via Wrangler:

```bash
wrangler secret put STRIPE_API_KEY
wrangler secret put STRIPE_API_KEY --env staging
```

## 4. Cloudflare Queue & webhook endpoint

Stripe webhook deliveries are verified asynchronously (`constructEventAsync`),
persisted in `webhook_events` by `event.id` with a state machine (`received` →
`queued` → `processing` → `processed` | `failed`), and processed asynchronously
through a Cloudflare Queue (`STRIPE_WEBHOOK_QUEUE`) with a dead-letter queue
so Stripe receives `200 OK` within milliseconds even when upstream Stripe or
BCB PTAX calls are slow.

1. Provision the Stripe webhook queue and its dead-letter queue per environment
   before deploying `wrangler.jsonc`:

```bash
wrangler queues create cf-boilerplate-stripe-webhooks
wrangler queues create cf-boilerplate-stripe-webhooks-dlq
wrangler queues create cf-boilerplate-stripe-webhooks-staging
wrangler queues create cf-boilerplate-stripe-webhooks-dlq-staging
```

2. In Stripe → **Developers → Webhooks**, **Add endpoint**.
3. URL:
   - Production: `https://api.yourdomain.com/api/v1/webhooks/stripe` (or your chosen API host + path).
   - Local: use Stripe CLI (see below).
4. Events to send:
   - `checkout.session.completed` (subscriptions + one-time credit packs)
   - `checkout.session.expired` (abandoned checkout tracking)
   - `customer.subscription.updated` (plan changes, status transitions, period sync)
   - `customer.subscription.deleted` (downgrades to Free)
   - `invoice.payment_succeeded` (renewal credits, invoice creation, receipt email, NFSe)
   - `invoice.payment_failed` (marks `past_due`, sends payment-failed email)
   - `charge.refunded` (credit-pack clawback or full-refund cancellation + refund confirmation email)
   - `charge.dispute.created` / `charge.dispute.funds_withdrawn` (marks invoice/NFSe disputed or cancelled)

5. Copy the **Signing secret** (`whsec_...`) into `STRIPE_WEBHOOK_SECRET`:

```bash
wrangler secret put STRIPE_WEBHOOK_SECRET
wrangler secret put STRIPE_WEBHOOK_SECRET --env staging
```

## 5. Local development

Forward webhooks to Wrangler dev (default `8787`):

```bash
bun run stripe:listen
# forwards to http://localhost:8787/api/v1/webhooks/stripe
```

Use the CLI signing secret in `.dev.vars` while developing.

## 6. API version

The Stripe SDK client in `src/server/services/billing.ts` tracks
`Stripe.API_VERSION` from the installed `stripe` package automatically so SDK
upgrades stay in lockstep with Stripe's TypeScript types.

## 7. Customer Portal (optional)

If you expose “Manage billing”, ensure the **Customer portal** is enabled in Stripe and return URLs match `APP_URL` / auth session origins.

## 8. Testing

- Use [Stripe test cards](https://docs.stripe.com/testing).
- Confirm credits/subscription rows update in D1 after `checkout.session.completed` and that invoices/NFSe hooks run if enabled.
