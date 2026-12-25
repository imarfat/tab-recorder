import { useEffect, useState } from 'react';
import { Msg, request } from '../lib/messages';
import {
  defaultSettings,
  Status,
  type Recording,
  type Settings,
} from '../lib/types';
import { Alert, Header, Icon, PrivacyNote, RecordingCard } from './common';
import { Select } from './Select';

export function RecordingsPage({
  onBack,
  onPrivacy,
}: { onBack?: () => void; onPrivacy?: () => void } = {}) {
  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [settings, setSettings] = useState(defaultSettings);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const refresh = async () => {
    try {
      const snapshot = await request();
      setSettings(snapshot.settings);
      setRecordings(await request<Recording[]>({ type: Msg.List }));
      setError('');
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Could not read local recordings.',
      );
    } finally {
      setLoaded(true);
    }
  };
  useEffect(() => {
    void refresh();
    const poll = setInterval(() => void refresh(), 3000);
    return () => clearInterval(poll);
  }, []);
  const finished = recordings.filter((r) =>
    [Status.Ready, Status.Interrupted, Status.Saved].some(
      (s) => s === r.status,
    ),
  );
  return (
    <main className={onBack ? 'popup popup-recordings' : 'page'}>
      {onBack ? (
        <header className="settings-header">
          <button
            className="icon-button back-button"
            onClick={onBack}
            aria-label="Back to recorder"
            title="Back to recorder"
            autoFocus
          >
            <Icon name="arrow" />
          </button>
          <h1>Recent recordings</h1>
        </header>
      ) : (
        <>
          <Header subtitle="Your audio. On your device." />
          <div className="page-intro">
            <span className="eyebrow">LOCAL LIBRARY</span>
            <h1>Recent recordings</h1>
            <p>
              A safe place for audio you’ve captured. Save a copy whenever
              you’re ready.
            </p>
          </div>
        </>
      )}
      <div className="recordings-content">
        {error && <Alert>{error}</Alert>}
        {recordings.length > finished.length && (
          <p className="info-banner">
            {onBack
              ? 'A recording is in progress. Go back to pause or stop it.'
              : 'A recording is in progress. Open the extension popup to pause or stop it.'}
          </p>
        )}
        {!finished.length && loaded && !error ? (
          <section className="empty-state">
            <Icon name="wave" size={40} />
            <h2>
              {onBack
                ? 'No recordings yet'
                : 'Your next recording starts in a tab.'}
            </h2>
            <p>
              {onBack ? (
                'Go back to the recorder to capture audio from your current tab.'
              ) : (
                <>
                  Open a website, click Tab Recorder in your toolbar,
                  <br />
                  and press the record button.
                </>
              )}
            </p>
          </section>
        ) : (
          <div className="recordings-list">
            {finished.map((r) => (
              <RecordingCard
                compact
                key={r.id}
                recording={r}
                settings={settings}
                onChange={() => void refresh()}
              />
            ))}
          </div>
        )}
        {!loaded && <p role="status">Loading local recordings…</p>}
        <PrivacyNote onPrivacy={onPrivacy} />
      </div>
    </main>
  );
}
export function SettingsPage({
  onBack,
  onPrivacy,
}: { onBack?: () => void; onPrivacy?: () => void } = {}) {
  const [settings, setSettings] = useState<Settings>();
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  useEffect(() => {
    void request()
      .then((s) => setSettings(s.settings))
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : 'Could not load settings.'),
      );
  }, []);
  async function save(next: Settings) {
    setSettings(next);
    setStatus('Saving…');
    setError('');
    try {
      await request({ type: Msg.Settings, settings: next });
      setStatus('Settings saved');
    } catch {
      setError('Could not save your settings. Please try again.');
      setStatus('');
    }
  }
  return (
    <main className={onBack ? 'popup popup-settings' : 'page narrow'}>
      {onBack ? (
        <header className="settings-header">
          <button
            className="icon-button back-button"
            onClick={onBack}
            aria-label="Back to recorder"
            title="Back to recorder"
            autoFocus
          >
            <Icon name="arrow" />
          </button>
          <h1>Settings</h1>
        </header>
      ) : (
        <>
          <Header />
          <div className="page-intro">
            <span className="eyebrow">JUST THE ESSENTIALS</span>
            <h1>Settings</h1>
            <p>Set once. Then get back to listening.</p>
          </div>
        </>
      )}
      {error && <Alert>{error}</Alert>}
      {!settings && !error && (
        <p className="settings-loading" role="status">
          Loading settings…
        </p>
      )}
      {settings && (
        <div className="settings-card">
          <label className="setting">
            <span>
              <strong>Audio quality</strong>
              <small>Applies to your next recording.</small>
            </span>
            <Select
              label="Audio quality"
              value={String(settings.bitrate)}
              options={[
                { value: '96000', label: 'Standard', detail: '96 kbps' },
                { value: '128000', label: 'High', detail: '128 kbps' },
                { value: '192000', label: 'Very High', detail: '192 kbps' },
              ]}
              onChange={(value) =>
                void save({
                  ...settings,
                  bitrate: Number(value) as Settings['bitrate'],
                })
              }
            />
          </label>
          <label className="setting">
            <span>
              <strong>Include tab title in filename</strong>
              <small>Makes your saved audio easier to find.</small>
            </span>
            <input
              className="toggle"
              type="checkbox"
              checked={settings.includeTitle}
              onChange={(e) =>
                void save({ ...settings, includeTitle: e.target.checked })
              }
            />
          </label>
          <label className="setting">
            <span>
              <strong>Delete saved temporary recordings after</strong>
              <small>
                Downloaded files are unaffected. Unsaved and recovered
                recordings are always kept.
              </small>
            </span>
            <Select
              label="Delete saved temporary recordings after"
              value={String(settings.cleanupDays)}
              options={[
                { value: '1', label: '1 day' },
                { value: '7', label: '7 days' },
                { value: '30', label: '30 days' },
                { value: '0', label: 'Never' },
              ]}
              onChange={(value) =>
                void save({
                  ...settings,
                  cleanupDays: Number(value) as Settings['cleanupDays'],
                })
              }
            />
          </label>
        </div>
      )}
      <p className="settings-status" role="status">
        {status}
      </p>
      <PrivacyNote onPrivacy={onPrivacy} />
    </main>
  );
}
