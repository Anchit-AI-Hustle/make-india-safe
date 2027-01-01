// On-device multilingual verbal-cue, distress, depressive-care, and threat-escalation screener.
// Strictly non-identifying: never stores raw audio, never performs facial recognition,
// and routes depressive/self-harm cues to compassionate crisis care (Tele-MANAS 14416) instead of enforcement.

export type CueCategory =
  | 'none'
  | 'violence_instigation'
  | 'distress_help'
  | 'self_harm_care'
  | 'verbal_abuse_anger';

export interface CueAssessment {
  category: CueCategory;
  severity: 'critical' | 'high' | 'medium' | 'low';
  label: string;
  matchedCues: string[];
  recommendedAction: string;
  helplines: string[];
  pathway: 'human_verification_112' | 'compassionate_care_14416' | 'deescalation_monitor' | 'clear';
  source: 'offline_multilingual' | 'byok_universal_llm';
  note: string;
}

export const SPEECH_LANGUAGES = [
  { code: 'en-IN', label: 'English (India)' },
  { code: 'hi-IN', label: 'Hindi (हिन्दी)' },
  { code: 'bn-IN', label: 'Bengali (বাংলা)' },
  { code: 'ta-IN', label: 'Tamil (தமிழ்)' },
  { code: 'te-IN', label: 'Telugu (తెలుగు)' },
  { code: 'mr-IN', label: 'Marathi (मराठी)' },
  { code: 'gu-IN', label: 'Gujarati (ગુજરાતી)' },
  { code: 'kn-IN', label: 'Kannada (ಕನ್ನಡ)' },
  { code: 'ml-IN', label: 'Malayalam (മലയാളം)' },
  { code: 'pa-IN', label: 'Punjabi (ਪੰਜਾਬੀ)' },
  { code: 'ur-IN', label: 'Urdu (اردو)' },
  { code: 'or-IN', label: 'Odia (ଓଡ଼ିଆ)' },
  { code: 'as-IN', label: 'Assamese (অসমীয়া)' },
  { code: 'ne-NP', label: 'Nepali (नेपाली)' },
  { code: 'ar-SA', label: 'Arabic (العربية)' },
  { code: 'es-ES', label: 'Spanish (Español)' },
  { code: 'fr-FR', label: 'French (Français)' },
  { code: 'de-DE', label: 'German (Deutsch)' },
  { code: 'zh-CN', label: 'Mandarin Chinese (中文)' },
  { code: 'ja-JP', label: 'Japanese (日本語)' },
  { code: 'ko-KR', label: 'Korean (한국어)' },
  { code: 'ru-RU', label: 'Russian (Русский)' },
  { code: 'pt-BR', label: 'Portuguese (Português)' },
  { code: 'id-ID', label: 'Indonesian (Bahasa Indonesia)' },
  { code: 'tr-TR', label: 'Turkish (Türkçe)' },
  { code: 'vi-VN', label: 'Vietnamese (Tiếng Việt)' },
  { code: 'th-TH', label: 'Thai (ไทย)' },
  { code: 'sw-KE', label: 'Swahili (Kiswahili)' },
  { code: 'fa-IR', label: 'Persian (فارسی)' },
  { code: 'it-IT', label: 'Italian (Italiano)' },
] as const;

interface RuleGroup {
  category: Exclude<CueCategory, 'none'>;
  severity: CueAssessment['severity'];
  label: string;
  pathway: CueAssessment['pathway'];
  helplines: string[];
  recommendedAction: string;
  note: string;
  patterns: RegExp[];
}

