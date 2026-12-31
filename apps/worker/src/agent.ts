import { EVENT_TYPES } from '@mis/engine/contract';
import type { Core, Env } from './core.ts';
import type { Row, User } from './common.ts';

export interface AgentCitation {
  id: string;
  label: string;
  detail: string;
}

export interface AssessmentSnapshot {
  sourceName?: string;
  sha256?: string | null;
  events: { type: string; label?: string; confidence: number; startS?: number; endS?: number; explanation?: string }[];
}

export interface AgentReply {
  reply: string;
  citations: AgentCitation[];
  emergencyFlag: boolean;
  suggestedActions: string[];
  provider: 'gemini' | 'groq' | 'openai' | 'grounded-local';
  latencyMs: number;
}

export interface GroundedContext {
  scope: 'staff' | 'public';
  incident: {
    id: string;
    ref: string;
    category: string;
    label: string;
    severity: string;
    state: string;
    origin: string;
    place: string;
    summary: string;
    confidence: number | null;
    synthetic: number;
    occurredAt: number;
    verifiedBy: string | null;
    detection: { source: string | null; startS: number; endS: number; engine: string; models: string[] } | null;
    evidence: { id: string; sha256: string; caption: string; createdAt: number }[];
    enforcement: { actionType: string; legalSection: string; referenceCode: string; sha256Certificate: string; fineInr: number; unitAssigned: string }[];
    timelineCount: number;
  } | null;
  snapshot: AssessmentSnapshot | null;
  publicAdvisories: { title: string; level: string; area: string; message: string }[];
}

/** Verified measurements from eval/results/detector.json, heads.json, and crash_clips.json. */
export const ACCURACY_FACTS = {
  detector: 'D-FINE nano (COCO val2017, 600 images): AP 38.6%, AP50 56.1%, median 62 ms on 4 threads. Covers person, bicycle, car, motorcycle, bus, truck, dog, cow, backpack, handbag, suitcase.',
  fire: 'Fire head (FASDD held-out n=900, threshold 0.50): precision 87.7%, recall 94.5%, AUC 0.986, ordinary road photo false-alarm rate 1.7%.',
  smoke: 'Smoke head (FASDD held-out n=900, threshold 0.50): precision 81.5%, recall 95.4%, AUC 0.981, ordinary road photo false-alarm rate 0.0%.',
  crash: 'Collision head (45 unseen CCTV clips, threshold 0.66): recall 76.0%, precision 55.9%, clip false-alarm rate 75.0% (15 false alarms across 20 ordinary traffic clips). Marked experimental; requires human video review.',
  altercation: 'Altercation head (threshold 0.677): mixed clips precision 93.4% / recall 83.6%; UCF CCTV-only precision 87.5% / recall 35.9%; bus violence split precision 72.6% / recall 43.6%.',
};

export const LEGAL_AND_POLICY_FACTS = {
  mvAct: 'MV Act Sec 184 covers dangerous/wrong-way driving (up to Rs 5,000); Sec 122/177 covers road obstruction (Rs 1,500); Sec 128/129/194D covers triple riding and no helmet (Rs 1,000 to Rs 2,000).',
  bns: 'BNS Sec 281 covers rash driving endangering human life; BNS Sec 304 covers snatching. Police FIRs require human officer verification.',
  bsa63: 'Bharatiya Sakshya Adhiniyam (BSA) Sec 63 requires electronic evidence to preserve raw original hash integrity (SHA-256 of unwatermarked bytes), timestamp, device/camera identity, and a signed chain-of-custody certificate by a responsible person.',
  article21: 'Under Article 21 (Puttaswamy judgment), blanket suspicionless X-ray or biometric scanning must pass legality, necessity, and proportionality. Make India Safe does not identify individuals or automate enforcement.',
  emergency: 'Make India Safe does NOT replace 112 and cannot dispatch police, fire, or ambulance automatically. Always dial 112 (All Emergencies), 100 (Police), 101 (Fire), 108 (Ambulance), 1098 (Childline), or 1930 (Cyber Crime).',
};

