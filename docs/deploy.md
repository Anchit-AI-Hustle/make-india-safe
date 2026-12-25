# Deploying

The product is one Cloudflare Worker. The free plan is enough to start. No D1 or R2 is needed.

## With Wrangler

```bash
npm ci && npm run check
npx wrangler login
npx wrangler deploy
APP_SECRET=$(openssl rand -base64 32); echo "$APP_SECRET"      # save this in a password manager now
printf %s "$APP_SECRET" | npx wrangler secret put APP_SECRET
```

Set `APP_SECRET` before anyone signs in, and never change it afterwards. Cloudflare will not show it again. A different value makes every password and all stored evidence unreadable.

`wrangler.jsonc` attaches `make-india-safe.anchit-tandon.com`. If another project already uses that name, remove it there first.

## With the Cloudflare dashboard

Workers and Pages, Create, Import a repository. Build command `npm ci`, deploy command `npx wrangler deploy`. Add `APP_SECRET` as a secret.

## First administrator

Open `/setup` and enter the one-time code. Only its hash is in `wrangler.jsonc`. It stops working once an administrator exists. To use your own code, set `SETUP_CODE_HASH` to its SHA-256.

## Check it

1. `/api/v1/session` answers `{"signedIn":false}`.
2. The home page loads with no console errors.
3. Sign in, open Analyse and run a short clip.
4. Raise an incident, verify it, assign it and resolve it.
5. Records shows the audit record as intact.

## Connect a camera

Add it under Cameras with its owner and legal basis, then create a connection key. On a machine on the camera's network:

```bash
MIS_KEY=... MIS_CAMERA_URL=rtsp://... npm run edge -- --server https://make-india-safe.anchit-tandon.com
```