const RULES: RuleGroup[] = [
  {
    category: 'self_harm_care',
    severity: 'high',
    label: 'Depressive / Self-Harm Distress Cue (Care Pathway)',
    pathway: 'compassionate_care_14416',
    helplines: ['14416 (Tele-MANAS 24x7)', '1800-599-0019 (KIRAN)', '108 (Ambulance)', '112'],
    recommendedAction: 'Route to compassionate crisis support & welfare check - NEVER criminal enforcement. Offer Tele-MANAS 14416 or 108 medical help.',
    note: 'Depressive or self-harm language is treated strictly as a health and care priority, never as an offence.',
    patterns: [
      /\b(want to die|end my life|kill myself|suicide|suicidal|no reason to live|jump off|can'?t go on|don'?t want to live|hopeless|worthless)\b/i,
      /\b(marna chaht[aei]|jeena nahi|jine ka man nahi|khudkushi|aatmahatya|zindagi khatam|mar jana)\b/i,
      /(मरना चाहता|मरना चाहती|जीना नहीं|खुदकुशी|आत्महत्या|जिंदगी खत्म|आत्महत्या)/u,
      /(আত্মহত্যা|বাঁচতে চাই না|தற்கொலை|ஆத்மஹத்யா|ఆత్మహత్య|आत्महत्या|ಆತ್ಮಹತ್ಯೆ|ആത്മഹത്യ|خودکشی)/u,
      /\b(quiero morir|suicidio|me veux mourir|ich will sterben|quero morrer|bunuh diri|intihar)\b/i,
      /(死にたい|自殺|不想活|自杀|죽고 싶|자살|покончить с собой|хочу умереть|أريد أن أموت|انتحار)/u,
    ],
  },
  {
    category: 'violence_instigation',
    severity: 'critical',
    label: 'Physical Threat / Violence / Instigation Cue',
    pathway: 'human_verification_112',
    helplines: ['112 (Emergency)', '100 (Police)', '108 (Ambulance)'],
    recommendedAction: 'Human operator must immediately verify live context. If real danger is confirmed, prepare 112 PCR call brief. Never auto-dispatch.',
    note: 'An observation for immediate human verification - never proof of criminal intent by itself.',
    patterns: [
      /\b(kill you|going to kill|shoot|stab|bomb|explode|burn them|burn it down|attack them|beat him|beat her|riot|lynch|knife|gun|weapon|acid attack|blow up)\b/i,
      /\b(maar dal|mar dunga|maar dunga|jaan se maar|aag laga|danga|hathiyar|bandook|chaku|goli maar|tod fod|hamla kar)\b/i,
      /(मार डाल|जान से मार|आग लगा|दंगा|हथियार|बंदूक|चाकू|गोली मार|हमला कर)/u,
      /(মেরে ফেল|கொன்று|చంపేస్తా|ठार मार|મારી નાખ|ಕೊಲ್ಲುತ್ತೇನೆ|കൊല്ലും|مار ڈال|قتل|أقتل|قنبلة)/u,
      /\b(te voy a matar|matar|bomba|ataque|je vais te tuer|tuer|umbringen|töten|vou te matar|bunuh|öldüreceğim)\b/i,
      /(殺す|爆弾|杀了|炸弹|죽여|폭탄|убью|убить|бомба|нападение)/u,
    ],
  },
  {
    category: 'distress_help',
    severity: 'critical',
    label: 'Active Distress / Cry for Help Cue',
    pathway: 'human_verification_112',
    helplines: ['112 (Emergency)', '181 (Women)', '1098 (Childline)', '108 (Ambulance)'],
    recommendedAction: 'Priority human verification of camera/location. Prepare 112 / 181 / 108 call brief and check nearest safe patrol.',
    note: 'Direct distress cry detected across multilingual lexicon. Human verification confirms location and safety.',
    patterns: [
      /\b(help me|save me|somebody help|please help|stop touching|leave me alone|let me go|he is following|stalking me|call police|call ambulance|emergency)\b/i,
      /\b(bachao|bachaao|madad|chhod do|chhodo mujhe|mat chhuo|picha kar raha|police bulao)\b/i,
      /(बचाओ|मदद|छोड़ दो|मत छुओ|पुलिस बुलाओ|মাদাদ|বাঁচাও|காப்பாத்துங்க|உதவி|రక్షించండి|సహాయం|वाचवा|બચાવો|ಕಾಪಾಡಿ|രക്ഷിക്കൂ|بچاؤ|مدد)/u,
      /\b(socorro|ayuda|au secours|aidez-moi|hilfe|tolong|yardım|ajuda|msaada|aiuto)\b/i,
      /(助けて|たすけて|救命|帮帮我|도와주세요|살려주세요|помогите|спасите|النجدة|ساعدوني|ช่วยด้วย)/u,
    ],
  },
  {
    category: 'verbal_abuse_anger',
    severity: 'medium',
    label: 'Verbal Abuse / Angry Escalation Cue',
    pathway: 'deescalation_monitor',
    helplines: ['112 (only if escalating to physical threat)'],
    recommendedAction: 'Flag for calm human monitoring and de-escalation check. Do not treat harsh words alone as an enforceable offence.',
    note: 'Verbal anger or abuse alone does not trigger enforcement; operators watch only for physical escalation.',
    patterns: [
      /\b(shut up|get lost|i'?ll slap|i'?ll break your|useless idiot|bastard|scum|go to hell|watch what i do|instigate|teach you a lesson)\b/i,
      /\b(chup kar|nikal yahan se|thappad|peet dunga|maar khayega|kamina|harami|bakwas band|dekh lunga)\b/i,
      /(चुप कर|निकल यहाँ से|थप्पड़|पीट दूंगा|देख लूंगा|कमीना|बकवास बंद)/u,
      /\b(cállate|te voy a pegar|ferme ta gueule|halt die klappe|cala a boca|diam kau|sus lan)\b/i,
      /(黙れ|闭嘴|닥쳐|заткнись|اخرس)/u,
    ],
  },
];

