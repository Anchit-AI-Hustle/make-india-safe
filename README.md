# Make India Safe

Public safety and road-safety command platform with a sanitized Citizen Safety Portal/PWA, Government Command Admin Panel, multi-sensor ingestion adapters, mandatory human verification (`409 Conflict` on unverified dispatch), SHA-256 evidence hashing, and Expo React Native mobile scaffold.

## Structure
- `backend/`: FastAPI + SQLite WAL + OpenCV CPU cue pipeline + multi-sensor adapters
- `web/`: Responsive Desktop Web + Mobile Web PWA (`manifest.json`, `sw.js`, Leaflet OSM maps)
- `mobile/`: Expo / React Native scaffold for iOS and Android (`app.json`, `eas.json`, `App.tsx`)
- `docs/`: Architecture and legal compliance notes
- `tests/`: Automated API/RBAC/public-lock tests and real OpenCV benchmark suite

## Run Locally
```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Open `http://127.0.0.1:8000/` for both the Citizen Portal and Command Admin Panel.

## Adapter Status
All external NHAI/Smart City RTSP, X-ray/MMW, LWIR thermal, acoustic, and ETD adapters return `awaiting_authorized_credentials` until authorized credentials are supplied via environment variables.
