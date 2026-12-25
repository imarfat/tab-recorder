/* Real-browser integration checks. No Chrome API or MediaRecorder mocks. */
/* global chrome, document, indexedDB, Blob, AudioContext, crypto */
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { cp, mkdir, mkdtemp, rename, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const results = resolve('test-results');
await mkdir(results, { recursive: true });
// Keep the unpacked path stable across restart so the extension ID stays the same.
const previous = process.env.PREVIOUS_DIST;
const scratch = previous
  ? await mkdtemp(resolve(results, 'upgrade-'))
  : undefined;
const extensionPath = scratch ? resolve(scratch, 'extension') : resolve('dist');
if (previous) await cp(previous, extensionPath, { recursive: true });

async function storedAudio(page) {
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('tab-recorder');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const chunks = await new Promise((resolve, reject) => {
      const req = db
        .transaction('recordingChunks')
        .objectStore('recordingChunks')
        .getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return Promise.all(
      chunks.map(async ({ recordingId, sequence, blob }) => ({
        recordingId,
        sequence,
        digest: Array.from(
          new Uint8Array(
            await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()),
          ),
        ),
      })),
    );
  });
}

const server = createServer((_req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(
    '<!doctype html><title>Audio test — a deliberately long tab title to verify safe truncation in the recorder popup</title><button id="play">Play test tone</button><script>document.querySelector("button").onclick=()=>{const c=new AudioContext();const o=c.createOscillator();const g=c.createGain();g.gain.value=.15;o.frequency.value=440;o.connect(g).connect(c.destination);o.start();window.audio=c;}</script>',
  );
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const address = `http://127.0.0.1:${server.address().port}`;
const profile = resolve(results, `profile-${Date.now()}`);
const launchOptions = {
  channel: 'chromium',
  executablePath: process.env.CHROME_PATH || undefined,
  ignoreDefaultArgs: ['--disable-extensions'],
  headless: false,
  viewport: { width: 900, height: 700 },
  acceptDownloads: true,
  args: [
    '--window-position=-2400,-2400',
    '--enable-unsafe-extension-debugging',
    '--autoplay-policy=no-user-gesture-required',
  ],
};
let context = await chromium.launchPersistentContext(profile, launchOptions);
const page = context.pages()[0];
const browserCdp = await context.browser().newBrowserCDPSession();
const checks = [];
function passed(name) {
  checks.push(name);
  console.log(`PASS ${name}`);
}
let popup;
try {
  const { id } = await browserCdp.send('Extensions.loadUnpacked', {
    path: extensionPath,
  });
  const extension = `chrome-extension://${id}`;
  passed('Production MV3 extension loads in Chrome');
  await page.goto(address);
  await page.locator('#play').click();
  const { targetInfos } = await browserCdp.send('Target.getTargets', {
    filter: [{ type: 'tab' }],
  });
  const targetInfo = targetInfos.find((t) => t.url.startsWith(address));
  assert.ok(targetInfo, 'Audio fixture tab exists');
  await Promise.race([
    browserCdp.send('Extensions.triggerAction', {
      id,
      targetId: targetInfo.targetId,
    }),
    new Promise((r) => setTimeout(r, 2000)),
  ]);
  await new Promise((r) => setTimeout(r, 800));
  popup = context.pages().find((p) => p.url() === `${extension}/popup.html`);
  if (!popup) {
    // A background action grants activeTab even if headless Chrome omits the native bubble.
    popup = await context.newPage();
    await popup.goto(`${extension}/popup.html`);
    await page.bringToFront();
  }
  await popup
    .getByRole('button', { name: 'Start recording', exact: true })
    .waitFor();
  await popup.emulateMedia({ colorScheme: 'light' });
  await popup
    .locator('.popup')
    .screenshot({ path: resolve(results, 'popup-idle-light.png') });
  await popup.emulateMedia({ colorScheme: 'dark' });
  await popup
    .locator('.popup')
    .screenshot({ path: resolve(results, 'popup-idle-dark.png') });
  await popup
    .getByRole('button', { name: 'Start recording', exact: true })
    .click();
  await popup
    .getByRole('button', { name: 'Pause', exact: true })
    .waitFor({ timeout: 22000 });
  passed('User-invoked tabCapture starts with real audio');
  await popup.waitForFunction(
    () =>
      Number(
        document.querySelector('[role=meter]')?.getAttribute('aria-valuenow'),
      ) > 0,
  );
  passed('Real AnalyserNode produces nonzero audio levels');
  await new Promise((r) => setTimeout(r, 4500));
  await popup
    .locator('.popup')
    .screenshot({ path: resolve(results, 'popup-recording-dark.png') });
  const snapshot = () =>
    popup.evaluate(() =>
      chrome.runtime.sendMessage({ target: 'background', type: 'GET_STATE' }),
    );
  const first = await snapshot();
  assert.equal(first.data.state.phase, 'recording');
  assert.ok(first.data.state.recording.chunkCount >= 1);
  passed('Chunks persist to IndexedDB during recording');
  await popup.getByRole('button', { name: 'Pause', exact: true }).click();
  await popup.getByRole('button', { name: 'Resume', exact: true }).waitFor();
  const time = await popup.locator('.timer').textContent();
  await new Promise((r) => setTimeout(r, 1600));
  assert.equal(await popup.locator('.timer').textContent(), time);
  await popup
    .locator('.popup')
    .screenshot({ path: resolve(results, 'popup-paused-dark.png') });
  passed('Pause freezes the timestamp-based timer');
  await popup.getByRole('button', { name: 'Resume', exact: true }).click();
  await popup.close();
  await new Promise((r) => setTimeout(r, 4500));
  popup = await context.newPage();
  await popup.goto(`${extension}/popup.html`);
  await popup.getByRole('button', { name: 'Pause', exact: true }).waitFor();
  const reopened = await snapshot();
  assert.equal(reopened.data.state.recording.id, first.data.state.recording.id);
  assert.ok(
    reopened.data.state.recording.chunkCount >
      first.data.state.recording.chunkCount,
  );
  passed(
    'Closing/reopening popup preserves the original capture and persisted chunks',
  );
  const swSession = await context.newCDPSession(page);
  await swSession.send('ServiceWorker.enable');
  await swSession.send('ServiceWorker.stopAllWorkers');
  const restarted = await snapshot();
  assert.equal(restarted.data.state.phase, 'recording');
  assert.equal(
    restarted.data.state.recording.id,
    first.data.state.recording.id,
  );
  passed(
    'Service worker termination preserves offscreen recording and reconstructs state',
  );
  const duplicate = await popup.evaluate(
    (tabId) =>
      chrome.runtime.sendMessage({
        target: 'background',
        type: 'START_RECORDING',
        tabId,
      }),
    first.data.state.recording.tabId,
  );
  assert.equal(duplicate.ok, false);
  passed('Duplicate start is rejected while recording');
  // Complete a real one-minute recording when requested, without changing timestamps.
  const remaining =
    Number(process.env.RECORD_SECONDS || 0) * 1000 -
    (Date.now() - first.data.state.recording.startedAt);
  if (remaining > 0) await new Promise((r) => setTimeout(r, remaining));
  await popup.getByRole('button', { name: 'Stop', exact: true }).click();
  await popup
    .getByRole('heading', { name: 'Recording ready', exact: true })
    .waitFor();
  await popup
    .locator('.popup')
    .screenshot({ path: resolve(results, 'popup-ready-light.png') });
  const finished = await snapshot();
  assert.equal(finished.data.state.phase, 'ready');
  assert.ok(finished.data.state.recording.byteSize > 5000);
  passed('Stop commits the final audio chunk and reaches Ready');
  const decoded = await popup.evaluate(async (recordingId) => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('tab-recorder');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const chunks = await new Promise((resolve, reject) => {
      const req = db
        .transaction('recordingChunks')
        .objectStore('recordingChunks')
        .index('recordingId')
        .getAll(recordingId);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    const blob = new Blob(
      chunks.map((c) => c.blob),
      { type: 'audio/webm;codecs=opus' },
    );
    const audio = new AudioContext();
    const buffer = await audio.decodeAudioData(await blob.arrayBuffer());
    const samples = buffer.getChannelData(0);
    const rms = Math.sqrt(
      samples.reduce((sum, n) => sum + n * n, 0) / samples.length,
    );
    await audio.close();
    return { seconds: buffer.duration, rms, bytes: blob.size };
  }, first.data.state.recording.id);
  assert.ok(decoded.seconds > 5);
  assert.ok(decoded.rms > 0.01);
  assert.ok(
    Math.abs(decoded.seconds * 1000 - finished.data.state.recording.duration) <
      2000,
  );
  passed(
    `Encoded WebM decodes to ${decoded.seconds.toFixed(1)} seconds of non-silent audio`,
  );
  await popup
    .getByRole('button', { name: 'Save recording', exact: true })
    .click();
  await popup
    .getByRole('heading', { name: 'Recording saved', exact: true })
    .waitFor({ timeout: 15000 });
  passed('Download completion marks Saved and retains the local copy');
  const library = await context.newPage();
  await library.goto(`${extension}/recordings.html`);
  await library.getByText('Saved', { exact: true }).waitFor();
  await library.screenshot({ path: resolve(results, 'recordings-light.png') });
  passed('Local recordings page shows the saved recording');
  await popup
    .getByRole('button', { name: 'Record again', exact: true })
    .click();
  await page.bringToFront();
  // The action grant remains on the original tab; the UI refresh follows the active tab.
  await popup.waitForTimeout(2200);
  await popup.evaluate(() => document.querySelector('.record-button').click());
  await popup.getByRole('button', { name: 'Pause', exact: true }).waitFor();
  await popup.waitForTimeout(4500);
  const interrupted = await snapshot();
  await page.close();
  await popup
    .getByRole('heading', { name: 'Recovered recording', exact: true })
    .waitFor();
  await popup
    .locator('.popup')
    .screenshot({ path: resolve(results, 'popup-recovered-light.png') });
  const recovered = await snapshot();
  assert.equal(recovered.data.state.recording.status, 'interrupted');
  assert.ok(
    recovered.data.state.recording.byteSize >=
      interrupted.data.state.recording.byteSize,
  );
  passed('Closing the captured tab finalizes and exposes recovered audio');
  await popup
    .getByRole('button', { name: 'Record again', exact: true })
    .click();
  const silent = await context.newPage();
  await silent.goto(address);
  const tabs = await browserCdp.send('Target.getTargets', {
    filter: [{ type: 'tab' }],
  });
  const silentTarget = tabs.targetInfos.find((t) => t.url.startsWith(address));
  await Promise.race([
    browserCdp.send('Extensions.triggerAction', {
      id,
      targetId: silentTarget.targetId,
    }),
    new Promise((r) => setTimeout(r, 1500)),
  ]);
  await popup.waitForTimeout(2200);
  await popup.evaluate(() => document.querySelector('.record-button').click());
  await popup.getByRole('button', { name: 'Pause', exact: true }).waitFor();
  await popup.waitForTimeout(4500);
  const beforeCrash = await snapshot();
  assert.ok(beforeCrash.data.state.recording.chunkCount > 0);
  passed('A silent tab records without a false audio error');
  const targetList = await browserCdp.send('Target.getTargets');
  const audioTarget = targetList.targetInfos.find(
    (t) => t.url === `${extension}/offscreen.html`,
  );
  assert.ok(audioTarget, 'Offscreen capture target exists');
  const { sessionId } = await browserCdp.send('Target.attachToTarget', {
    targetId: audioTarget.targetId,
    flatten: false,
  });
  // Inject a real IndexedDB write failure into this disposable test context only.
  const injected = new Promise((resolve, reject) => {
    const listener = (event) => {
      if (event.sessionId !== sessionId) return;
      const reply = JSON.parse(event.message);
      if (reply.id !== 101) return;
      browserCdp.off('Target.receivedMessageFromTarget', listener);
      if (reply.error || reply.result?.exceptionDetails)
        reject(new Error('Failed to inject quota failure'));
      else resolve();
    };
    browserCdp.on('Target.receivedMessageFromTarget', listener);
  });
  await browserCdp.send('Target.sendMessageToTarget', {
    sessionId,
    message: JSON.stringify({
      id: 101,
      method: 'Runtime.evaluate',
      params: {
        expression: `const originalAdd = IDBObjectStore.prototype.add; IDBObjectStore.prototype.add = function(...args) { if (this.name === 'recordingChunks') { IDBObjectStore.prototype.add = originalAdd; throw new DOMException('Injected disk-full failure', 'QuotaExceededError'); } return originalAdd.apply(this, args); };`,
      },
    }),
  });
  await injected;
  await browserCdp.send('Target.detachFromTarget', { sessionId });
  await popup
    .getByRole('heading', { name: 'Recovered recording', exact: true })
    .waitFor({ timeout: 15000 });
  const storageFailure = await snapshot();
  assert.equal(storageFailure.data.state.recording.status, 'interrupted');
  assert.match(storageFailure.data.state.recording.warning, /storage/i);
  assert.equal(
    storageFailure.data.state.recording.chunkCount,
    beforeCrash.data.state.recording.chunkCount,
  );
  passed(
    'Injected IndexedDB quota failure stops capture and preserves committed chunks',
  );
  await popup
    .getByRole('button', { name: 'Record again', exact: true })
    .click();
  await silent.bringToFront();
  await popup.waitForTimeout(2200);
  await popup.evaluate(() => document.querySelector('.record-button').click());
  await popup.getByRole('button', { name: 'Pause', exact: true }).waitFor();
  await popup.waitForTimeout(4500);
  const orphanCheckpoint = await snapshot();
  // Close the offscreen document abruptly, then restart Chrome with the same disk profile.
  const worker = context
    .serviceWorkers()
    .find((w) => w.url().startsWith(extension));
  await worker.evaluate(() => chrome.offscreen.closeDocument());
  const prefs = { bitrate: 96000, includeTitle: false, cleanupDays: 0 };
  let before;
  if (scratch) {
    await popup.evaluate(
      (settings) => chrome.storage.local.set({ settings }),
      prefs,
    );
    before = await storedAudio(popup);
    assert.ok(before.length > 0);
  }
  await context.close();
  if (scratch) {
    await rename(extensionPath, resolve(scratch, 'original'));
    await cp(resolve('dist'), extensionPath, { recursive: true });
  }
  context = await chromium.launchPersistentContext(profile, launchOptions);
  const restartCdp = await context.browser().newBrowserCDPSession();
  // CDP-loaded unpacked registrations are session-scoped; reattach the same path/profile.
  const reloaded = await restartCdp.send('Extensions.loadUnpacked', {
    path: extensionPath,
  });
  assert.equal(reloaded.id, id);
  popup = await context.newPage();
  await popup.goto(`${extension}/recordings.html`);
  await popup.getByText('Recovered', { exact: true }).first().waitFor();
  const list = await popup.evaluate(() =>
    chrome.runtime.sendMessage({
      target: 'background',
      type: 'LIST_RECORDINGS',
    }),
  );
  const orphan = list.data.find(
    (r) => r.id === orphanCheckpoint.data.state.recording.id,
  );
  assert.equal(orphan.status, 'interrupted');
  assert.ok(orphan.byteSize >= orphanCheckpoint.data.state.recording.byteSize);
  passed(
    'Abrupt offscreen loss plus browser restart recovers committed chunks',
  );
  if (scratch) {
    assert.deepEqual(await storedAudio(popup), before);
    assert.deepEqual((await snapshot()).data.settings, prefs);
    assert.ok(
      list.data.some(
        (r) => r.id === first.data.state.recording.id && r.status === 'saved',
      ),
    );
    passed(
      'Upgrade preserves every audio chunk, saved status and user settings',
    );
  }
  const deletion = await popup.evaluate(
    (recordingId) =>
      chrome.runtime.sendMessage({
        target: 'background',
        type: 'DELETE_RECORDING',
        id: recordingId,
      }),
    orphan.id,
  );
  assert.equal(deletion.ok, true);
  const afterDelete = await popup.evaluate(() =>
    chrome.runtime.sendMessage({
      target: 'background',
      type: 'LIST_RECORDINGS',
    }),
  );
  assert.ok(!afterDelete.data.some((r) => r.id === orphan.id));
  passed('Explicit deletion removes the selected recovered recording');
  await popup.goto(`${extension}/popup.html`);
  await popup
    .getByRole('button', { name: 'Record again', exact: true })
    .click();
  const restricted = await context.newPage();
  await restricted.goto('chrome://settings');
  const restrictedTabs = await restartCdp.send('Target.getTargets', {
    filter: [{ type: 'tab' }],
  });
  const restrictedTarget = restrictedTabs.targetInfos.find((t) =>
    t.url.startsWith('chrome://settings'),
  );
  await Promise.race([
    restartCdp.send('Extensions.triggerAction', {
      id,
      targetId: restrictedTarget.targetId,
    }),
    new Promise((r) => setTimeout(r, 1500)),
  ]);
  await popup.waitForTimeout(2200);
  await popup.evaluate(() => document.querySelector('.record-button').click());
  await popup
    .getByRole('alert')
    .filter({ hasText: 'restricted pages cannot be recorded' })
    .waitFor();
  await popup
    .locator('.popup')
    .screenshot({ path: resolve(results, 'popup-restricted-page.png') });
  passed(
    'Restricted Chrome page with a withheld URL is rejected without extra permissions',
  );
  await writeFile(
    resolve(results, 'browser-report.json'),
    JSON.stringify({ browser: context.browser()?.version(), checks }, null, 2),
  );
} catch (error) {
  if (popup && !popup.isClosed()) {
    console.error('Popup:', await popup.locator('body').innerText());
    await popup.screenshot({ path: resolve(results, 'failure.png') });
  }
  throw error;
} finally {
  await context.close();
  server.close();
}
