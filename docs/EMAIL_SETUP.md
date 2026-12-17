# Email setup (Cloudflare Email Service)

Transactional mail uses the Workers [`send_email`](https://developers.cloudflare.com/email-service/) binding (`EMAIL` in `wrangler.jsonc`). No third-party API key is required once Email Sending is enabled for your sending subdomain.

## 1. Enable outbound sending for your subdomain

Use a dedicated transactional subdomain (configured for this project as `notification.cfstack.fans`) so apex domain MX and reputation stay isolated:

```bash
wrangler email sending enable notification.cfstack.fans
```

Check current status and DNS records:

```bash
wrangler email sending list
wrangler email sending settings notification.cfstack.fans
wrangler email sending dns get notification.cfstack.fans
```

## 2. DNS: MX, SPF, DKIM, DMARC

When Email Sending is enabled on a Cloudflare-managed zone (`cfstack.fans`), Cloudflare automatically publishes the required records on the sending subdomain:

- **MX (bounce handling)**: `cf-bounce.notification.cfstack.fans` → `route1/2/3.mx.cloudflare.net.`
- **SPF**: TXT on `cf-bounce.notification.cfstack.fans` (`v=spf1 include:_spf.mx.cloudflare.net ~all`)
- **DKIM**: TXT on `cf-bounce._domainkey.notification.cfstack.fans`
- **DMARC**: TXT on `_dmarc.notification.cfstack.fans` (`v=DMARC1; p=reject;`)

## 3. Worker binding & sender address

`wrangler.jsonc` configures the `EMAIL` binding with `"remote": true` so local `wrangler dev` can optionally connect to the remote Email Sending service:

```jsonc
"send_email": [
  {
    "name": "EMAIL",
    "remote": true
  }
]
```

`vars.FROM_EMAIL` (`no-reply@notification.cfstack.fans`) must use the enabled sending subdomain (`notification.cfstack.fans`).

In local development (`ENVIRONMENT=development`), [src/server/services/email.ts](../src/server/services/email.ts) logs emails instead of sending them so you don't accidentally email real addresses.

## 4. Test delivery via Wrangler

You can verify live delivery directly from the CLI:

```bash
wrangler email sending send \
  --from no-reply@notification.cfstack.fans \
  --from-name "CF Full Stack" \
  --to you@example.com \
  --subject "Test from cfstack.fans" \
  --text "Cloudflare Email Sending is working."
```

## 5. Staging & production

- Both production (`app.cfstack.fans` / `api.cfstack.fans`) and staging (`staging.cfstack.fans` / `api-staging.cfstack.fans`) send from `no-reply@notification.cfstack.fans` via the `EMAIL` binding.
- Never commit API secrets; production/staging secrets remain in `wrangler secret put` / Secret Store as documented in [DEPLOYMENT.md](./DEPLOYMENT.md).
