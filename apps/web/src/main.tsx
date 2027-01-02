import '@fontsource-variable/overpass/index.css';
import '@fontsource-variable/overpass-mono/index.css';
import { lazy, StrictMode, Suspense, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router';
import { Join, Setup, SignIn } from './account.tsx';
import { CamerasPage, PeoplePage, PublishPage, RecordsPage, SettingsPage } from './admin.tsx';
import { api, ApiError, type Me, type Role } from './api.ts';
import { AgentPage } from './agent.tsx';
import { CctvWallPage, CrimeOpsPage } from './command.tsx';
import { ControlLayout, DESK, IncidentsPage, MapPage, OverviewPage, useMe } from './control.tsx';
import { IncidentPage } from './incident.tsx';
import { GodsEyePublic, Guides, Notices, Privacy, PublicLayout, Report } from './public.tsx';
import { Empty, Page } from './ui.tsx';
import './styles.css';

const AnalysePage = lazy(() => import('./analyse.tsx')), AccuracyPage = lazy(() => import('./accuracy.tsx'));
const BehaviorAiPage = lazy(() => import('./behaviorAi.tsx').then((m) => ({ default: m.BehaviorAiPage })));
const PlaybooksPage = lazy(() => import('./playbooks.tsx').then((m) => ({ default: m.PlaybooksPage })));
const AgenticWebPage = lazy(() => import('./agenticWeb.tsx').then((m) => ({ default: m.AgenticWebPage })));
const CrashStudioPage = lazy(() => import('./commandModules.tsx').then((m) => ({ default: m.CrashStudioPage })));
const SensorsXrayPage = lazy(() => import('./commandModules.tsx').then((m) => ({ default: m.SensorsXrayPage })));
const RoadSafetyPage = lazy(() => import('./commandModules.tsx').then((m) => ({ default: m.RoadSafetyPage })));
const DispatchDefensePage = lazy(() => import('./commandModules.tsx').then((m) => ({ default: m.DispatchDefensePage })));
const PitchDeckPage = lazy(() => import('./pitchDeck.tsx').then((m) => ({ default: m.PitchDeckPage })));
const GetAppPage = lazy(() => import('./getApp.tsx').then((m) => ({ default: m.GetAppPage })));
const DualCamPage = lazy(() => import('./dualCam.tsx').then((m) => ({ default: m.DualCamPage })));
const AlertsPage = lazy(() => import('./alerts.tsx').then((m) => ({ default: m.AlertsPage })));
const WorkflowsPage = lazy(() => import('./workflows.tsx').then((m) => ({ default: m.WorkflowsPage })));
const SEE: Role[] = [...DESK, 'auditor'];
/** Hides pages a role cannot use. The server checks every request again. */
function Only({ roles, children }: { roles: Role[]; children: React.ReactNode }) { const { me } = useMe(); return roles.includes(me.user.role) ? <Suspense fallback={<p className="loading" role="status">Loading</p>}>{children}</Suspense> : <Navigate to="/control" replace />; }
const Load = ({ children }: { children: React.ReactNode }) => <Suspense fallback={<p className="loading" role="status">Loading</p>}>{children}</Suspense>;
const Lost = () => <Page title="Page not found"><Empty title="There is nothing at this address"><Link className="btn" to="/">Go to Home</Link></Empty></Page>;

function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined), [down, setDown] = useState(false);
  const refresh = useCallback(async () => { try { setMe((await api.get<{ signedIn: boolean }>('/session')).signedIn ? await api.get<Me>('/me') : null); setDown(false); } catch (e) { if (e instanceof ApiError && e.status === 401) setMe(null); else setDown(true); } }, []);
  useEffect(() => { const out = () => setMe(null); addEventListener('mis-signed-out', out); return () => removeEventListener('mis-signed-out', out); }, []);
  const signOut = async () => { await api.post('/auth/logout').catch(() => {}); setMe(null); };
  return <BrowserRouter><Routes>
    <Route element={<PublicLayout />}>
      <Route index element={<Notices />} />
      <Route path="gods-eye" element={<GodsEyePublic />} />
      <Route path="dual-cam" element={<Load><DualCamPage /></Load>} />
      <Route path="alerts" element={<Load><AlertsPage /></Load>} />
      <Route path="workflows" element={<Load><WorkflowsPage /></Load>} />
      <Route path="agent" element={<AgentPage />} />
      <Route path="agentic-web" element={<Load><AgenticWebPage /></Load>} />
      <Route path="behavior-ai" element={<Load><BehaviorAiPage /></Load>} />
      <Route path="dual-cam" element={<Load><DualCamPage /></Load>} />
      <Route path="playbooks" element={<Load><PlaybooksPage /></Load>} />
      <Route path="crime-ops" element={<CrimeOpsPage />} />
      <Route path="cameras" element={<CctvWallPage />} />
      <Route path="crash-studio" element={<Load><CrashStudioPage /></Load>} />
      <Route path="sensors" element={<Load><SensorsXrayPage /></Load>} />
      <Route path="road-safety" element={<Load><RoadSafetyPage /></Load>} />
      <Route path="dispatch" element={<Load><DispatchDefensePage /></Load>} />
      <Route path="report" element={<Report />} />
      <Route path="guides" element={<Guides />} />
      <Route path="privacy" element={<Privacy />} />
      <Route path="command" element={<Navigate to="/" replace />} />
      <Route path="command/gods-eye" element={<Navigate to="/gods-eye" replace />} />
      <Route path="command/crime-ops" element={<Navigate to="/crime-ops" replace />} />
      <Route path="command/cameras" element={<Navigate to="/cameras" replace />} />
      <Route path="command/crash-studio" element={<Navigate to="/crash-studio" replace />} />
      <Route path="command/sensors" element={<Navigate to="/sensors" replace />} />
      <Route path="command/road-safety" element={<Navigate to="/road-safety" replace />} />
      <Route path="command/dispatch" element={<Navigate to="/dispatch" replace />} />
      <Route path="*" element={<Lost />} />
    </Route>
    <Route path="pitch-deck" element={<Load><PitchDeckPage /></Load>} />
    <Route path="get" element={<Load><GetAppPage /></Load>} />
    <Route path="join" element={<Join onDone={refresh} />} /><Route path="setup" element={<Setup onDone={refresh} />} />
    <Route path="control" element={<Gate me={me} down={down} refresh={refresh} />}><Route index element={<OverviewPage />} /><Route path="incidents" element={<IncidentsPage />} /><Route path="incidents/:id" element={<IncidentPage />} />
      <Route path="spoc" element={<Only roles={DESK}><DualCamPage /></Only>} /><Route path="analyse" element={<Only roles={DESK}><AnalysePage /></Only>} /><Route path="behavior-ai" element={<Only roles={DESK}><BehaviorAiPage /></Only>} /><Route path="accuracy" element={<Only roles={SEE}><AccuracyPage /></Only>} /><Route path="map" element={<Only roles={SEE}><MapPage /></Only>} /><Route path="cameras" element={<Only roles={SEE}><CamerasPage /></Only>} /><Route path="publish" element={<Only roles={SEE}><PublishPage /></Only>} /><Route path="people" element={<Only roles={SEE}><PeoplePage /></Only>} />
      <Route path="records" element={<Only roles={['admin', 'supervisor', 'auditor']}><RecordsPage /></Only>} /><Route path="settings" element={<SettingsPage onSignOut={signOut} />} /><Route path="*" element={<Lost />} /></Route>
  </Routes></BrowserRouter>;
}
function Gate({ me, down, refresh }: { me: Me | null | undefined; down: boolean; refresh: () => Promise<void> }) {
  useEffect(() => { if (me === undefined) void refresh(); }, [me, refresh]);
  if (me === undefined) return <div className="gate"><main>{down ? <div className="note bad" role="alert"><p>The control room cannot be reached.</p><button className="btn" onClick={() => void refresh()}>Try again</button></div> : <p className="loading" role="status">Loading</p>}</main></div>;
  return me ? <ControlLayout me={me} refresh={refresh} /> : <SignIn onDone={refresh} />;
}
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js');
