import { Header, Icon } from './common';

const permissions = [
  [
    'favicon',
    'Show the selected website’s icon from Chrome’s favicon cache. No external icon service is used.',
  ],
  ['tabCapture', 'Capture audio from the tab you explicitly choose.'],
  [
    'activeTab',
    'Read that tab’s title and URL after you click the extension. No access to your general browsing history.',
  ],
  [
    'offscreen',
    'Keep recording and tab playback running when the popup closes.',
  ],
  [
    'storage',
    'Save your settings, recording state, and pending download IDs locally.',
  ],
  [
    'unlimitedStorage',
    'Store long recordings beyond Chrome’s normal extension quota. Available disk space still limits storage.',
  ],
  [
    'downloads',
    'Save audio files and confirm they finished downloading. Only downloads started by Tab Recorder are checked.',
  ],
];

export function PrivacyPage({ onBack }: { onBack?: () => void } = {}) {
  return (
    <main
      className={onBack ? 'popup popup-privacy' : 'page narrow privacy-page'}
    >
      {onBack ? (
        <header className="settings-header">
          <button
            className="icon-button back-button"
            onClick={onBack}
            aria-label="Back"
            title="Back to previous screen"
            autoFocus
          >
            <Icon name="arrow" />
          </button>
          <h1>Local & private</h1>
        </header>
      ) : (
        <Header />
      )}
      <article
        className="privacy-reader"
        aria-label="How your privacy is protected"
        tabIndex={0}
      >
        <div className="privacy-intro">
          <h2>Your audio stays yours.</h2>
          <p>
            Recorded here. Stored here.
            <br />
            Nothing is uploaded.
          </p>
        </div>
        <div className="privacy-sections">
          <section>
            <h2>Only when you press Record</h2>
            <p>
              Capture starts with you, and records only your chosen tab’s audio.
              Never your microphone, camera, screen, or other tabs.
            </p>
          </section>
          <section>
            <h2>No tracking. No account.</h2>
            <p>
              No analytics, advertising, data sales, cloud uploads, or remote
              processing. Everything runs locally, with bundled fonts, scripts,
              and icons.
            </p>
          </section>
          <section>
            <h2>You control what stays</h2>
            <p>
              Unsaved and recovered recordings are kept until you delete them.
              Saved local copies are cleaned up after 7 days by default. Change
              this, or choose Never, in Settings.
            </p>
            <p className="privacy-footnote">
              Downloaded files are unaffected by cleanup.
            </p>
          </section>
        </div>
        <details className="privacy-detail">
          <summary>Permissions, explained</summary>
          <p>
            Each permission supports recording or saving. No broad website
            access is requested.
          </p>
          <dl>
            {permissions.map(([name, reason]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{reason}</dd>
              </div>
            ))}
          </dl>
          <p>No content scripts or remote connections.</p>
        </details>
        <details className="privacy-detail">
          <summary>About local storage</summary>
          <p>
            This Chrome profile stores your audio, tab title, website origin
            (such as https://example.com), timing, and file details. Older
            recordings may include the full page URL. Turning off titles in
            filenames only changes downloaded names. Removing the extension or
            clearing its data removes those local recordings. Save important
            audio as files.
          </p>
          <p>
            Downloads use Chrome’s configured folder. A folder you independently
            sync is outside the extension’s control.
          </p>
        </details>
      </article>
    </main>
  );
}
