import {
  appendChunk,
  assembleRecording,
  getRecording,
  patchRecording,
  putRecording,
} from '../lib/database';
import { elapsed } from '../lib/duration';
import { Msg, type OffscreenCommand } from '../lib/messages';
import { nativeEncoder } from '../lib/mime';
import { transition } from '../lib/recorder-state';
import {
  busyPhases,
  Phase,
  Status,
  type RecorderState,
  type Recording,
  type Settings,
  type TabInfo,
} from '../lib/types';

let state: RecorderState = { phase: Phase.Idle };
let recording: Recording | undefined;
let recorder: MediaRecorder | undefined;
let stream: MediaStream | undefined;
let context: AudioContext | undefined;
let readLevel: (() => number) | undefined;

// The popup owns the subscription. Chrome disconnects it when the popup closes.
chrome.runtime.onConnect.addListener((port) => {
  if (
    port.name !== Msg.Level ||
    port.sender?.id !== chrome.runtime.id ||
    port.sender.url !== chrome.runtime.getURL('popup.html')
  )
    return;
  const timer = setInterval(() => {
    if (state.phase === Phase.Recording && readLevel) {
      port.postMessage(readLevel());
    }
  }, 150);
  port.onDisconnect.addListener(() => clearInterval(timer));
});
let writes: Promise<void> = Promise.resolve();
let stopPromise: Promise<RecorderState> | undefined;
let recorderStopped: Promise<void> = Promise.resolve();
let persistenceFailed = false;
let pendingBytes = 0;
const urls = new Set<string>();
async function bounded<T>(
  task: Promise<T>,
  ms: number,
  message: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      task,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function current(): RecorderState {
  return 'recording' in state && recording
    ? { ...state, recording: { ...recording } }
    : state;
}
function publish(): void {
  void chrome.runtime
    .sendMessage({ target: 'background', type: Msg.State, state: current() })
    .catch(() => {
      /* A sleeping worker will reconstruct state from this document. */
    });
}
function move(next: RecorderState): void {
  state = transition(state, next);
  publish();
}
function detachEncoder(): void {
  if (!recorder) return;
  recorder.ondataavailable = null;
  recorder.onstop = null;
  recorder.onerror = null;
}
function release(): void {
  detachEncoder();
  readLevel = undefined;
  stream?.getTracks().forEach((track) => {
    track.onended = null;
    track.stop();
  });
  stream = undefined;
  if (context) {
    context.onstatechange = null;
    void context.close().catch(() => {});
  }
  context = undefined;
  recorder = undefined;
}
function storageWarning(): string {
  return 'Local storage could not keep up or is unavailable. Recording stopped. Previously stored audio is preserved; the end may be missing. Free disk space, then save the recovered recording.';
}
async function start(
  streamId: string,
  tab: TabInfo,
  settings: Settings,
): Promise<RecorderState> {
  if (busyPhases.includes(state.phase))
    throw new Error('A recording is already in progress.');
  move({ phase: Phase.Starting, tab });
  recording = undefined;
  persistenceFailed = false;
  pendingBytes = 0;
  writes = Promise.resolve();
  stopPromise = undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let expired = false;
  try {
    const encoder = nativeEncoder();
    // Chrome's tab-only mandatory constraints are not part of the standard DOM typings.
    const audio = {
      mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId },
    } as MediaTrackConstraints;
    const acquisition = navigator.mediaDevices.getUserMedia({
      audio,
      video: false,
    });
    void acquisition.then(
      (s) => {
        if (expired) s.getTracks().forEach((t) => t.stop());
      },
      () => {},
    );
    stream = await Promise.race([
      acquisition,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => {
          expired = true;
          reject(new Error('Chrome did not start capture. Please try again.'));
        }, 15_000);
      }),
    ]);
    clearTimeout(timeout);
    context = new AudioContext();
    await bounded(
      context.resume(),
      5000,
      'Chrome could not restore tab playback. Please try again.',
    );
    if (context.state !== 'running')
      throw new Error(
        'Chrome could not restore tab playback. Please try again.',
      );
    const source = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    analyser.fftSize = 256;
    source.connect(context.destination);
    source.connect(analyser); // A separate, unconnected analysis branch cannot duplicate speaker audio.
    const samples = new Float32Array(analyser.fftSize);
    const session = encoder.create(stream, settings.bitrate);
    recorder = session;
    const now = Date.now();
    recording = {
      id: crypto.randomUUID(),
      tabId: tab.id,
      tabTitle: tab.title,
      tabUrl: tab.url ? new URL(tab.url).origin : undefined,
      createdAt: now,
      startedAt: now,
      accumulatedPausedMs: 0,
      duration: 0,
      mimeType: recorder.mimeType || encoder.mimeType,
      status: Status.Recording,
      byteSize: 0,
      chunkCount: 0,
    };
    await putRecording(recording);
    recorder.ondataavailable = (event) => {
      if (!event.data.size || !recording || persistenceFailed) return;
      const id = recording.id;
      const checkpoint = elapsed(recording);
      pendingBytes += event.data.size;
      writes = writes
        .then(async () => {
          if (persistenceFailed) return;
          const persisted = await appendChunk(id, event.data, checkpoint);
          if (recording?.id === id) {
            recording.byteSize = persisted.byteSize;
            recording.chunkCount = persisted.chunkCount;
            if (
              recording.status === Status.Recording ||
              recording.status === Status.Paused
            )
              recording.duration = persisted.duration;
          }
        })
        .catch(() => {
          persistenceFailed = true;
          void stop(true, storageWarning());
        })
        .finally(() => {
          pendingBytes -= event.data.size;
        });
      if (pendingBytes > 32 * 1024 * 1024) void stop(true, storageWarning());
    };
    recorder.onerror = () => {
      void stop(
        true,
        'Chrome interrupted audio encoding. Stored audio has been preserved.',
      );
    };
    recorderStopped = new Promise<void>((resolve) => {
      recorder!.onstop = () => {
        resolve();
        if (state.phase === Phase.Recording || state.phase === Phase.Paused)
          void stop(
            true,
            'The audio stream ended. Stored audio has been preserved.',
          );
      };
    });
    recorder.start(4000);
    move({ phase: Phase.Recording, recording });
    stream.getAudioTracks().forEach((track) => {
      track.onended = () => {
        void stop(
          true,
          'The captured tab closed or stopped sharing audio. Your stored audio is available.',
        );
      };
    });
    context.onstatechange = () => {
      if (context?.state === 'suspended')
        void context.resume().catch(() => {
          if (recorder !== session) return;
          void stop(
            true,
            'Tab playback was suspended. Stored audio has been preserved.',
          );
        });
    };
    readLevel = () => {
      analyser.getFloatTimeDomainData(samples);
      const rms = Math.sqrt(
        samples.reduce((sum, sample) => sum + sample * sample, 0) /
          samples.length,
      );
      return Math.min(1, rms * 3);
    };
    return current();
  } catch (error) {
    clearTimeout(timeout);
    release();
    const message =
      error instanceof Error
        ? error.message
        : 'Capture could not start. Please try again.';
    if (recording) {
      recording.status = Status.Interrupted;
      await patchRecording(recording.id, {
        status: Status.Interrupted,
        warning: message,
      }).catch(() => {});
    }
    move({ phase: Phase.Error, message, recording });
    return current();
  }
}
async function pause(resume: boolean): Promise<RecorderState> {
  if (
    !recording ||
    !recorder ||
    state.phase !== (resume ? Phase.Paused : Phase.Recording)
  )
    throw new Error('This recording cannot be paused or resumed right now.');
  const now = Date.now();
  if (resume) {
    recorder.resume();
    recording.accumulatedPausedMs += now - (recording.pauseStartedAt ?? now);
    recording.pauseStartedAt = undefined;
    recording.status = Status.Recording;
  } else {
    recording.duration = elapsed(recording, now);
    recording.pauseStartedAt = now;
    recording.status = Status.Paused;
    recorder.pause();
    recorder.requestData();
  }
  move({ phase: resume ? Phase.Recording : Phase.Paused, recording });
  try {
    await patchRecording(recording.id, {
      status: recording.status,
      pauseStartedAt: recording.pauseStartedAt,
      accumulatedPausedMs: recording.accumulatedPausedMs,
      duration: recording.duration,
    });
  } catch {
    return stop(true, storageWarning());
  }
  return current();
}
function stop(interrupted = false, warning?: string): Promise<RecorderState> {
  if (stopPromise) return stopPromise;
  if (
    !recording ||
    !recorder ||
    ![Phase.Recording, Phase.Paused].some((p) => p === state.phase)
  )
    return Promise.resolve(current());
  const r = recording;
  r.duration = elapsed(r);
  r.endedAt = Date.now();
  r.status = Status.Finalizing;
  move({ phase: Phase.Stopping, recording: r });
  stopPromise = (async () => {
    try {
      if (recorder && recorder.state !== 'inactive') recorder.stop();
      // Even spontaneous track endings can set inactive before the final chunk event arrives.
      await bounded(
        recorderStopped,
        10000,
        'Chrome did not finish stopping the recorder. Stored audio has been preserved.',
      );
      move({ phase: Phase.Finalizing, recording: r });
      await writes;
      if (persistenceFailed) {
        const durable = await getRecording(r.id);
        if (durable) r.duration = Math.min(r.duration, durable.duration);
      }
      await patchRecording(r.id, {
        status: Status.Finalizing,
        endedAt: r.endedAt,
        duration: r.duration,
        pauseStartedAt: undefined,
        accumulatedPausedMs: r.accumulatedPausedMs,
      });
      r.status =
        interrupted || persistenceFailed ? Status.Interrupted : Status.Ready;
      r.warning = persistenceFailed ? storageWarning() : warning;
      await patchRecording(r.id, {
        status: r.status,
        duration: r.duration,
        warning: r.warning,
      });
      if (r.byteSize) await assembleRecording(r.id); // Integrity check, using Blob references only.
      move({ phase: Phase.Ready, recording: r });
    } catch (error) {
      // A timed-out encoder can still deliver events. Finish only already queued writes.
      detachEncoder();
      await writes;
      r.status = Status.Interrupted;
      r.warning =
        warning || (error instanceof Error ? error.message : storageWarning());
      await patchRecording(r.id, {
        status: Status.Interrupted,
        warning: r.warning,
      }).catch(() => {});
      move({ phase: Phase.Error, message: r.warning, recording: r });
    } finally {
      release();
    }
    return current();
  })();
  return stopPromise;
}
async function handle(command: OffscreenCommand): Promise<unknown> {
  switch (command.type) {
    case Msg.Get:
      return current();
    case Msg.Start:
      return start(command.streamId, command.tab, command.settings);
    case Msg.Pause:
      return pause(false);
    case Msg.Resume:
      return pause(true);
    case Msg.Stop:
      return stop();
    case Msg.Abort:
      return recording?.tabId === command.tabId
        ? stop(
            true,
            'The captured tab closed. Stored audio has been preserved.',
          )
        : current();
    case Msg.Reset:
      if (busyPhases.includes(state.phase))
        throw new Error('Finish this recording first.');
      recording = undefined;
      stopPromise = undefined;
      if (state.phase !== Phase.Idle) move({ phase: Phase.Idle });
      return current();
    case Msg.Export: {
      const url = URL.createObjectURL(await assembleRecording(command.id));
      urls.add(url);
      return url;
    }
    case Msg.Revoke:
      if (urls.delete(command.url)) URL.revokeObjectURL(command.url);
      return undefined;
  }
}
let commands = Promise.resolve();
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (
    sender.id !== chrome.runtime.id ||
    sender.url !== chrome.runtime.getURL('service-worker.js') ||
    message?.target !== 'offscreen'
  )
    return;
  const run = () =>
    handle(message as OffscreenCommand).then(
      (data) => respond({ ok: true, data }),
      (e: unknown) =>
        respond({
          ok: false,
          error: e instanceof Error ? e.message : 'Recording failed.',
        }),
    );
  // State reads must not queue behind a pending start/finalization.
  if (message.type === Msg.Get) void run();
  else commands = commands.then(run, run);
  return true;
});
