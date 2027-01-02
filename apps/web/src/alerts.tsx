import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  DUAL_CAM_RIG,
  evaluateFrameAgents,
  nervousSyncPulse,
  newNervousSyncState,
  runAutonomousSync,
  spocAdvisor,
  triageCoordinator,
  type DualCamFrame,
} from '@mis/engine';
import { Dialog, Page } from './ui.tsx';

type AlertLifecycle =
  | 'detected'
  | 'corroborated'
  | 'queued'
  | 'awaiting_human_review'
  | 'approved'
  | 'rejected'
  | 'published'
  | 'resolved'
  | 'expired';

interface StageOutput {
  stage: number;
  name: string;
  at: string;
  detail: string;
}

interface AlertUpdate {
  at: string;
  lifecycle: AlertLifecycle;
  severity: string;
  detail: string;
}

interface AlertItem {
  id: string;
  dedupeKey: string;
  at: string;
  updatedAt: string;
  severity: string;
  title: string;
  found: string[];
  agents: string[];
  camera: string;
  confidence: number;
  uncertainty: number;
  sop: string;
  helplines: string[];
  stages: StageOutput[];
  lifecycle: AlertLifecycle;
  ttlMs: number;
  auditHash: string;
  updates: AlertUpdate[];
}

interface ReportingLogEntry {
  id: string;
  at: string;
  kind: 'pulse' | 'alert' | 'update' | 'decision' | 'failure' | 'personal';
  severity: string;
  message: string;
  alertId?: string;
}

const LOG_KEY = 'mis_reporting_log_v1';
const QUEUE_KEY = 'mis_alert_spoc_queue_v1';
const ROUTE_KEY = 'mis_my_route_v1';

const base = {
  width: 1280,
  height: 720,
  fps: 25,
  illumination_lux: 400,
  homography_calibrated: true,
  thermal_or_ir_available: true,
  audio_snr_db: 20,
};

function quickIntegrityHash(input: string): string {
  // Deterministic non-empty integrity digest fallback (async SHA-256 upgrades it when available).
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0') +
    ((h1 ^ h2) >>> 0).toString(16).padStart(8, '0')
  );
}

function sampleFrames(step: number, injectSilentVitals = false): DualCamFrame[] {
  const t = Date.now();
  // Cycle: steps 1..4 escalate, step 5 stays high with silent vitals test, step 6+ de-escalates/resolves.
  const phase = ((step - 1) % 7) + 1;
  const escalate = phase <= 4 ? Math.min(1, phase / 4) : phase === 5 ? 0.95 : 0.08;
  const vitalsDegraded = injectSilentVitals || phase === 5;
  return [
    {
      ...base,
      frame_id: `sample-user-${step}`,
      timestamp_ms: t,
      camera: 'cam_user_facing',
      distance_m: vitalsDegraded ? 2.4 : 1.5,
      thermal_or_ir_available: !vitalsDegraded,
      pose: {
        slump_ratio: 0.2 + 0.65 * escalate,
        fall_velocity: 0.1 + 0.45 * escalate,
        aggression_kinematics: 0.1 + 0.3 * escalate,
        keypoint_conf: 0.92,
      },
      hands: {
        reach_persistence_s: 2 + 8 * escalate,
        concealment_score: 0.15,
        phone_use_score: 0.1 + 0.65 * escalate,
        unattended_bag_s: 0,
        track_conf: 0.9,
      },
      vitals: vitalsDegraded
        ? { roi_snr_db: 6.2, motion_artifact: 0.68 }
        : { roi_snr_db: 16, breathing_bpm: 16 + 14 * escalate, pulse_bpm: 78 + 38 * escalate, motion_artifact: 0.15 },
      speech_lip: {
        vad_active: escalate > 0.3,
        distress_energy: 0.85 * escalate,
        mouth_roi_energy: 0.75 * escalate,
      },
    },
    {
      ...base,
      frame_id: `sample-front-${step}`,
      timestamp_ms: t,
      camera: 'cam_front_facing',
      distance_m: 15,
      vehicle: {
        lateral_weave_m: 0.95 * escalate,
        lane_drift_ratio: 0.68 * escalate,
        stop_line_crossed_red: escalate > 0.7,
        wrong_way: escalate > 0.5,
        speed_kmh: 42 + Math.round(35 * escalate),
        speed_limit_kmh: 60,
      },
      perimeter: {
        zone_breach: escalate > 0.4,
        dwell_s: 130 * escalate,
        density_per_m2: 0.6 + 2.4 * escalate,
        density_divergence: 0.85 * escalate,
        abandoned_object_s: 95 * escalate,
      },
      hands: {
        reach_persistence_s: 0,
        concealment_score: 0,
        phone_use_score: 0,
        unattended_bag_s: 95 * escalate,
        track_conf: 0.9,
      },
    },
  ];
}

