import { useState, type ReactNode } from 'react';
import { Msg, request } from '../lib/messages';
import { duration, size } from '../lib/duration';
import { filename } from '../lib/filenames';
import { Status, type Recording, type Settings } from '../lib/types';

export function Icon({
  name,
  size: pixels = 20,
}: {
  name:
    | 'wave'
    | 'lock'
    | 'gear'
    | 'arrow'
    | 'download'
    | 'check'
    | 'pause'
    | 'play'
    | 'stop'
    | 'tab';
  size?: number;
}) {
  const paths = {
    wave: (
      <>
        <path d="M5 10v4m4-8v12m6-14v16m4-10v4" />
      </>
    ),
    lock: (
      <>
        <rect x="6" y="10" width="12" height="10" rx="3" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 3v3" />
      </>
    ),
    gear: (
      <>
        <path d="m9 3-1 3-3 1-2 3 2 2-1 3 2 3 3-1 2 3h3l1-3 3-1 2-3-2-2 1-3-2-3-3 1-2-3Z" />
        <circle cx="11.5" cy="11.5" r="3" />
      </>
    ),
    arrow: <path d="m9 5 7 7-7 7" />,
    download: (
      <>
        <path d="M12 3v12m-5-5 5 5 5-5M5 16v4h14v-4" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
    pause: (
      <>
        <path d="M8 5v14m8-14v14" />
      </>
    ),
    play: <path d="m8 5 11 7-11 7Z" />,
    stop: (
      <rect
        x="6"
        y="6"
        width="12"
        height="12"
        rx="2"
        fill="currentColor"
        stroke="none"
      />
    ),
    tab: (
      <>
        <rect x="3" y="4" width="18" height="16" rx="3" />
        <path d="M3 9h18m-14-2h1" />
      </>
    ),
  };
  return (
    <svg
      width={pixels}
      height={pixels}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}
export function openPage(page: string) {
  void chrome.tabs.create({ url: chrome.runtime.getURL(`${page}.html`) });
}
export function Header({
  subtitle,
  privacy = false,
  onSettings,
  onPrivacy,
}: {
  subtitle?: string;
  privacy?: boolean;
  onSettings?: () => void;
  onPrivacy?: () => void;
}) {
  return (
    <header className="header">
      <div className="brand">
        <img
          className="brand-mark"
          src="icons/mark.svg"
          alt=""
          width={36}
          height={36}
        />
        <div>
          <strong>Tab Recorder</strong>
          {subtitle && <small>{subtitle}</small>}
          {privacy && (
            <button
              className="privacy-badge"
              onClick={onPrivacy ?? (() => openPage('privacy'))}
              title="Audio never leaves your device. Read our privacy details."
            >
              <Icon name="lock" size={11} />
              Local & private
            </button>
          )}
        </div>
      </div>
      <button
        className="icon-button"
        aria-label="Settings"
        title="Settings"
        onClick={onSettings ?? (() => openPage('settings'))}
      >
        <Icon name="gear" />
      </button>
    </header>
  );
}
export function PrivacyNote({ onPrivacy }: { onPrivacy?: () => void } = {}) {
  return (
    <button
      className="privacy-note"
      onClick={onPrivacy ?? (() => openPage('privacy'))}
    >
      <Icon name="lock" size={13} />
      Audio never leaves your device.
    </button>
  );
}
export function Alert({ children }: { children: ReactNode }) {
  return (
    <div className="alert" role="alert">
      {children}
    </div>
  );
}
export function RecordingCard({
  recording: r,
  settings,
  onChange,
  compact = false,
}: {
  recording: Recording;
  settings: Settings;
  onChange: () => void;
  compact?: boolean;
}) {
  const [name, setName] = useState(filename(r, settings));
  const [action, setAction] = useState<'idle' | 'save' | 'delete'>('idle');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const recovered = r.status === Status.Interrupted;
  async function save() {
    setAction('save');
    setError('');
    setNotice('');
    try {
      await request({ type: Msg.Save, id: r.id, filename: name });
      setNotice('Download started. Your local copy is kept.');
      onChange();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save recording.');
    } finally {
      setAction('idle');
    }
  }
  async function remove() {
    setAction('delete');
    setError('');
    try {
      await request({ type: Msg.Delete, id: r.id });
      onChange();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete recording.');
    } finally {
      setAction('idle');
      setConfirmDelete(false);
    }
  }
  return (
    <section
      className={`result ${compact ? 'compact' : ''}`}
      aria-label={recovered ? 'Recovered recording' : 'Recording ready'}
    >
      {!compact && (
        <div className={`result-icon ${recovered ? 'recovered' : ''}`}>
          <Icon name={recovered ? 'wave' : 'check'} size={26} />
        </div>
      )}
      <div className="result-heading">
        <h2>
          {compact
            ? r.tabTitle || 'Tab recording'
            : recovered
              ? 'Recovered recording'
              : r.status === Status.Saved
                ? 'Recording saved'
                : 'Recording ready'}
        </h2>
        {compact && (
          <span className={`status-chip ${recovered ? 'amber' : ''}`}>
            {recovered
              ? 'Recovered'
              : r.status === Status.Saved
                ? 'Saved'
                : 'Ready'}
          </span>
        )}
      </div>
      {!compact && (
        <p className="result-title" title={r.tabTitle}>
          {r.tabTitle || 'Tab recording'}
        </p>
      )}
      {compact && (
        <p className="date">{new Date(r.createdAt).toLocaleString()}</p>
      )}
      <div className="recording-meta">
        <strong>{duration(r.duration)}</strong>
        <span>{size(r.byteSize)}</span>
        <span>{r.mimeType.includes('opus') ? 'WebM · Opus' : 'WebM'}</span>
      </div>
      {recovered && (
        <p className="recovery-copy">
          We recovered {duration(r.duration)} of audio from your previous
          session.
        </p>
      )}
      {r.warning && <p className="warning-copy">{r.warning}</p>}
      {!compact && (
        <label className="filename-label">
          Filename
          <input
            aria-label="Filename"
            value={name}
            maxLength={220}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
      )}
      {error && <Alert>{error}</Alert>}
      <div className="result-actions">
        <button
          className={compact ? 'secondary' : 'primary'}
          disabled={action !== 'idle' || !r.byteSize}
          onClick={() => void save()}
        >
          <Icon name="download" size={18} />
          {action === 'save' ? 'Preparing download…' : 'Save recording'}
        </button>
        {compact && !confirmDelete && (
          <button
            className="text-button"
            disabled={action !== 'idle'}
            onClick={() => setConfirmDelete(true)}
          >
            Delete
          </button>
        )}
      </div>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {confirmDelete ? (
        <div className="delete-confirm">
          <p>Delete this local recording? Downloaded files are unaffected.</p>
          <button
            className="danger-button"
            disabled={action !== 'idle'}
            onClick={() => void remove()}
          >
            Delete permanently
          </button>
          <button
            className="text-button"
            onClick={() => setConfirmDelete(false)}
          >
            Cancel
          </button>
        </div>
      ) : (
        !compact && (
          <button
            className="text-button delete-link"
            onClick={() => setConfirmDelete(true)}
            disabled={action !== 'idle'}
          >
            Delete local copy
          </button>
        )
      )}
    </section>
  );
}
