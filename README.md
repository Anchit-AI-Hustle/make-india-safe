# Make India Safe

A control room for public safety incidents, and a public site and phone app that show only what staff publish.

Not running anywhere yet. It needs a host that can run a container and keep a disk.

- [How it is built](docs/ARCHITECTURE.md)
- [What it detects, and how well](docs/ACCURACY.md)
- [Privacy, security and breach response](docs/PRIVACY_AND_SECURITY.md)
- [Third-party models, data and licences](NOTICE.md)

## Run it on your computer

Python 3.11 or newer.

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
MIS_SETUP_CODE="choose-a-long-code" uvicorn app.main:app --port 8000
```

Open http://127.0.0.1:8000, choose Account, and use the code to create the first commander. The database starts empty. There is no sample data.

## Settings

| Name | Meaning |
| --- | --- |
| `MIS_ENV` | `production` makes the data key compulsory and adds HTTPS-only headers |
| `MIS_DATA_KEY` | 32 random bytes in base64 (`openssl rand -base64 32`). Encrypts evidence and contact details |
| `MIS_SETUP_CODE` | Creates the first commander. Remove it afterwards |
| `MIS_DB_PATH` | Where the database file is |
| `MIS_TRUSTED_PROXIES` | How many proxies stand in front of the server. Wrong values weaken the limits on sign-in tries |
| `MIS_CORS_ORIGINS` | Only if the website is on another address. Also set `mis-api` in `web/index.html` |
| `DRISHTI_API_BASE_URL`, `DRISHTI_API_KEY`, `DRISHTI_WEBHOOK_SECRET` | Optional connection to Drishti |

## Connect a camera

Add it under Cameras and sensors, with the owner's permission reference. Then run this next to the camera with the key you are shown. The camera address can stay on that machine.

```bash
cd backend
MIS_SERVER="https://your-server" MIS_DEVICE_KEY="the key" MIS_STREAM="rtsp://camera-address" python -m app.runner
```

## Tests

```bash
python -m unittest discover -s tests -t .
node tests/browser.js   # needs Playwright and a server on an empty database, see the top of the file
cd mobile && npm ci && npm run typecheck
```
