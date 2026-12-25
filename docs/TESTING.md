# Testing Tab Recorder

Use a separate Chrome profile and audio you can record. Keep your everyday recordings out of interruption and storage tests.

## Automated checks

From the repository root, run these commands with Node.js 22.12+ or 24 and npm.

```sh
npm ci
npm run check
npm run format:check
npx playwright install chromium
npm run test:browser
```

The browser test records a local test tone in a disposable profile. It checks playback by decoding the file, then tests recovery after a failed write and a browser restart. Screenshots and the report go in `test-results/`.

For an upgrade test, set `PREVIOUS_DIST` to the folder containing the previous build’s `manifest.json`. Run `npm run test:browser` again. The test switches builds at restart and compares audio checksums, saved status and settings.

Set `RECORD_SECONDS=1860` for a 31-minute run. To use a specific Chrome for Testing executable, set `CHROME_PATH`.

## Before a release

- [ ] Record for at least 31 minutes with the popup closed. Check for doubled or muted sound, then play the download in Chrome and another player.
- [ ] Pause, switch tabs and resume. Check that the file skips the pause and contains only the original tab’s audio.
- [ ] Close the tab during capture. Restart Chrome during a separate recording. Save and play both recovered recordings.
- [ ] Cancel a download, then retry it. Check that Chrome finishes the download before the recording shows as **Saved**.
- [ ] Check each cleanup setting with old test recordings. Unsaved recordings and pending downloads must survive cleanup. Deleting a local copy must leave the downloaded file intact.
- [ ] Try a restricted page, a silent tab and a long title. Check keyboard navigation and both themes.
- [ ] Check the packaged build on Chrome 116 and current Chrome. Review permission changes and check for unexpected network requests.

Record the OS, Chrome version and any failures in the release notes. When packaging, zip the contents of `dist/` so `manifest.json` is at the ZIP root.
