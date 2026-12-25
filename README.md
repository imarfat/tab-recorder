# Tab Recorder

**[Install Tab Recorder from the Chrome Web Store](https://chromewebstore.google.com/detail/bhapemmhbnnmfjblelecapinlifhgagm)**

Record audio from a single Chrome tab. Pause and resume whenever you like, then save the audio as a WebM file. Recordings stay on your device. No account or microphone access is needed.

## How to record

1. Open a tab with audio and click the Tab Recorder extension icon.
2. Select **Start recording**. You can close the popup while recording.
3. Reopen Tab Recorder to pause, resume, or stop.
4. Choose **Save recording** to download the file, or return to **Recent recordings** to save it later.

The optional toolbar shortcut is **Ctrl+Shift+Y** (macOS: **Command+Shift+Y**). Chrome may leave this unassigned when another extension already uses it; configure shortcuts at `chrome://extensions/shortcuts`.

## Development for contributors

Use Node.js 22.12+ or a current Node.js 24 release and npm.

```sh
npm install
npm run dev
```

`dev` makes a real extension build and watches source files. For local testing, open `chrome://extensions` in a separate Chrome profile, choose **Load unpacked**, and select `dist`. Reload the extension after each rebuild. There is deliberately no remote development server or injected hot-reload code. **Stop and save active recordings before reloading the extension.**

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run format:check
# Or all engineering checks except formatting:
npm run check
```

`npm run format` applies Prettier. `package-lock.json` locks dependencies; use `npm ci` for reproducible builds. Production dependencies are React, React DOM, and the small `idb` IndexedDB wrapper. Test/browser tooling is not bundled.

## Architecture

| Part                               | Responsibility                                                                                                                                                                                      |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/background/service-worker.ts` | Serializes commands, checks the active tab, obtains a tab stream ID, creates/reuses offscreen context, reconciles recording state, updates badge/title, coordinates verified downloads and cleanup. |
| `src/offscreen/recorder.ts`        | Owns the live stream, AudioContext, MediaRecorder, real analyser, timestamps, ordered chunk-write queue, finalization, and Blob URL lifetime.                                                       |
| `src/lib/database.ts`              | Versioned IndexedDB schema, atomic chunk/metadata commits, assembly integrity checks, recovery, safe deletion, and saved-only cleanup.                                                              |
| `src/lib/recorder-state.ts`        | Strongly typed transition rules.                                                                                                                                                                    |
| `src/lib/messages.ts`              | Typed commands, replies, runtime validation, and context routing.                                                                                                                                   |
| `src/ui/`                          | Popup, local recordings page, three small settings, and privacy explanation. No recording engine in React.                                                                                          |
| `public/`                          | MV3 manifest and local PNG icons at 16, 32, 48, and 128 px.                                                                                                                                         |

### Why offscreen

The popup disappears whenever it closes, and MV3 service workers may terminate between events. Neither owns audio. Chrome 116+ allows the worker's `tabCapture.getMediaStreamId({ targetTabId })` to be consumed in the same extension's offscreen document. The offscreen document uses only the `chrome.runtime` extension API; IndexedDB and Web Audio are browser APIs.

Audio-only `getUserMedia` consumes the tab stream. A single source connects directly to `AudioContext.destination`, preserving tab playback without duplication. A separate analyser branch has no output connection. The recorder consumes the original stream. The reasons are `USER_MEDIA` and `BLOBS`; silence does not trigger the `AUDIO_PLAYBACK` reason's idle timeout.

The worker asks the offscreen document for current state after waking. Only the last error message is cached across offscreen restarts. When no active recorder exists, unfinished metadata becomes interrupted. The captured tab stays the same when the user switches tabs.

### Persistence and recovery

`recordings` contains title, optional site origin (older entries may contain full URLs), tab ID, MIME type, timestamps, duration, pause accounting, status, byte count, and chunk count. `recordingChunks` uses `[recordingId, sequence]` keys and stores Blob chunks with timestamps. Each nonempty MediaRecorder chunk (nominally every 4 seconds) and its metadata checkpoint commit in one transaction with strict durability.

Stop waits for the recorder's **stop event**, which follows its final **dataavailable** event, then awaits all queued writes. Chunk counts, ordering, and byte sizes are checked before Ready. Assembly composes encoded Blob references; it does not decode the recording into RAM or allocate one giant ArrayBuffer.

Track endings, tab closure, and recorder errors preserve committed audio and produce a recovered recording. Startup or the next UI request recovers abandoned recording, paused, or finalizing metadata. Recovered duration is the last durable checkpoint, never wall-clock time since a crash. No active/interrupted/unsaved recording is automatically removed.

On persistence failure, capture stops and the UI reports that the tail may be missing. If storage cannot even commit interrupted metadata, it is retried through orphan recovery once the stopped recorder is queried and storage becomes writable again. Durable chunks remain in place. An in-memory write queue exceeding 32 MiB also stops capture rather than accumulating unbounded audio.

### Saving and cleanup

The worker requests an offscreen Blob URL, starts a local download, and stores the recording/download association in `chrome.storage.local`. Only a confirmed `chrome.downloads` **complete** state marks a recording Saved. Pending download IDs are reconciled after worker/browser restart. Failed or canceled downloads retain unsaved data. Blob URLs are revoked when a download finishes or fails.

Saved local copies remain available until explicit deletion or cleanup. Default retention is **7 days after confirmed saving**; options are 1, 7, 30 days, or Never. Cleanup runs on extension/browser initialization and UI state requests. It is opportunistic, not an exact-time background scheduler. In-flight downloads are protected. Downloaded files are never deleted by the extension.

## Permissions

| Permission         | Why it is needed                                                                                                                       |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `tabCapture`       | Record audio from a tab after explicit user invocation.                                                                                |
| `activeTab`        | Identify the chosen active tab and read its title/URL after invocation, without broad host access.                                     |
| `offscreen`        | Keep recording and tab playback alive after the popup closes.                                                                          |
| `storage`          | Persist settings, error state, and pending download IDs. Audio itself uses IndexedDB.                                                  |
| `unlimitedStorage` | Avoid normal extension storage quota/eviction restrictions for long recordings; disk capacity still matters.                           |
| `downloads`        | Save local audio and confirm download completion before enabling saved-copy cleanup. Only IDs initiated by this extension are queried. |

The `favicon` permission displays the selected website’s cached icon using Chrome’s extension-local `_favicon` endpoint. There is no external favicon service or direct image request to the website. Unknown tabs and image errors use a neutral tab icon.

No host permissions, content scripts, history API, cookies, scripting, webRequest, microphone, or camera. The CSP forbids remote connections and only allows bundled scripts.

## Formats and limitations

- Prefer `audio/webm;codecs=opus`, with a runtime-tested `audio/webm` fallback. Bitrates are requested at 96/128/192 kbps; MediaRecorder/browser behavior determines the actual rate.
- Output is always `.webm`. There is no MP3 conversion. `RecordingEncoder` in `src/lib/mime.ts` is the boundary for a future bundled streaming encoder; an encoder must keep incremental durable writes.
- Chrome's streaming WebM output can lack a seek index or finite duration metadata. Chrome can decode/play it, but some players show unknown duration or limited seeking. The app's timestamp duration remains available.
- A crash, forced browser shutdown, OS failure, or failed write can lose the current uncommitted chunk (nominally up to 4 seconds; browser scheduling may delay it longer). The app cannot recover bytes Chrome never delivered. Interrupted WebM tails may be incomplete; committed prior audio is preserved.
- `unlimitedStorage` cannot create disk space or guarantee survival of disk failure. Extension removal, clearing extension data, or deleting a Chrome profile removes its local audio. Download important recordings.
- Native tab capture supports normal HTTP(S) tabs. Chrome internal pages, the Web Store, other extensions, and local files are rejected. Protected media may be silent or blocked by Chrome. No DRM bypass is attempted.
- Chrome controls tab-navigation capture behavior. Recording stays associated with the original tab; if Chrome ends its track, stored audio is recoverable.
- One recording at a time, in the regular Chrome profile. Incognito is not a supported v1 workflow.
- A very large final export still needs browser resources for Blob handles and download bookkeeping. Stress-test on supported devices before claiming unlimited recording length.
- No live speaker/listening assertion is possible in an automated headless test; verify audible playback and absence of duplication manually.

## Debugging

**Worker:** Open `chrome://extensions`, find Tab Recorder, and click its service worker inspection link. Application → Storage shows settings/state; IndexedDB shows recording metadata and chunks. Closing the worker inspector allows normal worker suspension.

**Offscreen:** Start a recording, visit `chrome://inspect/#other`, and inspect the extension's `offscreen.html`. Some Chrome releases also list it under Inspect views on the extension details card. Look at Console and Application → IndexedDB. Do not reload/close the offscreen target during an important recording.

**Popup/pages:** Right-click the popup and Inspect. `recordings.html`, `settings.html`, and `privacy.html` can be inspected as normal extension pages.

## Tests

Unit tests cover pause-aware duration, filenames, illegal transitions, command validation, atomic chunk metadata, ordered reconstruction, orphan recovery, protected cleanup, deletion, and integrity errors.

The real-browser test loads the production build in an isolated profile, invokes the extension action using Chrome's DevTools protocol, records a locally generated audio tone using the actual tabCapture/MediaRecorder APIs, and saves UI screenshots. No production test hooks or capture mocks are included.

```sh
npx playwright install chromium
npm run build
npm run test:browser
```

To test an upgrade, set `PREVIOUS_DIST` to a trusted, unpacked previous build before running the browser test. The test records in a disposable profile with the previous build, switches to the new build on restart, and compares stored audio and preferences before testing deletion.

Optional `RECORD_SECONDS=62` or `RECORD_SECONDS=1860` increases the first recording duration for one-minute or 31-minute checks. PowerShell: `$env:RECORD_SECONDS='62'`. `CHROME_PATH` can point to a compatible Chrome for Testing executable. The suite needs a recent Chromium with the experimental DevTools Extensions domain; this test-tool requirement does not change the extension's Chrome 116 minimum.

See [TESTING.md](TESTING.md) for the manual release checklist and [VALIDATION.md](VALIDATION.md) for checks actually run for version 1.0.0. Passing unit tests is not proof of all long-running browser behavior.

## Preparing a Chrome Web Store update

1. Run `npm ci`, `npm run check`, and `npm run format:check`.
2. Complete the manual release checklist on target Chrome/OS versions.
3. Zip the **contents** of `dist`, so `manifest.json` is at the ZIP root. Do not include source, node_modules, test profiles, or recordings.
4. Upload the ZIP to the existing Tab Recorder listing in the Chrome Web Store developer dashboard. Supply screenshots, a listing description, and the privacy disclosure/URL required by the store.
5. Explain each permission using the table above, especially local long-recording storage and confirmed downloads. Do not claim MP3, remote backup, infinite duration, or recovery of uncommitted bytes.

## Browser references

- [Chrome: recording audio with tabCapture and offscreen](https://developer.chrome.com/docs/extensions/how-to/web-platform/screen-capture)
- [tabCapture and preserving tab audio](https://developer.chrome.com/docs/extensions/reference/api/tabCapture)
- [Offscreen API and supported extension APIs](https://developer.chrome.com/docs/extensions/reference/api/offscreen)
- [Download completion events](https://developer.chrome.com/docs/extensions/reference/api/downloads)
- [Temporary tab access and restricted-page URL withholding](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab)
