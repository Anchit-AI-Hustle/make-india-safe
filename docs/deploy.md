# Deploying

The product is one Cloudflare Worker with one SQLite Durable Object as its database. Both are available on the Cloudflare Workers Free plan. Deploying creates the database, so there is nothing to set up first and no D1 slot is used.

Where the site is served by Cloudflare Pages alone, there is no database: the public pages work, and the control room says it is not connected.

## With Wrangler

```bash
npm ci && npm run typecheck && npm run build
npx wrangler login
npx wrangler deploy
APP_SECRET=$(openssl rand -base64 32); echo "$APP_SECRET"      # save this in a password manager now
printf %s "$APP_SECRET" | npx wrangler secret put APP_SECRET
```

Set `APP_SECRET` before anyone signs in, and never change it afterwards. Cloudflare will not show it again. A different value makes every password and all stored evidence unreadable.

### Optional Assessment Agent LLM Key

Assessment Agent (Chat, Talk, and Call) works out of the box with a deterministic `grounded-local` engine backed by stored incident/evidence records and `eval/results/*.json` metrics. To enable natural-language LLM responses grounded in those same records, configure any one of the optional secrets:

```bash
npx wrangler secret put GEMINI_API_KEY
# Or: npx wrangler secret put GROQ_API_KEY
# Or: npx wrangler secret put OPENAI_API_KEY
```

### Moving the domain from Cloudflare Pages

A Cloudflare Pages project named `make-india-safe` may still hold the custom domain `make-india-safe.anchit-tandon.com`. Remove `make-india-safe.anchit-tandon.com` from that Pages project under Custom domains (and pause/disconnect its Git deployments) before running `npx wrangler deploy`, so the Worker binds the domain cleanly.

## First administrator

Open `/setup` and enter the one-time code. Only its hash is in `wrangler.jsonc`. It stops working once an administrator exists. To use your own code, set `SETUP_CODE_HASH` to its SHA-256.

## Check it

1. `/api/v1/health` answers `{"ok":true,"storage":"sqlite",...}`.
2. `/gods-eye` loads the map and the 360 view, and says that no camera is connected unless one is. `/cameras` shows a live picture from your own device after you allow it.
3. `/agent` opens Assessment Agent (Chat, Talk, and Call) with grounded Q&A and 112 emergency detection.
4. `/api/v1/session` answers `{"signedIn":false}`.
5. Sign in, open Analyse and run a short clip, or inspect `/control/map`, `/crime-ops`, and `/dispatch`.