export function screenMultilingualCue(text: string): CueAssessment {
  const clean = text.trim();
  if (!clean) {
    return {
      category: 'none',
      severity: 'low',
      label: 'No verbal cue entered',
      matchedCues: [],
      recommendedAction: 'Speak with consented microphone or enter a transcript to screen.',
      helplines: ['112'],
      pathway: 'clear',
      source: 'offline_multilingual',
      note: 'On-device screening ready across Indian and global scripts.',
    };
  }

  for (const rule of RULES) {
    const hits: string[] = [];
    for (const rx of rule.patterns) {
      const m = clean.match(rx);
      if (m?.[0]) hits.push(m[0]);
    }
    if (hits.length > 0) {
      return {
        category: rule.category,
        severity: rule.severity,
        label: rule.label,
        matchedCues: [...new Set(hits)],
        recommendedAction: rule.recommendedAction,
        helplines: rule.helplines,
        pathway: rule.pathway,
        source: 'offline_multilingual',
        note: rule.note,
      };
    }
  }

  return {
    category: 'none',
    severity: 'low',
    label: 'No high-risk threat, abuse, or distress cue matched offline',
    matchedCues: [],
    recommendedAction: 'Continue routine ambient monitoring. Use optional BYOK Universal Language mode below for subtle idioms or rare dialects.',
    helplines: ['112'],
    pathway: 'clear',
    source: 'offline_multilingual',
    note: 'Offline screener checked 30+ language scripts and transliterations with zero server upload.',
  };
}

export async function screenWithByokUniversalLlm(
  text: string,
  config: { baseUrl: string; apiKey: string; model: string },
): Promise<CueAssessment> {
  const url = config.baseUrl.replace(/\/+$/, '') + '/chat/completions';
  const prompt = [
    'You are a constitutional public-safety triage classifier for Make India Safe.',
    'You understand ALL human languages, dialects, scripts, and slang on Earth.',
    'Classify the utterance into EXACTLY ONE JSON object with keys:',
    '{"category":"none"|"violence_instigation"|"distress_help"|"self_harm_care"|"verbal_abuse_anger","language":"detected language name","reason":"1 short calm sentence","matchedPhrase":"short quote or empty"}',
    'Rules:',
    '- Depressive, hopeless, or self-harm statements MUST be "self_harm_care" (never violence).',
    '- Explicit violence threats, weapon threats, or mob incitement -> "violence_instigation".',
    '- Cries for help, stalking/harassment fear, medical panic -> "distress_help".',
    '- Insults, angry yelling, or hostile escalation without physical threat -> "verbal_abuse_anger".',
    '- Ordinary speech -> "none".',
    'Return ONLY valid JSON.',
  ].join('\n');

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      temperature: 0,
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content: text.slice(0, 1200) },
      ],
    }),
  });
  if (!res.ok) throw new Error(`BYOK LLM returned HTTP ${res.status}. Check your API key, router URL, and model name.`);
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const raw = data.choices?.[0]?.message?.content ?? '';
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('BYOK LLM did not return JSON.');
  const parsed = JSON.parse(match[0]) as { category?: CueCategory; language?: string; reason?: string; matchedPhrase?: string };
  const cat: CueCategory = ['none', 'violence_instigation', 'distress_help', 'self_harm_care', 'verbal_abuse_anger'].includes(String(parsed.category))
    ? (parsed.category as CueCategory)
    : 'none';
  const base = RULES.find((r) => r.category === cat);
  if (!base) {
    return {
      category: 'none',
      severity: 'low',
      label: `No threat or distress detected (${parsed.language || 'auto-detected'})`,
      matchedCues: [],
      recommendedAction: 'No intervention needed. Continue routine monitoring.',
      helplines: ['112'],
      pathway: 'clear',
      source: 'byok_universal_llm',
      note: parsed.reason || 'Classified directly from your browser using your BYOK model.',
    };
  }
  return {
    category: base.category,
    severity: base.severity,
    label: `${base.label} (${parsed.language || 'Multilingual'})`,
    matchedCues: parsed.matchedPhrase ? [parsed.matchedPhrase] : [],
    recommendedAction: base.recommendedAction,
    helplines: base.helplines,
    pathway: base.pathway,
    source: 'byok_universal_llm',
    note: parsed.reason || base.note,
  };
}
