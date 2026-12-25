import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { Msg, type Reply } from '../src/lib/messages';
import { getRecording, putRecording } from '../src/lib/database';
import {
  Phase,
  Status,
  type RecorderState,
  type Snapshot,
} from '../src/lib/types';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('does not republish a deleted recording when another tab closes', async () => {
  const recording = {
    id: 'delete-me',
    tabId: 1,
    tabTitle: 'Private',
    tabUrl: 'https://example.org/private',
    createdAt: 1,
    startedAt: 1,
    accumulatedPausedMs: 0,
    duration: 1,
    mimeType: 'audio/webm',
    status: Status.Ready,
    byteSize: 0,
    chunkCount: 0,
  };
  await putRecording(recording);
  let live: RecorderState = { phase: Phase.Ready, recording };
  const storage: Record<string, unknown> = { state: live };
  const closeDocument = vi.fn();
  const onMessage = { addListener: vi.fn() };
  const onRemoved = { addListener: vi.fn() };
  const event = { addListener: vi.fn() };
  const updates: RecorderState[] = [];
  vi.stubGlobal('chrome', {
    offscreen: { closeDocument },
    runtime: {
      id: 'test',
      getURL: (p: string) => p,
      ContextType: {},
      getContexts: async () => [{}],
      onMessage,
      onStartup: event,
      onInstalled: event,
      sendMessage: async (message: {
        target: string;
        type: string;
        state: RecorderState;
      }) => {
        if (message.target === 'ui') {
          updates.push(message.state);
          return;
        }
        if (message.type === Msg.Reset) live = { phase: Phase.Idle };
        return { ok: true, data: live };
      },
    },
    storage: {
      local: {
        get: async () => storage,
        set: async (data: object) => Object.assign(storage, data),
      },
    },
    action: {
      setBadgeText: vi.fn(),
      setBadgeBackgroundColor: vi.fn(),
      setTitle: vi.fn(),
    },
    downloads: { onChanged: event },
    tabs: { onRemoved, query: async () => [] },
  });
  await import('../src/background/service-worker');
  const request = (type: string) =>
    new Promise<Reply<Snapshot>>((resolve) =>
      onMessage.addListener.mock.calls[0][0](
        { target: 'background', type, id: recording.id },
        { id: 'test', url: 'popup.html' },
        resolve,
      ),
    );
  expect(await request(Msg.Delete)).toMatchObject({
    ok: true,
    data: { state: { phase: 'idle' } },
  });
  expect(await getRecording(recording.id)).toBeUndefined();
  expect(closeDocument).toHaveBeenCalledOnce();
  onRemoved.addListener.mock.calls[0][0](999);
  await request(Msg.List); // Wait for earlier worker commands to finish.
  expect(JSON.stringify({ storage, updates, live })).not.toContain(
    recording.id,
  );
});
