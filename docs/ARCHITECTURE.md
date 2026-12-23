# Make India Safe - Architecture & Compliance

## Hard Isolation
- Independent repository: `Anchit-AI-Hustle/make-india-safe`
- Independent database: SQLite WAL locally (`backend/data/make_india_safe.db`), PostgreSQL in production
- Independent auth tokens (`iss = "make-india-safe"`)
- Zero access to private family, baby, or school feeds in `look-after-your-kids`.

## Mandatory Human Verification Flow
`Observed Sensor Signal -> AI Triage Score -> SHA-256 Evidence Packet -> Human Verification -> Dispatch / Optional Public Advisory`

Unverified dispatch requests return `409 Conflict`.

## Public Visibility Lock
The following layers are hard-locked private (`403 Forbidden` if an admin attempts to toggle them public):
- `raw_cctv`
- `tactical_ops`
- `suspect_ids`
- `unverified_sensors`

## Physical Limits & Honesty
- Ordinary RGB CCTV cannot perform X-ray material density scanning, explosive trace detection, or reliable distant lip-reading.
- Multi-sensor adapters (RTSP/ONVIF, dual-energy X-ray/MMW, LWIR thermal, acoustic distress, ETD swab) are wired with explicit `awaiting_authorized_credentials` status until real hardware credentials are supplied.
- Evidence vault records SHA-256 hashes aligned with Bharatiya Sakshya Adhiniyam integrity expectations, paired with a hash-chained immutable audit log.
