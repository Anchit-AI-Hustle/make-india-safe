import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import './pitchDeck.css';

type Card = { title: string; text: string };
/** One safety concern: why it matters, how it is handled, what can be tried now and what is missing. */
type Concern = { how: string; person: string; now: string; try: string; label: string; left: string };
type Slide = {
  concern?: Concern;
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
    title: 'Ten safety concerns. One answer.',
    lead: 'Why India needs this, how each concern is handled, what you can try today and what is still missing.',
    cards: [
      { title: 'The need', text: 'Slides 3 to 5: the human cost, why it keeps happening, and the ten concerns at a glance.' },
      { title: 'Concern by concern', text: 'Slides 6 to 15: one slide each, with the reason, the solution, what works today and what is left.' },
      { title: 'The product and trust', text: 'Slides 16 to 23: how it works, what is built, where it fits, privacy limits and measured accuracy.' },
      { title: 'Next steps', text: 'Slides 24 to 26: what is left, the 90-day pilot and the ask.' },
    ],
    note: 'Only five minutes? Show slides 1, 3, 5, 7, 18, 24 and 26.',
  },
  {
    kicker: 'Why India needs this',
    title: 'The cost of reacting late is measured in lives.',
    lead: 'India does not lack cameras, control rooms or brave responders. It lacks one calm, shared picture of danger as it develops, early enough to prevent harm instead of only recording it.',
    stats: [
      { value: '1,84,769', label: 'people killed on Indian roads in 2025, about 506 every day' },
      { value: '4,41,534', label: 'cases of crime against women registered in 2024' },
      { value: '1,87,702', label: 'cases of crime against children registered in 2024' },
      { value: '5,888', label: 'people killed in fire accidents in 2024' },
    ],
    note: 'Sources: Ministry of Road Transport and Highways, Road Accidents in India 2025; National Crime Records Bureau, Crime in India 2024 and Accidental Deaths and Suicides in India 2024. Registered cases are not all cases. This platform has not yet reduced any of these numbers; a pilot has to show whether it can.',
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
    kicker: 'Ten concerns at a glance',
    title: 'Ten reasons this is needed.',
    lead: 'Each has its own slide: why it matters, how it is handled, who decides, what you can try now and what is left.',
    points: [
      'Women\'s safety: a quiet way to ask for help',
      'Road accidents: early sight of a crash, and no second one',
      'Fire and smoke: early signs, checked before anyone is told to leave',
      'Children and older people: check-ins the family chose',
      'Crowds: space made before a crush',
      'Everyday hazards: reports that can be followed',
      'Hidden weapons and smuggling: a marked picture for the screener',
      'People who cannot call for help: signs of distress, seen by a person',
      'Slow, scattered response: one queue with one owner',
      'Rumours and panic: verified notices, sooner',
    ],
  },
  {
    kicker: 'Concern 1: Women\'s safety',
    title: 'Help that starts quietly, and only with consent.',
    lead: '4,41,534 cases of crime against women were registered in India in 2024. Someone who feels followed often cannot speak on a call, and many never report it.',
    concern: {
      how: 'Sakhi Suraksha lets a person say they feel unsafe, or miss a check-in they set up. It gives 112 and 181 at once, then offers to share the case. The place is left out unless the person agrees.',
      person: 'The person chooses what is shared. A trained human reviews it before anyone acts.',
      now: 'The full flow runs on a made-up case.', try: '/workflows', label: 'Run Sakhi Suraksha',
      left: 'Real cases need the server, trained reviewers and a partner helpline.',
    },
    note: 'Source: Crime in India 2024, NCRB.',
  },
  {
    kicker: 'Concern 2: Road accidents',
    title: 'See the crash early. Prevent the second one.',
    lead: '5,03,945 road accidents killed 1,84,769 people in 2025. Driving on the wrong side was the second biggest cause, behind speeding.',
    concern: {
      how: 'Sadak Sathi weighs wrong-way driving, a stopped vehicle and citizen reports together. It drafts what to say to 108 or 112 and a notice for drivers behind.',
      person: 'A person makes the call and approves the notice. No number plates are read and no fine is issued.',
      now: 'The simulated Delhi crash runs in under two minutes. Crash Studio checks your own video on your device.', try: '/workflows', label: 'Run the Delhi crash',
      left: 'Real roadside cameras, a live traffic source, and crash detection good enough to switch on. In tests it also flagged 15 of 20 ordinary clips.',
    },
    note: 'Source: Road Accidents in India 2025, MoRTH.',
  },
  {
    kicker: 'Concern 3: Fire and smoke',
    title: 'Spot smoke early. Never evacuate on a guess.',
    lead: '5,888 people died in fire accidents in 2024. Smoke is often on camera before anyone is looking at the screen.',
    concern: {
      how: 'Agni Rakshak looks for fire and smoke, then checks it against heat and citizen reports before it suggests anything.',
      person: 'One machine reading is never enough. A person looks, calls 101 and approves any notice.',
      now: 'Fire and smoke detection runs in your browser. The fire workflow runs on made-up readings.', try: '/crash-studio', label: 'Check a picture or clip',
      left: 'Testing at night, in rain and on Indian street cameras, and real heat sensors.',
    },
    note: 'Source: Accidental Deaths and Suicides in India 2024, NCRB.',
  },
  {
    kicker: 'Concern 4: Children and older people',
    title: 'Check-ins a family chooses. No hidden tracking.',
    lead: 'In 2024, 1,87,702 cases of crime against children and 32,602 against people over 60 were registered, and 98,375 children were reported missing.',
    concern: {
      how: 'Parivar Mitra notices when an agreed check-in is late. It says who to call first, then offers 112, 1098 for a child or 14567 for an older person.',
      person: 'The family agrees before anything is shared, and the place is rounded to about 1 km.',
      now: 'The check-in flow runs on a made-up case.', try: '/workflows', label: 'Run Parivar Mitra',
      left: 'Reminders on a real phone, server storage and a welfare team to respond.',
    },
    note: 'Source: Crime in India 2024, NCRB.',
  },
  {
    kicker: 'Concern 5: Crowds',
    title: 'Act while there is still room to act.',
    lead: 'Stampedes killed 147 people in 2024, up from 32 in 2023. Crowds become dangerous in minutes, often at a stair or a closed exit.',
    concern: {
      how: 'Jan Suraksha estimates how packed a place is and whether people are moving unevenly, then suggests opening exits and a calm notice.',
      person: 'Staff decide. Nobody in the crowd is identified or suspected.',
      now: 'The crowd workflow runs on a made-up footbridge. The video engine flags a crowd above a set size.', try: '/workflows', label: 'Run Jan Suraksha',
      left: 'Venue cameras with permission, and a limit set for each place.',
    },
    note: 'Source: Accidental Deaths and Suicides in India 2024, NCRB.',
  },
  {
    kicker: 'Concern 6: Everyday hazards',
    title: 'A report that does not disappear.',
    lead: 'Potholed roads alone saw 4,001 accidents and 2,011 deaths in 2025. An open manhole or a fallen wire is usually known to neighbours first.',
    concern: {
      how: 'Nagrik Setu turns a citizen report into a numbered record with a place and a status, and drafts a referral to the right body.',
      person: 'A person approves the referral. It never says an authority has it without their receipt.',
      now: 'The report flow runs on a made-up manhole. Near-me and route alerts run on labelled sample data.', try: '/alerts', label: 'See near-me alerts',
      left: 'A connected municipal system, and the server that keeps public reports.',
    },
    note: 'Source: Road Accidents in India 2025, MoRTH.',
  },
  {
    kicker: 'Concern 7: Hidden weapons and smuggling',
    title: 'Show the screener where to look.',
    lead: 'A tired screener has seconds per bag. Dense or shielded items are easy to miss in a busy queue.',
    concern: {
      how: 'The X-Ray Scan Lens colours dense metal and organic shapes in a scanner picture and marks the areas worth opening.',
      person: 'The screener opens the bag and decides. Colour alone never proves gold, a weapon or a bomb.',
      now: 'The lens works in the browser on scanner pictures.', try: '/sensors', label: 'Open the Scan Lens',
      left: 'Real scanners, their picture formats, and measured accuracy. An ordinary camera cannot see inside a bag.',
    },
  },
  {
    kicker: 'Concern 8: People who cannot call for help',
    title: 'Notice distress, and ask a person to look.',
    lead: 'Someone who has collapsed, is being held or is in shock cannot dial a number.',
    concern: {
      how: 'Two cameras feed 25 small checks on posture, hands, movement and voice. Specialist agents compare them and say when they disagree.',
      person: 'These signs are never evidence. A reviewer must approve before anything happens.',
      now: 'Open it on a phone or laptop with a camera. Live scores use movement and brightness only.', try: '/dual-cam', label: 'Open the two cameras',
      left: 'Real posture and voice models, tested on people who agreed to it. Two cameras always leave blind spots.',
    },
  },
  {
    kicker: 'Concern 9: Slow, scattered response',
    title: 'One queue, one owner, one clock.',
    lead: '112 already works in every state and union territory. Before and around that call, details still sit in registers, chats and memory.',
    concern: {
      how: 'Every incident moves through the same steps: checked, assigned, accepted, on scene, resolved. Late ones go up automatically.',
      person: 'Nothing can be assigned before a person verifies it.',
      now: 'The eleven-stage alert loop runs by itself every three seconds on sample data.', try: '/alerts', label: 'Watch the alert loop',
      left: 'The control room is built and tested, but its server is not running on the live site yet. No 112 link exists.',
    },
    note: 'Source: Ministry of Home Affairs, ERSS-112.',
  },
  {
    kicker: 'Concern 10: Rumours and panic',
    title: 'Verified words, sooner.',
    lead: 'The government\'s fact-check unit found 583 false stories among the messages sent to it in 2024. In an emergency, a rumour can move a crowd.',
    concern: {
      how: 'The advisory agent drafts a short, calm notice from the facts in the case.',
      person: 'A named person approves every notice. Nothing is broadcast automatically.',
      now: 'A drafted notice waits for approval in the road, fire and crowd workflows.', try: '/workflows', label: 'See a notice wait',
      left: 'Server storage for real notices, drafted corrections when facts change, and agreed channels to reach people.',
    },
    note: 'Source: PIB Fact Check Unit figures given to the Lok Sabha, March 2025.',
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
    title: 'Open it and try it.',
    lead: 'The first five work on the live site now. The last one is built and tested, but not running there yet.',
    cards: [
      { title: 'Automatic reporting: /alerts', text: 'It reports every three seconds through 11 stages and opens an alert when it finds danger. It runs on made-up data until you use your own cameras.' },
      { title: 'Six workflows: /workflows', text: 'One for each group of concerns, all with a human approval step. Includes the simulated Delhi crash.' },
      { title: 'Cameras, map and 360: /cameras, /gods-eye', text: 'Your own device camera live, any place in India from above, and recorded 360 pictures. No outside CCTV is connected yet, and the page says so.' },
      { title: 'On-device checks: /crash-studio, /sensors', text: 'People, vehicles, animals, bags, fire and smoke in your own pictures and video, plus the X-Ray Scan Lens.' },
      { title: 'Open Agentic Web: /agentic-web', text: 'Ten agents that other sites can find and ask. Tested in both directions with QuakeShield Desk, a site run by another team. Android and iPhone apps are at /get.' },
      { title: 'Control room: built, not live', text: 'Incident queue, roles, registered cameras, evidence and an audit record that shows tampering. It passes its tests and waits for its server.' },
    ],
    note: 'Every test has an input, an expected result and an actual result, in docs/test-evidence.md.',
  },
  {
    kicker: 'Where it fits',
    title: 'One system, many places that need order.',
    lead: 'Anywhere people gather, move or wait, the same pattern applies: see early, verify calmly, respond with ownership, learn from every incident.',
    cards: [
      { title: 'Cities and municipalities', text: 'Junctions, markets, bus stands and public corridors. Spot congestion, blocked emergency access, fires and crowd surges before they cascade.' },
      { title: 'Highways and corridors', text: 'Wrong-way vehicles, stationary vehicles, near misses and crashes on stretches where minutes decide outcomes and patrols cannot be everywhere.' },
      { title: 'Campuses, hospitals, malls', text: 'Gates, parking, lobbies and restricted areas. A small security team gains a second pair of eyes, with a record of every decision.' },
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
      { title: 'Humans stay in charge', text: 'An officer can prepare a draft challan or FIR note, but the platform never issues one, and it does not contact emergency services. It supports the people and systems, including 112, that already hold that authority.' },
    ],
    note: 'Each deployment should be reviewed against the Digital Personal Data Protection Act 2023 and the surveillance and evidence law that applies to the organisation using it.',
  },
  {
    kicker: 'The superpower lens',
    title: 'Give every authorised lens more to see, honestly.',
    lead: 'The ambition is to miss less: hidden weapons, smuggled dense material, signs of distress. Physics sets the limit, and the platform says where it is.',
    cards: [
      { title: 'X-Ray Scan Lens', text: 'Analyse dual-energy scanner images in the browser: high-Z metal, organic masses and shielded dense blocks are marked, so a screener knows where to look first.' },
      { title: 'On-device camera checks', text: 'Finds people, vehicles, fire, smoke and crowds in your own pictures and video, and shouting in recorded clips, all flagged for a human. A normal camera cannot see through closed bags or vehicles, and we never claim it can.' },
      { title: 'Crime detection catalogue', text: 'Fire, smoke, altercations, falls, wrong-way driving, congestion, restricted areas, unattended bags, crowd surges and distress sounds, with a human gate before any action. Accuracy is published where it has been measured.' },
      { title: 'Rule-followable by design', text: 'Authorised cameras and scanners only, named owners, legal basis recorded, no face recognition, nothing public by default, and a tamper-evident audit record. Safe has to mean safe from misuse too.' },
    ],
    note: 'Try it in the prototype: X-Ray and Sensors for the Scan Lens, Behavior AI for movement and shouting, Crash Studio for on-device video analysis.',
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
    kicker: 'What is left, honestly',
    title: 'A working prototype, not yet a service.',
    lead: 'Most of what is left needs permission, partners and measurement.',
    cards: [
      { title: '1. Switch on the server', text: 'Needs Cloudflare access from the owner. Until then, logs and decisions stay in each visitor\'s browser, and the public cannot send reports.' },
      { title: '2. Connect real cameras', text: 'Needs an owner\'s permission, a recorded legal basis and a small computer beside each camera.' },
      { title: '3. Connect real sources', text: 'No live traffic, accident, municipal or 112 system is connected. Each needs an agreement.' },
      { title: '4. Measure in India', text: 'Night, rain, fog and Indian street cameras are not yet measured. Live cameras are scored on movement and brightness only.' },
      { title: '5. Finish the apps and chat', text: 'Play Store and App Store releases, and an AI model answering through a visitor\'s own key, still have to be shown.' },
      { title: 'Never, by design', text: 'No face recognition, hidden tracking, automatic dispatch, automatic fines or automatic 112 calls.' },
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
    lead: 'The prototype works. What it needs now is a real place, real cameras with permission, and people willing to run it properly for 90 days.',
    cards: [
      { title: 'Pilot partners', text: 'A municipality, highway operator, campus, hospital or venue willing to host the first corridor and judge it on evidence.' },
      { title: 'Camera owners', text: 'Organisations with authorised cameras and a lawful basis to use them for safety, starting small and in the open.' },
      { title: 'Mentors and reviewers', text: 'Operators, lawyers, engineers and safety professionals to challenge the system before India is asked to trust it.' },
      { title: 'Citizens', text: 'Try the prototype, read the guides, and hold us to the standard on this page: order without fear, peace through preparedness.' },
    ],
    note: 'Explore the live platform from the home page, or read the safety guides. In an emergency, always call 112.',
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
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === ' ' && event.target instanceof Element && event.target.closest('button, a')) return;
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
              <strong>{item.kicker.replace(/^Concern \d+: /, '')}</strong>
            </button>
          ))}
          <div className="pitch-lhs-links">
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
            {item.concern && <dl className="pitch-concern">
              <div><dt>How it is solved</dt><dd>{item.concern.how}</dd></div>
              <div><dt>Who decides</dt><dd>{item.concern.person}</dd></div>
              <div><dt>What works today</dt><dd>{item.concern.now} <Link to={item.concern.try}>{item.concern.label}</Link></dd></div>
              <div><dt>What is left</dt><dd>{item.concern.left}</dd></div>
            </dl>}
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
                <Link to="/guides">Read the safety guides</Link>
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