const EMERGENCY_PATTERNS = [
  /\b(call\s*112|help\s*me|bleeding|unconscious|not\s+breathing|heart\s+attack|stabbing|gunshot|shooting|active\s+fire|house\s+on\s+fire|car\s+on\s+fire|accident\s+just\s+happened|crash\s+right\s+now|being\s+attacked|assault\s+now|kidnap|bomb\s+threat|drowning|trapped)\b/i,
  /\b(bachao|aag\s+lagi|khoon|behosh|accident\s+hua|madad\s+karo|police\s+bulao|ambulance\s+bulao)\b/i,
];

export function detectEmergencyIntent(text: string): boolean {
  return EMERGENCY_PATTERNS.some((re) => re.test(text));
}

export async function buildGroundedContext(
  db: Core,
  user: User | null,
  opts: { incidentId?: string | null; snapshot?: AssessmentSnapshot | null },
): Promise<GroundedContext> {
  if (!user) {
    const s = await db.settings();
    const ads = s['public.advisories']
      ? await db.all<{ title: string; level: string; area: string; message: string }>(
          'SELECT title, level, area, message FROM advisories WHERE published = 1 AND (expires_at IS NULL OR expires_at > ?) ORDER BY published_at DESC LIMIT 10',
          Date.now(),
        )
      : [];
    return { scope: 'public', incident: null, snapshot: opts.snapshot ?? null, publicAdvisories: ads };
  }

  let inc: GroundedContext['incident'] = null;
  if (opts.incidentId) {
    const [w, a] =
      user.role === 'admin'
        ? ['1 = 1', [] as string[]]
        : user.role === 'responder'
          ? ['i.org_id = ? AND i.assigned_to = ?', [user.org_id!, user.id]]
          : ['i.org_id = ?', [user.org_id!]];
    const row = await db.one<Row>(
      `SELECT i.*, c.label AS cat_label FROM incidents i JOIN categories c ON c.id = i.category WHERE i.id = ? AND ${w}`,
      opts.incidentId,
      ...a,
    );
    if (row) {
      const verifiedByRow = row['verified_by'] ? await db.one<{ name: string }>('SELECT name FROM users WHERE id = ?', String(row['verified_by'])) : null;
      const evidence = await db.all<{ id: string; sha256: string; caption: string; createdAt: number }>(
        'SELECT id, sha256, caption, created_at AS createdAt FROM evidence WHERE incident_id = ? ORDER BY created_at',
        String(row['id']),
      );
      const enforcement = await db.all<{ actionType: string; legalSection: string; referenceCode: string; sha256Certificate: string; fineInr: number; unitAssigned: string }>(
        'SELECT action_type AS actionType, legal_section AS legalSection, reference_code AS referenceCode, sha256_certificate AS sha256Certificate, fine_inr AS fineInr, unit_assigned AS unitAssigned FROM enforcement_actions WHERE incident_id = ? ORDER BY created_at DESC',
        String(row['id']),
      );
      const tl = await db.one<{ n: number }>('SELECT count(*) AS n FROM timeline WHERE incident_id = ?', String(row['id']));
      inc = {
        id: String(row['id']),
        ref: String(row['ref']),
        category: String(row['category']),
        label: String(row['cat_label']),
        severity: String(row['severity']),
        state: String(row['state']),
        origin: String(row['origin']),
        place: String(row['place'] ?? ''),
        summary: String(row['summary'] ?? ''),
        confidence: row['confidence'] === null || row['confidence'] === undefined ? null : Number(row['confidence']),
        synthetic: Number(row['synthetic'] ?? 0),
        occurredAt: Number(row['occurred_at']),
        verifiedBy: verifiedByRow?.name ?? null,
        detection: row['detection'] ? JSON.parse(String(row['detection'])) : null,
        evidence,
        enforcement,
        timelineCount: Number(tl?.n ?? 0),
      };
    }
  }

  return { scope: 'staff', incident: inc, snapshot: opts.snapshot ?? null, publicAdvisories: [] };
}

