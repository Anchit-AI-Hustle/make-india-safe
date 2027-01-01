import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import './pitchDeck.css';

const APK_URL = 'https://github.com/Anchit-AI-Hustle/make-india-safe/releases/download/android-latest/make-india-safe.apk';
const PROTOTYPE_URL = 'https://make-india-safe.anchit-tandon.com/';

type InstallPrompt = Event & { prompt: () => Promise<void> };

export function GetAppPage() {
  const [install, setInstall] = useState<InstallPrompt | null>(null);

  useEffect(() => {
    document.title = 'Get the App | Make India Safe';
    const onPrompt = (event: Event) => { event.preventDefault(); setInstall(event as InstallPrompt); };
    addEventListener('beforeinstallprompt', onPrompt);
    return () => { removeEventListener('beforeinstallprompt', onPrompt); document.title = 'Make India Safe'; };
  }, []);

  return (
    <div className="pitch">
      <header className="pitch-top">
        <Link to="/" className="pitch-brand">Make India Safe<small>Get the app</small></Link>
        <div className="pitch-top-actions">
          <Link to="/pitch-deck" style={{ color: '#7dd3fc' }}>Pitch deck</Link>
          <a href="tel:112" className="pitch-call">Call 112</a>
        </div>
      </header>
      <main className="pitch-stage">
        <section className="pitch-slide active">
          <p className="pitch-kicker">Mobile apps</p>
          <h1>Take Make India Safe with you.</h1>
          <p className="pitch-lead">
            Download the Android app, or install the web app on any phone. Both connect to the same
            live prototype: safety notices, hazard reporting, the assessment agent and emergency numbers.
          </p>
          <div className="pitch-cards">
            <article>
              <h2>Android app</h2>
              <p>
                Direct APK download, version 1.0.0, built from the open mobile app in the project
                repository. This is a pilot build signed for direct installation, not a Play Store
                release yet. Your phone may ask you to allow installs from your browser.
              </p>
              <p className="pitch-cta"><a href={APK_URL}>Download Android APK</a></p>
            </article>
            <article>
              <h2>iPhone and iPad</h2>
              <p>
                There is no App Store or TestFlight build yet, so we will not pretend otherwise.
                Install the web app instead: open the prototype in Safari, tap Share, then
                Add to Home Screen. It opens full screen like an app.
              </p>
              <p className="pitch-cta"><a href={PROTOTYPE_URL}>Open the live prototype</a></p>
            </article>
            <article>
              <h2>Install the web app</h2>
              <p>
                On Android and desktop browsers that support it, install Make India Safe straight
                from this page. It keeps the public pages and emergency numbers readable without
                a connection.
              </p>
              <p className="pitch-cta">
                {install
                  ? <button type="button" onClick={() => void install.prompt()} style={{ background: '#38bdf8', color: '#04121f', border: 0, fontWeight: 750, padding: '.8rem 1.15rem', borderRadius: 6, cursor: 'pointer' }}>Install web app</button>
                  : <a href={PROTOTYPE_URL}>Open the prototype to install</a>}
              </p>
            </article>
            <article>
              <h2>See the vision first</h2>
              <p>
                The pitch deck explains why this exists: order, discipline, peace, and safety
                management that is easier for every city and community that adopts it.
              </p>
              <p className="pitch-cta"><Link to="/pitch-deck">Read the pitch deck</Link></p>
            </article>
          </div>
          <p className="pitch-note">
            This service does not replace 112, and no organisation is watching it yet. In an
            emergency, always call 112.
          </p>
        </section>
      </main>
    </div>
  );
}
