# Make India Safe - Cognizant AI Labs Open Agentic Web Challenge Submission

## One-line pitch
An interoperable, privacy-first agentic safety platform connecting specialised AI agents, citizens and authorised responders to detect potential emergencies, corroborate information, coordinate appropriate assistance and prevent harm, with human verification and consent governing consequential actions.

## Description (150-250 words)
Make India Safe is the Open Agentic Safety Network for India: from isolated safety signals to coordinated, human-verified assistance. Detect, Understand, Verify, Assist, Coordinate, Prevent. Ten specialised agents - coordinator, women's safety, road and fire, family and elderly, civic and escalation, dual-camera triage, emergency guidance, location and routing, evidence integrity, and public advisory - discover each other through a public agent manifest, network JSON and HOCON definition, delegate structured tasks, and act through READ, WRITE and IRREVERSIBLE action classes. Irreversible actions require explicit human approval and are never shown complete until a real result is confirmed. Twenty-five nervous-sync micro-agents, one per parameter, feed six specialist agents whose beliefs synchronise autonomously until task completion criteria are met, with a full message trace. Six workflows cover women's safety, road safety, fire and disaster, child and elderly welfare, crowd safety and civic hazards. Citizens receive near-me safety alerts and daily-route traffic updates. Privacy is technical, not promised: no facial recognition, no biometric matching, no covert tracking, no automated fines or dispatch, India-only data, and observed input always distinguished from inference, corroboration, uncertainty and human decision.

## Problem
Safety signals in India are fragmented across cameras, citizens, helplines and agencies. Detection without corroboration causes false alarms; automation without human verification causes harm; dashboards without interoperability cannot coordinate help.

## Innovation
Nervous-synced micro-agents per parameter, autonomous agent-to-agent sync with belief propagation and honest unsupported declarations, human-controlled irreversible action execution as the differentiator, and genuine Open Agentic Web discovery with an independently deployed external peer (QuakeShield Desk) under a closed, consent-based peer policy.

## Technical architecture
React web app, Cloudflare Worker with Durable Object SQLite storage, on-device edge analysis, versioned deterministic agents with quality gates, public agent manifest/network/HOCON, browser BYOK runtime, site-action bridge with origin validation.

## Six workflows
Sakhi Suraksha, Sadak Sathi (flagship simulated Delhi road accident), Agni Rakshak, Parivar Mitra, Jan Suraksha, Nagrik Setu. Live at /workflows.

## Demo script (3-5 minutes)
0:00 landing and mission (/), 0:30 network and discovery (/agentic-web, /agent-manifest.json), 1:00 flagship road workflow (/workflows, Run flagship demo), 2:00 external agent peer and automated alerts (/alerts), 2:45 human approval gate, 3:30 audit and privacy, 4:00 six workflows.

## Evidence
Live site, pitch deck (/pitch-deck), automated alerts (/alerts), dual-cam (/dual-cam), workflows (/workflows), agent manifest and network JSON returning 200, test suite passing in CI/local check.

## Limitations
Working: agents, alerts, workflows demo, discovery artifacts, India-only guard. Simulated: Delhi accident demo, sample feed and sample route, clearly labelled. Planned: Worker storage deployment on domain, store releases. Unsupported: X-ray through normal cameras, facial recognition, automatic dispatch or fines - by design.
