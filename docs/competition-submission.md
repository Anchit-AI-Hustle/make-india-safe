# Make India Safe: submission for the Cognizant AI Labs Open Agentic Web Challenge

Live: https://make-india-safe.anchit-tandon.com

## One line

An interoperable, privacy-first agentic safety platform that connects specialised AI agents, citizens and authorised responders to detect possible emergencies, check them against each other and coordinate help, with a human deciding every consequential step.

## Description

Safety signals in India are scattered across cameras, citizens, helplines and agencies. One signal alone causes false alarms, and acting on it without a person causes harm. Make India Safe is a network of ten agents that work in the open. Each has a public contract: what it may do, what it takes and returns, who it passes work to, and what it says when it fails.

Every three seconds the agents look again. Twenty-five small agents each score one thing, six specialists combine them, and the system writes down eleven stages from camera to record. When they agree that something is wrong, one alert opens by itself and is updated as things change. A camera that goes silent is reported as a failure, never as calm.

Agents can look, and they can ask. They cannot approve, publish, call or send anyone. An irreversible action waits for a person with the right role, checks that they saw the latest version, and asks for a clear yes. Our own approval is never shown as confirmation from an authority.

The network is open both ways. Our page calls QuakeShield Desk, a site built and hosted by another team, and reads live air quality for Delhi. Any other site can discover our agents and call our public reads through the same bridge. It is for India only, and identifies nobody.

## What is new here

1. An agent has no path to approval. The actions open to agents contain no approve, submit or publish.
2. Failure is an output. A silent camera, a refused permission, missing storage and stopped reporting are all records and are shown.
3. Every statement says what it is: observed, inference, corroboration, recommendation, human decision or actual result.

## Demo script, 4 minutes

| Time | Show | Say |
| --- | --- | --- |
| 0:00 | `/alerts`, press nothing | The agents look every three seconds. This feed is made up, and says so. |
| 0:15 | The alert that opened by itself, then the eleven stages | One alert, updated as it gets worse. Here is every stage behind it. |
| 0:50 | "Try a failure" | The camera is gone. The system says so. It does not say all clear. |
| 1:10 | Approve, and the facts below it | I decided, and it is recorded. The line for outside authorities still says they have not been told. |
| 1:30 | `/workflows`, run Sadak Sathi, approve, carry out | A made-up Delhi crash, from first signal to approved notice. It takes about 10 seconds. |
| 2:15 | "Run all six samples" | Six workflows, six requests, and every one is waiting for a person. |
| 2:40 | Nagrik Setu referral, approve, carry out | No authority is connected, so it fails and says that nothing was sent. |
| 3:00 | `/agentic-web`, "Ask QuakeShield Desk" | Another team's site, a real answer. Here are the request and the reply. |
| 3:40 | `/agents.json` | Ten contracts, open to any other agent. |

## Claims and evidence

| Claim | Status | Evidence |
| --- | --- | --- |
| Pulse every 3 seconds with 11 stages, alert raised by itself | Works, on a made-up feed | `e2e/network.spec.ts`, `packages/engine/test/reporting.test.ts` |
| Live cameras feed the same loop | Works, limited: scores are estimated from movement and brightness only | `/dual-cam`. Not tested on a real emergency |
| 25 micro-agents, 6 specialists, agent sync | Works. They are fixed rules with versions, not trained models | `packages/engine/test` |
| Six workflows, worked out from their inputs | Works, on made-up inputs | `/workflows`, `packages/engine/test/network.test.ts` |
| Ten agents that can be discovered | Works | `/agents.json`, `/make_india_safe.network.json`, `npm run network -- --check` |
| Nothing is lowered, cleared or published without the evidence or the person it rests on | Works | `e2e/live.spec.ts`. An independent review found 12 problems here, and each was fixed |
| Calls an independent site and is called from one | Works. The record was made by our test script, running in each site's own page | `docs/evidence/peer-round-trip.json`, `e2e/peer.mjs` |
| Chat with the agents using your own model key | The runtime loads. An answer from a model needs a visitor's key, and was not tested | `/agentic-web` |
| Roles, consent, version check, no double runs, full record | Works on the server code | `apps/worker/test/api.test.ts` |
| Log, cases and decisions stored on a server | Built and tested, **not live** on the domain | See limits |
| Alerts near you, and on your daily route | Simulated. No live accident or traffic source is connected | `/alerts` |
| God's Eye: any place in India on a satellite map, with a 360 picture where Google has one | Works. The pictures are older, not live, and the page says so | `/gods-eye`, `e2e/places.spec.ts` |
| CCTV wall | Shows this device's camera live. Registered cameras are built and tested, but **none is connected** on the domain | `/cameras`, `e2e/places.spec.ts` |
| Ten safety concerns, each with a reason, a solution, what works and what is left | Works. Numbers come from MoRTH and NCRB reports | `/pitch-deck` |
| Android app and iPhone profile | Can be downloaded. Not in any store | `/get` |
| Referral to an authority | Not connected. It fails and says so | `/workflows` |
| Face recognition, automatic fines, automatic dispatch, automatic 112 calls | Never, by design | `NEVER` in `packages/engine/src/orchestrator.ts` |

## Limits

- The domain runs the static site, so the server storage is not attached. Until it is, the log and the decisions stay in one browser and the page says "This device only". `docs/deploy.md` has the steps.
- Nobody's effect on safety has been measured, and there are no users or partners to report.
- Notifications appear while the site is open in a browser. There is no push from a server.
- Reporting runs while a page of the site is open. Browsers slow down hidden tabs, and a long gap is recorded as a stop.
- Made-up alerts and workflow samples are practice. They stay in the browser, even for staff who are signed in.
- The live camera path was tested with simulated pictures and a stand-in server, not with a real emergency.
- 360 pictures come from Google's embedded viewer, which has no uptime promise to us. Map and border lines come from the map providers.
- Two cameras always leave blind spots. Signals from lips, voice and vital signs are not evidence.
- A SHA-256 shows that a record was changed or not. It does not show that the record is true.
