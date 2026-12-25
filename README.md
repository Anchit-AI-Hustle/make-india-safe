# Make India Safe

A public safety platform. Authorised cameras and recordings are analysed on the device that holds them. Possible incidents go to a control room, where a person checks each one before anyone is sent. The public sees only what an administrator chooses to publish.

**It does not replace 112**, it does not contact the emergency services, and it does not identify people.

## What is here

| Folder | What it does |
| --- | --- |
| `packages/engine` | The vision and sound engine, `engine/v1`. Runs in a browser or in Node. Shared with other products through a versioned contract. |
| `apps/worker` | The API and database: Cloudflare Worker with one SQLite Durable Object. |
| `apps/web` | The public site and the control room. |
| `apps/edge` | A runner that sits beside an authorised camera. |
| `mobile` | The public app for Android and iOS (Expo). |
| `eval` | How the detectors were trained and measured, and the results. |
| `e2e` | Browser tests, and a test of the camera runner on a network video stream. |

## Run it

Node 22 or later. The camera runner also needs `ffmpeg`.

```bash
npm ci
npm run check                              # types, unit and API tests, build
npx playwright install chromium && npm run e2e
npm run e2e:live                           # camera runner against a real stream
npm run edge -- --file clip.mp4            # analyse one file, no server needed
```

`node e2e/serve.mjs` starts the built app on an empty throwaway database with a setup code that is for tests only.

## Read next

- [Architecture](docs/architecture.md)
- [What it can and cannot detect, with measurements](docs/accuracy.md)
- [Privacy, security and breach response](docs/privacy-and-security.md)
- [Using the engine from another product](docs/engine.md)
- [Deploying](docs/deploy.md)
- [Third-party models, data and licences](NOTICE.md)
