# Manual release checklist

Use a separate test profile and audio you have permission to record. A checkbox is a manual check to perform, not a claim that it passed. Save important audio before intentionally interrupting the extension.

## Capture and playback

- [ ] Play audio on a normal tab (including a YouTube test clip), invoke the toolbar icon, and start. The tab title is correct, level meter moves, badge says REC, and audio stays audible exactly once.
- [ ] Record a silent tab. It starts normally, shows zero level, and continues after 30 seconds of silence. Begin playback later and verify it is included.
- [ ] Record one minute, stop, save, and play the WebM in Chrome and a second WebM-capable player. Verify beginning and end, no duplicate audio, and plausible duration/size.
- [ ] Record for **31+ minutes**, with popup closed and normal browsing. Inspect IndexedDB midway for growing chunk count, then save/play the entire file. Note disk use and export time.
- [ ] Pause for 15 seconds; timer freezes and badge changes to II. Tab remains audible. Resume and verify saved audio excludes the pause and timer subtracts it.
- [ ] Switch to a different tab. Reopen popup; it still names the original captured tab. New tab audio is not recorded.
- [ ] Navigate the captured tab within and across origins. Verify continued capture or calm recovery if Chrome ends the stream.

## Lifetime and recovery

- [ ] Close/reopen popup several times. Recording and timer remain correct.
- [ ] Stop the service worker in DevTools/Chrome internals during recording, close its inspector, then reopen popup. Offscreen recording continues with the original ID.
- [ ] Close the captured tab. Existing chunks finalize and a recovered card appears. Save and play the recovered audio.
- [ ] Terminate the offscreen document during capture, then reopen popup. Committed audio is offered as Recovered; lost tail is explained.
- [ ] Close/restart Chrome during recording, using the same profile. Recover and play committed audio. Repeat with a paused recording.
- [ ] Start a second recording without downloading the first. Recent recordings still contains the first one.
- [ ] Rapidly click Start, Pause/Resume, and Stop. There is only one recorder, no duplicate chunks, and no hung Starting/Finalizing screen.

## Downloads, storage, and deletion

- [ ] Save to Downloads. Status becomes Saved only after completion. The local copy still exists.
- [ ] Enable Chrome's “Ask where to save each file” preference. Save, then cancel a download if a chooser is shown. Verify local data remains and can be saved again.
- [ ] Interrupt a download. Verify the recording is retained and does not become eligible for cleanup.
- [ ] Delete a ready or recovered recording using the confirmation controls. Only that local copy disappears. Downloaded files remain.
- [ ] Try deleting during capture or an in-flight download. The app rejects it.
- [ ] Test cleanup at 1, 7, and 30 days and Never with old fixture metadata. Only confirmed saved copies expire; unsaved and recovered copies persist.
- [ ] Simulate unavailable/full storage in a disposable profile (prefer a constrained test disk). Capture stops, an explicit storage warning appears, and previously committed chunks can be recovered after freeing space. Do not fill a working machine's disk for this test.

## UI, privacy, and platform

- [ ] Check idle, starting, recording, paused, finalizing, ready, recovered, and error states in both light and dark system themes.
- [ ] Check very long tab titles, emoji, non-Latin titles, reserved filename characters, and empty filenames. UI truncates gracefully and downloads use `.webm`.
- [ ] Navigate entirely with keyboard. Focus is visible, buttons have accessible names, deletion needs confirmation, and Escape does not stop recording.
- [ ] Enable reduced motion. No pulsing/spinning animations remain.
- [ ] Visit `chrome://settings`, Chrome Web Store, and another extension page. Start shows a clear restricted-page explanation and does not hang.
- [ ] Set each bitrate. New recording requests the selected bitrate; changing settings does not interrupt an existing recording.
- [ ] Settings and privacy page accurately describe storage, cleanup, and all seven permissions, including Chrome's favicon cache access.
- [ ] Inspect production network activity. The extension itself makes no external requests and uses no remote assets.
- [ ] Load the packaged ZIP's extracted contents on Chrome 116 and a current stable Chrome. Verify there are no manifest/CSP errors.
- [ ] Listen on speakers and headphones; check for unexpected muting, doubled audio, feedback, or a suspended audio context.

Record browser version, OS, duration, observed behavior, and failures alongside every release signoff. Automated test coverage and manual signoff are separate.
