import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import './getApp.css';

// Pattern follows The Third Eye /get page: the one link to send to a phone,
// every download on one page, and unpublished downloads are hidden rather
// than left to 404.
const APK_URL = 'https://github.com/Anchit-AI-Hustle/make-india-safe/releases/download/android-latest/make-india-safe.apk';
const RELEASE_API = 'https://api.github.com/repos/Anchit-AI-Hustle/make-india-safe/releases/tags/android-latest';
const PROTOTYPE_URL = 'https://make-india-safe.anchit-tandon.com/';
const GET_URL = 'https://make-india-safe.anchit-tandon.com/get';

type Platform = 'android' | 'ios-safari' | 'ios-other' | 'desktop' | 'installed';
type InstallPrompt = Event & { prompt: () => Promise<void> };

function detectPlatform(): Platform {
  const standalone = matchMedia('(display-mode: standalone)').matches
    || (navigator as { standalone?: boolean }).standalone === true;
  if (standalone) return 'installed';
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'android';
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  if (ios) return /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//i.test(ua) ? 'ios-other' : 'ios-safari';
  return 'desktop';
}

export function GetAppPage() {
  const [platform, setPlatform] = useState<Platform>('desktop');
  const [apkPublished, setApkPublished] = useState<boolean | null>(null);
  const [install, setInstall] = useState<InstallPrompt | null>(null);

  useEffect(() => {
    document.title = 'Download Make India Safe';
    setPlatform(detectPlatform());
    const onPrompt = (event: Event) => { event.preventDefault(); setInstall(event as InstallPrompt); };
    addEventListener('beforeinstallprompt', onPrompt);
    // A release that is not published yet would 404, so check before showing it.
    fetch(RELEASE_API, { headers: { Accept: 'application/vnd.github+json' } })
      .then((r) => setApkPublished(r.ok))
      .catch(() => setApkPublished(false));
    return () => { removeEventListener('beforeinstallprompt', onPrompt); document.title = 'Make India Safe'; };
  }, []);

  const androidCard = (
    <section className="get-card">
      <h2>Android</h2>
      {apkPublished ? (
        <>
          <a href={APK_URL} className="get-btn">Download for Android</a>
          <p>Open the downloaded file and allow installs from your browser when asked.</p>
        </>
      ) : (
        <>
          <p>
            {apkPublished === null ? 'Checking for the Android build...' : 'The Android APK build is not published yet.'}{' '}
            Install the web app meanwhile: it has the same notices, reporting, agent and emergency numbers.
          </p>
          {install
            ? <button type="button" className="get-btn" onClick={() => void install.prompt()}>Install web app</button>
            : <a href={PROTOTYPE_URL} className="get-btn">Open the live prototype</a>}
          <p>In Chrome, tap the menu, then Install app or Add to Home screen.</p>
        </>
      )}
    </section>
  );

  const iosCard = (
    <section className="get-card">
      <h2>iPhone and iPad</h2>
      {platform === 'ios-other' && <p className="get-warn">Open this page in Safari first: Apple only installs from Safari.</p>}
      <a href="/install/make-india-safe.mobileconfig" className="get-btn">Install on iPhone</a>
      <p>Open this page in Safari, tap Allow, then Settings, Profile Downloaded, Install.</p>
      <p>Make India Safe is then on your home screen, full screen like an app.</p>
      <p className="get-muted">
        There is no App Store or TestFlight build yet. When one is published, it will appear here.
      </p>
    </section>
  );

  return (
    <main className="get">
      <div className="get-col">
        <div className="get-head">
          <img src="/icon.svg" alt="" width={72} height={72} />
          <h1>Download Make India Safe</h1>
          <p>Pick your phone. Safety notices, hazard reporting, the assessment agent and emergency numbers, in your pocket.</p>
        </div>

        {platform === 'installed' && <p className="get-card get-done">You are already using the installed app.</p>}
        {platform === 'android' && androidCard}
        {(platform === 'ios-safari' || platform === 'ios-other') && iosCard}
        {platform === 'desktop' && (
          <>
            <section className="get-card get-qr">
              <img src="/get-qr.svg" alt="Scan to install Make India Safe on your phone" width={176} height={176} />
              <div>
                <h2>Point your phone camera here</h2>
                <p>Android downloads the app. iPhone puts it on your home screen.</p>
                <p>Or open <span>{GET_URL.replace(/^https?:\/\//, '')}</span> on your phone.</p>
              </div>
            </section>
            {androidCard}
            {iosCard}
          </>
        )}

        <p className="get-foot">
          <Link to="/pitch-deck">Pitch deck</Link>
          <a href={PROTOTYPE_URL}>Live prototype</a>
          <a href="tel:112">Call 112</a>
        </p>
        <p className="get-muted get-centre">
          This service does not replace 112, and no organisation is watching it yet. In an emergency, always call 112.
        </p>
      </div>
    </main>
  );
}
