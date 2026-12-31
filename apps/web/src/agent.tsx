import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { api, ApiError } from './api.ts';
import { Dialog, Page } from './ui.tsx';

export interface AgentCitation {
  id: string;
  label: string;
  detail: string;
}

export interface AgentAssessmentSnapshot {
  sourceName?: string;
  sha256?: string | null;
  events: { type: string; label?: string; confidence: number; startS?: number; endS?: number; explanation?: string }[];
}

const LOCAL_ACCURACY = {
  detector: 'D-FINE nano (COCO val2017, 600 images): AP 38.6%, AP50 56.1%, median 62 ms on 4 threads. Covers person, bicycle, car, motorcycle, bus, truck, dog, cow, backpack, handbag, suitcase.',
  fire: 'Fire head (FASDD held-out n=900, threshold 0.50): precision 87.7%, recall 94.5%, AUC 0.986, ordinary road photo false-alarm rate 1.7%.',
  smoke: 'Smoke head (FASDD held-out n=900, threshold 0.50): precision 81.5%, recall 95.4%, AUC 0.981, ordinary road photo false-alarm rate 0.0%.',
  crash: 'Collision head (45 unseen CCTV clips, threshold 0.66): recall 76.0%, precision 55.9%, clip false-alarm rate 75.0% (15 false alarms across 20 ordinary traffic clips). Marked experimental; requires human video review.',
  altercation: 'Altercation head (threshold 0.677): mixed clips precision 93.4% / recall 83.6%; UCF CCTV-only precision 87.5% / recall 35.9%; bus violence split precision 72.6% / recall 43.6%.',
};

const LOCAL_LEGAL = {
  mvAct: 'MV Act Sec 184 covers dangerous/wrong-way driving (up to Rs 5,000); Sec 122/177 covers road obstruction (Rs 1,500); Sec 128/129/194D covers triple riding and no helmet (Rs 1,000 to Rs 2,000).',
  bns: 'BNS Sec 281 covers rash driving endangering human life; BNS Sec 304 covers snatching. Police FIRs require human officer verification.',
  bsa63: 'Bharatiya Sakshya Adhiniyam (BSA) Sec 63 requires electronic evidence to preserve raw original hash integrity (SHA-256 of unwatermarked bytes), timestamp, device/camera identity, and a signed chain-of-custody certificate by a responsible person.',
  article21: 'Under Article 21 (Puttaswamy judgment), blanket suspicionless X-ray or biometric scanning must pass legality, necessity, and proportionality. Make India Safe does not identify individuals or automate enforcement.',
  emergency: 'Make India Safe does NOT replace 112 and cannot dispatch police, fire, or ambulance automatically. Always dial 112 (All Emergencies), 100 (Police), 101 (Fire), 108 (Ambulance), 1098 (Childline), or 1930 (Cyber Crime).',
};

const LOCAL_EMERGENCY_RE = [
  /\b(call\s*112|help\s*me|bleeding|unconscious|not\s+breathing|heart\s+attack|stabbing|gunshot|shooting|active\s+fire|house\s+on\s+fire|car\s+on\s+fire|accident\s+just\s+happened|crash\s+right\s+now|being\s+attacked|assault\s+now|kidnap|bomb\s+threat|drowning|trapped)\b/i,
  /\b(bachao|aag\s+lagi|khoon|behosh|accident\s+hua|madad\s+karo|police\s+bulao|ambulance\s+bulao)\b/i,
];

