# Dual-camera multi-agent triage and SPOC approval

Two cameras only: `cam_user_facing` (operator upper body, hands, posture,
cabin context) and `cam_front_facing` (forward scene, lane and traffic
context, surroundings). The rig is `dual_cam_paired` with
`blind_spot_flag: true`. It is never 360-degree coverage, and the blind-spot
disclosure is shown in the UI and in every API artifact.

## Agent network design

The network follows the configuration-driven pattern popularised by Cognizant
Neuro-SAN: specialist agents are declared in a manifest with capabilities and
routing, coordination is decentralised by capability rather than one central
prompt, private data travels on a separate channel that never enters prompts
or public output, and the network is observable and testable. The difference
here is deliberate: the specialists are versioned deterministic models and
rules (`packages/engine/src/dualCam.ts`, `AGENT_NETWORK`), not raw LLM
guesses, because safety triage must be reproducible and auditable.

- Sharir Sanket (`body_gesture_agent`, body and posture signals) - pose keypoints, temporal kinematics. Falls, slump, aggression.
- Haath Nazar (`hand_object_agent`, hands and objects watch) - hand and object tracking, proximity, persistence.
- Sadak Niyam (`vehicle_compliance_agent`, road rules watch) - homography trajectories, lane and signal rules.
- Suraksha Ghera (`perimeter_threat_agent`, perimeter safety ring) - occupancy, density divergence, dwell survival.
- Saans Sanket (`vitals_proxy_agent`, breathing signal proxy) - optical ROI with SNR hard gate. Non-evidentiary.
- Awaaz Sanket (`speech_lip_anomaly_agent`, voice and distress cues) - voice activity and mouth motion. Non-evidentiary, no lip-reading.
- Samanvay Saathi (`triage_coordinator`) - consensus, conflict, dedupe key, TTL, severity.
- SPOC Salahkar (`spoc_advisor`) - deterministic trigger-to-SOP mapping for SPOC approval.

Every agent output carries `score`, `uncertainty`, `quality_gate`
(`ok`, `degraded`, `unsupported`), `sensor_distance_ok` and
`calibration_ok`. Unsupported sensors report no observation. Non-evidentiary
agents corroborate but never raise severity alone.

## Data flow and privacy

Frames are processed on-device by `engine/v1` and `apps/edge`. Raw video does
not stream to central servers by default. The edge runner accepts per-camera
feature files offline or stream-shaped:

    npm run edge -- --dual-cam features.json --out triage.json

Only agent scores, triggers, SOP recommendations and chosen evidence stills
leave the device. No facial recognition, identity matching, watchlist lookup
or persistent personal profile exists in this path.

## SPOC state machine

`apps/worker` stores the queue in SQLite with an immutable audit log:

    pending_spoc -> approved -> published
    pending_spoc -> rejected

Decisions require a signed-in lead or admin, an explicit confirmation, and
the exact `state_version` the approver saw. A stale version returns 409.
The public feed (`/api/v1/public/spoc-advisories`) shows published items
only. Nothing auto-dispatches, replaces 112, or issues fines.

## Agentic web actions

Public artifact: `GET /api/v1/public/agent-network` with
`Access-Control-Allow-Origin: *`. Site actions in
`apps/web/public/site-actions.js` expose read actions
(`get_dual_cam_health`, `get_agent_scores`, `get_trigger_matrix`,
`get_sensor_limitations`), write actions (`switch_camera_view`,
`filter_agent_layers`, `set_confidence_threshold`) and
`propose_safety_action`, which asks for an action and never carries out an
irreversible one. A person decides on the Six workflows page or in the control
room. No site action can approve, submit or publish.

## Evaluation

See `eval/dual-cam-eval.md`. No accuracy claim is made for the new agents
until dataset and domain-shift runs are recorded.

Deploy trigger: nervous-sync live cameras release.