function deterministicAnswer(ctx: GroundedContext, question: string, language: string, emergencyFlag: boolean): { reply: string; citations: AgentCitation[]; suggestedActions: string[] } {
  const q = question.toLowerCase();
  const isHindi = language.startsWith('hi');
  const citations: AgentCitation[] = [];
  const suggestedActions: string[] = [];
  const parts: string[] = [];

  if (emergencyFlag) {
    parts.push(
      isHindi
        ? 'Aapatkalin sthiti me turant 112 (sabhi aapatkal), 108 (ambulance), ya 101 (fire) par call karein. Make India Safe aapatkalin sevaon ko apne aap dispatch nahi karta.'
        : 'URGENT: If anyone is in immediate danger, dial 112 (All Emergencies), 108 (Ambulance), or 101 (Fire) right now. Make India Safe cannot dispatch emergency services automatically.',
    );
    citations.push({ id: 'policy-112', label: '112 ERSS Policy', detail: LEGAL_AND_POLICY_FACTS.emergency });
    suggestedActions.push('Call 112 immediately', 'Call 108 for ambulance', 'Move to a safe location');
  }

  const inc = ctx.incident;
  const snap = ctx.snapshot;

  if (inc) {
    citations.push({ id: `inc-${inc.ref}`, label: `Incident ${inc.ref}`, detail: `${inc.label} (${inc.severity}, state: ${inc.state}) at ${inc.place || 'unspecified location'}` });
    if (inc.detection) {
      citations.push({
        id: 'engine-meta',
        label: `Engine ${inc.detection.engine}`,
        detail: `Models: ${inc.detection.models.join(', ')} | Window: ${inc.detection.startS.toFixed(1)}s to ${inc.detection.endS.toFixed(1)}s`,
      });
    }
  }

  if (/\b(bsa|63|admissible|court|evidence|hash|sha|certificate|fir|efir)\b/i.test(q)) {
    parts.push(LEGAL_AND_POLICY_FACTS.bsa63);
    citations.push({ id: 'bsa-63', label: 'BSA Sec 63', detail: LEGAL_AND_POLICY_FACTS.bsa63 });
    if (inc) {
      if (inc.evidence.length > 0) {
        parts.push(`Incident ${inc.ref} currently has ${inc.evidence.length} hashed evidence picture(s) (latest SHA-256 prefix: ${inc.evidence[0]!.sha256.slice(0, 16)}).`);
      } else {
        parts.push(`Incident ${inc.ref} has no attached evidence pictures yet. Attach the raw unwatermarked still before filing a BSA Sec 63 certificate.`);
        suggestedActions.push('Attach raw unwatermarked still');
      }
      if (inc.state === 'new') {
        parts.push('Human verification is still required before enforcement or e-FIR filing (enforced by server HTTP 409 policy).');
        suggestedActions.push('Verify incident first');
      }
    }
  } else if (/\b(false|accura\w*|recall|precision|trust|reliable|confidence|score|model|detector\w*|benchmark|eval|why|flag)\b/i.test(q)) {
    const cat = inc?.category ?? snap?.events[0]?.type ?? '';
    if (inc) {
      parts.push(
        `Incident ${inc.ref} was flagged as "${inc.label}" (${inc.severity} severity, state: ${inc.state})${inc.confidence !== null ? ` with a model score of ${Math.round(inc.confidence * 100)}/100` : ''}. Summary: ${inc.summary}`,
      );
      parts.push('A model score is a classifier signal, not a probability that the event is real. Human visual confirmation is always required.');
    } else if (snap && snap.events.length > 0) {
      const top = snap.events[0]!;
      parts.push(
        `Local assessment found ${snap.events.length} event(s), led by ${top.label ?? top.type} (model score ${Math.round(top.confidence * 100)}/100): ${top.explanation ?? 'Detected on-device.'}`,
      );
    }
    let matchedHead = false;
    if (cat.includes('collision') || /\b(crash|collision)\b/i.test(q)) {
      parts.push(ACCURACY_FACTS.crash);
      citations.push({ id: 'eval-crash', label: 'Crash Eval', detail: ACCURACY_FACTS.crash });
      matchedHead = true;
    }
    if (cat.includes('fire') || /\bfire\b/i.test(q)) {
      parts.push(ACCURACY_FACTS.fire);
      citations.push({ id: 'eval-fire', label: 'Fire Eval', detail: ACCURACY_FACTS.fire });
      matchedHead = true;
    }
    if (cat.includes('smoke') || /\bsmoke\b/i.test(q)) {
      parts.push(ACCURACY_FACTS.smoke);
      citations.push({ id: 'eval-smoke', label: 'Smoke Eval', detail: ACCURACY_FACTS.smoke });
      matchedHead = true;
    }
    if (cat.includes('altercation') || /\b(fight|altercation|assault)\b/i.test(q)) {
      parts.push(ACCURACY_FACTS.altercation);
      citations.push({ id: 'eval-alt', label: 'Altercation Eval', detail: ACCURACY_FACTS.altercation });
      matchedHead = true;
    }
    if (!matchedHead) {
      parts.push(ACCURACY_FACTS.detector);
      citations.push({ id: 'eval-det', label: 'Detector Eval', detail: ACCURACY_FACTS.detector });
    }
    suggestedActions.push('Inspect raw evidence frame', 'Confirm timestamp and location', 'Verify or dismiss with operator note');
  } else if (/\b(law|legal|section|mv act|challan|fine|bns|penalty|punishment)\b/i.test(q)) {
    parts.push(`${LEGAL_AND_POLICY_FACTS.mvAct} ${LEGAL_AND_POLICY_FACTS.bns}`);
    citations.push({ id: 'mv-bns', label: 'MV Act & BNS', detail: `${LEGAL_AND_POLICY_FACTS.mvAct} ${LEGAL_AND_POLICY_FACTS.bns}` });
    if (inc && inc.enforcement.length > 0) {
      parts.push(`Recorded actions on ${inc.ref}: ${inc.enforcement.map((e) => `${e.actionType.toUpperCase()} ${e.referenceCode} (${e.legalSection})`).join('; ')}.`);
    }
    suggestedActions.push('Review applicable MV Act / BNS section', 'Verify incident before issuing e-Challan');
  } else if (/\b(x-?ray|xray|thermal|privacy|article 21|puttaswamy|sensor|camera)\b/i.test(q)) {
    parts.push(LEGAL_AND_POLICY_FACTS.article21);
    citations.push({ id: 'art-21', label: 'Article 21', detail: LEGAL_AND_POLICY_FACTS.article21 });
    suggestedActions.push('Review Privacy Policy', 'Check camera lawful basis');
  } else if (/\b(next|step|verify|checklist|summary|draft|what should)\b/i.test(q)) {
    if (inc) {
      const steps = [
        `1. Review ${inc.evidence.length} attached still(s) and confirm "${inc.label}" at ${inc.place || 'the marked location'}.`,
        inc.state === 'new' ? '2. Click Verify (or Dismiss with a short reason if false alarm).' : `2. Current state is "${inc.state}". Assign an on-duty responder or record enforcement if applicable.`,
        '3. If someone is in active danger, call 112 directly. Platform actions do not call 112.',
      ];
      parts.push(`Verification checklist for ${inc.ref}:\n${steps.join('\n')}`);
      suggestedActions.push('Inspect evidence frame', 'Update incident state', 'Save summary to incident timeline');
    } else if (snap && snap.events.length > 0) {
      parts.push(`Assessment summary: ${snap.events.length} candidate event(s) detected (${snap.events.map((e) => `${e.label ?? e.type} ${Math.round(e.confidence * 100)}%`).join(', ')}). Confirm visually, check lighting/occlusion false positives, and escalate to Control Room if confirmed.`);
      suggestedActions.push('Escalate confirmed event to Control Room', 'Inspect false-positive risks');
    } else {
      parts.push(
        isHindi
          ? 'Main Make India Safe Assessment Agent hoon. Aap mujhse incident verification, AI detection accuracy, BSA Sec 63 evidence, MV Act/BNS rules, ya safety guides ke baare mein pooch sakte hain.'
          : 'I am the Make India Safe Assessment Agent. Ask me about why an incident was flagged, D-FINE/DINOv2 measured accuracy and false-positive risks, BSA Sec 63 digital evidence rules, MV Act/BNS sections, or verification checklists.',
      );
      if (ctx.scope === 'public' && ctx.publicAdvisories.length > 0) {
        parts.push(`Active published public advisories (${ctx.publicAdvisories.length}): ${ctx.publicAdvisories.slice(0, 3).map((a) => `${a.title} (${a.area || 'General'})`).join('; ')}.`);
        citations.push({ id: 'pub-ads', label: 'Published Advisories', detail: `${ctx.publicAdvisories.length} active notice(s)` });
      }
      suggestedActions.push('Ask about AI detection accuracy', 'Check BSA Sec 63 evidence rules', 'Review MV Act & BNS sections');
    }
  } else {
    if (inc) {
      parts.push(
        `Incident ${inc.ref} (${inc.label}, severity: ${inc.severity}, state: ${inc.state}) at ${inc.place || 'unspecified location'}. Summary: ${inc.summary}. Evidence files: ${inc.evidence.length}. Enforcement actions: ${inc.enforcement.length}.`,
      );
      if (inc.category && inc.category in EVENT_TYPES) {
        const meta = EVENT_TYPES[inc.category as keyof typeof EVENT_TYPES];
        citations.push({ id: `cat-${inc.category}`, label: meta.label, detail: `Group: ${meta.group}, default severity: ${meta.severity}` });
      }
      parts.push('Ask specifically about false-positive risks, BSA Sec 63 admissibility, MV Act/BNS sections, or next verification steps.');
      suggestedActions.push('Why was this flagged?', 'Check false-positive risks', 'BSA Sec 63 checklist');
    } else if (snap && snap.events.length > 0) {
      parts.push(
        `Current on-device assessment (${snap.sourceName ?? 'local footage'}) detected ${snap.events.length} item(s): ${snap.events.map((e) => `${e.label ?? e.type} (${Math.round(e.confidence * 100)}%)`).join(', ')}. Remember: model scores require human verification.`,
      );
      citations.push({ id: 'eval-det', label: 'On-Device Engine', detail: ACCURACY_FACTS.detector });
      suggestedActions.push('Explain false-positive risks', 'How to escalate to Control Room', 'BSA Sec 63 checklist');
    } else {
      parts.push(
        isHindi
          ? 'Make India Safe Assessment Agent taiyaar hai. Incident analysis, AI accuracy, BSA Sec 63 evidence, MV Act/BNS, ya safety steps ke baare mein koi bhi sawaal poochein. Aapatkal me 112 dial karein.'
          : 'Make India Safe Assessment Agent is ready. Ask about incident assessments, AI model accuracy (D-FINE, DINOv2, YAMNet), BSA Sec 63 digital evidence, MV Act/BNS legal sections, or safety guides. For emergencies, always dial 112.',
      );
      citations.push({ id: 'policy-112', label: 'Safety Boundary', detail: LEGAL_AND_POLICY_FACTS.emergency });
      suggestedActions.push('How accurate are the AI detectors?', 'Explain BSA Sec 63 evidence', 'What are MV Act Sec 184 rules?');
    }
  }

  return { reply: parts.join('\n\n'), citations, suggestedActions };
}

