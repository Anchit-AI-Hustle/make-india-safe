import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import './pitchDeck.css';

type Card = { title: string; text: string };
type Slide = {
  kicker: string;
  title: string;
  lead: string;
  cards?: Card[];
  stats?: { value: string; label: string }[];
  points?: string[];
  note?: string;
  hero?: boolean;
};

const SLIDES: Slide[] = [
  {
    hero: true,
    kicker: 'Make India Safe',
    title: 'Order without fear. Peace through preparedness.',
    lead: 'A human-verified public safety platform for India. Authorised cameras and citizen reports surface possible danger early, a trained person checks every alert, and the right team is sent with a clear record of what happened and why.',
    cards: [
      { title: 'The vision', text: 'Streets, highways, campuses and public places where rules are visible, help arrives sooner, and everyday management runs on facts instead of panic, rumour and phone calls.' },
      { title: 'The promise', text: 'Technology watches for patterns. People make the decisions. Nothing is treated as an offence, and nobody is sent, until a person has verified it.' },
      { title: 'The result we want', text: 'More order. More discipline. More peace of mind. And safety management that is simpler for every city, institution and community that adopts it.' },
    ],
    note: 'By Anchit Tandon. This platform does not replace 112. In an emergency, always call 112.',
  },
  {
    kicker: 'Agenda',
    title: 'Seventeen slides. One argument.',
    lead: 'Why India needs this, what we built, why it can be trusted, and the 90-day pilot that proves it. Use Overview any time to jump to a section.',
    cards: [
      { title: 'The need', text: 'Slides 3 to 4: the human cost of reacting late, and the fragmentation that causes it.' },
      { title: 'The vision and product', text: 'Slides 5 to 9: order, discipline and peace; detect, verify, respond, learn; what is built, where it fits and what changes.' },
      { title: 'Trust and evidence', text: 'Slides 10 to 15: privacy guardrails, the superpower lens, measured accuracy with the weak numbers, what is built and what is left.' },
      { title: 'Pilot and ask', text: 'Slides 16 to 17: one corridor, 90 days, judged on evidence, and what we need from partners.' },
    ],
    note: 'Prototype: make-india-safe.anchit-tandon.com. Mobile apps: /get. X-Ray Scan Lens: /sensors.',
  },
  {
    kicker: 'Why India needs this',
    title: 'The cost of reacting late is measured in lives.',
    lead: 'India does not lack cameras, control rooms or brave responders. It lacks one calm, shared picture of danger as it develops, early enough to prevent harm instead of only recording it.',
    stats: [
      { value: '4,87,707', label: 'road accidents recorded in India in 2024' },
      { value: '1,77,175', label: 'people killed on Indian roads in 2024, about 485 every day' },
      { value: '62.41 lakh', label: 'cognisable crimes registered in India in 2023' },
      { value: '112', label: 'one national emergency number, already in place through ERSS' },
    ],
    note: 'Sources: Ministry of Road Transport and Highways, Road Accidents in India 2024; National Crime Records Bureau, Crime in India 2023; Ministry of Home Affairs, ERSS-112. Registered crime is not all crime, which is part of the problem.',
  },
  {
    kicker: 'The real problem',
    title: 'Safety today is fragmented, manual and reactive.',
    lead: 'Each part of the system works hard. The parts rarely work as one. That gap is where minutes, evidence and trust are lost.',
    cards: [
      { title: 'Cameras record, nobody sees', text: 'Footage is usually searched after an incident. A fire, a fall, a wrong-way vehicle or a crowd surge can grow unseen while a wall of screens shows everything and highlights nothing.' },
      { title: 'Reports arrive incomplete', text: 'A caller in distress may not know the exact location, severity or what help is needed. Operators rebuild the picture by phone while the situation moves.' },
      { title: 'Management runs on noise', text: 'Incidents live in registers, chats and memory. Supervisors cannot easily see what is open, what is late, what keeps repeating, or which junction, gate or corridor needs fixing first.' },
      { title: 'The public hears rumours first', text: 'When verified information is slow, fear fills the gap. Crowds gather, traffic blocks responders, and a manageable incident becomes a disorderly one.' },
    ],
  },
  {
    kicker: 'The vision',
    title: 'A disciplined safety layer for everyday India.',
    lead: 'Imagine every authorised camera, guard post, control room and citizen report feeding one orderly queue. Possible danger is spotted early, checked by a person, assigned to a named responder, and closed with a record. That is the whole idea.',
    cards: [
      { title: 'Order', text: 'One queue, one map, one status for every incident: new, verified, assigned, acknowledged, on scene, resolved. No incident hides in a chat thread.' },
      { title: 'Discipline', text: 'The same rules apply to everyone, every time. Escalation timers, named owners and an audit record make follow-through a habit, not a favour.' },
      { title: 'Peace', text: 'Earlier warnings and verified public notices mean fewer surprises, fewer crowds, fewer rumours. Calm is a safety feature.' },
      { title: 'Easier management', text: 'Leaders see hotspots, response times and repeat causes at a glance, so budgets go to the gate, junction or corridor that actually needs them.' },
    ],
  },
  {
    kicker: 'How it works',
    title: 'Detect. Verify. Respond. Learn.',
    lead: 'Four steps, with a human gate in the middle. The system is built so that speed never removes judgement.',
    cards: [
      { title: '1. Detect, on the device', text: 'Authorised cameras and recordings are analysed where the footage already is, in the browser or by an edge runner beside the camera. Footage stays put. Only the event and chosen evidence stills travel.' },
      { title: '2. Verify, by a person', text: 'Every alert is an observation for an operator to check, never a finding that an offence happened. Nothing can be assigned before a person verifies it.' },
      { title: '3. Respond, with ownership', text: 'A verified incident is assigned to a named responder, acknowledged, tracked on scene and resolved. Unchecked or unacknowledged incidents escalate automatically by severity.' },
      { title: '4. Learn, and inform', text: 'Repeat locations and causes become visible. Administrators publish only the notices the public needs, so people can avoid danger without panic.' },
    ],
  },
  {
    kicker: 'What is already built',
    title: 'This is a working platform, not a slideware idea.',
    lead: 'The core system exists today and can be explored on this site. It is a built platform awaiting its first staffed pilot, and the deck is honest about that line.',
    cards: [
      { title: 'Vision and sound engine', text: 'On-device detection for people, vehicles, animals, bags, fire and smoke, plus rule-based checks such as wrong-way driving, congestion, restricted areas, crowd movement and possible falls.' },
      { title: 'Control room', text: 'Incident triage, camera and people management, role-based access for administrators, supervisors, operators, responders and auditors, and a tamper-evident audit record.' },
      { title: "God's Eye map and CCTV wall", text: 'An India-first satellite and corridor map with live public camera feeds, so an operator can move from an alert to the place itself in seconds.' },
      { title: 'Public layer', text: 'Citizen hazard reporting, safety guides, emergency numbers, privacy information and an assessment agent that answers questions from the platform records.' },
    ],
    note: 'Also built: road-safety, crash-analysis, sensor and dispatch modules, and a public app for Android and iOS. Explore them from the home page.',
  },
  {
    kicker: 'Where it fits',
    title: 'One system, many places that need order.',
    lead: 'Anywhere people gather, move or wait, the same pattern applies: see early, verify calmly, respond with ownership, learn from every incident.',
    cards: [
      { title: 'Cities and municipalities', text: 'Junctions, markets, bus stands and public corridors. Spot congestion, blocked emergency access, fires and crowd surges before they cascade.' },
      { title: 'Highways and corridors', text: 'Wrong-way vehicles, stationary vehicles, near misses and crashes on stretches where minutes decide outcomes and patrols cannot be everywhere.' },
      { title: 'Campuses, hospitals, malls', text: 'Gates, parking, lobbies and restricted areas. A small security team gains a second pair of eyes that never blinks, with a record of every decision.' },
      { title: 'Events and gatherings', text: 'Crowd size and sudden movement, unattended bags and blocked exits, watched continuously so organisers can act while there is still room to act.' },
    ],
  },
  {
    kicker: 'What changes when it is used well',
    title: 'Management becomes easier because reality becomes visible.',
    lead: 'The deepest benefit is not any single alert. It is that safety stops being guesswork.',
    points: [
      'Supervisors start the day with one truth: what is open, what is late, what escalated, and who owns it.',
      'Repeat hotspots get fixed at the root: lighting, signage, road design, staffing or enforcement, chosen from evidence.',
      'Responders arrive knowing what was verified, where exactly, and what to expect, instead of discovering it on arrival.',
      'Citizens get verified notices early, so they reroute, stay clear and stay calm. Order protects the response itself.',
      'Every decision leaves a record, so good work is recognised, mistakes are corrected, and trust can be audited.',
      'Discipline compounds: when rules are seen to apply fairly and consistently, everyday behaviour improves on its own.',
    ],
  },
  {
    kicker: 'Trust by design',
    title: 'Safety that respects the people it protects.',
    lead: 'A system India can trust must be restrained by design, not by promise. These limits are built in, and they are a feature of the pitch, not fine print.',
    cards: [
      { title: 'No identification', text: 'No face recognition, no number-plate reading, no identity matching. The system watches for danger patterns, not for who people are.' },
      { title: 'Authorised cameras only', text: 'A camera needs a named owner and a stated legal basis before it can connect. Footage is analysed where it lives, and evidence access is recorded.' },
      { title: 'Nothing public by default', text: 'Each public section and notice is switched on by an administrator. The public sees only what helps them stay safe.' },
      { title: 'Humans stay in charge', text: 'No fines, challans or FIRs are produced by the platform, and it does not contact emergency services. It supports the people and systems, including 112, that already hold that authority.' },
    ],
    note: 'Each deployment should be reviewed against the Digital Personal Data Protection Act 2023 and the surveillance and evidence law that applies to the organisation using it.',
  },
  {
    kicker: 'The superpower lens',
    title: 'Give every authorised lens more to see, honestly.',
    lead: 'The ambition is a lens that misses nothing: concealed weapons, device components, smuggled dense material, distress and crime cues. Physics sets the boundary, and the platform is built right up to it.',
    cards: [
      { title: 'X-Ray Scan Lens', text: 'Analyse dual-energy scanner images in the browser: high-Z metal, organic masses and shielded dense blocks are segmented and zoned, so a screener knows exactly where to inspect for weapons, bomb components or concealed gold.' },
      { title: 'Camera enhancement', text: 'On-device detection, thermal-style and low-light enhancement, crowd and behaviour cues, and lip-movement plus vocal distress signals, all flagged for a human. A normal camera cannot see through closed bags or vehicles, and we never claim it can.' },
      { title: 'Crime detection catalogue', text: 'Fire, smoke, altercations, falls, wrong-way driving, congestion, restricted areas, unattended bags, crowd surges and distress sounds, each with published accuracy and a human gate before any action.' },
      { title: 'Rule-followable by design', text: 'Authorised cameras and scanners only, named owners, legal basis recorded, no face recognition, nothing public by default, and a tamper-evident audit record. Completely safe means safe from misuse too.' },
    ],
    note: 'Try it in the prototype: X-Ray and Sensors for the Scan Lens, Behavior AI for lip and vocal cues, Crash Studio for on-device video analysis.',
  },
  {
    kicker: 'Honest evidence',
    title: 'Measured where it counts, candid where it is not yet.',
    lead: 'Trust is earned by publishing the numbers, including the weak ones. Every alert remains an observation for a person to check.',
    stats: [
      { value: '94.5%', label: 'fire recall on held-out pictures, with 87.7% precision' },
      { value: '95.4%', label: 'smoke recall on held-out pictures, with 81.5% precision' },
      { value: '0.561', label: 'AP50 for people, vehicles, animals and bags on 600 COCO photos' },
      { value: 'Off by default', label: 'collision detection, until it earns its place on real footage' },
    ],
    note: 'Fire and smoke were measured on pictures from the collection they were trained on, and night, rain, fog and Indian street cameras still need measurement. That calibration is exactly what a first pilot is for.',
  },
  {
    kicker: 'Every safety concern, and how it gets solved',
    title: 'Each concern has a named solution and a human gate.',
    lead: 'Not generic AI claims: concern, detection, corroboration, guidance, human decision.',
    cards: [
      { title: 'Women safety concern -> Sakhi Suraksha', text: 'Discreet SOS, consent-controlled trusted contacts, voluntary check-in, human-reviewed assessment, 112/181 guidance. Location never public without consent.' },
      { title: 'Road accidents -> Sadak Sathi', text: 'Crash, obstruction and wrong-way signals corroborated by location, emergency-lane guidance, manual 108/112/1033 call brief, secondary-accident prevention. No automated fines.' },
      { title: 'Fire and disaster -> Agni Rakshak', text: 'Smoke/fire plus environmental plus citizen signals corroborated before evacuation guidance and human-reviewed advisories. Never evacuate on unverified model output.' },
      { title: 'Child/elderly, crowd, civic -> Parivar, Jan, Nagrik', text: 'Voluntary check-ins and welfare help without covert tracking; crowd density and calm rerouting without identifying attendees; citizen hazard reports with traceable records and honest referral status.' },
      { title: 'Smuggling and weapons -> X-Ray Scan Lens', text: 'Authorised scanner-image analysis zones dense/high-Z material for human inspection. A normal camera cannot X-ray closed bags, and colour alone cannot prove gold, weapon or bomb.' },
      { title: 'Distress and crime cues -> dual-camera agents', text: 'Posture, hand/object, road, perimeter, vitals-proxy and vocal/lip cues from 25 nervous-sync micro-agents, autonomously synced, non-evidentiary where required, SPOC approval before action.' },
    ],
  },
  {
    kicker: 'Already created in the prototype',
    title: 'Live today, click and verify.',
    lead: 'Everything below is deployed and testable now, India-only.',
    cards: [
      { title: 'Automated alerts and continuous reporting', text: '/alerts fires alerts automatically every pulse with all 11 stages, reporting log and status header. Near-me alerts and route updates run on labelled made-up data.' },
      { title: 'Six workflows and flagship demo', text: '/workflows runs the simulated Delhi road accident stage by stage with human approval gate, plus all six safety workflows.' },
      { title: 'Dual-camera multi-agent system', text: '/dual-cam live cameras, 25 micro-agents, six Hindi-English specialists, autonomous agent sync with full message trace, SPOC queue.' },
      { title: 'Open Agentic Web', text: 'Public agent manifest, network JSON, HOCON, site-actions and BYOK runtime, plus a real call to QuakeShield Desk, a site run by another team.' },
      { title: 'Apps and deck', text: '/get signed Android APK, iPhone install profile, web app; this professional HTML pitch deck with navigation, overview and present mode.' },
      { title: 'Evidence', text: 'Every test has an input, an expected and an actual result. The sample alert reaches CRITICAL, the calm one stays LOW, and the India-only guard is tested.' },
    ],
  },
  {
    kicker: 'What is left, honestly',
    title: 'Built prototype, not yet a staffed national service.',
    lead: 'The remaining work is deployment permission, real-world access and calibration, not core logic.',
    cards: [
      { title: 'Server storage deploy', text: 'Durable Object storage code merged; Worker must be attached to the domain instead of Pages with correct token scope for live SPOC persistence.' },
      { title: 'Authorised real cameras', text: 'Sample feed is labelled simulated. Real Indian CCTV needs owner permission and feed path; only the adapter changes, logics stay identical.' },
      { title: 'Store releases', text: 'Signed APK and iPhone profile live today; Play Store and App Store need developer accounts.' },
      { title: 'Calibration pilot', text: 'Night, rain, fog and Indian street camera accuracy must be measured in a 90-day corridor pilot before operational claims.' },
      { title: 'Agent chat with a model', text: 'The cross-site call is recorded in both directions. A model answering through a visitor\'s own key still has to be shown.' },
      { title: 'Never by design', text: 'No facial recognition, covert tracking, automatic dispatch, fines or 112 contact. Humans and lawful authorities keep those powers.' },
    ],
  },
  {
    kicker: 'The pilot',
    title: 'Start with one corridor. Prove it in 90 days.',
    lead: 'We do not ask India to change at once. We ask one city, campus or corridor to run a measured pilot, with success defined before the first camera connects.',
    cards: [
      { title: 'Days 1 to 30: set the baseline', text: 'Choose one corridor or site, connect authorised cameras, record current response times and incident patterns, and calibrate detection on local footage, including night and rain.' },
      { title: 'Days 31 to 60: run it live', text: 'Train operators and responders, run the verify and assign workflow daily, publish verified public notices, and tune alert thresholds to keep false alarms low.' },
      { title: 'Days 61 to 90: judge the evidence', text: 'Compare detection time, verification time, response time, false-alert rate and repeat hotspots against the baseline. Publish the results, good or bad.' },
      { title: 'Then scale what worked', text: 'Extend corridor by corridor, district by district. The architecture already separates organisations and roles, so growth does not mean losing control.' },
    ],
  },
  {
    kicker: 'The ask',
    title: 'Help us make the first place in India measurably safer.',
    lead: 'The platform is built. What it needs now is a real place, real cameras with permission, and people willing to run it properly for 90 days.',
    cards: [
      { title: 'Pilot partners', text: 'A municipality, highway operator, campus, hospital or venue willing to host the first corridor and judge it on evidence.' },
      { title: 'Camera owners', text: 'Organisations with authorised cameras and a lawful basis to use them for safety, starting small and in the open.' },
      { title: 'Mentors and reviewers', text: 'Operators, lawyers, engineers and safety professionals to challenge the system before India is asked to trust it.' },
      { title: 'Citizens', text: 'Report hazards, read the guides, and hold us to the standard on this page: order without fear, peace through preparedness.' },
    ],
    note: 'Explore the live platform from the home page, or report a non-emergency hazard. In an emergency, always call 112.',
  },
];

