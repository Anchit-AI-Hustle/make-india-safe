import heads from '../../../eval/results/heads.json';
import crash from '../../../eval/results/crash_clips.json';
import detector from '../../../eval/results/detector.json';
import { Page } from './ui.tsx';

type Score = { n: number; positives: number; precision: number; recall: number; false_alarm_rate: number };
const NAME: Record<string, string> = { fire: 'Fire', smoke: 'Smoke', crash_region: 'Crash, single picture', altercation: 'Fight or assault' };
const pc = (v: number) => `${Math.round(v * 100)}%`;
/** Shows the stored evaluation results. The numbers come from eval/results and are never typed by hand. */
export default function AccuracyPage() {
  return <Page title="How accurate is it?" lead="Measured on footage the models had not seen. Your cameras will differ, so check results on your own footage before relying on them.">
    <div className="card"><div className="scroll" tabIndex={0} role="region" aria-label="Accuracy table"><table><thead><tr><th>Event</th><th>Tested on</th><th>Samples</th><th>Real events found</th><th>Alerts that were right</th><th>False alarms on normal footage</th></tr></thead>
      <tbody>{Object.entries(heads as unknown as Record<string, { tests: Record<string, Score> }>).flatMap(([k, h]) => Object.entries(h.tests).map(([t, s]) => <tr key={k + t}><td>{NAME[k] ?? k}</td><td>{t}</td><td>{s.n}</td><td>{pc(s.recall)}</td><td>{pc(s.precision)}</td><td>{pc(s.false_alarm_rate)}</td></tr>))}</tbody></table></div></div>
    <p className="note bad">Crash detection is not reliable enough to raise alerts by itself. On {crash.clips} short CCTV clips the whole engine flagged {crash.tp} of {crash.tp + crash.fn} real crashes, but also {crash.fp} of {crash.fp + crash.tn} clips of ordinary traffic. It is switched off for live cameras and is an experimental choice when staff analyse a video.</p>
    <p className="hint">Finding people, vehicles, animals and bags: average precision {detector.ap50} at half overlap on {detector.images} everyday photos from {detector.dataset}.</p>
    <div className="cards"><section className="card"><h2>Follow rules you set</h2><p>Wrong direction, stopped vehicles, people on the road, restricted areas, crowds, possible near misses, speed and signals use the areas you mark on each camera. They have not been scored on a labelled dataset yet.</p></section>
      <section className="card"><h2>Not detected</h2><p>Theft, robbery, weapons, helmets, seatbelts, harassment and identity. Staff can still add these by hand. The software does not read lips, transcribe speech or recognise faces.</p></section></div>
  </Page>;
}
