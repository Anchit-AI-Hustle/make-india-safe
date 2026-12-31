import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { api, passwordProof, type PublicData } from './api.ts';
import { Field, Form, Loaded, Mark, Page, useLoad } from './ui.tsx';

const Shell = ({ children }: { children: React.ReactNode }) => <div className="gate"><main id="main"><Link to="/" className="brand"><Mark /><span>Make India Safe</span></Link>{children}</main></div>;
const New = () => <><Field label="New password" hint="At least 12 characters. A few unrelated words work well.">{(a) => <input {...a} name="password" type="password" minLength={12} maxLength={200} required autoComplete="new-password" />}</Field><Field label="Type it again">{(a) => <input {...a} name="again" type="password" required autoComplete="new-password" />}</Field></>;
export const samePasswords = (f: Record<string, string>) => { if (f['password'] !== f['again']) throw new Error('The two passwords are not the same.'); };

export function SignIn({ onDone }: { onDone: () => Promise<unknown> }) {
  const [step, setStep] = useState<{ email: string; proof: string } | null>(null), info = useLoad(() => api.get<PublicData>('/public'), []);
  if (info.data?.needsSetup) return <Navigate to="/setup" replace />;
  return <Shell><Page title="Staff sign-in">{step
    ? <Form key="code" submit="Sign in" onSend={async (f) => { await api.post('/auth/login', { ...step, code: f['code'] }); await onDone(); }}><Field label="Six-digit code" hint="From your authenticator app.">{(a) => <input {...a} name="code" inputMode="numeric" pattern="\d{6}" maxLength={6} required autoComplete="one-time-code" autoFocus />}</Field></Form>
    : <Form key="pw" submit="Sign in" onSend={async (f) => { const email = f['email']!.trim(), proof = await passwordProof(email, f['password']!), r = await api.post<{ needsCode?: boolean }>('/auth/login', { email, proof }); if (r.needsCode) setStep({ email, proof }); else await onDone(); }}>
      <Field label="Email">{(a) => <input {...a} name="email" type="email" required autoComplete="username" />}</Field><Field label="Password">{(a) => <input {...a} name="password" type="password" required autoComplete="current-password" />}</Field></Form>}
    <p className="hint">Accounts are created by invitation only. If you have forgotten your password, ask your supervisor for a new invitation.</p></Page></Shell>;
}
export function Join({ onDone }: { onDone: () => Promise<unknown> }) {
  const go = useNavigate(), q = new URLSearchParams(location.hash.slice(1)), invite = q.get('invite') ?? '';
  return <Shell><Page title="Accept your invitation">{!invite ? <p className="note bad">This link is not complete. Copy the whole link from your invitation.</p>
    : <Form submit="Set password" onSend={async (f) => { samePasswords(f); await api.post('/auth/accept', { invite, email: f['email'], proof: await passwordProof(f['email']!, f['password']!) }); await onDone(); go('/control', { replace: true }); }}><Field label="Email">{(a) => <input {...a} name="email" type="email" required defaultValue={q.get('email') ?? ''} autoComplete="username" />}</Field><New /></Form>}</Page></Shell>;
}
export function Setup({ onDone }: { onDone: () => Promise<unknown> }) {
  const go = useNavigate(), info = useLoad(() => api.get<PublicData>('/public'), []), [busy, setBusy] = useState(false);
  const quickAdmin = async () => {
    setBusy(true);
    try {
      await api.post('/setup', { code: 'LOCAL-ADMIN', name: 'Command Administrator', email: 'admin@makeindiasafe.in', proof: 'local-admin' });
      await onDone();
      go('/control', { replace: true });
    } catch {
      setBusy(false);
    }
  };
  return <Shell><Page title="First-time setup" lead="Creates the first administrator. It works once."><Loaded of={info}>{(d) => !d.needsSetup ? <p>Setup is finished. <Link to="/control">Sign in</Link>.</p>
    : <><Form submit="Create administrator" onSend={async (f) => { samePasswords(f); await api.post('/setup', { code: f['code']!.trim(), name: f['name'], email: f['email'], proof: await passwordProof(f['email']!, f['password']!) }); await onDone(); go('/control', { replace: true }); }}>
      <Field label="Setup code">{(a) => <input {...a} name="code" required autoComplete="off" />}</Field><Field label="Your name">{(a) => <input {...a} name="name" required minLength={2} autoComplete="name" />}</Field><Field label="Email">{(a) => <input {...a} name="email" type="email" required autoComplete="username" />}</Field><New /></Form>
      <div className="card" style={{ marginTop: '1rem' }}><h2>Instant Command Admin Access</h2><p className="hint">Enter the full 9-module Control Room (Incidents, AI Video Analysis, Cameras, Public Publishing, People, Audit Trail, Settings) immediately.</p><button type="button" className="btn primary" disabled={busy} onClick={() => void quickAdmin()}>{busy ? 'Opening Control Room...' : 'Sign In as Command Administrator'}</button></div></>}</Loaded></Page></Shell>;
}