function buildSystemPrompt(ctx: GroundedContext, language: string): string {
  const blocks = [
    'You are the Make India Safe Assessment Agent.',
    'STRICT RULES:',
    '- Answer ONLY from the grounded context below. Never invent incident IDs, hashes, metrics, or legal citations.',
    '- Never identify individuals or perform facial recognition.',
    '- Never claim you dispatched police, ambulance, fire, or 112. Always remind users to call 112 for active emergencies.',
    '- Never use em-dashes or en-dashes. Use plain hyphens, colons, or commas.',
    `- Respond concisely in ${language.startsWith('hi') ? 'Hindi (clear everyday Devanagari or Hinglish matching user)' : 'Indian English'} (2 to 5 crisp sentences suitable for both reading and voice playback).`,
    '',
    'VERIFIED ACCURACY BENCHMARKS:',
    `- ${ACCURACY_FACTS.detector}`,
    `- ${ACCURACY_FACTS.fire}`,
    `- ${ACCURACY_FACTS.smoke}`,
    `- ${ACCURACY_FACTS.crash}`,
    `- ${ACCURACY_FACTS.altercation}`,
    '',
    'LEGAL & POLICY FACTS:',
    `- ${LEGAL_AND_POLICY_FACTS.mvAct}`,
    `- ${LEGAL_AND_POLICY_FACTS.bns}`,
    `- ${LEGAL_AND_POLICY_FACTS.bsa63}`,
    `- ${LEGAL_AND_POLICY_FACTS.article21}`,
    `- ${LEGAL_AND_POLICY_FACTS.emergency}`,
  ];
  if (ctx.incident) {
    blocks.push('', `ACTIVE INCIDENT CONTEXT (RBAC VERIFIED): ${JSON.stringify(ctx.incident)}`);
  }
  if (ctx.snapshot) {
    blocks.push('', `LOCAL ASSESSMENT SNAPSHOT: ${JSON.stringify(ctx.snapshot)}`);
  }
  if (ctx.scope === 'public' && ctx.publicAdvisories.length) {
    blocks.push('', `PUBLISHED PUBLIC ADVISORIES: ${JSON.stringify(ctx.publicAdvisories)}`);
  }
  return blocks.join('\n');
}

