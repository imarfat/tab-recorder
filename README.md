# Tab Recorder

Record audio from one Chrome tab and save it as a WebM file. You can switch tabs or close the popup while recording. No microphone access is needed.

**[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/bhapemmhbnnmfjblelecapinlifhgagm)** · Chrome 116 or later

## Record a tab

1. Open the tab you want to record and click the Tab Recorder icon.
2. Click **Start recording**. Open the popup again to pause, resume or stop.
3. Click **Save recording** to download the file, or come back to it in **Recent recordings**.

You can also open the popup with **Ctrl+Shift+Y** (**Command+Shift+Y** on Mac). If the shortcut is already taken, change it at `chrome://extensions/shortcuts`.

Tab Recorder works on regular websites. Chrome blocks capture on its internal pages and the Chrome Web Store. Some protected media may record as silence.

## Where recordings go

Tab Recorder saves audio in your Chrome profile as you record. If Chrome quits unexpectedly, check **Recent recordings** for recovered audio. The last few seconds may be missing.

After a successful download, Tab Recorder keeps its local copy for seven days by default. In **Settings**, you can change that to one day, 30 days or **Never**. Cleanup leaves unsaved recordings and downloaded files alone.

Uninstalling the extension or clearing its data removes local recordings. **Download anything you want to keep first.**

## Privacy

[Read the privacy policy](https://imarfat.github.io/tab-recorder/privacy.html)

Tab Recorder doesn’t upload audio or collect analytics. The Chrome Web Store release (1.0.0) saves the tab title and full page URL with each recording in your Chrome profile.

For new recordings, the development build saves only the site origin (for example, `https://example.com`) alongside the title. Existing recordings keep their original URLs.

By default, the tab title also appears in the downloaded filename. Turn off **Include tab title in filename** in **Settings** to leave it out.

## Development

Use Node.js 22.12+ or 24 and npm.

```sh
npm ci
npm run dev
```

Open `chrome://extensions` in a separate Chrome profile, enable developer mode and load `dist/` with **Load unpacked**. The build updates when you edit a file. Stop and save any active recording before reloading the extension.

The [service worker](src/background/service-worker.ts) starts capture and tracks downloads. The [offscreen recorder](src/offscreen/recorder.ts) keeps recording when the popup closes and writes audio to [IndexedDB](src/lib/database.ts) in chunks.

Run `npm run check` to type-check, lint, test and build the extension. See the [testing guide](docs/TESTING.md) for browser tests, upgrade checks and the release checklist.

## License

[MIT](LICENSE) © Ivan Marfat · [Third-party notices](public/THIRD_PARTY_NOTICES.txt)
