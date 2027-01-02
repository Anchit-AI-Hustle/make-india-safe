import { useEffect } from 'react';
import { Link } from 'react-router';
import './actions.ts';
import { reporting, useReporting } from './reporting.ts';

export const clock = (t: number) => new Date(t).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false });
export const SEV: Record<string, string> = { LOW: 'Low', ELEVATED: 'Elevated', CRITICAL: 'Critical', UNKNOWN: 'Unknown' };
const KEPT = { server: 'On the server', device: 'This device only', none: 'Not being stored' };

/** Shown on every page that depends on reporting. If reporting stops, this says so as an alert. */
export function StatusBar() {
  const r = useReporting(), s = r.status; useEffect(() => reporting.start(), []);
  const state = !s.running ? 'Paused' : s.stopped ? 'Stopped' : s.lastPulseAt ? 'Running' : 'Starting', bad = !s.running || s.stopped;
  return <section className={`status-bar ${bad ? 'bad' : ''}`} aria-label="Reporting status">
    <dl>
      <div><dt>Reporting</dt><dd data-status="state">{state}</dd></div><div><dt>Last pulse</dt><dd data-status="pulse">{s.lastPulseAt ? clock(s.lastPulseAt) : 'None yet'}</dd></div>
      <div><dt>Severity now</dt><dd data-status="severity" data-sev={s.severity}>{SEV[s.severity]}</dd></div><div><dt>Alerts</dt><dd data-status="alerts">{s.alertsGenerated}</dd></div><div><dt>Waiting for a person</dt><dd data-status="waiting">{s.pendingSpoc}</dd></div>
      <div><dt>Sync quality</dt><dd data-status="sync">{Math.round(s.syncQuality * 100)}%</dd></div><div><dt>Log kept</dt><dd data-status="storage">{KEPT[r.storage]}</dd></div>
    </dl>
    <p>{r.isLive ? 'Live cameras, judged by movement and brightness only.' : 'Made-up sample feed. None of these events are real.'} <Link to="/alerts">See alerts</Link></p>
    {bad && <p role="alert"><strong>{s.running ? 'Reporting has stopped.' : 'Reporting is paused.'}</strong> Nothing is being watched. Do not read this as all clear. {!s.running && <button className="btn small" onClick={() => reporting.resume()}>Resume reporting</button>}</p>}
  </section>;
}
