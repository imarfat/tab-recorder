import { useEffect, useState } from 'react';
import { duration, elapsed } from '../lib/duration';
import { Msg, request, type Command, type Notice } from '../lib/messages';
import { Phase, type Snapshot } from '../lib/types';
import { RecordingsPage, SettingsPage } from './Pages';
import { PrivacyPage } from './PrivacyPage';
import { SiteIcon } from './SiteIcon';
import { Alert, Header, Icon, RecordingCard } from './common';

export function Popup() {
  const [view, setView] = useState<
    'recorder' | 'settings' | 'recordings' | 'privacy'
  >('recorder');
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [privacyFrom, setPrivacyFrom] = useState<
    'recorder' | 'settings' | 'recordings'
  >('recorder');
  function openPrivacy() {
    if (view === 'privacy') return;
    setPrivacyFrom(view);
    setView('privacy');
  }
  const [pending, setPending] = useState<Command['type']>();
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const [level, setLevel] = useState(0);
  const [dismissed, setDismissed] = useState<string>();
  const refresh = () =>
    request()
      .then(setSnapshot)
      .catch((e: unknown) =>
        setError(
          e instanceof Error ? e.message : 'Unable to connect to recorder.',
        ),
      );
  useEffect(() => {
    void refresh();
    const listener = (
      message: Notice & { target?: string },
      sender: chrome.runtime.MessageSender,
    ) => {
      if (sender.id !== chrome.runtime.id || message.target !== 'ui') return;
      if (message.type === Msg.State)
        setSnapshot((s) => (s ? { ...s, state: message.state } : s));
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => {
      chrome.runtime.onMessage.removeListener(listener);
    };
  }, []);
  async function act(command: Command) {
    if (pending) return;
    setPending(command.type);
    setError('');
    try {
      setSnapshot(await request(command));
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'Recording action failed. Please try again.',
      );
    } finally {
      setPending(undefined);
    }
  }
  const state = snapshot?.state;
  const isLive =
    state?.phase === Phase.Recording || state?.phase === Phase.Paused;
  useEffect(() => {
    if (view !== 'recorder') return;
    // Live controls receive state changes directly. Keep a slower fallback for crashes.
    const poll = setInterval(() => void refresh(), isLive ? 10000 : 2000);
    return () => clearInterval(poll);
  }, [view, isLive]);
  const showLevel = view === 'recorder' && state?.phase === Phase.Recording;
  useEffect(() => {
    if (!showLevel) return;
    const port = chrome.runtime.connect({ name: Msg.Level });
    port.onMessage.addListener((value: number) => setLevel(value));
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => {
      clearInterval(tick);
      port.disconnect();
    };
  }, [showLevel]);
  const finishing =
    state?.phase === Phase.Stopping || state?.phase === Phase.Finalizing;
  const starting = state?.phase === Phase.Starting || pending === Msg.Start;
  const ready =
    state?.phase === Phase.Ready
      ? state.recording
      : (state?.phase === Phase.Idle || state?.phase === Phase.Error) &&
          snapshot?.recent?.id !== dismissed
        ? snapshot?.recent
        : undefined;
  const tab =
    state && 'recording' in state && state.recording
      ? { title: state.recording.tabTitle, url: state.recording.tabUrl }
      : snapshot?.tab;
  let host = 'Browser tab';
  try {
    if (tab?.url)
      host = new URL(tab.url).hostname.replace(/^www\./, '') || 'Browser tab';
  } catch {
    /* Display a neutral title for non-URL tabs. */
  }
  if (view === 'privacy')
    return (
      <PrivacyPage
        onBack={() => {
          setView(privacyFrom);
          requestAnimationFrame(() =>
            document
              .querySelector<HTMLButtonElement>('.privacy-note, .privacy-badge')
              ?.focus(),
          );
        }}
      />
    );
  if (view === 'recordings')
    return (
      <RecordingsPage
        onPrivacy={openPrivacy}
        onBack={() => {
          setView('recorder');
          void refresh();
          requestAnimationFrame(() =>
            document.querySelector<HTMLButtonElement>('.history-link')?.focus(),
          );
        }}
      />
    );
  if (view === 'settings')
    return (
      <SettingsPage
        onPrivacy={openPrivacy}
        onBack={() => {
          setView('recorder');
          void refresh();
          requestAnimationFrame(() =>
            document
              .querySelector<HTMLButtonElement>('button[aria-label="Settings"]')
              ?.focus(),
          );
        }}
      />
    );
  return (
    <main className="popup">
      <Header
        privacy
        onSettings={() => setView('settings')}
        onPrivacy={openPrivacy}
      />
      {error && (
        <Alert>
          {error}
          <button
            className="text-button"
            onClick={() => {
              setError('');
              void refresh();
            }}
          >
            Retry
          </button>
        </Alert>
      )}
      {!snapshot ? (
        <div className="waiting" role="status">
          <span className="spinner" />
          Connecting to recorder…
        </div>
      ) : (
        <>
          {state?.phase === Phase.Error && !error && (
            <Alert>{state.message}</Alert>
          )}
          {!ready && !finishing && (
            <section className="source-panel" aria-label="Recording source">
              <div className="source-heading">
                <span>{isLive ? 'Capturing from' : 'Current tab'}</span>
                <span className="source-kind">
                  <Icon name="wave" size={13} />
                  Audio only
                </span>
              </div>
              <div className="tab-card">
                <SiteIcon key={tab?.url ?? 'no-tab'} pageUrl={tab?.url} />
                <div>
                  <strong title={tab?.title}>
                    {tab ? tab.title || 'Current tab' : 'Open a tab to begin'}
                  </strong>
                  <small>{host}</small>
                </div>
              </div>
            </section>
          )}
          {starting ? (
            <div className="waiting" role="status">
              <span className="spinner" />
              <h2>Starting recording…</h2>
              <p>Connecting to your tab’s audio.</p>
            </div>
          ) : isLive && state && 'recording' in state && state.recording ? (
            <section
              className={`live ${state.phase === Phase.Paused ? 'paused' : ''}`}
            >
              <div className="live-label">
                <span className="record-dot" />
                {state.phase === Phase.Paused
                  ? 'Recording paused'
                  : 'Recording this tab'}
              </div>
              <div
                className="timer"
                aria-label={`Elapsed time ${duration(elapsed(state.recording, now))}`}
              >
                {duration(elapsed(state.recording, now))}
              </div>
              <div
                className="level-meter"
                role="meter"
                aria-label="Tab audio level"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(
                  (state.phase === Phase.Paused ? 0 : level) * 100,
                )}
              >
                {Array.from({ length: 28 }, (_, i) => (
                  <span
                    key={i}
                    className={
                      state.phase !== Phase.Paused && level > i / 28
                        ? 'lit'
                        : ''
                    }
                  />
                ))}
              </div>
              <div className="live-controls">
                <button
                  className="secondary"
                  disabled={!!pending}
                  onClick={() =>
                    void act({
                      type:
                        state.phase === Phase.Paused ? Msg.Resume : Msg.Pause,
                    })
                  }
                >
                  <Icon
                    name={state.phase === Phase.Paused ? 'play' : 'pause'}
                    size={18}
                  />
                  {state.phase === Phase.Paused ? 'Resume' : 'Pause'}
                </button>
                <button
                  className="stop-button"
                  disabled={!!pending}
                  onClick={() => void act({ type: Msg.Stop })}
                >
                  <Icon name="stop" size={18} />
                  Stop
                </button>
              </div>
              <p className="keep-recording">
                You can close this popup.
                <br />
                Recording will continue.
              </p>
            </section>
          ) : finishing ? (
            <div className="waiting" role="status">
              <span className="spinner" />
              <h2>Preparing your recording…</h2>
              <p>Your audio is safely stored locally.</p>
            </div>
          ) : ready ? (
            <>
              <RecordingCard
                key={ready.id}
                recording={ready}
                settings={snapshot.settings}
                onChange={() => void refresh()}
              />
              <button
                className="record-again secondary"
                disabled={!!pending}
                onClick={() => {
                  setDismissed(ready.id);
                  void act({ type: Msg.Reset });
                }}
              >
                Record again
              </button>
            </>
          ) : (
            <section className="idle">
              <button
                className="record-button"
                aria-label="Start recording"
                title="Start recording"
                disabled={!!pending || !snapshot.tab}
                onClick={() =>
                  snapshot.tab &&
                  void act({ type: Msg.Start, tabId: snapshot.tab.id })
                }
              >
                <span />
              </button>
              <h1>Record this tab</h1>
              <p>
                Capture audio playing
                <br />
                in this browser tab.
              </p>
            </section>
          )}
        </>
      )}
      <footer>
        <button className="history-link" onClick={() => setView('recordings')}>
          Recent recordings
          <Icon name="arrow" size={16} />
        </button>
      </footer>
    </main>
  );
}