export function PitchDeckPage() {
  const last = SLIDES.length - 1;
  const fromHash = () => {
    const n = Number(location.hash.replace('#slide-', ''));
    return Number.isInteger(n) && n >= 1 && n <= SLIDES.length ? n - 1 : 0;
  };
  const [index, setIndex] = useState(fromHash);
  const [overview, setOverview] = useState(false);
  const touchX = useRef<number | null>(null);
  const go = useCallback((next: number) => {
    const clamped = Math.min(last, Math.max(0, next));
    setIndex(clamped);
    history.replaceState(null, '', `#slide-${clamped + 1}`);
  }, [last]);

  useEffect(() => {
    document.title = 'Pitch Deck | Make India Safe';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOverview(false); return; }
      if (event.key.toLowerCase() === 'o') { setOverview((v) => !v); return; }
      if (event.key.toLowerCase() === 'f') { void document.documentElement.requestFullscreen?.().catch(() => {}); return; }
      if (event.key === 'ArrowRight' || event.key === 'PageDown' || event.key === ' ') { event.preventDefault(); go(index + 1); }
      if (event.key === 'ArrowLeft' || event.key === 'PageUp') { event.preventDefault(); go(index - 1); }
      if (event.key === 'Home') go(0);
      if (event.key === 'End') go(last);
    };
    addEventListener('keydown', onKey);
    return () => { removeEventListener('keydown', onKey); document.title = 'Make India Safe'; };
  }, [go, index, last]);

  const slide = SLIDES[index] ?? SLIDES[0]!;
  const progress = Math.round(((index + 1) / SLIDES.length) * 100);

  return (
    <div className="pitch">
      <div className="pitch-progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Deck progress">
        <span style={{ width: `${progress}%` }} />
      </div>
      <header className="pitch-top">
        <Link to="/" className="pitch-brand">Make India Safe<small>Pitch deck</small></Link>
        <div className="pitch-top-actions">
          <span aria-live="polite">Slide {index + 1} of {SLIDES.length}</span>
          <button type="button" onClick={() => setOverview(true)}>Overview</button>
          <button type="button" onClick={() => void document.documentElement.requestFullscreen?.().catch(() => {})}>Present</button>
          <a href="/make-india-safe-pitch-deck.html" download="Make-India-Safe-Pitch-Deck.html">Download HTML</a>
          <button type="button" onClick={() => window.print()}>Print or save PDF</button>
          <a href="tel:112" className="pitch-call">Call 112</a>
        </div>
      </header>

      <div className="pitch-body">
        <nav className="pitch-lhs" aria-label="Deck slides">
          <p className="pitch-lhs-title">Slides</p>
          {SLIDES.map((item, i) => (
            <button key={item.title} type="button" className={i === index ? 'on' : ''} aria-current={i === index ? 'true' : undefined}
              onClick={() => { go(i); setOverview(false); }}>
              <span>{String(i + 1).padStart(2, '0')}</span>
              <strong>{item.kicker}</strong>
            </button>
          ))}
          <div className="pitch-lhs-links">
            <a href="/make-india-safe-pitch-deck.html" download="Make-India-Safe-Pitch-Deck.html">Download HTML Deck</a>
            <a href="https://make-india-safe.anchit-tandon.com/">Live prototype</a>
            <Link to="/get">Get the app</Link>
            <Link to="/alerts">Automated alerts</Link>
            <Link to="/workflows">Six workflows</Link>
          </div>
        </nav>
        <div className="pitch-main">
      {overview ? (
        <main className="pitch-overview" aria-label="All slides">
          <h1>All slides</h1>
          <div className="pitch-overview-grid">
            {SLIDES.map((item, i) => (
              <button key={item.title} type="button" className={i === index ? 'on' : ''} onClick={() => { go(i); setOverview(false); }}>
                <span>{String(i + 1).padStart(2, '0')} · {item.kicker}</span>
                <strong>{item.title}</strong>
              </button>
            ))}
          </div>
        </main>
      ) : (
      <main
        className="pitch-stage"
        onTouchStart={(e) => { touchX.current = e.touches[0]?.clientX ?? null; }}
        onTouchEnd={(e) => {
          const start = touchX.current;
          const end = e.changedTouches[0]?.clientX;
          touchX.current = null;
          if (start === null || end === undefined || Math.abs(end - start) < 48) return;
          go(index + (end < start ? 1 : -1));
        }}
      >
        {SLIDES.map((item, i) => (
          <section key={item.title} className={`pitch-slide${item.hero ? ' hero' : ''}${i === index ? ' active' : ''}`} aria-hidden={i !== index}>
            <div className="pitch-slide-head">
              <p className="pitch-kicker">{item.kicker}</p>
              <span className="pitch-slide-no">{String(i + 1).padStart(2, '0')} / {String(SLIDES.length).padStart(2, '0')}</span>
            </div>
            <h1>{item.title}</h1>
            <p className="pitch-lead">{item.lead}</p>
            {item.stats && (
              <dl className="pitch-stats">
                {item.stats.map((stat) => (
                  <div key={stat.label}><dt>{stat.label}</dt><dd>{stat.value}</dd></div>
                ))}
              </dl>
            )}
            {item.cards && (
              <div className="pitch-cards">
                {item.cards.map((card, ci) => (
                  <article key={card.title}><span className="pitch-card-no">{String(ci + 1).padStart(2, '0')}</span><h2>{card.title}</h2><p>{card.text}</p></article>
                ))}
              </div>
            )}
            {item.points && (
              <ul className="pitch-points">
                {item.points.map((point) => <li key={point}>{point}</li>)}
              </ul>
            )}
            {item.note && <p className="pitch-note">{item.note}</p>}
            {i === 0 && (
              <p className="pitch-cta">
                <a href="https://make-india-safe.anchit-tandon.com/">Open the live prototype</a>
                <Link to="/playbooks">Explore Right-Use Playbooks</Link>
                <Link to="/get">Get the mobile app</Link>
                <Link to="/sensors">Try the X-Ray Scan Lens</Link>
              </p>
            )}
            {i === last && (
              <p className="pitch-cta">
                <a href="https://make-india-safe.anchit-tandon.com/">Open the live prototype</a>
                <Link to="/playbooks">Explore Right-Use Playbooks</Link>
                <Link to="/get">Get the mobile app</Link>
                <Link to="/report">Report a hazard</Link>
                <Link to="/privacy">Read the privacy protections</Link>
              </p>
            )}
          </section>
        ))}
      </main>
      )}

        </div>
      </div>
      <nav className="pitch-nav" aria-label="Pitch deck slides">
        <button type="button" onClick={() => go(index - 1)} disabled={index === 0}>Previous{index > 0 ? `: ${SLIDES[index - 1]!.kicker}` : ''}</button>
        <div className="pitch-dots">
          {SLIDES.map((item, i) => (
            <button key={item.title} type="button" aria-label={`Go to slide ${i + 1}: ${item.kicker}`} aria-current={i === index || undefined} className={i === index ? 'on' : ''} onClick={() => go(i)} />
          ))}
        </div>
        <span className="pitch-hint">Arrows, swipe, O for overview, F to present</span>
        <button type="button" onClick={() => go(index + 1)} disabled={index === last}>Next{index < last ? `: ${SLIDES[index + 1]!.kicker}` : ''}</button>
      </nav>
      <p className="sr" role="status">Now showing slide {index + 1}: {slide.kicker}. {slide.title}</p>
    </div>
  );
}