async function callGemini(apiKey: string, system: string, history: { role: string; content: string }[], message: string): Promise<string | null> {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 9000);
  try {
    const contents = [
      ...history.slice(-6).map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
      { role: 'user', parts: [{ text: message }] },
    ];
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      signal: ac.signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents,
        generationConfig: { temperature: 0.2, maxOutputTokens: 450 },
      }),
    });
    if (!r.ok) return null;
    const j = (await r.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    return j.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

async function callOpenAiCompat(url: string, apiKey: string, model: string, system: string, history: { role: string; content: string }[], message: string): Promise<string | null> {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 9000);
  try {
    const r = await fetch(url, {
      method: 'POST',
      signal: ac.signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 450,
        messages: [
          { role: 'system', content: system },
          ...history.slice(-6).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content })),
          { role: 'user', content: message },
        ],
      }),
    });
    if (!r.ok) return null;
    const j = (await r.json()) as { choices?: { message?: { content?: string } }[] };
    return j.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

export async function generateAgentReply(
  env: Env,
  ctx: GroundedContext,
  history: { role: string; content: string }[],
  message: string,
  language: string,
): Promise<AgentReply> {
  const started = Date.now();
  const emergencyFlag = detectEmergencyIntent(message);
  const base = deterministicAnswer(ctx, message, language, emergencyFlag);
  const system = buildSystemPrompt(ctx, language);

  let llmText: string | null = null;
  let provider: AgentReply['provider'] = 'grounded-local';

  if (env.GEMINI_API_KEY) {
    llmText = await callGemini(env.GEMINI_API_KEY, system, history, message);
    if (llmText) provider = 'gemini';
  }
  if (!llmText && env.GROQ_API_KEY) {
    llmText = await callOpenAiCompat('https://api.groq.com/openai/v1/chat/completions', env.GROQ_API_KEY, 'llama-3.3-70b-versatile', system, history, message);
    if (llmText) provider = 'groq';
  }
  if (!llmText && env.OPENAI_API_KEY) {
    llmText = await callOpenAiCompat('https://api.openai.com/v1/chat/completions', env.OPENAI_API_KEY, 'gpt-4o-mini', system, history, message);
    if (llmText) provider = 'openai';
  }

  let finalReply = llmText ? llmText.replace(/[\u2013\u2014]/g, '-') : base.reply;
  if (emergencyFlag && llmText && !/112/.test(finalReply)) {
    finalReply = `URGENT: Call 112 immediately for active emergencies. ${finalReply}`;
  }

  return {
    reply: finalReply,
    citations: base.citations,
    emergencyFlag,
    suggestedActions: base.suggestedActions,
    provider,
    latencyMs: Date.now() - started,
  };
}
