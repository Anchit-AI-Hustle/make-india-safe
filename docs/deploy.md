# Deploying

The product is one Cloudflare Worker backed by Cloudflare D1 (zero Durable Objects, 100% compatible with Cloudflare Workers Free tier).

## With Wrangler

```bash
npm ci && npm run typecheck && npm run build
npx wrangler login
npx wrangler d1 create make-india-safe-db
# Put the returned database_id into wrangler.jsonc under d1_databases[0].database_id
npx wrangler deploy
APP_SECRET=$(openssl rand -base64 32); echo "$APP_SECRET"      # save this in a password manager now
printf %s "$APP_SECRET" | npx wrangler secret put APP_SECRET
```

Set `APP_SECRET` before anyone signs in, and never change it afterwards. Cloudflare will not show it again. A different value makes every password and all stored evidence unreadable.

### Optional Assessment Agent LLM Key

Assessment Agent (Chat, Talk, and Call) works out of the box with a deterministic `grounded-local` engine backed by D1 incident/evidence records and `eval/results/*.json` metrics. To enable natural-language LLM responses grounded in those same records, configure any one of the optional secrets:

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

1. `/api/v1/health` answers `{"ok":true,"storage":"d1",...}`.
2. `/gods-eye` loads the God's Eye India-First & Global Triangulation Grid, HD zoom 2-22 map, and embedded Real Street View 360.
3. `/agent` opens Assessment Agent (Chat, Talk, and Call) with grounded Q&A and 112 emergency detection.
4. `/api/v1/session` answers `{"signedIn":false}`.
5. Sign in, open Analyse and run a short clip, or inspect `/control/map`, `/crime-ops`, and `/dispatch`.
