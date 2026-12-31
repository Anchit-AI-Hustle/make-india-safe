import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { analyse } from '@mis/engine';
import { loadModels, openFile } from '@mis/engine/browser';
import { EVENT_TYPES, type EngineEvent } from '@mis/engine/contract';
import { api } from './api.ts';
import { Page, Sev } from './ui.tsx';

interface ZoneMetrics {
  upper: number;   // Head / expression / lip-activity region motion (0-100)
  torso: number;   // Arms / physical action kinetics (0-100)
  lower: number;   // Stance / movement / crowd flow (0-100)
  risk: number;    // Composite early-warning score (0-100)
  signal: string;
}

const BEHAVIOR_PILLARS = [
  {
    name: 'Body Movements & Posture Kinetics',
    status: 'Active On-Device',
    tone: 'st-resolved',
    detail: 'Tracks kinetic energy spikes, sudden posture collapse (fallen person), rapid approach/chase velocity, and zone dwell-time loitering.',
  },
  {
    name: 'Physical Actions & Crowd Interactions',
    status: 'Active On-Device',
    tone: 'st-resolved',
    detail: 'Uses D-FINE object detection and temporal tracking to flag altercations, sudden crowd surges, perimeter intrusion, and road hazards.',
  },
  {
    name: 'Expression & Distress Cues',
    status: 'Human-Gated Assist',
    tone: 'test',
    detail: 'Flags upper-body/facial agitation and panic gestures for human operator inspection. Zero facial recognition and zero biometric identity storage.',
  },
  {
    name: 'Lip-Movement & Vocal Altercation Cues',
    status: 'Human-Gated Assist',
    tone: 'test',
    detail: 'Combines visual speech/head agitation with optional YAMNet acoustic shouting/screaming detection. Silent lip-reading never triggers automated action.',
  },
] as const;

