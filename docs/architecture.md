# Architecture

```
recording ── browser (engine) ──┐
                                ├─ events and chosen stills ─> Worker API ─> SQLite Durable Object
camera ───── edge runner ───────┘                                 │
                                                    control room ─┴─ public site and app
```

**Footage stays where it is.** The browser or the edge runner analyses the video. The server receives events (type, time, confidence, position in the picture, a plain explanation) and the stills chosen as evidence. A live camera also sends a small preview picture, which is replaced each time and deleted after ten minutes without a new one.

**One Durable Object holds the data.** It gives transactions, foreign keys and migrations without a separate database account. Every request passes through it, so it is also the limit on growth. One object suits a city pilot. A national service would need one object for each state or district, or another database. This has not been load tested at that scale.

## Incident flow

`new` to `verified` or `dismissed`; `verified` to `assigned`, `acknowledged`, `on_scene`, `resolved`. A supervisor or administrator can reopen a closed incident.

- Nothing can be assigned before a person has verified it.
- Unchecked or unacknowledged incidents escalate inside the platform after 5, 15, 60 or 240 minutes, by severity. Three levels, then it stops.
- Analysis repeated on the same scene joins the open incident instead of raising a second one.
- Incidents from test footage are marked and left out of every statistic.

## Roles

| Role | Can do |
| --- | --- |
| Administrator | Everything, including organisations, publishing, settings and the audit record |
| Supervisor | Cameras, people below supervisor and incidents in one organisation |
| Operator | Check, assign and record incidents in one organisation |
| Responder | Only incidents assigned to them |
| Auditor | Read only |

Every query is limited to the caller's organisation on the server.

## Not built yet

- Sending alerts by SMS, email or push. Alerts appear inside the platform.
- X-ray scanner images, and thermal, gas and explosive-trace sensors.
- Matching across cameras, speech transcription, seatbelt and helmet checks, vandalism and theft detection from video.
- Hindi and other Indian languages in the interface.
