# Validation record

Date: 2026-09-26. Environment: Windows, Node.js 24.11.0, npm 11.6.1, Chrome for Testing 153.0.8010.12.

## Engineering checks actually run

- `npm install`: passed; lockfile included.
- `npm run typecheck`: passed with strict TypeScript.
- `npm run lint`: passed.
- `npm test`: **26 tests passed** across duration, filenames, state transitions, message validation, tab access/restricted-page policy, IndexedDB transactions, reconstruction, recovery, cleanup, and deletion.
- `npm run build`: passed, including automated MV3 manifest, permission, entry-point, icon, and script inspection.
- `npm run dev`: built successfully and entered watch mode; intentionally stopped afterward.
- `npm run format:check`: passed.
- `npm audit` and `npm audit --omit=dev`: both reported **0 vulnerabilities** at validation time.

## Browser checks actually run

The production build was loaded through Chrome's extension-loading DevTools API in a disposable profile. A local HTTP test page produced a real 440 Hz tone. Capture, MediaRecorder, Web Audio, IndexedDB, downloads, and service-worker lifecycle were not mocked.

- Unpacked Manifest V3 extension loaded successfully.
- User-invoked tab capture started and the real analyser detected audio.
- Nonempty chunks appeared in IndexedDB during capture.
- Pause froze the visible timer; resume continued it.
- Popup close/reopen preserved the recording ID and increasing chunk count.
- Service worker termination preserved offscreen recording and reconstructed state.
- A duplicate start was rejected.
- Stop committed the final chunk and exposed Ready.
- A recording spanning more than one minute decoded successfully as **62.9 seconds of non-silent WebM/Opus audio**, excluding its pause. Decoded duration agreed with the app's duration within the test tolerance.
- A completed download marked Saved while preserving the local recording.
- The local recordings page displayed the saved item.
- Closing the captured tab produced recoverable recorded audio.
- A silent tab started and persisted chunks without an error.
- A test-only injected IndexedDB `QuotaExceededError` stopped capture, displayed a storage warning, and preserved the committed chunk count. This exercised the real recorder's failure handling; the physical disk was not filled.
- Abruptly closing the offscreen document, restarting Chrome with the same profile, and reattaching the unpacked extension recovered committed audio.
- Explicit deletion removed the selected recovered recording.
- Invoking the extension on `chrome://settings`, where Chrome withholds the URL, produced a restricted-page/tab-access explanation instead of recording.

The test tool's unpacked registration is session-scoped, so the restart test reattaches the same extension path/ID to the existing disk profile. It does not replace the manual standard-install restart check.

The machine's pre-existing Playwright Chromium installation had a Windows side-by-side launch error. A fresh test-only installation under the workspace's scratch directory worked. The automated capture run used a normal Chrome test window positioned offscreen; headless tab capture did not deliver the generated tone in this environment.

## Visual inspection

Inspected screenshots of idle in light and dark themes, active recording, paused recording, Ready, and dark-theme Settings. A separate UI pass verified 360px popup width, the 500px height cap, keyboard focus on Record, persisted quality changes after reload, and loading the privacy page. Screenshots and the machine-readable browser check reports are retained under `test-results/` (browser profiles are excluded from delivery archives).

## Not yet manually verified

- A 31+ minute recording and full-length playback/export on representative hardware.
- Physical speaker/headphone audibility, absence of doubled sound, and suspended-device behavior.
- Real exhausted-disk conditions, rather than a controlled write-failure test.
- Chrome 116 and other OS versions; the actual integration run used Chrome 153.
- YouTube/protected-media behavior, cross-origin navigation combinations, and every manual accessibility scenario.
- Native Chrome download chooser cancellation under all user download settings.

These are release checks, not passing results. See [TESTING.md](TESTING.md) for reproducible steps. No store submission or publication was performed.
