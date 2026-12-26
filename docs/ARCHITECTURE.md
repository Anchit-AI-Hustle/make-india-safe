# How it is built

One Python process (FastAPI) serves the API and the website. Data is in one SQLite file. There is no other service to run.

| Part | Where |
| --- | --- |
| API | `backend/app/routers`, one file per subject |
| Tables, indexes, foreign keys, migrations | `backend/app/db.py` |
| Picture and video analysis | `backend/app/analysis.py` |
| Program that runs next to a camera | `backend/app/runner.py` |
| Website, no build step | `web` |
| Phone app for the public | `mobile` |

Because SQLite is a single file, run one copy of the server. Moving to several copies would need another database.

## From sighting to result

1. A camera, a sensor, an upload, a public report or a member of staff raises an incident. It is waiting to be checked.
2. A person verifies it or dismisses it, with a note. Nothing can be assigned or published before that.
3. Staff assign a responder. This keeps a record and contacts nobody.
4. The responder confirms, arrives and finishes. Staff resolve the incident with a note.

Every step is written to the audit record. Reports from the public are never turned into dispatches by themselves.

## Who can do what

Every route checks the role and the person's areas on the server. An incident outside someone's areas answers "not found". An auditor can read and cannot change anything. Citizens have separate accounts and can never reach staff routes. A person cannot choose their own role.

## What the public can see

Nothing, until the national commander turns on a layer and someone publishes an item. Camera pictures, identities, responder positions and unverified alerts have no public switch.

## Separation from Look After Your Kids

This product has its own repository, database, accounts and keys. It has no connection to family, child or school data.