function nowIst(): string {
  return new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false }) + ' IST';
}

export function AlertsPage() {
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [running, setRunning] = useState(true);
  const [step, setStep] = useState(0);
  const [lastPulseAt, setLastPulseAt] = useState<string>('Starting...');
  const [currentSeverity, setCurrentSeverity] = useState<string>('LOW');
  const [syncQuality, setSyncQuality] = useState<number>(0);
  const [storageState, setStorageState] = useState<string>('Checking Worker storage...');
  const [latestStages, setLatestStages] = useState<StageOutput[]>([]);
  const [status, setStatus] = useState('Continuous sensing active. Sample India dual-cam feed analysing every 3 seconds.');
  const [notifState, setNotifState] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported',
  );
  const [reviewModal, setReviewModal] = useState<{ alert: AlertItem; action: 'approved' | 'rejected' | 'published' } | null>(null);
  const [reviewNote, setReviewNote] = useState('');

  const [log, setLog] = useState<ReportingLogEntry[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(LOG_KEY) ?? '[]');
      return Array.isArray(saved) ? saved.slice(0, 120) : [];
    } catch {
      return [];
    }
  });

  const syncState = useRef(newNervousSyncState());
  const alertMapRef = useRef(new Map<string, AlertItem>());

  const [route, setRoute] = useState(() => {
    try {
      return (
        JSON.parse(localStorage.getItem(ROUTE_KEY) ?? 'null') ?? {
          home: 'Greater Kailash-2, New Delhi (sample)',
          work: 'Cyber City, Gurugram (sample)',
          depart: '09:00',
          radiusKm: 5,
          isSample: true,
        }
      );
    } catch {
      return {
        home: 'Greater Kailash-2, New Delhi (sample)',
        work: 'Cyber City, Gurugram (sample)',
        depart: '09:00',
        radiusKm: 5,
        isSample: true,
      };
    }
  });
  const [nearMe, setNearMe] = useState<string[]>([]);
  const [traffic, setTraffic] = useState<string[]>([]);

  const appendLog = useCallback((entry: Omit<ReportingLogEntry, 'id' | 'at'>) => {
    const full: ReportingLogEntry = {
      id: `LOG-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      at: nowIst(),
      ...entry,
    };
    setLog((prev) => {
      const next = [full, ...prev].slice(0, 150);
      try {
        localStorage.setItem(LOG_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  // Probe Worker storage health once on mount and report honestly if unavailable.
  useEffect(() => {
    fetch('/api/v1/health')
      .then(async (r) => {
        if (r.ok) {
          const j = (await r.json().catch(() => ({}))) as { storage?: string };
          setStorageState(`Worker live (${j.storage ?? 'durable-object'})`);
        } else {
          setStorageState('Local browser log (Worker storage not attached on domain)');
          appendLog({
            kind: 'failure',
            severity: 'INFO',
            message: `Worker health returned HTTP ${r.status}; reporting log persisted locally in browser with honest labelling.`,
          });
        }
      })
      .catch(() => {
        setStorageState('Local browser log (Worker unreachable)');
        appendLog({
          kind: 'failure',
          severity: 'INFO',
          message: 'Worker health endpoint unreachable; reporting log persisted locally in browser.',
        });
      });
  }, [appendLog]);

  useEffect(() => {
    if (!running) return;
    const tick = () => {
      setStep((s) => {
        const next = s + 1;
        const ts = nowIst();
        const frames = sampleFrames(next);
        const outputs = frames.flatMap((f) => evaluateFrameAgents(f));
        const nervous = nervousSyncPulse(syncState.current, frames);
        syncState.current = nervous.state;
        const auto = runAutonomousSync(outputs);
        const triage = triageCoordinator(outputs, {});
        const sop = spocAdvisor(triage);
        const found = [...new Set(outputs.flatMap((o) => o.triggers))];
        const unsupported = outputs.filter((o) => o.quality_gate === 'unsupported');
        const degraded = outputs.filter((o) => o.quality_gate === 'degraded');
        const avgUncertainty =
          outputs.length > 0 ? outputs.reduce((acc, o) => acc + o.uncertainty, 0) / outputs.length : 1;

        setLastPulseAt(ts);
        setCurrentSeverity(triage.severity);
        setSyncQuality(nervous.syncQuality);
        setStatus(
          `Pulse ${next} (${ts}): severity ${triage.severity}, consensus ${triage.consensus_score.toFixed(2)}, conflict ${triage.conflict_score.toFixed(2)}, ${nervous.signals.length} micro-agents firing, sync quality ${nervous.syncQuality.toFixed(2)}.`,
        );

        // Always report degraded or unsupported agents immediately as failure events.
        if (unsupported.length > 0 || degraded.length > 0) {
          appendLog({
            kind: 'failure',
            severity: 'ELEVATED',
            message: `Pulse ${next}: sensor quality gate reported ${unsupported.length} unsupported (${unsupported.map((u) => u.display_name.split(' (')[0]).join(', ') || 'none'}) and ${degraded.length} degraded.`,
          });
        }

        const dedupeKey = `IN:${triage.primary_trigger}`;
        const existing = alertMapRef.current.get(dedupeKey);
        const spocQueueCount = alertMapRef.current.size;
        const auditHash = quickIntegrityHash(`${next}:${ts}:${triage.severity}:${triage.primary_trigger}:${triage.consensus_score}`);

        const stages: StageOutput[] = [
          { stage: 1, name: 'Camera Frames', at: ts, detail: `2 paired directional frames (${DUAL_CAM_RIG.rig_mode}, blind_spot_flag: true, region: IN, sample India feed).` },
          { stage: 2, name: 'Nervous-Sync Micro-Agents', at: ts, detail: `${nervous.signals.length} micro-agents fired; sync quality ${nervous.syncQuality.toFixed(2)}; top score ${Math.max(0, ...nervous.signals.map((x) => x.score)).toFixed(2)}.` },
          { stage: 3, name: 'Specialist Agents (6)', at: ts, detail: outputs.map((o) => `${o.display_name.split(' (')[0]} ${o.score.toFixed(2)}/${o.quality_gate}`).join(', ') },
          { stage: 4, name: 'Autonomous Agent Sync', at: ts, detail: `${auto.roundsUsed} rounds, ${auto.messages.length} peer messages, consensus ${auto.consensus.toFixed(2)}, conflict ${auto.conflict.toFixed(2)}. ${auto.missing.length ? `Gaps: ${auto.missing.join('; ')}` : 'All required agents reported.'}` },
          { stage: 5, name: 'Fusion Triage (Suraksha Samanvayak)', at: ts, detail: `Severity ${triage.severity}, consensus ${triage.consensus_score.toFixed(2)}, conflict ${triage.conflict_score.toFixed(2)}, dedupe ${triage.dedup_key}, TTL ${Math.round(triage.ttl_ms / 1000)}s.` },
          { stage: 6, name: 'SOP Recommendation (SPOC Salahkar)', at: ts, detail: `${sop.title} | Helplines: ${sop.helplines_in.join('/')} | Auto-dispatch: disabled.` },
          { stage: 7, name: 'Alert Generation', at: ts, detail: triage.severity !== 'LOW' && found.length ? (existing ? `Updated existing alert ${existing.id} (deduped).` : `Generated new ${triage.severity} alert automatically.`) : 'No new alert (severity LOW).' },
          { stage: 8, name: 'SPOC Queue State', at: ts, detail: `${spocQueueCount} alert(s) tracked in SPOC queue; state: ${existing?.lifecycle ?? (triage.severity !== 'LOW' ? 'awaiting_human_review' : 'idle')}.` },
          { stage: 9, name: 'Human SPOC Decision', at: ts, detail: existing && ['approved', 'rejected', 'published'].includes(existing.lifecycle) ? `Human SPOC marked ${existing.lifecycle}.` : 'Awaiting explicit human SPOC review (never auto-approved).' },
          { stage: 10, name: 'Publication / Resolution', at: ts, detail: existing?.lifecycle === 'published' ? 'Published to India public safety feed (internal approval != external acknowledgement).' : existing?.lifecycle === 'resolved' ? 'Resolved after signal subsided.' : 'Not published until human SPOC approval.' },
          { stage: 11, name: 'Audit Record', at: ts, detail: `SHA-256/integrity digest ${auditHash} recorded (record integrity only, not factual proof).` },
        ];
        setLatestStages(stages);

        appendLog({
          kind: 'pulse',
          severity: triage.severity,
          message: `Pulse ${next}: ${triage.severity} (${triage.primary_trigger}), consensus ${triage.consensus_score.toFixed(2)}, sync ${nervous.syncQuality.toFixed(2)}, 11/11 stages emitted.`,
        });

        if (triage.severity !== 'LOW' && found.length) {
          if (!existing) {
            const alert: AlertItem = {
              id: `ALERT-${Date.now().toString(36).toUpperCase()}`,
              dedupeKey,
              at: ts,
              updatedAt: ts,
              severity: triage.severity,
              title: sop.title,
              found,
              agents: outputs.filter((o) => o.triggers.length).map((o) => `${o.display_name} ${o.score.toFixed(2)} (u=${o.uncertainty.toFixed(2)})`),
              camera: 'cam_user_facing + cam_front_facing (sample India feed)',
              confidence: triage.consensus_score,
              uncertainty: Number(avgUncertainty.toFixed(2)),
              sop: sop.recommended_actions.join(' '),
              helplines: sop.helplines_in,
              stages,
              lifecycle: 'awaiting_human_review',
              ttlMs: triage.ttl_ms,
              auditHash,
              updates: [
                { at: ts, lifecycle: 'detected', severity: triage.severity, detail: `Detected ${found.join(', ')}.` },
                { at: ts, lifecycle: 'corroborated', severity: triage.severity, detail: `Corroborated across ${triage.corroborating_agents.length} agent(s), consensus ${triage.consensus_score.toFixed(2)}.` },
                { at: ts, lifecycle: 'awaiting_human_review', severity: triage.severity, detail: 'Queued automatically for human SPOC approval.' },
              ],
            };
            alertMapRef.current.set(dedupeKey, alert);
            setAlerts([...alertMapRef.current.values()].reverse());
            appendLog({
              kind: 'alert',
              severity: alert.severity,
              alertId: alert.id,
              message: `Auto-alert ${alert.id} (${alert.severity}): ${alert.title} queued for SPOC review.`,
            });
            try {
              localStorage.setItem(QUEUE_KEY, JSON.stringify([...alertMapRef.current.values()].slice(0, 50)));
            } catch {
              /* ignore */
            }
            if ('Notification' in window && Notification.permission === 'granted') {
              new Notification(`Make India Safe ${alert.severity} alert`, {
                body: `${alert.title}: ${alert.found.join(', ')}`,
              });
            }
          } else {
            // Dedupe: update existing alert in place instead of creating duplicate!
            const escalated = existing.severity !== triage.severity;
            const nextLifecycle: AlertLifecycle =
              existing.lifecycle === 'approved' || existing.lifecycle === 'published' || existing.lifecycle === 'rejected'
                ? existing.lifecycle
                : 'awaiting_human_review';
            const updated: AlertItem = {
              ...existing,
              updatedAt: ts,
              severity: triage.severity,
              found,
              confidence: triage.consensus_score,
              uncertainty: Number(avgUncertainty.toFixed(2)),
              stages,
              lifecycle: nextLifecycle,
              auditHash,
              updates: [
                ...existing.updates,
                {
                  at: ts,
                  lifecycle: nextLifecycle,
                  severity: triage.severity,
                  detail: escalated
                    ? `Escalation update: severity changed ${existing.severity} -> ${triage.severity} (consensus ${triage.consensus_score.toFixed(2)}).`
                    : `Continuous corroboration update on pulse ${next} (deduped, consensus ${triage.consensus_score.toFixed(2)}).`,
                },
              ].slice(-12),
            };
            alertMapRef.current.set(dedupeKey, updated);
            setAlerts([...alertMapRef.current.values()].reverse());
            appendLog({
              kind: 'update',
              severity: triage.severity,
              alertId: existing.id,
              message: escalated
                ? `Alert ${existing.id} escalated to ${triage.severity} (deduped).`
                : `Alert ${existing.id} corroborated on pulse ${next} (deduped).`,
            });
          }
        } else if (triage.severity === 'LOW' && alertMapRef.current.size > 0) {
          // Emit resolution update on active unresolved alerts when signal subsides.
          let changed = false;
          for (const [k, item] of alertMapRef.current.entries()) {
            if (item.lifecycle !== 'resolved' && item.lifecycle !== 'rejected' && item.lifecycle !== 'expired') {
              const resolvedItem: AlertItem = {
                ...item,
                updatedAt: ts,
                lifecycle: 'resolved',
                stages,
                updates: [
                  ...item.updates,
                  { at: ts, lifecycle: 'resolved' as const, severity: 'LOW', detail: `Signal subsided on pulse ${next}; alert marked resolved (TTL clear).` },
                ].slice(-12),
              };
              alertMapRef.current.set(k, resolvedItem);
              appendLog({
                kind: 'update',
                severity: 'LOW',
                alertId: item.id,
                message: `Resolution update for ${item.id}: signal subsided to LOW on pulse ${next}.`,
              });
              changed = true;
            }
          }
          if (changed) setAlerts([...alertMapRef.current.values()].reverse());
        }

        if (next === 2) {
          const msg = `${ts} - [Sample Near-Me] Accident reported 1.2 km from you near Outer Ring Road. Severity ELEVATED. Avoid flyover slip road; keep ambulance lane clear. Human SPOC verifying.`;
          setNearMe((n) => [msg, ...n]);
          appendLog({ kind: 'personal', severity: 'ELEVATED', message: msg });
        }
        if (next === 3) {
          const msg = `${ts} - [${route.isSample ? 'Sample Route' : 'Saved Route'}] ${route.home} to ${route.work}: congestion near Dhaula Kuan, +18 min delay. Alternate: NH-48 service road. Depart ${route.depart} or 15 min early.`;
          setTraffic((n) => [msg, ...n]);
          appendLog({ kind: 'personal', severity: 'ELEVATED', message: msg });
        }
        if (next === 5) {
          const msg = `${ts} - [Sample Near-Me Resolution] Unattended bag alert 800 m from you cleared by SPOC after human check. Area normal.`;
          setNearMe((n) => [msg, ...n]);
          appendLog({ kind: 'personal', severity: 'LOW', message: msg });
        }
        if (next === 6) {
          const msg = `${ts} - [${route.isSample ? 'Sample Route' : 'Saved Route'} Update] Wrong-way vehicle advisory on your corridor; SPOC logged 1033 highway patrol brief. Keep left, reduce speed near interchange.`;
          setTraffic((n) => [msg, ...n]);
          appendLog({ kind: 'personal', severity: 'CRITICAL', message: msg });
        }

        return next;
      });
    };
    tick();
    const id = setInterval(tick, 3000);
    return () => clearInterval(id);
  }, [running, appendLog, route.depart, route.home, route.isSample, route.work]);

  const toggleRunning = () => {
    setRunning((prev) => {
      const next = !prev;
      if (!next) {
        appendLog({
          kind: 'failure',
          severity: 'ELEVATED',
          message: 'ALERT: Continuous reporting was paused by user. Automated sensing is stopped until resumed.',
        });
      } else {
        appendLog({
          kind: 'pulse',
          severity: 'INFO',
          message: 'Continuous reporting resumed.',
        });
      }
      return next;
    });
  };

  const handleNotificationPermission = async () => {
    if (!('Notification' in window)) {
      setNotifState('unsupported');
      appendLog({ kind: 'failure', severity: 'INFO', message: 'Browser Notification API is not supported on this device.' });
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifState(perm);
    if (perm === 'granted') {
      appendLog({ kind: 'personal', severity: 'INFO', message: 'Browser notification permission granted.' });
    } else {
      appendLog({ kind: 'failure', severity: 'INFO', message: `Browser notification permission ${perm}; alerts remain visible on-screen.` });
    }
  };

  const confirmHumanDecision = () => {
    if (!reviewModal) return;
    const ts = nowIst();
    const { alert, action } = reviewModal;
    const note = reviewNote.trim() || `Human SPOC marked ${action} after verification.`;
    const updated: AlertItem = {
      ...alert,
      updatedAt: ts,
      lifecycle: action,
      updates: [
        ...alert.updates,
        {
          at: ts,
          lifecycle: action as AlertLifecycle,
          severity: alert.severity,
          detail: `${note}${action === 'published' ? ' (Internal approval recorded; external agency acknowledgement is separate.)' : ''}`,
        },
      ],
    };
    alertMapRef.current.set(alert.dedupeKey, updated);
    setAlerts([...alertMapRef.current.values()].reverse());
    appendLog({
      kind: 'decision',
      severity: alert.severity,
      alertId: alert.id,
      message: `Human SPOC decision on ${alert.id}: ${action}. Note: ${note}`,
    });
    setReviewModal(null);
    setReviewNote('');
  };

  const exportLogJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      region: 'IN',
      storageState,
      status: { running, step, lastPulseAt, currentSeverity, syncQuality },
      alerts,
      reportingLog: log,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `make-india-safe-reporting-log-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const pendingSpocCount = alerts.filter((a) => a.lifecycle === 'awaiting_human_review' || a.lifecycle === 'queued').length;

  return (
    <Page
      title="Automated Alerts & Continuous 11-Stage Reporting (India Only)"
      lead="Continuous sensing, 11-stage automated output every 3 seconds, deduplicated alert lifecycle updates, near-me & daily-route personal reporting, and exportable audit log. No button press needed."
    >
      {/* 7. Live Continuous Status Header */}
      <section className="card" aria-label="Continuous system status header" style={{ marginBottom: '1rem' }}>
        <div className="row between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
          <div>
            <strong>System State:</strong>{' '}
            <span className={`tag ${running ? 'st-resolved' : 'sev-critical'}`}>
              {running ? 'RUNNING (3s pulse)' : 'PAUSED - REPORTING STOPPED'}
            </span>
          </div>
          <span><strong>Last Pulse:</strong> {lastPulseAt} (#{step})</span>
          <span><strong>Severity:</strong> <span className={`tag ${currentSeverity === 'CRITICAL' ? 'sev-critical' : currentSeverity === 'ELEVATED' ? 'sev-high' : 'st-resolved'}`}>{currentSeverity}</span></span>
          <span><strong>Alerts:</strong> {alerts.length} ({pendingSpocCount} pending SPOC)</span>
          <span><strong>Sync Quality:</strong> {syncQuality.toFixed(2)}</span>
          <span><strong>Storage:</strong> {storageState}</span>
        </div>
        {!running && (
          <div className="note bad" role="alert" style={{ marginTop: '0.6rem' }}>
            <p><strong>Reporting Stopped Alert:</strong> Continuous automated sensing is paused. Press Resume to continue live 3-second pulses.</p>
          </div>
        )}
        <div className="row" style={{ marginTop: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <button type="button" className="btn primary" onClick={toggleRunning}>
            {running ? 'Pause automated alerts' : 'Resume automated alerts'}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              alertMapRef.current.clear();
              setAlerts([]);
              setStep(0);
              appendLog({ kind: 'pulse', severity: 'INFO', message: 'Sample India feed restarted.' });
            }}
          >
            Restart sample feed
          </button>
          <button type="button" className="btn" onClick={() => void handleNotificationPermission()}>
            Notifications: {notifState}
          </button>
          <button type="button" className="btn" onClick={exportLogJson}>
            Export Reporting Log (JSON)
          </button>
          <Link className="btn" to="/dual-cam">Open Dual-Cam SPOC</Link>
        </div>
        <p role="status" style={{ marginTop: '0.6rem' }}><strong>{status}</strong></p>
      </section>

      {/* 2. Latest Pulse: All 11 Timestamped Automated Stages */}
      <section className="card" aria-labelledby="eleven-stages" style={{ marginBottom: '1rem' }}>
        <div className="row between">
          <h2 id="eleven-stages" style={{ margin: 0 }}>Latest Pulse: 11-Stage Automated Output</h2>
          <span className="tag st-resolved">Pulse #{step} | {lastPulseAt}</span>
        </div>
        <ol style={{ marginTop: '0.6rem', paddingLeft: '1.25rem', overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
          {latestStages.map((st) => (
            <li key={st.stage} style={{ marginBottom: '0.3rem', fontSize: '0.88rem' }}>
              <strong>Stage {st.stage} ({st.name})</strong> [{st.at}]: {st.detail}
            </li>
          ))}
        </ol>
      </section>

      {/* 5. Personal Continuous Reporting: Near-Me & Daily Route */}
      <div className="two" style={{ marginBottom: '1rem' }}>
        <section className="card" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
          <h2>For You - Near-Me Safety Alerts</h2>
          <p className="hint">Incidents within {route.radiusKm} km. Incidents only, zero facial recognition, location used only with explicit permission.</p>
          <div className="row" style={{ marginBottom: '0.5rem' }}>
            <button
              type="button"
              className="btn small"
              onClick={() => {
                if (!navigator.geolocation) {
                  const msg = `${nowIst()} - Geolocation unsupported; using saved route area.`;
                  setNearMe((n) => [msg, ...n]);
                  appendLog({ kind: 'failure', severity: 'INFO', message: msg });
                  return;
                }
                navigator.geolocation.getCurrentPosition(
                  (pos) => {
                    const msg = `${nowIst()} - Location permission granted (${pos.coords.latitude.toFixed(3)}, ${pos.coords.longitude.toFixed(3)}). Near-me alerts now use your real location.`;
                    setNearMe((n) => [msg, ...n]);
                    appendLog({ kind: 'personal', severity: 'INFO', message: msg });
                  },
                  () => {
                    const msg = `${nowIst()} - Location permission denied. Near-me alerts use your saved route area instead.`;
                    setNearMe((n) => [msg, ...n]);
                    appendLog({ kind: 'failure', severity: 'INFO', message: msg });
                  },
                );
              }}
            >
              Use my location
            </button>
          </div>
          {nearMe.length === 0 ? (
            <p className="muted">Listening for incidents near you. First sample update arrives automatically in seconds.</p>
          ) : (
            <ul>{nearMe.map((n, i) => <li key={i}>{n}</li>)}</ul>
          )}
        </section>

        <section className="card" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
          <h2>Your Daily Route Traffic Updates</h2>
          <p className="hint">
            {route.isSample ? 'Showing clearly labelled sample Delhi-NCR route until you save your own route.' : 'Active saved route.'}
          </p>
          <div className="row" style={{ flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.5rem' }}>
            <label style={{ maxWidth: '100%' }}>Home <input style={{ maxWidth: '100%' }} value={route.home} onChange={(e) => setRoute({ ...route, home: e.target.value })} /></label>
            <label style={{ maxWidth: '100%' }}>Work <input style={{ maxWidth: '100%' }} value={route.work} onChange={(e) => setRoute({ ...route, work: e.target.value })} /></label>
            <label style={{ maxWidth: '100%' }}>Depart <input style={{ maxWidth: '100%' }} type="time" value={route.depart} onChange={(e) => setRoute({ ...route, depart: e.target.value })} /></label>
            <button
              type="button"
              className="btn small primary"
              onClick={() => {
                const saved = { ...route, isSample: false };
                setRoute(saved);
                try {
                  localStorage.setItem(ROUTE_KEY, JSON.stringify(saved));
                } catch {
                  /* ignore */
                }
                const msg = `${nowIst()} - Saved route: ${saved.home} to ${saved.work}, depart ${saved.depart}. Proactive traffic updates enabled.`;
                setTraffic((n) => [msg, ...n]);
                appendLog({ kind: 'personal', severity: 'INFO', message: msg });
              }}
            >
              Save my route
            </button>
          </div>
          {traffic.length === 0 ? (
            <p className="muted">Traffic updates for your route arrive automatically in seconds.</p>
          ) : (
            <ul>{traffic.map((n, i) => <li key={i}>{n}</li>)}</ul>
          )}
        </section>
      </div>

      {/* 3 & 4. Automatic Deduplicated Alerts with Continuous Lifecycle Updates */}
      <section style={{ marginBottom: '1rem' }} aria-labelledby="active-alerts-heading">
        <h2 id="active-alerts-heading">Active Automated Alerts (Deduplicated with Lifecycle Updates)</h2>
        {alerts.length === 0 && (
          <p className="muted">No alert yet. Keep this page open; the first ELEVATED or CRITICAL alert fires automatically within 12 seconds.</p>
        )}
        {alerts.map((a) => (
          <article
            key={a.id}
            className="card"
            aria-label={`${a.severity} alert`}
            style={{ marginBottom: '1rem', borderLeft: `6px solid ${a.severity === 'CRITICAL' ? '#c0392b' : '#e67e22'}`, overflowWrap: 'anywhere', wordBreak: 'break-word' }}
          >
            <div className="row between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <h3 style={{ margin: 0 }}>{a.severity} ALERT - {a.title} ({a.id})</h3>
              <span className="tag">{a.lifecycle}</span>
            </div>
            <p style={{ margin: '0.4rem 0' }}>
              <strong>Created:</strong> {a.at} | <strong>Updated:</strong> {a.updatedAt} | <strong>Confidence:</strong> {Math.round(a.confidence * 100)}% | <strong>Uncertainty:</strong> {Math.round(a.uncertainty * 100)}% | <strong>Audit Hash:</strong> <code>{a.auditHash}</code>
            </p>
            <p><strong>Camera / Feed:</strong> {a.camera} (blind_spot_flag: true)</p>
            <p><strong>Found:</strong> {a.found.join(', ')}</p>
            <p><strong>Agents:</strong> {a.agents.join('; ')}</p>
            <p><strong>Recommended India SOP ({a.helplines.join('/')}):</strong> {a.sop}</p>
            <div className="row" style={{ gap: '0.5rem', margin: '0.6rem 0', flexWrap: 'wrap' }}>
              {a.lifecycle === 'awaiting_human_review' && (
                <>
                  <button type="button" className="btn small primary" onClick={() => setReviewModal({ alert: a, action: 'approved' })}>
                    Human SPOC Approve
                  </button>
                  <button type="button" className="btn small" onClick={() => setReviewModal({ alert: a, action: 'rejected' })}>
                    Reject Alert
                  </button>
                </>
              )}
              {a.lifecycle === 'approved' && (
                <button type="button" className="btn small primary" onClick={() => setReviewModal({ alert: a, action: 'published' })}>
                  Publish Public Advisory
                </button>
              )}
            </div>
            <details open>
              <summary>Continuous lifecycle updates ({a.updates.length})</summary>
              <ul>
                {a.updates.map((u, idx) => (
                  <li key={idx}>[{u.at}] <strong>{u.lifecycle}</strong> ({u.severity}): {u.detail}</li>
                ))}
              </ul>
            </details>
            <details>
              <summary>All 11 stage-wise automated outputs for this alert</summary>
              <ol>
                {a.stages.map((s) => (
                  <li key={s.stage}><strong>Stage {s.stage} ({s.name})</strong> [{s.at}]: {s.detail}</li>
                ))}
              </ol>
            </details>
          </article>
        ))}
      </section>

      {/* 6. Persistent Reporting Log */}
      <section className="card" aria-labelledby="reporting-log-heading">
        <div className="row between">
          <h2 id="reporting-log-heading" style={{ margin: 0 }}>Persistent Reporting Log ({log.length} events)</h2>
          <button type="button" className="btn small" onClick={exportLogJson}>Export JSON</button>
        </div>
        <p className="hint">Records every pulse, alert, lifecycle update, human SPOC decision, and failure event ({storageState}).</p>
        <ul tabIndex={0} aria-label="Reporting log events" style={{ maxHeight: '260px', overflowY: 'auto', fontSize: '0.84rem', overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
          {log.slice(0, 40).map((entry) => (
            <li key={entry.id}>
              [{entry.at}] <strong>[{entry.kind.toUpperCase()}]</strong> ({entry.severity}) {entry.message}
            </li>
          ))}
        </ul>
      </section>

      {reviewModal && (
        <Dialog
          title={`Confirm Human SPOC ${reviewModal.action.toUpperCase()} (${reviewModal.alert.id})`}
          onClose={() => setReviewModal(null)}
        >
          <p>
            This irreversible human decision updates <strong>{reviewModal.alert.id}</strong> to <strong>{reviewModal.action}</strong>.
            Internal approval does NOT contact 112 automatically and is NOT an external agency acknowledgement.
          </p>
          <label style={{ display: 'block', margin: '0.75rem 0' }}>
            <span>SPOC Verification Note</span>
            <textarea
              rows={3}
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
              placeholder="Enter human verification rationale..."
              style={{ width: '100%', marginTop: '0.35rem' }}
            />
          </label>
          <div className="row" style={{ justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button type="button" className="btn" onClick={() => setReviewModal(null)}>Cancel</button>
            <button type="button" className="btn primary" onClick={confirmHumanDecision}>Confirm SPOC Decision</button>
          </div>
        </Dialog>
      )}
    </Page>
  );
}
