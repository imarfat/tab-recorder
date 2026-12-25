import {
  cleanupSaved,
  deleteRecording,
  getRecording,
  listRecordings,
  patchRecording,
  recoverOrphans,
} from '../lib/database';
import { exportFilename } from '../lib/filenames';
import { requireCapturableTab } from '../lib/tab-access';
import {
  isCommand,
  isSettings,
  Msg,
  offscreen,
  type Command,
  type ResponseData,
} from '../lib/messages';
import {
  busyPhases,
  defaultSettings,
  Phase,
  Status,
  type RecorderState,
  type Settings,
  type Snapshot,
  type TabInfo,
} from '../lib/types';

const offscreenUrl = chrome.runtime.getURL('offscreen.html');
let creation: Promise<void> | undefined;
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const next = queue.then(fn, fn);
  queue = next.catch(() => {});
  return next;
}
async function exists(): Promise<boolean> {
  return (
    (
      await chrome.runtime.getContexts({
        contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
        documentUrls: [offscreenUrl],
      })
    ).length > 0
  );
}
async function ensureOffscreen(): Promise<void> {
  if (await exists()) return;
  creation ??= chrome.offscreen
    .createDocument({
      url: 'offscreen.html',
      reasons: [
        chrome.offscreen.Reason.USER_MEDIA,
        chrome.offscreen.Reason.BLOBS,
      ],
      justification:
        'Record tab audio continuously, persist chunks locally, and create local download blobs.',
    })
    .finally(() => {
      creation = undefined;
    });
  await creation;
}
async function settings(): Promise<Settings> {
  const value: unknown = (await chrome.storage.local.get('settings')).settings;
  return isSettings(value) ? value : defaultSettings;
}
async function badge(state: RecorderState): Promise<void> {
  const text =
    state.phase === Phase.Recording
      ? 'REC'
      : state.phase === Phase.Paused
        ? 'II'
        : state.phase === Phase.Error
          ? '!'
          : '';
  await Promise.all([
    chrome.action.setBadgeText({ text }),
    chrome.action.setBadgeBackgroundColor({
      color: state.phase === Phase.Paused ? '#a06a12' : '#d43145',
    }),
    chrome.action.setTitle({
      title: `Tab Recorder${text ? ` — ${state.phase === Phase.Error ? 'Needs attention' : state.phase === Phase.Paused ? 'Paused' : 'Recording'}` : ''}`,
    }),
  ]);
}
let lastCached: string | undefined;
let badgePhase: Phase | undefined;
async function cache(state: RecorderState): Promise<void> {
  // Only an error message needs to survive loss of the offscreen document.
  const cached =
    state.phase === Phase.Error
      ? { phase: Phase.Error, message: state.message }
      : { phase: Phase.Idle };
  const key = JSON.stringify(cached);
  if (key !== lastCached) {
    await chrome.storage.local.set({ state: cached });
    lastCached = key;
  }
  if (badgePhase === state.phase) return;
  await badge(state);
  badgePhase = state.phase;
  void chrome.runtime
    .sendMessage({ target: 'ui', type: Msg.State, state })
    .catch(() => {});
}
async function readState(): Promise<RecorderState> {
  if (await exists()) {
    const state = await offscreen({ type: Msg.Get });
    if (!busyPhases.includes(state.phase)) await recoverOrphans();
    // Download status may have changed since the recorder finished.
    if (
      (state.phase === Phase.Ready || state.phase === Phase.Error) &&
      state.recording
    ) {
      const r = await getRecording(state.recording.id);
      if (r) return { ...state, recording: r };
      // Deletion and automatic cleanup must also drop the offscreen reference.
      await offscreen({ type: Msg.Reset });
      await closeIfIdle();
      if (state.phase === Phase.Error)
        return { phase: Phase.Error, message: state.message };
      return { phase: Phase.Idle };
    }
    return state;
  }
  await recoverOrphans();
  const cached = (await chrome.storage.local.get('state')).state as
    RecorderState | undefined;
  if (cached?.phase === Phase.Error)
    return { phase: Phase.Error, message: cached.message };
  return { phase: Phase.Idle };
}
async function activeTab(): Promise<TabInfo | undefined> {
  const [tab] = await chrome.tabs.query({
    active: true,
    lastFocusedWindow: true,
  });
  return tab?.id === undefined
    ? undefined
    : { id: tab.id, title: tab.title || '', url: tab.url };
}
async function snapshot(): Promise<Snapshot> {
  const state = await readState();
  await cache(state);
  const recent = (await listRecordings()).find(
    (r) => r.status === Status.Interrupted || r.status === Status.Ready,
  );
  return { state, tab: await activeTab(), settings: await settings(), recent };
}
interface PendingDownload {
  recordingId: string;
  url: string;
}
async function pending(): Promise<Record<string, PendingDownload>> {
  return (
    ((await chrome.storage.local.get('downloads')).downloads as
      Record<string, PendingDownload> | undefined) ?? {}
  );
}
// Only call inside the serial worker queue. Keep Ready for the result screen,
// and keep every Blob URL alive until Chrome has finished with the download.
async function closeIfIdle(): Promise<void> {
  try {
    if (Object.keys(await pending()).length || !(await exists())) return;
    if ((await offscreen({ type: Msg.Get })).phase === Phase.Idle)
      await chrome.offscreen.closeDocument();
  } catch {
    // Cleanup is optional and must never turn a completed operation into a failure.
    console.warn('Could not close the idle recorder.');
  }
}
async function settleDownload(id: number): Promise<void> {
  const downloads = await pending();
  const item = downloads[id];
  if (!item) return;
  const [download] = await chrome.downloads.search({ id });
  if (download?.state === 'in_progress') return;
  if (download?.state === 'complete' && (await getRecording(item.recordingId)))
    await patchRecording(item.recordingId, {
      status: Status.Saved,
      savedAt: Date.now(),
    });
  if (await exists()) await offscreen({ type: Msg.Revoke, url: item.url });
  delete downloads[id];
  await chrome.storage.local.set({ downloads });
  await closeIfIdle();
}
async function reconcileDownloads(): Promise<void> {
  for (const id of Object.keys(await pending()))
    await settleDownload(Number(id));
}
async function handle(command: Command): Promise<ResponseData> {
  if (command.type === Msg.Get) {
    await reconcileDownloads();
    const prefs = await settings();
    await cleanupSaved(
      prefs.cleanupDays,
      Object.values(await pending()).map((d) => d.recordingId),
    );
    return snapshot();
  }
  if (command.type === Msg.Settings) {
    await chrome.storage.local.set({ settings: command.settings });
    return command.settings;
  }
  if (command.type === Msg.List) {
    await readState();
    await reconcileDownloads();
    return listRecordings();
  }
  if (command.type === Msg.Delete || command.type === Msg.Save) {
    await readState();
    if (
      Object.values(await pending()).some((d) => d.recordingId === command.id)
    )
      throw new Error(
        'This recording is still downloading. Please wait before saving or deleting it.',
      );
    if (command.type === Msg.Delete) {
      await deleteRecording(command.id);
      return snapshot();
    }
    await ensureOffscreen();
    const url = await offscreen<string>({ type: Msg.Export, id: command.id });
    try {
      // No chooser dependency: closing the popup cannot cancel finalization or saving.
      const id = await chrome.downloads.download({
        url,
        filename: exportFilename(command.filename),
        conflictAction: 'uniquify',
        saveAs: false,
      });
      const downloads = await pending();
      downloads[id] = { recordingId: command.id, url };
      await chrome.storage.local.set({ downloads });
      await settleDownload(id); // Covers completion that beat persistence of the download ID.
    } catch (error) {
      await offscreen({ type: Msg.Revoke, url });
      await closeIfIdle();
      throw error;
    }
    return snapshot();
  }
  if (command.type === Msg.Start) {
    if (busyPhases.includes((await readState()).phase))
      throw new Error('A recording is already in progress.');
    const tab = requireCapturableTab(await activeTab(), command.tabId);
    await cache({ phase: Phase.Starting, tab });
    let failure =
      'Chrome could not open the recorder. Close the popup and try again.';
    try {
      await ensureOffscreen();
      failure =
        'Chrome could not capture this tab. Open a regular website and click the extension icon again.';
      const streamId = await chrome.tabCapture.getMediaStreamId({
        targetTabId: tab.id,
      });
      failure =
        'The recorder did not confirm startup. Reopen the popup to check its status before trying again.';
      await cache(
        await offscreen({
          type: Msg.Start,
          streamId,
          tab,
          settings: await settings(),
        }),
      );
    } catch {
      const failed: RecorderState = {
        phase: Phase.Error,
        message: failure,
      };
      await cache(failed);
      throw new Error(failed.message);
    }
  } else if (await exists()) {
    const next = await offscreen({ type: command.type });
    await cache(next);
    if (command.type === Msg.Reset) await closeIfIdle();
  } else if (command.type === Msg.Reset) await cache({ phase: Phase.Idle });
  else
    throw new Error(
      'No live recording was found. Check Recent recordings for recovered audio.',
    );
  return snapshot();
}
chrome.runtime.onMessage.addListener((message: unknown, sender, respond) => {
  if (
    sender.id !== chrome.runtime.id ||
    !message ||
    typeof message !== 'object'
  )
    return;
  const envelope = message as Record<string, unknown>;
  if (envelope.target !== 'background') return;
  if (sender.url === offscreenUrl && envelope.type === Msg.State) {
    // Forward progress immediately; Stop may still be awaiting final chunk persistence.
    void chrome.runtime
      .sendMessage({ target: 'ui', type: Msg.State, state: envelope.state })
      .catch(() => {});
    // Read the latest authoritative state, so queued notifications cannot restore stale UI.
    void serial(async () => cache(await readState())).catch(() => {});
    return;
  }
  const pages = ['popup.html', 'recordings.html', 'settings.html'].map((p) =>
    chrome.runtime.getURL(p),
  );
  if (
    !sender.url ||
    !pages.includes(sender.url.split('?')[0]) ||
    !isCommand(message)
  ) {
    respond({ ok: false, error: 'Invalid recorder request.' });
    return;
  }
  void serial(() => handle(message)).then(
    (data) => respond({ ok: true, data }),
    (error: unknown) =>
      respond({
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : 'Something went wrong. Your stored audio is preserved.',
      }),
  );
  return true;
});
chrome.downloads.onChanged.addListener((delta) => {
  if (delta.state)
    void serial(() => settleDownload(delta.id)).catch(() => {
      console.warn(
        'Download status check failed. The next refresh will retry.',
      );
    });
});
chrome.tabs.onRemoved.addListener((tabId) => {
  void serial(async () => {
    if (!(await exists())) return;
    const state = await offscreen({ type: Msg.Get });
    if (
      (state.phase === Phase.Recording || state.phase === Phase.Paused) &&
      state.recording.tabId === tabId
    ) {
      await offscreen({ type: Msg.Abort, tabId });
      await cache(await readState());
    }
  }).catch(() => {
    console.warn('Could not check the recorder after a tab closed.');
  });
});
async function initialize(): Promise<void> {
  await reconcileDownloads();
  await cache(await readState());
  await cleanupSaved(
    (await settings()).cleanupDays,
    Object.values(await pending()).map((d) => d.recordingId),
  );
}
chrome.runtime.onStartup.addListener(() => {
  void serial(initialize).catch(() => {
    console.warn(
      'Recorder initialization failed. Reopen the popup to retry recovery.',
    );
  });
});
chrome.runtime.onInstalled.addListener(() => {
  void serial(initialize).catch(() => {
    console.warn(
      'Recorder initialization failed. Reopen the popup to retry recovery.',
    );
  });
});
