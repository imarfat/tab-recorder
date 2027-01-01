<h1 align="center">Tab Recorder</h1>

<p align="center">
  Record audio from individual Chrome tabs, directly in your browser.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/bhapemmhbnnmfjblelecapinlifhgagm"><img alt="Chrome Web Store" src="https://img.shields.io/badge/Chrome_Web_Store-Install-4285F4?logo=googlechrome&logoColor=white"></a>
  <a href="https://developer.chrome.com/docs/extensions/"><img alt="Chrome 116+" src="https://img.shields.io/badge/Chrome-116%2B-34A853?logo=googlechrome&logoColor=white"></a>
  <a href="https://www.typescriptlang.org/"><img alt="TypeScript 5" src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white"></a>
  <a href="https://nodejs.org/"><img alt="Node.js" src="https://img.shields.io/badge/Node.js-22.12%2B-5FA04E?logo=nodedotjs&logoColor=white"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/License-MIT-238636"></a>
</p>

<p align="center">
  <a href="#quick-start">Quick Start</a> ·
  <a href="#recording-storage">Recording Storage</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="#development">Development</a> ·
  <a href="#license">License</a>
</p>

<p align="justify">
  <strong>Tab Recorder</strong> is a lightweight Chrome extension that captures audio from a single browser tab and saves it as a WebM file. Recordings continue in the background while you switch tabs or close the popup. All audio stays on your device, with no microphone access, external servers or analytics required.
</p>

## Quick Start

Install [Tab Recorder from the Chrome Web Store](https://chromewebstore.google.com/detail/bhapemmhbnnmfjblelecapinlifhgagm). Requires Google Chrome 116 or later.

### Record a tab

1. Open the tab you want to record and click the **Tab Recorder** icon.
2. Click **Start recording**. Reopen the popup at any time to pause, resume or stop.
3. Click **Save recording** to download the audio, or access it later under **Recent recordings**.

### Keyboard shortcuts

| Platform | Shortcut |
| --- | --- |
| Windows / Linux | <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Y</kbd> |
| macOS | <kbd>⌘</kbd> + <kbd>Shift</kbd> + <kbd>Y</kbd> |

Customize the shortcut at `chrome://extensions/shortcuts`.

> [!NOTE]
> Chrome restricts audio capture on internal browser pages and the Chrome Web Store.

## Recording Storage

Tab Recorder saves audio incrementally in your Chrome profile. If Chrome closes unexpectedly, check **Recent recordings** for recovered audio. The final few seconds may be missing.

### Automatic cleanup

After a successful download, Tab Recorder retains its local copy for **seven days** by default. You can adjust the retention period in **Settings**.

| Retention period | Behaviour |
| --- | --- |
| 1 day | Remove local copies after 24 hours. |
| 7 days *(default)* | Remove local copies after one week. |
| 30 days | Remove local copies after 30 days. |
| Never | Keep local copies until manually deleted. |

Automatic cleanup leaves unsaved recordings and downloaded files untouched.

> [!IMPORTANT]
> Uninstalling the extension or clearing its data removes all locally stored recordings.

## Privacy

Tab Recorder processes and stores audio locally. It does not upload recordings or collect analytics.

- **Chrome Web Store release (1.0.0)** stores the tab title and full page URL alongside each recording.
- **Development build** stores the tab title and site origin, such as `https://example.com`, for new recordings. Existing recordings retain their original URLs.

Downloaded filenames include the tab title by default. Disable **Include tab title in filename** in **Settings** to omit it.

[Read the full privacy policy](https://imarfat.github.io/tab-recorder/privacy.html)

## Development

### Requirements

**Runtime** · Node.js 22.12+ or 24, npm<br>
**Browser** · Google Chrome 116 or later

### Local installation

**1. Clone the repository**

```bash
git clone https://github.com/imarfat/tab-recorder.git
cd tab-recorder
```

**2. Install dependencies**

```bash
npm ci
```

**3. Start the development build**

```bash
npm run dev
```

**4. Load the extension**

Open `chrome://extensions` in a separate Chrome profile, enable **Developer mode**, select **Load unpacked** and choose the `dist/` directory.

The development build updates automatically when source files change. Stop and save any active recording before reloading the extension.

### Project Layout

| Component | Purpose |
| --- | --- |
| [Service worker](src/background/service-worker.ts) | Initiates tab capture and tracks downloads. |
| [Offscreen recorder](src/offscreen/recorder.ts) | Maintains audio recording independently of the popup. |
| [IndexedDB storage](src/lib/database.ts) | Persists audio chunks and recording metadata locally. |

## Testing

<details>
<summary>Run the checks</summary>

Run the following command to type-check, lint, test and build the extension.

```bash
npm run check
```

See the [testing guide](docs/TESTING.md) for browser tests, upgrade checks and the release checklist.

</details>

## License

[MIT](LICENSE) © Ivan Marfat · [Third-party notices](public/THIRD_PARTY_NOTICES.txt)