function localGroundedReply(
  question: string,
  language: 'en-IN' | 'hi-IN',
  snapshot?: AgentAssessmentSnapshot | null,
): { reply: string; citations: AgentCitation[]; emergencyFlag: boolean; suggestedActions: string[]; provider: string } {
  const q = question.toLowerCase();
  const isHindi = language.startsWith('hi');
  const emergencyFlag = LOCAL_EMERGENCY_RE.some((re) => re.test(question));
  const citations: AgentCitation[] = [];
  const suggestedActions: string[] = [];
  const parts: string[] = [];

  if (emergencyFlag) {
    parts.push(
      isHindi
        ? 'Aapatkalin sthiti me turant 112 (sabhi aapatkal), 108 (ambulance), ya 101 (fire) par call karein. Make India Safe aapatkalin sevaon ko apne aap dispatch nahi karta.'
        : 'URGENT: If anyone is in immediate danger, dial 112 (All Emergencies), 108 (Ambulance), or 101 (Fire) right now. Make India Safe cannot dispatch emergency services automatically.',
    );
    citations.push({ id: 'policy-112', label: '112 ERSS Policy', detail: LOCAL_LEGAL.emergency });
    suggestedActions.push('Call 112 immediately', 'Call 108 for ambulance', 'Move to a safe location');
  }

  if (/\b(bsa|63|admissible|court|evidence|hash|sha|certificate|fir|efir)\b/i.test(q)) {
    parts.push(LOCAL_LEGAL.bsa63);
    citations.push({ id: 'bsa-63', label: 'BSA Sec 63', detail: LOCAL_LEGAL.bsa63 });
    suggestedActions.push('How accurate are the AI detectors?', 'What are MV Act Sec 184 rules?');
  } else if (/\b(false|accura\w*|recall|precision|trust|reliable|confidence|score|model|detector\w*|benchmark|eval|why|flag)\b/i.test(q)) {
    if (snapshot && snapshot.events.length > 0) {
      const top = snapshot.events[0]!;
      parts.push(`Local assessment found ${snapshot.events.length} event(s), led by ${top.label ?? top.type} (model score ${Math.round(top.confidence * 100)}/100): ${top.explanation ?? 'Detected on-device.'}`);
    }
    let matchedHead = false;
    if (/\b(crash|collision)\b/i.test(q)) {
      parts.push(LOCAL_ACCURACY.crash);
      citations.push({ id: 'eval-crash', label: 'Crash Eval', detail: LOCAL_ACCURACY.crash });
      matchedHead = true;
    }
    if (/\bfire\b/i.test(q)) {
      parts.push(LOCAL_ACCURACY.fire);
      citations.push({ id: 'eval-fire', label: 'Fire Eval', detail: LOCAL_ACCURACY.fire });
      matchedHead = true;
    }
    if (/\bsmoke\b/i.test(q)) {
      parts.push(LOCAL_ACCURACY.smoke);
      citations.push({ id: 'eval-smoke', label: 'Smoke Eval', detail: LOCAL_ACCURACY.smoke });
      matchedHead = true;
    }
    if (/\b(fight|altercation|assault)\b/i.test(q)) {
      parts.push(LOCAL_ACCURACY.altercation);
      citations.push({ id: 'eval-alt', label: 'Altercation Eval', detail: LOCAL_ACCURACY.altercation });
      matchedHead = true;
    }
    if (!matchedHead) {
      parts.push(`${LOCAL_ACCURACY.detector}\n\n${LOCAL_ACCURACY.fire}\n\n${LOCAL_ACCURACY.smoke}\n\n${LOCAL_ACCURACY.crash}`);
      citations.push(
        { id: 'eval-det', label: 'Detector Eval', detail: LOCAL_ACCURACY.detector },
        { id: 'eval-fire', label: 'Fire & Smoke Eval', detail: `${LOCAL_ACCURACY.fire} ${LOCAL_ACCURACY.smoke}` },
        { id: 'eval-crash', label: 'Crash Eval (Experimental)', detail: LOCAL_ACCURACY.crash },
      );
    }
    suggestedActions.push('Explain BSA Sec 63 digital evidence', 'What are MV Act Sec 184 rules?', 'Explain Article 21 X-Ray limits');
  } else if (/\b(law|legal|section|mv act|challan|fine|bns|penalty|punishment|184|281|304)\b/i.test(q)) {
    parts.push(`${LOCAL_LEGAL.mvAct}\n\n${LOCAL_LEGAL.bns}`);
    citations.push({ id: 'mv-bns', label: 'MV Act & BNS', detail: `${LOCAL_LEGAL.mvAct} ${LOCAL_LEGAL.bns}` });
    suggestedActions.push('Explain BSA Sec 63 digital evidence', 'How accurate are the AI detectors?');
  } else if (/\b(x-?ray|xray|thermal|privacy|article 21|puttaswamy|sensor|camera)\b/i.test(q)) {
    parts.push(LOCAL_LEGAL.article21);
    citations.push({ id: 'art-21', label: 'Article 21', detail: LOCAL_LEGAL.article21 });
    suggestedActions.push('Explain BSA Sec 63 digital evidence', 'How accurate are the AI detectors?');
  } else {
    parts.push(
      isHindi
        ? 'Make India Safe Assessment Agent taiyaar hai. Aap AI detector accuracy, BSA Sec 63 digital evidence, MV Act Sec 184 / BNS rules, Article 21 privacy limits, ya safety guides ke baare mein pooch sakte hain. Aapatkal me turant 112 dial karein.'
        : 'Make India Safe Assessment Agent is ready. Ask about D-FINE/DINOv2 AI detector accuracy, BSA Sec 63 digital evidence hashes, MV Act Sec 184 / BNS legal sections, or Article 21 X-ray privacy limits. For active emergencies, always dial 112.',
    );
    citations.push({ id: 'policy-112', label: 'Safety Boundary', detail: LOCAL_LEGAL.emergency });
    suggestedActions.push('How accurate are the AI detectors?', 'Explain BSA Sec 63 digital evidence', 'What are MV Act Sec 184 rules?');
  }

  return { reply: parts.join('\n\n'), citations, emergencyFlag, suggestedActions, provider: 'grounded-local' };
}

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: AgentCitation[];
  emergencyFlag?: boolean;
  provider?: string;
  suggestedActions?: string[];
  at: number;
}

