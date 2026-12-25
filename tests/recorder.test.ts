import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { assembleRecording, getRecording } from '../src/lib/database';
import { Msg, type OffscreenCommand, type Reply } from '../src/lib/messages';
import { defaultSettings, type RecorderState } from '../src/lib/types';

class Encoder {
  state = 'inactive';
  onstop?: () => void;
  ondataavailable?: (event: { data: Blob }) => void;
  static isTypeSupported() {
    return true;
  }
  start() {
    this.state = 'recording';
  }
  stop() {
    this.state = 'inactive';
  }
  emit(text: string) {
    this.ondataavailable?.({ data: new Blob([text]) });
  }
}

const encoders: Encoder[] = [];
const connect = vi.fn();
let send: (command: OffscreenCommand) => Promise<RecorderState>;
const start = (id: number) =>
  send({
    type: Msg.Start,
    streamId: 'test',
    settings: defaultSettings,
    tab: {
      id,
      title: 'Example',
      url: 'https://example.org/private?token=secret#fragment',
    },
  });

beforeEach(async () => {
  vi.resetModules();
  connect.mockClear();
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
  });
  vi.stubGlobal(
    'MediaRecorder',
    class extends Encoder {
      constructor() {
        super();
        encoders.push(this);
      }
    },
  );
  vi.stubGlobal('navigator', {
    mediaDevices: {
      getUserMedia: async () => ({
        getTracks: () => [],
        getAudioTracks: () => [],
      }),
    },
  });
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'running';
      async resume() {}
      async close() {}
      createMediaStreamSource() {
        return { connect() {} };
      }
      createAnalyser() {
        return { getFloatTimeDomainData() {} };
      }
    },
  );
  const addListener = vi.fn();
  vi.stubGlobal('chrome', {
    runtime: {
      id: 'test',
      getURL: (path: string) => path,
      onMessage: { addListener },
      onConnect: { addListener: connect },
      sendMessage: async () => {},
    },
  });
  await import('../src/offscreen/recorder');
  const listener = addListener.mock.calls[0][0];
  send = (command) =>
    new Promise((resolve, reject) =>
      listener(
        { ...command, target: 'offscreen' },
        { id: 'test', url: 'service-worker.js' },
        (reply: Reply<RecorderState>) =>
          reply.ok ? resolve(reply.data) : reject(new Error(reply.error)),
      ),
    );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('isolates a new recording from late events after a stop timeout', async () => {
  const first = await start(1);
  if (first.phase !== 'recording') throw Error('Start failed');
  expect((await getRecording(first.recording.id))?.tabUrl).toBe(
    'https://example.org',
  );
  const old = encoders.at(-1)!;
  old.emit('committed');
  const stopped = send({ type: Msg.Stop });
  await vi.advanceTimersByTimeAsync(10001);
  expect(await stopped).toMatchObject({
    phase: 'error',
    message: expect.stringMatching(/finish stopping/),
  });
  const next = await start(2);
  if (next.phase !== 'recording') throw Error('Restart failed');
  old.emit('late audio');
  old.onstop?.();
  expect((await send({ type: Msg.Get })).phase).toBe('recording');
  const encoder = encoders.at(-1)!;
  encoder.emit('new audio');
  const finished = send({ type: Msg.Stop });
  await vi.advanceTimersByTimeAsync(0);
  encoder.onstop?.();
  expect((await finished).phase).toBe('ready');
  expect((await getRecording(first.recording.id))?.status).toBe('interrupted');
  expect(await (await assembleRecording(first.recording.id)).text()).toBe(
    'committed',
  );
  expect(await (await assembleRecording(next.recording.id)).text()).toBe(
    'new audio',
  );
});

it('only sends levels while the popup is connected', async () => {
  await start(3);
  const postMessage = vi.fn();
  const addListener = vi.fn();
  connect.mock.calls[0][0]({
    name: Msg.Level,
    sender: { id: 'test', url: 'popup.html' },
    postMessage,
    onDisconnect: { addListener },
  });
  await vi.advanceTimersByTimeAsync(300);
  expect(postMessage).toHaveBeenCalledTimes(2);
  addListener.mock.calls[0][0]();
  await vi.advanceTimersByTimeAsync(300);
  expect(postMessage).toHaveBeenCalledTimes(2);
  expect((await send({ type: Msg.Get })).phase).toBe('recording');
});