export function BehaviorAiPage() {
  const go = useNavigate();
  const [liveOn, setLiveOn] = useState(false);
  const [camErr, setCamErr] = useState('');
  const [sensitivity, setSensitivity] = useState(60);
  const [metrics, setMetrics] = useState<ZoneMetrics>({ upper: 0, torso: 0, lower: 0, risk: 0, signal: 'Standby' });
  const [history, setHistory] = useState<number[]>(Array(32).fill(0));
  const [log, setLog] = useState<string[]>(['Behavioral Kinetics & Threat Anticipation Engine ready (on-device, zero biometric profiling).']);
  const [escalateMsg, setEscalateMsg] = useState('');

  // File AI analysis state
  const [file, setFile] = useState<File | null>(null);
  const [withAudio, setWithAudio] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState('');
  const [fileErr, setFileErr] = useState('');
  const [events, setEvents] = useState<EngineEvent[] | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const workCanvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const prevFrameRef = useRef<Uint8ClampedArray | null>(null);
  const sensRef = useRef(sensitivity);
  sensRef.current = sensitivity;

  const stopLive = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    prevFrameRef.current = null;
    setLiveOn(false);
    setMetrics({ upper: 0, torso: 0, lower: 0, risk: 0, signal: 'Standby' });
  };

  useEffect(() => () => stopLive(), []);

  useEffect(() => {
    if (!liveOn) return;
    let raf = 0;
    let lastSample = 0;
    let lastAlertAt = 0;

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - lastSample < 160) return;
      lastSample = now;
      const v = videoRef.current;
      const cv = workCanvasRef.current;
      if (!v || !cv || v.videoWidth === 0) return;
      const w = 160, h = 120;
      if (cv.width !== w) { cv.width = w; cv.height = h; }
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(v, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h).data;
      const prev = prevFrameRef.current;
      prevFrameRef.current = new Uint8ClampedArray(data);
      if (!prev) return;

      const mult = 0.6 + (sensRef.current / 100) * 1.4;
      let upSum = 0, midSum = 0, lowSum = 0;
      const third = Math.floor(h / 3);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const diff = (Math.abs(data[i]! - prev[i]!) + Math.abs(data[i + 1]! - prev[i + 1]!) + Math.abs(data[i + 2]! - prev[i + 2]!)) / 3;
          if (diff > 18) {
            if (y < third) upSum += diff;
            else if (y < third * 2) midSum += diff;
            else lowSum += diff;
          }
        }
      }
      const norm = (s: number) => Math.min(100, Math.round((s / (w * third * 22)) * 100 * mult));
      const upper = norm(upSum);
      const torso = norm(midSum);
      const lower = norm(lowSum);
      const risk = Math.min(100, Math.round(torso * 0.5 + upper * 0.25 + lower * 0.25));

      let signal = 'Normal ambient movement';
      if (torso >= 65 && upper >= 45) signal = 'HIGH: Rapid upper-body & action surge (possible altercation/distress)';
      else if (torso >= 55) signal = 'ELEVATED: Sudden physical action / arm-motion spike';
      else if (upper >= 55) signal = 'NOTICE: High facial/head & speech-activity agitation (human review)';
      else if (lower >= 60) signal = 'ELEVATED: Rapid approach / crowd movement surge';

      setMetrics({ upper, torso, lower, risk, signal });
      setHistory((prevH) => [...prevH.slice(1), risk]);

      if (risk >= 60 && now - lastAlertAt > 4000) {
        lastAlertAt = now;
        const ts = new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false });
        setLog((prevL) => [`${ts} IST | RISK ${risk}/100 | ${signal}`, ...prevL.slice(0, 9)]);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [liveOn]);

  const startLive = async () => {
    setCamErr('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      streamRef.current = stream;
      setLiveOn(true);
      setTimeout(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      }, 40);
      setLog((l) => [`${new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false })} IST | Live behavioral kinetics scanner started.`, ...l]);
    } catch {
      setCamErr('Could not access camera. Check browser camera permission or upload a video clip below.');
    }
  };

  const escalateToControl = async () => {
    setEscalateMsg('Creating operator-review incident in Control Room...');
    try {
      const r = await api.post<{ id: string; ref?: string }>('/incidents', {
        category: 'assault',
        severity: metrics.risk >= 70 ? 'critical' : 'high',
        origin: 'analysis',
        place: 'Live Behavioral Kinetics Feed (India Command)',
        summary: `Anticipatory behavioral alert (Risk ${metrics.risk}/100): ${metrics.signal}. Upper=${metrics.upper}%, Action=${metrics.torso}%, Movement=${metrics.lower}%. Requires human verification.`,
        lat: 28.5417,
        lon: 77.2387,
      });
      setEscalateMsg(`Escalated to Control Room (${r.ref || r.id}). Opening incident for human verification...`);
      setTimeout(() => go(`/control/incidents/${r.id}`), 700);
    } catch (e) {
      setEscalateMsg(e instanceof Error ? e.message : 'Sign in to Staff Control Room first to escalate incidents.');
    }
  };

  const runClipAnalysis = async () => {
    if (!file) return;
    setBusy(true); setFileErr(''); setEvents(null); setProgress(0);
    try {
      setStage(withAudio ? 'Loading on-device D-FINE + DINOv2 + YAMNet vocal distress models...' : 'Loading on-device D-FINE + DINOv2 models...');
      const models = await loadModels(`${location.origin}/engine/v1/`, { audio: withAudio }, (s) => setProgress(Math.round(s * 50)));
      setStage('Opening local video/picture...');
      const src = await openFile(file);
      try {
        setStage('Analysing actions, movement trajectories, and acoustic cues locally...');
        const res = await analyse(src, models, { scene: { zones: [] }, audio: withAudio, sampleFps: 4 }, (p) => {
          const share = p.durationS ? p.t / p.durationS : 0;
          setProgress(50 + Math.round(share * 50));
        });
        setEvents(res.events);
        setStage(`Analysis complete (${models.runtime}). ${res.events.length} observable event(s) flagged for human review.`);
      } finally {
        src.close();
      }
    } catch (e) {
      setFileErr(e instanceof Error ? e.message : 'Clip analysis failed.');
      setStage('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page
      title="Behavioral & Threat-Anticipation AI"
      lead="On-device body-movement kinetics, physical action detection, vocal/distress cues, and human-gated crime anticipation without facial recognition."
    >
      <p className="note warn">
        <strong>Lawful &amp; Scientific Safeguard (Article 21):</strong> This console analyses observable physical actions, body-movement kinetics, and optional vocal-distress audio cues on-device to alert human operators early. It performs <strong>no facial recognition</strong>, stores <strong>no biometric identity</strong>, and never triggers automated enforcement without human verification.
      </p>

      <div className="cards">
        {BEHAVIOR_PILLARS.map((p) => (
          <section key={p.name} className="card">
            <div className="row between">
              <strong>{p.name}</strong>
              <span className={`tag ${p.tone}`}>{p.status}</span>
            </div>
            <p className="hint">{p.detail}</p>
          </section>
        ))}
      </div>

      <div className="two">
        <section className="card">
          <div className="row between">
            <h2>Live Camera Behavioral Kinetics Scanner</h2>
            <span className={`tag ${metrics.risk >= 60 ? 'st-new' : 'st-resolved'}`}>RISK {metrics.risk}/100</span>
          </div>
          <div className="row">
            {!liveOn
              ? <button type="button" className="btn primary" onClick={() => void startLive()}>Start Live Kinetics Camera</button>
              : <button type="button" className="btn danger" onClick={stopLive}>Stop Camera</button>}
            <button type="button" className="btn" onClick={() => void escalateToControl()}>Escalate to Control Room</button>
          </div>
          {camErr && <p className="note bad" role="alert">{camErr}</p>}
          {escalateMsg && <p className="note good" role="status">{escalateMsg}</p>}
          {liveOn && <video ref={videoRef} autoPlay playsInline muted className="live" />}
          <canvas ref={workCanvasRef} style={{ display: 'none' }} aria-hidden="true" />

          <div className="field">
            <label htmlFor="bh-sens">Motion &amp; action sensitivity: {sensitivity}%</label>
            <input id="bh-sens" type="range" min={20} max={100} step={5} value={sensitivity} onChange={(e) => setSensitivity(Number(e.target.value))} />
          </div>

          <dl className="facts">
            <dt>Upper / Expression &amp; Lip-Activity Cue</dt><dd>{metrics.upper}%</dd>
            <dt>Torso &amp; Arms / Physical Action</dt><dd>{metrics.torso}%</dd>
            <dt>Lower / Stance &amp; Crowd Movement</dt><dd>{metrics.lower}%</dd>
            <dt>Current Assessment</dt><dd><strong>{metrics.signal}</strong></dd>
          </dl>

          <figure className="bars">
            <svg viewBox="0 0 320 74" role="img" aria-label="Live behavioral motion risk timeline">
              {history.map((v, i) => {
                const h = Math.max(2, (v / 100) * 64);
                return <rect key={i} x={i * 10 + 1} y={68 - h} width={8} height={h} rx="1" />;
              })}
              <line x1="0" x2="320" y1="68.5" y2="68.5" />
            </svg>
          </figure>
          <pre aria-label="Behavioral event log">{log.join('\n')}</pre>
        </section>

        <section className="card">
          <h2>Recorded Video &amp; Vocal Distress AI Analysis</h2>
          <p className="hint">Runs D-FINE + DINOv2 + optional YAMNet audio distress detection (shouting, screaming, impact) locally on your device.</p>
          <div className="field">
            <label htmlFor="bh-file">Upload video or image clip</label>
            <input id="bh-file" type="file" accept="video/*,image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </div>
          <label className="check">
            <input type="checkbox" checked={withAudio} onChange={(e) => setWithAudio(e.target.checked)} />
            <span>Include YAMNet vocal distress / shouting / impact audio cues</span>
          </label>
          <div className="row">
            <button type="button" className="btn primary" disabled={!file || busy} onClick={() => void runClipAnalysis()}>
              {busy ? 'Analysing locally...' : 'Run Behavioral & Audio AI'}
            </button>
          </div>
          {busy && <progress max={100} value={progress} />}
          {stage && <p className="hint" role="status">{stage}</p>}
          {fileErr && <p className="note bad" role="alert">{fileErr}</p>}
          {events && (
            events.length === 0
              ? <p className="note good">No observable threat or distress events detected above threshold.</p>
              : <ul className="lines">
                  {events.map((ev, idx) => (
                    <li key={`${ev.type}-${idx}`}>
                      <div>
                        <span className="row"><Sev of={EVENT_TYPES[ev.type].severity} /><strong>{ev.label}</strong></span>
                        <p>{ev.explanation}</p>
                      </div>
                      <small>{Math.round(ev.confidence * 100)}% | {ev.startS.toFixed(1)}s</small>
                    </li>
                  ))}
                </ul>
          )}
        </section>
      </div>
    </Page>
  );
}