type AgentMode = 'chat' | 'talk' | 'call';
type CallState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'held' | 'ended';

interface SpeechRecLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecLike) | null {
  const w = window as unknown as Record<string, unknown>;
  return (w['SpeechRecognition'] ?? w['webkitSpeechRecognition'] ?? null) as (new () => SpeechRecLike) | null;
}

function pickVoice(lang: 'en-IN' | 'hi-IN'): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const list = window.speechSynthesis.getVoices();
  const prefix = lang.slice(0, 2).toLowerCase();
  return (
    list.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ??
    list.find((v) => v.lang.toLowerCase().startsWith(prefix)) ??
    list[0] ??
    null
  );
}

const fmtTimer = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

export function AssessmentAgent({
  incidentId,
  incidentRef,
  contextType = 'public',
  snapshot,
  canAttachNote = false,
  onNoteAttached,
}: {
  incidentId?: string | null;
  incidentRef?: string | null;
  contextType?: 'incident' | 'assessment' | 'gods_eye' | 'crime_ops' | 'public';
  snapshot?: AgentAssessmentSnapshot | null;
  canAttachNote?: boolean;
  onNoteAttached?: () => void;
}) {
  const [mode, setMode] = useState<AgentMode>('chat');
  const [language, setLanguage] = useState<'en-IN' | 'hi-IN'>('en-IN');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [noteStatus, setNoteStatus] = useState('');

  // Talk & Call voice state
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [speakerOn, setSpeakerOn] = useState(true);
  const [muted, setMuted] = useState(false);
  const [callState, setCallState] = useState<CallState>('idle');
  const [callSeconds, setCallSeconds] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [voiceNote, setVoiceNote] = useState('');

  const recRef = useRef<SpeechRecLike | null>(null);
  const callStateRef = useRef<CallState>('idle');
  const mutedRef = useRef(false);
  const speakerRef = useRef(true);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  callStateRef.current = callState;
  mutedRef.current = muted;
  speakerRef.current = speakerOn;

  const speechSupported = typeof window !== 'undefined' && Boolean(getSpeechRecognitionCtor());
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [turns.length, interim]);

  useEffect(() => {
    if (callState === 'idle' || callState === 'ended') return;
    const id = setInterval(() => setCallSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [callState]);

  const stopAudioMeter = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    void audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    setMicLevel(0);
  }, []);

  const stopAllVoice = useCallback(() => {
    try { recRef.current?.abort(); } catch { /* ignore */ }
    recRef.current = null;
    setListening(false);
    setInterim('');
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    stopAudioMeter();
  }, [stopAudioMeter]);

  useEffect(() => () => stopAllVoice(), [stopAllVoice]);

  const speakText = useCallback((text: string, onDone?: () => void) => {
    if (!ttsSupported || !speakerRef.current) {
      onDone?.();
      return;
    }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = language;
    const v = pickVoice(language);
    if (v) u.voice = v;
    u.rate = 1.02;
    u.onend = () => onDone?.();
    u.onerror = () => onDone?.();
    window.speechSynthesis.speak(u);
  }, [language, ttsSupported]);

  const startRecognitionRef = useRef<(forCall: boolean) => void>(() => {});

  const sendMessage = useCallback(async (rawText: string, activeMode: AgentMode = mode) => {
    const text = rawText.trim();
    if (!text) return;
    setErr('');
    setBusy(true);
    setInput('');
    setInterim('');
    const userTurn: ChatTurn = { id: `u-${Date.now()}`, role: 'user', content: text, at: Date.now() };
    setTurns((prev) => [...prev, userTurn]);
    if (activeMode === 'call' && callStateRef.current !== 'ended') setCallState('thinking');

    const deliverReply = (res: {
      sessionId?: string;
      reply: string;
      citations: AgentCitation[];
      emergencyFlag: boolean;
      suggestedActions: string[];
      provider: string;
    }) => {
      if (res.sessionId) setSessionId(res.sessionId);
      const botTurn: ChatTurn = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        citations: res.citations,
        emergencyFlag: res.emergencyFlag,
        provider: res.provider,
        suggestedActions: res.suggestedActions,
        at: Date.now(),
      };
      setTurns((prev) => [...prev, botTurn]);

      if (activeMode === 'talk') {
        speakText(res.reply);
      } else if (activeMode === 'call' && callStateRef.current !== 'ended' && callStateRef.current !== 'held') {
        setCallState('speaking');
        speakText(res.reply, () => {
          if (callStateRef.current === 'speaking' && !mutedRef.current) {
            setCallState('listening');
            startRecognitionRef.current(true);
          }
        });
      }
    };

    try {
      const res = await api.post<{
        sessionId: string;
        reply: string;
        citations: AgentCitation[];
        emergencyFlag: boolean;
        suggestedActions: string[];
        provider: string;
        latencyMs: number;
      }>('/agent/chat', {
        ...(sessionId ? { sessionId } : {}),
        ...(incidentId ? { incidentId } : {}),
        contextType: incidentId ? 'incident' : snapshot ? 'assessment' : contextType,
        mode: activeMode,
        language,
        message: text,
        ...(snapshot ? { assessmentSnapshot: snapshot } : {}),
      });
      deliverReply(res);
    } catch (e) {
      // If hosted on static Pages (404/405) or backend temporarily unreachable, answer immediately with verified grounded facts
      if (!(e instanceof ApiError) || e.status === 0 || e.status === 404 || e.status === 405 || e.status >= 500) {
        deliverReply(localGroundedReply(text, language, snapshot));
      } else {
        setErr(e.message || 'Agent request failed.');
        if (activeMode === 'call' && callStateRef.current !== 'ended') setCallState('listening');
      }
    } finally {
      setBusy(false);
    }
  }, [contextType, incidentId, language, mode, sessionId, snapshot, speakText]);

  const startRecognition = useCallback((forCall: boolean) => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceNote('Browser speech recognition is unavailable here. Type below or use Chrome/Edge/Safari for live voice.');
      return;
    }
    if (ttsSupported) window.speechSynthesis.cancel();
    try { recRef.current?.abort(); } catch { /* ignore */ }
    const rec = new Ctor();
    rec.lang = language;
    rec.continuous = false;
    rec.interimResults = true;
    let finalTranscript = '';

    rec.onresult = (e) => {
      let liveText = '';
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i];
        if (!res) continue;
        const piece = res[0]?.transcript ?? '';
        if (res.isFinal) finalTranscript += `${piece} `;
        else liveText += piece;
      }
      setInterim((finalTranscript + liveText).trim());
    };
    rec.onerror = (e) => {
      setListening(false);
      if (e.error !== 'aborted' && e.error !== 'no-speech') {
        setVoiceNote(`Voice input error: ${e.error}. You can continue typing below.`);
      }
    };
    rec.onend = () => {
      setListening(false);
      const spoken = finalTranscript.trim();
      if (spoken) {
        void sendMessage(spoken, forCall ? 'call' : 'talk');
      } else if (forCall && callStateRef.current === 'listening' && !mutedRef.current) {
        setTimeout(() => {
          if (callStateRef.current === 'listening' && !mutedRef.current) startRecognitionRef.current(true);
        }, 450);
      }
    };
    recRef.current = rec;
    setListening(true);
    setVoiceNote('');
    try { rec.start(); } catch { setListening(false); }
  }, [language, sendMessage, ttsSupported]);

  startRecognitionRef.current = startRecognition;

  const startCallSession = async () => {
    setMode('call');
    setCallSeconds(0);
    setMuted(false);
    setVoiceNote('');
    setCallState('listening');
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        streamRef.current = stream;
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const actx = new AudioCtx();
          audioCtxRef.current = actx;
          const src = actx.createMediaStreamSource(stream);
          const analyser = actx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          const sample = () => {
            analyser.getByteFrequencyData(data);
            const avg = data.reduce((a, b) => a + b, 0) / data.length;
            setMicLevel(Math.min(100, Math.round(avg * 1.4)));
            rafRef.current = requestAnimationFrame(sample);
          };
          rafRef.current = requestAnimationFrame(sample);
        }
      }
    } catch {
      setVoiceNote('Microphone access denied or unavailable. Call controls stay active with text fallback.');
    }
    startRecognition(true);
  };

  const endCallSession = () => {
    setCallState('ended');
    stopAllVoice();
  };

  const attachSummary = async () => {
    if (!sessionId || !incidentId) return;
    setNoteStatus('Saving summary to incident timeline...');
    try {
      await api.post(`/agent/sessions/${sessionId}/attach-note`, { incidentId });
      setNoteStatus('Saved verified agent summary to incident timeline and audit log.');
      onNoteAttached?.();
    } catch (e) {
      setNoteStatus(e instanceof Error ? e.message : 'Could not attach note.');
    }
  };

  const quickPrompts = incidentId
    ? ['Why was this incident flagged?', 'What are the false-positive risks?', 'BSA Sec 63 admissibility checklist', 'What are the next verification steps?']
    : snapshot && snapshot.events.length > 0
      ? ['Explain the detected events and scores', 'Check false-positive risks for this clip', 'BSA Sec 63 evidence requirements', 'Applicable MV Act or BNS sections']
      : ['How accurate are the AI detectors?', 'Explain BSA Sec 63 digital evidence', 'What are MV Act Sec 184 rules?', 'Explain Article 21 X-Ray limits'];

  const hasEmergency = turns.some((t) => t.emergencyFlag);

  return (
    <section className="card agent-shell" aria-label="Assessment Agent">
      <div className="row between">
        <div>
          <h2>
            Assessment Agent
            {incidentRef ? ` (${incidentRef})` : snapshot ? ` (${snapshot.sourceName || 'Local Assessment'})` : ''}
          </h2>
          <p className="hint">Grounded in verified D-FINE/DINOv2 metrics, incident evidence hashes, and Indian safety law. Does not replace 112.</p>
        </div>
        <div className="row">
          <div className="seg" role="group" aria-label="Agent mode">
            <button type="button" aria-pressed={mode === 'chat'} onClick={() => { if (callState !== 'idle' && callState !== 'ended') endCallSession(); setMode('chat'); }}>Chat</button>
            <button type="button" aria-pressed={mode === 'talk'} onClick={() => { if (callState !== 'idle' && callState !== 'ended') endCallSession(); setMode('talk'); }}>Talk</button>
            <button type="button" aria-pressed={mode === 'call'} onClick={() => setMode('call')}>Call</button>
          </div>
          <select aria-label="Agent language" style={{ width: 'auto' }} value={language} onChange={(e) => setLanguage(e.target.value as 'en-IN' | 'hi-IN')}>
            <option value="en-IN">English (India)</option>
            <option value="hi-IN">Hindi (IN)</option>
          </select>
        </div>
      </div>

      {hasEmergency && (
        <div className="note bad row between" role="alert">
          <span><strong>Active Emergency Detected:</strong> Call 112 immediately. This assistant cannot dispatch emergency services.</span>
          <a className="btn small call" href="tel:112">Call 112 Now</a>
        </div>
      )}

      {mode === 'call' && (
        <div className="card agent-call-box">
          <div className="row between">
            <div className="row">
              <span className={`tag ${callState === 'listening' ? 'st-resolved' : callState === 'speaking' ? 'st-assigned' : 'st-new'}`}>
                CALL: {callState.toUpperCase()}
              </span>
              <strong>{fmtTimer(callSeconds)}</strong>
            </div>
            <a className="btn small call" href="tel:112">Call 112 (Emergency)</a>
          </div>
          <div className="agent-meter" role="meter" aria-label="Microphone audio level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={micLevel}>
            <div className="agent-meter-fill" style={{ width: `${micLevel}%` }} />
          </div>
          <div className="row">
            {callState === 'idle' || callState === 'ended' ? (
              <button type="button" className="btn primary" onClick={() => void startCallSession()}>Start Voice Call</button>
            ) : (
              <>
                <button type="button" className="btn small" onClick={() => { const next = !muted; setMuted(next); if (next) recRef.current?.abort(); else if (callState === 'listening') startRecognition(true); }}>
                  {muted ? 'Unmute Mic' : 'Mute Mic'}
                </button>
                <button type="button" className="btn small" onClick={() => {
                  if (callState === 'held') { setCallState('listening'); startRecognition(true); }
                  else { setCallState('held'); recRef.current?.abort(); if (ttsSupported) window.speechSynthesis.cancel(); }
                }}>
                  {callState === 'held' ? 'Resume' : 'Hold'}
                </button>
                <button type="button" className="btn small" onClick={() => { if (ttsSupported) window.speechSynthesis.cancel(); setCallState('listening'); startRecognition(true); }}>
                  Interrupt &amp; Speak
                </button>
                <button type="button" className="btn small" onClick={() => setSpeakerOn((s) => !s)}>
                  {speakerOn ? 'Speaker On' : 'Speaker Off'}
                </button>
                <button type="button" className="btn small danger" onClick={endCallSession}>End Call</button>
              </>
            )}
          </div>
          {interim && <p className="hint" role="status">Hearing: "{interim}"</p>}
        </div>
      )}

      {mode === 'talk' && (
        <div className="card">
          <div className="row between">
            <div className="row">
              <button
                type="button"
                className={`btn ${listening ? 'danger' : 'primary'}`}
                disabled={busy}
                onClick={() => {
                  if (listening) recRef.current?.stop();
                  else startRecognition(false);
                }}
              >
                {listening ? 'Stop Speaking' : 'Push to Talk'}
              </button>
              <button type="button" className="btn small" onClick={() => { setSpeakerOn((s) => !s); if (speakerOn && ttsSupported) window.speechSynthesis.cancel(); }}>
                {speakerOn ? 'Voice Reply: On' : 'Voice Reply: Muted'}
              </button>
            </div>
            <span className="hint">{speechSupported ? (listening ? 'Listening now...' : 'Click Push to Talk') : 'Speech API unavailable; use text input below'}</span>
          </div>
          {interim && <p className="hint" role="status">Transcript: "{interim}"</p>}
        </div>
      )}

      {voiceNote && <p className="note warn" role="status">{voiceNote}</p>}

      <div className="row">
        {quickPrompts.map((qp) => (
          <button key={qp} type="button" className="btn small" disabled={busy} onClick={() => void sendMessage(qp, mode)}>
            {qp}
          </button>
        ))}
      </div>

      <div className="agent-log" role="log" aria-live="polite" aria-label="Agent conversation transcript">
        {turns.length === 0 ? (
          <p className="hint">Ask any question about detections, false-positive rates, BSA Sec 63 evidence hashes, MV Act/BNS sections, or verification steps.</p>
        ) : (
          turns.map((t) => (
            <div key={t.id} className={`agent-msg ${t.role === 'user' ? 'user' : 'bot'}`}>
              <div className="row between">
                <strong>{t.role === 'user' ? 'You' : 'Assessment Agent'}</strong>
                {t.provider && <small>{t.provider}</small>}
              </div>
              <p style={{ whiteSpace: 'pre-wrap' }}>{t.content}</p>
              {t.citations && t.citations.length > 0 && (
                <div className="row">
                  {t.citations.map((c) => (
                    <span key={c.id} className="tag" title={c.detail}>{c.label}</span>
                  ))}
                </div>
              )}
              {t.suggestedActions && t.suggestedActions.length > 0 && (
                <div className="row">
                  {t.suggestedActions.map((act) => (
                    <button key={act} type="button" className="btn small" disabled={busy} onClick={() => void sendMessage(act, mode)}>
                      {act}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      {err && <p className="note bad" role="alert">{err}</p>}
      {noteStatus && <p className="note good" role="status">{noteStatus}</p>}

      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(input, mode);
        }}
      >
        <input
          style={{ flex: '1 1 16rem', width: 'auto' }}
          aria-label="Ask the Assessment Agent"
          placeholder={language === 'hi-IN' ? 'Assessment, BSA Sec 63, ya safety ke baare mein poochein...' : 'Ask about assessment findings, accuracy, BSA Sec 63, or legal sections...'}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={busy}
        />
        <button type="submit" className="btn primary" disabled={busy || !input.trim()}>
          {busy ? 'Thinking...' : 'Send'}
        </button>
        {canAttachNote && incidentId && sessionId && turns.length > 0 && (
          <button type="button" className="btn" onClick={() => void attachSummary()}>
            Save Summary to Timeline
          </button>
        )}
      </form>
    </section>
  );
}

export function AgentDrawerButton(props: {
  label?: string;
  incidentId?: string | null;
  incidentRef?: string | null;
  contextType?: 'incident' | 'assessment' | 'gods_eye' | 'crime_ops' | 'public';
  snapshot?: AgentAssessmentSnapshot | null;
  canAttachNote?: boolean;
  onNoteAttached?: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn small primary" onClick={() => setOpen(true)}>
        {props.label ?? 'Ask Agent (Chat / Talk / Call)'}
      </button>
      {open && (
        <Dialog title="Assessment Agent (Chat, Talk & Call)" onClose={() => setOpen(false)}>
          <AssessmentAgent {...props} />
        </Dialog>
      )}
    </>
  );
}

export function AgentPage() {
  return (
    <Page
      title="Assessment Agent (Chat, Talk & Call)"
      lead="Real-time text, push-to-talk, and voice call assistant grounded in Make India Safe detection benchmarks, BSA Sec 63 digital evidence rules, and Indian safety law."
    >
      <AssessmentAgent contextType="public" />
    </Page>
  );
}

export function FloatingAgentWidget() {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  if (loc.pathname === '/agent') return null;

  return (
    <>
      <button
        type="button"
        className="agent-fab"
        aria-label="Open AI Assessment Agent chat"
        onClick={() => setOpen(true)}
      >
        <span className="agent-fab-dot" aria-hidden="true" />
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
        <span>AI Agent</span>
      </button>
      {open && (
        <Dialog title="Assessment Agent (Chat, Talk & Call)" onClose={() => setOpen(false)}>
          <AssessmentAgent contextType="public" />
        </Dialog>
      )}
    </>
  );
}
